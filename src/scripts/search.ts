import { bm25, cosineRanking, fuse, terms, tokenMatches } from '../utils/search.mjs';
import { getBlogPath } from '../utils/blog';
import { url } from '../utils/url';

type Row = { slug: string; title: string; date: string | null; snippet: string; length: number };
type Index = {
  rows: Row[];
  average: number;
  postings: Record<string, number[]>;
  dimensions: number;
  integrity: string;
};

async function fetchIndex(): Promise<Index> {
  const response = await fetch(url('/blog-search/index.json'), { cache: 'no-cache' });
  if (!response.ok) throw new Error('Search index unavailable');
  const data: Index = await response.json();
  if (!data.rows?.length || data.dimensions !== 384 || !data.integrity) {
    throw new Error('Invalid index');
  }
  return data;
}

async function fetchVectors({ rows, dimensions, integrity }: Index) {
  // A cached matrix from an older build could point at different articles.
  const path = url('/blog-search/embeddings.bin') + '?v=' + encodeURIComponent(integrity.slice(7, 23));
  const response = await fetch(path, { integrity });
  const matrix = new Float32Array(await response.arrayBuffer());
  if (!response.ok || matrix.length !== rows.length * dimensions) throw new Error('Invalid vectors');
  return matrix;
}

// Highlight with text nodes so neither a query nor a post can inject HTML.
function highlight(target: Element, text: string, tokens: Set<string>) {
  let offset = 0;
  for (const match of tokenMatches(text)) {
    if (!tokens.has(match[0].toLowerCase())) continue;
    const mark = document.createElement('mark');
    mark.textContent = match[0];
    target.append(text.slice(offset, match.index), mark);
    offset = match.index + match[0].length;
  }
  target.append(text.slice(offset));
}

export function setupSearch() {
  const dialog = document.querySelector<HTMLDialogElement>('#blog-search')!;
  const trigger = document.querySelector<HTMLButtonElement>('#open-blog-search')!;
  const input = dialog.querySelector<HTMLInputElement>('input[type=search]')!;
  const semantic = dialog.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  const status = dialog.querySelector<HTMLElement>('[role=status]')!;
  const detail = dialog.querySelector<HTMLElement>('.detail')!;
  const list = dialog.querySelector('ul')!;
  const empty = dialog.querySelector<HTMLElement>('.empty')!;
  const template = dialog.querySelector('template')!;
  const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  if (!/Mac|iPhone|iPad/.test(navigator.userAgent)) trigger.querySelector('kbd')!.textContent = 'Ctrl K';
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) {
    semantic.checked = false;
  }

  let index: Index | undefined;
  let vectors: Promise<Float32Array> | undefined;
  let worker: Worker | undefined;
  let id = 0;
  let debounce: number;
  let timeout: number;
  let ready = false;
  let failed = false;

  function render(rows: Row[], label: string, message: string, searching = false) {
    const previous = list.contains(document.activeElement) ? (document.activeElement as HTMLAnchorElement).href : '';
    status.textContent = label;
    detail.textContent = message;
    empty.hidden = searching || rows.length > 0;
    const content = document.createDocumentFragment();
    const tokens = new Set<string>(terms(input.value));
    for (const row of rows) {
      const item = template.content.cloneNode(true) as DocumentFragment;
      item.querySelector('a')!.href = getBlogPath(row.slug);
      highlight(item.querySelector('strong')!, row.title, tokens);
      if (row.date && Number.isFinite(Date.parse(row.date))) {
        item.querySelector('time')!.textContent = dateFormat.format(new Date(row.date));
      }
      if (input.value.trim()) highlight(item.querySelector('.excerpt')!, row.snippet, tokens);
      content.append(item);
    }
    list.replaceChildren(content);
    if (previous) {
      const focused = Array.from(list.querySelectorAll('a')).find(a => a.href === previous);
      (focused ?? input).focus();
    } else list.parentElement!.scrollTop = 0;
  }

  function cancel() {
    clearTimeout(debounce);
    clearTimeout(timeout);
    return ++id;
  }

  function stopWorker() {
    worker?.terminate();
    worker = undefined;
    vectors = undefined;
    ready = false;
  }

  function fallback() {
    stopWorker();
    failed = true;
    semantic.checked = false;
    search();
  }

  function search() {
    const request = cancel();
    if (!index || !dialog.open) return;
    const data = index;
    const query = input.value.trim();
    if (!query) {
      const latest = [...data.rows].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
      const note = semantic.checked && !ready ? 'Semantic search loads ~38 MB on first use' : 'Search runs on this device';
      render(latest.slice(0, 5), 'Recent posts', data.rows.length + ' posts · ' + note);
      return;
    }

    const keywords = bm25(data, query);
    const hybrid = semantic.checked && query.length >= 2;
    const message = failed ? 'Keyword search only. Turn semantic search on to retry.'
      : !hybrid ? 'Keyword search'
      : ready ? 'Finding related posts…' : 'Loading semantic search locally…';
    const hits = keywords.slice(0, 10).map(hit => data.rows[hit.id]);
    render(hits, hits.length ? 'Keyword matches' : hybrid ? 'Searching…' : 'No matches', message, hybrid);
    if (!hybrid) return;

    debounce = window.setTimeout(() => {
      try {
        worker ??= new Worker(url('/blog-search-worker.js'), { type: 'module' });
        const matrix = vectors ??= fetchVectors(data);
        matrix.catch(() => { if (request === id) fallback(); });
        worker.onerror = fallback;
        worker.onmessage = async ({ data: reply }) => {
          if (reply.id !== request || request !== id) return;
          if (reply.failed || reply.vector?.length !== data.dimensions) return fallback();
          try {
            const embeddings = await matrix;
            if (request !== id) return;
            clearTimeout(timeout);
            ready = true;
            const similar = cosineRanking(embeddings, reply.vector);
            const top = fuse(keywords, similar).slice(0, 10).map(i => data.rows[i]);
            render(top, top.length ? 'Top matches' : 'No matches', 'Keyword and semantic search');
          } catch {
            if (request === id) fallback();
          }
        };
        timeout = window.setTimeout(fallback, 60000);
        worker.postMessage({ id: request, query });
      } catch {
        fallback();
      }
    }, 320);
  }

  async function openSearch() {
    if (!dialog.open) dialog.showModal();
    input.focus();
    input.select();
    if (!index) {
      render([], 'Loading posts…', '', true);
      try {
        index = await fetchIndex();
      } catch {
        render([], 'Could not load posts', 'Close and reopen search to try again.', true);
        return;
      }
    }
    search();
  }

  trigger.addEventListener('click', openSearch);
  dialog.querySelector('.close')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', cancel);
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  input.addEventListener('input', search);
  semantic.addEventListener('change', () => {
    failed = false;
    if (!semantic.checked) stopWorker();
    search();
  });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      void openSearch();
    }
  });
  dialog.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    const links = Array.from(list.querySelectorAll('a'));
    if (event.target === input && event.key === 'Enter' && input.value.trim()) {
      event.preventDefault();
      links[0]?.click();
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !links.length) return;
    event.preventDefault();
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next = current + (event.key === 'ArrowDown' ? 1 : -1);
    (current === -1 && next < 0 ? links[links.length - 1] : links[next] ?? input).focus();
  });
}

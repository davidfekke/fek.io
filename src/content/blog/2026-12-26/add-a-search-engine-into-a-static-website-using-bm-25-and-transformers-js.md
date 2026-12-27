---
title: "Add a search engine into a static website using BM25 and Transformers.js"
tags: ["Node.js", "JavaScript", "Local search", "Transformers.js", "WASM", "Rust"]
description: "Add a search engine into a static website using BM25 and Transformers.js"
category:
date: 2026-12-26
cover_image: "./add-a-search-engine-into-a-static-website-using-bm-25-and-transformers-js.png"
---

<div style="text-align: center">
    <div class="relative overflow-hidden aspect-video">
        <iframe src="https://youtube.com/embed/ZZqOWIYVo2o" frameborder="0" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" class="absolute inset-0 w-full h-full border-0" allowfullscreen></iframe>
    </div>
</div>

I recently [wrote](/blog/how-to-use-rust-with-bert-to-build-a-recommendation-system-for-your-website/) about how to add a recommendation system to your astro site using [Sentence-BERT](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and [Rust](https://rust-lang.org/). While I was researching adding this recommendation system I started thinking about adding search to my blog using the same model. While I could have used the BERT based model for doing this, I was only indexing the first 256 tokens for my model. I wanted the search to be able to use the whole post for it's index.

Something else I wanted to be able to is have everything run statically off of the website without having to use the server. You would be amazed by the powerful functionality you can run on just one webpage.

One of the great tools that Hugging Face has developed is the [Transformers.js](https://huggingface.co/docs/transformers.js/en/index) module. Transformers.js allows you to run ONNX models using web assembly in the browser. You can combine this feature with a web worker to have the same functionality that would normally require a separate web server.

The Transformers.js module is able to maximize the performance of your browser using [Webassembly](https://webassembly.org/). Webassembly or WASM will let you compile statically typed native languages like Rust or C++ into a byte code that can run at near native speeds in a web browser or Node.js.

ONNX is the Open Neural Network Exchange format. This can be used on Node.js servers, mobile devices and web pages to provide inference for AI and machine learning models that use neural networks. You can take models that are built with PyTorch and export them to the ONNX format so you can use them anywhere.

I decided to modify the Rust CLI I was using to create my Sentence-BERT fine tuned model, and export a new model using the ONNX format.

## Using BM25 for slow connections

Adding this BERT model to a search on a webpage requires that the browser download 38 MBs of my ONNX model. This can be a lot for people that are using slow networks, so I also decided to use [BM25](https://lucene.apache.org/core/9_12_2/core/org/apache/lucene/search/similarities/BM25Similarity.html) as backup, and combine the results. 

BM25 is a ranking algorithm used in information retrieval systems to determine document relevance. When the user selects the checkbox for `Semantic search`, the web worker will download the ONNX model in the background, and the search will combine the two results.

## Here are the changes I made to add the combined search to my web site

In my Rust CLI, I added an additional parameter for producing the search index:

```rust
let vectors = embeddings(&posts, &args)?;
if let Some(dir) = &args.search_dir {
    search::export(dir, &posts, &vectors)?;
}
let rankings = recommend(&vectors);
write_json(&args.output, &rankings)?;
```

I also added a `search` module to my Rust app to create the ONNX model and the JSON file that the BM25 search would use. Here is the full module below that produces the weights and JSON needed for the search.

```rust
se std::{collections::BTreeMap, path::Path};

use anyhow::{Context, Result, ensure};
use serde::Serialize;

use crate::{encoder, posts::Post, write_bytes, write_json};

#[derive(Serialize)]
struct Document<'a> {
    slug: &'a str,
    #[serde(flatten)]
    post: &'a Post,
}

// Write both files in the same loop. The browser finds document i's vector at
// float offset i * 384, regardless of cache hits or filesystem traversal order.
pub fn export(
    dir: &Path,
    posts: &BTreeMap<String, Post>,
    vectors: &BTreeMap<&str, Vec<f32>>,
) -> Result<()> {
    let mut documents = Vec::with_capacity(posts.len());
    let mut bytes = Vec::with_capacity(posts.len() * encoder::DIM * 4);
    for (slug, post) in posts {
        let vector = vectors
            .get(slug.as_str())
            .with_context(|| format!("missing vector for {slug}"))?;
        ensure!(encoder::valid_vector(vector), "bad embedding for {slug}");
        documents.push(Document { slug, post });
        for value in vector {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
    }
    write_bytes(&dir.join("embeddings.bin"), &bytes)?;
    write_json(&dir.join("documents.json"), &documents)?;
    eprintln!(
        "Exported {} documents and vectors to {}",
        documents.len(),
        dir.display()
    );
    Ok(())
}

```

Here are the following two files that are created by the export:

| File | Contents |
| --- | --- |
| `documents.json` | Each post's slug, title, date, tags, prose and code. Only the build reads this file. |
| `embeddings.bin` | A headerless matrix of 384 little-endian float32 values per post. Each row has unit length. |

The documents.json file creates all of the records that are needed as part of the build process for build process. The embeddings.bin file contains all of the weights that are needed for the build process.

## Add the web worker

I added a JavaScript web worker file that would be used to actually handle and return the search results to the search front end. This file should go into the `public` folder if you are using astro and will be loaded in the browser when the user needs to be able to search.

```javascript
// A module worker keeps model initialization and inference off the UI thread.
// All files are served from this site, even on a project subpath.
import { env, pipeline } from './blog-search/transformers.min.js';

const root = new URL('./blog-search/', self.location.href);
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = root.pathname;
env.useBrowserCache = false;
env.useWasmCache = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = {
  mjs: new URL('ort-wasm-simd-threaded.mjs', root).href,
  wasm: new URL('ort-wasm-simd-threaded.wasm', root).href,
};

let model;
let latest;
self.onmessage = async ({ data: { id, query } }) => {
  latest = id;
  try {
    model ??= pipeline('feature-extraction', 'minilm', { device: 'wasm', dtype: 'q8' });
    const embed = await model;
    if (latest !== id) return;
    const { data } = await embed(query, { pooling: 'mean', normalize: true });
    if (latest === id) self.postMessage({ id, vector: data });
  } catch (error) {
    console.warn('Semantic search unavailable', error);
    self.postMessage({ id, failed: true });
  }
};
```

One of the things this web worker does is load the WASM file you need to run the ONNX. This is part of the Transformers.js module from Hugging Face.

## Building the indexes and weights

As part of the build process I added a build script written in JavaScript that will copy the model files needed for the search.

```javascript
// scripts/build-search.js
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createIndex } from '../src/utils/search.mjs';

const work = 'tools/astro-related/.search';
const output = 'public/blog-search';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const documents = JSON.parse(await readFile(work + '/documents.json', 'utf8'));
const vectors = await readFile(work + '/embeddings.bin');
if (!documents.length || vectors.length !== documents.length * 384 * 4) {
  throw new Error('MiniLM vector count does not match the document list');
}

const revision = '751bff37182d3f1213fa05d7196b954e230abad9';
const model = output + '/minilm';
await mkdir(model + '/onnx', { recursive: true });

// Pin the browser conversion separately from Candle's Safetensors checkpoint.
// Reuse a previously verified local copy on subsequent builds and in CI.
async function modelFile(file, digest) {
  const path = model + '/' + file;
  const existing = await readFile(path).catch(() => null);
  if (existing && sha256(existing) === digest) return;
  const base = 'https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/';
  console.log('Fetching MiniLM ' + file);
  const response = await fetch(base + revision + '/' + file, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(file + ' download failed with HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha256(bytes) !== digest) throw new Error('Unexpected contents for ' + file);
  await writeFile(path, bytes);
}

await Promise.all([
  modelFile('config.json', '7135149f7cffa1a573466c6e4d8423ed73b62fd2332c575bf738a0d033f70df7'),
  modelFile('tokenizer.json', 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0'),
  modelFile('tokenizer_config.json', '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3'),
  modelFile('onnx/model_quantized.onnx', 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1')
]);

// Ship the browser distribution and matching CPU runtime on the same origin.
const transformers = 'node_modules/@huggingface/transformers';
await copyFile(transformers + '/dist/transformers.min.js', output + '/transformers.min.js');
await copyFile(transformers + '/LICENSE', output + '/Apache-2.0.txt');
for (const ext of ['mjs', 'wasm']) {
  const file = 'ort-wasm-simd-threaded.' + ext;
  await copyFile('node_modules/onnxruntime-web/dist/' + file, output + '/' + file);
}

const integrity = 'sha256-' + createHash('sha256').update(vectors).digest('base64');
const index = { ...createIndex(documents), integrity, dimensions: 384 };
await writeFile(output + '/embeddings.bin', vectors);
await writeFile(output + '/index.json', JSON.stringify(index));
console.log('Indexed ' + index.rows.length + ' posts and ' + Object.keys(index.postings).length + ' terms.');
```

## Front end code

Now that we have the models and indexes we need for the search, we can use the following front end code to provide a dialog for performing the actual lookup of documents based on the ONNX model and index.

```javascript
// BlogSearch.astro
<button id="open-blog-search" class="search-trigger" type="button" aria-haspopup="dialog" aria-controls="blog-search" aria-label="Search blog" aria-keyshortcuts="Meta+k Control+k">
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
    <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
  </svg>
  Search blog
  <kbd>⌘ K</kbd>
</button>

<dialog id="blog-search" aria-label="Search blog">
  <div class="panel">
    <div class="search-bar">
      <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
      </svg>
      <input type="search" aria-label="Search blog posts" placeholder="Search posts or ask a question" autocomplete="off" maxlength="256" spellcheck="false" />
      <button type="button" class="close" aria-label="Close search">Close</button>
    </div>
    <div class="summary">
      <span role="status" aria-live="polite"></span>
      <label><input type="checkbox" checked /> Semantic search</label>
    </div>
    <div class="results">
      <ul aria-label="Blog posts"></ul>
      <div class="empty" hidden>No posts found. Try a shorter phrase or another term.</div>
    </div>
    <div class="foot">
      <span class="detail"></span>
      <span class="hint"><kbd>↑</kbd> <kbd>↓</kbd> Navigate &nbsp; <kbd>Esc</kbd> Close</span>
    </div>
    <template>
      <li>
        <a>
          <div class="heading"><strong></strong><time></time></div>
          <span class="excerpt"></span>
        </a>
      </li>
    </template>
  </div>
</dialog>

<script>
  import { setupSearch } from '../scripts/search';
  setupSearch();
</script>

<style>
  .search-trigger, .close { display: flex; align-items: center; justify-content: center; cursor: pointer; }
  .search-trigger {
    gap: .55rem; margin-left: auto; border: 1px solid #c5d0dc; border-radius: .55rem;
    min-height: 2.4rem; padding: .35rem .75rem; background: #f8fafc;
    color: #334155; font: 600 .89rem/1.25 'Open Sans Variable', sans-serif;
  }
  .search-trigger:hover { background: #eff6ff; border-color: #90b8d9; }
  kbd { border: 1px solid #d5dce5; border-radius: .25rem; background: white; padding: .1rem .32rem; color: #475569; font: 500 .76rem/1.35 system-ui; }
  .search-trigger kbd { margin-left: .75rem; }
  dialog {
    position: fixed; margin: 0 auto; inset: min(10dvh, 6rem) 0 auto; width: min(43rem, 94vw);
    max-width: none; max-height: none; border: 0; padding: 0; border-radius: 1rem;
    background: white; color: #14253d; text-align: left; box-shadow: 0 20px 96px #00102e55;
    font: 400 1rem/1.45 'Open Sans Variable', 'Open Sans', sans-serif;
  }
  dialog::backdrop { background: rgb(10 24 43 / 56%); backdrop-filter: blur(4px); }
  :global(html:has(#blog-search[open])) { overflow: hidden; }
  .panel { display: flex; flex-direction: column; max-height: 80dvh; }
  .search-bar, .summary, .foot, .heading { display: flex; align-items: center; justify-content: space-between; gap: .8rem; }
  .search-bar { padding: .65rem .85rem .65rem 1.3rem; color: #1266a6; border-bottom: 1px solid #dbe3ed; }
  .search-bar input { flex: 1; min-width: 0; font-size: 1.12rem; color: #132139; outline: none; min-height: 44px; }
  .search-bar:focus-within { border-color: #247fc3; }
  .search-bar input::placeholder { color: #64748b; opacity: 1; }
  .close { padding-inline: .55rem; height: 44px; color: #075e96; border-radius: .5rem; font-size: .86rem; font-weight: 600; }
  .close:hover { background: #e9eff6; }
  .summary, .foot { padding: 0 1.35rem; color: #475569; flex-wrap: wrap; font-size: .8rem; }
  .summary { background: #f6f9fc; font-weight: 600; }
  .summary label { display: inline-flex; align-items: center; gap: .42rem; min-height: 44px; cursor: pointer; }
  .summary input { width: 1rem; height: 1rem; accent-color: #0071bc; }
  .results { overflow-y: auto; overscroll-behavior: contain; min-height: 0; }
  .results ul { margin: 0; padding: 0 .6rem; list-style: none; }
  .results li + li { border-top: 1px solid #e9edf3; }
  .results a { display: block; color: inherit; text-decoration: none; padding: 1.02rem .75rem; border-radius: .45rem; }
  .results a:hover, .results a:focus-visible { color: #00588f; background: #edf6ff; }
  .results a:focus-visible { outline: 2px solid #277ab5; outline-offset: -2px; }
  .results :global(mark) { color: inherit; background: #dbeeff; border-radius: .13rem; }
  .heading { align-items: baseline; }
  strong { font-size: 1rem; line-height: 1.38; overflow-wrap: anywhere; }
  time { flex-shrink: 0; color: #52657b; font-size: .78rem; }
  .excerpt { color: #4b5f76; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; font-size: .9rem; line-height: 1.5; margin-top: .3rem; }
  .excerpt:empty { display: none; }
  .empty { text-align: center; color: #475569; padding: 2.5rem 1.2rem; }
  .foot { padding-block: .85rem; border-top: 1px solid #dbe3ed; font-size: .76rem; }
  .hint { white-space: nowrap; }
  @media (max-width: 830px) {
    .search-trigger kbd { display: none; }
    .search-trigger { min-height: 44px; margin-right: .7rem; }
  }
  @media (max-width: 600px) {
    .search-trigger { padding: .3rem .5rem; font-size: .81rem; gap: .35rem; }
    dialog { inset-block-start: 3dvh; }
    .panel { max-height: 91dvh; }
    .search-bar { gap: .4rem; padding: .42rem .28rem .42rem .85rem; }
    .search-bar input { font-size: 1rem; }
    .summary, .foot { font-size: .75rem; padding-inline: .9rem; gap: .25rem; }
    .results a { padding: .8rem .3rem; }
    .heading { display: block; }
    time { display: block; margin-top: .25rem; }
    .hint { display: none; }
  }
</style>
```

This front end component imports its functionality from the following search script:

```javascript
// src/scripts/search.ts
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
```

This search script uses the following module for it's BM25 functionality. The search functionality combines the result from the ONNX model hosted in the web worker with the results from the BM25 logic in the following module. This way if someone does not want to load the ONNX model for the search, it will fallback to just using the BM25 module.

```javascript
// The build and the browser share this analyzer. Keep C++, C#, .NET and Node.js
// intact, but also index the pieces of qualified names such as std::fs.
const stop = new Set('a an and are as at be by can do for from how i in is it of on or that the this to was what when where which with you your'.split(' '));

export function tokenMatches(text) {
  return text.matchAll(/\.?[\p{L}\p{N}_]+(?:(?:\.|::)[\p{L}\p{N}_]+)*(?:\+\+|#)?/gu);
}

export function terms(text) {
  const words = Array.from(tokenMatches(text), match => match[0].toLowerCase());
  return words.flatMap(word => {
    if (word.length > 96) return [];
    const parts = word.split(/\.|::|_/).filter(p => p && p !== word && p.length > 1);
    return [word, ...parts];
  }).filter(w => !stop.has(w));
}

// Each posting is a pair of numbers: document row followed by term frequency.
// Only short excerpts and the inverted index are sent to the browser.
export function createIndex(documents) {
  const postings = Object.create(null);
  const rows = documents.map(({ slug, title, date, tags, body, code }, row) => {
    const frequencies = new Map();
    let length = 0;
    for (const [field, weight] of [[title, 5], [tags.join(' '), 2], [body, 1], [code, 1]]) {
      for (const token of terms(field)) {
        frequencies.set(token, (frequencies.get(token) ?? 0) + weight);
        length++;
      }
    }
    for (const [token, frequency] of frequencies) {
      (postings[token] ??= []).push(row, frequency);
    }
    const snippet = body.length > 220 ? body.slice(0, 220).replace(/\s+\S*$/, '') + '…' : body;
    return { slug, title, date, length, snippet };
  });
  const average = rows.reduce((sum, row) => sum + row.length, 0) / rows.length || 1;
  return { rows, postings, average };
}

function ranked(scores, minimum = 0) {
  return Array.from(scores, (score, id) => ({ id, score }))
    .filter(hit => hit.score > minimum)
    .sort((a, b) => b.score - a.score || a.id - b.id);
}

export function bm25({ rows, postings, average }, query) {
  const k1 = 1.2, b = 0.6;
  const scores = new Float64Array(rows.length);
  for (const token of new Set(terms(query))) {
    if (!Object.hasOwn(postings, token)) continue;
    const list = postings[token];
    const df = list.length / 2;
    const idf = Math.log1p((rows.length - df + 0.5) / (df + 0.5));
    for (let n = 0; n < list.length; n += 2) {
      const id = list[n], tf = list[n + 1];
      const normalization = k1 * (1 - b + b * rows[id].length / average);
      scores[id] += idf * tf * (k1 + 1) / (tf + normalization);
    }
  }
  const phrase = query.trim().toLowerCase();
  if (phrase.length >= 2) {
    rows.forEach(({ title }, id) => {
      if (title.toLowerCase().includes(phrase)) scores[id] += 5;
    });
  }
  return ranked(scores);
}

// The query and the Candle vectors are already L2-normalized.
export function cosineRanking(vectors, query) {
  if (!query.length || vectors.length % query.length) throw new Error('Incompatible search vectors');
  const scores = new Float32Array(vectors.length / query.length);
  for (let i = 0; i < scores.length; i++) {
    let dot = 0;
    for (let j = 0; j < query.length; j++) dot += vectors[i * query.length + j] * query[j];
    scores[i] = dot;
  }
  // A nonsense query should not fill the dialog with arbitrary nearest neighbors.
  const matches = ranked(scores, 0.28);
  return matches.filter(hit => hit.score >= 0.65 * matches[0].score).slice(0, 30);
}

// Reciprocal rank fusion uses rank positions, since BM25 and cosine scores
// have different scales. A result that appears on both lists earns both votes.
export function fuse(keywords, semantic) {
  const scores = new Map();
  for (const list of [keywords, semantic]) {
    list.slice(0, 30).forEach(({ id }, i) => {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (12 + i + 1));
    });
  }
  return [...scores.keys()].sort((a, b) => scores.get(b) - scores.get(a));
}
```

You can see the full working example on my GitHub [repo](https://github.com/davidfekke/fek.io.git). It includes all of the Rust, build code and JavaScript used to run the search.

## Summary

By leveraging some of the newer open source and open weight AI tools on Hugging Face, you can add your own search engine to your static web site. In the past you would have needed a third party service like Algolia or you would needed to have hosted the search yourself on a server. 

By using these local AI tools and web workers, you can add search that uses local inference instead of having to pay for a third party. 
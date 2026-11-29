import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { parseFragment } from 'parse5';
import { protectEmbeds } from '../src/utils/protect-embeds.mjs';

const key = 'fekio-cookie-consent';
const lifetime = 180 * 24 * 60 * 60 * 1000;
const source = ts.transpileModule(readFileSync(new URL('../src/scripts/consent.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const saved = (choice, updatedAt = Date.now()) => JSON.stringify({ version: 1, choice, updatedAt });

class Element extends EventTarget {
  hidden = true;
  textContent = '';
  dataset = {};
  focus() { this.focused = true; }
  click() { this.dispatchEvent(new Event('click')); }
  remove() { this.removed = true; }
}

function browser({ stored = null, gaId = 'G-CONSENTTEST', blocked = false } = {}) {
  const banner = new Element();
  const close = new Element();
  const status = new Element();
  const settings = new Element();
  const accept = new Element();
  const reject = new Element();
  accept.dataset.consentChoice = 'accepted';
  reject.dataset.consentChoice = 'rejected';
  const scripts = [];
  const cookies = new Map([['_ga', 'old'], ['_ga_OLD', 'old'], ['essential', 'keep']]);
  const deletions = [];
  const storage = new Map(stored === null ? [] : [[key, stored]]);
  const timers = [];
  let reloads = 0;
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: selector => ({
      '#fekio-privacy-panel': banner, '#fekio-privacy-close': close, '#fekio-privacy-status': status,
      'meta[name="google-analytics-id"]': gaId ? { content: gaId } : null,
    })[selector],
    querySelectorAll: selector => selector === '[data-consent-choice]' ? [accept, reject] : [settings],
    createElement: () => new Element(),
    getElementById: id => scripts.find(script => script.id === id && !script.removed),
    head: { append: script => scripts.push(script) },
  });
  Object.defineProperty(document, 'cookie', {
    get: () => [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
    set: value => { deletions.push(value); cookies.delete(value.split('=')[0]); },
  });
  const window = new EventTarget();
  const context = {
    window, document,
    location: { hostname: 'www.fek.io', pathname: '/blog/example/', protocol: 'https:', reload: () => reloads++ },
    localStorage: {
      getItem: name => { if (blocked) throw Error('Storage blocked'); return storage.get(name) ?? null; },
      setItem: (name, value) => { if (blocked) throw Error('Storage blocked'); storage.set(name, value); },
      removeItem: name => { if (blocked) throw Error('Storage blocked'); storage.delete(name); },
    },
    setTimeout: (callback, delay) => { timers.push({ callback, delay }); return timers.length; },
    clearTimeout: () => {},
    exports: {},
  };
  runInNewContext(source, context);
  context.exports.initializeConsent();
  return { banner, close, status, settings, accept, reject, scripts, storage, cookies, deletions, timers, window,
    get reloads() { return reloads; } };
}

test('first visit has no Google request, keeps site usable, and clears legacy Analytics cookies only', () => {
  const page = browser();
  assert.equal(page.scripts.length, 0);
  assert.equal(page.banner.hidden, false);
  assert.equal(page.close.hidden, true);
  assert.equal(page.storage.size, 0);
  assert.deepEqual([...page.cookies], [['essential', 'keep']]);
  assert.ok(page.deletions.some(value => value.includes('Domain=.fek.io')));
});

test('reject is remembered across visits and settings can be reopened', () => {
  const page = browser();
  page.reject.click();
  assert.equal(JSON.parse(page.storage.get(key)).choice, 'rejected');
  assert.equal(page.banner.hidden, true);
  assert.equal(page.scripts.length, 0);
  const next = browser({ stored: page.storage.get(key) });
  assert.equal(next.banner.hidden, true);
  assert.equal(next.scripts.length, 0);
  next.settings.click();
  assert.equal(next.banner.hidden, false);
  assert.equal(next.banner.focused, true);
  next.close.click();
  assert.equal(next.banner.hidden, true);
  assert.equal(next.settings.focused, true);
});

test('only acceptance loads Analytics; advertising remains denied; repeat clicks do not duplicate the tag', () => {
  const page = browser();
  page.accept.click();
  assert.equal(page.scripts.length, 1);
  assert.match(page.scripts[0].src, /googletagmanager\.com\/gtag\/js\?id=G-CONSENTTEST$/);
  const commands = page.window.dataLayer.map(command => Array.from(command));
  assert.equal(commands[0][2].analytics_storage, 'denied');
  assert.equal(commands[0][2].ad_storage, 'denied');
  assert.equal(commands[0][2].ad_user_data, 'denied');
  assert.equal(commands[0][2].ad_personalization, 'denied');
  assert.equal(commands[1][2].analytics_storage, 'granted');
  const configuration = commands.find(command => command[0] === 'config')[2];
  assert.equal(configuration.allow_google_signals, false);
  assert.equal(configuration.cookie_update, false);
  assert.ok(configuration.cookie_expires <= lifetime / 1000);
  page.accept.click();
  assert.equal(page.scripts.length, 1);
  const next = browser({ stored: page.storage.get(key) });
  assert.equal(next.scripts.length, 1);
  assert.equal(next.banner.hidden, true);
});

test('withdrawal disables the running tag, clears cookies, and reloads with the rejection stored', () => {
  const page = browser({ stored: saved('accepted') });
  page.reject.click();
  assert.equal(page.window['ga-disable-G-CONSENTTEST'], true);
  assert.equal(page.scripts[0].removed, true);
  assert.equal(page.cookies.has('_ga'), false);
  assert.equal(page.reloads, 1);
  assert.equal(JSON.parse(page.storage.get(key)).choice, 'rejected');
});

test('rejection in another tab stops an already running tag', () => {
  const page = browser({ stored: saved('accepted') });
  page.storage.set(key, saved('rejected'));
  const event = new Event('storage');
  Object.defineProperty(event, 'key', { value: key });
  page.window.dispatchEvent(event);
  assert.equal(page.window['ga-disable-G-CONSENTTEST'], true);
  assert.equal(page.reloads, 1);
});

test('missing, malformed, expired, future and outdated preferences fail closed', () => {
  for (const stored of [null, '{broken', 'true', saved('accepted', Date.now() - lifetime - 1),
    saved('accepted', Date.now() + 60_000), saved('unknown'),
    JSON.stringify({ version: 0, choice: 'accepted', updatedAt: Date.now() })]) {
    const page = browser({ stored });
    assert.equal(page.scripts.length, 0, stored);
    assert.equal(page.banner.hidden, false, stored);
  }
});

test('consent expires in a long-lived tab and does not renew on page load', () => {
  const page = browser({ stored: saved('accepted', Date.now() - lifetime + 60_000) });
  assert.ok(page.timers.at(-1).delay <= 60_000);
  const config = page.window.dataLayer.find(command => command[0] === 'config')[2];
  assert.ok(config.cookie_expires <= 60);
  page.storage.set(key, saved('accepted', Date.now() - lifetime - 1));
  page.timers.at(-1).callback();
  assert.equal(page.window['ga-disable-G-CONSENTTEST'], true);
  assert.equal(page.reloads, 1);
});

test('blocked browser storage and missing production configuration never enable tracking', () => {
  const blocked = browser({ blocked: true });
  blocked.accept.click();
  assert.equal(blocked.scripts.length, 0);
  assert.match(blocked.status.textContent, /Analytics is off/);
  const unconfigured = browser({ gaId: null });
  unconfigured.accept.click();
  assert.equal(unconfigured.scripts.length, 0);
});

test('server output makes external frames inert, preserves local frames/code, and removes X scripts', () => {
  const html = protectEmbeds(`<iframe src="https://www.youtube.com/embed/example?x=1&amp;y=2"></iframe>
    <iframe src="/breakout"></iframe>
    <pre><code>&lt;iframe src="https://youtube.com/embed/code-example"&gt;&lt;/iframe&gt;</code></pre>
    <blockquote>Original post <a href="https://x.com/example">Read on X</a></blockquote>
    <script async src="https://platform.twitter.com/widgets.js"></script>`);
  const tree = parseFragment(html);
  const activeFrames = [];
  function walk(node) {
    if (node.tagName === 'iframe') activeFrames.push(node);
    for (const child of node.childNodes ?? []) walk(child); // templates have a separate inert content tree
  }
  walk(tree);
  assert.equal(activeFrames.length, 1);
  assert.equal(activeFrames[0].attrs.find(attribute => attribute.name === 'src').value, '/breakout');
  assert.match(html, /<template><iframe/);
  assert.match(html, /Allow and load YouTube/);
  assert.match(html, /&lt;iframe src="https:\/\/youtube.com\/embed\/code-example"/);
  assert.match(html, /Original post/);
  assert.doesNotMatch(html, /platform\.twitter\.com/);
});

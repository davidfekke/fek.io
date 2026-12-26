import { test } from 'node:test';
import assert from 'node:assert/strict';
import { terms, createIndex, bm25, cosineRanking, fuse } from '../src/utils/search.mjs';

const posts = [
  { title: 'USB launcher in SwiftUI', tags: ['Mac'], body: 'Moving a toy from my desktop', code: 'var manager: IOHIDManager?' },
  { title: 'Running models in Rust', tags: ['Candle'], body: 'Using a neural network locally', code: 'std::fs::read(path)' },
  { title: 'Node.js introduction', tags: [], body: 'Launch a site from a desktop', code: '' },
].map((post, i) => ({ ...post, slug: String(i) }));
const index = JSON.parse(JSON.stringify(createIndex(posts)));

test('the index includes code and tags, but does not publish the full source fields', () => {
  assert.equal(bm25(index, 'IOHIDManager')[0].id, 0);
  assert.equal(bm25(index, 'candle')[0].id, 1);
  assert.equal(bm25(index, 'std::fs')[0].id, 1);
  assert.equal(bm25(index, 'Node.js')[0].id, 2);
  assert.ok(index.rows.every(row => !('code' in row || 'body' in row)));
});

test('preserves programming language names and ignores prototype properties', () => {
  const tokens = terms('C# C++ .NET Node.js');
  for (const name of ['c#', 'c++', '.net', 'node.js']) assert.ok(tokens.includes(name));
  assert.deepEqual(bm25(index, 'constructor __proto__'), []);
  assert.deepEqual(bm25(index, ' '), []);
});

test('BM25 rewards terms in the title and penalizes longer documents', () => {
  const fixture = createIndex(['', 'a', 'b'].map((name, i) => ({
    slug: name, title: i === 0 ? 'Rust' : 'Tools', tags: [], code: '',
    body: i === 0 ? 'tools' : 'rust ' + 'tools '.repeat(i === 1 ? 1 : 80),
  })));
  assert.deepEqual(bm25(fixture, 'rust').map(r => r.id), [0, 1, 2]);
});

test('semantic search respects row boundaries and suppresses weak matches', () => {
  const values = new Float32Array([1, 0, 0, 1, -1, 0]);
  assert.deepEqual(cosineRanking(values, [0, 1]), [{ id: 1, score: 1 }]);
  assert.deepEqual(cosineRanking(values, [0, -1]), []);
  assert.throws(() => cosineRanking(values, [1, 2, 3, 4]));
});

test('fusion rewards agreement, deduplicates and permits either list to be empty', () => {
  const keyword = [{ id: 1, score: 90 }, { id: 0, score: 2 }];
  const semantic = [{ id: 2, score: 0.95 }, { id: 0, score: 0.7 }];
  assert.deepEqual(fuse(keyword, semantic), [0, 1, 2]);
  assert.deepEqual(fuse(keyword, []), [1, 0]);
  assert.deepEqual(fuse([], semantic), [2, 0]);
  assert.deepEqual(fuse([], []), []);
});

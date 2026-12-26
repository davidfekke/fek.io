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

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

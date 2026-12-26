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

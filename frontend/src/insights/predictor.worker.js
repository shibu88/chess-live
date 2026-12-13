// Maia-2 predictor Web Worker (separate from the Stockfish worker). Runs the
// human-move model with onnxruntime-web (single-threaded wasm, so no cross-origin
// isolation is needed). The model file is downloaded once (with progress) and
// kept in the Cache API; the ORT wasm is served from /ort/ (copied into public/).
//
// Vite bundles this module worker (new Worker(new URL(...), { type: 'module' }));
// the model and ORT .wasm stay external (not bundled into the JS).
import * as ort from 'onnxruntime-web/wasm'; // CPU wasm backend only (no WebGPU)
import { createMaia } from './maia2/maia.js';

ort.env.wasm.numThreads = 1; // >1 would need COOP/COEP (SharedArrayBuffer); we stay single-threaded
// Absolute origin URL so ORT's dynamic import of the wasm loader resolves to the
// static /ort/ assets (copied into public/) rather than being treated as a source
// import — the Vite dev server rejects bare "/public" imports otherwise.
ort.env.wasm.wasmPaths = ((self.location && self.location.origin) || '') + '/ort/';

const CACHE_NAME = 'maia2-model';
let maia = null;
let loading = null;

function post(m) {
  self.postMessage(m);
}

// Fetch with byte progress so the UI can show "Downloading model X / Y MB".
async function fetchWithProgress(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading model`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !res.body.getReader) return res; // no streaming support
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    post({ type: 'progress', loaded, total });
  }
  return new Response(new Blob(chunks), { headers: res.headers });
}

async function loadModel(url) {
  let resp = null;
  try {
    const cache = await caches.open(CACHE_NAME);
    resp = await cache.match(url);
    if (resp) {
      post({ type: 'progress', loaded: 1, total: 1, cached: true });
    } else {
      resp = await fetchWithProgress(url);
      try {
        await cache.put(url, resp.clone());
      } catch {
        /* cache may be unavailable (private mode) — carry on with the fetched copy */
      }
    }
  } catch {
    // Cache API unavailable: fetch without caching.
    resp = await fetchWithProgress(url);
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  maia = createMaia({ session, Tensor: ort.Tensor });
}

self.onmessage = async (e) => {
  const msg = e.data || {};
  try {
    if (msg.type === 'load') {
      if (!loading) loading = loadModel(msg.url);
      await loading;
      post({ type: 'ready' });
    } else if (msg.type === 'predict') {
      if (!maia && loading) await loading;
      if (!maia) throw new Error('model not loaded');
      const pred = await maia.predict(msg.fen, msg.eloSelf, msg.eloOppo);
      post({ type: 'result', id: msg.id, fen: msg.fen, moves: pred.moves.slice(0, 5), winProb: pred.winProb });
    }
  } catch (err) {
    post({ type: 'error', id: msg.id, message: String((err && err.message) || err) });
  }
};

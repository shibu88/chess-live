import { defineConfig } from 'vite';

// onnxruntime-web ships two flavours of each entry: a "bundle" build that embeds
// the ~15–30 MB wasm into the JS, and an external-wasm build (selected by the
// `onnxruntime-web-use-extern-wasm` export condition) that loads the wasm from
// `ort.env.wasm.wasmPaths` ('/ort/', copied into public/ by tools/copy-engine.js)
// at runtime. We pick the external build so the wasm is NOT bundled. The other
// conditions are Vite's client defaults, kept so normal package resolution is
// unchanged.
export default defineConfig({
  resolve: {
    conditions: ['onnxruntime-web-use-extern-wasm', 'module', 'browser', 'development|production'],
  },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
});

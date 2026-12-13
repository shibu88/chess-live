// Copy the Stockfish 19 lite single-threaded engine files from the npm package
// into public/engine/ so Vite serves them as static assets (SPEC §5.5). The .js
// finds its .wasm by its own file name, so the names are kept identical.
// Re-runnable; run from `postinstall` and `npm run copy-engine`.
import { mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// This script lives in misc/tools/; the app lives in frontend/, so resolve
// node_modules and public/ there.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend');
const pkg = join(root, 'node_modules', 'stockfish');
const outDir = join(root, 'public', 'engine');

const files = [
  ['bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
  ['Copying.txt', 'Copying.txt'],
];

mkdirSync(outDir, { recursive: true });
for (const [rel, name] of files) {
  const from = join(pkg, rel);
  if (!existsSync(from)) {
    console.error(`Missing ${from}\nRun "npm install" first.`);
    process.exit(1);
  }
  copyFileSync(from, join(outDir, name));
  console.log(`copied public/engine/${name}`);
}
console.log('Engine files ready in public/engine/');

// onnxruntime-web wasm for the Maia-2 predictor worker. Single-threaded wasm EP
// loads the base `ort-wasm-simd-threaded.{wasm,mjs}` pair from /ort/ (same-origin,
// so no CSP change). Not bundled into the JS. Optional: skip quietly if ORT isn't
// installed (the predictor is an add-on feature).
const ortPkg = join(root, 'node_modules', 'onnxruntime-web', 'dist');
const ortOut = join(root, 'public', 'ort');
const ortFiles = ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs'];
if (existsSync(ortPkg)) {
  mkdirSync(ortOut, { recursive: true });
  for (const name of ortFiles) {
    const from = join(ortPkg, name);
    if (!existsSync(from)) {
      console.error(`Missing ${from}\nReinstall onnxruntime-web.`);
      process.exit(1);
    }
    copyFileSync(from, join(ortOut, name));
    console.log(`copied public/ort/${name}`);
  }
  console.log('ORT wasm ready in public/ort/');
} else {
  console.log('onnxruntime-web not installed — skipping ORT wasm copy.');
}

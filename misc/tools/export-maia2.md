# Regenerating the Maia-2 ONNX model

The "Predicted move" card runs **Maia-2** (CSSLab, MIT) via onnxruntime-web. The model
file `frontend/public/models/maia2-rapid.fp16.onnx` (~42 MB) is **not** produced by `npm install`
(it needs Python + PyTorch and a one-time weight download), so it is committed to the repo.
This is how to regenerate it.

The ONNX export + the board encoding/decoding we vendor in `frontend/src/insights/maia2/` come from
the MIT-licensed [IndieFoundry/maia2-onnx](https://github.com/IndieFoundry/maia2-onnx).

## Steps

```bash
# 1. Get the export tooling
git clone --depth 1 https://github.com/IndieFoundry/maia2-onnx
cd maia2-onnx

# 2. Python env (Python 3.11–3.14). Install deps; maia2 pins old versions, so install
#    it without deps and add what it imports at runtime.
python -m venv venv
./venv/Scripts/python -m pip install torch numpy onnx onnxruntime gdown
./venv/Scripts/python -m pip install maia2 --no-deps
./venv/Scripts/python -m pip install python-chess pandas einops pyzstd pyyaml tqdm requests

# 3. Export (downloads the ~279 MB rapid weights from CSSLab's Google-Drive asset once,
#    then writes models/maia2-rapid.{onnx,int8.onnx,fp16.onnx}).
./venv/Scripts/python python/export_onnx.py rapid
```

## Install the model

Copy the **fp16** build into this repo (full accuracy, ~42 MB; `int8` or `int8-fp16` from
`python/quant_variants.py` are smaller but slightly less accurate):

```bash
cp maia2-onnx/models/maia2-rapid.fp16.onnx frontend/public/models/maia2-rapid.fp16.onnx
```

Keep `frontend/public/models/NOTICE` (the CSSLab MIT notice) alongside it. The worker loads it from
`/models/maia2-rapid.fp16.onnx` (see `frontend/src/insights/predictor.js` → `MODEL_URL`).

## Verifying the port

`frontend/src/insights/maia2/encode.js` is validated against the repo's `fixtures/encoding.json`
(64/64 positions match). To re-check after an upstream change, compare `encodePosition` and
`decodeMoves` output to `fixtures/golden-rapid.json`.

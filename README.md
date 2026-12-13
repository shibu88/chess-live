# Chess Live

Follow over-the-board chess tournaments broadcast on Lichess. A static site (Vite + plain
JavaScript) with no backend — the browser calls the public Lichess broadcast API directly.

## Layout

```
chess-live/
  frontend/   The website: index.html, src/, public/, package.json, vite.config.js,
              .env.wcc, .gitignore
  backend/    No server-side code (see backend/README.md)
  misc/
    tools/    Build/helper scripts (copy-engine.js, build-feds.js, export-maia2.md)
    docs/     SPEC.md, DEPLOY.md, fide-feds.json
    tasks/    Work log (todo.md)
  netlify.toml, README.md, .claude/   Root config
```

## Run it

```bash
cd frontend
npm install        # also copies Stockfish + ONNX Runtime wasm into public/ (postinstall)
npm run dev        # dev server
npm run build      # production build → frontend/dist
npm test           # unit tests
```

Deploys to Netlify (`base = "frontend"`); see `misc/docs/DEPLOY.md`.

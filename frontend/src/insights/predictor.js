// "Predicted move" card: the move a human is most likely to play (Maia-2), run in
// its own Web Worker (predictor.worker.js). Loads the model lazily — only once the
// Insights tab is open with Predictor on — shows a download progress bar, the top-3
// human moves with probabilities, Stockfish's best move for comparison, and a
// running hit/miss score as the real moves arrive. Respects the toggle.
import { Chess } from 'chess.js';
import { classifyPrediction, addToTally, EMPTY_TALLY } from './predictScore.js';

const MODEL_URL = '/models/maia2-rapid.fp16.onnx';
const DEFAULT_ELO = 1500; // used when a broadcast omits a rating
const MAX_CACHE = 80; // predictions kept for live scoring

function el(cls, text) {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  if (text != null) d.textContent = text;
  return d;
}
function mb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(1);
}
function uciToSan(fen, uci) {
  try {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    return m ? m.san : uci;
  } catch {
    return uci;
  }
}

export function createPredicted(cardEl, { engineQueue, getContext }) {
  let worker = null;
  let status = 'idle'; // idle | loading | ready | error
  let progress = { loaded: 0, total: 0, cached: false };
  let errorMsg = '';
  let requestedFen = null; // predict() issued for this FEN
  let predictId = 0;
  const predictions = new Map(); // fen -> moves[]
  let shown = { fen: null, moves: null }; // prediction for the position on screen
  let engineBest = { fen: null, uci: null }; // Stockfish MultiPV-1, for "Engine prefers"
  let tally = EMPTY_TALLY;
  const scored = new Set();
  let lastMark = null; // { cls, fen } for the most recent live move
  let destroyed = false;

  const offInfo = engineQueue.onInfo((info) => {
    if (destroyed || !info || !info.pvUci || !info.pvUci.length) return;
    if ((info.multipv || 1) !== 1) return;
    engineBest = { fen: info.fen, uci: info.pvUci[0] };
    if (info.fen === getContext().fen) render();
  });

  function ensureWorker() {
    if (worker) return;
    status = 'loading';
    progress = { loaded: 0, total: 0, cached: false };
    worker = new Worker(new URL('./predictor.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const m = e.data || {};
      if (destroyed) return;
      if (m.type === 'progress') {
        progress = { loaded: m.loaded, total: m.total, cached: !!m.cached };
      } else if (m.type === 'ready') {
        status = 'ready';
        requestedFen = null; // predict the current position next tick
      } else if (m.type === 'result') {
        predictions.set(m.fen, m.moves);
        if (predictions.size > MAX_CACHE) predictions.delete(predictions.keys().next().value);
        if (m.fen === getContext().fen) shown = { fen: m.fen, moves: m.moves };
      } else if (m.type === 'error') {
        status = 'error';
        errorMsg = m.message || 'prediction failed';
      }
      render();
    };
    worker.onerror = () => {
      if (destroyed) return;
      status = 'error';
      errorMsg = 'worker failed to start';
      render();
    };
    worker.postMessage({ type: 'load', url: MODEL_URL });
  }

  function teardownWorker() {
    if (worker) {
      worker.terminate();
      worker = null;
    }
    status = 'idle';
    requestedFen = null;
  }

  function eloFor(ctx) {
    const w = ctx.whiteRating ?? DEFAULT_ELO;
    const b = ctx.blackRating ?? DEFAULT_ELO;
    const self = ctx.sideToMove === 'black' ? b : w;
    const oppo = ctx.sideToMove === 'black' ? w : b;
    return { self, oppo };
  }

  function tick() {
    if (destroyed) return;
    const ctx = getContext();
    if (!ctx.enabled) {
      if (worker) teardownWorker();
      return; // card hidden by applyInsightPrefs
    }
    if (!ctx.active) return; // only load/predict while the Insights tab is open
    ensureWorker();
    if (status === 'ready' && ctx.fen && ctx.fen !== requestedFen) {
      requestedFen = ctx.fen;
      const { self, oppo } = eloFor(ctx);
      worker.postMessage({ type: 'predict', id: ++predictId, fen: ctx.fen, eloSelf: self, eloOppo: oppo });
    }
    // Keep the shown prediction in sync with the displayed position.
    if (ctx.fen && predictions.has(ctx.fen)) shown = { fen: ctx.fen, moves: predictions.get(ctx.fen) };
    render();
  }

  // Score a prediction against the move actually played in the live game.
  function onLiveMove(tipNode) {
    if (destroyed || !tipNode || !tipNode.parent) return;
    const parentFen = tipNode.parent.fen;
    const actual = tipNode.uci || (tipNode.from && tipNode.to ? tipNode.from + tipNode.to : '');
    if (!actual || scored.has(parentFen) || !predictions.has(parentFen)) return;
    const cls = classifyPrediction(predictions.get(parentFen), actual);
    tally = addToTally(tally, cls);
    scored.add(parentFen);
    lastMark = { cls, fen: parentFen };
    render();
  }

  function render() {
    const ctx = getContext();
    cardEl.replaceChildren(el('insight-card-title', 'Predicted move'));
    if (!ctx.enabled) return;

    if (status === 'error') {
      cardEl.append(el('pred-note', `Predictor unavailable: ${errorMsg}`));
      return;
    }
    if (status === 'idle') {
      cardEl.append(el('insight-card-body', 'Open the Insights tab to load Maia-2.'));
      return;
    }
    if (status === 'loading') {
      const total = progress.total;
      const label = progress.cached
        ? 'Loading model…'
        : total
          ? `Downloading model ${mb(progress.loaded)} MB / ${mb(total)} MB`
          : `Downloading model… ${mb(progress.loaded)} MB`;
      cardEl.append(el('pred-progress-label', label));
      const bar = el('pred-progress');
      const fill = el('pred-progress-fill');
      fill.style.width = total ? `${Math.min(100, (progress.loaded / total) * 100)}%` : '35%';
      bar.append(fill);
      cardEl.append(bar);
      return;
    }

    // status === 'ready' — "What will <player> play?" then one bar row per move.
    const toMove = ctx.sideToMove === 'black' ? 'black' : 'white';
    const name = (toMove === 'black' ? ctx.blackName : ctx.whiteName) || (toMove === 'black' ? 'Black' : 'White');
    const head = el('pred-head');
    head.append(el(`pred-chip chip-${toMove}`), el('pred-head-text', `What will ${name} play?`));
    cardEl.append(head);

    if (shown.fen === ctx.fen && shown.moves && shown.moves.length) {
      const rows = el('pred-rows');
      shown.moves.slice(0, 3).forEach((m, i) => {
        const pct = Math.round(m.p * 100);
        const row = el('pred-row' + (i === 0 ? ' top' : ''));
        const bar = el('pred-row-bar');
        const fill = el('pred-row-fill');
        fill.style.width = `${pct}%`;
        bar.append(fill);
        row.append(el('pred-row-san', m.san), bar, el('pred-row-pct', `${pct}%`));
        rows.append(row);
      });
      cardEl.append(rows);
    } else {
      cardEl.append(el('pred-note', 'Thinking…'));
    }
    if (engineBest.fen === ctx.fen && engineBest.uci) {
      cardEl.append(el('pred-engine', `Engine prefers ${uciToSan(ctx.fen, engineBest.uci)}`));
    }
    if (lastMark) {
      const label =
        lastMark.cls === 'top1' ? '✓ predicted (top 1)' : lastMark.cls === 'top3' ? '✓ in top 3' : '✗ not predicted';
      cardEl.append(el(`pred-mark ${lastMark.cls}`, label));
    }
    if (tally.total > 0) {
      const pct = Math.round((tally.exact / tally.total) * 100);
      cardEl.append(el('pred-score', `Predictor: ${tally.exact}/${tally.total} exact (${pct}%), ${tally.top3}/${tally.total} top 3`));
    }
  }

  const timer = setInterval(tick, 1000);
  tick();

  function destroy() {
    destroyed = true;
    clearInterval(timer);
    offInfo();
    teardownWorker();
  }

  return { onLiveMove, destroy };
}

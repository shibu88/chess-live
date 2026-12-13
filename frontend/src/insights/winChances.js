// Win Chances card (Insights). Reads Stockfish WDL for the shown position, turns
// it into White/Draw/Black percentages, nudges them for real-world factors
// (clock pressure, elite-draw tendency), and renders them as three named results
// (White player / Draw / Black player) with a thin bar. The adjustment maths are
// pure and unit-tested (see winChances.test.js); the DOM/engine wiring lives in
// the createWinChances factory, which only touches the browser when called.
import { toWhiteScore, whiteScoreToEv, formatEval } from '../lib/eval.js';

// --- Tunable constants ------------------------------------------------------
export const CLOCK_PRESSURE_SEC = 600; // "low on time" threshold (10 min)
export const CLOCK_SAFE_SEC = 1200; // opponent "comfortable" threshold (20 min)
export const CLOCK_CRITICAL_SEC = 120; // below this, count the pressure at full (2 min)
export const CLOCK_MAX_SHIFT = 15; // max points shifted off a pressured side's win%
export const CLOCK_DRAW_SPLIT = 0.5; // of the shifted amount, this share goes to draw
export const ELITE_RATING = 2700; // both players at/above → elite draw factor applies
export const ELITE_EVAL_PAWNS = 0.5; // only when |eval| within this (pawns)
export const ELITE_DRAW_FRACTION = 0.33; // of combined decisive %, moved toward draw

// WDL (per mille, from the side to move) → White-POV percentages summing to 100.
export function wdlToWhite(wdl, sideToMove) {
  if (!wdl) return null;
  let [w, d, l] = wdl;
  if (sideToMove === 'black') {
    const t = w;
    w = l;
    l = t;
  }
  const total = w + d + l || 1;
  return { white: (w / total) * 100, draw: (d / total) * 100, black: (l / total) * 100 };
}

function clockShift(sec) {
  if (sec == null || sec >= CLOCK_PRESSURE_SEC) return 0;
  if (sec <= CLOCK_CRITICAL_SEC) return CLOCK_MAX_SHIFT; // under 2 min counts fully
  const frac = (CLOCK_PRESSURE_SEC - sec) / (CLOCK_PRESSURE_SEC - CLOCK_CRITICAL_SEC);
  return frac * CLOCK_MAX_SHIFT;
}

function normalize({ white, draw, black }) {
  white = Math.max(0, white);
  draw = Math.max(0, draw);
  black = Math.max(0, black);
  const sum = white + draw + black || 1;
  return { white: (white / sum) * 100, draw: (draw / sum) * 100, black: (black / sum) * 100 };
}

// Nudge raw White-POV win chances for real-world factors. Pure.
// ctx: { whiteSec, blackSec, whiteRating, blackRating, evalWhite } (seconds; ratings;
// eval in pawns, White POV). Returns adjusted { white, draw, black } summing to 100.
export function adjustWinChances(wdl, ctx = {}) {
  if (!wdl) return wdl;
  let { white, draw, black } = wdl;
  const { whiteSec, blackSec, whiteRating, blackRating, evalWhite } = ctx;

  // Elite draw factor: two 2700+ players in a roughly level position draw a lot.
  if (
    whiteRating >= ELITE_RATING &&
    blackRating >= ELITE_RATING &&
    evalWhite != null &&
    Math.abs(evalWhite) <= ELITE_EVAL_PAWNS
  ) {
    const decisive = white + black;
    if (decisive > 0) {
      const move = decisive * ELITE_DRAW_FRACTION;
      white -= move * (white / decisive);
      black -= move * (black / decisive);
      draw += move;
    }
  }

  // Clock pressure: one side low while the other is comfortable.
  let pressured = null;
  let shift = 0;
  if (whiteSec != null && blackSec != null) {
    if (whiteSec < CLOCK_PRESSURE_SEC && blackSec > CLOCK_SAFE_SEC) {
      pressured = 'white';
      shift = clockShift(whiteSec);
    } else if (blackSec < CLOCK_PRESSURE_SEC && whiteSec > CLOCK_SAFE_SEC) {
      pressured = 'black';
      shift = clockShift(blackSec);
    }
  }
  if (pressured) {
    const cur = pressured === 'white' ? white : black;
    const take = Math.min(shift, cur);
    const toDraw = take * CLOCK_DRAW_SPLIT;
    const toOpp = take - toDraw;
    if (pressured === 'white') {
      white -= take;
      draw += toDraw;
      black += toOpp;
    } else {
      black -= take;
      draw += toDraw;
      white += toOpp;
    }
  }

  return normalize({ white, draw, black });
}

// --- View controller (browser only) ----------------------------------------
const WC_DEPTH = 16;

function sideToMoveOf(fen) {
  return fen && fen.split(' ')[1] === 'b' ? 'black' : 'white';
}
function el(cls, text) {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  if (text != null) d.textContent = text;
  return d;
}

// Win Chances card (Insights): White / Draw / Black win% for the shown position,
// labelled with the players' names, plus a thin bar and the engine eval. Drives
// its own depth-16 search while the Insights tab is open and nobody else is
// analysing the position (otherwise it reads the shared WDL stream).
export function createWinChances({ card, engineQueue, getContext }) {
  let targetFen = null;
  let lastWdl = null; // raw White-POV {white,draw,black} for targetFen
  let lastScore = null; // White-POV score for the eval line + elite adjustment
  let requestedFen = null;
  let destroyed = false;

  const offInfo = engineQueue.onInfo((info) => {
    if (destroyed || !info || !info.wdl) return;
    const ctx = getContext();
    if (!ctx.enabled || info.fen !== targetFen) return;
    const stm = sideToMoveOf(info.fen);
    lastWdl = wdlToWhite(info.wdl, stm);
    lastScore = toWhiteScore(info.score, stm);
    render(ctx);
  });

  function evalWhitePawns() {
    if (!lastScore) return null;
    const ev = whiteScoreToEv(lastScore); // number (pawns) or { mate } or null
    if (ev == null) return null;
    if (typeof ev === 'object') return ev.mate > 0 ? 99 : ev.mate < 0 ? -99 : 0;
    return ev;
  }

  function resultCell(cls, pct, label) {
    const cell = el('wc-result ' + cls);
    cell.append(el('wc-result-pct', pct == null ? '—' : Math.round(pct) + '%'));
    cell.append(el('wc-result-label', label));
    return cell;
  }

  function render(ctx) {
    // Which move the chances are for: the side to move plays full-move
    // floor(ply/2)+1 (start = ply 0 → move 1).
    const moveNo = ctx.ply == null ? null : Math.floor(ctx.ply / 2) + 1;
    card.replaceChildren(el('insight-card-title', moveNo ? `Win Chances (for move ${moveNo})` : 'Win Chances'));
    if (!ctx.enabled) return;
    const whiteName = ctx.whiteName || 'White';
    const blackName = ctx.blackName || 'Black';
    const pcts = lastWdl
      ? adjustWinChances(lastWdl, {
          whiteSec: ctx.whiteSec,
          blackSec: ctx.blackSec,
          whiteRating: ctx.whiteRating,
          blackRating: ctx.blackRating,
          evalWhite: evalWhitePawns(),
        })
      : null;

    const row = el('wc-results');
    row.append(
      resultCell('wc-r-white', pcts && pcts.white, whiteName),
      resultCell('wc-r-draw', pcts && pcts.draw, 'Draw'),
      resultCell('wc-r-black', pcts && pcts.black, blackName),
    );
    card.append(row);

    const bar = el('wc-minibar');
    for (const k of ['white', 'draw', 'black']) {
      const seg = el('wc-mini wc-mini-' + k);
      const w = pcts ? Math.max(0, Math.min(100, pcts[k])) : k === 'draw' ? 100 : 0;
      seg.style.width = w + '%';
      bar.append(seg);
    }
    card.append(bar);

    card.append(
      el('wc-eval', lastWdl ? `Engine ${formatEval(lastScore)} · adjusted for clocks & player level` : 'Analysing…'),
    );
  }

  function tick() {
    if (destroyed) return;
    const ctx = getContext();
    if (!ctx.enabled) return; // card hidden by applyInsightPrefs; do nothing
    const fen = ctx.fen;
    if (fen !== targetFen) {
      targetFen = fen;
      lastWdl = null;
      lastScore = null;
      requestedFen = null;
    }
    // Drive our own depth-16 search only while the Insights tab is open and
    // nobody else is analysing this position (else read their WDL via onInfo).
    if (
      fen &&
      ctx.active &&
      !document.hidden &&
      !ctx.allRunning &&
      requestedFen !== fen &&
      engineQueue.getActiveFen() !== fen
    ) {
      requestedFen = fen;
      engineQueue.analyse(fen, { depth: WC_DEPTH }).catch(() => {});
    }
    render(ctx); // re-apply adjustment with current (live) clocks
  }

  const timer = setInterval(tick, 1000);
  tick();

  function destroy() {
    destroyed = true;
    clearInterval(timer);
    offInfo();
  }

  return { destroy };
}

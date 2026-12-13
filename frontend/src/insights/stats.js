// Stats tab controller. Builds and drives the four stat cards from data we
// already have — mainline clocks/evals, chess.js, and the shared engineQueue:
//   • Time graph       — both players' clocks over the game (SVG), >10-min marks
//   • Longest thinks   — the five longest moves
//   • Top engine moves — MultiPV-3 for the shown position (shares the queue)
//   • Tension          — a 0–100 gauge from tension.js
// plus a "hidden trap" banner folded into the Top engine moves card. All maths
// used here are pure and unit-tested in tension.js / timeStats.js.
import { Chess } from 'chess.js';
import { moveTimes, longestThinks } from './timeStats.js';
import { computeTension, VICTIM_VALUE } from './tension.js';
import { toWhiteScore, formatEval } from '../lib/eval.js';
import { formatThinkTime } from '../lib/time.js';
import { pvToSan } from '../lib/pgn.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STATS_DEPTH = 18; // own MultiPV-3 search when nobody else covers the FEN
const STATS_TRAP_DEPTH = 14; // short search of the natural move's reply, for the trap check
const BIG_THINK_CENTIS = 60000; // "used over 10 minutes" marker threshold
const TRAP_THRESHOLD_CP = 150; // best move must beat the natural move by ≥1.5 pawns
const MATE_CP = 100000; // mate scores mapped onto a centipawn scale for comparison
const TOP_PLIES = 6; // plies of each engine line shown in SAN
const GRAPH_W = 260;
const GRAPH_H = 90;
const GAUGE_W = 200;
const GAUGE_H = 112;

function el(cls, text) {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  if (text != null) d.textContent = text;
  return d;
}
function svg(tag, attrs) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}
function sideToMoveOf(fen) {
  return fen && fen.split(' ')[1] === 'b' ? 'black' : 'white';
}
// Side-to-move score object → centipawns (mate mapped to a large magnitude).
function toCp(score) {
  if (!score) return null;
  if (score.type === 'mate') return score.value > 0 ? MATE_CP - score.value * 100 : -MATE_CP - score.value * 100;
  return score.value;
}
// Pure trap test: best move beats the natural move by at least the threshold.
function isTrap(bestCp, naturalCp, thresholdCp) {
  if (bestCp == null || naturalCp == null) return false;
  return bestCp - naturalCp >= thresholdCp;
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
function toMove(m) {
  return { uci: m.from + m.to + (m.promotion || ''), san: m.san, to: m.to, after: m.after };
}
// The most "natural-looking" move for the side to move: a recapture on the square
// the opponent just captured on, else the highest-value capture. null if no capture.
function naturalMoveOf(fen, currentNode) {
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  const caps = chess.moves({ verbose: true }).filter((m) => m.isCapture());
  if (!caps.length) return null;
  const lastWasCapture = currentNode && currentNode.san && currentNode.san.includes('x');
  if (lastWasCapture && currentNode.to) {
    const re = caps.find((m) => m.to === currentNode.to);
    if (re) return toMove(re);
  }
  caps.sort((a, b) => (VICTIM_VALUE[b.captured] || 0) - (VICTIM_VALUE[a.captured] || 0));
  return toMove(caps[0]);
}

export function createStats({ pane, engineQueue, getContext }) {
  const cards = {};
  function makeCard(key, title) {
    const card = el('insight-card');
    card.append(el('insight-card-title', title));
    const body = el('insight-card-body');
    card.append(body);
    pane.append(card);
    cards[key] = body;
    return body;
  }
  const timeBody = makeCard('time', 'Time graph');
  const thinksBody = makeCard('thinks', 'Longest thinks');
  const topBody = makeCard('top', 'Top engine moves');
  const tensionBody = makeCard('tension', 'Tension');

  let destroyed = false;
  // Engine state for the Top-moves card + trap.
  let engFen = null;
  let lines = [null, null, null];
  let requestedFen = null; // we asked for MultiPV-3 on this FEN
  let mainDone = false; // the top-3 search for engFen has settled
  let naturalMove = null;
  let childReq = null;
  let childFen = null;
  let childCp = null; // eval after the natural move, from the opponent's POV
  // Render signatures (skip redundant DOM rebuilds).
  let timeSig = '';
  let thinksSig = '';
  let tensionSig = '';

  const offInfo = engineQueue.onInfo((info) => {
    if (destroyed || !info || !info.pvUci) return;
    const ctx = getContext();
    if (!ctx.enabled || info.fen !== engFen) return;
    const idx = (info.multipv || 1) - 1;
    if (idx < 0 || idx >= 3) return;
    lines[idx] = {
      white: toWhiteScore(info.score, sideToMoveOf(info.fen)),
      scoreStm: info.score,
      pvUci: info.pvUci,
      fen: info.fen,
    };
    renderTop(ctx);
  });

  // --- Time graph -----------------------------------------------------------
  function renderTime(ctx) {
    const nodes = ctx.mainlineNodes;
    const sig = nodes ? `${nodes.length}:${ctx.increment}` : 'none';
    if (sig === timeSig) return;
    timeSig = sig;
    if (!nodes || nodes.length < 2) {
      timeBody.replaceChildren(el('stat-note', 'No clock data yet'));
      return;
    }
    let maxC = 0;
    let any = false;
    for (const n of nodes) {
      if (n.clkWhite != null) {
        maxC = Math.max(maxC, n.clkWhite);
        any = true;
      }
      if (n.clkBlack != null) {
        maxC = Math.max(maxC, n.clkBlack);
        any = true;
      }
    }
    if (!any) {
      timeBody.replaceChildren(el('stat-note', 'No clock data yet'));
      return;
    }
    maxC = maxC || 1;
    const maxPly = nodes.length - 1 || 1;
    const px = (ply) => (ply / maxPly) * GRAPH_W;
    const py = (c) => GRAPH_H - (c / maxC) * GRAPH_H;
    const wPts = [];
    const bPts = [];
    for (const n of nodes) {
      if (n.clkWhite != null) wPts.push(`${px(n.ply).toFixed(1)},${py(n.clkWhite).toFixed(1)}`);
      if (n.clkBlack != null) bPts.push(`${px(n.ply).toFixed(1)},${py(n.clkBlack).toFixed(1)}`);
    }
    const root = svg('svg', {
      viewBox: `0 0 ${GRAPH_W} ${GRAPH_H}`,
      class: 'stat-graph-svg',
      preserveAspectRatio: 'none',
    });
    root.append(svg('line', { x1: 0, y1: GRAPH_H - 0.5, x2: GRAPH_W, y2: GRAPH_H - 0.5, class: 'stat-graph-axis' }));
    if (wPts.length > 1) root.append(svg('polyline', { points: wPts.join(' '), class: 'stat-line-white' }));
    if (bPts.length > 1) root.append(svg('polyline', { points: bPts.join(' '), class: 'stat-line-black' }));
    for (const m of moveTimes(nodes, ctx.increment)) {
      if (m.usedCentis != null && m.usedCentis > BIG_THINK_CENTIS) {
        const c = m.color === 'white' ? nodes[m.ply].clkWhite : nodes[m.ply].clkBlack;
        if (c != null) {
          root.append(svg('circle', { cx: px(m.ply), cy: py(c), r: 2.6, class: m.color === 'white' ? 'stat-dot-white' : 'stat-dot-black' }));
        }
      }
    }
    const legend = el('stat-legend');
    legend.append(swatch('sw-white', 'White'), swatch('sw-black', 'Black'), el('stat-legend-note', '● over 10 min'));
    timeBody.replaceChildren(root, legend);
  }
  function swatch(cls, label) {
    const item = el('stat-sw-item');
    item.append(el('stat-sw ' + cls), el('stat-sw-label', label));
    return item;
  }

  // --- Longest thinks -------------------------------------------------------
  function renderThinks(ctx) {
    const nodes = ctx.mainlineNodes;
    const sig = nodes ? `${nodes.length}:${ctx.increment}` : 'none';
    if (sig === thinksSig) return;
    thinksSig = sig;
    const top = longestThinks(nodes, ctx.increment, 5);
    if (!top.length) {
      thinksBody.replaceChildren(el('stat-note', 'No clock data yet'));
      return;
    }
    const list = el('stat-think-list');
    for (const m of top) {
      const row = el('stat-think-row');
      row.append(
        el('stat-think-move', `${m.moveNumber}${m.color === 'white' ? '.' : '…'} ${m.san || ''}`),
        el('stat-think-who', m.color === 'white' ? 'White' : 'Black'),
        el('stat-think-time', formatThinkTime(Math.round(m.usedCentis / 100))),
      );
      list.append(row);
    }
    thinksBody.replaceChildren(list);
  }

  // --- Tension gauge --------------------------------------------------------
  function renderTension(ctx) {
    const sig = ctx.fen || 'none';
    if (sig === tensionSig) return;
    tensionSig = sig;
    const t = computeTension(ctx.fen);
    tensionBody.replaceChildren(gaugeSvg(t.score, t.label), el('stat-tension-label ' + levelClass(t.label), `${t.label} · ${t.score}`));
  }
  function levelClass(label) {
    return label === 'Calm' ? 'lvl-calm' : label === 'Tense' ? 'lvl-tense' : 'lvl-explosive';
  }
  function arc(cx, cy, r, from, to) {
    const a0 = Math.PI * (1 - from / 100);
    const a1 = Math.PI * (1 - to / 100);
    const x0 = cx + r * Math.cos(a0);
    const y0 = cy - r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy - r * Math.sin(a1);
    return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  function gaugeSvg(score, label) {
    const cx = GAUGE_W / 2;
    const cy = GAUGE_H - 24;
    const r = GAUGE_W / 2 - 12;
    const root = svg('svg', { viewBox: `0 0 ${GAUGE_W} ${GAUGE_H}`, class: 'stat-gauge-svg', preserveAspectRatio: 'xMidYMid meet' });
    root.append(svg('path', { d: arc(cx, cy, r, 0, 100), class: 'stat-gauge-bg', fill: 'none' }));
    if (score > 0) root.append(svg('path', { d: arc(cx, cy, r, 0, score), class: 'stat-gauge-val ' + levelClass(label), fill: 'none' }));
    const num = svg('text', { x: cx, y: cy - 4, class: 'stat-gauge-num', 'text-anchor': 'middle' });
    num.textContent = String(score);
    root.append(num);
    return root;
  }

  // --- Top engine moves + hidden trap --------------------------------------
  function trapText(fen) {
    if (!lines[0] || !lines[0].pvUci || !lines[0].pvUci.length || !naturalMove) return null;
    const nat = naturalMove;
    if (nat.uci === lines[0].pvUci[0]) return null; // the natural move IS best
    const bestCp = toCp(lines[0].scoreStm);
    const nline = lines.find((l) => l && l.pvUci && l.pvUci[0] === nat.uci);
    let naturalCp = nline ? toCp(nline.scoreStm) : childFen === nat.after && childCp != null ? -childCp : null;
    if (!isTrap(bestCp, naturalCp, TRAP_THRESHOLD_CP)) return null;
    return `⚠ Trap: natural move ${nat.san} loses, best is ${uciToSan(fen, lines[0].pvUci[0])}`;
  }
  function renderTop(ctx) {
    const parts = [];
    const warn = trapText(engFen);
    if (warn) parts.push(el('stat-trap', warn));
    const present = lines.filter((l) => l && l.pvUci && l.pvUci.length);
    if (!present.length) {
      parts.push(el('stat-note', ctx && ctx.active ? 'Analysing…' : 'Open this tab to analyse'));
    } else {
      const list = el('stat-top-list');
      for (const l of lines) {
        if (!l || !l.pvUci || !l.pvUci.length) continue;
        const row = el('stat-top-row');
        row.append(el('stat-top-eval', formatEval(l.white)), el('stat-top-moves', pvToSan(l.fen, l.pvUci, TOP_PLIES)));
        list.append(row);
      }
      parts.push(list);
    }
    topBody.replaceChildren(...parts);
  }

  function engineTick(ctx) {
    const fen = ctx.fen;
    if (fen !== engFen) {
      engFen = fen;
      lines = [null, null, null];
      requestedFen = null;
      mainDone = false;
      naturalMove = null;
      childReq = null;
      childFen = null;
      childCp = null;
    }
    if (!fen) return;
    const active = engineQueue.getActiveFen();
    // 1) Drive our own MultiPV-3 once per position. We may supersede a same-FEN
    //    single-line search (e.g. Win Chances' depth-16 MultiPV-1) to upgrade it
    //    to three lines; that search still reads what it needs from the stream.
    if (requestedFen !== fen && !ctx.analyzeOn && !ctx.allRunning && (active == null || active === fen)) {
      requestedFen = fen;
      engineQueue
        .analyse(fen, { depth: STATS_DEPTH, multipv: 3 })
        .then(() => {
          if (engFen === fen) mainDone = true;
        })
        .catch(() => {});
    }
    // When another consumer (Analyze) drove the search, mark done once it settles.
    if (!mainDone && lines[0] && engineQueue.getActiveFen() == null) mainDone = true;
    // 2) Trap: only after the top-3 search has settled. Find the natural move; if
    //    it isn't covered by a line, run one short search of the reply (idle only).
    if (mainDone && lines[0] && lines[0].pvUci && lines[0].pvUci.length) {
      if (!naturalMove) naturalMove = naturalMoveOf(fen, ctx.currentNode);
      const nat = naturalMove;
      if (nat && nat.uci !== lines[0].pvUci[0] && !lines.some((l) => l && l.pvUci && l.pvUci[0] === nat.uci)) {
        if (!(childFen === nat.after && childCp != null) && engineQueue.getActiveFen() == null && !ctx.allRunning && childReq !== nat.after) {
          childReq = nat.after;
          childFen = nat.after;
          engineQueue
            .analyse(nat.after, { depth: STATS_TRAP_DEPTH, multipv: 1 })
            .then((info) => {
              if (!destroyed && info && info.fen === nat.after) {
                childCp = toCp(info.score);
                renderTop(getContext());
              }
            })
            .catch(() => {})
            .finally(() => {
              childReq = null;
            });
        }
      }
    }
  }

  function tick() {
    if (destroyed) return;
    const ctx = getContext();
    if (!ctx.enabled) return;
    renderTime(ctx);
    renderThinks(ctx);
    renderTension(ctx);
    if (ctx.active) {
      engineTick(ctx);
      renderTop(ctx);
    }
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

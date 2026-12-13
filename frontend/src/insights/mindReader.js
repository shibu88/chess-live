// Mind Reader (Insights tab). During a live game, once the side to move has been
// thinking past a threshold, show the engine's top-3 candidate lines and a small
// read-only board that auto-plays the selected line; when the move is finally
// played, flag which line (if any) matched. Inert outside a live game; respects
// the on/off toggle and document.hidden.
//
// Engine access goes through the shared `engineQueue`. To avoid two features
// driving different searches at once, Mind Reader issues its OWN search only when
// Analyze is off and no sweep is running; when Analyze is on it reuses the info
// Analyze already streams for the live tip (same `onInfo` fan-out).
import { renderBoard } from '../ui/board.js';
import { pvToSan, pvToFens } from '../lib/pgn.js';
import { toWhiteScore, formatEval } from '../lib/eval.js';
import { sideToMoveOf } from '../live/liveRound.js';
import { formatClock } from '../lib/time.js';

export const THINK_THRESHOLD_SEC = 60; // read thinks of a minute or more
const MAX_PLIES = 8;
const MATCH_BANNER_MS = 10000;
// One deep MultiPV-3 search (no movetime cap) that keeps deepening while the
// player keeps thinking — its `info` lines stream progressively better candidate
// moves. Because it holds the shared engine for the think, the Win Chances card
// reads its WDL from the same stream instead of competing for the engine.
const ANALYSE_OPTS = { depth: 40, multipv: 3 };

function el(cls, text) {
  const d = document.createElement('div');
  d.className = cls;
  if (text != null) d.textContent = text;
  return d;
}

export function createMindReader(cardEl, { engineQueue, getContext }) {
  let targetFen = null; // the position we're reading
  let lines = []; // index 0..2 -> { white, pvUci, fen }
  let searchedFen = null; // fen we issued our OWN search for
  let ownSearch = false; // our own search is in flight
  let selectedLine = 0;
  let steps = [{ fen: null, from: null, to: null }]; // pvToFens of the selected line
  let autoplayIdx = 0;
  let matchedBanner = null; // { lineIdx, until }
  let lineDepth = 0; // deepest ply the current search has reached (shown in the UI)
  let destroyed = false;

  const bannerActive = () => matchedBanner && Date.now() < matchedBanner.until;

  function resetForPosition(fen) {
    targetFen = fen;
    lines = [];
    searchedFen = null;
    lineDepth = 0;
    selectedLine = 0;
    autoplayIdx = 0;
    steps = [{ fen, from: null, to: null }];
  }

  function rebuildSteps() {
    const line = lines[selectedLine];
    steps =
      line && line.pvUci
        ? pvToFens(targetFen, line.pvUci, MAX_PLIES)
        : [{ fen: targetFen, from: null, to: null }];
    if (autoplayIdx >= steps.length) autoplayIdx = 0;
  }

  const offInfo = engineQueue.onInfo((info) => {
    if (destroyed || !info || info.fen !== targetFen) return;
    if (!getContext().enabled) return;
    const idx = (info.multipv || 1) - 1;
    if (idx < 0 || idx >= 3) return;
    lines[idx] = {
      white: toWhiteScore(info.score, sideToMoveOf(info.fen)),
      pvUci: info.pvUci,
      fen: info.fen,
    };
    if (info.depth) lineDepth = Math.max(lineDepth, info.depth);
    if (idx === selectedLine) rebuildSteps();
    render();
  });

  const onVisibility = () => render();
  document.addEventListener('visibilitychange', onVisibility);

  function tick() {
    if (destroyed) return;
    const ctx = getContext();

    if (!ctx.enabled || document.hidden) {
      render();
      return;
    }

    // While the matched-line banner is up, freeze on the matched position.
    if (bannerActive()) {
      if (steps.length > 1) autoplayIdx = (autoplayIdx + 1) % steps.length;
      render();
      return;
    }
    matchedBanner = null;

    if (ctx.tipFen && ctx.tipFen !== targetFen) resetForPosition(ctx.tipFen);

    const thinkSec = ctx.lastUpdateAt ? (Date.now() - ctx.lastUpdateAt) / 1000 : 0;
    const overThreshold = ctx.live && ctx.atTip && thinkSec >= THINK_THRESHOLD_SEC;

    // Drive our own search once per position, only when it won't fight Analyze.
    if (
      overThreshold &&
      !ownSearch &&
      searchedFen !== targetFen &&
      !ctx.analyzeOn &&
      !ctx.allRunning
    ) {
      searchedFen = targetFen;
      ownSearch = true;
      engineQueue
        .analyse(ctx.tipFen, ANALYSE_OPTS)
        .catch(() => {})
        .finally(() => {
          ownSearch = false;
        });
    }

    if (steps.length > 1) autoplayIdx = (autoplayIdx + 1) % steps.length;
    render();
  }

  // Called from game.js after a live move lands.
  function onLiveMove(tipNode) {
    if (destroyed || !tipNode || !tipNode.parent) return;
    if (tipNode.parent.fen !== targetFen) return; // not a single move from our position
    const from = tipNode.from;
    const to = tipNode.to;
    const promo = (tipNode.uci && tipNode.uci[4]) || '';
    if (!from || !to) return;
    for (let i = 0; i < lines.length; i++) {
      const u = lines[i] && lines[i].pvUci && lines[i].pvUci[0];
      if (!u) continue;
      if (u.slice(0, 2) === from && u.slice(2, 4) === to && (!u[4] || !promo || u[4] === promo)) {
        matchedBanner = { lineIdx: i, until: Date.now() + MATCH_BANNER_MS };
        selectedLine = i;
        rebuildSteps();
        autoplayIdx = 0;
        break;
      }
    }
    render();
  }

  function playerName(color) {
    const p = color === 'black' ? getContext().players?.[1] : getContext().players?.[0];
    return (p && p.name) || (color === 'black' ? 'Black' : 'White');
  }
  function clockOf(color) {
    const ctx = getContext();
    return color === 'black' ? ctx.blackClock : ctx.whiteClock;
  }
  // mm:ss (or h:mm:ss) for an elapsed think, via the clock formatter.
  function fmtThink(sec) {
    return formatClock(Math.max(0, Math.floor(sec)) * 100);
  }
  function moveNumberOf(fen) {
    const n = fen && fen.split(' ')[5];
    return n ? Number(n) : null;
  }

  // A player strip (colour chip · name · clock) above/below the imagined board.
  function playerRow(color) {
    const row = el('mr-player');
    row.append(el(`mr-chip mr-chip-${color}`), el('mr-player-name', playerName(color)));
    const clk = clockOf(color);
    if (clk != null) row.append(el('mr-player-clock', formatClock(clk)));
    return row;
  }

  function boardStep(orientation) {
    if (steps.length <= 1) rebuildSteps();
    const wrap = el('mr-board');
    const step = steps[Math.min(autoplayIdx, steps.length - 1)] || steps[0];
    const fen = step.fen || targetFen;
    if (!fen) return wrap; // no position resolved yet — empty board, never pass null
    renderBoard(wrap, {
      fen,
      orientation,
      lastMove: step.from ? { from: step.from, to: step.to } : null,
    });
    return wrap;
  }

  // The "imagined, not played" board framed by both players' names + clocks.
  function imaginedBoard(ctx) {
    const wrap = el('mr-imagined');
    wrap.append(el('mr-imagined-label', 'Imagined · not played'));
    const topColor = ctx.orientation === 'black' ? 'white' : 'black';
    const botColor = topColor === 'white' ? 'black' : 'white';
    wrap.append(playerRow(topColor), boardStep(ctx.orientation), playerRow(botColor));
    return wrap;
  }

  function render() {
    if (destroyed) return;
    const ctx = getContext();
    cardEl.replaceChildren(el('insight-card-title', 'Mind Reader'));
    if (!ctx.enabled) return;

    if (bannerActive()) {
      const line = lines[matchedBanner.lineIdx];
      const san = line && line.pvUci ? pvToSan(line.fen, line.pvUci.slice(0, 1), 1) : '';
      cardEl.append(el('mr-banner', `✓ Predicted — ${san} played`));
      cardEl.append(imaginedBoard(ctx));
      return;
    }
    if (!ctx.live) {
      cardEl.append(el('mr-note', 'Mind Reader works during a live game.'));
      return;
    }
    if (!ctx.atTip) {
      cardEl.append(el('mr-note', 'Go to the latest move to read the live think.'));
      return;
    }

    const thinkSec = ctx.lastUpdateAt ? (Date.now() - ctx.lastUpdateAt) / 1000 : 0;
    if (thinkSec < THINK_THRESHOLD_SEC) {
      // Count up toward the activation cut-off so the wait is visible, e.g. 0:45 / 1:00.
      const wait = el('mr-wait');
      wait.append(el('mr-wait-label', 'Mind Reader reads once the think passes'));
      wait.append(
        el('mr-wait-time', `${fmtThink(thinkSec)} / ${fmtThink(THINK_THRESHOLD_SEC)}`),
      );
      const bar = el('mr-wait-bar');
      const fill = el('mr-wait-fill');
      fill.style.width = `${Math.min(100, (thinkSec / THINK_THRESHOLD_SEC) * 100).toFixed(1)}%`;
      bar.append(fill);
      wait.append(bar);
      cardEl.append(wait);
      return;
    }

    const side = sideToMoveOf(targetFen);
    const moveNo = moveNumberOf(targetFen);

    // Thinking header: big player name + elapsed think time, and the move number.
    const think = el('mr-think');
    think.append(el('mr-think-name', playerName(side)));
    think.append(el('mr-think-time', `Thinking ${fmtThink(thinkSec)}`));
    cardEl.append(think);
    if (moveNo) cardEl.append(el('mr-move', `Move ${moveNo}`));

    if (!lines.some((l) => l && l.pvUci)) {
      cardEl.append(el('mr-note', 'Reading the position…'));
      cardEl.append(imaginedBoard(ctx));
      return;
    }

    cardEl.append(el('mr-cand-label', lineDepth ? `Candidate lines · depth ${lineDepth}` : 'Candidate lines'));
    const linesEl = el('mr-cands');
    lines.forEach((line, i) => {
      if (!line || !line.pvUci) return;
      const row = el('mr-cand' + (i === selectedLine ? ' selected' : ''));
      row.append(
        el('mr-cand-eval', formatEval(line.white)),
        el('mr-cand-line', pvToSan(line.fen, line.pvUci, i === selectedLine ? MAX_PLIES : 2)),
      );
      row.addEventListener('click', () => {
        selectedLine = i;
        autoplayIdx = 0;
        rebuildSteps();
        render();
      });
      linesEl.append(row);
    });
    cardEl.append(linesEl);
    cardEl.append(imaginedBoard(ctx));
  }

  const timer = setInterval(tick, 1000);
  tick(); // sets targetFen from the live tip before the first paint

  function destroy() {
    destroyed = true;
    clearInterval(timer);
    offInfo();
    document.removeEventListener('visibilitychange', onVisibility);
  }

  return { onLiveMove, destroy };
}

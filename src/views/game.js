// Game viewer (SPEC §5.4, §5.5): three columns — game list · board + player
// bars · engine box + move list + controls. Players from E; moves/clocks/evals
// from G then the live stream (F). Analyze runs Stockfish 19 lite in a Worker.
import { getRound, getRoundPgn } from '../api/lichess.js';
import { parseRoundGame, pvToSan } from '../lib/pgn.js';
import {
  buildTree,
  spineTip,
  endOfLine,
  isOnMainline,
  isAttached,
  addMove,
  reconcileMainline,
  promote,
  promoteToMainline,
  deleteFrom,
} from '../lib/gameTree.js';
import { renderBoard } from '../ui/board.js';
import { renderPlayerBar } from '../ui/playerBar.js';
import { renderMoveList } from '../ui/moveList.js';
import { renderEvalBar } from '../ui/evalBar.js';
import {
  renderGameList,
  patchGameRow,
  startClockTicker,
} from '../ui/gameList.js';
import { startLiveRound, liveInfo, sideToMoveOf } from '../live/liveRound.js';
import { liveCentis } from '../lib/time.js';
import { Engine } from '../engine/engine.js';
import { toWhiteScore, formatEval, whiteScoreToEv } from '../lib/eval.js';
import { SITE_NAME } from '../config.js';
import { skeleton, errorState } from '../ui/states.js';

function gameSkeleton() {
  const view = document.createElement('div');
  view.className = 'game-view';
  const center = document.createElement('div');
  center.className = 'gv-center';
  center.append(skeleton('sk-bar'), skeleton('sk-board'), skeleton('sk-bar'));
  const right = document.createElement('div');
  right.className = 'gv-right';
  for (let i = 0; i < 8; i++) right.append(skeleton('sk-line'));
  view.append(document.createElement('div'), center, right);
  return view;
}

export function renderGame(main, { tourId, roundId, gameId }) {
  const host = document.createElement('div');
  main.append(host);

  function load() {
    host.replaceChildren(gameSkeleton());
    Promise.all([getRound(roundId), getRoundPgn(roundId)])
      .then(([e, pgnText]) => {
        const game = (e.games || []).find((g) => g.id === gameId);
        const parsed = parseRoundGame(pgnText, gameId);
        const wrap = document.createElement('div');
        wrap.className = 'game-view';
        host.replaceChildren(wrap);
        renderViewer(wrap, { e, game, parsed, tourId, roundId, gameId });
      })
      .catch((err) => {
        console.error('[game] load failed:', err);
        host.replaceChildren(errorState('Could not load this game.', load));
      });
  }
  load();
}

function renderViewer(wrap, { e, game, parsed, tourId, roundId, gameId }) {
  wrap.replaceChildren();

  const players = game?.players || [{}, {}];
  const photos = e.photos || {}; // endpoint E: fideId → { small, medium, ... }
  if (players[0]?.name && players[1]?.name) {
    document.title = `${players[0].name} – ${players[1].name} · ${SITE_NAME}`;
  }
  const roundLive = !!e.round?.ongoing;
  let status = game?.status || parsed?.headers?.Result || '*';
  let liveEntry = { lastUpdateAt: Date.now() - (game?.thinkTime || 0) * 1000 };

  // The game tree is the source of truth; `state.node` is the shown position.
  let tree = parsed ? buildTree(parsed) : null; // { root, mainlineNodes }
  const state = { node: tree ? spineTip(tree) : null, orientation: 'white' };

  // Analysis state.
  const MULTIPV = 3; // top lines shown while analysing
  const SWEEP_DELAY = 1000; // let the live headline populate before the sweep
  let engine = null;
  let analyzeOn = false;
  let lines = []; // index 0..MULTIPV-1 -> { white, depth, pvUci, fen }
  let lastShownFen = null;
  let analyseTimer = null;
  let allRunning = false; // the all-moves sweep is running
  let allCancel = false;
  let sweepTimer = null; // pending (delayed) sweep kick

  // --- Columns --------------------------------------------------------------
  const left = document.createElement('div');
  left.className = 'gv-left';
  renderGameList(left, {
    round: e.round,
    games: e.games,
    tourId,
    roundId,
    backHref: `#/t/${tourId}/${roundId}`,
    currentGameId: gameId,
  });

  const center = document.createElement('div');
  center.className = 'gv-center';
  const topSlot = document.createElement('div');
  const boardRow = document.createElement('div');
  boardRow.className = 'board-row';
  const evalBarWrap = document.createElement('div');
  evalBarWrap.className = 'eval-bar-wrap';
  evalBarWrap.hidden = true;
  const boardWrap = document.createElement('div');
  boardWrap.className = 'board-wrap';
  boardRow.append(evalBarWrap, boardWrap);
  const botSlot = document.createElement('div');
  center.append(topSlot, boardRow, botSlot);

  const right = document.createElement('div');
  right.className = 'gv-right';

  // Engine box. Header row: [switch] [big eval] … [SF 19 lite · depth].
  const engineBox = document.createElement('div');
  engineBox.className = 'engine-box';
  const engineHead = document.createElement('div');
  engineHead.className = 'engine-head';
  const analyzeSwitch = document.createElement('button');
  analyzeSwitch.type = 'button';
  analyzeSwitch.className = 'engine-switch';
  analyzeSwitch.setAttribute('role', 'switch');
  analyzeSwitch.setAttribute('aria-checked', 'false');
  analyzeSwitch.setAttribute('aria-label', 'Analyze');
  analyzeSwitch.title = 'Analyze';
  const switchKnob = document.createElement('span');
  switchKnob.className = 'engine-switch-knob';
  analyzeSwitch.append(switchKnob);
  const evalText = document.createElement('div');
  evalText.className = 'eval-text off';
  evalText.textContent = 'Analyze'; // label beside the switch while off
  const infoLine = document.createElement('div');
  infoLine.className = 'engine-info';
  engineHead.append(analyzeSwitch, evalText, infoLine);
  const linesEl = document.createElement('div');
  linesEl.className = 'engine-lines';
  engineBox.append(engineHead, linesEl);

  const liveBtn = document.createElement('button');
  liveBtn.type = 'button';
  liveBtn.className = 'live-btn';
  liveBtn.textContent = '● Live';
  liveBtn.hidden = true;
  liveBtn.addEventListener('click', () => tree && go(spineTip(tree)));
  const moves = document.createElement('div');
  moves.className = 'gv-moves';
  const controls = document.createElement('div');
  controls.className = 'gv-controls';
  // Controls sit above the move list so the nav arrows stay pinned (§5.4/§Phase 3);
  // the move list is the only part of the right column that scrolls.
  right.append(engineBox, liveBtn, controls, moves);

  wrap.append(left, center, right);

  // --- Navigation -----------------------------------------------------------
  const go = (node) => {
    if (!node) return;
    state.node = node;
    draw();
  };
  const flip = () => {
    state.orientation = state.orientation === 'white' ? 'black' : 'white';
    draw();
  };
  for (const [label, title, fn] of [
    ['⏮', 'First (Home)', () => go(tree?.root)],
    ['◀', 'Previous (←)', () => go(state.node?.parent)],
    ['▶', 'Next (→)', () => go(state.node?.children[0])],
    ['⏭', 'Last (End)', () => go(state.node && endOfLine(state.node))],
    ['⇅', 'Flip (f)', flip],
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gv-btn';
    b.textContent = label;
    b.title = title;
    b.addEventListener('click', fn);
    controls.append(b);
  }

  // --- Variation context menu (Phase 5b) ------------------------------------
  let ctxMenu = null;
  function closeCtxMenu() {
    if (ctxMenu) {
      ctxMenu.remove();
      ctxMenu = null;
    }
  }
  function openCtxMenu(node, x, y) {
    closeCtxMenu();
    ctxMenu = document.createElement('div');
    ctxMenu.className = 'ctx-menu';
    const items = [
      ['Promote', () => promote(tree, node)],
      ['Make main line', () => promoteToMainline(tree, node)],
      [
        'Delete from here',
        () => {
          const parent = node.parent;
          if (deleteFrom(tree, node) && !isAttached(tree, state.node)) {
            state.node = parent; // current node was in the deleted subtree
          }
        },
      ],
    ];
    for (const [label, fn] of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ctx-item';
      b.textContent = label;
      b.addEventListener('click', () => {
        fn();
        closeCtxMenu();
        draw();
      });
      ctxMenu.append(b);
    }
    ctxMenu.style.left = x + 'px';
    ctxMenu.style.top = y + 'px';
    document.body.append(ctxMenu);
  }
  moves.addEventListener('contextmenu', (ev) => {
    const el = ev.target.closest('.ml-move');
    if (!el || !el._node || !tree) return;
    if (isOnMainline(tree, el._node)) return; // only variation moves get the menu
    ev.preventDefault();
    openCtxMenu(el._node, ev.clientX, ev.clientY);
  });
  const onDocClick = () => closeCtxMenu();
  document.addEventListener('click', onDocClick);

  // --- Clocks ---------------------------------------------------------------
  function clockFor(color) {
    if (!tree || !state.node) return null;
    const node = state.node;
    const base = color === 'white' ? node.clkWhite : node.clkBlack;
    if (base == null) return null;
    if (roundLive && status === '*' && node === spineTip(tree)) {
      if (color === sideToMoveOf(node.fen)) {
        return liveCentis(base, liveEntry.lastUpdateAt);
      }
    }
    return base;
  }

  function drawBars() {
    const flipped = state.orientation === 'black';
    const topColor = flipped ? 'white' : 'black';
    const botColor = flipped ? 'black' : 'white';
    const topPlayer = topColor === 'white' ? players[0] : players[1];
    const botPlayer = botColor === 'white' ? players[0] : players[1];
    topSlot.replaceChildren(
      renderPlayerBar({ player: topPlayer, status, color: topColor, clock: clockFor(topColor), photos }),
    );
    botSlot.replaceChildren(
      renderPlayerBar({ player: botPlayer, status, color: botColor, clock: clockFor(botColor), photos }),
    );
  }

  function renderMoves() {
    if (!tree) {
      moves.replaceChildren();
      return;
    }
    renderMoveList(moves, {
      root: tree.root,
      mainlineNodes: tree.mainlineNodes,
      currentNode: state.node,
      onPick: go,
      result: status,
      exploring: !isOnMainline(tree, state.node),
    });
  }

  // --- Analysis UI ----------------------------------------------------------
  // The eval bar and big eval text follow line 1 (the best line).
  function bestLine() {
    return lines[0] || null;
  }

  function updateEngineUI() {
    const best = bestLine();
    evalText.textContent = analyzeOn ? formatEval(best?.white) : 'Analyze';
    evalText.classList.toggle('off', !analyzeOn);
    infoLine.textContent = analyzeOn
      ? `Stockfish 19 lite · depth ${best?.depth ?? 0}` +
        (allRunning ? ' · analysing moves…' : '')
      : '';
    linesEl.replaceChildren();
    if (!analyzeOn) return;
    for (const line of lines) {
      if (!line?.pvUci) continue;
      const row = document.createElement('div');
      row.className = 'engine-line';
      const score = document.createElement('span');
      score.className = 'engine-line-eval';
      score.textContent = formatEval(line.white);
      const moves = document.createElement('span');
      moves.className = 'engine-line-moves';
      moves.textContent = pvToSan(line.fen, line.pvUci, 8); // engine SAN, safe
      row.append(score, moves);
      linesEl.append(row);
    }
  }

  function updateEvalBar() {
    if (analyzeOn && tree) {
      evalBarWrap.hidden = false;
      renderEvalBar(evalBarWrap, bestLine()?.white ?? null, state.orientation);
    } else {
      evalBarWrap.hidden = true;
      evalBarWrap.replaceChildren();
    }
  }

  function onEngineInfo(info) {
    if (!analyzeOn || allRunning || !tree || !state.node) return;
    if (info.fen !== state.node.fen) return; // stale
    const idx = (info.multipv || 1) - 1;
    if (idx < 0 || idx >= MULTIPV) return;
    const white = toWhiteScore(info.score, sideToMoveOf(info.fen));
    lines[idx] = { white, depth: info.depth, pvUci: info.pvUci, fen: info.fen };
    if (idx === 0) state.node.eval = whiteScoreToEv(white); // show on the current node
    updateEngineUI();
    updateEvalBar();
  }

  async function ensureEngine() {
    if (!engine) {
      engine = new Engine();
      await engine.init();
      engine.onInfo(onEngineInfo);
    }
    return engine;
  }

  function scheduleAnalyse() {
    clearTimeout(analyseTimer);
    analyseTimer = setTimeout(() => {
      if (!analyzeOn || allRunning || !tree || !state.node || !engine) return;
      engine.analyse(state.node.fen, { depth: 22, multipv: MULTIPV }).catch(() => {});
    }, 150);
  }

  function setSwitch(on) {
    analyzeSwitch.classList.toggle('on', on);
    analyzeSwitch.setAttribute('aria-checked', String(on));
  }

  async function toggleAnalyze() {
    analyzeOn = !analyzeOn;
    setSwitch(analyzeOn);
    if (analyzeOn) {
      lines = [];
      lastShownFen = state.node ? state.node.fen : null;
      updateEngineUI();
      updateEvalBar();
      try {
        await ensureEngine();
      } catch (err) {
        console.error('[engine] init failed:', err);
        analyzeOn = false;
        setSwitch(false);
        evalText.textContent = 'Engine failed to load';
        return;
      }
      scheduleAnalyse(); // live headline for the shown position, first
      kickSweep(); // then fill the move-list evals in the background
    } else {
      clearTimeout(analyseTimer);
      clearTimeout(sweepTimer);
      sweepTimer = null;
      allCancel = true; // stop any running sweep
      if (engine) engine.stop();
      lines = [];
      updateEngineUI();
      updateEvalBar();
    }
  }
  analyzeSwitch.addEventListener('click', toggleAnalyze);

  // Background "analyse every move" sweep (depth 12, best line only), kicked a
  // moment after the live analysis so the headline eval shows first. Skips plies
  // that already have an eval; `n` is read live, so moves added mid-sweep are
  // covered too. Cancelled when Analyze goes off.
  function kickSweep() {
    if (allRunning || sweepTimer) return;
    sweepTimer = setTimeout(() => {
      sweepTimer = null;
      runSweep();
    }, SWEEP_DELAY);
  }

  async function runSweep() {
    if (allRunning || !analyzeOn || !tree || tree.mainlineNodes.length < 2 || !engine) return;
    allRunning = true;
    allCancel = false;
    updateEngineUI(); // show the "· analysing moves…" hint
    try {
      await engine.stop(); // suspend the live analysis
      const nodes = tree.mainlineNodes; // grows in place as live moves arrive
      for (let p = 1; p < nodes.length; p++) {
        if (allCancel || !analyzeOn) break;
        const node = nodes[p];
        if (node.swept) continue; // already engine-evaluated
        const info = await engine.analyse(node.fen, { depth: 12, multipv: 1 });
        if (info?.score) {
          node.eval = whiteScoreToEv(toWhiteScore(info.score, sideToMoveOf(node.fen)));
          node.swept = true;
          renderMoves();
        }
      }
    } catch (err) {
      console.error('[engine] move sweep failed:', err);
    } finally {
      allRunning = false;
      updateEngineUI();
      if (analyzeOn) scheduleAnalyse(); // resume live on the shown position
    }
  }

  // A move played on the board → add it to the tree (variation) and go there.
  function onBoardMove(from, to, promotion) {
    if (!tree || !state.node) return;
    const child = addMove(state.node, { from, to, promotion });
    if (child) go(child);
  }

  // --- Draw -----------------------------------------------------------------
  function draw() {
    closeCtxMenu();
    const atTip = tree && state.node === spineTip(tree);
    const exploring = tree && state.node && !isOnMainline(tree, state.node);
    drawBars();
    if (roundLive && status === '*' && tree && !atTip) {
      liveBtn.hidden = false;
      liveBtn.textContent = '● Live';
    } else if (exploring) {
      liveBtn.hidden = false;
      liveBtn.textContent = '↩ Back to game';
    } else {
      liveBtn.hidden = true;
    }

    if (!tree || !state.node) {
      boardWrap.textContent = 'Moves not available for this game yet.';
      moves.replaceChildren();
      return;
    }
    renderBoard(boardWrap, {
      fen: state.node.fen,
      orientation: state.orientation,
      lastMove:
        state.node.from && state.node.to
          ? { from: state.node.from, to: state.node.to }
          : null,
      checkSquare: state.node.check,
      interactive: true,
      onMove: onBoardMove,
    });
    renderMoves();

    if (analyzeOn) {
      const fen = state.node.fen;
      if (fen !== lastShownFen) {
        lastShownFen = fen;
        lines = []; // position changed — await fresh evals
        scheduleAnalyse();
      }
      updateEngineUI();
      updateEvalBar();
    }
  }

  draw();

  // --- Keyboard -------------------------------------------------------------
  const onKey = (ev) => {
    if (ev.target && /^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) return;
    switch (ev.key) {
      case 'ArrowLeft': go(state.node?.parent); ev.preventDefault(); break;
      case 'ArrowRight': go(state.node?.children[0]); ev.preventDefault(); break;
      case 'Home': go(tree?.root); ev.preventDefault(); break;
      case 'End': go(state.node && endOfLine(state.node)); ev.preventDefault(); break;
      case 'f': case 'F': flip(); break;
      default: break;
    }
  };
  window.addEventListener('keydown', onKey);

  // --- Live (stream F) ------------------------------------------------------
  const cleanups = [
    () => window.removeEventListener('keydown', onKey),
    () => document.removeEventListener('click', onDocClick),
    closeCtxMenu,
    () => {
      clearTimeout(analyseTimer);
      clearTimeout(sweepTimer);
      if (engine) engine.terminate();
    },
  ];

  if (roundLive) {
    const thinkById = new Map((e.games || []).map((g) => [g.id, g.thinkTime || 0]));
    const live = startLiveRound(roundId, {
      initialThink: (id) => thinkById.get(id) || 0,
      onGame: (id, entry) => {
        if (entry.parsed) {
          patchGameRow(left, id, liveInfo(entry.parsed, entry.lastUpdateAt));
        }
        if (id !== gameId || !entry.parsed) return;
        parsed = entry.parsed;
        const result = parsed.headers.Result;
        status = result && result !== '*' ? result : '*';
        liveEntry = entry;
        if (!tree) {
          tree = buildTree(parsed);
          state.node = spineTip(tree);
        } else {
          const wasAtTip = state.node === spineTip(tree);
          const ok = reconcileMainline(tree, parsed);
          if (!ok) {
            // Broadcast correction/takeback — rebuild, keep the viewer near its ply.
            const ply = state.node ? state.node.ply : 0;
            tree = buildTree(parsed);
            state.node =
              tree.mainlineNodes[Math.min(ply, tree.mainlineNodes.length - 1)] || tree.root;
          } else if (wasAtTip) {
            state.node = spineTip(tree); // follow live
          }
        }
        draw();
        if (analyzeOn) kickSweep(); // evaluate the newly-arrived move(s)
      },
    });
    const stopListTick = startClockTicker(left);
    const barTick = setInterval(drawBars, 1000);
    cleanups.push(live.close, stopListTick, () => clearInterval(barTick));
  }

  window.addEventListener('hashchange', () => cleanups.forEach((fn) => fn()), {
    once: true,
  });
}

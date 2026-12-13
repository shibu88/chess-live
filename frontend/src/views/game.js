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
import { createEngineQueue } from '../insights/engineQueue.js';
import { createMindReader } from '../insights/mindReader.js';
import { createWinChances } from '../insights/winChances.js';
import { createStats } from '../insights/stats.js';
import { createPredicted } from '../insights/predictor.js';
import { toWhiteScore, formatEval, whiteScoreToEv } from '../lib/eval.js';
import { SITE_NAME } from '../config.js';
import { skeleton, errorState } from '../ui/states.js';

// --- localStorage helpers (always wrapped — SPEC browser-storage rule) ------
const INSIGHTS_KEY = 'cl:insights';
// Insight features default on; a false here means the user switched one off.
const INSIGHT_DEFAULTS = { winChances: true, predicted: true, mindReader: true, stats: true };
function loadInsightPrefs() {
  try {
    const raw = localStorage.getItem(INSIGHTS_KEY);
    return raw ? { ...INSIGHT_DEFAULTS, ...JSON.parse(raw) } : { ...INSIGHT_DEFAULTS };
  } catch {
    return { ...INSIGHT_DEFAULTS };
  }
}
function saveInsightPrefs(prefs) {
  try {
    localStorage.setItem(INSIGHTS_KEY, JSON.stringify(prefs));
  } catch {
    /* private mode / blocked — ignore */
  }
}

// A placeholder card for an insight feature not built yet.
function insightCard(title) {
  const card = document.createElement('div');
  card.className = 'insight-card';
  const h = document.createElement('div');
  h.className = 'insight-card-title';
  h.textContent = title; // untrusted-text pattern (constant here)
  const body = document.createElement('div');
  body.className = 'insight-card-body';
  body.textContent = 'Coming soon';
  card.append(h, body);
  return card;
}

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
  // Per-move increment (centiseconds) from the TimeControl header, for think times.
  const incMatch = (parsed?.headers?.TimeControl || '').match(/\+(\d+)/);
  const incrementCentis = incMatch ? Number(incMatch[1]) * 100 : 0;

  // Analysis state.
  const MULTIPV = 3; // top lines shown while analysing
  const SWEEP_DELAY = 1000; // let the live headline populate before the sweep
  // Shared engine access: Analyze (and later insight features) route through one
  // queue so searches don't clash — one job at a time, newest request wins.
  const engineQueue = createEngineQueue();
  let engineReady = false;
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
  // Stockfish eval bar along the board's left edge (shown only while Analyze is
  // on). Win chances now live in the Insights tab, not beside the board.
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

  // --- Tabs: Moves (default) · Insights · Stats -----------------------------
  // Insight features are scaffolding only; the Moves pane keeps every existing
  // node so Analyze, nav, live-follow and keyboard work unchanged.
  const insightPrefs = loadInsightPrefs();

  const tabsBar = document.createElement('div');
  tabsBar.className = 'gv-tabs';
  const panes = {};
  const tabBtns = {};
  function makePane(name) {
    const pane = document.createElement('div');
    pane.className = `gv-pane gv-pane-${name}`;
    panes[name] = pane;
    return pane;
  }

  const movesPane = makePane('moves');
  movesPane.append(engineBox, liveBtn, controls, moves);

  const insightsPane = makePane('insights');
  // Settings row: one on/off switch per insight feature (persisted).
  const settingsRow = document.createElement('div');
  settingsRow.className = 'insight-settings';
  const SETTINGS = [
    ['winChances', 'Win Chances'],
    ['predicted', 'Predicted move'],
    ['mindReader', 'Mind Reader'],
    ['stats', 'Stats'],
  ];
  for (const [key, label] of SETTINGS) {
    const item = document.createElement('label');
    item.className = 'insight-set';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = insightPrefs[key] !== false;
    box.addEventListener('change', () => {
      insightPrefs[key] = box.checked;
      saveInsightPrefs(insightPrefs);
      applyInsightPrefs();
    });
    const text = document.createElement('span');
    text.textContent = label; // untrusted-text pattern (constant here)
    item.append(box, text);
    settingsRow.append(item);
  }
  const winChancesCard = insightCard('Win Chances');
  const predictedCard = insightCard('Predicted move');
  const mindReaderCard = insightCard('Mind Reader');
  insightsPane.append(settingsRow, winChancesCard, predictedCard, mindReaderCard);

  const statsPane = makePane('stats'); // cards are built by createStats (below)

  for (const [name, label] of [
    ['moves', 'Moves'],
    ['insights', 'Insights'],
    ['stats', 'Stats'],
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gv-tab';
    b.textContent = label;
    b.addEventListener('click', () => setTab(name));
    tabBtns[name] = b;
    tabsBar.append(b);
  }

  let activeTab = 'moves';
  function setTab(name) {
    activeTab = name;
    for (const key of Object.keys(panes)) {
      const on = key === name;
      panes[key].classList.toggle('active', on);
      panes[key].hidden = !on;
      tabBtns[key].classList.toggle('active', on);
    }
  }

  // Apply the on/off prefs: hide a feature's placeholder immediately.
  function applyInsightPrefs() {
    winChancesCard.hidden = insightPrefs.winChances === false;
    predictedCard.hidden = insightPrefs.predicted === false;
    mindReaderCard.hidden = insightPrefs.mindReader === false;
    const statsOff = insightPrefs.stats === false;
    tabBtns.stats.hidden = statsOff;
    panes.stats.hidden = statsOff || activeTab !== 'stats';
    if (statsOff && activeTab === 'stats') setTab('moves');
  }

  right.append(tabsBar, movesPane, insightsPane, statsPane);
  setTab('moves');
  applyInsightPrefs();

  // Mind Reader reads live context through this closure (values are read fresh
  // each tick; `tree`/`status`/`liveEntry` are reassigned by the live stream).
  const mindReader = createMindReader(mindReaderCard, {
    engineQueue,
    getContext: () => {
      const tip = tree ? spineTip(tree) : null;
      return {
        enabled: insightPrefs.mindReader !== false,
        live: roundLive && status === '*',
        atTip: !!(tree && state.node === tip),
        tipFen: tip ? tip.fen : null,
        tipNode: tip,
        orientation: state.orientation,
        lastUpdateAt: liveEntry.lastUpdateAt,
        players,
        whiteClock: clockFor('white'),
        blackClock: clockFor('black'),
        analyzeOn,
        allRunning,
      };
    },
  });

  // Win Chances card in the Insights pane (White / Draw / Black win% by player).
  const winChances = createWinChances({
    card: winChancesCard,
    engineQueue,
    getContext: () => {
      const wc = clockFor('white');
      const bc = clockFor('black');
      return {
        enabled: insightPrefs.winChances !== false,
        active: activeTab === 'insights',
        fen: state.node ? state.node.fen : null,
        ply: state.node ? state.node.ply : null,
        whiteSec: wc == null ? null : wc / 100,
        blackSec: bc == null ? null : bc / 100,
        whiteRating: players[0] ? players[0].rating : null,
        blackRating: players[1] ? players[1].rating : null,
        whiteName: players[0] ? players[0].name : null,
        blackName: players[1] ? players[1].name : null,
        allRunning,
      };
    },
  });

  // Stats tab cards (time graph, longest thinks, top engine moves, tension, trap).
  // The engine card only works while the Stats tab is visible (`active`).
  const stats = createStats({
    pane: statsPane,
    engineQueue,
    getContext: () => ({
      enabled: insightPrefs.stats !== false,
      active: activeTab === 'stats',
      fen: state.node ? state.node.fen : null,
      mainlineNodes: tree ? tree.mainlineNodes : null,
      currentNode: state.node,
      orientation: state.orientation,
      players,
      increment: incrementCentis,
      analyzeOn,
      allRunning,
    }),
  });

  // Predicted move (Maia-2, in its own worker). Loads lazily when the Insights
  // tab is open with Predictor on; scored against real moves via onLiveMove.
  const predicted = createPredicted(predictedCard, {
    engineQueue,
    getContext: () => ({
      enabled: insightPrefs.predicted !== false,
      active: activeTab === 'insights',
      fen: state.node ? state.node.fen : null,
      sideToMove: state.node ? sideToMoveOf(state.node.fen) : 'white',
      whiteRating: players[0] ? players[0].rating : null,
      blackRating: players[1] ? players[1].rating : null,
      whiteName: players[0] ? players[0].name : null,
      blackName: players[1] ? players[1].name : null,
    }),
  });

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
    const glyph = document.createElement('span');
    glyph.setAttribute('aria-hidden', 'true'); // symbol is decorative; name comes from aria-label
    glyph.textContent = label;
    b.append(glyph);
    b.title = title;
    b.setAttribute('aria-label', title);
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
    if (!engineReady) {
      engineQueue.onInfo(onEngineInfo);
      await engineQueue.ensureReady();
      engineReady = true;
    }
    return engineQueue;
  }

  function scheduleAnalyse() {
    clearTimeout(analyseTimer);
    analyseTimer = setTimeout(() => {
      if (!analyzeOn || allRunning || !tree || !state.node || !engineReady) return;
      engineQueue.analyse(state.node.fen, { depth: 22, multipv: MULTIPV }).catch(() => {});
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
      if (engineReady) engineQueue.stop();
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
    if (allRunning || !analyzeOn || !tree || tree.mainlineNodes.length < 2 || !engineReady) return;
    allRunning = true;
    allCancel = false;
    updateEngineUI(); // show the "· analysing moves…" hint
    try {
      await engineQueue.stop(); // suspend the live analysis
      const nodes = tree.mainlineNodes; // grows in place as live moves arrive
      for (let p = 1; p < nodes.length; p++) {
        if (allCancel || !analyzeOn) break;
        const node = nodes[p];
        if (node.swept) continue; // already engine-evaluated
        const info = await engineQueue.analyse(node.fen, { depth: 12, multipv: 1 });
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
      mindReader.destroy();
      winChances.destroy();
      stats.destroy();
      predicted.destroy();
      engineQueue.terminate();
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
        mindReader.onLiveMove(spineTip(tree)); // flag a matched line + reset
    predicted.onLiveMove(spineTip(tree)); // score the Maia prediction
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

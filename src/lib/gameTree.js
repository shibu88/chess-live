// Game tree for the viewer (Phase 5). The mainline (from the broadcast PGN) is
// the chain of first-children from the root; user moves append later children
// (variations). One node = one position. Built with chess.js (no new deps).
import { Chess } from 'chess.js';

let _id = 0;
const nid = () => ++_id;

function kingSquare(chess, color) {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}

// A node for mainline ply p, read from a parsed game (pgn.js arrays).
function mainlineNode(parent, parsed, p) {
  const lm = parsed.lastMove[p] || {};
  return {
    id: nid(),
    parent,
    children: [],
    san: parsed.sans[p - 1],
    uci: lm.from && lm.to ? lm.from + lm.to : null,
    from: lm.from || null,
    to: lm.to || null,
    fen: parsed.fens[p],
    check: parsed.check[p] || null,
    ply: p,
    moveNumber: Math.ceil(p / 2),
    clkWhite: parsed.clockWhite[p],
    clkBlack: parsed.clockBlack[p],
    eval: parsed.evals[p] ?? null,
    swept: false, // true once the engine sweep has evaluated it
    mainline: true,
  };
}

/** Build a tree from a parsed game. Returns { root, mainlineNodes }. */
export function buildTree(parsed) {
  const root = {
    id: nid(),
    parent: null,
    children: [],
    san: null,
    uci: null,
    from: null,
    to: null,
    fen: parsed.fens[0],
    check: parsed.check[0] || null,
    ply: 0,
    moveNumber: 0,
    clkWhite: parsed.clockWhite[0],
    clkBlack: parsed.clockBlack[0],
    eval: parsed.evals[0] ?? null,
    swept: false,
    mainline: true,
  };
  const mainlineNodes = [root];
  let prev = root;
  for (let p = 1; p < parsed.fens.length; p++) {
    const node = mainlineNode(prev, parsed, p);
    prev.children.push(node);
    mainlineNodes.push(node);
    prev = node;
  }
  return { root, mainlineNodes };
}

/** Deepest node reached by following first-children (the broadcast mainline). */
export function mainlineTip(root) {
  let n = root;
  while (n.children[0]) n = n.children[0];
  return n;
}

/** End of the line the node is on (follow first-children from here). */
export function endOfLine(node) {
  let n = node;
  while (n.children[0]) n = n.children[0];
  return n;
}

/** Last node of the broadcast mainline "spine" (not reordered by promote). */
export function spineTip(tree) {
  const m = tree.mainlineNodes;
  return m[m.length - 1];
}

/**
 * True when the node is a broadcast mainline move (on the spine). Membership,
 * so it stays correct after promote/delete reorder the display children.
 */
export function isOnMainline(tree, node) {
  return !!node && tree.mainlineNodes[node.ply] === node;
}

// --- Variation ops (Phase 5b) ----------------------------------------------
// These reorder/trim the DISPLAY children only; the spine (mainlineNodes) is
// left untouched so the compact view, reconcile and "back to live" are safe.

/** Make `node` the first child of its parent (display mainline at that branch). */
export function promote(tree, node) {
  const p = node && node.parent;
  if (!p) return false;
  const i = p.children.indexOf(node);
  if (i <= 0) return false;
  p.children.splice(i, 1);
  p.children.unshift(node);
  return true;
}

/** Promote `node` and every ancestor, so its line is the display mainline. */
export function promoteToMainline(tree, node) {
  let changed = false;
  let n = node;
  while (n && n.parent) {
    const p = n.parent;
    const i = p.children.indexOf(n);
    if (i > 0) {
      p.children.splice(i, 1);
      p.children.unshift(n);
      changed = true;
    }
    n = p;
  }
  return changed;
}

/** Delete `node` and its subtree. Refuses the root and broadcast (spine) moves. */
export function deleteFrom(tree, node) {
  const p = node && node.parent;
  if (!p) return false; // can't delete the root
  if (isOnMainline(tree, node)) return false; // never delete a broadcast move
  const i = p.children.indexOf(node);
  if (i < 0) return false;
  p.children.splice(i, 1);
  node.parent = null; // detach, so isAttached() correctly reports it as gone
  return true;
}

/** True while `node` is still attached to the tree (not in a deleted subtree). */
export function isAttached(tree, node) {
  let n = node;
  while (n && n.parent) n = n.parent;
  return n === tree.root;
}

/**
 * Play a move from `node`. Returns the resulting child (an existing one if the
 * move was already there, else a new variation), or null if the move is illegal.
 */
export function addMove(node, { from, to, promotion }) {
  const chess = new Chess(node.fen);
  let mv;
  try {
    mv = chess.move({ from, to, promotion: promotion || 'q' });
  } catch {
    return null;
  }
  if (!mv) return null;
  const uci = mv.from + mv.to + (mv.promotion || '');
  const existing = node.children.find((c) => c.uci === uci);
  if (existing) return existing;
  const child = {
    id: nid(),
    parent: node,
    children: [],
    san: mv.san,
    uci,
    from: mv.from,
    to: mv.to,
    fen: chess.fen(),
    check: chess.isCheck() ? kingSquare(chess, chess.turn()) : null,
    ply: node.ply + 1,
    moveNumber: Math.ceil((node.ply + 1) / 2),
    clkWhite: undefined,
    clkBlack: undefined,
    eval: null,
    swept: false,
    mainline: false,
  };
  node.children.push(child);
  return child;
}

/**
 * Extend/refresh the mainline from a freshly parsed game, keeping user
 * variations attached. Returns true on success, or false when the broadcast
 * mainline diverged from what we have (a correction/takeback) and the caller
 * should rebuild the tree.
 */
export function reconcileMainline(tree, parsed) {
  const { mainlineNodes } = tree;
  const len = parsed.fens.length;
  if (len < mainlineNodes.length) return false; // shrunk — rebuild
  for (let p = 1; p < len; p++) {
    const existing = mainlineNodes[p];
    if (existing) {
      if (existing.fen !== parsed.fens[p]) return false; // diverged — rebuild
      existing.clkWhite = parsed.clockWhite[p];
      existing.clkBlack = parsed.clockBlack[p];
      if (parsed.evals[p] != null && !existing.swept) existing.eval = parsed.evals[p];
      continue;
    }
    // New mainline move: reuse a matching user variation (promote it), else make one.
    const parent = mainlineNodes[p - 1];
    const lm = parsed.lastMove[p] || {};
    const uci = lm.from && lm.to ? lm.from + lm.to : null;
    let child = uci ? parent.children.find((c) => c.uci === uci) : null;
    if (child) {
      parent.children = [child, ...parent.children.filter((c) => c !== child)];
      child.mainline = true;
      child.clkWhite = parsed.clockWhite[p];
      child.clkBlack = parsed.clockBlack[p];
      if (parsed.evals[p] != null && !child.swept) child.eval = parsed.evals[p];
    } else {
      child = mainlineNode(parent, parsed, p);
      parent.children.unshift(child); // mainline continuation must be children[0]
    }
    mainlineNodes[p] = child;
  }
  return true;
}

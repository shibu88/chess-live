// Tension meter (Stats). A 0–100 gauge of how sharp a position is, from chess.js
// alone: how many pieces are attacked, how many are attacked AND undefended, and
// how many captures and checks are available to EITHER side. The scoring maths
// are pure and unit-tested (see tension.test.js); only `computeTension` touches
// chess.js, and that is still pure (no DOM, deterministic from a FEN).
import { Chess } from 'chess.js';

// --- Tunable constants ------------------------------------------------------
export const W_CAPTURE = 5; // per available capture (both sides)
export const W_CHECK = 8; // per available check (both sides)
export const W_HANGING = 10; // per attacked-and-undefended piece (both sides)
export const W_ATTACKED = 3; // per attacked piece (both sides)
export const CALM_MAX = 33; // score < this → "Calm"
export const TENSE_MAX = 66; // score < this → "Tense", else "Explosive"

const VICTIM_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Weighted, clamped 0–100 score from the four raw counts. Pure.
export function tensionScore({ attacked = 0, hanging = 0, captures = 0, checks = 0 } = {}) {
  const raw =
    W_ATTACKED * attacked + W_HANGING * hanging + W_CAPTURE * captures + W_CHECK * checks;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

// One-word label for a 0–100 score. Pure.
export function tensionLabel(score) {
  if (score < CALM_MAX) return 'Calm';
  if (score < TENSE_MAX) return 'Tense';
  return 'Explosive';
}

// Count captures + checks available to the side to move of a Chess instance.
function captureAndCheckCounts(chess) {
  let captures = 0;
  let checks = 0;
  for (const m of chess.moves({ verbose: true })) {
    if (m.isCapture()) captures++;
    if (m.san.includes('+') || m.san.includes('#')) checks++;
  }
  return { captures, checks };
}

// A Chess instance for `fen` but with `color` to move (en passant cleared so the
// flipped position stays legal). Returns null if the result is an illegal FEN.
function withTurn(fen, color) {
  const parts = fen.split(' ');
  if (parts[1] === color) {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }
  parts[1] = color;
  parts[3] = '-';
  try {
    return new Chess(parts.join(' '));
  } catch {
    return null;
  }
}

// Compute the tension of a position. Pure (deterministic from the FEN).
// Returns { score, label, parts: { attacked, hanging, captures, checks }, gameOver }.
export function computeTension(fen) {
  const empty = { score: 0, label: 'Calm', parts: { attacked: 0, hanging: 0, captures: 0, checks: 0 } };
  if (!fen) return empty;
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return empty;
  }
  if (chess.isGameOver()) return { ...empty, gameOver: true };

  // Attacked / hanging — turn-independent, so one board scan does both colours.
  let attacked = 0;
  let hanging = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      const own = cell.color;
      const opp = own === 'w' ? 'b' : 'w';
      if (chess.isAttacked(cell.square, opp)) {
        attacked++;
        if (!chess.isAttacked(cell.square, own)) hanging++; // no friendly defender
      }
    }
  }

  // Captures + checks for both sides (the non-side-to-move via a turn-flipped FEN).
  let captures = 0;
  let checks = 0;
  for (const color of ['w', 'b']) {
    const inst = withTurn(fen, color);
    if (!inst) continue;
    const c = captureAndCheckCounts(inst);
    captures += c.captures;
    checks += c.checks;
  }

  const parts = { attacked, hanging, captures, checks };
  const score = tensionScore(parts);
  return { score, label: tensionLabel(score), parts };
}

export { VICTIM_VALUE };

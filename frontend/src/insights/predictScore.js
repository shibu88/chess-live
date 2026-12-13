// Pure scoring for the Predicted-move card: compare a Maia-2 prediction (top
// moves, sorted by probability) against the move actually played. Unit-tested
// (see predictScore.test.js); the running tally is kept by the controller.

// Two UCI strings refer to the same move (promotion char optional on either side).
export function uciMatch(a, b) {
  if (!a || !b) return false;
  if (a.slice(0, 4) !== b.slice(0, 4)) return false;
  return !a[4] || !b[4] || a[4] === b[4];
}

/**
 * Where the played move ranks in the prediction.
 * @param {Array<{uci:string}>} topMoves - predictions, sorted best-first
 * @param {string} actualUci
 * @param {number} topN - size of the "top N" bucket (default 3)
 * @returns {'top1'|'top3'|'miss'}
 */
export function classifyPrediction(topMoves, actualUci, topN = 3) {
  if (!actualUci || !topMoves || !topMoves.length) return 'miss';
  const idx = topMoves.findIndex((m) => m && uciMatch(m.uci, actualUci));
  if (idx === 0) return 'top1';
  if (idx > 0 && idx < topN) return 'top3';
  return 'miss';
}

/** Fold a classification into a running tally (pure; returns a new tally). */
export function addToTally(tally, cls) {
  const t = { total: tally.total + 1, exact: tally.exact, top3: tally.top3 };
  if (cls === 'top1') {
    t.exact += 1;
    t.top3 += 1;
  } else if (cls === 'top3') {
    t.top3 += 1;
  }
  return t;
}

export const EMPTY_TALLY = { total: 0, exact: 0, top3: 0 };

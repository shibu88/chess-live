// Per-move think times from the mainline clocks (Stats: Time graph + Longest
// thinks). Pure and unit-tested (see timeStats.test.js).
//
// Each mainline node carries both sides' remaining clocks (centiseconds, carried
// forward) at that ply. A player's think time on the move leading to ply p is
// their clock at their PREVIOUS position minus their clock now, plus the
// increment they got back for the move. Ply p is White's move when p is odd.

/**
 * @param {Array} mainlineNodes - tree.mainlineNodes ([0] = start position)
 * @param {number} incrementCentis - per-move increment in centiseconds (0 if none)
 * @returns {Array<{ply, moveNumber, color, san, usedCentis, clkWhite, clkBlack}>}
 *          usedCentis is null when either clock is unknown.
 */
export function moveTimes(mainlineNodes, incrementCentis = 0) {
  if (!mainlineNodes || mainlineNodes.length < 2) return [];
  const out = [];
  for (let p = 1; p < mainlineNodes.length; p++) {
    const node = mainlineNodes[p];
    const color = p % 2 === 1 ? 'white' : 'black';
    // Same player's previous position is two plies back; before that it is the
    // start node (their base clock).
    const prevNode = mainlineNodes[p - 2] || mainlineNodes[0];
    const cur = color === 'white' ? node.clkWhite : node.clkBlack;
    const prev = prevNode ? (color === 'white' ? prevNode.clkWhite : prevNode.clkBlack) : null;
    let usedCentis = null;
    if (cur != null && prev != null) {
      usedCentis = prev - cur + incrementCentis;
      if (usedCentis < 0) usedCentis = 0; // clock can't go up; guard rounding/increment noise
    }
    out.push({
      ply: p,
      moveNumber: node.moveNumber,
      color,
      san: node.san,
      usedCentis,
      clkWhite: node.clkWhite,
      clkBlack: node.clkBlack,
    });
  }
  return out;
}

/** The top-N longest thinks, descending by time used (entries with a known time). */
export function longestThinks(mainlineNodes, incrementCentis = 0, n = 5) {
  return moveTimes(mainlineNodes, incrementCentis)
    .filter((m) => m.usedCentis != null)
    .sort((a, b) => b.usedCentis - a.usedCentis)
    .slice(0, n);
}

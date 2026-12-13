// Unit tests for the pure time-stats maths. Run with `npm test` (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveTimes, longestThinks } from './timeStats.js';

// Minimal fake mainline: base 900s (90000 cs), 10s (1000 cs) increment.
// p0 start, p1 White e4, p2 Black c5, p3 White Nf3, p4 Black d6.
const nodes = [
  { ply: 0, moveNumber: 0, san: null, clkWhite: 90000, clkBlack: 90000 },
  { ply: 1, moveNumber: 1, san: 'e4', clkWhite: 85000, clkBlack: 90000 }, // White used 90000-85000+1000=6000
  { ply: 2, moveNumber: 1, san: 'c5', clkWhite: 85000, clkBlack: 88000 }, // Black used 90000-88000+1000=3000
  { ply: 3, moveNumber: 2, san: 'Nf3', clkWhite: 70000, clkBlack: 88000 }, // White used 85000-70000+1000=16000
  { ply: 4, moveNumber: 2, san: 'd6', clkWhite: 70000, clkBlack: 87500 }, // Black used 88000-87500+1000=1500
];

test('moveTimes returns [] for empty or single-node input', () => {
  assert.deepEqual(moveTimes(null), []);
  assert.deepEqual(moveTimes([{ ply: 0 }]), []);
});

test('moveTimes computes think time with the increment added back', () => {
  const t = moveTimes(nodes, 1000);
  assert.equal(t.length, 4);
  assert.deepEqual(
    t.map((m) => m.usedCentis),
    [6000, 3000, 16000, 1500],
  );
  assert.equal(t[0].color, 'white');
  assert.equal(t[1].color, 'black');
  assert.equal(t[2].san, 'Nf3');
  assert.equal(t[2].moveNumber, 2);
});

test('moveTimes never reports a negative think (clock can only drop)', () => {
  // Clock appears to go UP (noisy data) → clamp to 0 rather than report negative.
  const weird = [
    { ply: 0, moveNumber: 0, clkWhite: 10000, clkBlack: 10000 },
    { ply: 1, moveNumber: 1, san: 'e4', clkWhite: 11000, clkBlack: 10000 },
  ];
  assert.equal(moveTimes(weird, 0)[0].usedCentis, 0);
});

test('moveTimes leaves usedCentis null when a clock is unknown', () => {
  const noClk = [
    { ply: 0, moveNumber: 0, clkWhite: null, clkBlack: null },
    { ply: 1, moveNumber: 1, san: 'e4', clkWhite: null, clkBlack: null },
  ];
  assert.equal(moveTimes(noClk)[0].usedCentis, null);
});

test('longestThinks ranks by time used, descending, capped at n', () => {
  const top = longestThinks(nodes, 1000, 2);
  assert.equal(top.length, 2);
  assert.equal(top[0].usedCentis, 16000); // Nf3
  assert.equal(top[1].usedCentis, 6000); // e4
});

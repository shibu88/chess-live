// Unit tests for the pure Tension maths. Run with `npm test` (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tensionScore,
  tensionLabel,
  computeTension,
  CALM_MAX,
  TENSE_MAX,
} from './tension.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('tensionScore is 0 for an empty/quiet count', () => {
  assert.equal(tensionScore({}), 0);
  assert.equal(tensionScore({ attacked: 0, hanging: 0, captures: 0, checks: 0 }), 0);
});

test('tensionScore weights the four counts and clamps to 0..100', () => {
  // 3*1 + 10*1 + 5*1 + 8*1 = 26
  assert.equal(tensionScore({ attacked: 1, hanging: 1, captures: 1, checks: 1 }), 26);
  assert.equal(tensionScore({ captures: 100 }), 100); // clamped
});

test('tensionScore rises with more activity', () => {
  assert.ok(tensionScore({ captures: 2 }) > tensionScore({ captures: 1 }));
  assert.ok(tensionScore({ checks: 1 }) > tensionScore({ attacked: 1 })); // checks weigh more
});

test('tensionLabel respects the Calm/Tense/Explosive thresholds', () => {
  assert.equal(tensionLabel(0), 'Calm');
  assert.equal(tensionLabel(CALM_MAX - 1), 'Calm');
  assert.equal(tensionLabel(CALM_MAX), 'Tense');
  assert.equal(tensionLabel(TENSE_MAX - 1), 'Tense');
  assert.equal(tensionLabel(TENSE_MAX), 'Explosive');
  assert.equal(tensionLabel(100), 'Explosive');
});

test('computeTension: the starting position is Calm with no activity', () => {
  const t = computeTension(START);
  assert.deepEqual(t.parts, { attacked: 0, hanging: 0, captures: 0, checks: 0 });
  assert.equal(t.score, 0);
  assert.equal(t.label, 'Calm');
});

test('computeTension counts a hanging piece and a capturing check for both sides', () => {
  // White Ra1 eyes the undefended black bishop on a8 down the open a-file;
  // Rxa8+ is both a capture and a check.
  const t = computeTension('b3k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  assert.deepEqual(t.parts, { attacked: 1, hanging: 1, captures: 1, checks: 1 });
  assert.equal(t.score, 26);
});

test('computeTension is safe on an invalid FEN', () => {
  const t = computeTension('not a fen');
  assert.equal(t.score, 0);
  assert.equal(t.label, 'Calm');
});

test('computeTension flags game-over positions with score 0', () => {
  // Fool's mate — Black has delivered mate, White to move.
  const mate = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
  const t = computeTension(mate);
  assert.equal(t.gameOver, true);
  assert.equal(t.score, 0);
});

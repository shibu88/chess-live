// Unit tests for the pure prediction scoring. Run with `npm test` (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uciMatch, classifyPrediction, addToTally, EMPTY_TALLY } from './predictScore.js';

const preds = [{ uci: 'g1f3' }, { uci: 'e2e4' }, { uci: 'c2c4' }, { uci: 'd2d4' }];

test('uciMatch treats a missing promotion char as a match', () => {
  assert.ok(uciMatch('e7e8q', 'e7e8q'));
  assert.ok(uciMatch('e7e8', 'e7e8q'));
  assert.ok(uciMatch('e7e8q', 'e7e8'));
  assert.ok(!uciMatch('e7e8q', 'e7e8r'));
  assert.ok(!uciMatch('g1f3', 'g1e2'));
});

test('classifyPrediction: exact top-1', () => {
  assert.equal(classifyPrediction(preds, 'g1f3'), 'top1');
});

test('classifyPrediction: within top 3 but not first', () => {
  assert.equal(classifyPrediction(preds, 'e2e4'), 'top3');
  assert.equal(classifyPrediction(preds, 'c2c4'), 'top3');
});

test('classifyPrediction: ranked 4th or lower is a miss', () => {
  assert.equal(classifyPrediction(preds, 'd2d4'), 'miss'); // index 3, outside top 3
  assert.equal(classifyPrediction(preds, 'a2a3'), 'miss'); // not predicted at all
});

test('classifyPrediction: empty/missing inputs are a miss', () => {
  assert.equal(classifyPrediction([], 'e2e4'), 'miss');
  assert.equal(classifyPrediction(preds, ''), 'miss');
  assert.equal(classifyPrediction(null, 'e2e4'), 'miss');
});

test('addToTally accumulates exact and top-3 counts', () => {
  let t = EMPTY_TALLY;
  t = addToTally(t, 'top1'); // exact + top3
  t = addToTally(t, 'top3'); // top3 only
  t = addToTally(t, 'miss'); // neither
  assert.deepEqual(t, { total: 3, exact: 1, top3: 2 });
});

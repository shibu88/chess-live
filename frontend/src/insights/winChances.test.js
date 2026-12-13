// Unit tests for the pure Win Chances maths. Run with `npm test` (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  wdlToWhite,
  adjustWinChances,
  CLOCK_MAX_SHIFT,
  ELITE_RATING,
} from './winChances.js';

const sum = (o) => o.white + o.draw + o.black;
const inRange = (o) =>
  [o.white, o.draw, o.black].every((v) => v >= 0 && v <= 100);

test('wdlToWhite scales per-mille to percent (White to move)', () => {
  const r = wdlToWhite([600, 300, 100], 'white');
  assert.ok(Math.abs(r.white - 60) < 1e-9);
  assert.ok(Math.abs(r.draw - 30) < 1e-9);
  assert.ok(Math.abs(r.black - 10) < 1e-9);
});

test('wdlToWhite swaps win/loss when Black is to move', () => {
  const r = wdlToWhite([600, 300, 100], 'black'); // 600 is Black's win share
  assert.ok(Math.abs(r.white - 10) < 1e-9);
  assert.ok(Math.abs(r.black - 60) < 1e-9);
  assert.ok(Math.abs(r.draw - 30) < 1e-9);
});

test('no adjustment when clocks are balanced and players are not elite', () => {
  const wdl = { white: 60, draw: 30, black: 10 };
  const out = adjustWinChances(wdl, {
    whiteSec: 1800,
    blackSec: 1800,
    whiteRating: 2500,
    blackRating: 2500,
    evalWhite: 0.3,
  });
  assert.ok(Math.abs(out.white - 60) < 1e-6);
  assert.ok(Math.abs(out.draw - 30) < 1e-6);
  assert.ok(Math.abs(out.black - 10) < 1e-6);
});

test('clock pressure moves the pressured side win% to draw/opponent, capped at 15', () => {
  const wdl = { white: 70, draw: 20, black: 10 };
  // White low (5 min) while Black is comfortable (25 min).
  const out = adjustWinChances(wdl, {
    whiteSec: 300,
    blackSec: 1500,
    whiteRating: 2500,
    blackRating: 2500,
    evalWhite: 1.0,
  });
  assert.ok(out.white < 70, 'White win% should drop under time pressure');
  assert.ok(70 - out.white <= CLOCK_MAX_SHIFT + 1e-6, 'shift is capped');
  assert.ok(out.black > 10, 'some goes to the opponent');
  assert.ok(out.draw > 20, 'some goes to draw');
  assert.ok(Math.abs(sum(out) - 100) < 1e-6 && inRange(out));
});

test('under 2 minutes counts more than a milder time scramble', () => {
  const wdl = { white: 70, draw: 20, black: 10 };
  const ctx = { blackSec: 1500, whiteRating: 2500, blackRating: 2500, evalWhite: 1.0 };
  const mild = adjustWinChances(wdl, { ...ctx, whiteSec: 500 });
  const severe = adjustWinChances(wdl, { ...ctx, whiteSec: 60 });
  assert.ok(70 - severe.white > 70 - mild.white, 'deeper time trouble shifts more');
});

test('clock shift never drives a win% below zero', () => {
  const wdl = { white: 5, draw: 20, black: 75 };
  const out = adjustWinChances(wdl, {
    whiteSec: 30,
    blackSec: 1500,
    whiteRating: 2500,
    blackRating: 2500,
    evalWhite: -2,
  });
  assert.ok(out.white >= 0 && inRange(out));
  assert.ok(Math.abs(sum(out) - 100) < 1e-6);
});

test('elite draw factor raises draw only for two 2700+ players in a level position', () => {
  const wdl = { white: 45, draw: 30, black: 25 };
  const base = { whiteSec: 1800, blackSec: 1800 };
  const elite = adjustWinChances(wdl, {
    ...base,
    whiteRating: ELITE_RATING,
    blackRating: ELITE_RATING + 50,
    evalWhite: 0.2,
  });
  assert.ok(elite.draw > 30, 'draw rises');
  assert.ok(elite.white < 45 && elite.black < 25, 'decisive shares fall');
  assert.ok(Math.abs(sum(elite) - 100) < 1e-6 && inRange(elite));

  // Not elite (one player below 2700) → unchanged.
  const notElite = adjustWinChances(wdl, {
    ...base,
    whiteRating: 2650,
    blackRating: 2800,
    evalWhite: 0.2,
  });
  assert.ok(Math.abs(notElite.draw - 30) < 1e-6);

  // Elite but eval too large → unchanged.
  const notLevel = adjustWinChances(wdl, {
    ...base,
    whiteRating: 2750,
    blackRating: 2750,
    evalWhite: 1.5,
  });
  assert.ok(Math.abs(notLevel.draw - 30) < 1e-6);
});

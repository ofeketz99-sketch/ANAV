// Compares the new finance.js with the old 30-financial-math.js, function by function, on the same inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as F from '../js/finance.js';

const OLD = 'C:/Users/user/Documents/Codex/2026-11-28/x20-2/work/ANAV-OLD/scripts/src/30-financial-math.js';
const old = vm.runInNewContext(fs.readFileSync(OLD, 'utf8') + ';({ annuity, schedule, futureValue })', {});
// The old module runs in its own vm context, so results are compared as plain JSON (same values, no prototypes).
const plain = (x) => JSON.parse(JSON.stringify(x));

test('annuity matches the old formula', () => {
  for (const [p, r, n] of [[1000000, 4.5, 300], [500000, 0, 120], [0, 3, 60], [250000, 7.25, 240]]) {
    assert.equal(F.annuity(p, r, n), old.annuity(p, r, n));
  }
});

test('schedule matches the old one, with and without an extra payment', () => {
  for (const [p, r, y, extra] of [[1000000, 4.5, 25, 0], [800000, 3.9, 20, 500], [300000, 5, 15, 2000]]) {
    assert.deepEqual(plain(F.schedule(p, r, y, extra)), plain(old.schedule(p, r, y, extra)));
  }
});

test('futureValue matches the old one, with monthly and one-off events and a goal', () => {
  const s = { initial: 50000, monthly: 2000, years: 20, inflation: 2.5 };
  const events = [{ month: 12, type: 'monthly', amount: 2500 }, { month: 60, type: 'once', amount: 20000 }];
  assert.deepEqual(plain(F.futureValue(s, 6, 0.5, events, 1000000)), plain(old.futureValue(s, 6, 0.5, events, 1000000)));
  assert.deepEqual(plain(F.futureValue({ ...s, inflation: NaN }, 4)), plain(old.futureValue({ ...s, inflation: NaN }, 4)));
});

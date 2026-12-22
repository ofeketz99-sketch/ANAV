// The sliders: a thumb position and its value, round steps, arrows and typed text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CALCS } from '../js/calculators.js';
import { STEPS, scaleOf, toPos, fromPos, nudge, parseTyped } from '../js/slider-scale.js';

test('every default stands on its slider, and its position reads back as the same value', () => {
  for (const [key, c] of Object.entries(CALCS)) for (const f of c.fields) {
    const scale = scaleOf(key, f);
    assert.ok(f[5] >= scale.lo && f[5] <= scale.hi, key + '.' + f[0]);
    assert.ok(scale.lo >= f[2] && scale.hi <= f[3], key + '.' + f[0] + ' slider is inside its field');
    assert.ok(Math.abs(fromPos(scale, toPos(scale, f[5])) - f[5]) < 1e-9, key + '.' + f[0]);
  }
});
test('the ends, and values typed beyond them', () => {
  const s = { lo: 800000, hi: 5000000, step: 50000 };
  assert.equal(fromPos(s, 0), 800000);
  assert.equal(fromPos(s, STEPS), 5000000);
  assert.equal(toPos(s, 9000000), STEPS);
  assert.equal(toPos(s, 100), 0);
});
test('dragging gives round values, also when the range starts off the grid', () => {
  assert.equal(fromPos({ lo: 1000, hi: 1000000, step: 25000 }, 500) % 25000, 0);
  assert.equal(fromPos({ lo: 1, hi: 10, step: 0.1 }, 421), 4.8);
});
test('a log slider gives two significant digits', () => {
  const s = { lo: 10000, hi: 10000000, step: 1000, log: true };
  assert.equal(fromPos(s, 500), 320000);
});
test('arrows go to the next round value and stay in range', () => {
  assert.equal(nudge({ step: 0.25 }, 6.33, 1, 0, 20), 6.5);
  assert.equal(nudge({ step: 0.25 }, 6.33, -1, 0, 20), 6.25);
  assert.equal(nudge({ step: 0.1 }, 4.8, 1, 0, 20), 4.9);
  assert.equal(nudge({ step: 1 }, 80, 1, 1, 80), 80);
});
test('typed text', () => {
  assert.equal(parseTyped('₪2,400,000'), 2400000);
  assert.equal(parseTyped('−1.5%'), -1.5);
  assert.ok(Number.isNaN(parseTyped('')) && Number.isNaN(parseTyped('abc')));
});

// The sliders: a thumb position and its value, round steps, arrows and typed text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CALCS } from '../js/calculators.js';
import { STEPS, scaleOf, toPos, fromPos, middleOf, nudge, parseTyped, stretch, fitScale } from '../js/slider-scale.js';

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
  assert.equal(fromPos({ lo: 1000, hi: 1000000, step: 25000 }, 500) % 1000, 0);
  assert.equal(fromPos({ lo: 1, hi: 10, step: 0.1 }, 421), 4.79);
});
test('a log slider gives round values too', () => {
  const s = { lo: 10000, hi: 10000000, step: 1000, log: true };
  assert.equal(fromPos(s, 500), 316000);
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
test('dragging past an end stretches the range, up to the limits of the field', () => {
  const s = { lo: 0, hi: 100, step: 0.5 }, wide = stretch(s, 1100, 0, 1000);
  assert.ok(Math.abs(wide.hi - 110) < 1e-9 && wide.lo === 0);
  assert.equal(stretch(s, 500, 0, 1000), s);
  assert.equal(stretch({ ...s, hi: 1000 }, 1200, 0, 1000).hi, 1000);
  const low = stretch({ lo: 1000, hi: 1000000, step: 1, log: true }, -100, 100, 1e8);
  assert.ok(low.lo < 1000 && low.lo >= 100);
  assert.equal(fromPos(stretch({ lo: 0, hi: 97, step: 5 }, 1010, 0, 1000), STEPS) % 1, 0); // values stay round on an end that is not
});
test('at rest near an end the range is set around the value; in the middle it stays', () => {
  const log = { lo: 1000, hi: 1000000, step: 1, log: true };
  assert.equal(fitScale(log, 30000, 100, 1e8), log);
  assert.deepEqual([fitScale(log, 900000, 100, 1e8).lo, fitScale(log, 900000, 100, 1e8).hi], [90000, 9000000]);
  const fee = fitScale({ lo: 0, hi: 100, step: 0.1 }, 1.5, 0, 1000);
  assert.deepEqual([fee.lo, fee.hi], [0, 4]);
  const zero = { lo: 0, hi: 5000, step: 100 };
  assert.equal(fitScale(zero, 0, 0, 20000), zero);
});
test('every fitted range holds its value and stays inside the field', () => {
  for (const [key, c] of Object.entries(CALCS)) for (const f of c.fields) for (const t of [0, .001, .01, .1, .5, .9, 1]) {
    const v = f[2] + (f[3] - f[2]) * t, r = fitScale(scaleOf(key, f), v, f[2], f[3]);
    assert.ok(r.lo <= v + 1e-9 && r.hi >= v - 1e-9 && r.lo >= f[2] && r.hi <= f[3] && r.lo < r.hi, key + '.' + f[0] + ' ' + v + ' ' + JSON.stringify(r));
    assert.equal(fitScale(r, v, f[2], f[3], true), r, 'settled');
  }
});
test('a range set by hand only grows', () => {
  const mine = { lo: 10, hi: 50, step: 1 };
  assert.equal(fitScale(mine, 49, 0, 1000, true), mine);
  assert.deepEqual([fitScale(mine, 72, 0, 1000, true).lo, fitScale(mine, 72, 0, 1000, true).hi], [10, 80]);
});
test('the account slider moves in values that suit the sum, not in thousands', () => {
  const s = { ...scaleOf('position', CALCS.position.fields.find(f => f[0] === 'account')), lo: 1000 }, near = v => fromPos(s, toPos(s, v));
  for (const v of [1234, 3047, 45678, 123456]) assert.ok(Math.abs(near(v) / v - 1) < 0.01, String(v));
  assert.equal(nudge(s, 3000, 1, 100, 1e8), 3010);
  assert.equal(nudge(s, 100000, 1, 100, 1e8), 101000);
});
test('a drag never waits: every slider that is not of whole units has a new value at least every two pixels', () => {
  const whole = ['שנים', 'חודשים'];
  for (const [key, c] of Object.entries(CALCS)) for (const f of c.fields) {
    if (whole.includes(f[6])) continue;
    const s = scaleOf(key, f);
    let last = null, wait = 0;
    for (let px = 0; px <= 300; px++) { const v = fromPos(s, px / 300 * STEPS); assert.ok(last === null || v >= last, `${key}.${f[0]} goes back at ${v}`); wait = v === last ? wait + 1 : 0; assert.ok(wait < 3 || v < 1, `${key}.${f[0]} waits at ${v}`); last = v; }
  }
});
test('a middle of the user\'s own stands in the middle, on both kinds of slider, and every place reads back', () => {
  for (const s of [{ lo: 0, hi: 5000000, step: 100, mid: 1000000 }, { lo: 0, hi: 100, step: 0.1, mid: 90 }, { lo: -10, hi: 20, step: 0.5, mid: 0 }, { lo: 1000, hi: 1000000, step: 1, log: true, mid: 400000 }, { lo: 0, hi: 10, step: 0.1, mid: 5 }]) {
    assert.ok(Math.abs(toPos(s, s.mid) - STEPS / 2) < 1e-6);
    assert.equal(fromPos(s, STEPS / 2), s.mid); assert.equal(middleOf(s), s.mid);
    assert.deepEqual([fromPos(s, 0), fromPos(s, STEPS), toPos(s, s.lo), toPos(s, s.hi)], [s.lo, s.hi, 0, STEPS]);
    let last = -Infinity;
    for (let p = 1; p < STEPS; p += 7) { const v = fromPos(s, p); assert.ok(v >= last); last = v; assert.ok(Math.abs(toPos(s, v) - p) < 25 || s.hi - s.lo <= 100, `${p} ${v}`); }
  }
  assert.equal(middleOf({ lo: 0, hi: 200, step: 1 }), 100);
  assert.equal(toPos({ lo: 0, hi: 100, step: 1, mid: 300 }, 50), 500, 'a middle outside the ends is ignored');
  assert.equal(fitScale({ lo: 0, hi: 100, step: 1, mid: 20 }, 150, 0, 1000, true).mid, 20);
});

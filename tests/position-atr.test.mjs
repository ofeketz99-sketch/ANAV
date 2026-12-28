// The stop by the paper's own movement (ATR), and the picture of a position.
import test from 'node:test';
import assert from 'node:assert/strict';
import { positionPlan } from '../js/position.js';
import { positionIn, positionHints, modeOptions, dragLines, lineValue, setBars, atrNow } from '../js/position-view.js';
import { CALCS } from '../js/calculators.js';
import { pictureFacts, pictureName } from '../js/position-picture.js';

const s = { market: 'US', account: 100000, risk: 1, entry: 100, stopBy: 'atr', stopAtr: 2, atr: 2, target: 'rr', rr: 2, maxPos: 100, fee: 0, fx: 1 };
test('a paper that moves twice as much gets half the units, at the same risk', () => {
  const calm = positionPlan(s), wild = positionPlan({ ...s, atr: 4 });
  assert.equal(calm.stop, 96); assert.equal(wild.stop, 92);
  assert.equal(calm.qty, 250); assert.equal(wild.qty, 125);
  assert.equal(calm.loss, 1000); assert.equal(wild.loss, 1000);
  assert.equal(positionPlan({ ...s, atr: 0 }).limit, 'input');
});
test('the ATR comes from the days of the paper, and is a choice only when it is known', () => {
  const plain = { ...s, stopBy: 'pct', stop: 5, atr: 0, symbol: 'NEW' };
  assert.deepEqual(modeOptions(plain, 'stop').map(o => o.val), ['pct', 'price']);
  setBars('NEW|US', Array.from({ length: 60 }, (_, i) => [`2026-01-${i}`, 100, 101.5, 98.5, 100]));
  assert.ok(Math.abs(atrNow(plain) - 3) < 1e-9);
  assert.deepEqual(modeOptions(plain, 'stop').map(o => o.val), ['pct', 'price', 'atr']);
  assert.ok(Math.abs(positionIn({ ...plain, stopBy: 'atr' }).stop - 94) < 1e-9);
  assert.match(positionHints(positionIn(plain)).stop, /1\.7 ATR/);
  assert.match(positionHints(positionIn({ ...plain, stop: 2 })).stop, /פחות מיום רגיל/);
});
test('the lines of the chart move alone also when the stop is by ATR', () => {
  const from = positionIn(s), after = (kind, to) => { const p = positionIn({ ...s, ...dragLines(s, from, kind, to, [80, 130]) }); return [p.entry, p.stop, p.target].map(v => Math.round(v * 100) / 100); };
  assert.deepEqual(lineValue(s, from, 'stop', 95), ['stopAtr', 2.5]);
  assert.deepEqual(after('stop', 95), [100, 95, 108]); assert.deepEqual(after('entry', 102), [102, 96, 108]); assert.deepEqual(after('all', 104), [104, 100, 112]);
});
test('the ATR itself is kept with the plan and is not a slider', () => {
  const { shows, fields } = CALCS.position;
  assert.ok(fields.some(f => f[0] === 'atr')); assert.equal(shows(s, 'atr'), false); assert.equal(shows(s, 'stopAtr'), true); assert.equal(shows(s, 'stop'), false);
});
test('a picture without the sums has no money and no units in it, and never the size of the account', () => {
  const p = positionIn(s, 'USD'), shut = pictureFacts(p, false).map(f => f[1]).join(' '), open = pictureFacts(p).map(f => f[1]).join(' ');
  assert.match(open, /\$25,000/); assert.ok(!open.includes('100,000'));
  assert.ok(!/25,000|1,000|250\b/.test(shut), shut);
  assert.equal(pictureName('BRK.B', '2026-12-28'), 'BRK.B-2026-12-28.png');
});

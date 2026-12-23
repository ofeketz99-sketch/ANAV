import test from 'node:test';
import assert from 'node:assert/strict';
import { modeOptions, chartRoom, positionIn, setBars, priceRange } from '../js/position-view.js';

const s = { market: 'US', symbol: 'TEST', account: 100000, risk: 1, entry: 100, stop: 5, rr: 2, target: 'rr', maxPos: 25, fee: 0, fx: 3.6 };
const at = width => { globalThis.document = { getElementById: () => ({ clientWidth: width }) }; };

test('the list of ways to set a value marks the one in use, in the right currency', () => {
  assert.deepEqual(modeOptions(s, 'target').map(o => [o.val, o.unit, o.on]), [['rr', 'R', true], ['pct', '%', false], ['price', '$', false]]);
  assert.equal(modeOptions({ ...s, market: 'TASE' }, 'target')[2].unit, '₪');
  assert.match(modeOptions(s, 'risk', '$')[1].label, /\$/);
});

test('a wider chart shows more days, and the last day is always there', () => {
  const list = Array.from({ length: 200 }, (_, i) => [`d${i}`, 100, 101, 99, 100]);
  setBars('TEST|US', list);
  at(300); const narrow = positionIn(s);
  at(500); const wide = positionIn(s);
  assert.ok(wide.bars.length > narrow.bars.length && narrow.bars.length >= 30);
  assert.equal(wide.bars.at(-1)[0], 'd199');
  at(300); assert.equal(chartRoom(narrow).sums.target, '');
  at(500); assert.match(chartRoom(wide).sums.target, /^\+/);
  const [lo, hi] = priceRange(wide);
  assert.ok(lo < wide.stop && hi > wide.target);
  delete globalThis.document;
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { modeOptions, chartRoom, positionIn, setBars, priceRange, dragLines, timeTicks } from '../js/position-view.js';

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
  at(300); assert.deepEqual(chartRoom(narrow).words.target, ['10.0%']);
  at(500); assert.deepEqual([chartRoom(wide).words.target, chartRoom(wide).words.stop], [['10.0%'], ['5.0%']]); // the sums are in the strip above, once
  const [lo, hi] = priceRange(wide);
  assert.ok(lo < wide.stop && hi > wide.target);
  delete globalThis.document;
});

test('no candle is cut: the scale holds them all, and a small plan shows fewer days', () => {
  // A year that fell from 300 to 100, and stayed there for its last 60 days.
  setBars('FALL|US', Array.from({ length: 200 }, (_, i) => { const v = i < 140 ? 300 - 200 * i / 140 : 100; return [`d${i}`, v, v + 2, v - 2, v]; }));
  at(1100);
  const whole = v => { const p = positionIn({ ...s, symbol: 'FALL', target: 'pct', ...v }), [lo, hi] = priceRange(p); assert.ok(p.bars.every(b => b[3] >= lo && b[2] <= hi) && lo <= p.stop && hi >= p.target); return [p, (p.target - p.stop) / (hi - lo)]; };
  const [wide] = whole({ stop: 18, tpPct: 55 }), [small, part] = whole({ stop: 4, tpPct: 6 }), [tiny] = whole({ stop: 0.2, tpPct: 0.3 });
  assert.equal(wide.bars.length, 200);
  assert.ok(small.bars.length > 60 && small.bars.length < 100 && part > 0.14, `${small.bars.length} days, ${part}`);
  assert.equal(tiny.bars.length, 40);
  assert.equal(chartRoom(small).days, small.bars.length); // a drag keeps the days that are drawn
  delete globalThis.document;
});

test('each line moves alone in every way it can be set, and the area moves the three together', () => {
  const range = [80, 130], near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.02, `${why}: ${a} and not ${b}`);
  for (const stopBy of ['pct', 'price']) for (const target of ['rr', 'pct', 'price']) {
    const v = { ...s, stopBy, target, stopPrice: 95, tpPct: 10, tpPrice: 110 }, from = positionIn(v), why = stopBy + ' ' + target;
    const after = (kind, to) => { const p = positionIn({ ...v, ...dragLines(v, from, kind, to, range) }); return [p.entry, p.stop, p.target]; };
    for (const [kind, to, want] of [['entry', 103, [103, 95, 110]], ['stop', 90, [100, 90, 110]], ['stop', 99, [100, 99, 110]], ['target', 120, [100, 95, 120]], ['all', 104, [104, 99, 114]], ['all', 300, [120, 115, 130]], ['entry', 300, [109.5, 95, 110]], ['stop', 300, [100, 99.5, 110]]])
      after(kind, to).forEach((x, i) => near(x, want[i], `${why}, ${kind} to ${to}, ${['entry', 'stop', 'target'][i]}`));
  }
});

test('the time under the candles: months, the year in January, or a few dates when there are few days', () => {
  const days = n => Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2026, 10, 10 + i)).toISOString().slice(0, 10), 1, 1, 1, 1]);
  assert.deepEqual(timeTicks(days(100)).map(t => t[1]), ['דצמ׳', '2027', 'פבר׳']);
  assert.equal(timeTicks(days(30)).length, 3);
  assert.deepEqual(timeTicks([]), []);
});

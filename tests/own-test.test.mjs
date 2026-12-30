import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseOwn, ownable, goodOwn, steady } from '../js/own-test.js';
import { patternChart } from '../js/pattern-chart.js';
import { readTraining } from '../js/training.js';

const round = (id, r, day = 1, o = {}) => ({ id, at: `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`, symbol: 'AAPL', date: '2015-05-05', act: 'enter', side: 1, entry: 100, stop: 95, target: 110, out: { kind: r > 0 ? 'target' : 'stop', r, at: 3, start: 0, fill: 100, exit: 100 + 5 * r }, ...o });
const none = { tests: [], open: null };

test('only a position that was bought and ended with a gain or a loss is asked about', () => {
  const l = [round('a', 2), round('b', -1), round('c', 0), round('d', 1, 1, { act: 'pass' }), round('e', 0, 1, { out: { kind: 'unfilled', r: 0, at: 9 } })];
  assert.deepEqual(ownable(l).map(r => r.id), ['a', 'b']);
});
test('half gains and half losses, and when there are few of one the other fills the test', () => {
  const l = [...Array.from({ length: 12 }, (_, i) => round('l' + i, -1, i + 1)), ...Array.from({ length: 8 }, (_, i) => round('g' + i, 2, i + 1))], count = (ids, k) => ids.filter(x => x[0] === k).length;
  const ten = chooseOwn(l, none, 10); assert.deepEqual([count(ten, 'g'), count(ten, 'l'), new Set(ten).size], [5, 5, 10]);
  const few = chooseOwn(l.filter(r => r.id[0] === 'l' || r.id < 'g2'), none, 10); assert.deepEqual([count(few, 'g'), count(few, 'l')], [2, 8]);
  const some = chooseOwn(l.filter(r => r.id[0] === 'g' || r.id === 'l0'), none, 9); assert.deepEqual([count(some, 'g'), count(some, 'l')], [8, 1]);
  const five = chooseOwn(l, none, 5); assert.ok([2, 3].includes(count(five, 'g'))); assert.equal(five.length, 5);
  assert.deepEqual(chooseOwn([], none, 5), []); assert.equal(chooseOwn(l, none, 20).length, 20);
});
test('first what was never asked, the oldest first, then what was answered wrong, then the longest ago', () => {
  const l = ['a', 'b', 'c', 'd', 'e'].map((id, i) => round(id, -1, i + 1)), q = (id, said) => ({ id, said, won: false });
  const own = { tests: [{ id: 't1', at: '2026-12-01', list: [q('a', false), q('b', true)] }, { id: 't2', at: '2026-12-02', list: [q('c', false)] }], open: null };
  assert.deepEqual(chooseOwn(l, own, 2).sort(), ['d', 'e']); assert.deepEqual(chooseOwn(l, own, 3).sort(), ['b', 'd', 'e']); assert.deepEqual(chooseOwn(l, own, 4).sort(), ['a', 'b', 'd', 'e']);
  assert.deepEqual(chooseOwn(l, none, 1), ['a']);
});
test('what is kept is read again, and what is broken is not', () => {
  const t = { id: 'o1', at: '2026-12-30', list: [{ id: 'a', said: true, won: false }] }, saved = { tests: [t, { id: 'x', list: [] }, 5], open: { ...t, id: 'o2', ids: ['b', 7] } }, good = { tests: [t], open: { ...t, id: 'o2', ids: ['b'] } };
  assert.deepEqual(goodOwn(saved), good); assert.deepEqual(readTraining({ own: saved }).own, good); assert.deepEqual(goodOwn(null), none); assert.deepEqual(goodOwn({ open: { id: 'a' } }), none);
  assert.equal(steady([{ won: true }, { won: false }, { won: false }, { won: false }]), 0.75); assert.equal(steady([]), null);
});
test('the chart tells nothing before the answer, also of a short, and is opened to all the days after it', () => {
  const bar = p => ['d', p, p + 1, p - 1, p], f = after => ({ bars: [...Array.from({ length: 400 }, () => bar(100)), ...after.map(bar)], at: 399 }), long = Array.from({ length: 150 }, (_, i) => 100 - i / 5);
  const r = round('a', 4, 1, { side: -1, stop: 105, target: 90, out: { kind: 'left', r: 5.96, at: 149, start: 0, fill: 100, exit: 70.2 } }), trade = { plan: r, out: r.out, won: true };
  assert.equal(patternChart(f(long), trade, false, { grow: true }), patternChart(f(long.map(() => 130)), { ...trade, won: false, out: { ...r.out, r: -1, at: 2 } }, false, { grow: true }));
  const open = patternChart(f(long), trade, true, { grow: true }), [, x, y] = /pt-end" cx="([\d.]+)" cy="([\d.]+)"/.exec(open);
  assert.ok(Number(x) < 480 && Number(y) < 300, `${x} ${y}`); assert.ok(!open.includes('NaN'));
});

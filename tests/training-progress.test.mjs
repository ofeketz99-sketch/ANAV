import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/training-progress.js';
import { randomR } from '../js/training-plans.js';
import { runChart, countChart, tradesChart } from '../js/charts.js';
import { yieldOf } from '../js/training.js';

let n = 0;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
const round = (r, o = {}) => ({ id: 'r' + ++n, at: new Date(Date.UTC(2026, 0, 1) + n * 864e5).toISOString(), symbol: 'AAPL', date: '2015-05-05', act: 'enter', side: 1, entry: 100, stop: 95, target: 110, hold: 60, tags: [], out: { kind: 'left', r, at: 3, fill: 100 }, idea: { id: 'p', v: 1, ok: true }, ...o });

test('entry after entry, in the order they were made: the sum, the average and the win rate', () => {
  const l = [round(2), round(-1), round(-1), round(3)], p = G.progress([l[3], l[0], round(9, { act: 'pass' }), l[2], l[1]]);
  assert.deepEqual(p.points.map(q => q.sum), [2, 1, 0, 3]); assert.deepEqual(p.points.map(q => q.win), [1, 1 / 2, 1 / 3, 1 / 2]);
  assert.equal(p.avg, 0.75); assert.equal(p.factor, 2.5); assert.equal(p.deep, 2); assert.equal(p.now, 0); assert.equal(p.streak, 2); near(p.need, 1 / 3.5);
  near(p.points[3].random, 4 * randomR(l[0])); assert.equal(p.range, null);
});
test('in percent: the same as the yield of each entry', () => { const l = [round(2), round(-1, { stop: 90 })], p = G.progress(l, 'pct'); near(p.sum, yieldOf(l[0]).pct + yieldOf(l[1]).pct); });
test('the range narrows with more entries, and the last twenty appear from the twentieth', () => {
  const p = G.progress(Array.from({ length: 60 }, (_, i) => round(i % 2 ? 2 : -1))), w = i => p.points[i].hi - p.points[i].lo;
  assert.equal(p.points[8].lo, null); assert.ok(w(59) < w(12)); near(p.points[59].lo, p.range[0]);
  assert.equal(p.points[18].lately, null); assert.equal(p.points[19].lately, 0.5); assert.equal(p.lately.now.length, 20);
  const [a, b] = G.winRange(5, 10); assert.ok(a > 0.23 && a < 0.25 && b > 0.75 && b < 0.77);
});
test('no entries, only gains, only losses', () => {
  const none = G.progress([]); assert.deepEqual([none.n, none.win, none.avg, none.factor, none.need, none.deep], [0, null, null, null, null, 0]);
  assert.equal(G.progress([round(1)]).factor, null); assert.equal(G.progress([round(-1)]).factor, 0);
});
test('sizes hold every entry once, and months are the newest first', () => {
  const l = [-2, -1, -0.5, 0, 0.5, 1, 1.5, 3, 7].map(r => round(r)); assert.deepEqual(G.spread(l).map(b => b.n), [1, 3, 2, 1, 1, 1]);
  const m = G.months([round(1, { at: '2026-03-10T12:00:00Z' }), round(2, { at: '2026-05-10T12:00:00Z' })]); assert.deepEqual(m.map(x => [x.month, x.sum]), [['2026-05', 2], ['2026-03', 1]]);
});
test('a strategy works over time only when both halves are better than chance', () => {
  const plan = { id: 'p', v: 1 }, good = k => Array.from({ length: k }, () => round(2)), bad = k => Array.from({ length: k }, () => round(-1));
  assert.equal(G.overTime(plan, good(6)).lasts, 'early'); assert.equal(G.overTime(plan, good(20)).lasts, 'both'); assert.equal(G.overTime(plan, [...good(10), ...bad(10)]).lasts, 'first');
  assert.equal(G.overTime(plan, [...bad(10), ...good(10)]).lasts, 'late'); assert.equal(G.overTime(plan, bad(20)).lasts, 'none');
});
test('the entries of no strategy, and those of earlier rules, complete the strategies to all of the entries', () => {
  const plans = [{ id: 'p', v: 2 }], l = [round(1, { idea: { id: 'p', v: 2 } }), round(-1, { idea: { id: 'p', v: 1 } }), round(2, { idea: undefined }), round(3, { idea: undefined }), round(9, { act: 'pass' })], x = G.outside(plans, l);
  assert.deepEqual([G.overTime(plans[0], l).n, x.none.n, x.before.n], [1, 2, 1]); assert.equal(x.none.sum, 5); assert.equal(G.outside(plans, []).none.n, 0);
});
test('every result that is cut has its number, also when they stand side by side', () => {
  const v = [1, 1, 1, 1, 1, 1, 1, 60, 61, 62, 63, -64, -65], g = tradesChart({ width: 300, say: String, trades: v.map((x, i) => ({ id: String(i), v: x, day: '2026-01-01', head: 'h', rows: [] })), lines: [{ name: 's', color: 'red', values: v }] });
  for (const x of ['60', '61', '62', '63']) assert.ok(g.includes(`>${x}R<`), x); assert.match(g, />.?64R</); assert.match(g, />.?65R</); assert.ok(!g.includes('NaN'));
});
test('the charts: names are text, and no number is broken', () => {
  const say = v => String(v), g = runChart({ from: 0, width: 500, say, head: String, lines: [{ name: '<b>', color: 'red', values: [0, 1, null, 3] }, { name: 'x', dash: true, values: [0, 0, 0, 0] }], band: { lo: [null, 0, 1, 2], hi: [null, 2, 3, 4] } });
  assert.ok(!g.includes('<b>&') && !g.includes('NaN') && g.includes('&lt;b&gt;')); assert.ok(!countChart({ width: 300, total: 0, bars: [{ name: 'a', n: 0, color: 'red' }] }).includes('NaN'));
});
test('every entry has its place in the order, one press opens it, and each day is dated once', () => {
  const day = i => `2026-0${1 + Math.floor(i / 20)}-01`, trades = Array.from({ length: 60 }, (_, i) => ({ id: 'a"' + i, v: i % 3 ? -1 : 2.5, day: day(i), head: '<i>', rows: [['x', 'y'], null] }));
  let a = 0; const g = tradesChart({ width: 600, say: String, trades, lines: [{ name: 'sum', color: 'red', values: trades.map(t => (a += t.v)) }] });
  assert.equal(g.split('data-round="').length - 1, 60); assert.ok(!g.includes('NaN') && !g.includes('a"0') && g.includes('a&quot;0') && g.includes('&lt;i&gt;'));
  assert.equal(g.split('01/01/26').length - 1, 1); assert.equal(g.split('01/03/26').length - 1, 1);
  assert.ok(!tradesChart({ width: 300, say: String, trades: [{ id: '1', v: 0, day: '2026-01-01', head: 'h', rows: [] }], lines: [{ name: 's', color: 'red', values: [0] }] }).includes('NaN'));
  const one = tradesChart({ width: 600, say: String, trades: [1, -1, 1, -1, 60].map((v, i) => ({ id: String(i), v, day: '2026-01-01', head: 'h', rows: [] })), lines: [{ name: 's', color: 'red', values: [1, 0, 1, 0, 60] }] });
  assert.ok(one.includes('>60R<'), 'a result far from the others is cut and has its number');
  assert.ok(!tradesChart({ width: 300, say: String, trades: [], lines: [] }).includes('<svg'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { kindOf, shapeOf, alike, scan, pickFive, holds, tradeOf, goodPatterns, chanceOf, usedOf, rightOf, beyond, FIVE, KINDS } from '../js/patterns.js';
import { patternChart } from '../js/pattern-chart.js';
import { frame, readTraining } from '../js/training.js';

const seeded = (n = 7) => () => (n = (n * 16807) % 2147483647) / 2147483647;
const isoOf = i => new Date(Date.UTC(2005, 0, 1) + i * 864e5).toISOString().slice(0, 10);
function walk(seed, n = 5600) {   // a made up company
  const r = seeded(seed), out = [];
  let p = 50;
  for (let i = 0; i < n; i++) { const o = p; p *= 1 + (r() - 0.495) * 0.04; out.push([isoOf(i), o, Math.max(o, p) * (1 + r() * 0.008), Math.min(o, p) * (1 - r() * 0.008), p]); }
  return out;
}
const prices = new Map(Array.from({ length: 12 }, (_, i) => ['S' + i, walk(101 + 37 * i)])), pool = new Map([...prices].map(([s, b]) => [s, scan(s, b)]));

test('the pattern is where the price stands beside its averages and the edges of three months', () => {
  const at = o => kindOf({ last: 100, s50: 95, s200: 90, high: 101, low: 80, usual: 1, ...o });
  assert.equal(at({}), 'high'); assert.equal(at({ high: 110 }), 'dip'); assert.equal(at({ s50: 85 }), 'back');
  assert.equal(at({ s200: 105, s50: 107 }), 'break'); assert.equal(at({ s200: 110, s50: 105 }), 'bounce'); assert.equal(at({ s200: 110, s50: 105, low: 99 }), 'low');
});
test('a shape is compared without its price and its height', () => {
  const up = Array.from({ length: 90 }, (_, i) => 100 * 1.001 ** i), steep = Array.from({ length: 90 }, (_, i) => 7 * 1.01 ** i);
  assert.ok(alike(shapeOf(up), shapeOf(steep)) > 0.999); assert.ok(alike(shapeOf(up), shapeOf(up.toReversed())) < -0.999);
});
test('the quick measure of a day is what its chart will show', () => {
  for (const [s, days] of pool) { assert.ok(days.length > 100); for (const c of days.filter((_, i) => i % 9 === 0)) assert.ok(holds(prices.get(s), c), s + c.date); }
});
test('a broken price is left out, before and after the purchase', () => {
  const b = walk(5); for (let i = 1200; i < b.length; i++) b[i] = [b[i][0], ...b[i].slice(1).map(v => v * 3)];
  assert.ok(!scan('X', b).some(c => c.date >= isoOf(1141) && c.date < isoOf(1590)));
});
test('five charts: different companies and times, one pattern, one end, none that was shown', () => {
  const random = seeded(11), used = [];
  let won = 0;
  for (let n = 0; n < 40; n++) {
    const q = pickFive(pool, { used, random }), of = k => { const [s, d] = k.split(' '); return pool.get(s).find(c => c.date === d); };
    assert.ok(q, 'question ' + n);
    const l = q.five.map(of);
    assert.equal(new Set(l.map(c => c.symbol)).size, FIVE); assert.ok(l.every(c => c.won === q.won && c.kind === q.kind)); assert.ok(q.alike >= 0.8);
    const t = l.map(c => Date.parse(c.date)).sort((a, b) => a - b); assert.ok(t.every((x, i) => !i || x - t[i - 1] >= 730 * 864e5));
    assert.ok(!q.five.some(k => used.includes(k))); assert.ok(q.like[1] <= q.like[0]);
    if (n % 5 === 4) used.length = 0; else used.push(...q.five);
    won += q.won;
  }
  assert.ok(won >= 10 && won <= 30, `gains and losses come alike: ${won} of 40`);
  assert.equal(pickFive(new Map([...pool].slice(0, 4))), null);
});
test('before the answer nothing in a chart tells what followed', () => {
  const b = prices.get('S1'), c = pool.get('S1')[20], f = frame(b, c.date), i = b.findIndex(x => x[0] === c.date), other = b.map((x, k) => (k > i ? [x[0], ...x.slice(1).map(v => v * 1.3)] : x)), g = frame(other, c.date);
  assert.equal(patternChart(f, tradeOf(f), false), patternChart(g, tradeOf(g), false));
  assert.notEqual(patternChart(f, tradeOf(f), true), patternChart(f, tradeOf(f), false));
});
test('what is kept is read again, and what is broken is not', () => {
  const five = ['A 2015-01-02', 'B 2016-01-02', 'C 2017-01-02', 'D 2018-01-02', 'BRK.B 2019-01-02'], q = { won: true, kind: 'dip', five, like: [40, 18] }, t = { id: 'p1', at: '2026-12-30T10:00:00.000Z', size: 5, list: [{ ...q, said: false }] };
  const saved = { tests: [t, { ...t, size: 7 }, { ...t, list: [] }], open: { ...t, id: 'p2', now: q } }, p = goodPatterns(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(p, { tests: [t], open: saved.open }); assert.deepEqual(readTraining({ patterns: saved }).patterns, p); assert.equal(usedOf(p).length, 15);
  assert.equal(goodPatterns({ open: { ...t, now: { ...q, five: ['<b>', ...five.slice(1)] } } }).open.now, null);
  assert.equal(goodPatterns({ tests: [{ ...t, list: [{ ...q, kind: 'constructor', said: true }] }] }).tests.length, 0);
  assert.deepEqual(goodPatterns(undefined), { tests: [], open: null }); assert.equal(readTraining({}).rounds.length, 0);
});
test('the rate: by how it ended and by pattern, and when it is more than a guess', () => {
  const a = (won, said, kind = 'dip') => ({ won, said, kind }), r = rightOf([a(true, true), a(true, false), a(false, false, 'low')]);
  assert.deepEqual([r.n, r.right, r.gained, r.lost], [3, 2, { n: 2, right: 1 }, { n: 1, right: 1 }]); assert.deepEqual(r.kinds, [{ kind: 'dip', n: 2, right: 1 }, { kind: 'low', n: 1, right: 1 }]);
  assert.ok(Object.values(KINDS).every(k => k.length === 2)); assert.equal(beyond({ n: 10, right: 10 }), false); assert.equal(beyond({ n: 25, right: 17 }), false); assert.equal(beyond({ n: 25, right: 18 }), true);
});
test('gains and losses do not come in a row: after more of one the other is likelier, and never certain', () => {
  const p = l => ({ tests: [], open: { list: l.map(won => ({ won })) } });
  assert.equal(chanceOf(p([])), 0.5); assert.equal(chanceOf(p([true, false])), 0.5); assert.ok(chanceOf(p([true, true])) < 0.25); assert.ok(chanceOf(p([false, false])) > 0.75);
  assert.equal(chanceOf(p(Array(9).fill(true))), 0.1); assert.equal(chanceOf(p(Array(9).fill(false))), 0.9);
  const random = seeded(5); let many = 0;
  for (let t = 0; t < 400; t++) { const l = []; for (let n = 0; n < 10; n++) l.push(random() < chanceOf(p(l))); const g = l.filter(Boolean).length; if (g >= 7 || g <= 3) many++; }
  assert.ok(many < 40, `lopsided tests: ${many} of 400`);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { seenOf, extremesOf, wayOf, thumb, BIG } from '../js/training-extremes.js';
import { goodIdea } from '../js/training-plans.js';
import { readTraining } from '../js/training.js';
import { statsLayout } from '../js/stats-layout.js';

let n = 0;
const round = (r, o = {}) => ({ id: 'r' + ++n, at: '2026-12-23T10:00:00.000Z', symbol: 'AAPL', date: '2015-05-05', act: 'enter', side: 1, entry: 100, stop: 95, target: 110, out: { kind: r > 0 ? 'target' : 'stop', r, at: 3, start: 0, fill: 100, exit: 100 + 5 * r, best: Math.max(0, r) }, ...o });
const bar = p => ['d', p, p + 1, p - 1, p], flat = Array.from({ length: 400 }, () => bar(100)), frame = after => ({ bars: [...flat, ...after.map(bar)], at: 399 });
const seen = o => ({ high: 20, ran: 0, wild: 1, room: 2, up: null, dip: 0, back: null, ...o });

test('before the entry: the year\'s high, the last month, a usual day and the stop in usual days', () => {
  const f = frame([100, 101, 102, 103]);
  f.bars[250] = ['d', 100, 125, 99, 100];   // the high of the year
  const s = seenOf(round(1), f);
  assert.equal(s.high, 20); assert.equal(s.ran, 0); assert.ok(Math.abs(s.wild - 2) < 0.05, s.wild); assert.ok(Math.abs(s.room - 2.5) < 0.05, s.room);
  f.bars[100] = ['d', 100, 300, 99, 100];   // more than a year ago
  assert.equal(seenOf(round(1), f).high, 20);
  const short = seenOf(round(1, { side: -1, stop: 105, target: 90 }), frame([100, 99]));
  assert.ok(Math.abs(short.high - 1.01) < 0.01, 'a short is measured from the low');
});
test('on the way: the day of +1R, how far it went against before it, and whether it came after the way out', () => {
  const up = seenOf(round(2, { out: { kind: 'target', r: 2, at: 3, start: 0, fill: 100 } }), frame([100, 98, 105, 110]));
  assert.deepEqual([up.up, up.dip, up.back], [3, -0.6, null]);   // 97 is 0.6R under; there are no 20 days after it
  const loss = o => seenOf(round(-1, { out: { kind: 'stop', r: -1, at: 1, start: 0, fill: 100 } }), frame([99, 95, ...o]));
  assert.equal(loss([96, 104]).back, true); assert.equal(loss([96, 97]).back, null); assert.equal(loss(Array(20).fill(96)).back, false); assert.equal(loss([...Array(20).fill(96), 120]).back, false);
  assert.equal(loss([96, 104]).up, null);
  const short = seenOf(round(1, { side: -1, stop: 105, target: 90, out: { kind: 'target', r: 2, at: 1, start: 0, fill: 100 } }), frame([101, 95]));
  assert.deepEqual([short.up, short.dip], [2, -0.2]);   // bought in the middle of the first day, so only its close counts
});
test('what the group had and the others did not is told apart from what everyone had', () => {
  const win = Array.from({ length: 12 }, (_, i) => round(3, { seen: seen({ high: i ? 2 : 20, wild: 5, up: 4, dip: -0.2 }) })), other = Array.from({ length: 30 }, (_, i) => round(i % 3 ? -1 : 1, { seen: seen({ high: 30, wild: 5 }) }));
  const x = extremesOf([...win, ...other, round(0, { act: 'pass' })], 1);
  assert.deepEqual([x.group.length, x.rest.length, x.list.length, x.wait], [12, 30, 6, 0]);
  assert.match(x.differ[0].name, /השיא השנתי/); assert.ok(x.differ[0].sure && x.differ[0].a > 0.9 && x.differ[0].b === 0);
  assert.ok(x.common.some(t => /תנודתית/.test(t.name)) && !x.differ.some(t => /תנודתית/.test(t.name)));
  assert.equal(x.way.up, 4); assert.equal(x.way.dip, -0.2);
});
test('few entries are compared only as a direction, fewer than three are not, and what was not measured is not a no', () => {
  const some = k => extremesOf([...Array.from({ length: k }, () => round(3, { seen: seen({ high: 1 }) })), ...Array.from({ length: 5 }, () => round(-1, { seen: seen() }))], 1);
  assert.equal(some(2).differ.length, 0); assert.ok(some(4).differ.length && some(4).differ.every(t => !t.sure));
  const x = extremesOf([...Array.from({ length: 4 }, () => round(3)), ...Array.from({ length: 5 }, () => round(-1, { seen: seen() }))], 1);
  assert.ok(!x.differ.some(t => /שיא השנתי/.test(t.name))); assert.equal(x.wait, 4);
});
test('the losses: the worst first, the full ones are the group, and a strategy and the market are traits too', () => {
  const l = [round(-1.4), round(-0.95), round(-0.3), round(2), round(-1, { idea: { id: 'p', v: 1, ok: true } }), round(-1, { idea: { id: 'p', v: 1, ok: true } }), round(-1, { idea: { id: 'p', v: 1, ok: true } }), round(1), round(1)];
  const x = extremesOf(l, -1, { plans: [{ id: 'p', name: 'פריצה' }], on: () => 'down' });
  assert.equal(x.list[0].out.r, -1.4); assert.equal(x.list.length, 6); assert.equal(x.group.length, l.filter(r => r.out.r <= BIG.loss).length);
  assert.ok(x.differ.some(t => t.name === 'אסטרטגיה: פריצה' && t.gap > 0)); assert.ok(!x.common.some(t => /השוק/.test(t.name)));
  assert.equal(extremesOf([], -1).list.length, 0); assert.equal(wayOf([]).up, null);
});
test('a small chart: the entry stands at the same place, also for one that ended on its first day', () => {
  const at = s => s.match(/class="is-in" cx="([\d.]+)"/)[1], a = thumb(round(2), frame([100, 103, 106, 110, ...Array(40).fill(110)])), b = thumb(round(-1, { out: { kind: 'stop', r: -1, at: 0, start: 0, fill: 100, exit: 95 } }), frame([95, 96]));
  assert.equal(at(a), at(b)); for (const s of [a, b]) assert.ok(!/NaN|undefined|Infinity/.test(s) && s.includes('is-held'));
});
test('the rules that were not there are kept with the entry in their words, and what is measured stays with a round', () => {
  assert.deepEqual(goodIdea({ id: 'p', v: 1, ok: false, miss: ['א', ''] }).miss, ['א']); assert.equal('miss' in goodIdea({ id: 'p', v: 1, ok: true, miss: [] }), false);
  assert.equal(readTraining({ rounds: [round(1, { seen: seen({ up: 3 }) })] }).rounds[0].seen.up, 3);
});
test('the new cards take their place also in an order that was saved before them', () => {
  const { order } = statsLayout({ order: ['tests', 'found', 'kpis', 'trades', 'months', 'plans'] });
  assert.equal(order[order.indexOf('gains') + 1], 'losses');
});

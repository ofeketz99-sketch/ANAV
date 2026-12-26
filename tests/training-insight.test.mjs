import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/training.js';
import { PAPERS } from '../js/training-papers.js';
import { insight, strategies, sectorOf, marketOn, better } from '../js/training-insight.js';
import { memoryOf, without } from '../js/training-memory.js';

let n = 0;
const round = (r, o = {}) => ({ id: 'r' + ++n, at: '2026-12-23T10:00:00.000Z', symbol: 'AAPL', date: '2015-05-05', act: 'enter', side: 1, entry: 100, stop: 95, target: 110, tags: [], out: { kind: r > 0 ? 'target' : 'stop', r, at: 3 }, ...o });
const names = side => T.whysOf(side).enter;

test('the three indicators are reasons of their own, in both lists', () => {
  for (const side of [1, -1]) for (const act of ['enter', 'pass']) for (const x of T.SIGNALS) assert.ok(T.whysOf(side)[act].includes(T.signalTag(x, act)));
  assert.deepEqual(T.SIGNALS, ['RSI', 'Stoch RSI', 'MACD']);
});
test('every paper of the training has a sector', () => assert.deepEqual(PAPERS.filter(p => sectorOf(p.symbol) === 'אחר').map(p => p.symbol), []));
test('a strategy is a side with one or two reasons; worked and failed are told apart; few entries are left out', () => {
  const [a, b, c] = names(1), x = insight([...[2, 2, -1].map(r => round(r, { tags: [a, b] })), ...[-1, -1, 2, -1].map(r => round(r, { tags: [c] })), round(2, { tags: [names(1)[4]] })]);
  assert.deepEqual(x.worked.map(s => [s.name, s.n]), [[`לונג: ${a} + ${b}`, 3]]);   // the same three entries under each reason alone are not said again
  assert.deepEqual(x.failed.map(s => [s.name, s.n, s.avg]), [[`לונג: ${c}`, 4, -0.25]]);
  assert.equal(strategies([round(1, { tags: [a] })]).length, 0);
});
test('a pass, and an entry that never happened, are not counted', () => assert.equal(insight([round(1, { act: 'pass' }), round(0, { out: { kind: 'unfilled', r: 0, at: 0 } })]).n, 0));
test('the market: over or under the 200 day average, unknown before there are 200 days', () => {
  const bars = Array.from({ length: 260 }, (_, i) => { const p = i < 230 ? 100 + i : 50; return ['d' + i, p, p, p, p]; }), on = marketOn(bars);
  assert.equal(on('d100'), null); assert.equal(on('d220'), 'up'); assert.equal(on('d250'), 'down'); assert.equal(on('none'), null);
  const x = insight([round(2, { date: 'd220' }), round(-1, { date: 'd220', side: -1 }), round(3, { date: 'd250', side: -1 }), round(1, { date: 'd100' })], on);
  assert.deepEqual(x.market.map(r => r.n), [2, 1]);
  assert.deepEqual(x.against.map(r => [r.name, r.n, r.total]), [['עם השוק', 2, 5], ['נגד השוק', 1, -1]]);
  assert.equal(insight([round(1)]).market, null);
});
test('which did better is said only with enough on both sides', () => {
  const m = (name, n, avg) => ({ name, n, avg });
  assert.match(better([m('א', 2, 1), m('ב', 9, 0)]), /מספיק/); assert.match(better([m('א', 12, 1), m('ב', 12, 0)]), /יותר א\.$/); assert.match(better([m('א', 5, 0), m('ב', 12, 1)]), /ב\. מעט/); assert.match(better([m('א', 12, 1), m('ב', 12, 1.05)]), /זהה/);
});
test('memory: a test is one line, the open test is not listed, and a deletion takes only what was chosen', () => {
  const s = { rounds: [round(1, { id: 'p1' }), round(1, { id: 'a1', test: 'A' }), round(1, { id: 'a2', test: 'A' }), round(1, { id: 'o1', test: 'O' })], test: { id: 'O' } };
  const all = memoryOf(s);
  assert.deepEqual(all.map(l => l.ids).sort(), [['a1', 'a2'], ['p1']]);
  assert.deepEqual(without(s.rounds, all.filter(l => l.test)).map(r => r.id), ['p1', 'o1']);
});

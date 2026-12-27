import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/training.js';
import { PAPERS } from '../js/training-papers.js';
import { insight, strategies, sectorOf, marketOn, better, stopStudy, indicators, sure, helper, past } from '../js/training-insight.js';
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
  const m = (name, n, avg, edge = avg) => ({ name, n, avg, edge });
  assert.match(better([m('א', 2, 1), m('ב', 9, 0)]), /מספיק/); assert.match(better([m('א', 12, 1), m('ב', 12, 0)]), /טובה יותר א, בממוצע וגם מול/); assert.match(better([m('א', 5, 0), m('ב', 12, 1)]), /יותר ב,.* מעט/); assert.match(better([m('א', 12, 1), m('ב', 12, 1.05)]), /זהה/);
});
test('an average that is higher only because the side is easier is not called better', () => {
  const m = (name, avg, edge) => ({ name, n: 40, avg, edge }), says = better([m('עם', 0.52, 0.13), m('נגד', 0.23, 0.27)]);
  assert.match(says, /הממוצע גבוה יותר עם, אבל מול כניסה אקראית היתרון גדול יותר נגד/); assert.match(says, /0\.27R.*0\.13R/);
  assert.match(better([m('א', 0.5, 0.2), m('ב', 0.1, 0.15)]), /כמעט אין הבדל/); assert.match(better([m('א', 0.5, 0.1), m('ב', 0.45, 0.4)]), /כמעט זהה, אבל.*יותר ב/);
});
test('memory: a test is one line, the open test is not listed, and a deletion takes only what was chosen', () => {
  const s = { rounds: [round(1, { id: 'p1' }), round(1, { id: 'a1', test: 'A' }), round(1, { id: 'a2', test: 'A' }), round(1, { id: 'o1', test: 'O' })], test: { id: 'O' } };
  const all = memoryOf(s);
  assert.deepEqual(all.map(l => l.ids).sort(), [['a1', 'a2'], ['p1']]);
  assert.deepEqual(without(s.rounds, all.filter(l => l.test)).map(r => r.id), ['p1', 'o1']);
});

test('the first stop: by its distance from the entry, for both sides, with the best band among those with enough entries', () => {
  const l = [...[2, 2, -1].map(r => round(r, { stop: 96 })), ...[-1, -1, 2].map(r => round(r, { stop: 107, side: -1, target: 86 })), round(9, { stop: 80 })], x = stopStudy(l);
  assert.deepEqual(x.bands.map(b => b.n), [0, 3, 3, 0, 1]);
  assert.equal(x.best, x.bands[1]); assert.equal(x.best.avg, 1); assert.equal(x.sure, false);   // the single 9R is not enough to be the best
  assert.equal(x.bands[2].hit, 2 / 3); assert.equal(x.usual, 7);
  assert.equal(stopStudy([round(1, { stop: 97 }), round(1, { stop: 95 })]).bands[0].n, 1);   // 3% exactly belongs to "up to 3%"
});
test('the room that gaining entries needed is in % of the price, and entries that lost do not count', () => {
  const at = (r, worst, stop) => round(r, { stop, out: { kind: 'target', r, at: 3, worst } });
  assert.equal(stopStudy([at(2, -0.5, 90), at(2, -0.2, 90), at(2, -0.1, 90), at(2, -0.3, 90), at(2, -0.9, 90), at(-1, -1, 90)]).room.toFixed(1), '5.0');
  assert.equal(stopStudy([at(2, -0.5, 90)]).room, null);
});
test('an indicator is measured by the gap between the entries it supported and those it was against', () => {
  const f = { bars: Array.from({ length: 400 }, (_, i) => { const p = 60 + i / 10; return ['d' + i, p, p + 1, p - 1, p]; }), at: 399 }, all = T.signs(f, 1);
  const why = ok => ({ signs: all.map(([t]) => [t, t.includes('MACD') ? ok : 1]) });
  const x = indicators([...[2, 2, 2].map(r => round(r, { why: why(1), tags: ['MACD בעד'] })), ...[-1, -1, 2].map(r => round(r, { why: why(0) }))]);
  assert.equal(x.length, all.length); assert.deepEqual(x.map(q => q.yes.n + q.no.n), all.map(() => 6));   // every sign of the chart is found
  assert.deepEqual([x[0].name, x[0].gap, x[0].marked.n], ['MACD', 2, 3]);
  assert.equal(x[1].gap, null);
});
test('a gap is sure only with enough entries and when it is far over chance', () => {
  const l = (n, a, b) => Array.from({ length: n }, (_, i) => (i % 2 ? a : b));
  assert.equal(sure(l(8, 2, 1), l(20, -1, 0)), false); assert.equal(sure(l(20, 2, -1), l(20, 2, -1.2)), false); assert.equal(sure(l(20, 2, 1), l(20, -1, 0)), true); assert.equal(sure(l(20, -1, 0), l(20, 2, 1)), false);
});
test('a gain on ten entries is named before a higher average on a few, and a loss on ten is not', () => {
  const l = (n, r, stop) => Array.from({ length: n }, () => round(r, { stop })), names = x => x.best.name;
  assert.equal(names(stopStudy([...l(3, 3, 98), ...l(10, 1, 94)])), stopStudy([]).bands[2].name);
  assert.equal(names(stopStudy([...l(3, 3, 98), ...l(10, -1, 94)])), stopStudy([]).bands[0].name);
  const q = (gap, n) => ({ gap, yes: { n }, no: { n } });
  assert.equal(helper([q(2, 3), q(1, 10)]).gap, 1); assert.equal(helper([q(2, 3), q(-1, 10)]).gap, 2); assert.equal(helper([q(-1, 10), q(null, 0)]), null);
});
test('what an entry brought in R, percent and dollars; a pass and an entry that never happened brought nothing', () => {
  const y = T.yieldOf(round(2)); assert.deepEqual([y.r, y.pct, y.usd], [2, 10, 10]);   // a risk of 5 out of 100, twice
  assert.equal(T.yieldOf(round(-1, { side: -1, entry: 100, stop: 110, out: { kind: 'stop', r: -1, at: 1, fill: 80 } })).pct, -12.5);
  assert.equal(T.yieldOf(round(0, { act: 'pass' })), null); assert.equal(T.yieldOf(round(0, { out: { kind: 'void', r: 0, at: 0 } })), null);
  assert.equal(T.readTraining(null).prefs.tally, true); assert.equal(T.readTraining({ prefs: { tally: false } }).prefs.tally, false);
});
test('how the same choice went before: by the choice and by each reason, without what was not settled', () => {
  const list = [round(2, { tags: ['א'] }), round(-1, { tags: ['א', 'ב'] }), round(3, { side: -1, tags: ['א'] }), round(0, { out: { kind: 'unfilled', r: 0, at: 0 } }),
    round(0, { act: 'pass', tags: ['א'], mine: 'right' }), round(0, { act: 'pass', mine: 'missed' }), round(0, { act: 'pass' })];
  assert.deepEqual(past(list, 1, ['א', 'ג']).map(x => [x.name, x.n, x.good, x.avg]), [['א', 2, 1, 0.5], ['ג', 0, 0, null], ['כל הלונגים', 2, 1, 0.5]]);
  assert.deepEqual(past(list, 0, ['א']).map(x => [x.name, x.n, x.good, x.avg]), [['א', 1, 1, null], ['כל הוויתורים', 2, 1, null]]);
  assert.deepEqual(past(list, undefined).map(x => x.n), [2, 1, 2]);
});

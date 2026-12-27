import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/training.js';
import * as M from '../js/training-manage.js';
import { sma, ema, rsi, stochRsi, macd, atr } from '../js/indicators.js';
import { PAPERS, DRAWN } from '../js/training-papers.js';
import { daysShown, niceTicks, spread, tradeChart, INDICATORS, dragTo, edgeOf, stretch, layout, holdTo, mostOf } from '../js/trade-chart.js';
import { closedGroups } from '../js/menu-groups.js';
import { handle, normalizeFilings, resetEventsCache } from '../netlify/functions/market.mjs';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
// Quiet made-up days: a price that moves by `step` a day, with a range of 1 to each side.
const START = Date.parse('2015-01-01T00:00:00Z'), dateAt = i => new Date(START + i * 864e5).toISOString().slice(0, 10);
const made = (n, step = 0, base = 100) => Array.from({ length: n }, (_, i) => { const c = base + i * step, o = c - step; return [dateAt(i), o, Math.max(o, c) + 1, Math.min(o, c) - 1, c]; });
const long = { side: 1, entry: 100, stop: 95, target: 110 }, bar = (o, h, l, c, i = 0) => [dateAt(i), o, h, l, c];

test('indicators: averages, RSI, Stoch RSI, MACD and ATR', () => {
  assert.deepEqual(sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
  assert.deepEqual(ema([2, 4, 6, 8], 3), [null, null, 4, 6]);
  assert.deepEqual(ema([null, 2, 4], 2), [null, null, 3]);
  // The textbook example of Wilder's RSI.
  const v = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.00, 46.03];
  near(rsi(v)[14], 70.46, 0.1); near(rsi(v)[15], 66.25, 0.1); assert.equal(rsi(v)[13], null);
  assert.equal(rsi(Array(20).fill(5)).at(-1), 50);
  const wave = Array.from({ length: 120 }, (_, i) => 100 + 10 * Math.sin(i / 5)), st = stochRsi(wave);
  assert.ok(st.k.filter(x => x !== null).every(x => x >= -1e-9 && x <= 100 + 1e-9)); assert.equal(st.k.findIndex(x => x !== null), 14 + 13 + 2);
  const m = macd(wave); assert.equal(m.line.findIndex(x => x !== null), 25); assert.equal(m.signal.findIndex(x => x !== null), 33); near(m.hist.at(-1), m.line.at(-1) - m.signal.at(-1));
  near(atr(made(40)).at(-1), 2);
});
test('an indicator never looks at days that were not shown yet', () => {
  const wave = Array.from({ length: 200 }, (_, i) => 100 + 10 * Math.sin(i / 7) + i / 9), cut = wave.slice(0, 150);
  for (const f of [v => sma(v, 20), v => ema(v, 21), rsi, v => stochRsi(v).d, v => macd(v).signal]) assert.deepEqual(f(wave).slice(0, 150), f(cut));
});
test('the papers: known symbols, once each', () => {
  assert.ok(DRAWN.length > 400 && DRAWN.length < PAPERS.length);
  assert.ok(DRAWN.every(p => p.since <= 2022));   // enough days left to choose one from
  assert.equal(new Set(PAPERS.map(p => p.symbol)).size, PAPERS.length);
  assert.ok(PAPERS.every(p => /^[A-Z.]{1,5}$/.test(p.symbol) && p.name && /^\d+$/.test(p.cik) && p.since > 1950));
});
test('a chart is drawn from a random stretch, leaves out recent papers, and ends before today', () => {
  for (const r of [0, 0.5, 0.9999]) {
    const d = T.draw(PAPERS, '2026-12-23', [PAPERS[0].symbol], () => r);
    assert.notEqual(d.paper.symbol, PAPERS[0].symbol);
    assert.ok(d.from >= '2003-01-01' && d.to < '2026-12-23' && d.from < d.to);
  }
  const list = made(700, 0.01);
  for (const r of [0, 0.4, 0.9999]) { const at = T.pickDay(list, () => r); assert.ok(at >= T.BEFORE - 1 && list.length - 1 - at >= T.MOST); assert.ok(T.frame(list, list[at][0])); }
  assert.equal(T.pickDay(made(300)), -1);
  assert.equal(T.pickDay(made(700).map((b, i) => (i > 420 ? b.map((x, k) => (k ? x * 3 : x)) : b)), () => 0), -1, 'a broken price is not used');
});
test('the price of the decision day is always 100', () => {
  const f = T.frame(made(700, 0.5, 40), dateAt(500));
  near(f.bars[f.at][4], 100); assert.equal(f.bars[f.at][0], dateAt(500)); assert.equal(f.bars.length, T.BEFORE + 199, 'an old round may have fewer days after it');
  assert.equal(T.frame(made(900), dateAt(500)).bars.length, T.BEFORE + 399); assert.equal(T.frame(made(540), dateAt(500)), null);
  const p = T.firstPlan(f); assert.equal(T.planError(p), ''); near(T.ratioOf(p), 2, 0.02);
  assert.equal(T.planError(T.firstPlan(f, -1)), '');
});
test('a plan has to make sense for its side', () => {
  assert.match(T.planError({ ...long, stop: 101 }), /מתחת/); assert.match(T.planError({ ...long, side: -1 }), /מעל/); assert.match(T.planError({ ...long, target: NaN }), /צריך/); assert.match(T.planError({ ...long, target: 99 }), /מעל/);
});
test('the stop, the target, and a day that touches both', () => {
  assert.equal(T.play(long, [bar(100, 104, 98, 103), bar(103, 111, 102, 108)]).kind, 'target');
  const t = T.play(long, [bar(100, 104, 98, 103), bar(103, 111, 102, 108)]); assert.equal(t.r, 2); assert.equal(t.at, 1); assert.equal(t.worst, -0.4);
  const s = T.play(long, [bar(100, 101, 94, 96)]); assert.equal(s.kind, 'stop'); assert.equal(s.r, -1);
  assert.equal(T.play(long, [bar(100, 112, 94, 111)]).kind, 'stop');
});
test('a price that opens past the stop or the target is paid at the opening', () => {
  const s = T.play(long, [bar(100, 101, 99, 100), bar(90, 92, 88, 91)]); assert.equal(s.exit, 90); assert.equal(s.r, -2);
  const t = T.play(long, [bar(100, 101, 99, 100), bar(115, 116, 112, 113)]); assert.equal(t.exit, 115); assert.equal(t.r, 3);
});
test('the market entry is bought at the next opening, and the risk stays as planned', () => {
  const o = T.play(long, [bar(102, 111, 101, 110)]); assert.equal(o.fill, 102); near(o.r, 1.6);
  assert.equal(T.play(long, [bar(94, 99, 93, 98)]).kind, 'void'); assert.equal(T.play(long, [bar(111, 112, 109, 110)]).kind, 'void');
});
test('an order away from the price waits, and is dropped after ten days', () => {
  const wait = { ...long, entry: 98, stop: 95, target: 104 };
  const o = T.play(wait, [bar(100, 101, 99, 100), bar(100, 105, 97, 99), bar(99, 105, 98, 104)]);
  assert.equal(o.start, 1); assert.equal(o.fill, 98); assert.equal(o.at, 2, 'the high of the buying day came at an unknown hour, so it is not a target');
  assert.equal(T.play(wait, Array(20).fill(bar(100, 101, 99, 100))).kind, 'unfilled');
  const up = { ...long, entry: 103 }; assert.equal(T.play(up, [bar(100, 104, 99, 103.5), bar(103, 111, 102, 110)]).fill, 103);
});
test('a short is the mirror of a long', () => {
  const short = { side: -1, entry: 100, stop: 105, target: 90 };
  assert.equal(T.play(short, [bar(100, 102, 89, 91)]).r, 2); assert.equal(T.play(short, [bar(100, 106, 99, 104)]).r, -1);
  assert.equal(T.play(short, [bar(100, 102, 96, 97), bar(97, 98, 95, 96)], 1).kind, 'left');
});
test('time runs out at the last close, and leaving early counts the close of that day', () => {
  const flat = Array(60).fill(bar(100, 103, 98, 101)); assert.equal(T.play(long, flat).kind, 'time'); near(T.play(long, flat).r, 0.2);
  const l = T.play(long, flat, 4); assert.equal(l.kind, 'left'); assert.equal(l.at, 4);
});

// A quiet chart, and the same one with a jump of 20% on the fifth day after the decision.
const quiet = made(T.BEFORE + T.AFTER), leap = quiet.map((b, i) => (i >= T.BEFORE + 4 ? [b[0], ...b.slice(1).map(x => x * 1.2)] : b)), day = dateAt(T.BEFORE - 1), plan = { side: 1, entry: 100, stop: 96, target: 108 };
const round = (f, p, act) => ({ act, ...p, out: T.play(p, f.bars.slice(f.at + 1)) });
test('a rise that came from one jump is bad luck and not a mistake', () => {
  const f = T.frame(leap, day), r = round(f, plan, 'pass');
  assert.ok(r.out.r >= 1);
  assert.deepEqual(T.jumps(f).map(j => j.i), [4]);
  const w = T.judge(f, r, null, []);
  assert.equal(w.verdict, 'luck'); assert.equal(w.jump.move, 20); assert.equal(w.cause, 'unknown'); assert.equal(w.market, null);
});
test('a steady rise was there to be seen; a pass on a loss was right', () => {
  const rise = made(T.BEFORE + T.AFTER, 0.35, 60), f = T.frame(rise, day), p = { side: 1, entry: 100, stop: 97, target: 105 }, w = T.judge(f, round(f, p, 'pass'));
  assert.ok(['missed', 'unclear'].includes(w.verdict)); assert.equal(w.jump, undefined);
  const g = T.frame(made(T.BEFORE + T.AFTER, -0.1, 200), day); assert.equal(T.judge(g, round(g, plan, 'pass')).verdict, 'right');
  const small = T.frame(quiet, day); assert.equal(T.judge(small, round(small, { ...plan, entry: 99.5, stop: 95 }, 'pass')).verdict, 'small');
});
test('what stood behind a jump: the whole market, a report of the company, or nothing known', () => {
  const j = { date: '2025-04-09', move: 12 }, spy = new Map([['2025-04-09', 9.5], ['2024-05-02', 0.2]]);
  assert.equal(T.causeOf(j, spy, []).cause, 'market'); assert.match(T.causeOf(j, spy, []).text, /מכסים/);
  const k = { date: '2024-05-02', move: 12 }, why = e => T.causeOf(k, spy, e);
  assert.equal(why([{ date: '2024-05-01', after: true, items: ['2.02', '9.01'] }]).text, 'פרסום תוצאות כספיות');
  assert.equal(why([{ date: '2024-05-02', after: true, items: ['2.02'] }]).cause, 'unknown', 'results after the close did not move the day before');
  assert.equal(why([{ date: '2024-05-06', after: false, items: ['1.01'] }]).text, 'חתימה על הסכם מהותי');
  assert.equal(why([{ date: '2024-05-02', after: false, items: ['5.07'] }]).cause, 'unknown');
  assert.equal(why(null).cause, 'unknown');
  assert.equal(T.causeOf({ date: '2024-05-06', move: 9 }, null, [{ date: '2024-05-03', after: true, items: ['8.01'] }]).cause, 'company', 'after Friday\'s close comes Monday');
});
test('a taken trade that a jump decided is marked', () => {
  const f = T.frame(leap, day), up = T.judge(f, round(f, plan, 'enter')); assert.equal(typeof up.luck, 'boolean'); assert.equal(up.verdict, undefined);
  const short = { side: -1, entry: 100, stop: 104, target: 98.8 }, shorted = round(f, short, 'enter'); assert.ok(shorted.out.r !== 0);
});
const saved = (o = {}) => ({ id: 'a', at: '2026-12-23T10:00:00.000Z', symbol: 'AAPL', date: '2015-05-05', act: 'enter', side: 1, entry: 100, stop: 95, target: 110, tags: ['מגמה'], out: { kind: 'target', r: 2, at: 3 }, ...o });
test('statistics count each kind of decision, and luck stays out of the score', () => {
  const list = [saved(), saved({ out: { kind: 'stop', r: -1, at: 1 }, why: { luck: true } }), saved({ out: { kind: 'unfilled', r: 0, at: 9 } }), ...['right', 'luck', 'missed', 'small', 'unclear'].map(v => saved({ act: 'pass', why: { verdict: v } })), saved({ act: 'pass', why: { verdict: 'missed' }, mine: 'luck' })];
  const s = T.stats(list);
  assert.equal(s.entered, 2); assert.equal(s.idle, 1); assert.equal(s.passed, 6); assert.equal(s.total, 1); assert.equal(s.winRate, 0.5); assert.equal(s.badLuck, 1);
  assert.deepEqual(s.pass, { right: 1, small: 1, luck: 2, missed: 1, unclear: 1 });
  assert.equal(s.decided, 4); assert.equal(s.made.care, 75); assert.equal(s.score, 74); assert.deepEqual(s.curve, [2, 1]); assert.deepEqual(s.tags, [{ tag: 'מגמה', n: 2, avg: 0.5, win: 0.5 }]);
  assert.equal(T.stats([]).score, null);
});
test('a position is held for as long as was chosen, and 60 days when nothing was', () => {
  const slow = Array.from({ length: 250 }, (_, i) => bar(100, i === 149 ? 111 : 103, 98, 101));
  assert.deepEqual([undefined, 60, 120].map(hold => { const o = T.play({ ...long, hold }, slow); return [o.kind, o.at]; }), [['time', 59], ['time', 59], ['time', 119]]);
  const o = T.play({ ...long, hold: 250 }, slow); assert.equal(o.kind, 'target'); assert.equal(o.at, 149);
  // A jump after the 60th day is found too, and without it the same number of days is left.
  const late = made(T.BEFORE + T.MOST).map((b, i) => (i >= T.BEFORE + 99 ? [b[0], ...b.slice(1).map(x => x * 1.2)] : b)), f = T.frame(late, day), r = { ...round(f, { ...plan, hold: 120 }, 'pass'), hold: 120 };
  assert.equal(r.out.at, 99); const w = T.judge(f, r, null, []); assert.equal(w.jump.i, 99); assert.equal(w.verdict, 'luck'); assert.equal(T.without(f, [99], 120).length, 119);
  const kept = T.readTraining({ rounds: [saved({ hold: 120 }), saved({ hold: '<b>' }), saved({ hold: 1999 })], prefs: { hold: 250 } }); assert.deepEqual(kept.rounds.map(x => x.hold), [120]); assert.equal(kept.prefs.hold, 250);
  assert.equal(T.readTraining(null).prefs.hold, 60);
});
test('practice and tests are kept apart, and an open test shows nothing', () => {
  const s = T.readTraining({ rounds: [saved(), saved({ id: 'b', test: 't1', size: 5 }), saved({ id: 'c', test: 't2', size: 5 }), { id: 'x' }, saved({ symbol: '<b>' })], test: { id: 't2', size: 5, at: 'x', open: { symbol: 'AAPL', date: 'bad' } }, prefs: { days: 7, show: ['rsi', 3] } });
  assert.equal(s.rounds.length, 3); assert.deepEqual(T.practiceOf(s).map(r => r.id), ['a']); assert.deepEqual(T.testsOf(s).map(t => t.id), ['t1']);
  assert.equal(s.test.open, null); assert.equal(s.prefs.days, null); assert.deepEqual(s.prefs.show, ['rsi']);
  assert.deepEqual(T.readTraining(null).rounds, []);
});
test('the chart draws every indicator, and hides the dates until the end', () => {
  const f = T.frame(made(700, 0.02), dateAt(500)), o = { bars: f.bars.slice(0, f.at + 1), first: f.at - 119, slots: 180, width: 800, height: 600, plan: long, show: INDICATORS.map(i => i[0]), cut: f.at, from: f.at + 1, to: f.at + 60, edit: true, label: 'x' };
  const { svg } = tradeChart(o);
  assert.ok(!/NaN|undefined|Infinity/.test(svg)); assert.ok(!/\d\d\/\d\d\/\d\d/.test(svg)); assert.match(svg, /data-line="stop"/);
  assert.match(tradeChart({ ...o, dates: true, edit: false }).svg, /\d\d\/\d\d\/\d\d/);
  assert.deepEqual(niceTicks(0, 10, 5), [0, 2, 4, 6, 8, 10]);
  const y = spread([10, 12, 100], 20, 0, 200); assert.ok(y[1] - y[0] >= 19.9 && y[2] === 100);
});
test('a position that is held long keeps its place: the last candle stops at 70% of the width', () => {
  for (const [n, future] of [[60, 60], [120, 60], [120, 120], [200, 120], [60, 26]]) for (const shown of [0, 1, 40, 60, 119, 400, 1000]) {
    const { first, room } = daysShown({ at: 900, n, future, shown, holding: true }), slots = n + future, part = (900 + shown + 1 - first) / slots;
    assert.ok(part <= 0.7 + 1e-9 || shown === 0 && n / slots <= 0.7 + 1 / slots, `${n}/${future}/${shown}: ${part}`); assert.ok(first >= 900 - n + 1 && slots - (900 + shown + 1 - first) >= room);
  }
  assert.equal(daysShown({ at: 900, n: 120, future: 60, shown: 60, holding: false }).first, 784);
  // Lines of long ago, left of the chart, do not squeeze its scale.
  const held = { path: [{ from: 0, stop: 5, target: 900 }, { from: 40, stop: 95, target: 112 }] }, L = first => layout({ bars: made(100), first, slots: 100, width: 800, height: 500, plan: long, show: [], held });
  assert.ok(L(0).range[1] > 900 && L(50).range[1] < 400);
});
test('a line is dragged as far as wanted, and never past another line', () => {
  const range = [80, 120], short = { side: -1, entry: 100, stop: 105, target: 90 };
  assert.deepEqual(dragTo(long, 'target', 300, range), [300, true]); assert.deepEqual(dragTo(long, 'target', 90, range), [100.2, false]);
  assert.deepEqual(dragTo(long, 'stop', 40, range), [40, true]); assert.deepEqual(dragTo(long, 'stop', -5, range), [0.5, false]); assert.equal(dragTo(long, 'stop', 104, range)[0], 99.8);
  assert.deepEqual(dragTo(short, 'target', 50, range), [50, true]); assert.deepEqual(dragTo(short, 'stop', 200, range), [200, true]); assert.equal(dragTo(short, 'stop', 90, range)[0], 100.2);
  assert.equal(dragTo(long, 'entry', 100.3, range)[0], 100); assert.equal(dragTo(long, 'entry', 130, range)[0], 109.8);
  for (const p of [long, short]) for (const k of ['entry', 'stop', 'target']) for (const v of [-50, 1, 100, 5000]) assert.equal(T.planError({ ...p, [k]: dragTo(p, k, v, range)[0] }), '');
});
test('the scale opens at the edge the line is held at, and only there', () => {
  const L = layout({ bars: made(100), first: 0, slots: 160, width: 800, height: 500, plan: long, show: [], edit: true });
  assert.ok(L.range[1] > 110 + 2, 'there is room above the target'); assert.equal(edgeOf(L.y(110), L), 0); assert.equal(edgeOf(-30, L), 1); assert.equal(edgeOf(900, L), -1); assert.equal(edgeOf(200, L), 0);
  const low = layout({ bars: made(100), first: 0, slots: 160, width: 340, height: 220, plan: long, show: [], edit: true }); assert.equal(edgeOf(low.y(110), low), 0); assert.equal(edgeOf(low.y(95), low), 0);
  assert.deepEqual(stretch([80, 120], 0, 1), [80, 120]);
  const up = stretch([80, 120], 1, 1); assert.equal(up[0], 80); assert.ok(up[1] > 160); assert.ok(stretch([80, 120], 0.2, 1)[1] < up[1]);
  assert.deepEqual(stretch([5, 120], -1, 5), [0, 120]); assert.equal(stretch([80, 900], 1, 9)[1], 1050);
});
test('the menu remembers which groups were closed', () => {
  assert.deepEqual(closedGroups('{"closed":["השקעות",4]}'), ['השקעות']); assert.deepEqual(closedGroups('nope'), []); assert.deepEqual(closedGroups(null), []);
});
test('the reports of a company, in New York time, with the older files when they are needed', async () => {
  resetEventsCache();
  const recent = { form: ['8-K', '4', '8-K'], filingDate: ['2024-05-01', '2024-04-02', '2024-01-10'], acceptanceDateTime: ['2024-05-01T20:05:00.000Z', '', '2024-01-10T13:00:00.000Z'], items: ['2.02,9.01', '', '1.01'] };
  assert.deepEqual(normalizeFilings(recent), [{ date: '2024-05-01', after: true, items: ['2.02', '9.01'] }, { date: '2024-01-10', after: false, items: ['1.01'] }]);
  const asked = [], fetchFn = async u => { asked.push(String(u)); return new Response(JSON.stringify(/submissions-001/.test(u) ? { form: ['8-K'], filingDate: ['2010-03-03'], acceptanceDateTime: ['2010-03-03T13:00:00.000Z'], items: ['8.01'] } : { filings: { recent, files: [{ name: 'CIK0000320193-submissions-001.json', filingFrom: '2009-01-01', filingTo: '2015-01-01' }, { name: '../x.json', filingFrom: '2009-01-01', filingTo: '2015-01-01' }] } })); };
  const get = async q => (await handle(new Request('https://x.test/api/market?' + q), {}, fetchFn));
  assert.equal((await (await get('events=320193&start=2024-04-01&end=2024-06-01')).json()).events.length, 1); assert.equal(asked.length, 1);
  assert.deepEqual((await (await get('events=320193&start=2010-01-01&end=2010-06-01')).json()).events.map(e => e.date), ['2010-03-03']); assert.equal(asked.length, 2);
  assert.equal((await get('events=abc&start=2010-01-01&end=2010-06-01')).status, 400);
});
test('conclusions compare only what has enough decisions, and say which way it went', () => {
  const signs = n => Array.from({ length: 6 }, (_, i) => ['x', i < n ? 1 : 0]), one = (r, o = {}) => saved({ out: { kind: r > 0 ? 'target' : 'stop', r, at: 3 }, why: { signs: signs(5) }, ...o });
  assert.deepEqual(T.conclusions([]), []); assert.deepEqual(T.conclusions([one(2)]), []);
  const against = { why: { signs: signs(1) }, side: -1, tags: ['היפוך'] }, list = [one(2), one(2), one(-1, against), one(-1, against), ...['right', 'missed'].map(v => saved({ act: 'pass', why: { verdict: v, signs: [] } }))];
  const by = Object.fromEntries(T.conclusions(list).map(c => [c.key, c]));
  assert.deepEqual(Object.keys(by), ['risk', 'edge', 'signs', 'sides', 'tags', 'missed']);
  assert.deepEqual(by.risk.bars, [['רוב הסימנים נגד', 2, null]]);
  assert.equal(by.edge.tone, 'good'); near(by.edge.bars[1][1], 100 / 3); assert.deepEqual(by.signs.bars.map(b => b[1]), [2, -1]); assert.equal(by.signs.tone, 'good');
  assert.match(by.tags.title, /מגמה.*היפוך/); assert.match(by.sides.title, /לונג/); assert.equal(by.missed.bars[0][1], 1);
});
test('signs that are even are neither for nor against, and the two cards that count "most signs against" agree', () => {
  const one = (n, r) => saved({ out: { kind: 'stop', r, at: 3 }, why: { signs: Array.from({ length: 6 }, (_, i) => ['x', i < n ? 1 : 0]) } }), l = [one(5, 2), one(4, 1), one(3, 2), one(1, -1), one(2, -1)], by = Object.fromEntries(T.conclusions(l).map(c => [c.key, c]));
  assert.deepEqual(l.map(T.leanOf), [1, 1, 0, -1, -1]); assert.equal(T.leanOf(saved({ why: null })), 0);
  assert.equal(by.risk.bars[0][1], 2); assert.equal(by.signs.bars[1][2], 2); assert.match(by.signs.text, /כניסה אחת/);
});
test('an entry that succeeded is not an entry that gained, and entries and passes have a score each', () => {
  const out = { kind: 'stop', r: -0.5, at: 3 }, l = [saved({ managed: true, out: { ...out, clean: true } }), saved({ managed: true, out: { ...out, clean: null } }), saved({ out }), saved({ out: { kind: 'void', r: 0, at: 0 } }), saved({ act: 'pass', why: { verdict: 'right' } })];
  assert.deepEqual(l.slice(0, 4).map(T.hitOf), [true, null, false, null]);
  assert.deepEqual(T.careOf(l), { enter: { n: 2, v: 75 }, pass: { n: 1, v: 100 } }); assert.deepEqual(T.careOf([]), { enter: { n: 0, v: null }, pass: { n: 0, v: null } });
});
test('the score rewards care: a pass on a good move is not a mistake, and a risky entry never gets all the points', () => {
  const why = (n, o = {}) => ({ why: { signs: Array.from({ length: 6 }, (_, i) => ['x', i < n ? 1 : 0]), ...o } }), lost = { out: { kind: 'stop', r: -1, at: 1 } }, pass = verdict => saved({ act: 'pass', why: { verdict } });
  assert.deepEqual([saved(why(3)), saved({ ...why(3), ...lost }), saved(why(2)), saved({ ...why(2), ...lost })].map(T.pointsOf), [100, 50, 50, 0]);
  assert.deepEqual(T.risksOf(saved({ target: 104 })), ['ratio']); assert.deepEqual(T.risksOf(saved({ out: { kind: 'target', r: 2, at: 3, wide: { n: 1, r: -1 } } })), ['wide']);
  assert.equal(T.pointsOf(saved(why(5, { luck: true }))), 50); assert.equal(T.pointsOf(saved(why(1, { luck: true }))), 0);
  assert.deepEqual(['right', 'missed', 'luck', 'small', 'unclear'].map(v => T.pointsOf(pass(v))), [100, 50, null, null, null]);
  const by = l => T.stats(l).score, luck = Array(4).fill(saved(why(1)));
  assert.ok(by(Array(4).fill(pass('missed'))) >= by(luck), 'passing on every good move is not worse than risky wins');
  assert.equal(by([saved(why(5)), saved(why(5)), ...['right', 'right', 'right', 'missed', 'missed', 'missed', 'small', 'unclear'].map(pass)]), 84);
});
test('the score counts the results: the average, the rate against what is needed, and the largest fall', () => {
  const signs = n => ({ why: { signs: Array.from({ length: 6 }, (_, i) => ['x', i < n ? 1 : 0]) } }), l = (rs, n = 5) => rs.map(r => saved({ ...signs(n), out: { kind: r > 0 ? 'target' : 'stop', r, at: 1 } })), score = rs => T.scoreOf(l(rs));
  const even = score([2, -1, -1]); for (const p of even.parts) near(p.points, 50);   // no gain and no loss is the middle of every measure
  near(even.parts[1].need, 1 / 3);
  const all = n => Array(n).fill(2); near(score(all(5)).weight, 0.25); assert.equal(score(all(5)).score, 100);
  assert.deepEqual(score([-1, -1]).parts.map(p => p.points), [0, 0, 0]);
  assert.ok(score([2, 2, -1, -1]).score > score([0.5, 0.5, -1, -1]).score, 'the same rate with larger gains is worth more');
  assert.equal(T.scoreOf(l(all(20), 1)).score, 50, 'gains of risky entries do not raise the score'); assert.equal(T.scoreOf(l(Array(20).fill(-1), 1)).score, 0);
  const only = T.scoreOf([saved({ act: 'pass', why: { verdict: 'right' } })]); assert.deepEqual([only.score, only.weight, only.parts], [100, 0, []]); assert.equal(T.scoreOf([]), null);
});
const managed = { side: 1, entry: 100, stop: 95, target: 110, hold: 60 };
// A quiet past, and then days that close at the given prices; what is left of the time stays at the last of them.
const ahead = list => { const past = made(T.BEFORE), l = [...list, ...Array(60 - list.length).fill(list.at(-1))]; return { at: T.BEFORE - 1, bars: [...past, ...l.map((c, i) => { const o = i ? l[i - 1] : 100; return [dateAt(T.BEFORE + i), o, Math.max(o, c), Math.min(o, c), c]; })] }; };
test('a managed position stops where there is something to decide, and the target does not sell it', () => {
  const f = ahead([103, 109.2, 112, 118, 112, 108]), a = M.manage(managed, f);
  assert.deepEqual([a.over, a.at, a.alerts], [false, 1, ['near']]);
  const b = M.manage(managed, f, [{ i: 1, do: 'hold' }]); assert.deepEqual([b.at, b.alerts], [2, ['target']]);
  const c = M.manage(managed, f, [{ i: 1, do: 'hold' }, { i: 2, do: 'hold' }]); assert.deepEqual([c.at, c.alerts], [4, ['drop']]);
  const out = M.manage(managed, f, [{ i: 1, do: 'hold' }, { i: 2, do: 'half' }, { i: 4, do: 'close' }]).out;
  assert.equal(out.kind, 'left'); near(out.r, 2.4); assert.equal(out.best, 3.6); assert.equal(out.clean, true); near(out.held, 1.6); assert.equal(out.fixed, 2);
});
test('a fall stops the days when a third of the best gain is gone, and at least 1R, and the average only after a gain', () => {
  const far = { ...managed, target: 200 }, stops = (list, acts = [], kinds = ['drop', 'average']) => { const m = M.manage(far, ahead(list), acts, false, (_, a) => a.filter(k => kinds.includes(k))); return m.over ? null : [m.at, m.alerts[0]]; };
  assert.deepEqual(stops([110, 120, 130, 122, 119]), [4, 'drop'], '6R: a fall of 1.6R is not yet a third of it, 2.2R is');
  assert.deepEqual(stops([106, 102, 100.5]), [2, 'drop'], '1.2R: a fall of less than 1R is not worth a stop');
  assert.equal(stops([110, 120, 130, 119, 130.5, 119], [{ i: 3, do: 'hold' }], ['drop']), null, 'the same fall from nearly the same high does not ask twice');
  assert.equal(stops([101, 101, 101, 101, 101, 101, 101, 101, 101, 101, 101, 101, 96]), null, 'with no gain there is no trend that breaks');
});
test('a moved stop sells, a position nobody touched ends with the time, and a decision never sees the days after it', () => {
  const f = ahead([103, 112, 106, 90]), out = M.manage(managed, f, [{ i: 1, do: 'hold', stop: 108 }]).out; assert.deepEqual([out.kind, out.at, out.exit], ['stop', 2, 108]);
  assert.equal(M.manage(managed, ahead([101, 102]), []).out.kind, 'time'); assert.equal(M.manage(managed, ahead([97, 90]), []).out.clean, false);
  const g = { ...f, bars: f.bars.map((b, i) => (i > f.at + 2 ? [b[0], 50, 50, 50, 50] : b)) }; assert.deepEqual(M.manage(managed, f), M.manage(managed, g));
  const short = M.manage({ side: -1, entry: 100, stop: 105, target: 90, hold: 60 }, ahead([97, 89])); assert.deepEqual([short.at, short.alerts], [1, ['target']]);
});
test('a held stop only comes closer, by hand and by dragging', () => {
  const was = { ...managed }, range = [80, 130];
  assert.match(M.moveError({ ...was, stop: 90 }, was, 112), /לקרב/); assert.match(M.moveError({ ...was, stop: 113 }, was, 112), /מתחת/); assert.match(M.moveError({ ...was, target: 111 }, was, 112), /מעל/); assert.equal(M.moveError({ ...was, stop: 105 }, was, 112), ''); assert.equal(M.moveError(was, was, 112), '');
  assert.equal(holdTo(was, was, 'stop', 60, 112, range)[0], 95); assert.equal(holdTo(was, was, 'stop', 105, 112, range)[0], 105); assert.equal(holdTo(was, was, 'stop', 125, 112, range)[0], 111.75);
  const s = { side: -1, entry: 100, stop: 105, target: 90, hold: 60 }; for (const k of ['stop', 'target']) for (const v of [1, 80, 95, 300]) assert.equal(M.moveError({ ...s, [k]: holdTo(s, s, k, v, 88, range)[0] }, s, 88), '');
});
test('the entry and the management are counted apart, and an open position is kept', () => {
  const r = (o, x = {}) => saved({ managed: true, acts: [], out: { kind: 'left', at: 5, start: 0, best: 2, worst: 0, held: 0, fixed: 2, clean: true, ...o }, ...x }), list = [r({ r: 1 }), r({ r: -0.5, best: 0.5, clean: false }), r({ r: -0.2, clean: true })];
  assert.deepEqual(list.map(T.pointsOf), [100, 50, 100]);
  const m = M.manageStats([...list, saved()]); assert.equal(m.n, 3); assert.equal(m.good, 2); assert.equal(m.kept, 0.25); near(m.held, 0.1);
  const pos = { ...managed, shown: 4, tags: ['RSI'], note: '', acts: [{ i: 1, do: 'hold' }, { i: 2, do: '<b>' }] }, open = { symbol: 'AAPL', date: '2015-05-05', pos }, t = { id: 't', size: 5, at: 'x', open };
  assert.equal(T.readTraining({ test: { ...t, managed: true } }).test.open.pos.acts.length, 1); assert.equal(T.readTraining({ test: t }).test.open.pos.acts.length, 1);   // a test from when there were tests without managing assert.equal(T.readTraining({ test: { ...t, managed: true, open: { ...open, pos: { side: 1 } } } }).test.open.pos, undefined);
});
test('parts are sold and bought again and again, and the result adds up', () => {
  const f = ahead([103, 112, 112, 118, 112, 108]), acts = [{ i: 1, do: 'sell', part: 0.5, target: 120 }, { i: 3, do: 'buy', part: 1 }, { i: 4, do: 'sell', part: 0.3 }, { i: 5, do: 'close' }];
  const b = M.book(managed, f, acts.slice(0, 3), 100); near(b.qty, 0.7); near(b.avg, 109);
  // 0.5 at 112, then 1 at an average of 109: 0.3 of it at 112 and the rest at 108.
  const out = M.manage(managed, f, acts).out; assert.equal(out.kind, 'left'); near(out.r, (0.5 * 12 + 0.3 * 3 - 0.7) / 5); assert.ok(out.peak >= out.r);
  assert.equal(M.canBuy({ qty: 2 }, 1), true); assert.equal(M.canBuy({ qty: 3 }, 0.5), false);
  assert.equal(M.goodActs([{ i: 1, do: 'sell', part: 0.4 }, { i: 1, do: 'buy' }, { i: 1, do: 'buy', part: 0.3 }, { i: 2, do: 'half' }]).length, 2);
  assert.equal(M.path(managed, f, acts, { start: 0, fill: 100 }).length, 5);
});
test('the target after one that was reached is ahead of the price, on both sides', () => {
  assert.equal(M.nextTarget(managed, 110, 112), 121.2); assert.equal(M.nextTarget(managed, 110, 131), 149.3);
  assert.ok(M.nextTarget(managed, 1990, 2000) >= 2100);   // after a big move it is as far, as a part of the price
  assert.equal(M.nextTarget({ side: -1, entry: 100, stop: 105, target: 90 }, 90, 88), 81.2); assert.ok(M.nextTarget({ side: -1, entry: 100, stop: 130, target: 40 }, 40, 38) > 0);
});
test('each reason to pass is the opposite of one to enter, in the words of the side', () => {
  for (const side of [1, -1]) { const w = T.whysOf(side), all = [...w.enter, ...w.pass]; assert.equal(w.enter.length, w.pass.length); assert.equal(new Set(all).size, all.length); assert.deepEqual(T.turnTags(T.turnTags(all, side, -side), -side, side), all); }
  assert.deepEqual(T.turnTags(['צלב זהב', 'התנגדות', 'אחר'], 1, -1), ['צלב מוות', 'תמיכה', 'אחר']);
  // The names of before are read as the names of now.
  assert.deepEqual(T.nowTags(['מגמה ברורה', 'RSI', 'RSI תומך בירידה', 'תנועה חריגה'], -1), ['מגמת ירידה', 'RSI בעד', 'תנועה חריגה']);
});

test('the end of the time is a question, and a position that is held on goes to the end of the prices', () => {
  const f = ahead([101, 102, 103, 104, 105, 106]), short = { ...managed, hold: 3 }, a = M.manage(short, f);
  assert.deepEqual([a.over, a.at, a.alerts], [false, 2, ['time']]);
  const on = M.manage(short, f, [{ i: 2, do: 'hold' }]); assert.equal(on.over, true); assert.deepEqual([on.out.kind, on.out.at], ['data', 59]);
  assert.equal(on.out.held, 0.6);   // the comparison stays with the time that was planned
  assert.equal(M.manage(short, f, [{ i: 2, do: 'close' }]).out.at, 2);
  const late = { ...managed, hold: 60, shown: 300, acts: [] }; assert.equal(M.goodPosition(late).shown, 300);
  assert.equal(T.readTraining({ test: { id: 't9', size: 5, open: { symbol: 'AAPL', date: '2015-05-05', pos: late } } }).test.open.pos.shown, 300);
});
test('a following stop only comes closer, by each of its kinds, for a long and for a short', () => {
  const f = ahead([103, 106, 109, 107, 105, 103, 100]), out = M.manage(managed, f, [{ i: 0, do: 'hold', trail: 'r1' }]);
  // 1R is 5: the stop stood at 104 after the high of 109, and is taken on the way down.
  assert.equal(out.over, false); assert.deepEqual(out.moves.map(m => m.stop), [98, 101, 104]);
  const all = M.manage(managed, f, [{ i: 0, do: 'hold', trail: 'r1' }, ...[1, 2, 3, 4].map(i => ({ i, do: 'hold' }))]); assert.deepEqual([all.out.kind, all.out.at, all.out.exit], ['stop', 5, 104]);
  assert.equal(M.stopAt(managed, out.moves, 1), 98); assert.equal(M.stopAt(managed, out.moves, 0), 95);
  const s = { side: -1, entry: 100, stop: 105, target: 80, hold: 60 }, down = M.manage(s, ahead([97, 94, 91, 93, 95, 97]), [{ i: 0, do: 'hold', trail: 'r1' }]); assert.deepEqual(down.moves.map(m => m.stop), [102, 99, 96]);
  for (const kind of Object.keys(M.TRAILS)) for (const [p, l] of [[managed, [103, 106, 109, 108, 111, 115]], [s, [97, 94, 91, 92, 89, 85]]]) {
    const m = M.manage({ ...p, target: p.side > 0 ? 500 : 1 }, ahead(l), [{ i: 0, do: 'hold', trail: kind }]).moves; m.forEach((x, i) => assert.ok(i === 0 || (x.stop - m[i - 1].stop) * p.side > 0, kind));
  }
  assert.equal(M.manage(managed, f, [{ i: 0, do: 'hold', trail: 'r1' }, { i: 1, do: 'hold', trail: 0 }]).moves.length, 1 + 0);
});
test('a stop that is moved away has to be opened first, and what it cost is counted', () => {
  assert.notEqual(M.moveError({ ...managed, stop: 90 }, managed, 101), ''); assert.equal(M.moveError({ ...managed, stop: 90 }, managed, 101, true), '');
  assert.equal(holdTo(managed, managed, 'stop', 80, 101, [70, 130])[0], 95); assert.equal(holdTo(managed, managed, 'stop', 80, 101, [70, 130], true)[0], 80);
  const out = M.manage(managed, ahead([97, 94, 88, 84]), [{ i: 0, do: 'hold', stop: 85 }]).out;
  assert.deepEqual([out.kind, out.r, out.wide], ['stop', -3, { n: 1, r: -1 }]);
  const lucky = M.manage(managed, ahead([97, 94, 98, 104]), [{ i: 0, do: 'hold', stop: 85 }, ...[1, 2, 3, 4, 59].map(i => ({ i, do: 'hold' }))]).out; assert.ok(lucky.r > 0); assert.equal(lucky.wide.r, -1);
  const m = M.manageStats([saved({ managed: true, out: { ...out, at: 3, start: 0 } })]); assert.equal(m.wide, 1); near(m.cost, -2);
});
test('the lines of a held position go on past ten times the entry', () => {
  const p = { side: 1, entry: 100, stop: 95, target: 1500 };
  assert.deepEqual(holdTo(p, p, 'target', 1900, 1400, [90, 2000]), [1900, true]);
  assert.ok(stretch([90, 1500], 1, 0.05, mostOf(1400))[1] > 1500);
});
test('a loss that a following stop would have turned into a gain is counted, and so is a gain it would have cut', () => {
  const f = ahead([103, 106, 109, 104, 99, 94]), out = M.manage(managed, f, [], false, () => []).out, t = M.trailed(managed, f, out.at);
  assert.equal(out.kind, 'stop'); assert.ok(out.r < 0); near(t.r1, 0.8); assert.ok(t.r2 < t.r1);
  assert.equal(M.trailed({ ...managed, entry: 90, stop: 85 }, ahead([103])), null);
  const x = M.trailStats([saved({ managed: true, out: { ...out, trails: t } }), saved({ managed: true, out: { ...out, r: 3, trails: t } }), saved({ managed: true })]), r1 = x.kinds[0];
  assert.deepEqual([x.all, x.n, x.lost, x.won, r1.k, r1.saved, r1.cut], [3, 2, 1, 1, 'r1', 1, 1]); near(r1.back, t.r1 - out.r); near(r1.diff, t.r1 - (out.r + 3) / 2);
  assert.equal(M.goodActs([{ i: 1, do: 'hold', trail: 'x' }, { i: 1, do: 'hold', trail: 'ma' }]).length, 1);
});
test('a pass needs no side: it is checked against the side the chart supported, and its reasons are those of both', () => {
  const up = T.frame(made(900, 0.3, 40), dateAt(500)), down = T.frame(made(900, -0.05, 100), dateAt(500));
  T.setShortMiss(true);
  for (const [f, side] of [[up, 1], [down, -1]]) { const p = T.passPlan(f); assert.equal(p.side, side); assert.equal(T.planError(p), ''); }
  assert.equal(new Set(T.PASSES).size, T.PASSES.length);
  const all = [1, -1].flatMap(s => T.whysOf(s).pass); assert.deepEqual(all.filter(t => !T.PASSES.includes(t) && t !== 'אין שבירה'), []);
  T.setShortMiss(false);
});
test('a short that was not taken is a miss only when the user asked for it, also in what was decided before', () => {
  const down = T.frame(made(900, -0.05, 100), dateAt(500)), pass = (side, verdict, o = {}) => saved({ act: 'pass', side, why: { verdict }, ...o });
  const list = [pass(-1, 'missed'), pass(-1, 'unclear'), pass(-1, 'small'), pass(-1, 'missed', { mine: 'missed' }), pass(1, 'missed')];
  T.setShortMiss(true); assert.equal(T.passPlan(down).side, -1); assert.deepEqual(list.map(T.verdictOf), ['missed', 'unclear', 'small', 'missed', 'missed']);
  T.setShortMiss(undefined); assert.equal(T.passPlan(down).side, 1); assert.deepEqual(list.map(T.verdictOf), ['right', 'right', 'small', 'missed', 'missed']);
  assert.deepEqual(list.map(T.pointsOf), [100, 100, null, 50, 50]); assert.equal(T.stats(list).pass.missed, 2);
  assert.equal(T.verdictOf(saved({ side: -1, why: { luck: false } })), null, 'an entry has no verdict');
});
test('a pass that was checked against a side of the site\'s choosing says so after it is read again', () => {
  const f = T.frame(made(900, 0.3, 40), dateAt(500)), plan = T.passPlan(f), out = { kind: 'target', r: 2, at: 5 };
  const r = { id: 'a1', at: '2026-12-26T10:00:00.000Z', symbol: 'AAPL', date: dateAt(500), act: 'pass', ...plan, auto: true, tags: ['מתוח'], note: '', out };
  const back = T.readTraining({ version: 1, rounds: [r], prefs: {} }).rounds[0];
  assert.equal(back.auto, true); assert.deepEqual(back.tags, ['מתוח']); for (const s of [1, -1]) assert.deepEqual(T.nowTags(T.PASSES, s), T.PASSES);
});

test('a stretched move supports neither side, the averages of 50 and 200 are a sign, and four of seven are not clear', () => {
  const of = (list, side) => Object.fromEntries(T.signs({ bars: list.map((p, i) => ['d' + i, p, p + 1, p - 1, p]), at: list.length - 1 }, side));
  // A long fall, and a steep rise that gathers speed at its end.
  const v = Array.from({ length: 400 }, (_, i) => (i < 370 ? 200 - i * 0.25 : 107.5 * 1.0004 ** ((i - 369) ** 2))), flip = v.map(p => 300 - p);
  for (const [list, side, far, cross] of [[v, 1, 'למעלה', 'צלב מוות'], [flip, -1, 'למטה', 'צלב זהב']]) {
    for (const s of [side, -side]) {
      const got = of(list, s), macd = Object.entries(got).find(([t]) => t.startsWith('MACD מתוח')), stoch = Object.entries(got).find(([t]) => t.startsWith('Stoch RSI מתוח'));
      assert.equal(Object.keys(got).length, 7);
      assert.ok(macd[0].includes(far)); assert.equal(macd[1], false);
      if (stoch) { assert.ok(stoch[0].includes(far)); assert.equal(stoch[1], false); }
      assert.equal(Object.entries(got).find(([t]) => t.startsWith(cross))[1], s !== side);
    }
  }
  const n = (yes, all) => Array.from({ length: all }, (_, i) => ['x', i < yes ? 1 : 0]);
  assert.deepEqual([[3, 6], [4, 6], [4, 7], [5, 7], [0, 0]].map(([a, b]) => T.clearly(n(a, b))), [false, true, false, true, false]);   // rounds from before have six
});

test('a held position stops by the pace that was chosen, by events, or by both, and the result does not depend on it', () => {
  const f = ahead([103, 109.2, 112, 118, 112, 108]), only = (_, l) => l.filter(k => M.ALWAYS.includes(k)), hold = [2, 3].map(i => ({ i, do: 'hold' }));
  assert.deepEqual([M.manage(managed, f).at, M.manage(managed, f, [], false, only).at], [1, 2]);   // close to the target, and the target itself
  const all = M.manage(managed, f, hold, false, () => []); assert.equal(all.over, true);
  const sim = { over: false, at: 30, start: 0 };
  assert.deepEqual(M.nextStop(sim, [], 0, 10), { until: 11, beat: 11 });
  assert.deepEqual(M.nextStop(sim, [{ i: 10 }], 11, 10), { until: 21, beat: 21 });
  assert.deepEqual(M.nextStop(sim, [{ i: 20 }], 22, 10), { until: 31, beat: 31 }); assert.equal(M.nextStop(sim, [{ i: 25 }], 26, 10).until, 31);
  assert.equal(M.nextStop(sim, [], 14, 5, 14).until, 19);   // changed on the way: it counts from there
  assert.deepEqual(M.nextStop(sim, [], 0, 0), { until: 31, beat: null });
  assert.deepEqual(M.nextStop({ over: true, out: { start: -1, at: 9 } }, [], 0, 5), { until: 10, beat: null });
  assert.equal(M.nextStop({ over: true, out: { start: 0, at: 3 } }, [], 0, 10).until, 4);
  const p = v => { const q = T.readTraining({ prefs: v }).prefs; return [q.pace, q.stops]; };
  assert.deepEqual([p({}), p({ pace: 0.25, stops: 'few' }), p({ stops: 20 }), p({ pace: 3, stops: 7 }), p({ every: 5, events: false })], [[1, 'events'], [0.25, 'few'], [1, 20], [1, 'events'], [1, 'events']]);
});
test('only what is worth a decision stops the days: an event does not ask again right after one, and the target always does', () => {
  const all = ['time', 'target', 'near', 'drop', 'average'];
  assert.deepEqual(M.worth(all, 'events', 5), ['time', 'target', 'drop', 'average']); assert.deepEqual(M.worth(all, 'events', 4), ['time', 'target']);
  assert.deepEqual([M.worth(all, 'few', 30), M.worth(all, 10, 30), M.worth(['near'], 'events', 30)], [['time', 'target'], ['time', 'target'], []]);
});
test('the chart can stand between two days, so that it slides', () => {
  const o = { bars: made(100), first: 10, slots: 160, width: 800, height: 500, plan: long, show: [] }, a = layout(o), b = layout({ ...o, off: 0.5 });
  assert.ok(Math.abs(a.x(20) - b.x(20) - a.step / 2) < 1e-9);
});
test('a test is summed in money, with the same sum in each entry, and a pass brings none', () => {
  const l = [saved(), saved({ act: 'pass', why: { verdict: 'right' } }), saved()], one = T.yieldOf(l[0]), y = T.yieldSum(l);
  assert.equal(y.n, 2); near(y.usd, 2 * one.usd); near(y.r, 2 * one.r); near(one.usd, T.STAKE * one.pct / 100); assert.deepEqual(T.yieldSum([l[1]]), { n: 0, r: 0, pct: 0, usd: 0 });
  near(M.onPut(l).put, 200); near(M.onPut(l).pct, one.pct); assert.equal(M.onPut([l[1]]), null, 'a pass puts nothing in');
});
test('what was added to a position is money that was put in, and while it is not known there is no sum', () => {
  const f = { at: 0, bars: [[0, 100, 100, 100, 100], ...Array.from({ length: 20 }, (_, i) => [i + 1, 100, 111, 99, 110])] }, plan = { side: 1, entry: 100, stop: 90, target: 130, hold: 60 };
  const acts = [{ i: 2, do: 'buy', part: 0.5 }, { i: 4, do: 'sell', part: 0.5 }, { i: 6, do: 'buy', part: 1 }];
  near(M.traced(plan, f, acts, 100).put, 1 + 0.5 * 1.1 + 0.75 * 1.1, 1e-3); assert.deepEqual(M.traced(plan, f, [{ i: 2, do: 'hold' }], 100), {});
  const added = saved({ managed: true, acts, out: { kind: 'left', r: 1, at: 9, put: 2.375 } }), old = saved({ managed: true, acts, out: { kind: 'left', r: 1, at: 9 } });
  near(M.onPut([added, saved()]).put, 337.5); assert.equal(M.onPut([old, saved()]), null); assert.ok(M.untraced(old) && !M.untraced(added));
});
test('only a loss at the stop of the entry counts as stopped there: not one that was moved, nor a sale by hand', () => {
  const stop = { kind: 'stop', r: -1, at: 3 }, own = (acts, out = stop) => saved({ managed: true, acts, out }), base = saved(), hold = { i: 1, do: 'hold' };
  assert.equal(M.firstStops([own([]), own([hold]), own([{ ...hold, target: base.target + 9 }]), own([{ ...hold, trail: 'r2' }], { ...stop, moved: false })]), 4);
  assert.equal(M.firstStops([own([{ ...hold, stop: base.stop + 1 }]), own([{ ...hold, trail: 'r2' }], { ...stop, moved: true }), own([], { kind: 'left', r: -0.5, at: 3 }), saved({ act: 'pass', out: stop })]), 0);
  assert.equal(M.firstStops([own([{ ...hold, trail: 'r2' }])]), null, 'the prices have not told yet'); assert.equal(M.firstStops([]), 0);
});
test('a test of gains only still has a worst trade, and a test with no entries has neither', () => {
  const x = T.ends([saved({ id: 'a' }), saved({ id: 'b', out: { kind: 'left', r: 5, at: 3 } })]); assert.deepEqual([x.best.r.id, x.worst.r.id], ['b', 'a']); assert.ok(x.worst.y.usd > 0);
  assert.deepEqual(T.ends([saved({ act: 'pass' })]), { best: null, worst: null });
});
test('the largest gain and loss are by money, and a pass or a list with none of them gives nothing', () => {
  const far = saved({ id: 'far', stop: 80, out: { kind: 'left', r: 1, at: 3 } }), near1 = saved({ id: 'near' }), lost = saved({ id: 'lost', out: { kind: 'stop', r: -1, at: 1 } }), x = T.extremes([near1, far, lost, saved({ act: 'pass' })]);
  assert.deepEqual([x.best.r.id, x.worst.r.id], ['far', 'lost'], 'one R of a far stop is more money than two of a near one');
  assert.deepEqual([T.extremes([lost]).best, T.extremes([near1]).worst, T.extremes([]).best], [null, null, null]);
});
test('without the best three it shows whether a few entries made the gain, and the days held are of the entries only', () => {
  const small = Array.from({ length: 9 }, (_, i) => saved({ id: 's' + i, out: { kind: 'stop', r: -1, at: 4, start: 0 } })), big = [1, 2, 3].map(i => saved({ id: 'b' + i, out: { kind: 'left', r: 10, at: 19, start: 0 } })), all = [...small, ...big, saved({ act: 'pass' })], x = T.withoutTop(all);
  assert.ok(T.yieldSum(all).usd > 0); near(x.usd, -45); near(x.pct, -5); assert.equal(T.withoutTop(small), null, 'nine entries are too few');
  const d = T.heldDays(all); assert.deepEqual([d.all, d.won, d.lost], [8.75, 20, 5]); assert.deepEqual(T.heldDays([saved({ act: 'pass' })]), { all: null, won: null, lost: null });
});

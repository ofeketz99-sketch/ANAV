// The value of the portfolio with its deposits, a typed sum for a missing statement, the kind of a trade, and saved layouts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
import { DailyPerformance as D } from '../js/daily-performance.js';

import { BudgetEngine as B } from '../js/budget-engine.js';
import { importList } from '../js/imports.js';
import { valueChange, steadyRows, valuePlot } from '../js/value-chart.js';
import { layoutOf } from '../js/home-layout.js';
import { readBoards } from '../js/boards-view.js';
import { stylesOf } from '../js/trade-style.js';
import { positionHints, entryLimits, lineValue, positionIn } from '../js/position-view.js';
import { CALCS } from '../js/calculators.js';

const tx = (type, date, o) => ({ id: type + date, type, date, ...o });
const pf = E.normalize({ ...E.defaults(), instruments: { AAA: { market: 'TASE', currency: 'ILS' } }, transactions: [
  tx('deposit', '2026-01-01', { amount: 1000, currency: 'ILS' }), tx('buy', '2026-01-02', { symbol: 'AAA', qty: 5, price: 100, fee: 0, tradePlan: { style: ' סווינג ' } }), tx('withdrawal', '2026-01-04', { amount: 300, currency: 'ILS' })] });

test('a withdrawal is told apart from a loss', () => {
  const bar = (d, p) => [d, p, p, p, p], r = D.compute(pf, { AAA: { bars: [bar('2026-01-02', 100), bar('2026-01-03', 110), bar('2026-01-04', 110)] } }, { today: '2026-01-05' });
  assert.deepEqual(r.rows.map(x => [x.value, x.net, x.cash]), [[100000, 100000, 50000], [105000, 100000, 50000], [75000, 70000, 20000]]);
  const c = valueChange(r.rows);
  assert.deepEqual([c.change, c.flows, c.market, Math.round(c.cashPct)], [-25000, -30000, 5000, 27]);
  assert.deepEqual(steadyRows(r.rows).map(x => x.steady), [100000, 105000, 105000]);
  const html = valuePlot({ rows: r.rows, show: { steady: true }, money: String, width: 600 });
  assert.ok(html.includes('משיכה') && !/NaN|undefined/.test(html));
  assert.equal(valueChange(r.rows.slice(0, 1)), null);
  assert.equal(valueChange([{ date: 'a', value: 1, net: null }, { date: 'b', value: 2, net: 1 }]).market, null, 'an unknown flow is not 0');
});

test('the kind of a trade is kept in its plan, and alone it is not a plan', () => {
  const t = E.compute(pf, { quotes: {}, fx: {} }, { today: '2026-01-05' }).trades[0];
  assert.deepEqual(t.plan.style, 'סווינג');
  assert.deepEqual(stylesOf([{ plan: { style: 'דיבידנדים' } }, t, {}]).slice(-1), ['דיבידנדים']);
  assert.ok(!('style' in E.normalizePlan({ target: 5 })));

});

test('a typed sum stands for a missing statement until a file replaces it', () => {
  const row = (k, c) => ({ id: k + c, date: k + '-05', name: 'חנות', cents: c, card: '1111', sec: 'regular', share: 1 });
  const s = B.normalize({ schema: 1, months: { '2026-01': { cards: { 1111: { issuer: 'max' } }, rows: [row('2026-01', 500)] }, '2026-03': { cards: { 1111: { issuer: 'max' } }, rows: [row('2026-03', 700)] } } }), miss = x => B.coverage(x, '2026-04-02').missing.map(m => m.month);
  assert.deepEqual(miss(s), ['2026-02']);
  const zero = B.normalize(B.setManual(s, '2026-02', '1111', 0));
  assert.deepEqual(miss(zero), []);
  assert.deepEqual([zero.months['2026-02'].rows.length, B.coverage(zero, '2026-04-02').cards[0].cells['2026-02'].manual], [0, true]);
  const some = B.normalize(B.setManual(zero, '2026-02', '1111', 12345));
  assert.equal(B.summary(some.months['2026-02'].rows, some.settings).total, 12345);
  assert.deepEqual(miss(B.setManual(some, '2026-02', '1111', null)), ['2026-02']);
  assert.equal(B.setManual(s, '2026-01', '1111', 0), s, 'a real file is never replaced by a typed sum');
  assert.ok(!importList({ budget: some }).before.some(x => x.month === '2026-02'), 'it is not a file');
  const st = { period: '2026-02', card: '1111', issuer: 'max', final: true, asOf: '', chargeDate: '', sections: { regular: [{ date: '2026-02-03', name: 'סופר', cents: 900, voucher: '1' }], immediate: [], pending: [] } };
  const real = B.normalize(B.addStatement(some, st).state).months['2026-02'];
  assert.deepEqual([real.rows.map(r => r.cents), real.cards[1111].manual], [[900], undefined]);
});

test('layouts and boards: what is saved is cleaned', () => {
  assert.deepEqual(layoutOf({ order: ['c', 'x'], off: ['b', 'y'] }, ['a', 'b', 'c']), { order: ['a', 'b', 'c'], off: ['b'] });
  const b = readBoards({ boards: [{ id: 'b', name: 'x', off: ['w1', 'gone'], widgets: [{ id: 'w1', cfg: { metrics: [] } }] }] }).boards[0];
  assert.deepEqual(b.off, ['w1']);
  assert.deepEqual(readBoards(null).boards[0].off, []);
});

test('the position in money, and how far its entry can be dragged', () => {
  const s = { ...Object.fromEntries(CALCS.position.fields.map(f => [f[0], f[5]])), ...CALCS.position.extras }, p = positionIn(s, 'ILS'), h = positionHints(p);
  assert.match(h.risk, /\$278.*₪1,000/); assert.equal(h.stop, undefined, 'the prices are on the chart only'); assert.match(h.maxPos, /\$6,944/);
  assert.equal(positionHints(positionIn(s, 'USD')).account, '', 'an account in dollars is not repeated');
  assert.deepEqual(lineValue(s, p, 'entry', 101.234), ['entry', 101.23]);
  assert.deepEqual(entryLimits({ ...s, stopBy: 'price', target: 'price' }, p, 80, 120, 1), [96, 109]);
  assert.deepEqual(entryLimits(s, p, 80, 120, 1), [81, 119]);
});

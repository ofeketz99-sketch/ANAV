// The calculators' outputs against the old formulas: loan term in months, savings goal, and the mortgage payment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CALCS, loanTermYears } from '../js/calculators.js';
import { annuity, futureValue } from '../js/finance.js';

test('loan term: months are used when given, years otherwise, 5 years by default (as in the old config)', () => {
  assert.equal(loanTermYears({ months: 60 }), 5);
  assert.equal(loanTermYears({ months: 18 }), 1.5);
  assert.equal(loanTermYears({ years: 12 }), 12);
  assert.equal(loanTermYears({}), 5);
});

test('field defaults match the old config (mortgage, savings, loan)', () => {
  const defaults = c => Object.fromEntries(c.fields.map(f => [f[0], f[5]]));
  assert.deepEqual(defaults(CALCS.mortgage), { price: 2400000, equity: 600000, rate: 4.8, years: 30, extra: 0 });
  assert.deepEqual(defaults(CALCS.savings), { initial: 20000, monthly: 2000, years: 15, rate: 3.5, goal: 500000 });
  assert.deepEqual(defaults(CALCS.loan), { principal: 85000, rate: 7.25, months: 60, extra: 0 });
});

test('mortgage KPI: monthly payment is the annuity of the loan', () => {
  const s = { price: 2400000, equity: 600000, rate: 4.8, years: 30, extra: 0 };
  const res = CALCS.mortgage.compute(s);
  assert.equal(res.kpis[0][1], annuity(1800000, 4.8, 360));
});

test('index calculator: fees and inflation as in the old app (futureValue with fee, real value)', () => {
  const s = { goal: 500000, initial: 30000, monthly: 1500, years: 20, rate: 7, fees: 0.2, inflation: 2.5 };
  const res = CALCS.index.compute(s);
  const r = futureValue({ initial: 30000, monthly: 1500, years: 20, inflation: 2.5 }, 7, 0.2, [], 500000);
  assert.equal(res.kpis[0][1], r.value);
  assert.equal(res.kpis[1][1], r.contributed);
  assert.equal(res.kpis[3][1], r.value / Math.pow(1.025, 20));
});

test('index field defaults match the old config', () => {
  const defaults = Object.fromEntries(CALCS.index.fields.map(f => [f[0], f[5]]));
  assert.deepEqual(defaults, { goal: 500000, initial: 30000, monthly: 1500, years: 20, rate: 7, fees: 0.2, inflation: 2.5 });
});

test('no result when the numbers make no sense', () => {
  assert.equal(CALCS.mortgage.compute({ price: 100, equity: 200, rate: 4, years: 30, extra: 0 }), null);
  assert.equal(CALCS.savings.compute({ initial: 0, monthly: 0, years: 0, rate: 3, goal: 1000 }), null);
});

test('budget: what is left each month, as in the old app (income minus housing, bills, living, spending, savings)', () => {
  const res = CALCS.budget.compute({ income: 18000, housing: 6100, bills: 1400, living: 5500, spending: 0, savings: 2000 });
  assert.equal(res.kpis[0][1], 3000);
  assert.equal(res.kpis[1][1], 15000);
  assert.equal(res.series, null);
});

test('budget: overspending is shown as a deficit', () => {
  const res = CALCS.budget.compute({ income: 10000, housing: 6000, bills: 2000, living: 3000, spending: 0, savings: 0 });
  assert.equal(res.kpis[0][0], 'חריגה חודשית');
  assert.equal(res.kpis[0][1], 1000);
});
test('the profit of a year is without what was put in, and may be a loss', () => {
  const s = { goal: 500000, initial: 0, monthly: 400, years: 20, rate: 7, fees: 0.2, inflation: 2.5 }, events = [[13, 600], [37, 800], [61, 1000]].map(([month, amount]) => ({ month, type: 'monthly', amount }));
  const r = CALCS.index.compute(s, events), sum = i => r.table.reduce((a, row) => a + row[i], 0);
  assert.deepEqual(r.table[0].map(v => (typeof v === 'number' ? Math.round(v) : v)), [1, 4948, 'רווח בשנה', 148, 4800]);
  assert.ok(Math.abs(sum(3) - r.kpis[2][1]) < 0.01 && Math.abs(sum(4) - r.kpis[1][1]) < 0.01);
  assert.ok(CALCS.index.compute({ ...s, initial: 10000, rate: -5 }).table[0][3] < 0);
});

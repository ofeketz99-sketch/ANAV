// The calculators' outputs against the old formulas: loan term in months, savings goal, and the mortgage payment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CALCS, loanTermYears } from '../js/calculators.js';
import { annuity } from '../js/finance.js';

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

test('no result when the numbers make no sense', () => {
  assert.equal(CALCS.mortgage.compute({ price: 100, equity: 200, rate: 4, years: 30, extra: 0 }), null);
  assert.equal(CALCS.savings.compute({ initial: 0, monthly: 0, years: 0, rate: 3, goal: 1000 }), null);
});

// The goal lock: the monthly deposit it solves must reach the goal in the same future-value engine the calculators use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { futureValue, solveMonthly } from '../js/finance.js';

test('solved deposit reaches the goal (savings, no fees)', () => {
  const s = { initial: 20000, years: 15, goal: 500000 };
  const monthly = solveMonthly(s, 3.5, 0);
  const v = futureValue({ ...s, monthly }, 3.5, 0).value;
  assert.ok(Math.abs(v - 500000) < 500 * 1, `value ${v} should be near the goal`);
});

test('solved deposit reaches the goal with fees (index)', () => {
  const s = { initial: 30000, years: 20, goal: 500000 };
  const monthly = solveMonthly(s, 7, 0.2);
  const v = futureValue({ ...s, monthly }, 7, 0.2).value;
  assert.ok(Math.abs(v - 500000) < 500, `value ${v} should be near the goal`);
});

test('no deposit needed when the start already reaches the goal', () => {
  assert.equal(solveMonthly({ initial: 900000, years: 5, goal: 500000 }, 4, 0), 0);
});

test('zero rate: the deposit is the goal split over the months', () => {
  assert.equal(solveMonthly({ initial: 0, years: 10, goal: 120000 }, 0, 0), 1000);
});

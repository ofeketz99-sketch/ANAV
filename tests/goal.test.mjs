// The goal lock: the value it solves must reach the goal in the same future-value engine the calculators use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { futureValue } from '../js/finance.js';
import { CALCS } from '../js/calculators.js';
import { solveGoal, planOf, pinnedOf, adoptGoalLocks, yearLabel } from '../js/goal-lock.js';

const savings = { initial: 20000, monthly: 2000, years: 15, rate: 3.5, goal: 500000 };
const index = { initial: 30000, monthly: 1500, years: 20, rate: 7, fees: 0.2, inflation: 2.5, goal: 900000 };
const solve = (key, values, field, more = {}) => solveGoal({ fields: CALCS[key].fields, values, solve: field, fee: key === 'index' ? values.fees : 0, ...more });
const worth = (values, r, fee = 0, events = []) => { const s = { ...values, [r.field]: r.value }; return futureValue(s, s.rate, fee, events).value; };

for (const field of ['monthly', 'years', 'initial', 'rate']) {
  test(`solving ${field} reaches the goal, and only just`, () => {
    for (const [key, values, fee] of [['savings', savings, 0], ['index', index, 0.2]]) {
      const r = solve(key, values, field), v = worth(values, r, fee);
      assert.equal(r.reached, true);
      assert.ok(v >= values.goal - 0.51 && v < values.goal * 1.01, `${key} ${field}: ${v}`);
    }
  });
}
test('planned deposits count towards the goal', () => {
  const events = [{ month: 24, type: 'once', amount: 100000 }];
  const r = solve('savings', savings, 'monthly', { events });
  assert.ok(r.value < solve('savings', savings, 'monthly').value);
  assert.ok(Math.abs(worth(savings, r, 0, events) - 500000) < 5);
});
test('no deposit needed when the start already reaches the goal', () => {
  assert.equal(solve('savings', { ...savings, initial: 500000 }, 'monthly').value, 0);
});
test('a goal out of reach is said, with the value at its maximum', () => {
  const r = solve('savings', { ...savings, goal: 50000000 }, 'monthly');
  assert.equal(r.value, 15000);
  assert.equal(r.reached, false);
  assert.match(r.message, /לא מגיעים ליעד/);
});
test('a pinned value is not solved: another one is, and with all pinned nothing moves', () => {
  assert.equal(solve('savings', savings, 'monthly', { pinned: ['monthly'] }).field, 'years');
  const r = solve('savings', savings, 'monthly', { pinned: ['monthly', 'years', 'initial', 'rate'] });
  assert.equal(r.field, '');
  assert.equal(r.value, null);
});
test('locks are read from the old site\'s keys, and this site\'s first lock key is taken over', () => {
  const store = adoptGoalLocks({ goalLocks: { savings: true }, notes: 'x' });
  assert.deepEqual(planOf(store, 'savings'), { locked: true, solve: 'monthly' });
  assert.equal(store.goalLocks, undefined);
  assert.equal(planOf(store, 'index').locked, false);
  assert.deepEqual(pinnedOf({ goalPinned: { savings: ['goal', 'rate'] } }, 'savings'), ['rate']);
  assert.deepEqual(planOf({ goalPlans: { mortgage: { locked: true } } }, 'mortgage').locked, false);
});
test('years in words', () => {
  assert.equal(yearLabel(1), 'שנה אחת');
  assert.equal(yearLabel(12.25), '12 שנים ו־3 חודשים');
});

// A long table ends with the window, and cards that share a row leave no hole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fillHeight } from '../js/fill.js';
import { wholeRows } from '../js/panel-layout.js';

test('a long table takes what is left of the window, or a whole window when little is left', () => {
  assert.equal(fillHeight(300, 20, 900), 580);
  assert.equal(fillHeight(860, 20, 900), 804);
  assert.equal(fillHeight(200, 20, 300), 240);
});
test('a table near the limit keeps the way it has, whatever line comes or goes above it', () => {
  assert.equal(fillHeight(630, 20, 900, false), 250);
  assert.equal(fillHeight(660, 20, 900, false), 220);
  assert.equal(fillHeight(630, 20, 900, true), 804);
  assert.equal(fillHeight(500, 20, 900, true), 380);
});
test('two halves in a row share it, and one that is left alone takes it all', () => {
  const key = 'budgets/months', order = ['budFindings', 'budMonthsCharts', 'budMonthsCard', 'budCmp', 'budShops', 'budSizes', 'budDays'], whole = (o, off = []) => [...wholeRows(key, { order: o, off })];
  assert.deepEqual(whole(order), ['budMonthsCard']);
  assert.deepEqual(whole(order, ['budFindings']), ['budMonthsCharts', 'budMonthsCard']);
  assert.deepEqual(whole(['budFindings', 'budMonthsCard', 'budMonthsCharts', 'budCmp', 'budShops', 'budSizes', 'budDays']), ['budFindings', 'budMonthsCard', 'budDays']);
});

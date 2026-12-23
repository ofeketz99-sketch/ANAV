import test from 'node:test';
import assert from 'node:assert/strict';
import { timeMarks, periodEnds, calm, curve } from '../js/time-axis.js';
import { budgetFlowChart } from '../js/budget-flow.js';

test('time marks: years for a long span, months for a short one, never too many', () => {
  assert.deepEqual(timeMarks(60, 8).map(m => m[1]), ['היום', 'שנה 1', 'שנה 2', 'שנה 3', 'שנה 4', 'שנה 5']);
  assert.deepEqual(timeMarks(240, 8).at(-1), [240, 'שנה 20']);
  assert.deepEqual(timeMarks(6, 8).at(-1), [6, 'חודש 6']);
  for (const m of [1, 5, 23, 24, 100, 480, 960]) for (const most of [3, 8, 12]) { const t = timeMarks(m, most); assert.ok(t.length <= most && t.at(-1)[0] <= m, `${m}/${most}`); }
});
test('a line is drawn at the ends of the months, with its own two ends', () => {
  assert.deepEqual(periodEnds(20, 6), [0, 6, 12, 20]);
  assert.deepEqual(periodEnds(24, 6), [0, 6, 12, 18, 24]);
  assert.deepEqual(periodEnds(5, 6), [0, 1, 2, 3, 4, 5]);
});
test('calm keeps the ends and a straight line; the curve passes through its points', () => {
  assert.deepEqual(calm([0, 1, 2, 3, 4], 2), [0, 1, 2, 3, 4]);
  assert.equal(curve([[0, 0], [10, 5]]), 'M0.0 0.0L10.0 5.0');
  assert.match(curve([[0, 0], [10, 5], [20, 30]]), /10\.0 5\.0C.*20\.0 30\.0$/);
});
test('the budget flow: what is left, or by how much it is over; an empty part is not drawn', () => {
  const money = v => '₪' + v, ok = budgetFlowChart([['דיור', 600], ['בזבוזים', 0]], 1000, money), over = budgetFlowChart([['דיור', 1200]], 1000, money);
  assert.ok(ok.includes('יתרה פנויה') && ok.includes('₪400') && !ok.includes('בזבוזים') && !ok.includes('חריגה'));
  assert.ok(over.includes('חריגה') && over.includes('₪200') && !over.includes('יתרה פנויה'));
  assert.ok(!/NaN|undefined/.test(ok + over + budgetFlowChart([], 1000, money)));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { timeMarks, periodEnds, calm, curve } from '../js/time-axis.js';
import { balanceChart, niceScale } from '../js/balance-chart.js';
import { budgetFlowChart, flowHeight, shortHeight, splitOf } from '../js/budget-flow.js';

test('the words of a part that is split never lie on a ribbon', () => {
  const g = (...v) => v.map((amount, i) => ({ name: 'פריט ' + i, amount })), money = v => '₪' + v.toLocaleString('en');
  const names = ['דיור', 'חשבונות', 'מחיה ותחבורה', 'בזבוזים', 'הוצאות שנתיות', 'חיסכון'];
  const cases = [[[3050, 1200, 1300, 800, 317, 1150], [null, g(600, 200, 400), g(300, 300, 700), g(400, 400), g(100, 58, 158), g(350, 400, 400)], 9000],
    [[3000, 3000, 100, 2000, 50, 500], [g(1500, 1500), g(3000), g(50, 50), g(1000, 1000), g(50), g(500)], 9000], [[500, 4000, 4000, 300, 0, 200], [g(500), g(2000, 2000), g(4000), null, null, g(100, 100)], 20000], [[5000, 3000, 2000, 900, 300, 100], names.map((_, i) => g(40, 50)), 9000]];
  for (const w of [600, 700, 850, 1050]) for (const [sums, cuts, income] of cases) {
    const items = names.map((x, i) => [x, sums[i]]), splits = Object.fromEntries(names.map((x, i) => [x, cuts[i] || []])), h = flowHeight(items, splits, w), html = budgetFlowChart(items, income, money, { w, h, splits });
    const ribbons = [...html.matchAll(/<path d="M(\S+) (\S+)C\S+ \S+ \S+ \S+ (\S+) ([\d.]+)(?:H([\d.]+))?V([\d.]+)[HC]/g)].map(m => m.slice(1).map(Number));
    const heads = [...html.matchAll(/x="([\d.]+)" y="([\d.]+)" class="flow-line is-head">(.*?)<\/text>/g)];
    assert.ok(heads.length);
    for (const [, x, y, words] of heads) {
      const left = Number(x), right = left + words.replace(/<[^>]+>|[\u2066\u2069]/g, '').length * 6.8, low = Number(y) + 3, high = Number(y) - 11;
      assert.ok(high > 0 && low < h, 'inside the chart');
      for (const [xr, a, xl, b, bar, end] of ribbons) for (let t = 0; t <= 1.5; t += .02) {
        const u = Math.min(1, t), px = t > 1 ? xl + ((bar || xl) - xl) * (t - 1) * 2 : xr + (xl - xr) * (1.5 * u * (1 - u) + u ** 3), s = 3 * u * u - 2 * u ** 3, y0 = a + (b - a) * s;
        if (px >= left && px <= right) assert.ok(y0 + end - b < high || y0 > low, `${w}: ${words} at ${left},${y} is on a ribbon`);
      }
    }
  }
});

test('on a phone the flow has the parts alone, and only one that is split opens', () => {
  const items = [['דיור', 3050], ['חשבונות', 1400], ['מחיה', 20], ['ריק', 0]], splits = { 'חשבונות': [{ name: 'חשמל', amount: 600 }], 'מחיה': [{ name: 'יותר מדי', amount: 900 }] }, h = shortHeight(items);
  const html = budgetFlowChart(items, 8000, v => '₪' + v, { w: 310, h, splits, short: true });
  assert.deepEqual([...html.matchAll(/data-flow-part="([^"]+)"/g)].map(m => m[1]), ['חשבונות']);
  assert.ok(!html.includes('חשמל') && html.includes('₪1400') && html.includes('יתרה פנויה') && !/NaN|undefined/.test(html));
  const ys = [...html.matchAll(/y="([\d.]+)" class="flow-name"/g)].map(m => Number(m[1])).slice(0, -1);
  assert.ok(ys.length === 4 && ys.every((y, i) => y > 10 && y < h - 14 && (!i || y - ys[i - 1] >= 44)), String(ys));
});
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
test('the savings fan out into their goals, and what has no goal is said', () => {
  const money = v => '₪' + v, goals = [{ name: 'קרן', amount: 300 }, { name: '', amount: 100 }, { name: 'ריק', amount: 0 }], draw = (sum, more = {}) => budgetFlowChart([['דיור', 600], ['חיסכון', sum]], 2000, money, { splits: { 'חיסכון': goals }, ...more });
  const even = draw(400), more = draw(500), less = draw(250);
  assert.ok(even.includes('קרן') && even.includes('יעד 2') && even.includes('₪300') && !even.includes('ריק') && !even.includes('בלי יעד'));
  assert.ok(more.includes('בלי יעד') && more.includes('₪100'));
  // Goals of more than is saved cannot be parts of it: the savings stay one ribbon.
  assert.ok(!less.includes('קרן') && less.includes('חיסכון') && less.includes('₪250'));
  assert.ok(!/NaN|undefined/.test(even + more + less + draw(400, { w: 300, h: 260 })));
  assert.ok(budgetFlowChart([['חיסכון', 9]], 100, money, { splits: { 'חיסכון': [{ name: '<b>', amount: 9 }] } }).includes('&lt;b&gt;'));
});
test('too many goals for the height: the largest stay, the others are one, and the sum is whole', () => {
  const goals = Array.from({ length: 10 }, (_, i) => ({ name: 'יעד ' + i, amount: 10 * (i + 1) })), rows = splitOf(goals, 600, 5);
  assert.equal(rows.length, 5);
  assert.equal(rows.reduce((sum, g) => sum + g.v, 0), 600);
  assert.deepEqual(rows.map(g => g.name), ['יעד 7', 'יעד 8', 'יעד 9', 'עוד 7 יעדים', 'בלי יעד']);
  assert.equal(splitOf(goals, 600, 1), null);
  assert.equal(splitOf([], 600), null);
});
test('the words of the budget flow never lie on each other', () => {
  const goals = [1, 2, 3, 4].map(i => ({ name: 'יעד ' + i, amount: 100 }));
  for (const h of [355, 420, 580]) {
    const html = budgetFlowChart([['דיור', 6000], ['חשבונות', 10], ['מחיה', 5000], ['בזבוזים', 20], ['חיסכון', 400]], 18000, v => '₪' + v, { w: 310, h, splits: { 'חיסכון': goals } });
    const ys = [...html.matchAll(/<text[^>]* x="134\.0" y="([\d.]+)"/g)].map(m => Number(m[1]));
    assert.ok(ys.length >= 14 && ys.every((y, i) => y > 0 && y < h && (!i || y - ys[i - 1] >= 14)), h + ': ' + ys);
  }
});
test('the second stage is there only for an expense that is split, and its words never lie on each other', () => {
  const items = [['דיור', 3050], ['חשבונות', 1000], ['מחיה', 750], ['חיסכון', 1150]], money = v => '₪' + v;
  const draw = splits => { const h = Math.max(300, flowHeight(items, splits, 1000)); return [budgetFlowChart(items, 8000, money, { w: 1000, h, splits }), h]; };
  const bars = html => new Set([...html.matchAll(/<rect x="([\d.]+)"/g)].map(m => m[1]));
  assert.equal(bars(draw({})[0]).size, 2);
  assert.equal(bars(draw({ 'דיור': [{ name: 'ריק', amount: 0 }] })[0]).size, 2);
  const [html, h] = draw({ 'דיור': [{ name: 'שכירות', amount: 2800 }, { name: 'ועד', amount: 100 }], 'חשבונות': [1, 2, 3, 4, 5, 6].map(i => ({ name: 'ח' + i, amount: 100 })) });
  assert.equal(bars(html).size, 3);
  assert.ok(html.includes('שכירות') && html.includes('כל השאר') && !html.includes('בלי יעד') && !/NaN|undefined/.test(html));
  const ys = [...html.matchAll(/<text[^>]* x="188\.0" y="([\d.]+)"/g)].map(m => Number(m[1]));
  assert.ok(ys.length === 10 && ys.every((y, i) => y > 0 && y < h && (!i || y - ys[i - 1] >= 20)), String(ys));
});
test('the chart over the years: round sums, the two words, and a goal only when it is near', () => {
  assert.deepEqual(niceScale(424603), [0, 100000, 200000, 300000, 400000, 500000]);
  for (const max of [1, 7, 999, 1000, 88000, 3.1e6]) { const t = niceScale(max); assert.ok(t.at(-1) >= max && t.length <= 6, max + ': ' + t); }
  const series = Array.from({ length: 241 }, (_, m) => m * 1000 + m * m * 4), deposits = series.map((_, m) => m * 1000), draw = more => balanceChart({ series, deposits, w: 900, h: 500, ...more });
  assert.ok(draw({}).includes('>רווח<') && draw({}).includes('>הפקדות<') && !draw({}).includes('יעד'));
  assert.ok(draw({ goal: 600000 }).includes('יעד') && !draw({ goal: 9e6 }).includes('יעד'));
  assert.ok(!balanceChart({ series, w: 900, h: 500 }).includes('הפקדות'));
  const lost = draw({ series: deposits, deposits: series });
  assert.ok(lost.includes('>הפסד<') && lost.includes('>שווי<') && !lost.includes('>הפקדות<') && !lost.includes('>רווח<'));
  for (const html of [draw({ changes: [{ month: 13, type: 'monthly', amount: 5 }, { month: 14, type: 'once', amount: 5 }] }), draw({ series: [0], deposits: [0] }), draw({ series: deposits, deposits: series, w: 300, h: 260 })]) assert.ok(!/NaN|undefined/.test(html));
});

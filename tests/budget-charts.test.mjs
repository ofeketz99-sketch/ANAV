// The budget's charts: every ready chart is valid and drawn, and the sums are those of the budget itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BudgetEngine as B } from '../js/budget-engine.js';
import { ChartData as C } from '../js/chart-data.js';
import { drawResult } from '../js/charts.js';
import { budgetDatasets, catTones, budgetBoard, budgetRanges, periodText } from '../js/budget-charts.js';
const tree = B.freshTree(), ids = tree.slice(0, 10).map(c => c.id), months = {};
for (const k of ['2026-01', '2026-02', '2026-03', '2026-04']) months[k] = { cards: {}, rows: Array.from({ length: 30 }, (_, i) => ({ id: k + '|' + i, date: i ? `${k}-${String(i % 27 + 1).padStart(2, '0')}` : '2025-06-05', name: 'חנות ' + i % 6, cents: 1000 * (i + 1), cat: ids[i % 10], sub: '', card: '1234', share: 1, ok: true, need: 'צורך', type: 'שוטף' })) };
const s = B.normalize({ schema: 1, tree, months, targets: { [ids[0]]: 50000 } }), D = budgetDatasets(s);

test('every ready chart is valid and is drawn', () => {
  for (const { cfg } of budgetBoard(true).widgets) {
    assert.deepEqual(C.check(cfg, D).errors, [], cfg.title);
    const html = drawResult(C.compute(cfg, D, {}), cfg, 500);
    assert.ok(!/NaN|undefined|ch-none/.test(html), cfg.title);
  }
});
test('a month in a chart is the month of the budget, joined groups included', () => {
  const want = B.summary(s.months['2026-02'].rows, s.settings).total;
  const one = C.compute({ dataset: 'charges', x: 'month', grain: 'month', metrics: [{ field: 'amount', agg: 'sum' }], type: 'bar', refs: true }, D, {});
  assert.equal(one.series[0].points[1].y, want);
  assert.equal(one.refs[0].value, want);
  const r = C.compute({ dataset: 'charges', x: 'month', grain: 'month', group: 'cat', metrics: [{ field: 'amount', agg: 'sum' }], type: 'stacked' }, D, {});
  assert.equal(r.series.length, 8);
  assert.equal(r.series.reduce((a, x) => a + (x.points[1].y || 0), 0), want);
});
test('periods, and an instalment bought long ago has no day of its own', () => {
  assert.deepEqual(budgetRanges(Object.keys(months)).map(x => x[0]), ['all', 'm3', 'y2026']);
  assert.equal(new Set(budgetDatasets(s, { range: 'm3' }).charges.rows.map(r => r.month)).size, 3);
  assert.equal(D.charges.rows.filter(r => r.date === null).length, 4);
});
test('the average and the ceiling are named above the chart, not over it, and the period is written out', () => {
  const S = { ...s, settings: { ...s.settings, high: 900 } }, cfg = { dataset: 'charges', x: 'month', grain: 'month', metrics: [{ field: 'amount', agg: 'sum' }], type: 'bar', refs: true };
  const [before, after] = drawResult(C.compute(cfg, budgetDatasets(S), {}), cfg, 500).split('<svg');
  assert.match(before, /ממוצע[\s\S]*התקרה שהגדרת לחודש[\s\S]*4 מתוך 4/);
  assert.doesNotMatch(after, /ממוצע|תקרה/);
  assert.equal(periodText(Object.keys(months)), 'ינואר 26 עד אפריל 26 · 4 חודשים');
  assert.equal(periodText(Object.keys(months), 'm3'), 'פברואר 26 עד אפריל 26 · 3 חודשים');
  assert.equal(periodText(['2026-01']), 'ינואר 26');
});
test('a category keeps its colour: in one month as in all, after a new month, and after a new name', () => {
  const tones = catTones(s), names = tree.slice(0, 10).map(c => c.name), own = names.map(n => tones[n]).filter(Boolean);
  assert.equal(new Set(own).size, 8); assert.equal(own.length, 8); assert.ok(!own.includes(7)); assert.equal(tones['כל השאר'], 0);
  const big = B.normalize({ ...s, months: { ...s.months, '2026-05': { cards: {}, rows: s.months['2026-04'].rows.slice(0, 5).map(r => ({ ...r, id: 'n' + r.id, cat: ids[9], cents: 9999900 })) } } });
  for (const n of names) assert.equal(catTones(big)[n], tones[n], n);
  const cfg = { dataset: 'charges', x: 'month', grain: 'month', group: 'cat', metrics: [{ field: 'amount', agg: 'sum' }], type: 'stacked' };
  const r = C.compute(cfg, budgetDatasets(s, { tones }), {}), html = drawResult(r, cfg, 500);
  for (const x of r.series) assert.ok(html.includes(`background:var(--c${tones[x.group]})`), x.group);
  assert.match(drawResult(C.compute({ dataset: 'charges', x: 'cat', metrics: [{ field: 'amount', agg: 'sum' }], type: 'donut' }, budgetDatasets(s, { tones }), {}), { type: 'donut' }, 500), /var\(--c9\)/);
});

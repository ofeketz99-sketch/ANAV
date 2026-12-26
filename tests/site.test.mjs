// The whole-site backup, the boards as they are read, the charts' text, and the saved questionnaire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siteBackupText, parseBackup, mergeRestore, backupText } from '../js/backup.js';
import { readBoards, defaultBoard, autoTitle } from '../js/boards-view.js';
import { read as readQuiz } from '../js/quiz-store.js';
import { ChartData as C } from '../js/chart-data.js';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
import { drawResult, full } from '../js/charts.js';

const store = { version: 1, values: { loan: { amount: 5 } }, settings: { accent: '#123456' }, links: { a: 1 }, investUi: { customDays: 30 }, budget: { schema: 1, months: {} }, portfolio: { transactions: [{ id: 'a' }], market: { quotes: { AAA: { price: 3 } } } },
  allocation: { version: 2, items: [] }, growth: { mode: 'x' }, dashboards: { version: 1, active: 'b', boards: [{ id: 'b', name: 'שלי', widgets: [] }] }, quiz: { version: 2, items: [{ id: 'z1', name: 'שלי', answers: { q1: '44' } }] }, budgetUi: { month: '2026-11', card: '1234' } };

test('a whole-site file brings back everything that was saved', () => {
  assert.deepEqual(parseBackup(siteBackupText(store)), store);
});
test('the file has the form the old site reads', () => {
  const f = JSON.parse(siteBackupText(store));
  assert.equal(f.format, 'anav-site-backup');
  assert.equal(f.calculators.kind, 'finance-calculators-backup');
  assert.equal(f.calculators.data.budget, undefined, 'each part is written once');
  assert.deepEqual(f.portfolio.market, store.portfolio.market);
  assert.equal(f.portfolio.portfolio.market, undefined);
  assert.deepEqual(f.extras.prefs['anav.quiz.v1'], store.quiz);
});
test('parts a file does not have stay as they are, and the earlier file of this site is still read', () => {
  const small = { version: 1, values: { loan: { amount: 9 } } }, back = mergeRestore(store, parseBackup(siteBackupText(small)));
  assert.equal(back.values.loan.amount, 9);
  assert.deepEqual(back.dashboards, store.dashboards);
  assert.deepEqual(back.quiz, store.quiz);
  assert.deepEqual(parseBackup(backupText(store)), store);
});
test('a damaged part, or a budget-only file, is refused with a reason', () => {
  const f = JSON.parse(siteBackupText(store));
  assert.throws(() => parseBackup(JSON.stringify({ ...f, dashboards: { boards: 1 } })), /הלוחות/);
  assert.throws(() => parseBackup(JSON.stringify({ format: 'anav-budget-backup', budget: [] })), /לא תקין/);
  assert.throws(() => parseBackup(JSON.stringify({ format: 'anav-budget-backup', version: 2, budget: {} })), /חדשה יותר/);
});

test('the ready board keeps its ids from one read to the next, so a press finds its chart', () => {
  const ids = () => readBoards(undefined).boards[0].widgets.map(w => w.id);
  assert.deepEqual(ids(), ids());
  assert.equal(new Set(ids()).size, 10);
});
test('a board of the old site opens, with its range and without what is damaged', () => {
  const b = readBoards({ version: 1, active: 'gone', boards: [{ id: 'x', name: 'ישן', range: '3m', widgets: [{ id: 'w1', size: 'xl', cfg: { title: 'א', dataset: 'trades', metrics: [] } }, { id: 'bad' }] }, 7] });
  assert.equal(b.active, 'x');
  assert.equal(b.boards[0].range, 'r91');
  assert.deepEqual(b.boards[0].widgets.map(w => [w.id, w.size]), [['w1', 'm']]);
});
test('every chart of the ready board is valid and is drawn', () => {
  const pf = E.normalize({ transactions: [{ id: 'd', type: 'deposit', date: '2026-01-02', currency: 'ILS', amount: 1000 }, { id: 'a', type: 'buy', date: '2026-01-05', symbol: 'AAA', qty: 2, price: 10, fee: 1 }, { id: 'b', type: 'sell', date: '2026-02-05', symbol: 'AAA', qty: 1, price: 12, fee: 1 }, { id: 'c', type: 'sell', date: '2026-02-08', symbol: 'AAA', qty: 1, price: 13, fee: 1 }], instruments: { AAA: { symbol: 'AAA', market: 'US', currency: 'USD' } } });
  const D = C.build({ pf, calc: E.compute(pf, { quotes: {}, fx: { USDILS: { rate: 3.5 } } }, {}), daily: { rows: [], missing: {} }, E });
  for (const w of defaultBoard().widgets) {
    assert.deepEqual(C.check(w.cfg, D).errors, [], w.cfg.title);
    assert.ok(!/NaN|undefined/.test(drawResult(C.compute(w.cfg, D, {}), w.cfg, 500)), w.cfg.title);
    assert.ok(autoTitle(w.cfg, D).length > 3);
  }
});
test('negative sums keep the sign before the currency', () => {
  assert.equal(full(-150000, 'ILS').replace(/\u200e/g, ''), '−₪1,500');
});
test('a saved questionnaire is read safely', () => {
  for (const bad of [null, 7, 'x', [], { items: 4 }, { version: 2, items: [null, 5, {}, { id: 3 }] }]) assert.deepEqual(readQuiz(bad), { version: 2, items: [] });
  const [x] = readQuiz({ version: 2, items: [{ id: 'a', name: 5, pos: -3, done: 'soon', answers: { q1: '34', q2: { bad: 1 }, later: 'new' }, seen: [], result: 9 }, { id: 'a', name: 'twice' }] }).items;
  assert.deepEqual([x.name, x.pos, x.done, x.answers, x.seen, x.result], ['שאלון', 0, null, { q1: '34', later: 'new' }, {}, null]);
  assert.equal(readQuiz({ version: 3, items: [{ id: 'a' }] }).newer, true, 'of a newer version: shown as such, and not written over');
});
test('a yearly expense counts a twelfth of it in each month of the budget', async () => {
  const { CALCS } = await import('../js/calculators.js');
  const s = { income: 10000, housing: 4000, bills: 500, living: 1500, spending: 0, savings: 1000 };
  const plain = CALCS.budget.compute(s), yearly = CALCS.budget.compute(s, [{ title: 'ביטוח', amount: 2400 }, { title: 'חופשה', amount: 6000 }]);
  assert.equal(plain.kpis[0][1], 3000);
  assert.equal(plain.table.length, 5);
  assert.equal(yearly.kpis[0][1], 2300);
  assert.deepEqual(yearly.table[4].slice(2), ['הוצאות שנתיות', 700]);
});

test('the chart of the value and the deposits becomes the chart of the money, once', () => {
  const old = { title: 'שווי התיק לאורך זמן', dataset: 'daily', x: 'date', grain: 'month', metrics: [{ field: 'value', agg: 'last' }, { field: 'flow', agg: 'cum' }, { field: 'invested', agg: 'last' }], type: 'line' };
  const read = version => readBoards({ version, boards: [{ id: 'a', widgets: [{ id: 'w', size: 'l', cfg: old }, { id: 'v', cfg: { ...old, metrics: [{ field: 'value', agg: 'last' }] } }] }] });
  const [w, v] = read(1).boards[0].widgets;
  assert.deepEqual([w.id, w.size, w.cfg.grain, w.cfg.metrics], ['w', 'l', 'month', ['net', 'profit', 'cash', 'invested'].map(field => ({ field, agg: 'last' }))]);
  assert.equal(readBoards({ version: 2, boards: [{ id: 'a', widgets: [{ id: 'w', cfg: { ...old, metrics: [{ field: 'profit', agg: 'last' }] } }] }] }).boards[0].widgets[0].cfg.metrics.length, 4, 'the chart of the version before');
  assert.equal(v.cfg.metrics[0].field, 'value', 'a chart of the value alone stays');
  assert.equal(read(1).version, 3); assert.equal(read(3).boards[0].widgets[0].cfg.metrics.length, 3, 'one that is built later stays');
});
test('money taken out on a day without prices is still counted, and the four lines of the money add up', () => {
  const pf = E.normalize({ transactions: [] }), row = (date, value, flow, net, cash) => ({ date, value, flow, net, cash, daily: null });
  const D = C.build({ pf, calc: E.compute(pf, { quotes: {}, fx: {} }, {}), daily: { rows: [row('2026-01-05', 100000, 100000, 100000, 20000), row('2026-01-06', null, -30000, 70000, 5000), row('2026-01-07', 68000, 0, 70000, 5000)], missing: {} }, E }), R = D.daily.rows;
  assert.deepEqual(R.map(r => r.flow), [100000, -30000]);
  for (const r of R) assert.equal(r.net + r.profit, r.cash + r.invested);
});
test('money taken out does not move the line of the profit', () => {
  const pf = E.normalize({ transactions: [] }), row = (date, value, net) => ({ date, value, net, cash: value, flow: 0, daily: null });
  const D = C.build({ pf, calc: E.compute(pf, { quotes: {}, fx: {} }, {}), daily: { rows: [row('2026-01-05', 90000, 100000), row('2026-01-06', 40000, 50000), row('2026-01-07', 40000, null)], missing: {} }, E });
  assert.deepEqual(D.daily.rows.map(r => r.profit), [-10000, -10000, null]);
});
test('each screen in the menu and each tool in the top bar has an icon of its own', async () => {
  const { readFile } = await import('node:fs/promises'), { icon } = await import('../js/icons.js'), page = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const menu = [...page.matchAll(/class="tree-item" href=[^>]*><i class="ico" data-icon="([^"]+)"/g)].map(m => m[1]), bar = [...page.matchAll(/class="icon-btn" id="(?:navBack|navForward|searchOpen|undoBtn|pageExport|backupState|notesToggle|calcToggle|sidebarToggle)"[^>]*><i data-icon="([^"]+)"/g)].map(m => m[1]), all = [...menu, ...bar];
  assert.equal(menu.length, 21); assert.equal(bar.length, 9);
  assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), []);
  for (const n of all) assert.match(icon(n), /<(path|rect|circle)/, n);
});

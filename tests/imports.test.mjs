import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addImports, importList, restoredImports, removeFiles, groupFiles } from '../js/imports.js';
import { groupRows, rowView, tidy } from '../js/import-rows.js';
import { search } from '../js/palette.js';

const budget = { months: { '2026-10': { cards: { 1111: {}, 2222: {} }, rows: [{ card: '1111' }, { card: '1111' }, { card: '2222' }] } } };
const charge = (name, card = '1111', month = '2026-10') => ({ kind: 'charges', name, card, month, n: 2 });

test('the list tells which file the data now comes from, and what came in before it was kept', () => {
  let store = { budget };
  store.imports = addImports(store, [charge('old.xlsx')], 1);
  store.imports = addImports(store, [charge('new.xlsx'), charge('undone.xlsx', '1111', '2026-09')], 2);
  const L = importList(store);
  assert.deepEqual(L.charges.map(x => [x.name, x.state]), [['new.xlsx', 'live'], ['undone.xlsx', 'gone'], ['old.xlsx', 'replaced']]);
  assert.deepEqual(L.before, [{ key: 'before|2026-10|2222', month: '2026-10', card: '2222', n: 1, state: 'live' }]);
});
test('Excel trades without a file in the list are counted apart', () => {
  const transactions = [{ source: 'excel' }, { source: 'excel' }, { source: 'excel' }, {}];
  assert.equal(importList({ portfolio: { transactions }, imports: [{ kind: 'trades', name: 'a', at: 1, transactions: 2 }] }).tradesBefore, 1);
  assert.deepEqual(importList({ imports: 'junk' }), { charges: [], before: [], trades: [], tradesBefore: 0, restores: [] });
});
test('a restore brings its own list and keeps what tells of parts it did not replace', () => {
  const here = { imports: [{ ...charge('here.xlsx'), at: 5 }, { kind: 'trades', name: 'log.xlsx', at: 4 }] };
  assert.deepEqual(restoredImports(here, { budget, imports: [{ ...charge('file.xlsx'), at: 1 }] }).map(x => x.name), ['file.xlsx', 'log.xlsx']);
});
test('quick search finds every word, in any place, and starts with the closest title', () => {
  const items = [{ title: 'ביצועים', group: 'השקעות', first: true }, { title: 'השקעה ב־S&P 500', group: 'מחשבונים', first: true }, { title: 'AAPL', also: 'Apple', group: 'סימול' }, { title: 'דירה בארה״ב', group: 'תרחיש' }];
  assert.deepEqual(search(items, 'השק').map(x => x.title), ['השקעה ב־S&P 500', 'ביצועים']);
  assert.equal(search(items, 'sp')[0].title, 'השקעה ב־S&P 500');
  assert.equal(search(items, 'apple')[0].title, 'AAPL');
  assert.equal(search(items, 'ארה"ב')[0].title, 'דירה בארה״ב');
  assert.equal(search(items, '').length, 2);
});
test('deleting a statement takes its charges, and leaves the other card and the other months', () => {
  const store = { budget, imports: [{ ...charge('a.xlsx'), at: 1 }] }, r = removeFiles(store, [importList(store).charges[0].key]);
  assert.deepEqual(r.budget.months['2026-10'], { cards: { 2222: {} }, rows: [{ card: '2222' }] });
  assert.deepEqual([r.imports, r.gone], [[], { files: 1, charges: 2, actions: 0 }]);
  assert.equal(removeFiles({ ...store, budget: r.budget }, ['before|2026-10|2222']).budget.months['2026-10'], undefined);
  assert.equal(budget.months['2026-10'].rows.length, 3);
});
test('a statement that was replaced leaves the list, and the charges stay', () => {
  const store = { budget, imports: [{ ...charge('new.xlsx'), at: 2 }, { ...charge('old.xlsx'), at: 1 }] }, old = importList(store).charges.find(x => x.state === 'replaced');
  const r = removeFiles(store, [old.key]);
  assert.equal(r.budget, budget);
  assert.deepEqual(r.imports.map(x => x.name), ['new.xlsx']);
});
test('deleting a file of trades takes only what it brought in', () => {
  const portfolio = { transactions: [{ id: 'a', source: 'broker' }, { id: 'b', source: 'broker' }, { id: 'c', source: 'excel' }, { id: 'mine' }], snapshots: [{ id: 's1' }, { id: 's2' }] };
  const store = { portfolio, imports: [{ kind: 'trades', name: 'x', at: 1, transactions: 3, ids: ['a', 'b', 'gone'], snapIds: ['s1'] }] }, L = importList(store);
  assert.deepEqual([L.trades[0].left, L.trades[0].state, L.tradesBefore], [3, 'live', 1]);
  const r = removeFiles(store, [L.trades[0].key]);
  assert.deepEqual([r.portfolio.transactions.map(t => t.id), r.portfolio.snapshots.map(s => s.id), r.gone.actions], [['c', 'mine'], ['s2'], 2]);
  assert.deepEqual(removeFiles(store, ['before-trades']).portfolio.transactions.map(t => t.id), ['a', 'b', 'mine']);
});
test('statements are grouped by card or by year, the newest first', () => {
  const list = [{ month: '2025-12', card: '2222', n: 1 }, { month: '2026-02', card: '1111', n: 2 }, { month: '2026-03', card: '2222', n: 3 }];
  assert.deepEqual(groupFiles(list, 'card').map(g => [g.key, g.n]), [['1111', 2], ['2222', 4]]);
  assert.deepEqual(groupFiles(list, 'year').map(g => [g.key, g.files.map(f => f.month)]), [['2026', ['2026-03', '2026-02']], ['2025', ['2025-12']]]);
});
test('rows of an import: grouped by what will happen, with the reason once, and told in cells', () => {
  const buy = (n, note) => ({ row: n, status: 'new', message: '', note, raw: { currency: 'USD' }, record: { type: 'buy', date: '2026-01-02', symbol: 'AAA', qty: 2, price: 10, fee: 1 } });
  const skip = { status: 'skip', message: 'רישום פנימי', raw: { name: 'מס' } }, g = groupRows([buy(1), skip, skip, buy(2, 'לבדוק'), { status: 'need', message: 'חסר סימול ל־X', raw: { name: 'X' } }]);
  assert.deepEqual(g.map(x => [x.status, x.title, x.rows.length]), [['need', 'מחכות לסימול', 1], ['new', 'חדשות', 2], ['skip', 'רישום פנימי', 2]]);
  assert.equal(g[1].rows[0].row, 2);
  const v = rowView(buy(1));
  assert.deepEqual([v.action, v.name, v.qty, v.price, v.sum, v.cur], ['קנייה', 'AAA', 2, 10, 21, 'USD']);
  assert.equal(rowView({ row: 1, record: { type: 'fee', amount: -5, currency: 'ILS' } }).sum, 5);
});
test('brackets that were saved the wrong way round are turned back', () => {
  assert.equal(tidy('החזר )ב(::(לדוגמה'), 'החזר (ב): לדוגמה');
  assert.equal(tidy('ACME CORP(ACM)'), 'ACME CORP(ACM)');
});

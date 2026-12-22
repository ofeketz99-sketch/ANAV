import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addImports, importList, restoredImports } from '../js/imports.js';
import { search } from '../js/palette.js';

const budget = { months: { '2026-10': { cards: { 1111: {}, 2222: {} }, rows: [{ card: '1111' }, { card: '1111' }, { card: '2222' }] } } };
const charge = (name, card = '1111', month = '2026-10') => ({ kind: 'charges', name, card, month, n: 2 });

test('the list tells which file the data now comes from, and what came in before it was kept', () => {
  let store = { budget };
  store.imports = addImports(store, [charge('old.xlsx')], 1);
  store.imports = addImports(store, [charge('new.xlsx'), charge('undone.xlsx', '1111', '2026-09')], 2);
  const L = importList(store);
  assert.deepEqual(L.charges.map(x => [x.name, x.state]), [['new.xlsx', 'live'], ['undone.xlsx', 'gone'], ['old.xlsx', 'replaced']]);
  assert.deepEqual(L.before, [{ month: '2026-10', card: '2222', n: 1 }]);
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

// One way in and one way out: what a chosen file is, what is exported, and names of sheets that do not collide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from '../js/file-reader.js';
import { kindOfFile } from '../js/file-kind.js';
import { importList, dataOfFiles } from '../js/imports.js';
import { joinSheets } from '../js/export-files.js';
import { budgetSheets } from '../js/budget-export.js';
import { BudgetEngine as B } from '../js/budget-engine.js';

const kind = async (csv, name = 'x.csv') => kindOfFile({ name, sheets: (await readFile(new TextEncoder().encode(csv).buffer, name)).sheets });
test('a card statement and a list of trades are told apart by their columns, whatever the name of the file', async () => {
  assert.equal(await kind('תאריך עסקה,שם בית העסק,סכום חיוב,מטבע חיוב\n05-09-2026,חנות,50.5,₪\n06-09-2026,מאפייה,12,₪\n', 'trades.csv'), 'charges');
  assert.equal(await kind('תאריך,פעולה,שם נייר,כמות,שער ביצוע,עמלת פעולה,מטבע,תמורה במט״ח\n05/03/2026,קניה חול מטח,"AAA US, 5550001",10,10.12,7.5,$,-108.7\n08/03/2026,מכירה חול מטח,"AAA US, 5550001",10,12,7.5,$,112.5\n', 'statement.csv'), 'trades');
  assert.equal(await kind('Date,Action,Symbol,Quantity,Price,Fees,Amount\n03/25/2026,Buy,AAPL,2,200,1,-401\n03/26/2026,Sell,AAPL,2,210,1,419\n'), 'trades');
});
test('a file that says too little is left for the user to tell', async () => {
  assert.equal(await kind('א,ב,ג\nשלום,עולם,5\n'), '');
});
const store = { budget: { months: { '2026-10': { cards: { 1111: {}, 2222: {} }, rows: [{ card: '1111', id: 1 }, { card: '2222', id: 2 }] }, '2026-09': { cards: { 1111: {} }, rows: [{ card: '1111', id: 3 }] } } },
  portfolio: { transactions: [{ id: 'a', source: 'broker' }, { id: 'b', source: 'broker' }, { id: 'c' }], snapshots: [] },
  imports: [{ kind: 'charges', name: 'x', month: '2026-10', card: '1111', at: 1 }, { kind: 'trades', name: 'y', at: 2, ids: ['a'], transactions: 1 }, { kind: 'trades', name: 'old', at: 1, transactions: 1 }] };
test('the export of chosen files holds only what came from them, and the data stays whole', () => {
  const L = importList(store), was = structuredClone(store), r = dataOfFiles(store, [L.charges[0].key, L.trades[0].key]);
  assert.deepEqual(r.budget.months, { '2026-10': { cards: { 1111: {} }, rows: [{ card: '1111', id: 1 }] } });
  assert.deepEqual([[...r.ids], r.unknown], [['a'], 0]);
  assert.deepEqual(dataOfFiles(store, [L.trades[1].key]), { budget: null, ids: new Set(), unknown: 1 });
  assert.deepEqual(store, was);
});
test('two cards of one month are exported together', () => {
  const r = dataOfFiles(store, [importList(store).charges[0].key, 'before|2026-10|2222']);
  assert.deepEqual(r.budget.months['2026-10'].rows.map(x => x.id), [1, 2]);
  assert.equal(budgetSheets(B.normalize(null)).length > 0, true);
});
test('sheets of all the parts have names of their own, up to 31 letters', () => {
  const s = n => ({ name: n, rows: [] }), names = joinSheets([{ title: 'הוצאות', sheets: [s('סיכום'), s('א'.repeat(40))] }, { title: 'השקעות', sheets: [s('סיכום'), s('פעולות'), s('פעולות')] }]).map(x => x.name);
  assert.deepEqual([names[0], names[2], names[3], names[4]], ['סיכום הוצאות', 'סיכום השקעות', 'פעולות', 'פעולות 2']);
  assert.ok(names.every(n => n.length <= 31));
  assert.deepEqual(joinSheets([{ title: 'הוצאות', sheets: [s('סיכום')] }]).map(x => x.name), ['סיכום']);
});

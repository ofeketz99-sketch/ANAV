// The incomes by month and source: made-up sums only.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../js/income.js';
import { siteBackupText, parseBackup, mergeRestore, backupText } from '../js/backup.js';
import { budgetSheets } from '../js/budget-export.js';
import { BudgetEngine as B } from '../js/budget-engine.js';

const base = () => N.addSource(N.addSource(N.normalize(null), 'מקור א'), 'מקור ב');
const filled = () => [['2026-01', 's1', 300000], ['2026-01', 's2', 100000], ['2026-03', 's1', 600000]].reduce((d, [k, id, c]) => N.setSum(d, k, id, c), base());

test('one month: the sum, and the part of each source', () => {
  const m = N.monthOf(filled(), '2026-01');
  assert.equal(m.total, 400000);
  assert.deepEqual(m.parts.map(p => [p.name, p.cents, p.share]), [['מקור א', 300000, 75], ['מקור ב', 100000, 25]]);
});
test('a month with nothing written is not known, and a typed 0 is 0', () => {
  const d = N.setSum(filled(), '2026-04', 's1', 0);
  assert.equal(N.monthOf(d, '2026-02').total, null);
  assert.equal(N.monthOf(d, '2026-04').total, 0);
  assert.equal(N.monthOf(d, '2026-04').parts[0].share, null);
  assert.equal(N.leftOf(null, 500), null);
  assert.equal(N.leftOf(500, null), null);
  assert.equal(N.leftOf(0, 500), -500);
});
test('correcting and deleting: a sum, a month, a source', () => {
  let d = N.setSum(filled(), '2026-01', 's1', 350000);
  assert.equal(N.monthOf(d, '2026-01').total, 450000);
  d = N.setSum(d, '2026-01', 's2', null);
  assert.deepEqual(d.months['2026-01'], { s1: 350000 });
  assert.equal(N.setSum(d, '2026-03', 's1', null).months['2026-03'], undefined, 'an emptied month is missing, not 0');
  assert.deepEqual(N.monthsOf(N.clearMonth(filled(), '2026-01')), ['2026-03']);
  const less = N.removeSource(filled(), 's1');
  assert.deepEqual(less.months, { '2026-01': { s2: 100000 } });
  assert.deepEqual(less.sources.map(s => s.id), ['s2']);
  assert.equal(N.addSource(less).sources[1].id, 's3', 'an id is not used again while a later one is there');
  assert.equal(N.usedIn(filled(), 's1'), 2);
  assert.equal(N.renameSource(filled(), 's2', 'אחר').sources[1].name, 'אחר');
});
test('what is typed: sums with commas, empty, and what is not a sum', () => {
  assert.equal(N.parseSum('1,234.5'), 123450);
  assert.equal(N.parseSum(' ₪ 700 '), 70000);
  assert.equal(N.parseSum('0'), 0);
  assert.equal(N.parseSum(' '), null);
  for (const bad of ['-5', 'אלף', '1.2.3', '.', '1e5', '99999999999']) assert.equal(N.parseSum(bad), undefined, bad);
});
test('the mean and the last month count only what was written, up to now', () => {
  assert.deepEqual(N.average(filled(), '2026-12'), { months: 2, cents: 500000 });
  assert.deepEqual(N.average(filled(), '2026-02'), { months: 1, cents: 400000 });
  assert.equal(N.average(base(), '2026-12'), null);
  assert.deepEqual(N.latest(filled(), '2026-12'), { month: '2026-03', cents: 600000 });
  assert.equal(N.latest(filled(), '2025-12'), null);
});
test('as in the month before: only what is empty is filled', () => {
  const d = N.fillFromBefore(N.setSum(filled(), '2026-02', 's2', 5), '2026-02');
  assert.deepEqual(d.months['2026-02'], { s1: 300000, s2: 5 });
  assert.equal(N.fillFromBefore(filled(), '2026-01').months['2026-01'].s1, 300000);
});
test('a source that ended is not offered in later months, and a new one is', () => {
  const d = N.addSource(N.setSum(filled(), '2026-04', 's1', 1), 'חדש');
  assert.deepEqual(N.sourcesAt(d, '2026-05').map(s => s.id), ['s1', 's3']);
  assert.deepEqual(N.sourcesAt(d, '2026-02').map(s => s.id), ['s1', 's2', 's3']);
});
test('damaged data is read without failing, and a newer version is only marked', () => {
  for (const raw of [undefined, 7, 'x', [], { sources: 5, months: [] }, { sources: [null, {}, { id: 's1' }, { id: 's1' }], months: { '2026-13': { s1: 1 }, '2026-01': { s1: 1.5, s9: 4 }, '2026-02': null } }]) assert.deepEqual(N.normalize(raw).months, {});
  assert.deepEqual(N.normalize(filled()), filled());
  assert.deepEqual(N.normalize({ ...filled(), version: 2 }), { version: 1, sources: [], months: {}, newer: true });
  assert.equal(new Set([...Array(8)].reduce(d => N.addSource(d), N.normalize(null)).sources.map(s => s.color)).size, 8);
});
test('the backup keeps the incomes, and an older file without them does not remove them', () => {
  const store = { version: 1, values: { loan: { amount: 5 } }, incomes: filled() }, old = { version: 1, values: { loan: { amount: 9 } } };
  assert.deepEqual(parseBackup(siteBackupText(store)).incomes, store.incomes);
  assert.deepEqual(parseBackup(backupText(store)).incomes, store.incomes);
  for (const text of [siteBackupText(old), backupText(old)]) { const back = mergeRestore(store, parseBackup(text)); assert.deepEqual(back.incomes, store.incomes); assert.equal(back.values.loan.amount, 9); }
  assert.deepEqual(mergeRestore(store, { ...old, incomes: 'x' }).incomes, store.incomes, 'a damaged part does not take the place of a good one');
  assert.equal(mergeRestore(store, { ...old, incomes: base() }).incomes.sources.length, 2);
});
test('the Excel file has a sheet of incomes only when there are any; what was not written is empty', () => {
  const s = B.normalize(null), sheet = budgetSheets(s, filled()).find(x => x.name === 'הכנסות');
  assert.deepEqual(sheet.rows[0], ['חודש', 'מקור א', 'מקור ב', 'סה״כ הכנסה']);
  assert.deepEqual(sheet.rows[2].slice(1), [{ n: 6000 }, '', { n: 6000 }]);
  assert.ok(!budgetSheets(s, base()).some(x => x.name === 'הכנסות') && !budgetSheets(s).some(x => x.name === 'הכנסות'));
});

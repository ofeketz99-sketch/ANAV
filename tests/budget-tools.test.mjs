// Sorting, the Excel file of the budget, and deleting a month: on made-up charges.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BudgetEngine as B } from '../js/budget-engine.js';
import { BudgetImport } from '../js/budget-import.js';
import { sortCharges } from '../js/budget-view.js';
import { budgetSheets, budgetXlsx } from '../js/budget-export.js';

const C = B.catalog(B.normalize(null)), [c1, c2] = C.list;
const row = (id, o) => ({ id, date: '2026-03-0' + id, name: 'עסק ' + id, card: '1234', cents: 1000, share: 1, cat: '', sub: '', type: '', need: '', ok: false, orig: null, origCur: '₪', inst: null, tags: {}, how: 'none', ...o });
const ids = l => l.map(r => r.id).join('');

test('charges are sorted by a column both ways, what is empty stays last, and the list itself is left alone', () => {
  const rows = [row('1', { cents: 500 }), row('2', { cents: 3000, share: 0.5 }), row('3', { cents: 1000, cat: c1.id }), row('4', { cents: 9000, share: 0, cat: c2.id })];
  assert.equal(ids(sortCharges(rows, ['amt', -1], C)), '4231', 'half of 30 is 15, and a charge that is not counted shows its full sum');
  assert.equal(ids(sortCharges(rows, ['date', 1], C)), '1234');
  const up = ids(sortCharges(rows, ['cat', 1], C)), down = ids(sortCharges(rows, ['cat', -1], C));
  assert.equal(up.slice(2), '21'); assert.equal(down.slice(2), '21');
  assert.equal(up.slice(0, 2), [...down.slice(0, 2)].reverse().join(''));
  const dim = { id: 'd', name: 'מי', values: [{ id: 'a', name: 'אני' }] };
  assert.equal(sortCharges([row('1'), row('2', { tags: { d: 'a' } })], ['tag:d', 1], C, [dim])[0].id, '2');
  assert.equal(sortCharges(rows, ['gone', 1], C), rows);
  assert.equal(ids(rows), '1234');
});
test('the Excel file has a summary and a sheet for each month, and its parts add up to the total', async () => {
  const s = B.normalize({ months: { '2026-03': { cards: {}, rows: [row('1', { cat: c1.id, cents: 5000, ok: true }), row('2', { cents: 2000, share: 0.5 }), row('3', { cents: 7700, share: 0 })] }, '2026-04': { cards: {}, rows: [row('5', { date: '2026-04-05', cents: 1200 })] } } });
  const [sum, march, april] = budgetSheets(s), of = (name, i) => sum.rows.find(r => r[0] === name)?.[i]?.n;
  assert.equal(sum.name, 'סיכום');
  assert.deepEqual(sum.rows[0], ['מדד', B.monthName('2026-03'), B.monthName('2026-04')]);
  assert.equal(of('סה״כ חיובים', 1), 60); assert.equal(of('סה״כ חיובים', 2), 12);
  assert.equal(of(c1.name, 1), 50); assert.equal(of('ללא קטגוריה', 1), 10);
  assert.equal(march.rows.length, 3, 'the charge that is not counted is left out');
  assert.deepEqual(march.rows[1].slice(0, 3), [{ d: '2026-03-01' }, 'עסק 1', { n: 50 }]);
  assert.match(march.rows[2][7], /חצי מתוך 20\.00/);
  assert.equal(april.rows.length, 2);
  const read = await BudgetImport.open(await budgetXlsx(s).arrayBuffer());
  assert.equal(read.length, 3, 'the file opens again, with its three sheets');
});

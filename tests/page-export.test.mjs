import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cellOf, tableRows, markRows } from '../js/page-export.js';
import { sheetXml } from '../js/xlsx.js';
import { icon } from '../js/icons.js';

test('a text of the page becomes a number, a percent or a date, and the rest stays as it is', () => {
  assert.deepEqual(cellOf('₪1,772,472'), { v: 1772472, sign: '₪' }); assert.deepEqual(cellOf('\u2066−$12.50\u2069'), { v: { n: -12.5 }, sign: '$' }); assert.deepEqual(cellOf('$−3'), { v: -3, sign: '$' });
  assert.deepEqual(cellOf('+4.5%'), { v: { p: 0.045 }, sign: '' }); assert.deepEqual(cellOf('05/03/2026').v, { d: '2026-03-05' }); assert.deepEqual(cellOf('5/3/26').v, { d: '2026-03-05' }); assert.deepEqual(cellOf('2026-03-05').v, { d: '2026-03-05' }); assert.equal(cellOf('2026-13-05').v, '2026-13-05');
  for (const t of ['0041', '₪500K', '12:30', '3 מתוך 5', '1,2', '45/99/2026', '+1.98R', '']) assert.equal(cellOf(t).v, t);
});
test('the currency of a column is in its title, and an empty column is left out', () => {
  assert.deepEqual(tableRows(['שנה', 'יתרה', ''], [['1', '₪10', ''], ['2', '₪1,200', ' ']]), [['שנה', 'יתרה (₪)'], [1, 10], [2, 1200]]);
  assert.deepEqual(tableRows(['סכום'], [['₪10'], ['$20']]), [['סכום'], ['₪10'], ['$20']]);
  assert.deepEqual(tableRows(['שם', 'סכום'], [['א']]), [['שם', 'סכום'], ['א', '']]);
});
test('the marks of a chart are a row for a place and a column for a measure', () => {
  assert.deepEqual(markRows([['ינואר', [['מזון', '₪10']]], ['ינואר', [['רכב', '₪5']]], ['פברואר', [['מזון', '₪7']]]]), [['', 'מזון (₪)', 'רכב (₪)'], ['ינואר', 10, 5], ['פברואר', 7, '']]);
  assert.equal(markRows([['', [['x', '1']]], ['', [['x', '2']]]]).length, 3);
  assert.ok(!/NaN|undefined|\[object/.test(sheetXml(markRows([['ינואר', [['מזון', '₪10.50']]]]), { table: true })));
});
test('import points in and export points out, and two screens of one group do not share an icon', () => {
  const files = fs.readFileSync(new URL('../js/files-view.js', import.meta.url), 'utf8'), html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(!/icon\('upload'\)\} ייבוא|icon\('download'\)\} ייצוא/.test(files)); assert.match(files, /icon\('download'\)\} ייבוא/); assert.match(files, /icon\('upload'\)\} ייצוא/);
  const of = k => html.match(new RegExp(`data-calc="${k}"><i class="ico" data-icon="([^"]+)"`))[1]; assert.notEqual(of('growth'), of('index')); assert.ok(icon(of('growth')) && icon('file-up'));
});

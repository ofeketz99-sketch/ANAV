// Any table file is opened by its bytes, and its columns are found by header and content.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readFile, readCsv } from '../js/file-reader.js';
import { numberOf, dateOf, dateReader, currencyOf, findTables } from '../js/columns.js';
import { BudgetImport as I } from '../js/budget-import.js';

const bytes = s => new TextEncoder().encode(s).buffer, grid = w => w.sheets[0].rows.map(r => Array.from(r.cells, c => c.v));
// Hebrew letters in the Windows page: 0xE0 is alef.
const win = s => Uint8Array.from(s, ch => { const c = ch.charCodeAt(0); return c >= 0x5d0 && c <= 0x5ea ? c - 0x5d0 + 0xe0 : c; }).buffer;

test('the old .xls, written by Excel: texts over several records, numbers and formulas', async () => {
  const b = fs.readFileSync(new URL('./fixtures/old-excel.xls', import.meta.url)), w = await readFile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), rows = w.sheets[0].rows;
  assert.equal(w.sheets[0].name, 'תנועות');
  const of = n => rows.find(r => r.n === n).cells.map(c => c.v);
  assert.deepEqual(of(3), ['תאריך', 'תיאור', 'סכום']);
  for (let n = 4; n < 404; n++) assert.deepEqual(of(n), [46000 + n, `שורה מספר ${n} עם טקסט ארוך מספיק כדי לעבור רשומה ${'א'.repeat(40)}`, n + .25]);
  assert.deepEqual(of(404).slice(1), ['סך הכול', 81500]);
});
test('CSV in UTF-8 and in the Hebrew Windows page, with any separator', async () => {
  for (const f of [bytes, win]) for (const s of [',', ';', '\t']) assert.deepEqual(grid(await readFile(f(['תאריך', 'שם', 'סכום'].join(s) + '\r\n' + ['01/02/2026', '"א' + s + 'ב"', '5'].join(s)))), [['תאריך', 'שם', 'סכום'], ['01/02/2026', 'א' + s + 'ב', '5']]);
  assert.deepEqual(readCsv('סכום בש"ח,א\n"אמר ""כן""",2'), [['סכום בש"ח', 'א'], ['אמר "כן"', '2']]);
});
test('an HTML page named .xls, and the XML of Excel 2003', async () => {
  assert.deepEqual(grid(await readFile(bytes('<html><style>td{}</style><table><tr><th colspan=2>כותרת</th><th>ג</th></tr><tr><td>א&amp;ב</td><td>&#1488;<td>3</tr></table>'), 'a.xls')), [['כותרת', null, 'ג'], ['א&ב', 'א', '3']]);
  assert.deepEqual(grid(await readFile(bytes('<?xml version="1.0"?><ss:Workbook xmlns:ss="x"><ss:Worksheet ss:Name="s"><ss:Table><ss:Row><ss:Cell ss:MergeAcross="1"><ss:Data ss:Type="String">א</ss:Data></ss:Cell><ss:Cell><ss:Data ss:Type="Number">4.5</ss:Data></ss:Cell></ss:Row></ss:Table></ss:Worksheet></ss:Workbook>'))), [['א', null, 4.5]]);
});
test('what cannot be read is refused with a reason', async () => {
  await assert.rejects(readFile(bytes('%PDF-1.7')), /PDF/);
  await assert.rejects(readFile(new ArrayBuffer(0)), /ריק/);
  await assert.rejects(readFile(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, ...Array(600).fill(0)]).buffer), /פגום/);
});
test('numbers, dates and currencies however they are written', () => {
  for (const [v, n] of [['₪ 5,957.41', 5957.41], ['\u200e-12.5', -12.5], ['12.5-', -12.5], ['(1,200)', -1200], ['1.234,56', 1234.56], ['12,5', 12.5], ['1,234', 1234], ['12/03/2026', null], ['abc', null], ['', null]]) assert.equal(numberOf(v), n, v);
  for (const [v, d] of [['09.11.26', '2026-11-09'], ['9/11/2026', '2026-11-09'], ['2026-11-09T10:00:00', '2026-11-09'], ['9-Nov-2026', '2026-11-09'], ['20261109', '2026-11-09'], [46335, '2026-11-09'], ['31/02/2026', null], ['5957.41', null]]) assert.equal(dateOf(v), d, String(v));
  assert.equal(dateReader(['03/25/2026', '04/05/2026'])('04/05/2026'), '2026-04-05', 'month first, by its neighbours');
  assert.equal(dateReader(['04/05/2026'])('04/05/2026'), '2026-05-04');
  assert.deepEqual(['ש"ח', '₪', '$', 'דולר ארה"ב', '€'].map(currencyOf), ['ILS', 'ILS', 'USD', 'USD', '€']);
});
test('a remark under a short table does not hide its columns', () => {
  const s = { name: 'x', rows: [['תאריך', 'שם בית עסק', 'סכום חיוב'], ['01/02/2026', 'חנות', 5], ['הערה א'], ['הערה ב'], ['הערה ג']].map((r, i) => ({ n: i + 1, cells: r.map(v => ({ v })) })) };
  assert.deepEqual(findTables(s, 'card')[0].col, { date: 0, name: 1, charge: 2 });
});

const card = async (csv, name = 'x.csv', kept) => I.plan([{ name, sheets: await I.open(bytes(csv), name) }], { months: {} }, kept);
test('another company: several billing months in one file become a statement each', async () => {
  const p = await card('עסקאות בכרטיס המסתיים ב-1234 של מקס\nתאריך עסקה,שם בית העסק,4 ספרות אחרונות של כרטיס האשראי,סכום חיוב,מטבע חיוב,סכום עסקה מקורי,מטבע עסקה מקורי,תאריך חיוב,הערות\n'
    + '05-09-2026,חנות,1234,50.5,₪,50.5,₪,10-10-2026,\n28-09-2026,Shop,1234,37,₪,10,$,10-10-2026,\n05-10-2026,רהיטים,1234,100,₪,300,₪,10-11-2026,תשלום 1 מתוך 3\n06-10-2026,אחר,1234,20,$,20,$,10-11-2026,\n');
  assert.deepEqual(p.statements.map(x => [x.s.issuer, x.s.period, x.s.card, x.s.totals.regular]), [['מקס', '2026-09', '1234', 8750], ['מקס', '2026-10', '1234', 10000]]);
  assert.equal(p.statements[0].s.sections.regular[1].abroad, true);
  assert.deepEqual(p.statements[1].s.sections.regular[0].inst, { n: 1, of: 3 });
  assert.match(p.statements[0].s.problems[0], /USD/);
});
test('the printed total is checked, and the month and card are read from the text', async () => {
  const text = sum => `פירוט לכרטיס 9876\nמועד חיוב: 02/11/2026\nתאריך,תיאור,סכום בש"ח\n03/10/2026,א,10\n04/10/2026,ב,-3\n,סה"כ,${sum}\n`;
  const s = (await card(text(7))).statements[0].s;
  assert.deepEqual([s.period, s.card, s.matches, s.ask], ['2026-10', '9876', true, { month: false, card: false }]);
  assert.equal((await card(text(8))).statements[0].s.matches, false);
});
test('a month and card that are not told are asked for', async () => {
  const s = (await card('תאריך,בית עסק,סכום\n03/10/2026,א,10\n')).statements[0].s;
  assert.deepEqual([s.period, s.ask], ['2026-10', { month: true, card: true }]);
});
test('a header that is not understood asks for the columns; a broker file is sent to the investments', async () => {
  const csv = 'מתי,איפה,כמה\n03/10/2026,חנות,10\n04/10/2026,חנות ב,20\n', p = await card(csv);
  assert.equal(p.statements.length, 0);
  const done = await card(csv, 'x.csv', { [p.maps[0].t.form]: { date: 0, name: 1, charge: 2 } });
  assert.equal(done.statements[0].s.totals.regular, 3000);
  assert.match((await card('תאריך,פעולה,שם נייר,כמות,שער ביצוע,תמורה בשקלים\n03/10/2026,קניה,א,1,2,3\n')).bad[0].message, /קובץ של ברוקר/);
});
test('a pending Isracard charge in dollars is not counted as shekels', () => {
  const rows = [['פירוט עסקאות', null, 'ינואר 2027'], ['כרטיס - 1234'], ['עסקאות שטרם נקלטו'], ['תאריך רכישה', 'שם בית עסק', 'סכום עסקה', 'מטבע עסקה'], ['22.12.26', 'א', 5, '$'], ['22.12.26', 'ב', 7, '₪']];
  const s = I.statement([{ name: 'x', rows }]);
  assert.equal(s.totals.pending, 700);
  assert.match(s.problems[0], /\$/);
});

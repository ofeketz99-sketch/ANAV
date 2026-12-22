// The investments Excel export, checked against the old file (ANAV-OLD scripts/src/98-investments-export.js):
// the same sheets and columns, real dates and numbers, percents as fractions, and amounts in shekels/dollars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
import { portfolioSheets } from '../js/portfolio-export.js';
import { workbookParts, zipBytes, sheetXml } from '../js/xlsx.js';

const TODAY = '2026-11-25';
let n = 0;
const buy = (date, symbol, qty, price, fee = 7.5) => ({ id: 'b' + (++n), type: 'buy', date, symbol, qty, price, fee });
const sell = (date, symbol, qty, price, fee = 7.5) => ({ id: 's' + (++n), type: 'sell', date, symbol, qty, price, fee });
const deposit = (date, amount) => ({ id: 'd' + (++n), type: 'deposit', date, currency: 'ILS', amount });

const state = transactions => E.normalize({ transactions });
const sheetsOf = s => portfolioSheets(s, E.compute(s, {}, { today: TODAY }), TODAY);

test('the five sheets of the old export, in order, with its column headers', () => {
  const s = state([deposit('2026-01-01', 10000), buy('2026-02-02', 'ALFA', 100, 10), sell('2026-02-04', 'ALFA', 100, 9)]);
  const sheets = sheetsOf(s);
  assert.deepEqual(sheets.map(x => x.name), ['פעולות', 'עסקאות', 'אחזקות', 'שווי חשבון', 'סיכום']);
  assert.deepEqual(sheets[0].rows[0].slice(-4), ['רווח ממומש', 'רווח ממומש ₪', 'מזהה עסקה', 'הערה']);
  assert.equal(sheets[0].rows[0].length, 15);
  assert.deepEqual(sheets[3].rows[0], ['תאריך', 'שווי', 'הפקדה / משיכה', 'הפקדות נטו', 'רווח / הפסד', 'שינוי מהרישום הקודם']);
  assert.ok(sheets[4].rows.some(r => r[0] === 'ניירות שונים'));
  assert.ok(sheets.every(x => x.table));
});

test('a closed trade: real dates, the net in shekels, the sell carries its realized gain and trade id', () => {
  const s = state([buy('2026-02-02', 'ALFA', 100, 10), sell('2026-02-04', 'ALFA', 100, 9)]);
  const sheets = sheetsOf(s);
  const trade = sheets[1].rows[1];
  assert.equal(trade[0], 'ALFA');
  assert.equal(trade[1], 'סגורה');
  assert.deepEqual(trade[2], { d: '2026-02-02' });
  assert.deepEqual(trade[11], { n: -115 }); // −11500 agorot
  const sellRow = sheets[0].rows.find(r => r[1] === 'מכירה');
  assert.equal(typeof sellRow[11].n, 'number');
  assert.ok(sellRow[13]);
});

test('the average cost is in price units, not divided by 100 again', () => {
  const s = state([buy('2026-02-02', 'ALFA', 100, 10, 0)]);
  const holding = sheetsOf(s)[2].rows[1];
  assert.equal(holding[0], 'ALFA');
  assert.deepEqual(holding[4], { n: 10 });   // average cost 10 a share
  assert.deepEqual(holding[5], { n: 1000 }); // cost 1,000
});

test('type names are the old ones', () => {
  const s = state([deposit('2026-01-01', 1000), { id: 'f1', type: 'fx', date: '2026-01-02', from: 'ILS', amount: 1000, rate: 3.2 }]);
  const kinds = sheetsOf(s)[0].rows.slice(1).map(r => r[1]);
  assert.deepEqual(kinds, ['הפקדה', 'המרת מט״ח']);
});

test('typed cells: a date is a serial with the date style, a percent has the percent style, the header is bold', () => {
  const xml = sheetXml([['תאריך', 'תשואה', 'סכום'], [{ d: '2026-02-02' }, { p: 0.125 }, { n: 12.5 }]], { table: true });
  assert.match(xml, /<c r="A1" s="1" t="inlineStr">/);
  assert.match(xml, /<c r="A2" s="2"><v>46055<\/v><\/c>/);
  assert.match(xml, /<c r="B2" s="4"><v>0.125<\/v><\/c>/);
  assert.match(xml, /<c r="C2" s="3"><v>12.5<\/v><\/c>/);
  assert.match(xml, /state="frozen"/);
});

test('the file is a zip whose parts include the workbook and every sheet', () => {
  const s = state([buy('2026-02-02', 'ALFA', 100, 10)]);
  const parts = workbookParts(sheetsOf(s));
  const names = parts.map(p => p[0]);
  assert.ok(names.includes('xl/workbook.xml'));
  for (let i = 1; i <= 5; i++) assert.ok(names.includes(`xl/worksheets/sheet${i}.xml`));
  const bytes = zipBytes(parts);
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  assert.deepEqual([...bytes.slice(-22, -18)], [0x50, 0x4b, 0x05, 0x06]);
});

test('an empty portfolio still exports (headers only)', () => {
  const sheets = sheetsOf(state([]));
  assert.equal(sheets.length, 5);
  assert.equal(sheets[1].rows.length, 1);
});

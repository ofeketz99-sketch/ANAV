// The investments Excel export: the sheets, their headers, and a file that is a valid zip with the workbook parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
import { portfolioSheets } from '../js/portfolio-export.js';
import { workbookParts, zipBytes } from '../js/xlsx.js';

const TODAY = '2026-11-25';
let n = 0;
const buy = (date, symbol, qty, price, fee = 7.5) => ({ id: 'b' + (++n), type: 'buy', date, symbol, qty, price, fee });
const sell = (date, symbol, qty, price, fee = 7.5) => ({ id: 's' + (++n), type: 'sell', date, symbol, qty, price, fee });
const deposit = (date, amount) => ({ id: 'd' + (++n), type: 'deposit', date, currency: 'ILS', amount });

const state = transactions => E.normalize({ transactions });
const calc = s => E.compute(s, {}, { today: TODAY });

test('the export has the five sheets, in order, with their headers', () => {
  const s = state([deposit('2026-01-01', 10000), buy('2026-02-02', 'ALFA', 100, 10), sell('2026-02-04', 'ALFA', 100, 9)]);
  const sheets = portfolioSheets(s, calc(s));
  assert.deepEqual(sheets.map(x => x.name), ['פעולות', 'עסקאות', 'אחזקות', 'שווי חשבון', 'סיכום']);
  assert.equal(sheets[0].rows[0][0], 'תאריך');
  assert.equal(sheets[1].rows[0][0], 'נייר');
  assert.equal(sheets[4].rows[0][0], 'מדד');
});

test('a closed trade is written in shekels with its net, and the dates are dd/mm/yyyy', () => {
  const s = state([buy('2026-02-02', 'ALFA', 100, 10), sell('2026-02-04', 'ALFA', 100, 9)]);
  const sheets = portfolioSheets(s, calc(s));
  const trade = sheets[1].rows[1];
  assert.equal(trade[0], 'ALFA');
  assert.equal(trade[1], 'סגורה');
  assert.equal(trade[2], '02/02/2026');
  assert.equal(trade[11], -115); // net in shekels: −11500 agorot
});

test('the file is a zip whose parts include the workbook and every sheet', () => {
  const s = state([buy('2026-02-02', 'ALFA', 100, 10)]);
  const parts = workbookParts(portfolioSheets(s, calc(s)));
  const names = parts.map(p => p[0]);
  assert.ok(names.includes('xl/workbook.xml'));
  for (let i = 1; i <= 5; i++) assert.ok(names.includes(`xl/worksheets/sheet${i}.xml`));
  const bytes = zipBytes(parts);
  // Local file header signature PK\x03\x04 at the start, end-of-central-directory PK\x05\x06 at the end.
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  assert.deepEqual([...bytes.slice(-22, -18)], [0x50, 0x4b, 0x05, 0x06]);
});

test('an empty portfolio still exports (headers only, no crash)', () => {
  const s = state([]);
  const sheets = portfolioSheets(s, calc(s));
  assert.equal(sheets.length, 5);
  assert.equal(sheets[1].rows.length, 1);
});

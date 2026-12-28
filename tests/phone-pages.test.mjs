// Turning the pages with a finger, the list of modules in the page, and the reports of a company.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { nextReport, reportMarks, daysUntil } from '../js/reports.js';
import { handle, readNumbers, resetEventsCache } from '../netlify/functions/market.mjs';
import { block } from '../tools/preload.mjs';

test('a pull turns the page when it is long or quick, and the list ends at its ends', async () => {
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });   // motion.js asks the browser when it is read
  const { turnOf, beside, wayOf } = await import('../js/swipe.js');
  assert.equal(turnOf(150, 900, 400), 1); assert.equal(turnOf(-150, 900, 400), -1);
  assert.equal(turnOf(60, 900, 400), 0); assert.equal(turnOf(60, 100, 400), 1); assert.equal(turnOf(20, 10, 400), 0);
  const pages = ['#home', '#a', '#b'];
  assert.equal(beside(pages, '#home', 1), '#a'); assert.equal(beside(pages, '#home', -1), ''); assert.equal(beside(pages, '#b', 1), ''); assert.equal(beside(pages, '#x', 1), '');
  assert.equal(wayOf(pages, '#home', '#b'), 1); assert.equal(wayOf(pages, '#b', '#a'), -1); assert.equal(wayOf(pages, '#x', '#a'), 0);
});
test('the page lists every module, so that a phone asks for all of them at once', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r/g, '');
  assert.ok(html.includes(block()), 'run: node tools/preload.mjs');
});

const YEAR = ['2025-01-30', '2025-05-01', '2025-07-31', '2025-10-30', '2026-01-29', '2026-04-30', '2026-07-30', '2026-10-29'].map(date => ({ date, after: true }));
test('the next report is the one of a year ago, 52 weeks later; an old list says nothing', () => {
  assert.equal(nextReport(YEAR, '2026-12-28'), '2027-01-28');
  assert.equal(nextReport(YEAR.slice(0, 7), '2026-10-20'), '2026-10-29');
  assert.equal(nextReport(YEAR, '2027-02-01'), '2027-02-01', 'late: any day now');
  assert.equal(nextReport(YEAR.slice(0, 3), '2026-12-28'), ''); assert.equal(nextReport([], '2026-12-28'), '');
  assert.equal(daysUntil('2027-01-28', '2026-12-28'), 31);
});
test('a report after the close is answered on the next day', () => {
  const bars = [['2026-10-28', 1, 1, 1, 100], ['2026-10-29', 1, 1, 1, 101], ['2026-10-30', 1, 1, 1, 111.1]];
  const [late] = reportMarks([{ date: '2026-10-29', after: true }], bars), [early] = reportMarks([{ date: '2026-10-29', after: false }], bars);
  assert.equal(late.at, 1); assert.equal(late.move.toFixed(1), '10.0'); assert.equal(early.move.toFixed(1), '1.0');
  assert.deepEqual(reportMarks([{ date: '2025-10-29', after: true }, { date: '2026-11-29', after: true }], bars), []);
});
test('the server gives the days of results alone, and a paper it does not know has none', async () => {
  resetEventsCache();
  const recent = { form: ['8-K', '8-K', '10-Q', '8-K'], filingDate: ['2026-10-29', '2026-09-01', '2026-10-30', '2026-07-30'], acceptanceDateTime: ['2026-10-29T20:30:00.000Z', '2026-09-01T12:00:00.000Z', '2026-10-30T12:00:00.000Z', '2026-07-30T11:00:00.000Z'], items: ['2.02,9.01', '5.02', '', '2.02'] };
  const asked = [], net = async u => { asked.push(String(u)); return new Response(String(u).includes('company_tickers') ? '' : String(u).includes('ticker.txt') ? 'zzz\t77\nbrk-b\t1067983' : JSON.stringify({ filings: { recent, files: [] } })); };
  const get = async q => (await handle(new Request('https://x.test/api/market?reports=' + q), {}, net, Date.parse('2026-12-28T12:00:00Z'))).json();
  assert.deepEqual((await get('AAPL')).reports, [{ date: '2026-07-30', after: false }, { date: '2026-10-29', after: true }]);
  assert.ok(!asked.some(u => u.includes('ticker')), 'a big company is known here');
  assert.equal((await get('ZZZ')).reports.length, 2); assert.deepEqual((await get('NOPE')).reports, []); assert.deepEqual((await get('TEVA:TASE')).reports, []);
  assert.equal(readNumbers('{"0":{"cik_str":1996810,"ticker":"GEV","title":"x"}}').get('GEV'), '1996810');
  assert.equal(readNumbers('aapl\t320193\nbad line here\n').get('AAPL'), '320193');
});

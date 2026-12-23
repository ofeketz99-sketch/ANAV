// A broker's list of movements: every number here is made up; only the layout is Meitav Trade's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
import { ExcelImport as X } from '../js/excel-import.js';
import { planTrades, learnedFrom } from '../js/trade-import.js';
import { kindOf, tickerIn, securityOf } from '../js/broker-activity.js';
import { tickerOfName } from '../js/security-names.js';

const sheet = (rows, name = 'Data') => ({ name, rows: rows.map((r, i) => ({ n: i + 1, cells: r.map(v => ({ v })) })) });
const HEAD = ['', 'יתרה שקלית', 'תמורה בשקלים', 'תמורה במט״ח', 'עמלת פעולה', 'מטבע', 'שער ביצוע', 'כמות', 'פעולה', 'תאריך', 'שם נייר'];
// Newest first, as the site gives it.
const MOVES = [
  ['', 1118.35, 9.3, 0, 0, '₪', 0, 0, 'עמלה מזומן בשח', '12/03/2026', 'החזר ע.מינימום, 900'],
  ['', 1109.05, 0, 0, 0, '₪', 100, 55.5, 'משיכה', '11/03/2026', 'מס עתידי, 9992985'],
  ['', 1109.05, 1095.35, 0, 4.65, '₪', 5500, 20, 'מכירה רצף', '10/03/2026', 'קרן לדוגמה, 1111111'],
  ['', 13.7, 0, -0.5, 0, '$', 3.6, 0.5, 'משיכת מס חול מטח', '09/03/2026', 'מסח/   AAA US, 99028'],
  ['', 13.7, 0, 2, 0, '$', 3.6, 2, 'הפקדה דיבידנד מטח', '09/03/2026', 'דיב/   AAA US, 99028'],
  ['', 13.7, 0, 112.55, 7.5, '$', 12, 10, 'מכירה חול מטח', '08/03/2026', 'AAA US, 5550001'],
  ['', 13.7, 0, -108.76, 7.5, '$', 10.12, 10, 'קניה חול מטח', '05/03/2026', 'AAA US, 5550001'],
  ['', 13.7, -1004.65, 0, 4.65, '₪', 5000, 20, 'קניה רצף', '04/03/2026', 'קרן לדוגמה, 1111111'],
  ['', 1018.35, -3981.65, 0, 0, '₪', 361.96, 1100, 'קניה שח', '03/03/2026', 'B USD/ILS 3.619, 99028'],
  ['', 5000, 5000, 0, 0, '₪', 0, 0, 'העברה מזומן בשח', '01/03/2026', '12-345-678, 900'],
];
const file = (rows = MOVES, name = 'moves.xlsx') => ({ name, sheets: [sheet([[], ['', 'טבלת תנועות'], [], HEAD, ...rows])] });
const empty = () => E.normalize(null), plan = (files, o, s = empty()) => planTrades(s, files, {}, o);
const after = (r, s = empty()) => E.normalize(X.merge(s, r).state);

test('a whole list: every row has a meaning and the cash ends as in the file', () => {
  const r = plan([file()]), s = r.sheets[0], c = E.compute(after(r), {}, {});
  assert.equal(s.kind, 'activity');
  assert.deepEqual(X.counts(s), { new: 9, dup: 0, error: 0, conflict: 0, skip: 1 });
  assert.equal(c.cash.ILS, 111835);
  assert.equal(c.cash.USD, 110000 - 10876 + 11255 + 200 - 50);
  assert.equal(c.netDeposits.ILS, 500000);
  assert.ok(s.notes.some(n => /תואמת למה שנקרא בכל השורות/.test(n)));
});
test('the price comes from the sum: agorot become shekels and the rounding is undone', () => {
  const tx = after(plan([file()])).transactions, of = (symbol, type) => tx.find(t => t.symbol === symbol && t.type === type);
  assert.equal(of('1111111', 'buy').price, 50);
  assert.equal(of('1111111', 'sell').price, 55);
  assert.equal(of('AAA', 'buy').price, 10.126);
  assert.equal(of('AAA', 'buy').fee, 7.5);
});
test('dollars bought are a conversion, and not a purchase of a security', () => {
  const fx = after(plan([file()])).transactions.filter(t => t.type === 'fx');
  assert.equal(fx.length, 1);
  assert.equal(fx[0].from, 'ILS');
  assert.ok(Math.abs(fx[0].amount / fx[0].rate - 1100) < 1e-9);
  const sold = after(plan([file([['', 361, 361, 0, 0, '₪', 361, 100, 'מכירה שח', '03/03/2026', 'S USD/ILS 3.61, 99028']])])).transactions[0];
  assert.deepEqual([sold.type, sold.from, sold.amount, sold.rate], ['fx', 'USD', 100, 3.61]);
});
test('a running balance that does not fit is told', () => {
  const rows = MOVES.map(r => [...r]);
  rows[7][1] = 20;
  assert.ok(plan([file(rows)]).sheets[0].notes.some(n => /לא מתאימה/.test(n)));
});
test('files that overlap, in any order, and the same file again, add nothing twice', () => {
  const both = plan([file(MOVES.slice(0, 7), 'late'), file(MOVES.slice(3), 'early')]);
  assert.equal(E.compute(after(both), {}, {}).cash.ILS, 111835);
  assert.equal(E.compute(after(both), {}, {}).issues.length, 0);
  assert.equal(X.counts(plan([file()], {}, after(both)).sheets[0]).new, 0);
});
test('a sale whose purchase is in an earlier file is an error alone, and fine with that file', () => {
  const late = plan([file(MOVES.slice(0, 6))]).sheets[0];
  assert.equal(late.rows.filter(r => r.oversell).length, 2);
  assert.equal(plan([file(MOVES.slice(0, 6), 'b'), file(MOVES.slice(6), 'a')]).sheets.flatMap(s => s.rows).filter(r => r.oversell).length, 0);
});
test('a name without a known ticker waits for one, and the answer is remembered by the number', () => {
  const rows = [['', 0, 0, -107.5, 7.5, '$', 10, 10, 'קניה חול מטח', '05/03/2026', 'Some Unknown Fund Trust, 7770001']];
  const asked = plan([file(rows)]);
  assert.equal(asked.sheets[0].rows[0].status, 'need');
  assert.equal(X.merge(empty(), asked).counts.transactions, 0);
  const told = plan([file(rows)], { answers: { 7770001: 'SUFT' } }), learned = learnedFrom(told);
  assert.equal(after(told).transactions[0].symbol, 'SUFT');
  assert.equal(plan([file(rows)], { learned }).securities[0].how, 'learned');
  // Another ticker does not make it another row.
  assert.equal(plan([file(rows)], { answers: { 7770001: 'OTHER' } }, after(told)).sheets[0].rows[0].status, 'dup');
});
test('a trade already typed in the log is not added again, and teaches the ticker', () => {
  const s = E.normalize({ transactions: [{ id: 'x', type: 'buy', date: '2026-03-05', symbol: 'MINE', qty: 10, price: 10, fee: 7.5 }], instruments: { MINE: { market: 'US' } } });
  const row = d => [['', 0, 0, -107.6, 7.5, '$', 10.01, 10, 'קניה חול מטח', d, 'Some Unknown Fund Trust, 7770001']];
  const same = plan([file(row('05/03/2026'))], {}, s);
  assert.equal(same.securities[0].symbol, 'MINE');
  assert.equal(same.sheets[0].rows[0].status, 'dup');
  const near = plan([file(row('07/03/2026'))], {}, s).sheets[0].rows[0];
  assert.equal(near.status, 'conflict');
  assert.equal(plan([file(row('07/03/2026'))], { forced: new Set([near.choice]) }, s).sheets[0].rows[0].status, 'new');
});
test('another broker: English headers, signed quantities, no action column', () => {
  const r = plan([{ name: 'ib.csv', sheets: [sheet([
    ['Trades', 'Header', 'DataDiscriminator', 'Asset Category', 'Currency', 'Symbol', 'Date/Time', 'Quantity', 'T. Price', 'C. Price', 'Proceeds', 'Comm/Fee'],
    ['Trades', 'Data', 'Order', 'Stocks', 'USD', 'AAA', '2026-01-05, 09:31:00', '100', '10.5', '10.6', '-1050', '-1'],
    ['Trades', 'Data', 'Order', 'Stocks', 'USD', 'AAA', '2026-02-05, 10:00:00', '-100', '12', '12', '1200', '-1'],
    ['Trades', 'SubTotal', '', 'Stocks', 'USD', 'AAA', '', '0', '', '', '150', '-2']])] }]);
  assert.deepEqual(after(r).transactions.map(t => [t.type, t.symbol, t.qty, t.price, t.fee]), [['buy', 'AAA', 100, 10.5, 1], ['sell', 'AAA', 100, 12, 1]]);
});
test('columns that are not understood are asked for, and the choice is enough to read the file', () => {
  const f = { name: 'x.csv', sheets: [sheet([['מתי', 'מה', 'איזה', 'כמה', 'בכמה', 'סוג כסף'], ['05/03/2026', 'קניה', 'AAA', 10, 10, '$'], ['06/03/2026', 'מכירה', 'AAA', 10, 11, '$']])] };
  const r = plan([f]);
  assert.equal(r.maps.length, 1);
  const done = plan([f], { maps: { [r.maps[0].t.form]: { date: 0, action: 1, name: 2, qty: 3, price: 4, currency: 5 } } });
  assert.equal(done.maps.length, 0);
  assert.equal(X.merge(empty(), done).counts.transactions, 2);
});
test('a card statement brought here is sent to the budget', () => {
  const r = plan([{ name: 'c', sheets: [sheet([['תאריך עסקה', 'שם בית העסק', 'סכום עסקה', 'סכום חיוב'], ['05/03/2026', 'חנות', 10, 10]])] }]);
  assert.match(r.sheets[0].notes[0], /הוצאות וחיובים/);
  assert.equal(r.maps.length, 0);
});
test('kinds of rows and names', () => {
  for (const [a, n, cash, want] of [['משיכת מס חול מטח', '', -1, 'tax'], ['משיכה', 'מגן מס', 0, 'books'], ['קניה שח', 'מס ששולם', -5, 'tax'], ['משיכה', 'לבנק', -5, 'cash'], ['הפקדה', 'מניה כלשהי', 0, 'move'], ['Buy', 'X', -1, 'buy'], ['Dividend', 'X', 1, 'dividend'], ['משהו', 'X', 1, '']]) assert.equal(kindOf(a, n, cash), want, a);
  assert.deepEqual(securityOf('Robinhood Markets, Inc, 123456'), { name: 'Robinhood Markets, Inc', number: '123456' });
  assert.equal(tickerIn('MICROSOFT(MSFT)'), 'MSFT');
  assert.equal(tickerIn('אמאזון AMZN'), 'AMZN');
  assert.equal(tickerIn('Some Company Inc'), '');
  assert.equal(tickerOfName('Robinhood Markets, Inc'), 'HOOD');
  assert.equal(tickerOfName('Nebius Group N.V.'), 'NBIS');
  assert.equal(tickerOfName('Direxion Shares Etf Trust'), '');
});
test('a fee that was given back adds cash; a fee still takes it', () => {
  const s = E.normalize({ transactions: [{ id: 'a', type: 'fee', date: '2026-01-01', currency: 'ILS', amount: 5 }, { id: 'b', type: 'fee', date: '2026-01-02', currency: 'ILS', amount: -9 }] });
  assert.equal(E.compute(s, {}, {}).cash.ILS, 400);
});

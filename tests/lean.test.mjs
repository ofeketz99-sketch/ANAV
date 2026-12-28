// The screens of the short site on a phone: what they say for a full month, an empty one, and a paper with or without a stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { leanHome, leanMonth, leanPerf, stopsOf, moved } from '../js/lean.js';
import { leanCalendar } from '../js/calendar-view.js';
import { leanHeight, atrPick } from '../js/position-view.js';
import { positionPlan } from '../js/position.js';

const text = html => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const ils = v => '₪' + Math.round(v / 100), cents = (v, cur) => (cur === 'USD' ? '$' : '₪') + Math.round(v / 100);
const month = { left: 214000, spent: 300000, due: 0, budget: 514000, daysLeft: 3, items: [] };
test('the home is one number, three actions, what is open and what is left of the month', () => {
  const html = leanHome({ value: 11646000, note: '', day: { ils: 62000 }, year: 11.4, coming: false, month, open: [{ symbol: 'NVDA', stop: 'סטופ 5% מתחת', value: 1124000, gain: -41200, cur: 'USD' }] }, { ils, cents }), t = text(html);
  for (const part of ['₪116460', '+₪620', '+11.4%', 'NVDA', 'סטופ 5% מתחת', '−$412', 'נשאר החודש', '₪2140']) assert.ok(t.includes(part), part);
  assert.equal(html.match(/data-act=/g).length, 3);
});
test('the home without any data, without a price, and over the budget', () => {
  const t = text(leanHome({ value: null, note: 'עדיין אין פעולות.', day: null, year: null, coming: false, month: { ...month, budget: 0 }, open: [] }, { ils, cents }));
  for (const part of ['עדיין אין פעולות', 'אין כרגע אחזקות', 'הוצאת החודש', '₪3000']) assert.ok(t.includes(part), part);
  const over = text(leanHome({ value: null, note: '', day: null, year: null, coming: false, month: { ...month, left: -5000 }, open: [{ symbol: '<b>', stop: '', value: null, gain: null, cur: 'ILS' }] }, { ils, cents }));
  assert.ok(over.includes('מעל התקציב החודש') && over.includes('₪50') && over.includes('חסר מחיר') && over.includes('&#60;b&#62;'));
});
test('the month: the largest categories, the rest together, and the last five that were written', () => {
  const items = Array.from({ length: 8 }, (_, i) => ({ cat: 'c' + i, v: (i + 1) * 1000 })), html = leanMonth({ ...month, items }, items, { money: ils, nameOf: c => c, line: x => `<li>${x.cat}</li>`, many: (n, a, f) => (n === 1 ? a : f(n)) }), t = text(html);
  assert.ok(t.includes('מתוך ₪5140 · נשארו 3 ימים')); assert.ok(t.includes('כל השאר ₪30')); assert.ok(html.includes('width:58.4%'));
  assert.equal(html.split('quick-list')[1].match(/<li>/g).length, 5);
});
test('the performance without a return says why', () => {
  const s = { closed: 0, winRate: null, byCurrency: { USD: { net: 0, fees: 0 }, ILS: { net: 0, fees: 0 } } }, both = () => '₪0';
  assert.ok(text(leanPerf({ inv: null, idx: null, coming: false }, s, { both, chart: '' })).includes('אין השנה מספיק ערכים'));
  assert.ok(text(leanPerf({ inv: { twr: -2.6 }, idx: { pct: 12.6, cur: 'ILS' }, coming: false }, { ...s, closed: 24, winRate: 50 }, { both, chart: '' })).includes('−2.6%'));
});
test('the stop of a holding is said in its row', () => {
  const at = stopsOf({ rows: [{ symbol: 'A', stopPct: 5.4 }, { symbol: 'B', below: true, stopPct: -1 }], unknown: [{ symbol: 'C' }], noStop: [{ symbol: 'D' }] });
  assert.deepEqual([...at.values()], ['סטופ 5% מתחת', 'המחיר מתחת לסטופ', 'סטופ, בלי מחיר', 'בלי סטופ']);
  assert.equal(moved(null, String), '–');
});
test('the calendar is two weeks: ten weekdays, a closed day among them, and the next events', () => {
  const html = leanCalendar('2026-12-28'), t = text(html);
  assert.equal(html.split('השבועיים הקרובים')[1].match(/<li/g).length, 10);
  assert.ok(t.includes('סגור') && t.includes('דוח תעסוקה') && t.includes('בעוד 11 ימים'));
  assert.ok(text(leanCalendar('2027-12-30')).length > 0);
});
test('the chart of the position takes what the fields leave, within bounds', () => {
  assert.equal(leanHeight(600, true), 170); assert.equal(leanHeight(870, true), 180); assert.equal(leanHeight(1400, false), 338);
});
test('the size by ATR: offered for a paper with its days, pressed when it is the way, and says when the cap decides', () => {
  const s = { market: 'US', account: 3000, risk: 5, entry: 100, stopBy: 'atr', stopAtr: 2, atr: 5, target: 'rr', rr: 2, maxPos: 25, fee: 0, fx: 1, fractional: true };
  const at = o => { const x = { ...s, ...o }; return atrPick(x, { ...positionPlan(x), atr: x.atr }); };
  assert.ok(!at({ atr: 0 }).includes('data-atr')); assert.ok(at({ atr: 0 }).includes('data-parts'));
  assert.ok(/data-atr="2" aria-pressed="true"/.test(at({}))); assert.ok(!at({ stopBy: 'pct', stop: 10 }).includes('aria-pressed="true"'));
  const said = at({}).replace(/<[^>]+>/g, ''); assert.ok(said.includes('התקרה (25%) קובעת') && said.includes('סיכון של עד 2.5%'));
  assert.ok(!at({ risk: 1 }).includes('התקרה ('));
  const qty = atr => positionPlan({ ...s, risk: 1, atr }).qty; assert.ok(qty(5) > qty(8));   // a wilder paper gets a smaller position
});

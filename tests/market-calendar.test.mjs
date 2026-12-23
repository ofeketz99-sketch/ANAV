// Wall Street's calendar: the days that trade, what follows a day of buying, and the hours on Israel's clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLIDAYS, HALF_DAYS, EVENTS, KINDS, weekday, hoursOf, weekOf, afterBuying, israelTime, eventsIn } from '../js/market-calendar.js';
import { verdict, readView } from '../js/calendar-view.js';

test('the week of Christmas has four trading days, one of them short', () => {
  const w = weekOf('2026-12-21');
  assert.deepEqual([w.open, w.half, w.short], [4, 1, true]);
  assert.equal(weekOf('2027-01-04').short, false);
});
test('buying before Christmas: one short day, then three closed days', () => {
  const a = afterBuying('2026-12-23');
  assert.deepEqual([a.left, a.half, a.closed, a.back, a.sessions, a.hours], [1, 1, 3, '2026-12-28', 4, 23]);
  assert.match(verdict('2026-12-23')[0], /מקוצר אחד, ואז 3 ימים סגורים/);
  assert.match(verdict('2027-11-24')[0], /יום סגור אחד/);
  assert.match(verdict('2027-01-18')[0], /אין מסחר/);
});
test('holidays and short days fall on weekdays, and dated releases on trading days', () => {
  for (const d of [...Object.keys(HOLIDAYS), ...Object.keys(HALF_DAYS)]) assert.ok(weekday(d) % 6, d);
  for (const e of EVENTS) { assert.ok(KINDS[e.kind]); if (e.time) assert.ok(hoursOf(e.date), e.date + e.title); }
  assert.equal(EVENTS.filter(e => e.kind === 'cpi').length, 12);
  assert.ok(eventsIn('2027-01-01', '2027-12-31', ['cpi']).every(e => e.kind !== 'cpi'));
});
test('the hour follows both clocks, also in the weeks between their changes', () => {
  assert.equal(israelTime('2027-01-13', '08:30'), '15:30');
  assert.equal(israelTime('2027-03-17', '14:00'), '20:00');
  assert.equal(israelTime('2027-06-09', '14:00'), '21:00');
  assert.equal(israelTime('2027-11-05', '08:30'), '14:30');
});
test('saved choices are read safely', () => {
  assert.deepEqual(readView('{bad'), { mode: 'weeks', only: false, off: [] });
  assert.deepEqual(readView('{"mode":"year","off":["cpi","x"]}'), { mode: 'year', only: false, off: ['cpi'] });
});

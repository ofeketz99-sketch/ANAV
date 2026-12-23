// Wall Street's calendar: which days have trading, and the few dates that move the whole market (no company reports). Numbers
// and dates only; calendar-view.js draws them. The dates were collected on 23.12.2026 and are to be renewed towards the end of 2027.
const DAY = 864e5;
export const FIRST = '2026-12-21', LAST = '2027-12-31';
export const HOLIDAYS = {
  '2026-12-25': 'חג המולד', '2027-01-01': 'ראש השנה האזרחי', '2027-01-18': 'יום מרטין לותר קינג', '2027-02-15': 'יום הנשיאים', '2027-03-26': 'יום שישי הטוב',
  '2027-05-31': 'יום הזיכרון', '2027-06-18': 'ג׳ונטינת׳ (מוקדם ביום)', '2027-07-05': 'יום העצמאות (נדחה ביום)', '2027-09-06': 'יום העבודה', '2027-11-25': 'חג ההודיה', '2027-12-24': 'חג המולד (מוקדם ביום)',
};
/** Days that close at 13:00 New York time. */
export const HALF_DAYS = { '2026-12-24': 'ערב חג המולד', '2027-11-26': 'למחרת חג ההודיה' };
export const KINDS = { cpi: 'מדד המחירים (CPI)', pce: 'מדד PCE', rate: 'החלטת ריבית', jobs: 'דוח תעסוקה', gov: 'וושינגטון והפד' };

// time: New York. unsure: found only on sites that are not official.
const list = (kind, time, days, unsure = []) => days.split(' ').map(d => ({ date: d.length > 5 ? d : '2027-' + d, kind, time, title: KINDS[kind], unsure: unsure.includes(d) }));
const gov = (date, title, time = '', unsure = false) => ({ date, kind: 'gov', time, title, unsure });
export const EVENTS = [
  ...list('cpi', '08:30', '01-13 02-11 03-10 04-13 05-12 06-10 07-14 08-11 09-14 10-14 11-10 12-10'),
  ...list('pce', '08:30', '2026-12-23 01-28 02-25 03-31 04-29 05-27 06-25 07-29 08-25 09-30 10-28 11-24 12-22'),
  ...list('rate', '14:00', '01-27 03-17 04-28 06-09 07-28 09-15 11-17'),
  ...list('jobs', '08:30', '01-08 02-05 03-05 04-02 05-07 06-04 07-02 08-06 09-03 10-08 11-05 12-03', ['06-04', '07-02', '10-08']),
  gov('2027-01-03', 'סיום כהונת הקונגרס, חוק ה־Clarity פוקע'), gov('2027-02-24', 'עדות יו״ר הפד בקונגרס', '10:00', true), gov('2027-03-19', 'מועד אחרון למימון הממשלה, סכנת השבתה'),
  gov('2027-07-14', 'עדות יו״ר הפד בקונגרס', '10:00', true), gov('2027-10-27', 'ישיבת אסטרטגיה של הפד, בלי החלטת ריבית'),
].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

const ms = s => Date.parse(s + 'T12:00:00Z');
export const plus = (s, n) => new Date(ms(s) + n * DAY).toISOString().slice(0, 10);
export const weekday = s => new Date(ms(s)).getUTCDay();
export const monday = s => plus(s, -((weekday(s) + 6) % 7));
/** Hours of regular trading on a day: 6.5, 3.5 or 0. */
export const hoursOf = s => (weekday(s) % 6 === 0 || HOLIDAYS[s] ? 0 : HALF_DAYS[s] ? 3.5 : 6.5);
export const reasonOf = s => HOLIDAYS[s] || HALF_DAYS[s] || '';
export const eventsIn = (from, to, off = []) => EVENTS.filter(e => e.date >= from && e.date <= to && !off.includes(e.kind));

/** A trading week: its five days, how many of them trade, how many are short. */
export function weekOf(mon) {
  const days = [0, 1, 2, 3, 4].map(i => plus(mon, i)), open = days.filter(hoursOf).length, half = days.filter(d => HALF_DAYS[d]).length;
  return { days, open, half, short: open < 5 || half > 0 };
}
/** What follows a day of buying: trading days left before the next stop, how long the stop is, and when trading is back. */
export function afterBuying(day) {
  let d = plus(day, 1), left = 0, half = 0, closed = 0;
  for (; hoursOf(d); d = plus(d, 1)) { left++; if (HALF_DAYS[d]) half++; }
  for (; !hoursOf(d); d = plus(d, 1)) closed++;
  const week = [1, 2, 3, 4, 5, 6, 7].map(i => plus(day, i));
  return { open: hoursOf(day) > 0, left, half, closed, back: d, sessions: week.filter(hoursOf).length, hours: week.reduce((s, x) => s + hoursOf(x), 0) };
}
const clock = (at, timeZone) => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
/** A New York hour of a day, on Israel's clock. The two countries change their clocks on different dates, so it is worked out per day. */
export function israelTime(date, time) {
  const guess = Date.parse(`${date}T${time}:00Z`) + 5 * 36e5;
  return clock(guess + (Number(time.slice(0, 2)) - Number(clock(guess, 'America/New_York').slice(0, 2))) * 36e5, 'Asia/Jerusalem');
}

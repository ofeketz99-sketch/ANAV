// When a company reported its results, and when it is expected to do so next: the marks "!" on the chart of the position calculator.
// The past is from the SEC (/api/market?reports=), which has companies that report as American ones do. Nobody publishes the next date there,
// so it is worked out from the same quarter a year before, and is always called an estimate.
const DAY = 864e5, day = t => new Date(t).toISOString().slice(0, 10), time = d => Date.parse(d + 'T00:00:00Z');

/** The next report after `today`: the first of last year's reports whose date, 52 weeks later, has not come yet. '' when there is no telling. */
export function nextReport(reports, today) {
  const last = reports.at(-1)?.date;
  if (!last || time(today) - time(last) > 200 * DAY) return '';   // no report for two quarters: the list is not kept up any more
  for (const r of reports) {
    const next = time(r.date) + 364 * DAY;
    // A report that already came a little early or late is not expected again.
    if (next >= time(today) - 7 * DAY && next - time(last) > 45 * DAY) return day(Math.max(next, time(today)));
  }
  return '';
}
/** The reports on the days that are drawn: [{ at, date, after, move }]. at: the place of the day in the list; move: what the price did in
 *  answer, in percent: on that day, or on the next one when it came after the close. */
export function reportMarks(reports, bars) {
  return (reports || []).map(r => {
    const at = bars.findIndex(b => b[0] >= r.date);
    if (at < 0 || r.date < bars[0][0]) return null;
    const answer = r.after && bars[at][0] === r.date ? at + 1 : at, was = bars[answer - 1]?.[4], is = bars[answer]?.[4];
    return { at, date: r.date, after: r.after, move: was > 0 && is > 0 ? 100 * (is / was - 1) : null };
  }).filter(Boolean);
}
export const daysUntil = (date, today) => Math.round((time(date) - time(today)) / DAY);

const known = new Map(), RETRY = 60e3;
/** The reports of an American paper, asked for once: { reports, next }, or null while they are not here. came() runs when they arrive. */
export function reportsOf(symbol, market, came = () => {}, today = day(Date.now())) {
  if (!symbol || market !== 'US') return null;
  const got = known.get(symbol);
  if (got) return got.reports ? got : null;
  known.set(symbol, {});
  (async () => {
    try {
      const r = await fetch('/api/market?reports=' + encodeURIComponent(symbol));
      if (!r.ok) throw new Error(String(r.status));
      const list = ((await r.json()).reports || []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x?.date || '')).map(x => ({ date: x.date, after: x.after === true }));
      known.set(symbol, { reports: list, next: nextReport(list, today) });
      came();
    } catch (_) { setTimeout(() => known.delete(symbol), RETRY); }
  })();
  return null;
}

// How the entries went from the first to the last: the win rate, the sum and the average after each one, the falls on the way,
// the months, and each strategy by itself. Beside them stand the same entries sold at their target, and random ones like them. Pure.
import { entered, entryR, randomR, study, roundsOf } from './training-plans.js';

export const LATELY = 20, SURE = 10;   // the last entries that are set against those before them; and how many a range needs
const mean = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null), sum = l => l.reduce((a, b) => a + b, 0);
export const inOrder = rounds => rounds.filter(entered).toSorted((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
/** R as a percent of the money put in: how far the first stop stood from the price that was paid. */
const pctOf = r => 100 * Math.abs(r.entry - r.stop) / (r.out.fill || r.entry);
/** A range that holds the real average in about 19 of 20 cases, or null when there are too few. */
function range(l) {
  if (l.length < SURE) return null;
  const m = mean(l), e = 1.96 * Math.sqrt(l.reduce((s, x) => s + (x - m) ** 2, 0) / (l.length - 1) / l.length);
  return [m - e, m + e];
}
/** The same for a win rate (Wilson), which also holds for a few entries. */
export function winRange(won, n) {
  if (!n) return null;
  const z = 1.96, p = won / n, d = 1 + z * z / n, c = p + z * z / (2 * n), e = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - e) / d, (c + e) / d];
}
/** The part of the entries that must gain so that nothing is lost, by the average gain and loss. */
const needOf = l => { const w = mean(l.filter(x => x > 0)), b = mean(l.filter(x => x <= 0)); return w === null || b === null ? null : b === 0 ? 0 : -b / (w - b); };
/** The deepest fall from a top, the fall from the last top, and the most losses in a row. */
export function falls(l) {
  let run = 0, top = 0, deep = 0, row = 0, most = 0;
  for (const x of l) { run += x; top = Math.max(top, run); deep = Math.max(deep, top - run); row = x <= 0 ? row + 1 : 0; most = Math.max(most, row); }
  return { deep, now: top - run, streak: most };
}
/** unit: 'R' or 'pct'. points[i] is how things stood after entry i + 1. */
export function progress(rounds, unit = 'R') {
  const list = inOrder(rounds), k = r => (unit === 'pct' ? pctOf(r) : 1), v = list.map(r => r.out.r * k(r)), fixed = list.map(r => entryR(r) * k(r)), random = list.map(r => randomR(r) * k(r));
  let a = 0, b = 0, c = 0, won = 0, sq = 0;
  const points = list.map((r, i) => {
    const n = i + 1, last = v.slice(Math.max(0, n - LATELY), n);
    a += v[i]; b += fixed[i]; c += random[i]; sq += v[i] ** 2; won += v[i] > 0;
    const avg = a / n, e = n < SURE ? null : 1.96 * Math.sqrt(Math.max(0, sq / n - avg * avg) / (n - 1));
    return { r, v: v[i], sum: a, fixed: b, random: c, avg, randomAvg: c / n, lo: e === null ? null : avg - e, hi: e === null ? null : avg + e, win: won / n, lately: n < LATELY ? null : last.filter(x => x > 0).length / LATELY };
  });
  const gains = v.filter(x => x > 0), losses = v.filter(x => x <= 0), lost = -sum(losses);
  return {
    n: list.length, points, won: gains.length, win: list.length ? gains.length / list.length : null, winRange: winRange(gains.length, list.length), need: needOf(v),
    sum: a, avg: mean(v), range: range(v), avgWin: mean(gains), avgLoss: mean(losses), factor: lost > 0 ? sum(gains) / lost : null, ...falls(v),
    managed: list.some(r => r.managed && Number.isFinite(r.out.fixed)), lately: list.length >= LATELY + SURE ? { now: v.slice(-LATELY), before: v.slice(0, -LATELY) } : null,
  };
}
/** The calendar months in which decisions were made, the newest first. */
export function months(rounds, unit = 'R') {
  const by = new Map();
  for (const r of inOrder(rounds)) { const d = new Date(r.at), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; by.set(key, [...(by.get(key) || []), r]); }
  return [...by].map(([month, l]) => { const p = progress(l, unit); return { month, n: p.n, win: p.win, avg: p.avg, sum: p.sum, edge: study(l).edge }; }).reverse();
}
/** How often each size of a result came, in R. */
export const SIZES = [[-1.05, '< −1R'], [0, '−1R–0'], [1, '0–1R'], [2, '1–2R'], [3, '2–3R'], [Infinity, '> 3R']];
export const spread = rounds => { const l = inOrder(rounds).map(r => r.out.r); return SIZES.map(([to, name], i) => ({ name, gain: i > 1, n: l.filter(x => x <= to && (!i || x > SIZES[i - 1][0])).length })); };

export const LASTS = { early: 'עוד מוקדם', both: 'בשני החצאים', first: 'רק בהתחלה', late: 'רק לאחרונה', none: 'באף חצי' };
/** Whether a strategy did better than random entries in its first half and again in its second: a thing that works keeps on working. */
export const overTime = (plan, rounds) => ({ plan, ...halves(roundsOf(plan, rounds)) });
/** The entries that are in the row of no strategy, so that the rows add up to all of them: { none: no strategy was chosen, before: a strategy by its earlier rules }. */
export function outside(plans, rounds) {
  const rest = inOrder(rounds).filter(r => !plans.some(p => r.idea?.id === p.id && r.idea.v === p.v));
  return { none: halves(rest.filter(r => !r.idea)), before: halves(rest.filter(r => r.idea)) };
}
function halves(rounds) {
  const l = inOrder(rounds), half = Math.floor(l.length / 2), a = study(l.slice(0, half)), b = study(l.slice(half)), all = progress(l);
  const lasts = half < SURE ? 'early' : a.edge > 0 ? (b.edge > 0 ? 'both' : 'first') : b.edge > 0 ? 'late' : 'none';
  return { n: l.length, win: all.win, sum: all.sum, avg: all.avg, points: all.points, study: study(l), first: a.edge, second: b.edge, lasts };
}

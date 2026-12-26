// A position that is managed while it is held: the target is a place to decide at and not a sale, and only the stop is an order.
// The days go by until something calls for a decision; what was decided there is kept, and the same days with the same decisions
// always give the same result. No page, no network and no storage.
import { closes, sma } from './indicators.js';
import { play, holdOf } from './training.js';

const NEAR = 0.9, QUIET = 10;      // how much of the way to the target is close to it; days between two stops at the average
const cut = (v, d = 3) => Number(v.toFixed(d));
export const DOES = ['hold', 'half', 'close'];
export const AFTER_ENTRY = ['unfilled', 'void'];

/** Whether the entry went the plan's way by as much as was risked before it reached the stop: true, false, or null when neither came. */
export function cleanEntry(plan, days, { start, fill }) {
  const { side, stop } = plan, goal = fill + side * Math.abs(plan.entry - stop);
  for (let i = start; i < days.length; i++) {
    const [, open, high, low, close] = days[i], inside = i === start && Math.abs(open - fill) > 0.001;
    if (((side > 0 ? low : high) - stop) * side <= 0) return false;
    if (((inside ? close : side > 0 ? high : low) - goal) * side >= 0) return true;
  }
  return null;
}
/** Plays a managed position. acts: [{ i, do: 'hold' | 'half' | 'close', stop?, target? }], i: the day, after the decision day, at whose close it was decided.
 *  Gives { over: false, at, alerts, start, fill } where a decision is needed ('target', 'near', 'drop', 'average'), or { over: true, out }.
 *  out is as of play(), and also clean (the entry), held (R of the same entry held to the end) and fixed (R of a sale at the target).
 *  acts null: nobody decides, and the position is held to its stop or its last day. */
export function manage(plan, f, acts = []) {
  const days = f.bars.slice(f.at + 1, f.at + 1 + holdOf(plan)), first = play(plan, days);
  if (AFTER_ENTRY.includes(first.kind)) return { over: true, out: first };
  const { side } = plan, { start, fill } = first, risk = Math.abs(plan.entry - plan.stop), r = price => (price - fill) * side / risk;
  const v = closes(f.bars.slice(0, f.at + 1 + days.length)), avg = sma(v, 50), beyond = k => (v[k] - avg[k]) * side;
  let { stop, target } = plan, half = null, best = 0, worst = 0, near = null, reached = null, fell = null, quiet = -Infinity;
  const end = (kind, at, price) => {
    const out = { kind, start, at, fill, exit: cut(price, 4), r: cut(half === null ? r(price) : (r(half) + r(price)) / 2), best: cut(best), worst: cut(worst) };
    return { over: true, out: acts ? { ...out, clean: cleanEntry(plan, days, first), held: manage(plan, f, null).out.r, fixed: first.r } : out };
  };
  for (let i = start; i < days.length; i++) {
    const [, open, high, low, close] = days[i], inside = i === start && Math.abs(open - fill) > 0.001;
    const against = side > 0 ? low : high, along = inside ? close : side > 0 ? high : low;
    if (i > start && (open - stop) * side <= 0) { worst = Math.min(worst, r(open)); return end('stop', i, open); }
    if ((against - stop) * side <= 0) { worst = Math.min(worst, r(stop)); return end('stop', i, stop); }
    worst = Math.min(worst, r(against));
    best = Math.max(best, r(along));
    if (i === days.length - 1) return end('time', i, close);
    if (!acts) continue;
    // Each thing stops the days once: a target until it is moved, a fall until there is a new high, and the average not again right away.
    const alerts = [], k = f.at + 1 + i;
    if (reached !== target && (along - target) * side >= 0) { alerts.push('target'); reached = near = target; }
    else if (near !== target && (along - plan.entry - NEAR * (target - plan.entry)) * side >= 0) { alerts.push('near'); near = target; }
    if (best >= 1 && fell !== best && best - r(close) >= 1) { alerts.push('drop'); fell = best; }
    if (i > start && i - quiet >= QUIET && avg[k - 1] !== null && beyond(k - 1) > 0 && beyond(k) < 0) alerts.push('average');
    if (alerts.length) quiet = i;
    const act = acts.find(a => a.i === i);
    if (!act) { if (alerts.length) return { over: false, at: i, alerts, start, fill }; continue; }
    if (act.do === 'close') return end('left', i, close);
    if (act.do === 'half' && half === null) half = close;
    if (Number.isFinite(act.stop)) stop = act.stop;
    if (Number.isFinite(act.target)) target = act.target;
  }
}
/** The stop and the target after the decisions made so far. */
export const levels = (plan, acts) => acts.reduce((p, a) => ({ ...p, ...(Number.isFinite(a.stop) ? { stop: a.stop } : {}), ...(Number.isFinite(a.target) ? { target: a.target } : {}) }), { ...plan });
/** What is wrong with moved lines, or ''. was: the lines before · price: the last close. A stop only comes closer, so that a loss never grows. */
export function moveError(p, was, price) {
  const up = p.side > 0;
  if (![p.stop, p.target].every(v => Number.isFinite(v) && v > 0)) return 'צריך סטופ ויעד.';
  if ((p.stop - was.stop) * p.side < -0.005) return 'את הסטופ אפשר רק לקרב למחיר, לא להרחיק.';
  if (p.stop !== was.stop && (price - p.stop) * p.side <= 0) return `הסטופ צריך להיות ${up ? 'מתחת למחיר' : 'מעל המחיר'} של היום.`;
  if (p.target !== was.target && (p.target - price) * p.side <= 0) return `היעד צריך להיות ${up ? 'מעל המחיר' : 'מתחת למחיר'} של היום.`;
  return '';
}
/** The entries and the management of managed rounds, apart: how many entries were good, how much of the best gain was kept, and
 *  what the decisions added for a position, against holding to the end and against a sale at the target. */
export function manageStats(rounds) {
  const l = rounds.filter(r => r.managed && r.act === 'enter' && !AFTER_ENTRY.includes(r.out.kind)), mean = x => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null), up = l.filter(r => r.out.best >= 1);
  return {
    n: l.length, good: l.filter(r => r.out.clean === true).length, bad: l.filter(r => r.out.clean === false).length,
    up: up.length, kept: mean(up.map(r => Math.max(0, Math.min(1, r.out.r / r.out.best)))),
    held: mean(l.map(r => r.out.r - r.out.held)), fixed: mean(l.map(r => r.out.r - r.out.fixed)),
  };
}
/** The saved part of an open managed position, or null when it is not whole. */
export function goodPosition(p) {
  if (!p || typeof p !== 'object' || ![1, -1].includes(p.side) || ![p.entry, p.stop, p.target].every(v => Number.isFinite(v) && v > 0) || !Number.isInteger(p.hold) || !Number.isInteger(p.shown) || p.shown < 0 || p.shown > p.hold) return null;
  return { side: p.side, entry: p.entry, stop: p.stop, target: p.target, hold: p.hold, shown: p.shown, tags: (Array.isArray(p.tags) ? p.tags : []).filter(t => typeof t === 'string'), note: String(p.note || ''), acts: goodActs(p.acts) };
}
export const goodActs = l => (Array.isArray(l) ? l : []).filter(a => a && Number.isInteger(a.i) && a.i >= 0 && DOES.includes(a.do) && [a.stop, a.target].every(v => v === undefined || Number.isFinite(v)));

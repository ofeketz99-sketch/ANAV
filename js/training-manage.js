// A position that is managed while it is held: the target is a place to decide at and not a sale, and only the stop is an order.
// The days go by until something calls for a decision; what was decided there is kept, and the same days with the same decisions
// always give the same result. No page, no network and no storage.
import { closes, sma, atr } from './indicators.js';
import { play, holdOf, yieldSum, FAR, STAKE } from './training.js';
import { goodIdea } from './training-plans.js';

const NEAR = 0.9, QUIET = 20, HELD = 10;      // how much of the way to the target is close to it; days between two stops at the average; closes on its good side before a break counts
// A fall is worth a stop when a third of the best gain is gone, and at least 1R; again only after a new high that is clearly higher.
const fallOf = best => Math.max(1, best / 3), CLEAR = 0.5;
const cut = (v, d = 3) => Number(v.toFixed(d));
export const DOES = ['hold', 'sell', 'buy', 'close', 'half'];   // half: a sale of a half, as it was kept before there were parts
export const PARTS = [0.3, 0.5, 1], MOST_HELD = 4;               // parts of what is held now; the most that can be held, in times of the first size
const partOf = a => (a.do === 'half' ? 0.5 : a.part);

/** What is held after the decisions, each at the close of its day: { qty (1 is the first size), avg, banked, at(price) }. at: the whole
 *  result in R if all of what is left was sold at that price. */
export function book(plan, f, acts, fill) {
  const risk = Math.abs(plan.entry - plan.stop), b = { qty: 1, avg: fill, banked: 0, at: p => b.banked + b.qty * (p - b.avg) * plan.side / risk };
  for (const a of acts) trade(b, a, f.bars[f.at + 1 + a.i][4], plan.side, risk);
  return b;
}
function trade(b, a, price, side, risk) {
  if (a.do === 'sell' || a.do === 'half') { const q = b.qty * partOf(a); b.banked += q * (price - b.avg) * side / risk; b.qty -= q; }
  else if (a.do === 'buy' && canBuy(b, a.part)) { const q = b.qty * a.part; b.avg = (b.avg * b.qty + price * q) / (b.qty + q); b.qty += q; }
}
export const canBuy = (b, part) => b.qty * (1 + part) <= MOST_HELD + 1e-9;

// ── The money that was put in, and whether the stop stood where it was first set ──
const buys = r => (r.acts || []).some(a => a.do === 'buy'), follows = r => (r.acts || []).some(a => a.trail), moves1 = r => (r.acts || []).some(a => Number.isFinite(a.stop) && a.stop !== r.stop);
/** What only the prices can tell of a position, to be kept with its result: { put?, moved? }. put: all that was bought, in times of the first
 *  stake. moved: whether a stop that follows really left its first place. What the decisions tell by themselves is not here. */
export function traced(plan, f, acts, fill) {
  const r = { stop: plan.stop, acts }, out = {};
  if (buys(r)) {
    const b = book(plan, f, [], fill), risk = Math.abs(plan.entry - plan.stop);
    out.put = 1;
    for (const a of acts) { const was = b.qty, price = f.bars[f.at + 1 + a.i][4]; trade(b, a, price, plan.side, risk); if (b.qty > was) out.put += (b.qty - was) * price / fill; }
    out.put = cut(out.put, 4);
  }
  if (follows(r) && !moves1(r)) out.moved = manage(plan, f, acts, false, () => []).moves.length > 0;
  return out;
}
/** All that was put into an entry in times of the first stake, and whether its stop was moved; null while it waits for the prices. */
export const putOf = r => (buys(r) ? r.out.put ?? null : 1), movedOf = r => moves1(r) || (follows(r) ? r.out.moved ?? null : false);
export const untraced = r => canTrail(r) && (putOf(r) === null || movedOf(r) === null);
const each = (rounds, of) => { const v = rounds.filter(r => r.act === 'enter' && !AFTER_ENTRY.includes(r.out.kind)).map(of); return v.includes(null) ? null : v; };
/** All the money that was put into the entries, additions too, and the result as a part of it: { put, pct }. null when nothing was bought, or while it is not known. */
export function onPut(rounds) {
  const v = each(rounds, putOf), put = v?.length ? STAKE * v.reduce((a, b) => a + b, 0) : null;
  return put && { put, pct: 100 * yieldSum(rounds).usd / put };
}
/** How many entries ended with a loss at the stop they were entered with, before it was moved; null while it is not known. */
export const firstStops = rounds => each(rounds, r => (r.out.kind !== 'stop' || r.out.r >= 0 ? false : movedOf(r) === null ? null : !movedOf(r)))?.filter(Boolean).length ?? null;
/** The lines as they stood along the way: [{ from: the bar it starts at, stop, target, avg }]. moves: where the stop stood, as manage() gives them. */
export function path(plan, f, acts, { start, fill }, moves = []) {
  const out = [{ from: f.at + 1 + start, stop: plan.stop, target: plan.target, avg: fill }];
  for (const i of [...new Set([...acts, ...moves].map(x => x.i))].sort((a, b) => a - b)) {
    const l = acts.filter(a => a.i <= i);
    out.push({ from: f.at + 2 + i, stop: moves.length ? stopAt(plan, moves, i + 1) : levels(plan, l).stop, target: levels(plan, l).target, avg: book(plan, f, l, fill).avg });
  }
  return out;
}
/** Where the stop stands once so many days have gone by. */
export const stopAt = (plan, moves, shown) => moves.findLast(m => m.i < shown)?.stop ?? plan.stop;

// ── A stop that follows the price ──
export const TRAILS = { r1: '1R', r2: '2R', atr: 'ATR×3', ma: 'SMA 20' };
/** Where a following stop would stand at the close of day i: behind the furthest price since the entry, or at the average of 20 days.
 *  It is only a place: whoever uses it moves the stop closer, and never back. null when it cannot stand there today. */
export function trailAt(kind, plan, f, i, { start, fill }) {
  const { side } = plan, k = f.at + 1 + i, risk = Math.abs(plan.entry - plan.stop), seen = f.bars.slice(0, k + 1), days = f.bars.slice(f.at + 1 + start, k + 1), close = f.bars[k][4];
  if (!TRAILS[kind] || i < start) return null;
  // What a price did on the day it was bought, before it was bought, is unknown, so only that day's close counts.
  const far = days.reduce((m, b, n) => { const v = n === 0 && Math.abs(b[1] - fill) > 0.001 ? b[4] : side > 0 ? b[2] : b[3]; return side > 0 ? Math.max(m, v) : Math.min(m, v); }, fill);
  const v = kind === 'ma' ? sma(closes(seen.slice(-20)), 20).at(-1) : far - side * (kind === 'atr' ? 3 * atr(seen.slice(-120)).at(-1) : (kind === 'r2' ? 2 : 1) * risk);
  return Number.isFinite(v) && v > 0 && (close - v) * side > 0 ? cut(v, 2) : null;
}
/** The target after one that was reached: as far again as the first one was from the entry, as a part of the price of now, so that after a big
 *  move it is not touched every day. It is always at least half of that way ahead of the price. */
export function nextTarget(plan, target, price) {
  const step = Math.abs(plan.target - plan.entry) * price / plan.entry;
  let t = target;
  do t += plan.side * step; while ((t - price) * plan.side < step / 2);
  return Number((t > price / 10 ? t : price / 2).toFixed(2));
}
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
/** Plays a managed position. acts: [{ i, do: 'hold' | 'sell' | 'buy' | 'close', part?, stop?, target? }], i: the day, after the decision day, at whose close it was decided.
 *  Gives { over: false, at, alerts, start, fill } where a decision is needed ('target', 'near', 'drop', 'average'), or { over: true, out }.
 *  out is as of play(), and also peak and low (the most and the least the whole position showed, with its sales and purchases), clean (the entry), held (R of the same entry held to the end) and fixed (R of a sale at the target).
 *  An act may also carry trail: a kind of TRAILS, or 0 to stop following. The last day of the plan is a question too ('time'), and a position that is held on goes to the end of the prices.
 *  moves: [{ i, stop }], the stop from the day after i. out.wide: when the stop was moved away, { n: how many times, r: the result had it stayed }.
 *  acts null: nobody decides, and the position is held to its stop or the last day of the plan. firm: the same decisions, with a stop that never moves away.
 *  ask(i, alerts): which of the things that happened on day i stop the days; all of them when it is not given. */
export function manage(plan, f, acts = [], firm = false, ask = (_, alerts) => alerts) {
  const days = f.bars.slice(f.at + 1), limit = Math.min(holdOf(plan), days.length) - 1, first = play(plan, days), moves = [];
  if (AFTER_ENTRY.includes(first.kind)) return { over: true, out: first, moves };
  const { side } = plan, { start, fill } = first, risk = Math.abs(plan.entry - plan.stop), r = price => (price - fill) * side / risk;
  const v = closes(f.bars.slice(0, f.at + 1 + days.length)), avg = sma(v, 50), beyond = k => (v[k] - avg[k]) * side;
  const b = book(plan, f, [], fill);
  let { stop, target } = plan, trail = 0, wide = 0, best = 0, peak = 0, trough = 0, worst = 0, near = null, reached = null, fell = null, quiet = -Infinity;
  const end = (kind, at, price) => {
    const out = { kind, start, at, fill, exit: cut(price, 4), r: cut(b.at(price)), best: cut(best), peak: cut(Math.max(peak, b.at(price))), low: cut(Math.min(trough, b.at(price))), worst: cut(worst) };
    if (!acts || firm) return { over: true, out, moves };
    return { over: true, moves, out: { ...out, clean: cleanEntry(plan, days.slice(0, limit + 1), first), held: manage(plan, f, null).out.r, fixed: first.r, ...(wide ? { wide: { n: wide, r: manage(plan, f, acts, true).out.r } } : {}) } };
  };
  for (let i = start; i < days.length; i++) {
    const [, open, high, low, close] = days[i], inside = i === start && Math.abs(open - fill) > 0.001;
    const against = side > 0 ? low : high, along = inside ? close : side > 0 ? high : low;
    if (i > start && (open - stop) * side <= 0) { worst = Math.min(worst, r(open)); return end('stop', i, open); }
    if ((against - stop) * side <= 0) { worst = Math.min(worst, r(stop)); return end('stop', i, stop); }
    worst = Math.min(worst, r(against));
    trough = Math.min(trough, b.at(against));
    best = Math.max(best, r(along));
    peak = Math.max(peak, b.at(along));
    if (i === days.length - 1 || !acts && i === limit) return end(i > limit ? 'data' : 'time', i, close);
    if (!acts) continue;
    // Each thing stops the days once: a target until it is moved, a fall until there is a new high, and the average not again right away.
    const alerts = [], k = f.at + 1 + i;
    if (reached !== target && (along - target) * side >= 0) { alerts.push('target'); reached = near = target; }
    else if (near !== target && (along - plan.entry - NEAR * (target - plan.entry)) * side >= 0) { alerts.push('near'); near = target; }
    // It waits for its turn: a fall that came right after a decision asks a few days later, if it is still there.
    const fallen = best >= 1 && (fell === null || best >= fell + CLEAR) && best - r(close) >= fallOf(best);
    if (fallen) alerts.push('drop');
    // The average is a trend that breaks: only after a gain, and after days in a row on its good side.
    if (best >= 1 && i - quiet >= QUIET && beyond(k) < 0 && Array.from({ length: HELD }, (_, n) => k - 1 - n).every(n => avg[n] !== null && beyond(n) > 0)) { alerts.push('average'); quiet = i; }
    if (i === limit) alerts.unshift('time');
    const act = acts.find(a => a.i === i), was = stop;
    if (act && fallen) fell = best;
    if (act?.do === 'close') return end('left', i, close);
    if (act) {
      trade(b, act, close, side, risk);
      if (Number.isFinite(act.stop)) { const back = (act.stop - stop) * side < -0.005; if (back) wide++; if (!back || !firm) stop = act.stop; }
      if (Number.isFinite(act.target)) target = act.target;
      if (act.trail !== undefined) trail = act.trail;
    }
    const to = trail ? trailAt(trail, plan, f, i, first) : null;
    if (to !== null && (to - stop) * side > 0) stop = to;
    if (stop !== was) moves.push({ i, stop });
    const on = act || firm ? [] : ask(i, alerts);
    if (on.length) return { over: false, at: i, alerts: on, start, fill, moves };
  }
}
export const ALWAYS = ['target', 'time'];   // these stop the days also when the other events do not
const EVENTS = [...ALWAYS, 'drop', 'average'], REST = 5;   // REST: days after a decision in which an event does not ask again
/** Which of the things of a day are worth a stop. stops: 'events', or anything else for only what always stops; since: days from the last decision. */
export const worth = (alerts, stops, since) => alerts.filter(k => (stops === 'events' && since >= REST ? EVENTS : ALWAYS).includes(k));
/** Where the days stop next, counted in days shown: { until, beat }. beat: the stop of the pace the user chose, so many days after the
 *  entry, the last decision, or the day the pace was changed (since); null without one. An event, or the end, may come before it. */
export function nextStop(sim, acts, shown, every, since = 0) {
  const start = sim.over ? sim.out.start : sim.start, end = (sim.over ? sim.out.at : sim.at) + 1;
  if (!every || start < 0) return { until: end, beat: null };
  const beat = Math.max(shown, Math.max(start + 1, since, (acts.at(-1)?.i ?? -1) + 1) + every);
  return { until: Math.min(end, beat), beat };
}
/** The stop and the target after the decisions made so far. */
export const levels = (plan, acts) => acts.reduce((p, a) => ({ ...p, ...(Number.isFinite(a.stop) ? { stop: a.stop } : {}), ...(Number.isFinite(a.target) ? { target: a.target } : {}) }), { ...plan });
export const trailOf = acts => acts.findLast(a => a.trail !== undefined)?.trail || 0;
/** What is wrong with moved lines, or ''. was: the lines before · price: the last close. A stop only comes closer, unless it was opened on purpose (loose). */
export function moveError(p, was, price, loose = false) {
  const up = p.side > 0;
  if (![p.stop, p.target].every(v => Number.isFinite(v) && v > 0)) return 'צריך סטופ ויעד.';
  if (!loose && (p.stop - was.stop) * p.side < -0.005) return 'הסטופ נעול להרחקה. אפשר לקרב אותו למחיר, או לפתוח את הנעילה.';
  if (p.stop !== was.stop && (price - p.stop) * p.side <= 0) return `הסטופ צריך להיות ${up ? 'מתחת למחיר' : 'מעל המחיר'} של היום.`;
  if (p.target !== was.target && (p.target - price) * p.side <= 0) return `היעד צריך להיות ${up ? 'מעל המחיר' : 'מתחת למחיר'} של היום.`;
  return '';
}
/** What the same entry would have brought with a stop that follows from its first day and no other decision: { r1, r2, atr, ma } in R, or null
 *  when nothing was bought. It is held to the end of the planned time, or to the day the position really ended (at) when that was later. */
export function trailed(plan, f, at = 0) {
  const days = f.bars.slice(f.at + 1), first = play(plan, days);
  if (AFTER_ENTRY.includes(first.kind)) return null;
  const until = Math.max(Math.min(holdOf(plan), days.length) - 1, at), part = { ...f, bars: f.bars.slice(0, f.at + 2 + until) };
  return Object.fromEntries(Object.keys(TRAILS).map(k => [k, manage(plan, part, [{ i: first.start, do: 'hold', trail: k }], true).out.r]));
}
export const canTrail = r => !!r.managed && r.act === 'enter' && !AFTER_ENTRY.includes(r.out.kind);
/** The same over many positions, by each kind of stop, beside what was really done. Both sides are counted: the losses that would have ended
 *  with a gain (saved), and the gains that would have been smaller (cut). diff: what it adds or takes for a position, on average. */
export function trailStats(rounds) {
  const all = rounds.filter(canTrail), l = all.filter(r => r.out.trails), mean = x => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null), lost = l.filter(r => r.out.r < 0), won = l.filter(r => r.out.r > 0);
  const kinds = Object.keys(TRAILS).map(k => ({ k, avg: mean(l.map(r => r.out.trails[k])), diff: mean(l.map(r => r.out.trails[k] - r.out.r)), saved: lost.filter(r => r.out.trails[k] > 0).length, back: lost.filter(r => r.out.trails[k] > 0).reduce((s, r) => s + r.out.trails[k] - r.out.r, 0), cut: won.filter(r => r.out.trails[k] < r.out.r - 0.005).length }));
  return { all: all.length, n: l.length, lost: lost.length, won: won.length, own: mean(l.map(r => r.out.r)), kinds, best: l.length ? kinds.reduce((a, b) => (b.diff > a.diff ? b : a)) : null };
}
/** The entries and the management of managed rounds, apart: how many entries were good, how much of the best gain was kept, and
 *  what the decisions added for a position, against holding to the end and against a sale at the target. */
export function manageStats(rounds) {
  const l = rounds.filter(r => r.managed && r.act === 'enter' && !AFTER_ENTRY.includes(r.out.kind)), mean = x => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null), up = l.filter(r => r.out.best >= 1);
  return {
    n: l.length, good: l.filter(r => r.out.clean === true).length, bad: l.filter(r => r.out.clean === false).length,
    up: up.length, kept: mean(up.map(r => Math.max(0, Math.min(1, r.out.r / (r.out.peak || r.out.best))))),
    held: mean(l.map(r => r.out.r - r.out.held)), fixed: mean(l.map(r => r.out.r - r.out.fixed)),
    wide: l.filter(r => r.out.wide).length, cost: l.reduce((sum, r) => sum + (r.out.wide ? r.out.r - r.out.wide.r : 0), 0),   // how many had the stop moved away, and what it added or took in all
  };
}
/** The saved part of an open managed position, or null when it is not whole. */
export function goodPosition(p) {
  if (!p || typeof p !== 'object' || ![1, -1].includes(p.side) || ![p.entry, p.stop, p.target].every(v => Number.isFinite(v) && v > 0) || !Number.isInteger(p.hold) || !Number.isInteger(p.shown) || p.shown < 0 || p.shown > FAR) return null;
  const idea = goodIdea(p.idea);
  return { ...(idea ? { idea } : {}), side: p.side, entry: p.entry, stop: p.stop, target: p.target, hold: p.hold, shown: p.shown, tags: (Array.isArray(p.tags) ? p.tags : []).filter(t => typeof t === 'string'), note: String(p.note || ''), acts: goodActs(p.acts) };
}
export const goodActs = l => (Array.isArray(l) ? l : []).filter(a => a && Number.isInteger(a.i) && a.i >= 0 && DOES.includes(a.do) && (!['sell', 'buy'].includes(a.do) || PARTS.includes(a.part)) && [a.stop, a.target].every(v => v === undefined || Number.isFinite(v)) && (a.trail === undefined || a.trail === 0 || Object.hasOwn(TRAILS, a.trail)));

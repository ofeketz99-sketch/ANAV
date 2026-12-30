// The big gains and the big losses: what the chart looked like before them, how they went, and what they had in common that the other
// entries did not. What only the prices can tell is measured once and kept with the round (seen). No network and no storage.
import { atr } from './indicators.js';
import { entered } from './training-plans.js';
import { sectorOf, LEAST, FEW } from './training-insight.js';

export const BIG = { gain: 2, loss: -0.9 };   // in R. A full loss is a little over or under 1R, by the price it was really bought at
export const SHOWN = 6, LATER = 20;           // charts in a gallery; trading days that are looked at after the way out
const YEAR = 250, MONTH = 20, NEAR = 5, RAN = 3, WILD = 3, TIGHT = 1.5, LOOSE = 3, FAR_GOAL = 3;
const cut = (v, d = 2) => Number(v.toFixed(d));

/** What the prices tell of an entry. Before it: { high: % from the furthest price of the year on its side, ran: the move of the last month to
 *  its side in usual days, wild: a usual day in %, room: the first stop in usual days }. On its way: { up: the day it first reached +1R, or
 *  null, dip: the furthest it went against the entry until then (R) }, and back: whether +1R was reached within LATER days after the way out,
 *  null when there are not so many days. */
export function seenOf(r, f) {
  const { side } = r, past = f.bars.slice(0, f.at + 1), last = past.at(-1)[4], usual = atr(past).at(-1), risk = Math.abs(r.entry - r.stop), fill = r.out.fill || r.entry;
  const year = past.slice(-YEAR), edge = side > 0 ? Math.max(...year.map(b => b[2])) : Math.min(...year.map(b => b[3])), before = past.at(-1 - MONTH)[4];
  const days = f.bars.slice(f.at + 1), start = r.out.start ?? 0, end = r.out.at, R = p => (p - fill) * side / risk, along = b => R(side > 0 ? b[2] : b[3]), against = b => R(side > 0 ? b[3] : b[2]);
  let up = null, dip = 0;
  for (let i = start; i <= end && i < days.length && up === null; i++) {
    // On a day that it was bought in the middle of, what came before is unknown, so only the close counts for it.
    const inside = i === start && Math.abs(days[i][1] - fill) > 0.001;
    dip = Math.min(dip, inside ? R(days[i][4]) : against(days[i]));
    if ((inside ? R(days[i][4]) : along(days[i])) >= 1) up = i - start + 1;
  }
  const later = days.slice(end + 1, end + 1 + LATER);
  return { high: cut(Math.abs(edge - last) / edge * 100), ran: cut((last - before) * side / usual), wild: cut(usual / last * 100), room: cut(risk / usual), up, dip: cut(dip), back: later.some(b => along(b) >= 1) ? true : later.length < LATER ? null : false };
}

// ── What they had in common ──
const sign = re => r => { const x = r.why?.signs?.find(([t]) => re.test(t)); return x ? !!x[1] : null; }, seen = of => r => (r.seen ? of(r.seen) : null);
const TRAITS = [
  ['המניה במגמה ארוכה לכיוון שלך', sign(/^המחיר.*ממוצע 200$/)], ['המחיר מהצד הנכון של ממוצע 50', sign(/^המחיר.*ממוצע 50$/)], ['ממוצע 50 מול 200 תמך', sign(/^צלב/)],
  ['RSI תמך', sign(/^RSI/)], ['MACD תמך', sign(/MACD/)], ['Stoch RSI תמך', sign(/^Stoch RSI/)],
  [`עד ${NEAR}% מהשיא השנתי (בשורט: מהשפל)`, seen(x => x.high <= NEAR)], ['המחיר כבר רץ לכיוון שלך בחודש שלפני', seen(x => x.ran >= RAN)], ['המחיר זז נגד הכיוון שלך בחודש שלפני', seen(x => x.ran <= -RAN)],
  [`מניה תנודתית, ${WILD}% ומעלה ביום רגיל`, seen(x => x.wild >= WILD)], ['סטופ צמוד, פחות מ־1.5 ימים רגילים', seen(x => x.room < TIGHT)], ['סטופ רחוק, 3 ימים רגילים ומעלה', seen(x => x.room >= LOOSE)],
  [`יעד של ${FAR_GOAL}R ומעלה`, r => Math.abs(r.target - r.entry) / Math.abs(r.entry - r.stop) >= FAR_GOAL - 0.005], ['לונג', r => r.side > 0],
];
const share = l => (l.length ? l.filter(Boolean).length / l.length : null);
const GAP = 0.15, MOST = 8, COMMON = 0.7, SURE = 3;   // SURE: in standard errors; high, because the most different of some twenty traits is looked at
/** Each trait in the group beside the other entries: [{ name, a, b, n, m, gap, sure }], a and b the parts that had it, n and m how many were checked. */
function traits(group, rest, more) {
  return [...TRAITS, ...more].map(([name, has]) => {
    const x = group.map(has).filter(v => v !== null), y = rest.map(has).filter(v => v !== null), a = share(x), b = share(y);
    if (x.length < LEAST || y.length < LEAST) return null;
    const all = (a * x.length + b * y.length) / (x.length + y.length), se = Math.sqrt(all * (1 - all) * (1 / x.length + 1 / y.length));
    return { name, a, b, n: x.length, m: y.length, gap: a - b, sure: Math.min(x.length, y.length) >= FEW && se > 0 && Math.abs(a - b) > SURE * se };
  }).filter(Boolean);
}
const median = l => { const v = l.filter(Number.isFinite).sort((a, b) => a - b), k = v.length >> 1; return v.length ? (v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2) : null; };
/** How a set of entries went: medians and parts, each null when nothing was measured. */
export function wayOf(list) {
  const l = list.filter(r => r.seen), top = r => r.out.peak || r.out.best;
  return {
    n: l.length, up: median(l.map(r => r.seen.up)), dip: median(l.filter(r => r.seen.up !== null).map(r => r.seen.dip)), held: median(list.map(r => r.out.at - (r.out.start ?? 0) + 1)),
    kept: median(list.filter(r => r.out.best >= 1).map(r => Math.max(0, Math.min(1, r.out.r / top(r))))), best: median(list.map(r => r.out.best)),
    first: l.length ? l.filter(r => r.seen.up !== null).length : null, back: l.some(r => r.seen.back !== null) ? l.filter(r => r.seen.back).length : null, known: l.filter(r => r.seen.back !== null).length,
  };
}
/**
 * The big gains (way 1) or the big losses (way -1): { list, group, rest, differ, common, way, others, wait }.
 * list: the biggest, whatever their size, for the gallery. group: those past BIG, which are compared with the rest of the entries.
 * differ: the traits that set the group apart, the most different first. common: what most of the group had, and the others had as much.
 * wait: how many entries were not measured yet. on(date): the market, as in insight(). plans: the strategies.
 */
export function extremesOf(rounds, way, { on = null, plans = [] } = {}) {
  const all = rounds.filter(entered), big = r => (way > 0 ? r.out.r >= BIG.gain : r.out.r <= BIG.loss), group = all.filter(big), rest = all.filter(r => !big(r));
  const more = [
    ...(on ? [['השוק היה לכיוון שלך', r => { const m = on(r.date); return m ? (m === 'up') === (r.side > 0) : null; }]] : []),
    ...plans.map(p => [`אסטרטגיה: ${p.name}`, r => r.idea?.id === p.id]), ...(plans.length ? [['בלי אסטרטגיה', r => !r.idea]] : []),
    ...[...new Set(group.map(r => sectorOf(r.symbol)))].map(s => [`סקטור: ${s}`, r => sectorOf(r.symbol) === s]),
  ].filter(([, has]) => all.filter(r => has(r)).length >= LEAST);
  const t = traits(group, rest, more);
  return {
    list: all.filter(r => r.out.r * way > 0).sort((a, b) => (b.out.r - a.out.r) * way).slice(0, SHOWN), group, rest,
    differ: t.filter(x => Math.abs(x.gap) >= GAP).sort((a, b) => b.sure - a.sure || Math.abs(b.gap) - Math.abs(a.gap)).slice(0, MOST),
    common: t.filter(x => x.a >= COMMON && Math.abs(x.gap) < GAP).sort((a, b) => b.a - a.a).slice(0, 4), way: wayOf(group), others: wayOf(rest), wait: all.filter(r => !r.seen).length,
  };
}

// ── A small chart ──
const W = 240, H = 110, IN = 0.36;   // the entry stands at the same place in every chart
/** The way of an entry as a drawing: the days before it, the days it was held, and a little after, in one scale of time. */
export function thumb(r, f) {
  const start = f.at + 1 + (r.out.start ?? 0), end = f.at + 1 + r.out.at, on = Math.max(15, end - start), after = Math.round(on * 1.2), from = Math.max(0, start - Math.round(after * IN / (1 - IN))), to = Math.min(f.bars.length - 1, start + after);
  const fill = r.out.fill || r.entry, exit = r.out.exit ?? f.bars[end][4], v = f.bars.slice(from, to + 1).map(b => b[4]), lo = Math.min(...v, r.stop, fill, exit), hi = Math.max(...v, r.stop, fill, exit);
  const x = i => (W * (IN + (i - start) / after * (1 - IN))).toFixed(1), y = p => (6 + (H - 12) * (1 - (p - lo) / (hi - lo || 1))).toFixed(1);
  const line = (a, b, cls, first, last) => { const pts = []; for (let i = a; i <= b; i++) pts.push(`${x(i)} ${y(i === a && first !== undefined ? first : i === b && last !== undefined ? last : f.bars[i][4])}`); return pts.length > 1 ? `<polyline class="${cls}" points="${pts.join(' ')}"/>` : ''; };
  // One that was closed on the day it was bought has no days between: a line straight up or down.
  const held = end > start ? line(start, end, 'is-held', fill, exit) : `<line class="is-held" x1="${x(start)}" x2="${x(start)}" y1="${y(fill)}" y2="${y(exit)}"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="${r.out.r > 0 ? 'is-up' : 'is-down'}" aria-hidden="true"><line class="is-stop" x1="${x(start)}" x2="${W}" y1="${y(r.stop)}" y2="${y(r.stop)}"/><line class="is-entry" x1="${x(start)}" x2="${W}" y1="${y(fill)}" y2="${y(fill)}"/>
    ${line(from, start, 'is-before', undefined, fill)}${end < to ? line(end, to, 'is-after', exit) : ''}${held}<circle class="is-in" cx="${x(start)}" cy="${y(fill)}" r="4"/><circle class="is-out" cx="${x(end)}" cy="${y(exit)}" r="4"/></svg>`;
}

// The pattern test: five charts of different companies that look alike, in which the same purchase ended the same way, and the user says
// how. Here are the rules only: what a purchase became, which charts look alike, the choice of five, and what is kept. No page and no network.
import { atr, sma } from './indicators.js';
import { BEFORE, AFTER, firstPlan, play, frame } from './training.js';

export const FIVE = 5, VIEW = 90, SIZES = [5, 10, 20];   // charts in a question; days that are seen before the purchase, and compared
const PARTS = 30, STEP = 3, ALIKE = 0.8, CLOSE = 0.88, SPAN = 1.5, APART = 90, ERA = 730, TRIES = 80;   // points of a shape · days between two that are measured · the least and the wanted likeness · how different the height of two shapes may be · days between two that are not the same chart, and between two of the five, so that each is of another time in the market
const LIMIT = 60, DAY = 864e5, daysOf = d => Date.parse(d + 'T00:00:00Z') / DAY;

/** The patterns, by where the price stood on the day before the purchase: [name, what is seen in it]. */
export const KINDS = {
  high: ['מגמת עלייה, ליד השיא', 'ממוצע 50 מעל 200, והמחיר קרוב לשיא של שלושה חודשים'],
  dip: ['תיקון במגמת עלייה', 'ממוצע 50 מעל 200, והמחיר ירד מהשיא של שלושה חודשים'],
  back: ['התאוששות מעל ממוצע 200', 'המחיר חזר מעל ממוצע 200, וממוצע 50 עוד מתחתיו'],
  break: ['שבירה של ממוצע 200', 'המחיר ירד מתחת לממוצע 200, וממוצע 50 עוד מעליו'],
  bounce: ['עלייה במגמת ירידה', 'ממוצע 50 מתחת ל־200, והמחיר עלה מהשפל של שלושה חודשים'],
  low: ['מגמת ירידה, ליד השפל', 'ממוצע 50 מתחת ל־200, והמחיר קרוב לשפל של שלושה חודשים'],
};
const NEAR = 2;   // usual days from the edge of the last three months
export function kindOf({ last, s50, s200, high, low, usual }) {
  if (last > s200) return s50 <= s200 ? 'back' : high - last <= NEAR * usual ? 'high' : 'dip';
  return s50 >= s200 ? 'break' : last - low <= NEAR * usual ? 'low' : 'bounce';
}
/** The purchase of a chart, a long with the first plan of every test, and what became of it: { plan, out, won }. won is null when neither the target nor the stop was reached. */
export function tradeOf(f) {
  const plan = firstPlan(f), out = play(plan, f.bars.slice(f.at + 1));
  return { plan, out, won: out.kind === 'target' ? true : out.kind === 'stop' ? false : null };
}
/** The way the price went, without how high it was and how far it moved, so that two shapes can be laid over each other. */
export function shapeOf(closes) {
  const n = closes.length / PARTS, v = Array.from({ length: PARTS }, (_, k) => { let m = 0; for (let i = k * n; i < (k + 1) * n; i++) m += Math.log(closes[i]) / n; return m; });
  const avg = v.reduce((a, b) => a + b, 0) / PARTS, size = Math.sqrt(v.reduce((a, b) => a + (b - avg) ** 2, 0)) || 1;
  return v.map(x => (x - avg) / size);
}
/** How alike two shapes are: 1 the same, 0 nothing in common, -1 opposite. */
export const alike = (a, b) => { let m = 0; for (let i = 0; i < PARTS; i++) m += a[i] * b[i]; return m; };

/** Every third day of a company's prices on which a purchase was decided by its target or its stop: [{ symbol, date, kind, won, rise, shape, span }].
 *  rise: the 200 day average went up over the days that are seen, because it is drawn, and a chart in which it falls does not look like one in which it rises. */
export function scan(symbol, bars) {
  const usual = atr(bars), closes = bars.map(b => b[4]), m50 = sma(closes, 50), m200 = sma(closes, 200), out = [];
  let broken = -1;   // a day that moves by more than half is nearly always a broken price
  const breaks = closes.map((c, i) => (i && Math.abs(c / closes[i - 1] - 1) >= 0.5 ? broken = i : broken));
  for (let i = BEFORE - 1; i < bars.length - AFTER; i += STEP) {
    if (breaks[i + AFTER] > i - BEFORE + 1) continue;
    const k = 100 / closes[i], risk = Math.min(30, Math.max(0.5, 2 * usual[i] * k)) / k, stop = closes[i] - risk, target = closes[i] + 2 * risk, open = bars[i + 1][1];
    if (open <= stop || open >= target) continue;
    let won = null;
    for (let j = i + 1; j <= i + AFTER && won === null; j++) won = bars[j][3] <= stop && !(j > i + 1 && bars[j][1] >= target) ? false : bars[j][2] >= target ? true : null;
    if (won === null) continue;
    let high = -Infinity, low = Infinity;
    for (let j = i - 59; j <= i; j++) { high = Math.max(high, bars[j][2]); low = Math.min(low, bars[j][3]); }
    const seen = closes.slice(i - VIEW + 1, i + 1);
    out.push({ symbol, date: bars[i][0], kind: kindOf({ last: closes[i], s50: m50[i], s200: m200[i], high, low, usual: usual[i] }), won, rise: m200[i] >= m200[i - VIEW + 1], shape: shapeOf(seen), span: (Math.max(...seen) - Math.min(...seen)) / usual[i] });
  }
  return out;
}

const key = c => c.symbol + ' ' + c.date, any = (l, random) => l[Math.floor(random() * l.length)];
/**
 * Five charts that look alike and ended the same way: { won, kind, five: ['SYMBOL date'], like: [how many others looked like them, how many of those gained], alike }, or null.
 * pool: Map of a company's symbol to its days (scan). used: charts that were already shown, which do not come back.
 * chance: how likely a question of gains is (chanceOf). How it ended is drawn first, so that always giving one answer brings half.
 * Five whose look mostly ended the other way are passed over: the answer would be the exception, and the lesson of it wrong.
 */
export function pickFive(pool, { used = [], chance = 0.5, random = Math.random, check = () => true } = {}) {
  const was = new Map();
  for (const u of used) { const [symbol, date] = u.split(' '); was.set(symbol, [...(was.get(symbol) || []), daysOf(date)]); }
  const all = [...pool.values()].flat(), fresh = c => !was.get(c.symbol)?.some(d => Math.abs(d - daysOf(c.date)) < APART);
  for (const won of random() < chance ? [true, false] : [false, true]) {
    const mine = all.filter(c => c.won === won && fresh(c)), by = Object.groupBy(mine, c => c.kind), usual = Object.fromEntries(Object.keys(by).map(k => { const l = all.filter(c => c.kind === k); return [k, l.filter(c => c.won).length / l.length]; }));
    if (!mine.length) continue;
    let best = null;
    for (let n = 0; n < TRIES; n++) {
      const kind = any(Object.keys(by), random), first = any(by[kind], random), like = c => c.rise === first.rise && c.span < first.span * SPAN && c.span > first.span / SPAN ? alike(c.shape, first.shape) : -1;
      const five = [first];
      let least = 1;
      for (const [c, a] of by[kind].filter(c => c.symbol !== first.symbol).map(c => [c, like(c)]).filter(x => x[1] >= ALIKE).sort((a, b) => b[1] - a[1])) {
        if (five.some(x => x.symbol === c.symbol || Math.abs(daysOf(x.date) - daysOf(c.date)) < ERA)) continue;
        five.push(c);
        least = a;
        if (five.length === FIVE) break;
      }
      if (five.length < FIVE || best && least <= best.alike) continue;
      // What the others that look like them did: one of a company in a month, because days that follow each other are the same chart.
      const months = new Map();
      for (const c of all) if (c.kind === kind && !five.some(x => x.symbol === c.symbol && Math.abs(daysOf(x.date) - daysOf(c.date)) < APART) && like(c) >= ALIKE) { const m = c.symbol + c.date.slice(0, 7); if (!months.has(m)) months.set(m, c.won); }
      const others = [...months.values()], gained = others.filter(Boolean).length;
      if (others.length >= 10 && (won ? gained / others.length < usual[kind] : gained / others.length > usual[kind])) continue;
      if (!five.every(check)) continue;
      best = { won, kind, five: five.sort(() => random() - 0.5).map(key), like: [others.length, gained], alike: least };
      if (least >= CLOSE) break;
    }
    if (best) return best;
  }
  return null;
}
/** Whether a chart as it will be shown ends as it was measured. */
export const holds = (bars, c) => { const f = frame(bars, c.date); return !!f && tradeOf(f).won === c.won; };

// ── What is kept, and what it says ──
const CHART = /^[A-Z0-9.\-]{1,12} \d{4}-\d{2}-\d{2}$/, obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null), whole = v => Number.isInteger(v) && v >= 0;
const goodAsk = q => (obj(q) && typeof q.won === 'boolean' && Object.hasOwn(KINDS, q.kind) && Array.isArray(q.five) && q.five.length === FIVE && q.five.every(x => typeof x === 'string' && CHART.test(x))
  ? { won: q.won, kind: q.kind, five: [...q.five], like: Array.isArray(q.like) && whole(q.like[0]) && whole(q.like[1]) && q.like[1] <= q.like[0] ? [q.like[0], q.like[1]] : [0, 0] } : null);
const goodTest = t => (obj(t) && typeof t.id === 'string' && SIZES.includes(t.size) && Array.isArray(t.list) ? { id: t.id, at: String(t.at || ''), size: t.size, list: t.list.map(q => { const g = goodAsk(q); return g && typeof q.said === 'boolean' ? { ...g, said: q.said } : null; }).filter(Boolean).slice(0, t.size) } : null);
/** The saved part: { tests: finished, oldest first · open: the one that goes on, with the question that is on the screen, or null }. */
export function goodPatterns(v) {
  const o = obj(v) || {}, open = goodTest(o.open);
  return { tests: (Array.isArray(o.tests) ? o.tests : []).map(goodTest).filter(t => t?.list.length).slice(-LIMIT), open: open ? { ...open, now: goodAsk(o.open.now) } : null };
}
export const usedOf = p => [...p.tests.slice(-10), ...(p.open ? [p.open] : [])].flatMap(t => [...t.list, ...(t.now ? [t.now] : [])]).flatMap(q => q.five);
/** How likely the next question is one of gains: less after more of them among the last ten, so that they do not come in a row, and never certain, so that counting does not give the answer. */
export function chanceOf(p) {
  const l = [...p.tests.slice(-3), ...(p.open ? [p.open] : [])].flatMap(t => t.list).slice(-10), more = l.filter(q => q.won).length - l.filter(q => !q.won).length;
  return Math.max(0.1, Math.min(0.9, 0.5 - 0.15 * more));
}
export const SOME = 20;   // answers before a rate says something
/** What a list of answers shows: { n, right, gained, lost, kinds }, each part { n, right }. A guess is right half of the time. */
export function rightOf(list) {
  const count = l => ({ n: l.length, right: l.filter(q => q.said === q.won).length });
  return { ...count(list), gained: count(list.filter(q => q.won)), lost: count(list.filter(q => !q.won)), kinds: Object.keys(KINDS).map(kind => ({ kind, ...count(list.filter(q => q.kind === kind)) })).filter(k => k.n) };
}
/** Is a rate more than luck: two standard errors over a half, from SOME answers on. */
export const beyond = ({ n, right }) => n >= SOME && right / n - 0.5 > 1 / Math.sqrt(n);

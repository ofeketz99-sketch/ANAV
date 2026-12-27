// Position training: real daily candles of an unnamed company, cut at an unnamed day. The user plans a position or passes,
// and what followed is played. Here are the rules only: which chart, what became of the plan, whether a jump that nobody
// could see decided it, and the statistics. No page, no network and no storage.
import { closes, sma, rsi, stochRsi, macd, atr } from './indicators.js';
import { goodPosition, goodActs } from './training-manage.js';
import { goodPlans, goodIdea } from './training-plans.js';

export const BEFORE = 400, AFTER = 60;       // days a chart needs before the decision (a 200 day average and a view), and after it
export const HOLDS = [60, 120, 250], MOST = 250;   // trading days a position may be held, to choose from; a new chart has them all
export const FAR = 1000;                     // and the most days that are kept after the decision, for a position that is held on past its time
export const PACES = [2, 1, 0.5, 0.25, 0.1], STOPS = ['few', 'events', 5, 10, 20];   // seconds for a day that is played; and what stops a held position: only the target and the end of the time, also events, or every so many days
const ORDER_DAYS = 10;                       // how long an order away from the price waits
const LIMIT = 1000;                          // rounds kept
const round = (v, d = 2) => Number(v.toFixed(d));
const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10);
export const shiftDay = (d, n) => iso(Date.parse(d + 'T00:00:00Z') + n * DAY);

// ── Which chart ──
const STRETCH = 1800;                        // calendar days asked for, enough for BEFORE and MOST with room to choose a day
/** A company and a random stretch of its history: { paper, from, to }. recent: symbols to leave out. */
export function draw(papers, today, recent = [], random = Math.random) {
  const free = papers.filter(p => !recent.includes(p.symbol)), paper = (free.length ? free : papers)[Math.floor(random() * (free.length || papers.length))];
  // The first year of a paper is left out, and so are the years before 2003, whose prices are less reliable.
  const first = Date.parse(Math.max(2003, paper.since + 1) + '-01-01T00:00:00Z'), last = Date.parse(today + 'T00:00:00Z') - STRETCH * DAY;
  const from = first + Math.floor(random() * Math.max(1, (last - first) / DAY)) * DAY;
  return { paper, from: iso(from), to: iso(Math.min(from + STRETCH * DAY, Date.parse(today + 'T00:00:00Z') - DAY)) };
}
/** The day to decide on, as an index in the bars, or -1 when this stretch cannot serve. */
export function pickDay(bars, random = Math.random) {
  const room = bars.length - MOST - BEFORE;
  if (room < 1) return -1;
  for (let n = 0; n < 8; n++) {
    const at = BEFORE - 1 + Math.floor(random() * room), part = bars.slice(at - BEFORE + 1, at + MOST + 1);
    // A day that moves by more than half is nearly always a broken price, not a real day.
    if (part.every((b, i) => i === 0 || Math.abs(b[4] / part[i - 1][4] - 1) < 0.5) && part.some(b => b[2] > b[3])) return at;
  }
  return -1;
}
/** The chart around a day, with its close as 100: { bars, at } (at: the index of the decision day). null when days are missing.
 *  A chart of an old round may have fewer than MOST days after it, but never fewer than AFTER. */
export function frame(bars, date) {
  const i = bars.findIndex(b => b[0] === date);
  if (i < BEFORE - 1 || bars.length - 1 - i < AFTER) return null;
  const k = 100 / bars[i][4];
  return { bars: bars.slice(i - BEFORE + 1, i + FAR + 1).map(b => [b[0], ...b.slice(1).map(v => v * k)]), at: BEFORE - 1 };
}
/** The dates to ask for when a round is opened again. */
export const rangeOf = date => ({ from: shiftDay(date, -Math.ceil(BEFORE * 1.5) - 10), to: shiftDay(date, Math.ceil(FAR * 1.5) + 10) });

// ── The plan ──
export function firstPlan(f, side = 1) {
  const a = atr(f.bars.slice(0, f.at + 1)).at(-1) || 2, risk = Math.min(30, Math.max(0.5, 2 * a));
  return { side, entry: 100, stop: round(100 - side * risk), target: round(100 + side * 2 * risk) };
}
export const planError = p => {
  if (![p.entry, p.stop, p.target].every(v => Number.isFinite(v) && v > 0)) return 'צריך מחיר כניסה, סטופ ויעד.';
  if ((p.entry - p.stop) * p.side <= 0) return p.side > 0 ? 'בלונג הסטופ צריך להיות מתחת לכניסה.' : 'בשורט הסטופ צריך להיות מעל הכניסה.';
  if ((p.target - p.entry) * p.side <= 0) return p.side > 0 ? 'בלונג היעד צריך להיות מעל הכניסה.' : 'בשורט היעד צריך להיות מתחת לכניסה.';
  return '';
};
export const ratioOf = p => Math.abs(p.target - p.entry) / Math.abs(p.entry - p.stop);

// What became of the plan. An entry at the last close is bought at the next opening; any other price is an order that waits.
// R counts from the price really paid, against the risk that was planned. A day that touches both the stop and the target
// counts as a stop, because daily prices do not say which came first.
// days: bars after the decision; those past plan.hold (AFTER when it was not chosen) are not used. leave: index of a day at whose close the user left.
export const holdOf = p => p.hold || AFTER;
export function play(plan, after, leave = Infinity) {
  const days = after.slice(0, holdOf(plan));
  const { side, entry, stop, target } = plan, risk = Math.abs(entry - stop), atMarket = Math.abs(entry - 100) < 0.005;
  let fill = null, start = -1, best = 0, worst = 0;
  const r = price => (price - fill) * side / risk;
  const end = (kind, at, price) => ({ kind, start, at, fill: fill === null ? null : round(fill, 4), exit: price === null ? null : round(price, 4), r: fill === null ? 0 : round(r(price), 3), best: round(best, 3), worst: round(worst, 3) });
  for (let i = 0; i < days.length; i++) {
    const [, open, high, low, close] = days[i];
    let from = open, opened = false, inside = false;   // inside: bought during the day, so what the day did before is unknown
    if (fill === null) {
      if (atMarket) fill = open;
      else {
        const above = entry > (i ? days[i - 1][4] : 100);
        if (above ? open >= entry : open <= entry) fill = open;
        else if (above ? high >= entry : low <= entry) { fill = entry; from = entry; inside = true; }
        else if (i + 1 >= ORDER_DAYS) return end('unfilled', i, null);
        else continue;
      }
      if ((fill - stop) * side <= 0 || (target - fill) * side <= 0) { fill = null; return end('void', i, null); }
      start = i;
      opened = true;
    }
    if (!opened && (from - stop) * side <= 0) { worst = Math.min(worst, r(from)); return end('stop', i, from); }
    if (!opened && (from - target) * side >= 0) { best = Math.max(best, r(from)); return end('target', i, from); }
    const against = side > 0 ? low : high, along = inside ? close : side > 0 ? high : low;
    if ((against - stop) * side <= 0) { worst = Math.min(worst, r(stop)); return end('stop', i, stop); }
    worst = Math.min(worst, r(against));
    if ((along - target) * side >= 0) { best = Math.max(best, r(target)); return end('target', i, target); }
    best = Math.max(best, r(along));
    if (i >= leave) return end('left', i, close);
  }
  return fill === null ? end('unfilled', days.length - 1, null) : end('time', days.length - 1, days.at(-1)[4]);
}

// ── Could it be seen? ──
/** Days that moved from close to close by far more than this paper usually does: [{ i, date, move (%), size (in usual days) }]. */
export function jumps(f, until = AFTER) {
  const usual = (atr(f.bars.slice(0, f.at + 1)).at(-1) || 2) / 100, out = [];
  for (let i = 0; i <= Math.min(until, f.bars.length - f.at - 2); i++) {
    const b = f.bars[f.at + 1 + i], move = b[4] / f.bars[f.at + i][4] - 1;
    if (Math.abs(move) >= 2.5 * usual && Math.abs(move) >= 0.03) out.push({ i, date: b[0], move: round(move * 100, 1), size: round(Math.abs(move) / usual, 1) });
  }
  return out;
}
// The same days without the given ones: what comes after a removed day continues from the price before it.
export function without(f, list, count = AFTER) {
  let k = 1;
  const out = [];
  for (let i = 0; i < Math.min(count, f.bars.length - f.at - 1); i++) {
    const b = f.bars[f.at + 1 + i];
    if (list.includes(i)) k *= f.bars[f.at + i][4] / b[4];
    else out.push([b[0], ...b.slice(1).map(v => v * k)]);
  }
  return out;
}
// The MACD line is stretched when, as a part of the price, it is among the STRETCHED furthest days of the chart on its side. Stoch RSI
// is stretched at the lines drawn on its chart, 80 and 20.
const STRETCHED = 0.1;
function macdStretch(v, line) {
  const part = line.map((x, i) => (x === null ? null : x / v[i])).filter(x => x !== null), now = part.at(-1), to = Math.sign(now);
  return to && part.filter(x => x * to >= now * to).length <= STRETCHED * part.length ? to : 0;
}
// What the chart said on the day of the decision, for the side of the plan: [text, supports]. A move that goes on and is already
// stretched supports neither side.
export function signs(f, side) {
  const bars = f.bars.slice(0, f.at + 1), v = closes(bars), last = v.at(-1), s20 = sma(v, 20).at(-1), s50 = sma(v, 50).at(-1), s200 = sma(v, 200).at(-1);
  const x = rsi(v).at(-1), { line, hist: h } = macd(v), st = stochRsi(v), k = st.k.at(-1), up = side > 0, is = b => (up ? b : !b);
  const mUp = h.at(-1) > h.at(-2), mFar = macdStretch(v, line) === (mUp ? 1 : -1), kUp = k > st.d.at(-1), kFar = kUp ? k >= 80 : k <= 20;
  return [
    [last > s50 ? 'המחיר מעל ממוצע 50' : 'המחיר מתחת לממוצע 50', is(last > s50)],
    [s20 > s50 ? 'ממוצע 20 מעל ממוצע 50' : 'ממוצע 20 מתחת לממוצע 50', is(s20 > s50)],
    [last > s200 ? 'המחיר מעל ממוצע 200' : 'המחיר מתחת לממוצע 200', is(last > s200)],
    [s50 > s200 ? 'צלב זהב: ממוצע 50 מעל 200' : 'צלב מוות: ממוצע 50 מתחת ל־200', is(s50 > s200)],
    [`RSI ${Math.round(x)}`, up ? x >= 45 && x <= 70 : x >= 30 && x <= 55],
    [mFar ? `MACD מתוח ${mUp ? 'למעלה' : 'למטה'}` : mUp ? 'המומנטום ב־MACD מתחזק' : 'המומנטום ב־MACD נחלש', !mFar && is(mUp)],
    [kFar ? `Stoch RSI מתוח ${kUp ? 'למעלה' : 'למטה'} (${Math.round(k)})` : kUp ? 'Stoch RSI פונה למעלה' : 'Stoch RSI פונה למטה', !kFar && is(kUp)],
  ];
}
/** Did the signs clearly support the plan: two thirds of them. (Rounds that were judged before 27.12.2026 have six signs, now seven.) */
export const clearly = list => list.length > 0 && list.filter(x => x[1]).length * 3 >= list.length * 2;
// Is a short that was not taken a missed move? A choice of the user (settings.shortMiss); not, unless it was asked for.
let shortMiss = false;
export const setShortMiss = on => { shortMiss = on === true; }, countsShorts = () => shortMiss;
/** What a pass is checked against: the first plan, for the side that more of the signs supported (a long when they are even).
 *  When a short is no miss, always a long: that is the only thing that was given up. */
export function passPlan(f) {
  const n = side => signs(f, side).filter(x => x[1]).length;
  return firstPlan(f, shortMiss && n(-1) > n(1) ? -1 : 1);
}
// Days on which the whole market moved because of something in the news. Only days that are widely agreed on.
export const WORLD = {
  '2008-09-15': 'קריסת ליהמן ברדרס', '2008-09-29': 'הקונגרס דחה את תוכנית החילוץ של הבנקים', '2008-10-13': 'תוכניות חילוץ לבנקים בארה״ב ובאירופה',
  '2010-05-10': 'תוכנית החילוץ האירופית', '2011-08-08': 'הורדת דירוג האשראי של ארה״ב', '2015-08-24': 'ירידות חדות בסין', '2016-06-24': 'משאל הברקזיט',
  '2016-11-09': 'בחירת טראמפ לנשיא', '2020-02-24': 'התפשטות הקורונה מחוץ לסין', '2020-03-09': 'קורונה ומלחמת מחירי הנפט', '2020-03-12': 'קורונה: הכרזת מגפה והגבלות טיסה',
  '2020-03-13': 'הכרזת מצב חירום ותמריצים בארה״ב', '2020-03-16': 'קורונה: סגרים והורדת ריבית חירום', '2020-03-24': 'ציפייה לחבילת התמריצים בארה״ב', '2020-11-09': 'תוצאות החיסון של פייזר',
  '2022-02-24': 'הפלישה הרוסית לאוקראינה', '2022-11-10': 'אינפלציה נמוכה מהצפוי בארה״ב', '2024-08-05': 'ירידות חדות ביפן', '2024-11-06': 'בחירת טראמפ לנשיא',
  '2025-04-03': 'הכרזת המכסים של טראמפ', '2025-04-04': 'מכסים: תגובת סין', '2025-04-09': 'השהיית המכסים',
};
// The sections of a company's report to the SEC (form 8-K) that can move a price, most telling first.
const ITEMS = { '1.01': 'חתימה על הסכם מהותי', '2.01': 'השלמת רכישה או מכירה', '1.03': 'הליך חדלות פירעון', '2.02': 'פרסום תוצאות כספיות', '1.02': 'סיום הסכם מהותי', '5.01': 'שינוי שליטה', '4.02': 'תיקון דוחות קודמים', '2.05': 'תוכנית צמצום', '2.06': 'מחיקת ערך', '3.01': 'אזהרת מחיקה מהמסחר', '5.02': 'שינוי בהנהלה', '8.01': 'הודעת החברה', '7.01': 'הודעת החברה למשקיעים' };
const LATE = ['1.01', '1.02', '1.03', '2.01', '5.01', '5.02'];   // sections that companies announce first and file within four days
export const itemText = items => { const k = Object.keys(ITEMS).find(x => (items || []).includes(x)); return k ? ITEMS[k] : ''; };

/** Why a day jumped: { cause: 'market' | 'company' | 'unknown', text, filed }.
 *  spy: Map date → move of the S&P 500 in %, or null · events: the company's reports, or null when they could not be read. */
export function causeOf(jump, spy, events) {
  const m = spy?.get(jump.date), together = m !== undefined && Math.sign(m) === Math.sign(jump.move);
  if (together && (Math.abs(m) >= 2 || WORLD[jump.date] && Math.abs(m) >= 1)) return { cause: 'market', text: (WORLD[jump.date] ? WORLD[jump.date] + '. ' : '') + `כל השוק זז באותו יום (S&P 500 ${m > 0 ? '+' : '−'}${Math.abs(m).toFixed(1)}%)` };
  // A report reaches the price on its own day, or the next one when it came after the close.
  const near = (events || []).map(e => ({ ...e, text: itemText(e.items), gap: (Date.parse(e.date) - Date.parse(jump.date)) / DAY }))
    .filter(e => {
      const late = e.items.some(x => LATE.includes(x)) ? 4 : 0, monday = new Date(jump.date + 'T00:00:00Z').getUTCDay() === 1;
      return e.text && (e.after ? e.gap === -1 || monday && e.gap >= -3 && e.gap < 0 || late && e.gap >= 0 && e.gap <= late : e.gap >= 0 && e.gap <= late);
    })
    .sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap) || Object.keys(ITEMS).findIndex(k => a.items.includes(k)) - Object.keys(ITEMS).findIndex(k => b.items.includes(k)));
  if (near.length) return { cause: 'company', text: near[0].text, filed: near[0].date };
  return { cause: 'unknown', text: events ? 'לא נמצאה הודעה של החברה סביב היום הזה' : 'הדיווחים של החברה לא נטענו' };
}

export const VERDICTS = {
  right: 'ויתור נכון', small: 'מהלך קטן', luck: 'לא היה אפשר לדעת', missed: 'פספסת מהלך', unclear: 'מהלך שקשה לזהות',
};
/** The judgement of a round. For a pass: what the plan on the chart would have done, and whether a rise was one to be seen.
 *  For a position: whether the result turned on a jump. { verdict, luck, jump, cause, text, filed, signs, market } */
export function judge(f, r, spy = null, events = null) {
  const days = f.bars.slice(f.at + 1), out = r.out, list = jumps(f, out.at), side = r.side;
  const sum = (from, to) => { let m = 1; for (const b of f.bars.slice(from, to + 1)) m *= 1 + (spy.get(b[0]) || 0) / 100; return round((m - 1) * 100, 1); };
  const market = spy ? sum(f.at + 1, f.at + 1 + out.at) : null, said = signs(f, side), base = { market, signs: said.map(([t, ok]) => [t, ok ? 1 : 0]) };
  // The jumps that pushed the way the result went, and the same plan without them.
  const won = out.r > 0, pushed = list.filter(j => Math.sign(j.move) === side * (won ? 1 : -1)), top = pushed.toSorted((a, b) => b.size - a.size)[0];
  const calm = pushed.length && !(r.managed && r.act === 'enter') ? play({ ...r }, without(f, pushed.map(j => j.i), holdOf(r))) : out;
  const shown = top ? { jump: top, ...causeOf(top, spy, events) } : {};
  if (r.act === 'enter') return { ...base, ...shown, luck: !!top && !(r.managed && r.act === 'enter') && (won ? calm.r <= 0 : out.r < 0 && calm.r >= 0) };
  if (out.r <= 0) return { ...base, verdict: 'right' };
  if (out.r < 1) return { ...base, verdict: 'small' };
  if (top && calm.r < 1) return { ...base, ...shown, verdict: 'luck', luck: true };
  return { ...base, verdict: clearly(said) ? 'missed' : 'unclear' };
}
/** Was this pass on a good short, which the user does not count as a miss? What the user said of a pass by hand stands. */
export const spared = r => !shortMiss && r.act === 'pass' && r.side < 0 && !r.mine && ['missed', 'unclear'].includes(r.why?.verdict);
/** The verdict is worked out when it is asked for, so a change of the setting also holds for what was decided before it. */
export const verdictOf = r => r.mine || (spared(r) ? 'right' : r.why?.verdict) || null;

// ── Reasons ──
// Every reason to enter has its opposite, a reason to pass, and both are worded for the side: [to enter long, to pass on it, to enter short, to pass on it].
const REASONS = [
  ['מגמת עלייה', 'אין מגמה', 'מגמת ירידה', 'אין מגמה'],
  ['פריצה', 'אין פריצה', 'שבירה', 'אין שבירה'],
  ['צלב זהב', 'צלב מוות', 'צלב מוות', 'צלב זהב'],
  ['מחיר חזק', 'מחיר חלש', 'מחיר חלש', 'מחיר חזק'],
  ['תמיכה', 'התנגדות', 'התנגדות', 'תמיכה'],
  ['היפוך', 'אין היפוך', 'היפוך', 'אין היפוך'],
  ['תיקון', 'מתוח', 'קפיצה', 'מתוח'],
  ['יחס טוב', 'יחס חלש', 'יחס טוב', 'יחס חלש'],
];
// The names these reasons had before, so that the statistics count them as one. A list: for a long, and for a short.
const WERE = {
  'מגמה ברורה': ['מגמת עלייה', 'מגמת ירידה'], 'מגמת עלייה ברורה': 'מגמת עלייה', 'מגמת ירידה ברורה': 'מגמת ירידה', 'מגמה לא ברורה': 'אין מגמה', 'אין מגמת עלייה': 'אין מגמה', 'אין מגמת ירידה': 'אין מגמה',
  'פריצה למעלה': 'פריצה', 'שבירה למטה': 'שבירה', 'RSI תומך בעלייה': 'RSI בעד', 'RSI תומך בירידה': 'RSI בעד', 'RSI': 'RSI בעד', 'RSI נגד עלייה': 'RSI נגד', 'RSI נגד ירידה': 'RSI נגד',
  'פעולת מחיר חיובית': 'מחיר חזק', 'פעולת מחיר שלילית': 'מחיר חלש', 'פעולת מחיר': ['מחיר חזק', 'מחיר חלש'], 'הגעה לתמיכה': 'תמיכה', 'קרוב לתמיכה': 'תמיכה', 'הגעה להתנגדות': 'התנגדות', 'קרוב להתנגדות': 'התנגדות',
  'הימור על היפוך': 'היפוך', 'הימור על היפוך לעלייה': 'היפוך', 'הימור על היפוך לירידה': 'היפוך', 'אין סימני היפוך': 'אין היפוך', 'כניסה אחרי תיקון': 'תיקון', 'כניסה אחרי קפיצה': 'קפיצה',
  'מחיר מתוח': 'מתוח', 'המחיר עלה יותר מדי': 'מתוח', 'המחיר ירד יותר מדי': 'מתוח', 'יחס משתלם': 'יחס טוב', 'יחס לא משתלם': 'יחס חלש',
};
export const nowTags = (tags, side) => [...new Set(tags.map(t => (Object.hasOwn(WERE, t) ? [WERE[t]].flat().at(side > 0 ? 0 : -1) : t)))];
// One reason, "indicators", opens to these three. Each is kept as a reason of its own.
export const SIGNALS = ['RSI', 'Stoch RSI', 'MACD'], signalTag = (name, act) => `${name} ${act === 'enter' ? 'בעד' : 'נגד'}`;
export const whysOf = side => { const k = side > 0 ? 0 : 2, own = act => SIGNALS.map(n => signalTag(n, act)); return { enter: [...REASONS.map(r => r[k]), ...own('enter')], pass: [...REASONS.map(r => r[k + 1]), ...own('pass')] }; };
// Passing on a chart is not passing on a long or on a short, so its reasons are those of both sides together.
export const PASSES = ['אין מגמה', 'אין פריצה', 'אין היפוך', 'מתוח', 'יחס חלש', 'צלב מוות', 'צלב זהב', 'מחיר חלש', 'מחיר חזק', 'התנגדות', 'תמיכה', ...SIGNALS.map(n => signalTag(n, 'pass'))];
/** The reasons that were chosen, in the words of the other side. */
export const turnTags = (tags, from, to) => { const a = whysOf(from), b = whysOf(to); return tags.map(t => b.enter[a.enter.indexOf(t)] ?? b.pass[a.pass.indexOf(t)] ?? t); };

// ── Statistics ──
// Half of the points of a decision are for care and half for how it ended, so that neither a lucky risk nor a careful loss is all or
// nothing. A pass is always careful: one that saved a loss is worth 100, and one on a good move 50, because no money was lost.
/** Where most of the signs stood: 1 for the plan, -1 against it, 0 when they were even or are not known. The only place that says it, so that
 *  every count of "most signs against" is the same one. */
export const leanOf = r => { const l = r.why?.signs || []; return Math.sign(2 * l.filter(x => x[1]).length - l.length); };
/** What made an entry risky, by what was known when it was made: ['signs' | 'ratio' | 'wide']. */
export function risksOf(r) {
  if (r.act !== 'enter') return [];
  return [leanOf(r) < 0 && 'signs', ratioOf(r) < 0.995 && 'ratio', r.out.wide && 'wide'].filter(Boolean);
}
/** Did an entry succeed, for its points: a managed position when it went +1R before the stop, also if it was closed at a loss later; one
 *  without managing when it gained. null when nothing was bought, or when neither came. This is not the same as an entry that ended with a gain. */
export const hitOf = r => (['unfilled', 'void'].includes(r.out.kind) ? null : r.managed ? r.out.clean ?? null : r.out.r > 0);
/** The points of a decision: 100, 50 or 0, or null when it says nothing (no entry, a small move, bad luck, a move the chart did not show). */
export function pointsOf(r) {
  if (r.act === 'pass') return { right: 100, missed: 50 }[verdictOf(r)] ?? null;
  // A managed position is sold by the user's own decisions, so its entry is judged by itself: did it go the right way first.
  const won = hitOf(r);
  return won === null ? null : (risksOf(r).length ? 0 : 50) + (won && !r.why?.luck ? 50 : 0);
}
const mean = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
/** The average points of the entries and of the passes, apart: { enter, pass }, each { n, v } with n the decisions that got points, v null for none. */
export const careOf = rounds => Object.fromEntries(['enter', 'pass'].map(act => { const l = rounds.filter(r => r.act === act).map(pointsOf).filter(x => x !== null); return [act, { n: l.length, v: mean(l) }]; }));
/** The score of a set of decisions, or null: { score, care, results, weight, parts }. care: the average points of the decisions.
 *  results: what the entries brought, from three measures of 0 to 100 in which 50 is neither a gain nor a loss. A few entries prove
 *  little, so results weigh nothing without entries and come near a half with many. Good results raise the score only by the entries
 *  that were careful and not decided by an unusual day; bad results lower it by all of them. */
export function scoreOf(rounds) {
  const care = mean(rounds.map(pointsOf).filter(x => x !== null)), inn = rounds.filter(r => r.act === 'enter' && !['unfilled', 'void'].includes(r.out.kind)), rs = inn.map(r => r.out.r);
  if (care === null) return null;
  if (!rs.length) return { score: Math.round(care), care, results: null, weight: 0, parts: [] };
  const wins = rs.filter(x => x > 0), losses = rs.filter(x => x <= 0), avg = mean(rs), rate = wins.length / rs.length, won = wins.reduce((a, b) => a + b, 0), lost = -(mean(losses) ?? 0);
  // The rate that covers the losses: with gains of 2R a third is enough, and with gains of half an R two thirds are not.
  const need = wins.length && lost ? lost / (mean(wins) + lost) : wins.length ? 0 : 1;
  let sum = 0, top = 0, drop = 0;
  for (const r of rs) { sum += r; top = Math.max(top, sum); drop = Math.max(drop, top - sum); }
  const parts = [
    { key: 'avg', value: avg, points: Math.max(0, Math.min(100, 50 + 50 * avg)) },
    { key: 'rate', value: rate, need: wins.length && lost ? need : null, points: rate >= need ? (need < 1 ? 50 + 50 * (rate - need) / (1 - need) : 0) : 50 * rate / need },
    { key: 'drop', value: drop, points: won + drop ? 100 * won / (won + drop) : 50 },
  ].map(p => (p.key === 'rate' && wins.length && !lost ? { ...p, points: 100 } : p));
  const results = mean(parts.map(p => p.points)), n = results > care ? inn.filter(r => !risksOf(r).length && !r.why?.luck).length : inn.length, weight = 0.5 * n / (n + 5);
  return { score: Math.round(care * (1 - weight) + results * weight), care, results, weight, parts };
}
export function stats(rounds) {
  const inn = rounds.filter(r => r.act === 'enter' && !['unfilled', 'void'].includes(r.out.kind)), out = rounds.filter(r => r.act === 'pass'), rs = inn.map(r => r.out.r), wins = rs.filter(x => x > 0), losses = rs.filter(x => x <= 0);
  const decided = rounds.map(pointsOf).filter(x => x !== null), count = k => out.filter(r => verdictOf(r) === k).length;
  const made = scoreOf(rounds);
  let run = 0;
  const curve = inn.map(r => round(run += r.out.r, 2));
  const by = new Map();
  for (const r of inn) for (const t of r.tags || []) { if (!by.has(t)) by.set(t, []); by.get(t).push(r.out.r); }
  return {
    n: rounds.length, entered: inn.length, passed: out.length, idle: rounds.length - inn.length - out.length,
    total: round(rs.reduce((a, b) => a + b, 0), 2), avg: mean(rs), winRate: inn.length ? wins.length / inn.length : null, avgWin: mean(wins), avgLoss: mean(losses),
    score: made?.score ?? null, made, decided: decided.length,
    pass: { right: count('right'), small: count('small'), luck: count('luck'), missed: count('missed'), unclear: count('unclear') },
    badLuck: inn.filter(r => r.why?.luck && r.out.r < 0).length, goodLuck: inn.filter(r => r.why?.luck && r.out.r > 0).length, curve,
    sides: [1, -1].map(s => { const l = inn.filter(r => r.side === s).map(r => r.out.r); return { side: s, n: l.length, avg: mean(l) }; }),
    tags: [...by].map(([tag, l]) => ({ tag, n: l.length, avg: mean(l), win: l.filter(x => x > 0).length / l.length })).sort((a, b) => b.n - a.n || b.avg - a.avg),
  };
}

// ── Conclusions ──
const LEAST = 2;   // each side of a comparison needs this many decisions, or nothing is said about it
/** What a set of decisions shows: [{ key, tone: 'good' | 'bad' | 'info', title, text, unit: '%' | 'R' | 'n' | 'p' (points of 100), bars: [[name, value, count]] }]. */
export function conclusions(rounds) {
  const s = stats(rounds), out = [], inn = rounds.filter(r => r.act === 'enter' && !['unfilled', 'void'].includes(r.out.kind)), rs = l => l.map(r => r.out.r);
  const { enter: e, pass: p } = careOf(rounds);
  if (e.n > LEAST && p.n > LEAST) {
    const d = e.v - p.v;
    out.push({ key: 'act', tone: 'info', unit: 'p', title: Math.abs(d) < 10 ? 'הכניסות והוויתורים טובים באותה מידה' : d > 0 ? 'הכניסות קיבלו ציון גבוה יותר מהוויתורים' : 'הוויתורים קיבלו ציון גבוה יותר מהכניסות', text: 'ציון ממוצע מתוך 100 לכל סוג של החלטה. בסוגריים: ההחלטות שקיבלו ניקוד.', bars: [['כניסות', e.v, e.n], ['ויתורים', p.v, p.n]] });
  }
  const risky = inn.filter(r => risksOf(r).length), why = k => risky.filter(r => risksOf(r).includes(k)).length;
  if (risky.length) out.push({ key: 'risk', tone: 'bad', unit: 'n', title: risky.length === 1 ? 'כניסה אחת הייתה מסוכנת' : `${risky.length} כניסות היו מסוכנות`, text: 'כניסה כזו מקבלת לכל היותר חצי ניקוד, גם כשהצליחה.', bars: [['רוב הסימנים נגד', why('signs'), null], ['סיכוי קטן מהסיכון', why('ratio'), null], ['סטופ שהורחק', why('wide'), null]].filter(b => b[1]) });
  if (s.avgWin !== null && s.avgLoss < 0) {
    const need = 100 * -s.avgLoss / (s.avgWin - s.avgLoss), got = 100 * s.winRate, ok = got > need;
    out.push({ key: 'edge', tone: ok ? 'good' : 'bad', unit: '%', title: ok ? 'הרווחים כיסו את ההפסדים' : 'הרווחים לא כיסו את ההפסדים', text: 'נדרש: חלק הכניסות שצריך להסתיים ברווח כדי לא להפסיד, לפי הרווח וההפסד הממוצעים.', bars: [['בפועל', got, inn.length], ['נדרש', need, null]] });
  }
  const compare = (key, a, b, title, text) => { if (a[1].length >= LEAST && b[1].length >= LEAST) { const x = mean(rs(a[1])), y = mean(rs(b[1])); out.push({ key, unit: 'R', text, bars: [[a[0], x, a[1].length], [b[0], y, b[1].length]], ...title(x, y) }); } };
  const even = inn.filter(r => r.why?.signs?.length && !leanOf(r)).length;
  compare('signs', ['רוב הסימנים בעד', inn.filter(r => leanOf(r) > 0)], ['רוב הסימנים נגד', inn.filter(r => leanOf(r) < 0)],
    (x, y) => (x > y ? { tone: 'good', title: 'עם הסימנים שבגרף הלך טוב יותר' } : { tone: 'info', title: 'הסימנים שבגרף לא עזרו הפעם' }), `תוצאה ממוצעת לכניסה, לפי ממוצעים, RSI, MACD ו־Stoch RSI ביום ההחלטה.${even ? ` ${even === 1 ? 'כניסה אחת שבה' : `${even} כניסות שבהן`} חצי מהסימנים בעד וחצי נגד לא ${even === 1 ? 'נספרת' : 'נספרות'} כאן.` : ''}`);
  compare('sides', ['לונג', inn.filter(r => r.side > 0)], ['שורט', inn.filter(r => r.side < 0)], (x, y) => ({ tone: 'info', title: Math.abs(x - y) < 0.1 ? 'לונג ושורט הצליחו באותה מידה' : x > y ? 'בלונג הלך טוב יותר' : 'בשורט הלך טוב יותר' }), 'תוצאה ממוצעת לכניסה בכל כיוון.');
  const tags = s.tags.filter(t => t.n >= LEAST).sort((a, b) => b.avg - a.avg), best = tags[0], last = tags.at(-1);
  if (tags.length > 1 && best.avg - last.avg >= 0.1) out.push({ key: 'tags', tone: 'info', unit: 'R', title: `הסיבה החזקה: ${best.tag}. החלשה: ${last.tag}`, text: 'תוצאה ממוצעת לכניסה לפי הסיבה שנבחרה.', bars: [best, last].map(t => [t.tag, t.avg, t.n]) });
  const lost = s.pass.missed + s.pass.unclear;
  if (lost) out.push({ key: 'missed', tone: 'info', unit: 'n', title: lost === 1 ? 'ויתור אחד היה על מהלך טוב' : `${lost} ויתורים היו על מהלך טוב`, text: 'לא הפסדת בהם כסף. בכמה מהם רוב הסימנים בגרף כבר תמכו במהלך, ובכמה לא.', bars: [['היו סימנים', s.pass.missed, null], ['לא היו סימנים', s.pass.unclear, null]] });
  if (s.badLuck + s.goodLuck) out.push({ key: 'luck', tone: 'info', unit: 'n', title: 'חלק מהתוצאות נקבעו ביום חריג', text: 'כניסות שהתוצאה שלהן הייתה מתהפכת בלי הימים החריגים.', bars: [['מזל טוב', s.goodLuck, null], ['מזל רע', s.badLuck, null]] });
  return out;
}

// ── The saved part ──
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/, SYMBOL = /^[A-Z0-9.\-]{1,12}$/;
const goodOpen = o => (obj(o) && SYMBOL.test(o.symbol) && DATE.test(o.date) ? { symbol: o.symbol, date: o.date } : null);
const openOf = t => { const o = goodOpen(t.open), pos = o && goodPosition(t.open.pos); return pos ? { ...o, pos } : o; };
export function readTraining(v) {
  const o = obj(v) || {}, p = obj(o.prefs) || {};
  const rounds = (Array.isArray(o.rounds) ? o.rounds : []).filter(r => obj(r) && typeof r.id === 'string' && SYMBOL.test(r.symbol) && DATE.test(r.date) && ['enter', 'pass'].includes(r.act) && [1, -1].includes(r.side)
    && [r.entry, r.stop, r.target, r.out?.r, r.out?.at].every(Number.isFinite) && (r.hold === undefined || Number.isInteger(r.hold) && r.hold > 0 && r.hold <= FAR)).slice(-LIMIT).map(({ idea, ...r }) => ({ ...r, ...(goodIdea(idea) ? { idea: goodIdea(idea) } : {}), ...(Array.isArray(r.tags) ? { tags: nowTags(r.tags, r.side) } : {}), ...(r.acts === undefined ? {} : { acts: goodActs(r.acts) }) }));
  const t = obj(o.test);
  return {
    version: 1, rounds, plans: goodPlans(o.plans), prefs: { show: Array.isArray(p.show) ? p.show.filter(x => typeof x === 'string') : ['sma50', 'sma200', 'rsi'], days: [60, 120, 200].includes(p.days) ? p.days : null, pace: PACES.includes(p.pace) ? p.pace : 1, stops: STOPS.includes(p.stops) ? p.stops : 'events', hold: HOLDS.includes(p.hold) ? p.hold : AFTER, tally: p.tally !== false },
    test: t && typeof t.id === 'string' && [5, 10, 20].includes(t.size) ? { id: t.id, size: t.size, at: String(t.at || ''), open: openOf(t) } : null,
  };
}
export const STAKE = 100;   // dollars put into each entry, only to say a result in money
/** What a decision brought: { r, pct, usd } of the sum that was put in, or null when nothing was bought. R is of the planned risk, so
 *  the percent is R times the distance of the first stop from the price really paid. */
export function yieldOf(r) {
  if (r.act !== 'enter' || ['unfilled', 'void'].includes(r.out.kind)) return null;
  const pct = 100 * r.out.r * Math.abs(r.entry - r.stop) / (r.out.fill || r.entry);
  return { r: r.out.r, pct, usd: STAKE * pct / 100 };
}
/** The entries that brought the most and the least money, whether these are gains or losses: { best, worst }, each { r, y } or null. */
export function ends(rounds) {
  const l = rounds.map(r => ({ r, y: yieldOf(r) })).filter(x => x.y).sort((a, b) => a.y.usd - b.y.usd);
  return { best: l.at(-1) || null, worst: l[0] || null };
}
/** The entry that gained the most money and the one that lost the most: { best, worst }, each { r, y } or null. */
export function extremes(rounds) {
  const { best, worst } = ends(rounds);
  return { best: best?.y.usd > 0 ? best : null, worst: worst?.y.usd < 0 ? worst : null };
}
export const TOPS = 3, ENOUGH = 10;   // the best entries that are taken away, and how many entries are needed for it to say something
/** What is left without the best entries, so that a few lucky ones do not hide the rest: { usd, pct } with pct the average, or null. */
export function withoutTop(rounds) {
  const l = rounds.map(yieldOf).filter(Boolean).sort((a, b) => b.usd - a.usd);
  if (l.length < ENOUGH) return null;
  const rest = l.slice(TOPS), usd = rest.reduce((a, y) => a + y.usd, 0);
  return { usd, pct: rest.reduce((a, y) => a + y.pct, 0) / rest.length };
}
/** How many trading days an entry was held, on average: { all, won, lost }, each null when there is none that was counted. */
export function heldDays(rounds) {
  const l = rounds.filter(r => yieldOf(r) && Number.isFinite(r.out.at) && Number.isFinite(r.out.start)).map(r => ({ n: r.out.at - r.out.start + 1, won: r.out.r > 0 }));
  const avg = q => (q.length ? q.reduce((a, x) => a + x.n, 0) / q.length : null);
  return { all: avg(l), won: avg(l.filter(x => x.won)), lost: avg(l.filter(x => !x.won)) };
}
/** What a list of decisions brought together, with the same sum in each entry: { n, r, pct, usd }. A pass brings nothing. */
export function yieldSum(rounds) {
  const sum = { n: 0, r: 0, pct: 0, usd: 0 };
  for (const y of rounds.map(yieldOf)) if (y) { sum.n++; for (const k of ['r', 'pct', 'usd']) sum[k] += y[k]; }
  return sum;
}
/** The rounds of practice, from when there was one beside the tests; or the finished tests, newest first: [{ id, at, size, rounds, stats }]. The open test is not counted. */
export const practiceOf = s => s.rounds.filter(r => !r.test);
export function testsOf(s) {
  const by = new Map();
  for (const r of s.rounds) if (r.test && r.test !== s.test?.id) { if (!by.has(r.test)) by.set(r.test, []); by.get(r.test).push(r); }
  return [...by].map(([id, rounds]) => ({ id, at: rounds.at(-1).at, size: rounds[0].size || rounds.length, rounds, stats: stats(rounds) })).reverse();
}

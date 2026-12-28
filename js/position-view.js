// What the position calculator draws, as HTML from the plan (position.js): the setup above its sliders, the prices as on a trading chart,
// the share of the account, and the rules of thumb. No storage and no events; app.js wires them.
import { positionMarkets, positionModes, positionModeOf, positionPlan, readParts, writeParts, PARTS_MAX, positionGuides, positionPrice, positionUnits, positionPct, positionR } from './position.js';
import { signOf } from './money.js';
import { niceTicks } from './trade-chart.js';
import { icon } from './icons.js';
import { isLite } from './lite.js';
import { topOf } from './fill.js';
import { AVERAGES, averagesFor, averagesOf } from './averages.js';
import { atr } from './indicators.js';
import { reportMarks, daysUntil } from './reports.js';
import { dayLabel } from './charts.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const amount = (p, v) => signOf(p.accountCur) + Math.round(v).toLocaleString('he-IL');
// A sum of the account in dollars, when the account is in shekels. usdRate: shekels for a dollar, also for a paper in shekels.
let usdRate = 0;
export const setUsdRate = rate => { usdRate = Number(rate) > 0 ? Number(rate) : 0; };
const dollars = (p, v) => { const rate = p.cur === 'USD' ? p.fx : usdRate; return p.accountCur === 'ILS' && rate > 0 && Number.isFinite(v) ? '$' + (v / rate).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v / rate) < 100 ? 2 : 0 }) : ''; };
const sums = (p, v) => [dollars(p, v), amount(p, v)].filter(Boolean).join(' · ');

/** Under a slider's name: the sum its percent stands for, or the other way round. The stop's and the target's prices are on the chart. { field: text } */
export function positionHints(p) {
  if (!(p.entry > 0)) return {};
  // The stop against the paper's usual day: the way from a stop to the size that suits how much it moves.
  const day = p.atr > 0 && p.perUnit > 0 ? p.perUnit / p.atr : 0, near = day && day < 1 ? ' · פחות מיום רגיל' : '';
  const ltrText = v => `\u2066${v}\u2069`, rtlText = v => `\u2067${v}\u2069`, inAtr = day ? rtlText(ltrText(day.toFixed(day < 1 ? 2 : 1) + ' ATR') + (near || ` · יום רגיל ${ltrText((100 * p.atr / p.entry).toFixed(1) + '%')}`)) : '';
  return {
    ...(day ? { stop: inAtr, stopPrice: inAtr } : {}), stopAtr: day ? rtlText(ltrText(positionPct(p.stopPct)) + (near || ' מהמחיר')) : undefined,
    ...(p.parts.length > 1 ? { entry: rtlText('ממוצע ' + ltrText(positionPrice(p.avg, p.sign))) } : {}),
    account: dollars(p, p.account), risk: sums(p, p.budget), riskAmt: [positionPct(p.riskPct), dollars(p, p.budget)].filter(Boolean).join(' · '),
    maxPos: sums(p, p.capValue), maxPosAmt: [positionPct(p.capPct), dollars(p, p.capValue)].filter(Boolean).join(' · '),
  };
}

/** The size by ATR, under the stop: the stop that suits how much the paper moves, and what it does to the size. null without the paper's days. */
export const ATR_STEPS = [1.5, 2, 3];
export function atrPick(s, p) {
  if (!(p.entry > 0)) return null;
  const n = p.parts.length, step = (d, sign, say) => `<button type="button" data-parts="${d}" aria-label="${say}" title="${say}"${n + d < 1 || n + d > PARTS_MAX ? ' disabled' : ''}>${sign}</button>`;
  const parts = `<span class="parts-step" role="group" aria-label="מספר הפעימות בכניסה"><b>פעימות</b>${step(-1, '−', 'פעימה פחות')}<output>${n}</output>${step(1, '+', 'עוד פעימה')}</span>`;
  if (!(p.atr > 0)) return parts;
  const on = s.stopBy === 'atr' ? Number(s.stopAtr) : 0;
  // Where the cap on one position is what stops the size, a wider or a closer stop does not change it: say it, and from which risk on it does.
  const most = p.account > 0 ? Math.floor(1000 * (p.byCap * p.dist * p.fx + p.fees) / p.account + 1e-6) / 10 : 0, capped = p.limit === 'cap';
  const text = capped ? `התקרה (${ltr(positionPct(p.capPct))}) קובעת את הגודל.${most > 0 ? ` ה־ATR יקבע בסיכון של עד ${ltr(positionPct(most))}.` : ''}`
    : on ? 'אותו סיכון: נייר תנודתי יותר, כמות קטנה יותר.' : 'קובע את הסטופ לפי תנודת הנייר, והכמות משתנה איתו.';
  return `<b>ATR</b><div class="seg" role="group" aria-label="סטופ לפי ATR">${ATR_STEPS.map(n => `<button type="button" data-atr="${n}" aria-pressed="${Math.abs(on - n) < .001}">${ltr('×' + n)}</button>`).join('')}</div>${parts}<small class="${capped ? 'is-warn' : ''}">${text}</small>`;
}

// The paper's own last days, drawn beside the plan. They come from the market (position-live.js) and are not saved.
// Before the days that can be seen there are 200 more, so that the average of 200 days begins where the candles begin.
const past = new Map(), SEEN = 270, KEPT = SEEN + 200;
export const setBars = (id, list) => past.set(id, list.slice(-KEPT));
// The usual daily range now (14 days, Wilder), 0 without enough days. A plan keeps the one it was made with (s.atr).
export const atrNow = s => atr(barsOf(s)).at(-1) || 0;
const barsOf = s => (s.symbol && past.get(s.symbol + '|' + s.market)) || [];

// The plan for an account kept in shekels or in dollars. position.js counts the account in shekels; in dollars, a dollar
// paper needs no rate, and for a shekel paper the sums go in at the rate and come back at it.
const SUMS = ['account', 'budget', 'fees', 'capValue', 'valueIls', 'loss', 'gain', 'unused'];
export function positionIn(given, cur = 'ILS') {
  const s = given.atr > 0 ? given : { ...given, atr: atrNow(given) }, p = { ...planIn(s, cur), atr: s.atr, by: s.stopBy }, all = barsOf(s), room = all.slice(-Math.min(SEEN, chartRoom(p).days)), bars = held ? room : daysThatFit(p, room);
  return { ...p, bars, averages: averagesFor(all, bars.length) };
}
// Which averages are shown (averages.js). Their look is in CSS variables, so only this is needed here.
let shown = averagesOf();
export const setAverages = settings => { shown = averagesOf(settings); };
/** The small switches beside the chart's name: a piece of the line itself and its number. The value is with the pointer over it. */
export function averageChips(p) {
  if (!p.bars?.length) return '';
  return Object.keys(AVERAGES).map(n => {
    const v = p.averages[n].at(-1), [lo, hi] = priceRange(p), on = shown[n].on && v !== null;
    const say = v === null ? `ממוצע ${n}: אין מספיק ימי מסחר` : `ממוצע ${n}: ${positionPrice(v, p.sign)}${v < lo || v > hi ? ', מחוץ לטווח הגרף' : ''}. לחיצה ${on ? 'מסתירה' : 'מציגה'}`;
    return `<button type="button" class="ma-chip" data-average="${n}" aria-pressed="${on}" title="${say}" aria-label="${say}"${v === null ? ' disabled' : ''}><svg viewBox="0 0 16 4" aria-hidden="true"><path class="ma-line is-${n}" d="M1.5 2H14.5"/></svg>${n}</button>`;
  }).join('');
}
function planIn(s, cur) {
  if (cur !== 'USD') return { ...positionPlan(s), accountCur: 'ILS' };
  if (positionMarkets[s.market]?.cur !== 'ILS') return { ...positionPlan({ ...s, fx: 1 }), accountCur: 'USD' };
  const fx = Number(s.fx) > 0 ? Number(s.fx) : 1, p = positionPlan({ ...s, account: s.account * fx, riskAmt: s.riskAmt * fx, maxPosAmt: s.maxPosAmt * fx });
  return { ...p, ...Object.fromEntries(SUMS.map(k => [k, p[k] / fx])), parts: p.parts.map(x => ({ ...x, valueIls: x.valueIls / fx, loss: x.loss / fx })), accountCur: 'USD' };
}
const RISKS = [0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 7.5, 10, 15, 20, 30, 50, 100];
/** The same trade at the risk set now and at the usual ones around it, smallest first: [{ pct, on, p }]. most: the highest risk the field allows. */
export function riskLadder(s, cur, count = 5, most = 100) {
  const now = Number(planIn(s, cur).riskPct.toFixed(2)), below = RISKS.filter(x => x < now), above = RISKS.filter(x => x > now && x <= most), half = (count - 1) / 2;
  const up = above.slice(0, Math.max(half, count - 1 - below.length)), down = below.slice(-(count - 1 - Math.min(up.length, Math.max(half, count - 1 - below.length))));
  return [...down, now, ...up].map(pct => { const p = planIn(pct === now ? s : { ...s, riskBy: 'pct', risk: pct }, cur); return { pct, on: pct === now, p: { ...p, units: positionUnits(p.qty, '') } }; });
}
const ltr = t => `<bdi dir="ltr">${t}</bdi>`;

// The three results, as one low strip on the columns of the cards under it: the position and its units above the inputs, and above the
// chart the loss beside the gain, as wide as they are to each other, with the ratio between them. The sums are here, and the chart has
// the prices and the percents. The words are beside the number, in one line or in two, and the height is the same in every state.
const unitsText = p => { const one = p.market === 'CRYPTO' ? ['יחידה אחת', 'יחידות'] : ['מניה אחת', 'מניות']; return p.qty === 1 ? one[0] : `${ltr(positionUnits(p.qty, ''))} ${one[1]}`; };
export function positionCards(p) {
  const none = !(p.qty > 0), sum = v => (none || !Number.isFinite(v) ? '–' : ltr((v < 0 ? '−' : '') + amount(p, Math.abs(v)))), also = v => (!none && dollars(p, v) ? dollars(p, v) + ' · ' : ''); // in dollars: with the pointer over the box
  const card = (cls, name, v, words, title = '', more = '', grow = '') => `<article class="card kpi ${cls}" aria-label="${name}" title="${name}${title && ': ' + title}"${grow && ` style="flex-grow:${grow}"`}><strong class="kpi-value${none ? '' : cls === 'is-stop' || v < 0 ? ' is-loss' : cls === 'is-target' ? ' is-gain' : ''}">${sum(v)}</strong><span class="kpi-words">${words.filter(Boolean).map(t => `<span>${t}</span>`).join('')}</span>${more}</article>`;
  const why = { input: 'חסרים נתונים', fees: 'העמלות גדולות מהסיכון' }[p.limit] || 'התקציב קטן מיחידה אחת', capped = !none && p.limit === 'cap';
  const used = p.budget > 0 ? Math.round(Math.min(100, 100 * p.loss / p.budget)) : 0, wide = none ? 50 : Math.min(70, Math.max(30, 100 * p.ratio / (1 + Math.max(0, p.ratio))));
  const size = none ? [why] : [`<b>${unitsText(p)}</b>`, capped ? `<em>נעצר בתקרה של ${ltr(positionPct(p.capPct))}</em>` : `${ltr(positionPct(p.share))} מהתיק`];
  const ratio = `<span class="pos-ratio" title="הרווח ביעד מול ההפסד בסטופ, אחרי עמלות">${none ? '–' : ltr(positionR(p.ratio))}</span>`;
  return `<div class="pos-cards${none ? ' is-none' : ''}">${card('is-size' + (capped ? ' is-capped' : ''), 'גודל הפוזיציה', p.valueIls, size, none ? '' : `${also(p.valueIls)}${positionPct(p.share)} מהתיק`)}
    <div class="pos-pair">${card('is-stop', 'הפסד בסטופ', p.loss, ['הפסד בסטופ', none ? '' : `${ltr(used + '%')} מ־${ltr(amount(p, p.budget))}`], none ? '' : `${also(p.loss)}${positionPct(p.lossPct)} מהתיק, עם עמלות. ${used}% מהסכום שבסיכון`, '', (100 - wide).toFixed(1))}${card('is-target', 'רווח ביעד', p.gain, ['רווח ביעד'], also(p.gain) + 'אחרי עמלות', ratio, wide.toFixed(1))}</div></div>`;
}

// The calculator itself, as the others: results for the cards, the table and the scenarios.
export function computePosition(s, cur) {
  const p = positionIn(s, cur), none = !(p.qty > 0), price = v => positionPrice(v, p.sign);
  return {
    kpis: [
      ['יחידות לקנייה', positionUnits(p.qty, ''), { risk: 'לפי הסכום בסיכון', cap: 'נעצר בתקרת הפוזיציה', fees: 'העמלות גדולות מהסיכון', input: 'חסרים נתונים' }[p.limit]],
      ['שווי הפוזיציה', p.valueIls, none ? 'אין כמות לקנייה' : `${dollars(p, p.valueIls) ? ltr(dollars(p, p.valueIls)) + ' · ' : ''}${ltr(positionPct(p.share))} מהתיק`],
      ['הפסד בסטופ', p.loss, none ? 'אין כמות לקנייה' : `${dollars(p, p.loss) ? ltr(dollars(p, p.loss)) + ' · ' : ''}${ltr(positionPct(p.lossPct))} מהתיק, עם עמלות`],
      ['רווח ביעד', p.gain, none ? 'אין כמות לקנייה' : `${dollars(p, p.gain) ? ltr(dollars(p, p.gain)) + ' · ' : ''}${ltr(positionR(p.ratio))} אחרי עמלות`],
      ['נקודת איזון', price(p.breakeven), 'מחיר שמכסה את העמלות'],
    ],
    cards: positionCards(p),
    series: null,
    chart: positionPanel({ ...p, paper: !!s.symbol }),
    chartTitle: 'סטופ, כניסה ויעד',
    tableHead: ['נתון', 'ערך'],
    table: [
      ['מחיר סטופ', price(p.stop)], ['מחיר כניסה', price(p.entry)], ['מחיר יעד', price(p.target)],
      ['שווי הפוזיציה במטבע הנייר', price(p.value)], ['סכום בסיכון', p.budget], ['עמלות, קנייה ומכירה', p.fees],
      ['כמות לפי הסיכון', positionUnits(p.byRisk, '')], ['כמות לפי התקרה', positionUnits(p.byCap, '')],
      ['סיכון שלא נוצל', p.unused],
    ].map(([label, v], i) => [i + 1, v, label, v]),
  };
}

const REASON = {
  input: p => (p?.by === 'atr' && !(p.atr > 0) ? 'כדי לקבוע סטופ לפי ATR צריך נייר עם היסטוריית מחירים. אפשר לבחור נייר למעלה, או ללחוץ על היחידה ליד הסטופ ולעבור לאחוזים.' : 'צריך מחיר כניסה ומרחק לסטופ גדולים מאפס.'),
  fees: p => `העמלות (${amount(p, p.fees)}) גדולות מהסכום בסיכון (${amount(p, p.budget)}), ולכן אין כמות לקנייה.`,
  cap: p => `נעצר בתקרה של ${ltr(positionPct(p.capPct))} מהתיק (${ltr(sums(p, p.capValue))}). הסיכון בפועל ${ltr(positionPct(p.lossPct))} ולא ${ltr(positionPct(p.riskPct))}.`,
  risk: () => '',
};

// ── The prices as on a trading chart: green from the entry up to the target, red down to the stop. Its lines can be dragged ──
// In a wide window it is a wide rectangle, and what is under it ends where the window ends: measured (fitChart), not guessed.
const under = () => (innerHeight > 1100 ? 104 : 96); // what is under it: the line of notes, the card's edge and the page's (wider in a tall window)
let tall = 0;
/** Measures again. True when the height changed and the chart has to be drawn anew. */
export function fitChart() {
  const was = chartHeight();
  if (still) return false;
  tall = 0;
  if (globalThis.innerWidth >= 1200) {
    const box = document.getElementById('chart'), below = document.getElementById('posRisks'), data = document.getElementById('calcForm').parentElement, top = topOf(box);
    if (top > 0) {
      // Under it are the saved positions and the risks. It is never lower than the card of the inputs beside it.
      const gap = parseFloat(getComputedStyle(document.getElementById('calcView')).rowGap) || 12, own = [...data.children].filter(e => e.offsetHeight && !e.matches('[popover]')).map(e => e.offsetHeight);
      const beside = own.reduce((a, b) => a + b + 8, -8) + 28, around = top - topOf(box.parentElement) + 72;
      tall = Math.round(Math.max(290, beside - around, globalThis.innerWidth >= 1500 ? innerHeight - top - under() - below.offsetHeight - gap : 0));
    }
  }
  return chartHeight() !== was;
}
/** On the short site of a phone everything is on one screen, so the chart takes what the fields leave: more in a long phone, and never too low to read. */
// With an entry in parts there is a table under it anyway, and the lines need room between them to be held by a finger.
export const leanHeight = (h, paper) => Math.round(Math.min(338, Math.max(170, h - (paper ? 690 : 650))));
export const chartHeight = () => { const w = globalThis.innerWidth; return isLite() ? leanHeight(innerHeight, !document.getElementById('paperHead').hidden) + (document.getElementById('posParts').hidden ? 0 : 110) : tall || (w >= 1500 ? Math.round(Math.max(380, innerHeight - 350)) : w > 1050 ? Math.round(Math.max(w >= 1200 ? 290 : 220, Math.min(400, innerHeight - 440))) : 338); };
// The prices and the plan take the width their words need, and the candles get all the rest, a day for every 4 pixels.
const DAY = 4;
// How far the price goes to each line. Which way is said by the place and the colour, and what it comes to by the strip above.
function linePercents(p) {
  const text = k => (p.entry > 0 ? [percent(100 * Math.abs(p[k] / p.entry - 1))] : []);
  const many = p.parts?.length > 1, part = i => [`${i + 1}`, p.parts[i].out ? 'לא נקנית' : shortUnits(p.parts[i].qty)];
  return { target: text('target'), entry: many ? part(0) : [], stop: text('stop'), ...(many ? Object.fromEntries(p.parts.slice(1).map((x, i) => ['p' + (i + 1), part(i + 1)])) : {}) };
}
const shortUnits = q => q.toLocaleString('en-US', { maximumFractionDigits: q >= 0.1 || !q ? 2 : 4 });
/** The price of a line of the chart: the stop, the entry and the target, and "p1" and on for the parts after the first. */
export const priceOfLine = (p, kind) => (/^p\d$/.test(kind) ? p.parts[+kind[1]]?.at : p[kind]);
const percent = v => (v >= 99.95 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1)) + '%';
export function chartRoom(p) {
  const width = globalThis.document?.getElementById?.('chart')?.clientWidth || 460, words = linePercents(p);
  // Room for a few digits more than there are, so that a percent that grows by one does not move the candles.
  const axis = Math.round(24 + 7.6 * Math.max(7, ...['target', 'entry', 'stop'].map(k => positionPrice(p[k], p.sign).length)));
  const long = list => list.join(' ').length, zone = Math.round(54 + 7.4 * Math.max(width < 400 ? 5 : 11, ...Object.values(words).map(long)));
  if (held) return { axis: Math.max(held.axis, axis), zone: Math.max(held.zone, zone), words, days: held.days };
  return { axis, zone, words, days: p.bars?.length || Math.max(15, Math.round((width - axis - zone - 14) / DAY)) };
}
// While a line is dragged the chart stands still: the same scale of prices, the same days and the same height. Only the line moves.
let still = null, held = null;
export const holdChart = (range, room = held) => { still = range; held = range && room; };
// Every candle that is drawn is drawn whole: the scale holds all of them and the plan.
const spanOf = p => { const at = [p.entry, ...(p.parts || []).map(x => x.at)]; return [Math.min(p.stop, ...at), Math.max(p.target, ...at)]; };
export function priceRange(p) {
  const [low, high] = spanOf(p), seen = p.bars || [], from = Math.min(low, ...seen.map(b => b[3])), to = Math.max(high, ...seen.map(b => b[2])), edge = (to - from) * 0.08;
  return still || [Math.max(0, from - edge), to + edge];
}
// A plan much smaller than what the price did would be a thin line, so then the chart begins later: the last days beside which the plan
// still takes a sixth of the height, and never fewer than FEW, where the candles would be too wide.
const PLAN_PART = 1 / 6, FEW = 40;
function daysThatFit(p, bars) {
  const [low, high] = spanOf(p), most = (high - low) / PLAN_PART;
  let lo = low, hi = high, n = 0;
  for (; n < bars.length; n++) {
    const [, , h, l] = bars[bars.length - 1 - n];
    lo = Math.min(lo, l); hi = Math.max(hi, h);
    if (n >= FEW && hi - lo > most) break;
  }
  return n ? bars.slice(-n) : bars;
}
// A dragged line's price as the value it sets, in the way the stop or the target is set now: [field, value].
export function lineValue(s, p, kind, price) {
  if (kind === 'entry') return ['entry', Number(price.toFixed(p.entry >= 1 ? 2 : 6))];
  const mode = positionModeOf(s, kind), id = positionModes[kind].modes.find(m => m[0] === mode)[1];
  const r = (v, d) => Number(v.toFixed(d)), exact = p.entry >= 1 ? 2 : 6, short = v => r(v, v < 1 ? 2 : 1);
  return [id, { stopAtr: p.atr > 0 ? r((p.entry - price) / p.atr, 2) : 0, stop: short(100 * (1 - price / p.entry)), stopPrice: r(price, exact), rr: short((price - p.entry) / p.perUnit), tpPct: short(100 * (price / p.entry - 1)), tpPrice: r(price, exact) }[id]];
}
/** A drag on the chart, as the values it sets: { field: value }. Each line moves alone, whatever way the others are set in (a stop in
 *  percent, a target in R), and 'all' moves the three together. from: the plan when the drag began · to: the price of the line now
 *  (of the entry, for 'all') · [lo, hi]: the prices on the chart. */
export function dragLines(s, from, kind, to, [lo, hi]) {
  const gap = Math.max((hi - lo) / 100, from.entry * 0.0002), keep = (v, a, b) => Math.min(b, Math.max(a, v)), id = k => positionModes[k].modes.find(m => m[0] === positionModeOf(s, k))[1];
  let { entry, stop, target } = from;
  const asked = readParts(s.parts), price = v => Number(v.toFixed(entry >= 1 ? 2 : 6));
  if (/^p\d$/.test(kind)) return asked[+kind[1]] ? { parts: writeParts(asked.map((x, i) => (i === +kind[1] ? { ...x, at: price(keep(to, stop + gap, target - gap)) } : x))) } : {};
  if (kind === 'target') return Object.fromEntries([lineValue(s, from, 'target', keep(to, entry + gap, hi))]);
  const out = {};
  if (kind === 'stop') {
    const [field, v] = lineValue(s, from, 'stop', keep(to, Math.max(lo, entry / 100), Math.min(entry, ...from.parts.filter(x => x.own && !x.out).map(x => x.at)) - gap));
    out[field] = v;
    stop = field === 'stop' ? entry * (1 - v / 100) : field === 'stopAtr' ? entry - v * from.atr : v;
  } else {
    out.entry = entry = lineValue(s, from, 'entry', kind === 'all' ? keep(to, entry + Math.max(lo, entry / 100) - stop, entry + hi - target) : keep(to, stop + gap, target - gap))[1];
    if (kind === 'all') { stop += entry - from.entry; target += entry - from.entry; if (asked.some(x => x.at)) out.parts = writeParts(asked.map(x => ({ ...x, at: x.at && Math.max(price(x.at + entry - from.entry), 0) }))); }
  }
  // What was not dragged is written finely enough to stay in its place.
  const r = (v, d) => Number(v.toFixed(d)), exact = entry >= 1 ? 4 : 8;
  const fine = { stop: r(100 * (1 - stop / entry), 4), stopPrice: r(stop, exact), stopAtr: from.atr > 0 ? r((entry - stop) / from.atr, 4) : 0, rr: r((target - entry) / (entry - stop), 4), tpPct: r(100 * (target / entry - 1), 4), tpPrice: r(target, exact) };
  if (kind !== 'stop') out[id('stop')] = fine[id('stop')];
  out[id('target')] = fine[id('target')];
  return out;
}
// Labels keep a distance from each other; the lines stay in their true place.
function spread(at, gap, pad) {
  const y = [...at], last = y.length - 1;
  for (let k = 0; k < 30; k++) {
    for (let i = 1; i <= last; i++) { const d = gap - (y[i] - y[i - 1]); if (d > 0) { y[i - 1] -= d / 2; y[i] += d / 2; } }
    y[0] = Math.max(pad, y[0]); y[last] = Math.min(chartHeight() - pad, y[last]);
  }
  return y;
}
// The candles fill their part of the chart whatever its width, so they are drawn in units of days and stretched.
function averageLines(averages, y) {
  return Object.keys(AVERAGES).filter(n => shown[n].on).map(n => {
    const d = averages[n].map((v, i) => (v === null ? '' : `${i + 0.5} ${y(v).toFixed(1)}`)).filter(Boolean).join('L');
    return d && `<path class="ma-line is-${n}" d="M${d}"/>`;
  }).join('');
}
function pastCandles(bars, y, averages) {
  const part = { up: ['', ''], down: ['', ''] };
  bars.forEach(([, o, h, l, c], i) => {
    const p = part[c >= o ? 'up' : 'down'], top = y(Math.max(o, c));
    p[0] += `M${i + 0.5} ${y(h).toFixed(1)}V${y(l).toFixed(1)}`;
    p[1] += `M${i + 0.16} ${top.toFixed(1)}h.68v${Math.max(1, y(Math.min(o, c)) - top).toFixed(1)}h-.68z`;
  });
  return `<svg class="pos-past" viewBox="0 0 ${bars.length} ${chartHeight()}" preserveAspectRatio="none" aria-hidden="true">${Object.entries(part).map(([k, [w, b]]) => `<path class="tc-wick is-${k}" d="${w}"/><path class="tc-body is-${k}" d="${b}"/>`).join('')}${averageLines(averages, y)}</svg>`;
}
const MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
/** The time under the candles: [place from 0 to 1, text]. The first day of each month, or a few dates when there are not enough days. */
export function timeTicks(bars) {
  const n = bars.length, step = Math.ceil(n / 3), out = [];
  bars.forEach(([day], i) => {
    const [y, m, d] = String(day).split('-').map(Number), at = (i + 0.5) / n;
    if (!d || at < 0.05 || at > 0.95) return;
    if (n < 50) { if ((i - (step >> 1)) % step === 0) out.push([at, `${d}/${m}`]); } else if (Number(String(bars[i - 1][0]).split('-')[1]) !== m) out.push([at, m === 1 ? String(y) : MONTHS[m - 1]]);
  });
  return out;
}
// The company's reports: an "E" (earnings) on the day of each, and a full one after the candles for the next, over its date. A press or the pointer tells the rest.
let reports = null;
export const setReports = got => { reports = got; };
const today = () => new Date().toLocaleDateString('sv');
const tipOf = (head, rows) => ` data-tip="${esc(JSON.stringify([head, rows]))}" tabindex="0" role="img" aria-label="${esc([head, ...rows.map(r => r.join(' '))].join(', '))}"`;
/** Where the sign of the next report stands in the strip of the plan: at the foot, by the dates, and when a label is there, at the top or in the widest place between two labels. */
export function signPlace(tags, height) {
  const room = 52;
  if (height - tags.at(-1) >= room) return height - 38;
  if (tags[0] >= room) return 4;
  const [gap, at] = tags.slice(1).map((t, i) => [t - tags[i], (t + tags[i]) / 2]).sort((a, b) => b[0] - a[0])[0];
  return gap >= 60 ? at - 17 : 4;
}
function reportSigns(bars, top) {
  if (!reports) return '';
  const marks = reportMarks(reports.reports, bars).map(m => `<b class="pos-report" style="left:${(100 * (m.at + 0.5) / bars.length).toFixed(2)}%"${tipOf('דוח רבעוני, ' + dayLabel(m.date), [['פורסם', m.after ? 'אחרי הסגירה' : 'לפני הסגירה'], ...(m.move === null ? [] : [['תגובת המחיר', (m.move < 0 ? '−' : '+') + Math.abs(m.move).toFixed(1) + '%']])])}>E</b>`).join('');
  const left = reports.next ? daysUntil(reports.next, today()) : null;
  return `<div class="pos-reports">${marks}</div>${left === null ? '' : `<b class="pos-next${left <= 14 ? ' is-near' : ''}" style="top:${top.toFixed(1)}px"${tipOf('הדוח הבא, תאריך משוער', [['בערך', dayLabel(reports.next)], ['בעוד', left <= 0 ? 'ממש עכשיו' : left === 1 ? 'יום' : left + ' ימים'], ['לפי', 'הדוח המקביל בשנה שעברה']])}><i>E</i>${dayLabel(reports.next).slice(0, 5)}</b>`}`;
}
function priceChart(p) {
  const CHART_H = chartHeight(), [lo, hi] = priceRange(p), raw = v => CHART_H * (1 - (v - lo) / (hi - lo)), y = v => Math.min(CHART_H, Math.max(0, raw(v))), px = v => v.toFixed(1) + 'px', bars = p.bars || [];
  // From the top down. With parts the areas meet at the average price, and each part has a line of its own.
  const many = p.parts?.length > 1, name = { target: 'יעד', entry: many ? 'פעימה 1' : 'כניסה', stop: 'סטופ', ...(many ? Object.fromEntries(p.parts.slice(1).map((x, i) => ['p' + (i + 1), 'פעימה ' + (i + 2)])) : {}) }, value = k => priceOfLine(p, k);
  const kinds = Object.keys(name).sort((a, b) => value(b) - value(a) || (a === 'target' || b === 'stop' ? -1 : 1)), at = kinds.map(k => y(value(k))), tags = spread(at, Math.min(27, (CHART_H - 30) / (kinds.length - 1)), 15), ends = [y(p.target), y(many ? p.avg : p.entry), y(p.stop)];
  const { axis, zone, words } = chartRoom(p), look = k => (k[0] === 'p' ? 'is-part' + (p.parts[+k[1]].out ? ' is-out' : '') : 'is-' + k);
  const ticks = niceTicks(lo, hi, 4), turn = Math.max(10, zone / 2 - 44);
  // Each line leaves its true price at the dot, and bends to its label when the labels had to move apart. So no line passes over the label of another.
  const leads = kinds.map((k, i) => `<path class="${look(k)}" d="M0 ${at[i].toFixed(1)}${Math.abs(tags[i] - at[i]) < 3 ? '' : `H4L${turn} ${tags[i].toFixed(1)}`}H${zone}"/>`).join('');
  return `<div class="pos-chart" style="height:${CHART_H + 2}px;--axis:${axis}px;--zone:${zone}px" dir="ltr" role="img" aria-label="${esc(kinds.map(k => name[k] + ' ' + positionPrice(value(k), p.sign)).join(', '))}">
      <div>${ticks.map(v => (y(v) < 12 || y(v) > CHART_H - 12 || tags.some(t => Math.abs(t - y(v)) < 24) ? '' : `<i class="pos-grid" style="top:${px(y(v))}"><b>${positionPrice(v, '')}</b></i>`)).join('')}</div>
      ${bars.length ? `${pastCandles(bars, raw, p.averages)}<div class="pos-time" aria-hidden="true">${timeTicks(bars).map(([at, text]) => `<i style="left:${(100 * at).toFixed(2)}%"><b>${text}</b></i>`).join('')}</div>
      ${['target', 'stop'].map(k => `<i class="pos-back is-${k}" style="top:${px(y(p[k]))}"></i>`).join('')}${p.paper ? reportSigns(bars, signPlace(tags, CHART_H)) : ''}` : p.paper === false ? '<p class="pos-none" dir="rtl">בוחרים נייר כדי לראות את הגרף שלו</p>' : '<div class="pos-wait" title="אין מחירים להצגה"><i></i><i></i><i></i></div>'}
      <i class="pos-zone is-target" data-line="all" title="גרירה מזיזה את כל הפוזיציה" style="top:${px(ends[0])};height:${px(ends[1] - ends[0])}"></i><i class="pos-zone is-stop" data-line="all" title="גרירה מזיזה את כל הפוזיציה" style="top:${px(ends[1])};height:${px(ends[2] - ends[1])}"></i>
      <svg class="pos-leads" viewBox="0 0 ${zone} ${CHART_H}" style="height:${CHART_H}px" aria-hidden="true">${leads}</svg>
      ${kinds.map((k, i) => `<i class="pos-line ${look(k)}" data-line="${k}" title="${name[k]}" style="top:${px(at[i])};--off:${px(tags[i] - at[i])}"><b>${words[k].map((t, j) => `<span${words[k].length > 1 && !j ? ' class="part-no"' : ''}>${t}</span>`).join('')}</b></i>`).join('')}
      ${kinds.map((k, i) => `<b class="pos-tag ${look(k)}" style="top:${px(tags[i])}">${positionPrice(value(k), p.sign)}</b>`).join('')}
    </div>`;
}
function positionPanel(p) {
  if (p.limit === 'input') return `<p class="pos-empty" style="min-height:${chartHeight() + 66}px">${REASON.input(p)}</p>`;
  const none = !(p.qty > 0);
  const reason = none && p.limit !== 'fees' ? 'התקציב קטן ממחיר של יחידה אחת. אפשר להקטין את המרחק לסטופ, להגדיל את הסיכון או לאפשר שברי מניות.' : REASON[p.limit](p);
  const g = positionGuides(p), said = x => x.band?.[3] || { good: 'נוח', ok: 'סביר', warn: 'גבוה' }[x.tone];
  // Always the same four, and only what the cards above, the chart and the tables do not say already.
  const guides = [
    ['הצלחות לאיזון', g.winNeeded.value === null ? '–' : positionPct(g.winNeeded.value), g.winNeeded, 'כמה מהעסקאות צריכות להצליח כדי לא להפסיד'],
    ['ירידה אחרי 10 הפסדים', positionPct(g.streak.value), g.streak, 'כמה התיק יורד אחרי עשרה הפסדים ברצף. עד 10% נסבל'],
    ['עמלות', amount(p, p.fees), null, 'קנייה ומכירה יחד'],
    ['נקודת איזון', none ? '–' : positionPrice(p.breakeven, p.sign), null, 'המחיר שמכסה את העמלות'],
  ];
  return `<div class="pos-panel">
    ${priceChart(p)}
    <div class="pos-foot">${none ? `<p class="pos-reason" data-limit="fees" title="${esc(reason.replace(/<[^>]+>/g, ''))}">${reason}</p>` : ''}
    <dl class="pos-guides">${guides.map(([label, v, x, rule]) => `<div${x ? ` data-tone="${x.tone}"` : ''} title="${rule}"><dt>${label}</dt><dd>${ltr(v)}${!x || x.value === null ? '' : `<span>${said(x)}</span>`}</dd></div>`).join('')}</dl></div>
  </div>`;
}

const star = r => [0, 180].map(a => `<path d="M12 ${8 - r}L${12 + r * .866} ${8 + r / 2}H${12 - r * .866}Z" transform="rotate(${a} 12 8)" fill="none" stroke="#1d4ed8" stroke-width="1.1"/>`).join('');
const FLAGS = {
  US: `<svg viewBox="0 0 24 16" aria-hidden="true"><path fill="#fff" d="M0 0h24v16H0z"/><path stroke="#dc2647" stroke-width="2.3" d="M0 1.15h24M0 5.7h24M0 10.3h24M0 14.85h24"/><path fill="#1e3a8a" d="M0 0h11v8.6H0z"/><path stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-dasharray="0 2.8" d="M2.7 2.8h7M2.7 5.8h7"/></svg>`,
  TASE: `<svg viewBox="0 0 24 16" aria-hidden="true"><path fill="#fff" d="M0 0h24v16H0z"/><path stroke="#1d4ed8" stroke-width="2" d="M0 2.4h24M0 13.6h24"/>${star(3.3)}</svg>`,
  CRYPTO: `<svg viewBox="0 0 24 24" class="is-coin" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#f59e0b"/><path fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" d="M9 7h4.2a2.4 2.4 0 0 1 0 4.9H9zm0 4.9h4.8a2.5 2.5 0 0 1 0 5.1H9zM11 5v2M11 17v2M13.5 5v2M13.5 17v2"/></svg>`,
};
// Above the sliders: the market, the symbol, and whether the broker sells parts of a share.
export function positionSetup(s) {
  return `<span class="sym-box">${icon('search')}<input type="text" id="posSymbol" dir="ltr" maxlength="40" autocomplete="off" spellcheck="false" placeholder="סימול או שם חברה" aria-label="סימול הנייר או שם החברה, לא חובה" value="${esc(s.symbol || '')}" /></span>`;
}
// With the account: the market, which a chosen paper sets by itself, and whether the broker sells parts of a share.
export function positionMarket(s) {
  const market = positionMarkets[s.market] ? s.market : 'US';
  return `<div class="seg pos-markets" role="group" aria-label="שוק">${Object.entries(positionMarkets).map(([k, m]) => `<button type="button" data-pos-market="${k}" aria-pressed="${k === market}" title="${m.label}" aria-label="${m.label}">${FLAGS[k] || m.label}</button>`).join('')}</div>
    ${market === 'CRYPTO' ? '' : `<label class="icon-btn sq pos-frac" title="שברי מניות: אפשר לקנות חלק ממניה"><input type="checkbox" id="posFractional" aria-label="שברי מניות"${s.fractional === true ? ' checked' : ''} /><span aria-hidden="true">½</span></label>`}`;
}
// ATR is a way only for a paper whose days are known.
const canBe = (s, mode) => mode[0] !== 'atr' || s.atr > 0 || atrNow(s) > 0;
// All the ways to set the same thing, for the list that a long press opens (unit-menu.js).
export function modeOptions(s, group, sign = '₪') {
  const on = positionModeOf(s, group), paper = positionMarkets[s.market]?.cur === 'ILS' ? '₪' : '$';
  return positionModes[group].modes.filter(m => m[0] === on || canBe(s, m)).map(([val, , unit, label]) => ({ val, on: val === on, unit: { '₪': sign, 'מחיר': paper }[unit] || unit, label: label.replace('סכום בשקלים', 'סכום ב־' + sign) }));
}
export const fixedUnit = unit => `<span class="unit-btn is-fixed" aria-hidden="true">${unit}</span>`;
// In place of a slider's unit: a button that moves on to the next way to set the same thing (a percent, an amount, a price).
export function modeSwitch(s, id, unit, sign = '₪') {
  for (const [group, g] of Object.entries(positionModes)) {
    const at = g.modes.findIndex(m => m[1] === id);
    if (at < 0) continue;
    const next = [...g.modes.slice(at + 1), ...g.modes].find(m => canBe(s, m)), say = `${g.label}: לחיצה עוברת ל${next[3].replace('סכום בשקלים', 'סכום ב־' + sign)}. לחיצה ארוכה או ימנית: כל האפשרויות`;
    return `<button type="button" class="unit-btn${unit.length > 2 ? ' is-long' : ''}" data-pos-mode="${group}" data-val="${next[0]}" data-name="${g.label}" aria-haspopup="menu" title="${say}" aria-label="${say}">${unit}${icon('chevrons-up-down')}</button>`;
  }
  return fixedUnit(unit);
}
/** The parts in a table: where each is, its share, and what is held once it came in. '' for an entry at once. */
export const PART_WAYS = [['eq', 'שוות', () => 1], ['up', 'גדלות', i => i + 1], ['down', 'קטנות', (i, n) => n - i]];
export function partsTable(p) {
  const n = p.parts?.length || 0;
  if (n < 2 || p.limit === 'input') return '';
  const like = f => p.parts.every((x, i) => Math.abs(x.w * f(0, n) - p.parts[0].w * f(i, n)) < 1e-6), price = v => ltr(positionPrice(v, p.sign)), box = (kind, i, v, say, more = '') => `<input type="text" inputmode="decimal" dir="ltr" data-part-${kind}="${i}" value="${v}" aria-label="${say} ${i + 1}"${more} />`;
  const rows = p.parts.map((x, i) => {
    const away = 100 * (x.at / p.entry - 1), far = i ? ltr((away < 0 ? '−' : '+') + Math.abs(away).toFixed(1) + '%') : '–', note = { stop: 'מתחת לסטופ, לא נקנית', target: 'מעל היעד, לא נקנית' }[x.out];
    return `<tr class="${x.out ? 'is-out' : ''}"><td><b class="part-no">${i + 1}</b></td><td>${box('at', i, Number(x.at.toFixed(x.at >= 1 ? 2 : 6)), 'מחיר פעימה', x.own || !i ? '' : ' class="is-auto" title="נקבע לבד בין הכניסה לסטופ. מחיר שמקלידים או גוררים נשאר במקומו"')}</td><td class="is-more">${far}</td><td>${box('w', i, x.w, 'יחס פעימה')}</td>`
      + (note ? `<td colspan="6">${note}</td></tr>` : `<td><b>${ltr(positionUnits(x.qty, ''))}</b></td><td>${ltr(amount(p, x.valueIls))}</td><td class="is-more">${ltr(Math.round(x.share) + '%')}</td><td>${ltr(positionR(Number(x.rr.toFixed(1))))}</td><td class="is-more">${price(x.avg)}</td><td class="is-more is-loss">${ltr(amount(p, x.loss))}</td></tr>`);
  }).join('');
  return `<div class="data-head"><h2>פעימות הכניסה</h2><div class="seg" role="group" aria-label="גודל הפעימות">${PART_WAYS.map(([k, word, f]) => `<button type="button" data-part-way="${k}" aria-pressed="${like(f)}">${word}</button>`).join('')}</div></div>
    <table class="parts-table"><colgroup><col class="is-no"><col class="is-price"></colgroup><thead><tr><th></th><th>מחיר</th><th class="is-more">מהכניסה</th><th>יחס</th><th>${p.market === 'CRYPTO' ? 'יחידות' : 'מניות'}</th><th>סכום</th><th class="is-more">מהפוזיציה</th><th title="הרווח עד היעד מול ההפסד עד הסטופ, לפעימה הזאת, לפני עמלות">סיכוי</th><th class="is-more">ממוצע אחריה</th><th class="is-more">הפסד בסטופ עד כאן</th></tr></thead><tbody>${rows}</tbody></table>`;
}
// The note kept with a buy that was planned here.
export function positionNote(p) {
  const price = v => positionPrice(v, p.sign);
  const rest = p.parts.slice(1).filter(x => x.qty > 0).map(x => `${positionUnits(x.qty, '')} ב־${price(x.at)}`), parts = rest.length ? ` · פעימה 1 מתוך ${rest.length + 1}. הבאות: ${rest.join(', ')}` : '';
  return `מחשבון כניסה: סיכון ${positionPct(p.riskPct)} (${amount(p, p.budget)}) · סטופ ${price(p.stop)} (−${positionPct(p.stopPct)}) · יעד ${price(p.target)} (${positionR(p.rr)})${parts}`;
}

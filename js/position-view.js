// What the position calculator draws, as HTML from the plan (position.js): the setup above its sliders, the prices as on a trading chart,
// the share of the account, and the rules of thumb. No storage and no events; app.js wires them.
import { positionMarkets, positionModes, positionModeOf, positionPlan, positionGuides, positionPrice, positionUnits, positionPct, positionR } from './position.js';
import { signOf } from './money.js';
import { niceTicks } from './trade-chart.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const amount = (p, v) => signOf(p.accountCur) + Math.round(v).toLocaleString('he-IL');
// A sum of the account in dollars, when the account is in shekels. usdRate: shekels for a dollar, also for a paper in shekels.
let usdRate = 0;
export const setUsdRate = rate => { usdRate = Number(rate) > 0 ? Number(rate) : 0; };
const dollars = (p, v) => { const rate = p.cur === 'USD' ? p.fx : usdRate; return p.accountCur === 'ILS' && rate > 0 && Number.isFinite(v) ? '$' + (v / rate).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v / rate) < 100 ? 2 : 0 }) : ''; };
const sums = (p, v) => [dollars(p, v), amount(p, v)].filter(Boolean).join(' · ');

/** Beside each slider: what it stands for in money, and in the units it is not set in. { field: text } */
export function positionHints(p) {
  if (!(p.entry > 0)) return {};
  const price = v => positionPrice(v, p.sign), far = v => positionPrice(Math.abs(v - p.entry), p.sign);
  return {
    account: dollars(p, p.account), risk: sums(p, p.budget), riskAmt: [positionPct(p.riskPct), dollars(p, p.budget)].filter(Boolean).join(' · '),
    stop: `${price(p.stop)} · −${far(p.stop)}`, stopPrice: `−${positionPct(p.stopPct)} · −${far(p.stop)}`,
    rr: `${price(p.target)} · +${far(p.target)}`, tpPct: `${price(p.target)} · +${far(p.target)}`, tpPrice: `+${positionPct(p.targetPct)} · +${far(p.target)}`,
    maxPos: sums(p, p.capValue), maxPosAmt: [positionPct(p.capPct), dollars(p, p.capValue)].filter(Boolean).join(' · '),
  };
}

// The paper's own last days, drawn beside the plan. They come from the market (position-live.js) and are not saved.
const past = new Map(), SHOWN = 45;
export const setBars = (id, list) => past.set(id, list.slice(-SHOWN));
const barsOf = s => (s.symbol && past.get(s.symbol + '|' + s.market)) || [];

// The plan for an account kept in shekels or in dollars. position.js counts the account in shekels; in dollars, a dollar
// paper needs no rate, and for a shekel paper the sums go in at the rate and come back at it.
const SUMS = ['account', 'budget', 'fees', 'capValue', 'valueIls', 'loss', 'gain', 'unused'];
export function positionIn(s, cur = 'ILS') { return { ...planIn(s, cur), bars: barsOf(s) }; }
function planIn(s, cur) {
  if (cur !== 'USD') return { ...positionPlan(s), accountCur: 'ILS' };
  if (positionMarkets[s.market]?.cur !== 'ILS') return { ...positionPlan({ ...s, fx: 1 }), accountCur: 'USD' };
  const fx = Number(s.fx) > 0 ? Number(s.fx) : 1, p = positionPlan({ ...s, account: s.account * fx, riskAmt: s.riskAmt * fx, maxPosAmt: s.maxPosAmt * fx });
  return { ...p, ...Object.fromEntries(SUMS.map(k => [k, p[k] / fx])), accountCur: 'USD' };
}
const ltr = t => `<bdi dir="ltr">${t}</bdi>`;

// The calculator itself, as the others: results for the cards, the table and the scenarios.
export function computePosition(s, cur) {
  const p = positionIn(s, cur), none = !(p.qty > 0), price = v => positionPrice(v, p.sign);
  return {
    kpis: [
      ['יחידות לקנייה', positionUnits(p.qty, ''), { risk: 'לפי הסכום בסיכון', cap: 'נעצר בתקרת הפוזיציה', fees: 'העמלות גדולות מהסיכון', input: 'חסרים נתונים' }[p.limit]],
      ['שווי הפוזיציה', p.valueIls, none ? 'אין כמות לקנייה' : `${dollars(p, p.valueIls) ? ltr(dollars(p, p.valueIls)) + ' · ' : ''}${ltr(positionPct(p.share))} מהתיק`],
      ['הפסד בסטופ', p.loss, none ? 'אין כמות לקנייה' : `${dollars(p, p.loss) ? ltr(dollars(p, p.loss)) + ' · ' : ''}${ltr(positionPct(p.lossPct))} מהתיק, כולל עמלות`],
      ['רווח ביעד', p.gain, none ? 'אין כמות לקנייה' : `${dollars(p, p.gain) ? ltr(dollars(p, p.gain)) + ' · ' : ''}${ltr(positionR(p.ratio))} אחרי עמלות`],
      ['נקודת איזון', price(p.breakeven), 'מחיר שמכסה את העמלות'],
    ],
    series: null,
    chart: positionPanel(p),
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
  input: () => 'צריך מחיר כניסה ומרחק לסטופ גדולים מאפס.',
  fees: p => `העמלות (${amount(p, p.fees)}) גדולות מהסכום בסיכון (${amount(p, p.budget)}), ולכן אין כמות לקנייה.`,
  cap: p => `הכמות נעצרה בתקרה של ${ltr(positionPct(p.capPct))} מהתיק (${ltr(sums(p, p.capValue))}). הסיכון בפועל ${ltr(positionPct(p.lossPct))} ולא ${ltr(positionPct(p.riskPct))}.`,
  risk: p => `אם הסטופ נפגע: הפסד של ${ltr(sums(p, p.loss))}, ${ltr(positionPct(p.lossPct))} מהתיק, כולל עמלות. לא כולל פער מחירים בפתיחה.`,
};

// ── The prices as on a trading chart: green from the entry up to the target, red down to the stop. Its lines can be dragged ──
// As tall as the window leaves it beside the rest of the screen, so that the plan is seen whole.
export const chartHeight = () => (globalThis.innerWidth > 1050 ? Math.round(Math.max(190, Math.min(338, innerHeight - 478))) : 338);
let still = null; // while a line is dragged the price scale stands still
export const holdPrices = range => { still = range; };
export function priceRange(p) {
  const top = Math.max(p.target, p.entry), band = top - p.stop;
  // The candles may widen the scale, but the plan always keeps a good part of the height.
  const seen = p.bars || [], low = Math.min(p.stop, ...seen.map(b => b[3])), high = Math.max(top, ...seen.map(b => b[2]));
  return still || [Math.max(0, Math.max(low, p.stop - band * 1.1) - band * 0.14), Math.min(high, top + band * 1.1) + band * 0.14];
}
// A dragged line's price as the value it sets, in the way the stop or the target is set now: [field, value].
/** How far the entry's line may go: a stop or a target that is set as a price stays where it is, and the entry stays between them. */
export function entryLimits(s, p, lo, hi, gap) {
  return [positionModeOf(s, 'stop') === 'price' ? p.stop + gap : lo + gap, positionModeOf(s, 'target') === 'price' ? p.target - gap : hi - gap];
}
export function lineValue(s, p, kind, price) {
  if (kind === 'entry') return ['entry', Number(price.toFixed(p.entry >= 1 ? 2 : 6))];
  const mode = positionModeOf(s, kind), id = positionModes[kind].modes.find(m => m[0] === mode)[1];
  const r = (v, d) => Number(v.toFixed(d)), exact = p.entry >= 1 ? 2 : 6;
  return [id, { stop: r(100 * (1 - price / p.entry), 1), stopPrice: r(price, exact), rr: r((price - p.entry) / p.perUnit, 1), tpPct: r(100 * (price / p.entry - 1), 1), tpPrice: r(price, exact) }[id]];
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
function pastCandles(bars, y) {
  const part = { up: ['', ''], down: ['', ''] };
  bars.forEach(([, o, h, l, c], i) => {
    const p = part[c >= o ? 'up' : 'down'], top = y(Math.max(o, c));
    p[0] += `M${i + 0.5} ${y(h).toFixed(1)}V${y(l).toFixed(1)}`;
    p[1] += `M${i + 0.16} ${top.toFixed(1)}h.68v${Math.max(1, y(Math.min(o, c)) - top).toFixed(1)}h-.68z`;
  });
  return `<svg class="pos-past" viewBox="0 0 ${bars.length} ${chartHeight()}" preserveAspectRatio="none" aria-hidden="true">${Object.entries(part).map(([k, [w, b]]) => `<path class="tc-wick is-${k}" d="${w}"/><path class="tc-body is-${k}" d="${b}"/>`).join('')}</svg>`;
}
function priceChart(p) {
  const CHART_H = chartHeight(), [lo, hi] = priceRange(p), raw = v => CHART_H * (1 - (v - lo) / (hi - lo)), y = v => Math.min(CHART_H, Math.max(0, raw(v))), px = v => v.toFixed(1) + 'px', bars = p.bars || [];
  const kinds = ['target', 'entry', 'stop'], at = kinds.map(k => y(p[k])), tags = spread(at, 28, 15), [up, down] = spread([(at[0] + at[1]) / 2, (at[1] + at[2]) / 2], 28, 13);
  const sum = (sign, v) => (p.qty > 0 ? sign + amount(p, v) : ''), name = { target: 'יעד', entry: 'כניסה', stop: 'סטופ' };
  const ticks = niceTicks(lo, hi, 6), steps = p.rr <= 12 ? Array.from({ length: Math.max(0, Math.ceil(p.rr - 0.05) - 1) }, (_, i) => p.entry + (i + 1) * p.perUnit) : [];
  const text = (k, top, main, more) => `<span class="pos-text is-${k}" style="top:${px(top)}">${main ? `<b>${main}</b>` : ''}<small>${more}</small></span>`;
  return `<div class="pos-chart${bars.length ? ' has-past' : ''}${CHART_H < 280 ? ' is-low' : ''}" style="height:${CHART_H + 2}px" dir="ltr" role="img" aria-label="${esc(kinds.map(k => name[k] + ' ' + positionPrice(p[k], p.sign)).join(', '))}">
      ${ticks.map(v => `<i class="pos-grid" style="top:${px(y(v))}">${tags.some(t => Math.abs(t - y(v)) < 21) ? '' : `<b>${positionPrice(v, '')}</b>`}</i>`).join('')}
      ${bars.length ? pastCandles(bars, raw) : ''}
      <i class="pos-zone is-target" style="top:${px(at[0])};height:${px(at[1] - at[0])}"></i><i class="pos-zone is-stop" style="top:${px(at[1])};height:${px(at[2] - at[1])}"></i>
      ${steps.map((v, i) => `<i class="pos-step" style="top:${px(y(v))}"><b>${i + 1}R</b></i>`).join('')}
      ${kinds.map((k, i) => `<i class="pos-line is-${k}" data-line="${k}" style="top:${px(at[i])};--off:${px(tags[i] - at[i])}"><b>${name[k]}</b></i>`).join('')}
      ${text('target', up, sum('+', p.gain), `${p.qty > 0 && dollars(p, p.gain) ? '+' + dollars(p, p.gain) + ' · ' : ''}+${positionPct(p.targetPct)} · ${positionR(p.rr)}`)}${text('stop', down, sum('−', p.loss), `${p.qty > 0 && dollars(p, p.loss) ? '−' + dollars(p, p.loss) + ' · ' : ''}−${positionPct(p.stopPct)}`)}
      ${kinds.map((k, i) => `<b class="pos-tag is-${k}" style="top:${px(tags[i])}">${positionPrice(p[k], p.sign)}</b>`).join('')}
    </div>`;
}
function positionPanel(p) {
  if (p.limit === 'input') return `<p class="pos-empty">${REASON.input()}</p>`;
  const none = !(p.qty > 0);
  const reason = none && p.limit !== 'fees' ? 'התקציב קטן ממחיר של יחידה אחת. אפשר להקטין את המרחק לסטופ, להגדיל את הסיכון או לאפשר שברי מניות.' : REASON[p.limit](p);
  const g = positionGuides(p), said = x => x.band?.[3] || { good: 'נוח', ok: 'סביר', warn: 'גבוה' }[x.tone];
  const guides = [
    ['סיכון לעסקה', positionPct(g.risk.value), g.risk, 'עד 1% שמרני, עד 2% מקובל', none ? p.budget : p.loss],
    ['רווח מול סיכון', g.ratio.value === null ? '–' : positionR(g.ratio.value), g.ratio, 'אחרי עמלות. 2R ומעלה טוב'],
    ['הצלחות לאיזון', g.winNeeded.value === null ? '–' : positionPct(g.winNeeded.value), g.winNeeded, 'כמה מהעסקאות צריכות להצליח כדי לא להפסיד'],
    ['ירידה אחרי 10 הפסדים', positionPct(g.streak.value), g.streak, 'הפסדים ברצף. עד 10% נסבל', p.account * g.streak.value / 100],
    ['חלק מהתיק', positionPct(g.share.value), g.share, 'עד 20% מפוזר', p.valueIls],
  ];
  return `<div class="pos-panel">
    <p class="pos-reason" data-limit="${none ? 'fees' : p.limit}">${reason}</p>
    ${priceChart(p)}
    <div class="pos-share"><span>הפוזיציה מתוך התיק${p.capPct < 100 ? `, תקרה ${ltr(positionPct(p.capPct))}` : ''}</span><strong>${ltr(`${sums(p, p.valueIls)} · ${positionPct(p.share)}`)}</strong>
      <div class="pos-bar" role="img" aria-label="${esc(`${positionPct(p.share)} מהתיק, תקרה ${positionPct(p.capPct)}`)}"><i style="width:${Math.min(100, p.share).toFixed(2)}%"></i>${p.capPct < 100 ? `<b style="inset-inline-start:${p.capPct}%"></b>` : ''}</div></div>
    <dl class="pos-guides">${guides.map(([label, v, x, rule, money]) => `<div data-tone="${x.tone}" title="${rule}"><dt>${label}</dt><dd>${ltr(v)}${x.value === null ? '' : `<span>${said(x)}</span>`}${money > 0 ? `<small>${ltr(dollars(p, money) || amount(p, money))}</small>` : ''}</dd></div>`).join('')}</dl>
  </div>`;
}

// Above the sliders: the market, the symbol, and whether the broker sells parts of a share.
export function positionSetup(s) {
  const market = positionMarkets[s.market] ? s.market : 'US';
  return `<div class="seg" role="group" aria-label="שוק">${Object.entries(positionMarkets).map(([k, m]) => `<button type="button" data-pos-market="${k}" aria-pressed="${k === market}">${m.label}</button>`).join('')}</div>
    <input type="text" id="posSymbol" dir="ltr" maxlength="40" autocomplete="off" spellcheck="false" placeholder="סימול או שם חברה" aria-label="סימול הנייר או שם החברה, לא חובה" value="${esc(s.symbol || '')}" />
    ${market === 'CRYPTO' ? '' : `<label class="pos-frac"><input type="checkbox" id="posFractional"${s.fractional === true ? ' checked' : ''} /> שברי מניות</label>`}`;
}
// In a slider's row: the ways to set the same thing (a percent, an amount, a price).
export function modeSwitch(s, id, sign = '₪') {
  for (const [group, g] of Object.entries(positionModes)) {
    if (!g.modes.some(m => m[1] === id)) continue;
    const on = positionModeOf(s, group);
    return `<span class="mode-switch" role="group" aria-label="${g.label}">${g.modes.map(([k, , text, title]) => `<button type="button" data-pos-mode="${group}" data-val="${k}" title="${title.replace('סכום בשקלים', 'סכום בכסף')}" aria-pressed="${k === on}">${text === '₪' ? sign : text}</button>`).join('')}</span>`;
  }
  return '';
}
// The note kept with a buy that was planned here.
export function positionNote(p) {
  const price = v => positionPrice(v, p.sign);
  return `מחשבון כניסה: סיכון ${positionPct(p.riskPct)} (${amount(p, p.budget)}) · סטופ ${price(p.stop)} (−${positionPct(p.stopPct)}) · יעד ${price(p.target)} (${positionR(p.rr)})`;
}

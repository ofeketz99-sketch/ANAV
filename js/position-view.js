// What the position calculator draws, as HTML from the plan (position.js): the setup above its sliders, the prices as on a trading chart,
// the share of the account, and the rules of thumb. No storage and no events; app.js wires them.
import { positionMarkets, positionModes, positionModeOf, positionPlan, positionGuides, positionPrice, positionUnits, positionPct, positionR } from './position.js';
import { signOf } from './money.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const amount = (p, v) => signOf(p.accountCur) + Math.round(v).toLocaleString('he-IL');

// The plan for an account kept in shekels or in dollars. position.js counts the account in shekels; in dollars, a dollar
// paper needs no rate, and for a shekel paper the sums go in at the rate and come back at it.
const SUMS = ['account', 'budget', 'fees', 'capValue', 'valueIls', 'loss', 'gain', 'unused'];
export function positionIn(s, cur = 'ILS') {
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
      ['שווי הפוזיציה', p.valueIls, none ? 'אין כמות לקנייה' : `${ltr(positionPct(p.share))} מהתיק`],
      ['הפסד בסטופ', p.loss, none ? 'אין כמות לקנייה' : `${ltr(positionPct(p.lossPct))} מהתיק, כולל עמלות`],
      ['רווח ביעד', p.gain, none ? 'אין כמות לקנייה' : `${ltr(positionR(p.ratio))} מול הסכום בסיכון, אחרי עמלות`],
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
  cap: p => `הכמות נעצרה בתקרה של ${ltr(positionPct(p.capPct))} מהתיק (${amount(p, p.capValue)}). הסיכון בפועל ${ltr(positionPct(p.lossPct))} ולא ${ltr(positionPct(p.riskPct))}.`,
  risk: p => `אם הסטופ נפגע: הפסד של ${amount(p, p.loss)}, ${ltr(positionPct(p.lossPct))} מהתיק, כולל עמלות. לא כולל פער מחירים בפתיחה.`,
};

// ── The prices as on a trading chart: green from the entry up to the target, red down to the stop. Its lines can be dragged ──
export const CHART_H = 268;
let still = null; // while a line is dragged the price scale stands still
export const holdPrices = range => { still = range; };
export function priceRange(p) {
  const top = Math.max(p.target, p.entry), band = top - p.stop;
  return still || [p.stop - band * 0.14, top + band * 0.14];
}
// A dragged line's price as the value it sets, in the way the stop or the target is set now: [field, value].
export function lineValue(s, p, kind, price) {
  const mode = positionModeOf(s, kind), id = positionModes[kind].modes.find(m => m[0] === mode)[1];
  const r = (v, d) => Number(v.toFixed(d)), exact = p.entry >= 1 ? 2 : 6;
  return [id, { stop: r(100 * (1 - price / p.entry), 1), stopPrice: r(price, exact), rr: r((price - p.entry) / p.perUnit, 1), tpPct: r(100 * (price / p.entry - 1), 1), tpPrice: r(price, exact) }[id]];
}
// Labels keep a distance from each other; the lines stay in their true place.
function spread(at, gap, pad) {
  const y = [...at], last = y.length - 1;
  for (let k = 0; k < 30; k++) {
    for (let i = 1; i <= last; i++) { const d = gap - (y[i] - y[i - 1]); if (d > 0) { y[i - 1] -= d / 2; y[i] += d / 2; } }
    y[0] = Math.max(pad, y[0]); y[last] = Math.min(CHART_H - pad, y[last]);
  }
  return y;
}
function priceChart(p) {
  const [lo, hi] = priceRange(p), y = v => CHART_H * (1 - Math.min(1, Math.max(0, (v - lo) / (hi - lo)))), px = v => v.toFixed(1) + 'px';
  const kinds = ['target', 'entry', 'stop'], at = kinds.map(k => y(p[k])), tags = spread(at, 28, 14), [up, down] = spread([(at[0] + at[1]) / 2, (at[1] + at[2]) / 2], 28, 13);
  const sum = (sign, v) => (p.qty > 0 ? sign + amount(p, v) + ' · ' : '');
  const name = { target: 'יעד', entry: 'כניסה', stop: 'סטופ' };
  return `<div class="pos-chart" dir="ltr" role="img" aria-label="${esc(kinds.map(k => name[k] + ' ' + positionPrice(p[k], p.sign)).join(', '))}">
      <i class="pos-zone is-target" style="top:${px(at[0])};height:${px(at[1] - at[0])}"></i><i class="pos-zone is-stop" style="top:${px(at[1])};height:${px(at[2] - at[1])}"></i>
      ${kinds.map((k, i) => `<i class="pos-line is-${k}"${k === 'entry' ? '' : ` data-line="${k}"`} style="top:${px(at[i])};--off:${px(tags[i] - at[i])}"><b>${name[k]}</b></i>`).join('')}
      <span class="pos-text is-target" style="top:${px(up)}">${sum('+', p.gain)}+${positionPct(p.targetPct)} · ${positionR(p.rr)}</span><span class="pos-text is-stop" style="top:${px(down)}">${sum('−', p.loss)}−${positionPct(p.stopPct)}</span>
      ${kinds.map((k, i) => `<b class="pos-tag is-${k}" style="top:${px(tags[i])}">${positionPrice(p[k], p.sign)}</b>`).join('')}
    </div>`;
}
function positionPanel(p) {
  if (p.limit === 'input') return `<p class="pos-empty">${REASON.input()}</p>`;
  const none = !(p.qty > 0);
  const reason = none && p.limit !== 'fees' ? 'התקציב קטן ממחיר של יחידה אחת. אפשר להקטין את המרחק לסטופ, להגדיל את הסיכון או לאפשר שברי מניות.' : REASON[p.limit](p);
  const g = positionGuides(p), said = x => x.band?.[3] || { good: 'נוח', ok: 'סביר', warn: 'גבוה' }[x.tone];
  const guides = [
    ['סיכון לעסקה', positionPct(g.risk.value), g.risk, 'עד 1% שמרני, עד 2% מקובל'],
    ['רווח מול סיכון', g.ratio.value === null ? '–' : positionR(g.ratio.value), g.ratio, 'אחרי עמלות. 2R ומעלה טוב'],
    ['הצלחות לאיזון', g.winNeeded.value === null ? '–' : positionPct(g.winNeeded.value), g.winNeeded, 'כמה מהעסקאות צריכות להצליח כדי לא להפסיד'],
    ['ירידה אחרי 10 הפסדים', positionPct(g.streak.value), g.streak, 'הפסדים ברצף. עד 10% נסבל'],
    ['חלק מהתיק', positionPct(g.share.value), g.share, 'עד 20% מפוזר'],
  ];
  return `<div class="pos-panel">
    <p class="pos-reason" data-limit="${none ? 'fees' : p.limit}">${reason}</p>
    ${priceChart(p)}
    <div class="pos-share"><span>הפוזיציה מתוך התיק${p.capPct < 100 ? `, תקרה ${ltr(positionPct(p.capPct))}` : ''}</span><strong>${ltr(positionPct(p.share))}</strong>
      <div class="pos-bar" role="img" aria-label="${esc(`${positionPct(p.share)} מהתיק, תקרה ${positionPct(p.capPct)}`)}"><i style="width:${Math.min(100, p.share).toFixed(2)}%"></i>${p.capPct < 100 ? `<b style="inset-inline-start:${p.capPct}%"></b>` : ''}</div></div>
    <dl class="pos-guides">${guides.map(([label, v, x, rule]) => `<div data-tone="${x.tone}" title="${rule}"><dt>${label}</dt><dd>${ltr(v)}${x.value === null ? '' : `<span>${said(x)}</span>`}</dd></div>`).join('')}</dl>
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

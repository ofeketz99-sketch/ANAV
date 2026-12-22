// What the position calculator draws, as HTML from the plan (position.js): the setup above its sliders, the price ladder,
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

function positionPanel(p) {
  if (p.limit === 'input') return `<p class="pos-empty">${REASON.input()}</p>`;
  const top = Math.max(p.target, p.entry), band = top - p.stop, at = v => (100 * (top - v) / band).toFixed(2) + '%';
  const reason = !(p.qty > 0) && p.limit !== 'fees' ? 'התקציב קטן ממחיר של יחידה אחת. אפשר להקטין את המרחק לסטופ, להגדיל את הסיכון או לאפשר שברי מניות.' : REASON[p.limit](p);
  const mark = (kind, v, label, note) => `<div class="pos-mark is-${kind}" style="top:${at(v)}"><b>${label}</b><strong>${ltr(positionPrice(v, p.sign))}</strong><small>${note}</small></div>`;
  const g = positionGuides(p), none = g.ratio.value === null;
  const guides = [
    ['סיכון לעסקה', positionPct(g.risk.value), g.risk, 'עד 1% שמרני, עד 2% מקובל'],
    ['רווח מול סיכון, אחרי עמלות', none ? '–' : positionR(g.ratio.value), g.ratio, '2R ומעלה טוב'],
    ['עסקאות מנצחות לאיזון', g.winNeeded.value === null ? '–' : positionPct(g.winNeeded.value), g.winNeeded, 'מתוך כל העסקאות'],
    ['ירידה אחרי 10 הפסדים ברצף', positionPct(g.streak.value), g.streak, 'עד 10% נסבל'],
    ['חלק מהתיק', positionPct(g.share.value), g.share, 'עד 20% מפוזר'],
  ];
  return `<div class="pos-panel">
    <p class="pos-reason" data-limit="${p.limit}">${reason}</p>
    <div class="pos-ladder" role="img" aria-label="${esc(`יעד ${positionPrice(p.target, p.sign)}, כניסה ${positionPrice(p.entry, p.sign)}, סטופ ${positionPrice(p.stop, p.sign)}`)}">
      <div class="pos-rail"><i class="pos-gain" style="height:${at(p.entry)}"></i><i class="pos-loss"></i></div>
      <div class="pos-marks">${mark('target', p.target, 'יעד', `${ltr('+' + positionPct(p.targetPct))} · ${ltr(positionR(p.rr))}`)}${mark('entry', p.entry, 'כניסה', '')}${mark('stop', p.stop, 'סטופ', ltr('−' + positionPct(p.stopPct)))}</div>
    </div>
    <div class="pos-share"><span>הפוזיציה מתוך התיק</span><strong>${ltr(positionPct(p.share))}</strong>
      <div class="pos-bar" role="img" aria-label="${esc(`${positionPct(p.share)} מהתיק, תקרה ${positionPct(p.capPct)}`)}"><i style="width:${Math.min(100, p.share).toFixed(2)}%"></i>${p.capPct < 100 ? `<b style="inset-inline-start:${p.capPct}%" title="תקרה ${positionPct(p.capPct)}"></b>` : ''}</div></div>
    <dl class="pos-guides">${guides.map(([label, v, x, rule]) => `<div data-tone="${x.tone}"><dt>${label}<small>${rule}</small></dt><dd>${x.band ? `<span>${x.band[3]}</span>` : ''}${ltr(v)}</dd></div>`).join('')}</dl>
  </div>`;
}

// Above the sliders: the market, the symbol, and whether the broker sells parts of a share.
export function positionSetup(s) {
  const market = positionMarkets[s.market] ? s.market : 'US';
  return `<div class="seg" role="group" aria-label="שוק">${Object.entries(positionMarkets).map(([k, m]) => `<button type="button" data-pos-market="${k}" aria-pressed="${k === market}">${m.label}</button>`).join('')}</div>
    <input type="text" id="posSymbol" dir="ltr" maxlength="12" autocomplete="off" spellcheck="false" placeholder="סימול" aria-label="סימול הנייר, לא חובה" value="${esc(s.symbol || '')}" />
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

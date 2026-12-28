// The screens of the short site on a phone (lite.js), drawn in place of the full ones: the home, the head of the holdings, the performance,
// the month of the spending and the trading calendar. Texts only: what is computed comes from the same engines as on the computer.
import { icon } from './icons.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt() + ';');
const one = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
export const tone = v => (v > 0 ? 'is-gain' : v < 0 ? 'is-loss' : '');
/** A change with its sign, as one left-to-right piece. money: a number of agorot or cents as text. */
export const moved = (v, money) => (v === null || v === undefined ? '–' : `<bdi dir="ltr" class="${tone(v)}">${v > 0 ? '+' : v < 0 ? '−' : ''}${money(Math.abs(v))}</bdi>`);
export const percent = v => (Number.isFinite(v) ? `<bdi dir="ltr" class="${tone(v)}">${v > 0 ? '+' : v < 0 ? '−' : ''}${one.format(Math.abs(v))}%</bdi>` : '–');
export const plain = v => (Number.isFinite(v) ? one.format(v) + '%' : '–');

/** A line of a list: what, a few words under it, and on the other side the number with its own words. go: the screen that a press opens. */
export function row(name, under, value, more = '', go = '') {
  const body = `<span><b>${name}</b>${under ? `<small>${under}</small>` : ''}</span><span class="num"><b>${value}</b>${more ? `<small>${more}</small>` : ''}</span>`;
  return go ? `<li><button type="button" class="lean-row" data-go="${go}">${body}</button></li>` : `<li class="lean-row">${body}</li>`;
}
export const list = (title, rows, none = '') => `<section class="card"><h2>${title}</h2>${rows.length ? `<ul class="lean-list">${rows.join('')}</ul>` : `<p class="sub">${none}</p>`}</section>`;
export const lead = (title, value, under = '', cls = '') => `<section class="card lean-lead"><small>${title}</small><strong class="${cls}">${value}</strong>${under ? `<p>${under}</p>` : ''}</section>`;

/** Where the stop of every held paper stands, by its symbol. risk: what OpenRisk.compute gives. */
export function stopsOf(risk) {
  return new Map([
    ...risk.rows.map(x => [x.symbol, x.below ? 'המחיר מתחת לסטופ' : `סטופ ${x.stopPct < 1 ? 'פחות מ־1' : Math.round(x.stopPct)}% מתחת`]),
    ...risk.unknown.map(x => [x.symbol, 'סטופ, בלי מחיר']), ...risk.noStop.map(x => [x.symbol, 'בלי סטופ'])]);
}

/** The home: value { value, note }, day { ils } or null, year: the return in percent or null, open: [{ symbol, stop, value, gain }], month: { left, spent, budget }. */
export function leanHome({ value, note, day, year, open, month, coming }, { ils, cents }) {
  const under = [day && `${moved(day.ils, ils)} היום`, Number.isFinite(year) && `${percent(year)} השנה`].filter(Boolean).join(' · ') || note;
  const act = (what, name, text) => `<button type="button" class="card" data-act="${what}">${icon(name)}${text}</button>`;
  return lead('שווי התיק', value === null ? '–' : ils(value), under)
    + `<div class="lean-acts">${act('spend', 'coins', 'הוצאה')}${act('trade', 'notebook-pen', 'פעולה')}${act('position', 'crosshair', 'פוזיציה')}</div>`
    + list('פתוח עכשיו', open.map(h => row(`<bdi dir="ltr">${esc(h.symbol)}</bdi>`, h.stop, h.value === null ? (coming ? '…' : 'חסר מחיר') : ils(h.value), h.gain === null ? '' : moved(h.gain, v => cents(v, h.cur)), '#portfolio/holdings')), 'אין כרגע אחזקות פתוחות.')
    + `<section class="card"><ul class="lean-list">${row(!month.budget ? 'הוצאת החודש' : month.left < 0 ? 'מעל התקציב החודש' : 'נשאר החודש', '', `<span class="${month.budget && month.left < 0 ? 'is-loss' : ''}">${ils(month.budget ? Math.abs(month.left) : month.spent)}</span>`, '', '#budgets/month')}</ul></section>`;
}

/** The month of the spending: t is what monthOf (quick-expense.js) gives, line(x) a line of what was written down. */
export function leanMonth(t, own, { money, nameOf, line, many }) {
  const used = t.spent + t.due, part = t.budget > 0 ? Math.min(100, Math.max(0, used / t.budget * 100)) : 0, cats = {};
  for (const x of t.items) cats[x.cat] = (cats[x.cat] || 0) + x.v;
  const where = Object.entries(cats).filter(c => c[1]).sort((a, b) => b[1] - a[1]), top = where.slice(0, 6), rest = where.slice(6).reduce((a, c) => a + c[1], 0);
  const days = t.daysLeft ? many(t.daysLeft, 'נשאר יום אחד', n => `נשארו ${n} ימים`) : '';
  const head = !t.budget ? lead('הוצאת החודש', money(t.spent), days)
    : `<section class="card lean-lead"><small>${t.left < 0 ? 'מעל התקציב החודש' : 'נשאר החודש'}</small><strong class="${t.left < 0 ? 'is-loss' : ''}">${money(Math.abs(t.left))}</strong><div class="lean-bar${t.left < 0 ? ' is-over' : ''}"><i style="width:${part.toFixed(1)}%"></i></div><p>${[`מתוך ${money(t.budget)}`, t.due > 0 && `${money(t.due)} עוד ירדו לבד`, days].filter(Boolean).join(' · ')}</p></section>`;
  return head + list('לאן הלך', [...top.map(([c, v]) => row(esc(nameOf(c)), '', money(v))), ...(rest ? [row('כל השאר', '', money(rest))] : [])], 'עוד לא נרשמו הוצאות החודש.')
    + `<section class="card"><h2>נרשם לאחרונה</h2>${own.length ? `<ul class="quick-list">${own.slice(0, 5).map(line).join('')}</ul>` : '<p class="sub">עוד לא רשמת הוצאות החודש.</p>'}</section>`;
}

/** The performance: one return, one chart and three numbers. i: what HomeData.invest gives for this year; s: the summary of all the trades. */
export function leanPerf({ inv: i, idx, coming }, s, { chart, both }) {
  const u = s.byCurrency.USD, n = s.byCurrency.ILS, known = i && i.twr !== null;
  return `<section class="card lean-lead"><small>תשואה השנה</small><strong>${known ? percent(i.twr) : '–'}</strong><p>${idx ? `S&amp;P 500 ${idx.cur === 'ILS' ? 'בשקלים' : 'בדולרים'}: ${percent(idx.pct)}` : known ? '' : coming ? 'המחירים נטענים…' : 'אין השנה מספיק ערכים לחישוב.'}</p>${chart}</section>`
    + `<section class="card"><ul class="lean-list">${row('אחוז הצלחה', s.closed ? `${s.closed} עסקאות סגורות` : 'אין עדיין עסקאות סגורות', s.winRate === null ? '–' : plain(s.winRate))}${row('רווח נטו', 'עסקאות סגורות, אחרי עמלות', both({ USD: u.net, ILS: n.net }))}${row('עמלות', 'מההתחלה', both({ USD: u.fees, ILS: n.fees }, false))}</ul></section>`;
}

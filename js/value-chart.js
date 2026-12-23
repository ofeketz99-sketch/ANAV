// The value of the portfolio over time, told honestly: what came from the market and what from money that was put in or taken
// out, and how much of it is in papers and how much is cash. Rows: { date, value, net, flow, cash, daily }, in agorot; null is unknown.
import { timeChart, dayLabel } from './charts.js';

export const SHOWS = { flows: 'הפקדות ומשיכות', cash: 'ניירות מול מזומן', steady: 'ביצועים בלבד' };
const showOf = ui => ({ flows: true, cash: true, steady: false, ...ui });

/** The change between the first and the last known value, split: { from, to, change, flows, market, cash, cashPct }. null when there are not two. */
export function valueChange(rows) {
  const have = rows.filter(r => Number.isFinite(r.value)), a = have[0], b = have.at(-1);
  if (have.length < 2) return null;
  const known = Number.isFinite(a.net) && Number.isFinite(b.net), change = b.value - a.value, flows = known ? b.net - a.net : null;
  return { from: a.date, to: b.date, change, flows, market: known ? change - flows : null, cash: Number.isFinite(b.cash) ? b.cash : null, cashPct: Number.isFinite(b.cash) && b.value > 0 ? 100 * b.cash / b.value : null };
}
/** The value as it would have been from the first day had nothing been put in or taken out since: only the returns. */
export function steadyRows(rows) {
  let at = null;
  return rows.map(r => {
    if (!Number.isFinite(r.value)) return { ...r, steady: null };
    at = at === null ? r.value : Number.isFinite(r.daily) ? at * (1 + r.daily / 100) : at;
    return { ...r, steady: Math.round(at) };
  });
}
export function valueStory(rows, money) {
  const c = valueChange(rows);
  if (!c) return '';
  const part = (name, v, cls = '') => `<span>${name} <b class="${cls}"><bdi>${v}</bdi></b></span>`, sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + money(Math.abs(v)), tone = v => (v > 0 ? 'is-gain' : v < 0 ? 'is-loss' : '');
  return `<p class="value-story"><span class="sub">${dayLabel(c.from)} עד ${dayLabel(c.to)}</span>${part('השווי השתנה ב־', sign(c.change))}${c.flows === null ? '' : part(c.flows < 0 ? 'משיכות נטו' : 'הפקדות נטו', sign(c.flows)) + part(c.market < 0 ? 'הפסד מהשוק' : 'רווח מהשוק', sign(c.market), tone(c.market))}${c.cashPct === null ? '' : part('במזומן', `${Math.round(c.cashPct)}% (${money(c.cash)})`)}</p>`;
}
export function valuePlot({ rows, show, money, width, height, marks, markLabel, more = () => [] }) {
  const s = showOf(show), net = s.flows && rows.some(r => Number.isFinite(r.net)), cash = s.cash && rows.some(r => Number.isFinite(r.cash));
  const list = steadyRows(rows).map(r => ({ ...r, paper: Number.isFinite(r.cash) && Number.isFinite(r.value) ? Math.max(0, r.value - r.cash) : null }));   // the cash of the log can pass the broker's value by a little
  const lines = [{ key: 'value', label: 'שווי התיק', color: 'var(--accent)' }, ...(cash ? [{ key: 'paper', label: 'מתוכו בניירות', color: '#0891b2' }] : []), ...(net ? [{ key: 'net', label: 'הפקדות נטו', color: '#ea580c', dash: true }] : []), ...(s.steady ? [{ key: 'steady', label: 'כאילו לא הופקד ולא נמשך', color: '#64748b', dash: true }] : [])];
  const flows = net ? rows.slice(1).filter(r => r.flow).map(r => ({ date: r.date, v: r.flow })) : [];
  return timeChart({ rows: list, lines, flows, flowLabel: 'למטה: הפקדות מעל הקו, משיכות מתחתיו', marks, markLabel, width, height, money, label: 'שווי התיק לאורך זמן',
    more: r => [cash && Number.isFinite(r.cash) ? ['מזומן', money(r.cash)] : null, r.flow ? [r.flow > 0 ? 'הפקדה' : 'משיכה', money(Math.abs(r.flow))] : null, ...more(r)].filter(Boolean) });
}
/** The whole of it in a box: what is shown is chosen by chips, and set(show) keeps the choice. */
export function valueCard(box, { rows, ui, set, money, ...rest }) {
  const show = showOf(ui), has = { flows: rows.some(r => Number.isFinite(r.net)), cash: rows.some(r => Number.isFinite(r.cash)), steady: rows.some(r => Number.isFinite(r.daily)) };
  box.innerHTML = `${valueStory(rows, money)}<div class="value-tools"><div class="inv-chips" role="group" aria-label="מה להציג על הגרף">${Object.entries(SHOWS).filter(([k]) => has[k]).map(([k, l]) => `<button type="button" class="inv-chip" data-value-show="${k}" aria-pressed="${!!show[k]}">${l}</button>`).join('')}</div><span class="board-tools"><button type="button" class="btn-ghost" data-tx-open="deposit">+ הפקדה</button><button type="button" class="btn-ghost" data-tx-open="withdrawal">+ משיכה</button></span></div><div data-value-plot></div>`;
  const plot = box.querySelector('[data-value-plot]');
  plot.innerHTML = valuePlot({ rows, show, money, width: plot.clientWidth, ...rest });
  box.querySelector('.inv-chips').addEventListener('click', e => { const k = e.target.closest('[data-value-show]')?.dataset.valueShow; if (k) set({ ...show, [k]: !show[k] }); });
}

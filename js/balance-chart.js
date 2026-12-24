// The chart of a calculator over the years: the balance, and in the plans that are saved into, how much of it was put in and how
// much was earned. One colour in two strengths with a thin line between them, and the two words on the areas themselves (the
// user's choice). Pure: it returns HTML.
import { timeMarks } from './time-axis.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const PAD = { l: 58, r: 12, t: 14, b: 28 };

/** Round sums for the scale, up to one that holds `max`: at most six of them. */
export function niceScale(max) {
  const raw = Math.max(max, 1) / 5, ten = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * ten).find(s => s >= raw * (1 - 1e-9));
  const n = Math.max(1, Math.ceil(max / step - 1e-9));
  return Array.from({ length: n + 1 }, (_, i) => i * step);
}
export const shortSum = v => (v >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : String(+v.toFixed(1)));
/** The months that are drawn and pointed at: every one in a short plan, the ends of the years in a long one, and the last. */
export function monthsOf(last) {
  const step = last <= 36 ? 1 : 12, out = [];
  for (let m = 0; m < last; m += step) out.push(m);
  return [...out, last];
}

/** Where a month and a sum stand. A goal far over the plan would flatten it, so it is drawn only when it is near. */
export function balancePlot({ series, deposits, goal, rival, max = 0, w = 520, h = 260 }) {
  const peak = Math.max(1, max, ...series, ...(deposits || []), ...(rival || [])), near = goal > 0 && goal <= peak * 1.6;
  const ticks = niceScale(near ? Math.max(peak, goal) : peak), top = ticks.at(-1), last = Math.max(1, series.length - 1, (rival?.length || 0) - 1);
  return { ticks, near, last, x: m => PAD.l + m / last * (w - PAD.l - PAD.r), y: v => PAD.t + (1 - v / top) * (h - PAD.t - PAD.b), monthAt: px => (px - PAD.l) / (w - PAD.l - PAD.r) * last };
}

/** changes: [{ month, type, amount }] of the deposits · sign: of the currency · money: a sum in words */
export function balanceChart(d, { sign = '₪', money = String } = {}) {
  const { series, deposits, goal, rival, changes = [], w = 520, h = 260 } = d, P = balancePlot(d), n = v => v.toFixed(1), end = series.length - 1, months = monthsOf(end);
  const path = (list, at = monthsOf(list.length - 1)) => at.map((m, i) => `${i ? 'L' : 'M'}${n(P.x(m))},${n(P.y(list[m]))}`).join(' ');
  const back = f => [...months].reverse().map(m => `L${n(P.x(m))},${n(P.y(f(m)))}`).join(' ');
  const text = (x, y, s, cls, anchor = 'middle') => `<text x="${n(x)}" y="${n(y)}" class="${cls}" direction="rtl" text-anchor="${anchor}">${s}</text>`, iso = s => `\u2066${esc(s)}\u2069`;
  const grid = P.ticks.map(v => `<line x1="${PAD.l}" x2="${w - PAD.r}" y1="${n(P.y(v))}" y2="${n(P.y(v))}" class="chart-grid"/><text x="${PAD.l - 8}" y="${n(P.y(v))}" class="chart-sum" direction="ltr" text-anchor="end" dominant-baseline="middle">${esc(sign + shortSum(v))}</text>`).join('');
  const times = timeMarks(P.last, Math.max(3, Math.floor((w - PAD.l - PAD.r) / 76))).map(([m, t]) => { const x = P.x(m); return `<line x1="${n(x)}" x2="${n(x)}" y1="${h - PAD.b}" y2="${h - PAD.b + 4}" class="chart-tick"/>${text(x, h - 8, t, 'chart-when', x > w - 34 ? 'start' : 'middle')}`; }).join('');
  let areas, words = '', marks = '';
  if (!deposits) areas = `<path class="chart-area" d="${path(series)} ${back(() => 0)} Z"/>`;
  else {
    const low = series.map((v, m) => Math.min(v, deposits[m]));   // after a loss the balance is under what was put in
    areas = `<path class="chart-area is-in" d="${path(low)} ${back(() => 0)} Z"/><path class="chart-area is-gain" d="${path(series)} ${back(m => low[m])} Z"/><path class="chart-split" d="${path(deposits)}"/>`;
    // The words stand where their area is high enough for them, as far to the end as there is room.
    const word = (name, hi, lo) => {
      const m = [...months].reverse().find(m => P.x(m) <= P.x(end) - 44 && [-26, 26].every(dx => { const at = months.reduce((a, b) => (Math.abs(P.x(b) - P.x(m) - dx) < Math.abs(P.x(a) - P.x(m) - dx) ? b : a)); return P.y(lo(at)) - P.y(hi(at)) >= 30; }));
      return m === undefined ? '' : text(P.x(m), (P.y(hi(m)) + P.y(lo(m))) / 2 + 4.5, name, 'chart-word');
    };
    // A plan that ends in a loss: what is left of the money, and what is missing up to what was put in.
    const lost = series[end] < deposits[end];
    words = lost ? word('הפסד', m => deposits[m], m => low[m]) + word('שווי', m => low[m], () => 0) : word('רווח', m => series[m], m => low[m]) + word('הפקדות', m => low[m], () => 0);
    // Where the deposits change: a dot on the line, and the new sum over it when it does not touch its neighbour's.
    const at = m => { const b = months.findIndex(x => x >= m), a = Math.max(0, b - 1), f = months[b] === months[a] ? 0 : (m - months[a]) / (months[b] - months[a]); return series[months[a]] + f * (series[months[b]] - series[months[a]]); };
    let from = PAD.l - 30;
    marks = [...changes].filter(e => e.month >= 1 && e.month - 1 <= end).sort((a, b) => a.month - b.month).map(e => {
      const x = P.x(e.month - 1), y = P.y(at(e.month - 1)), said = `${iso(money(e.amount))} ${e.type === 'monthly' ? 'בחודש' : 'חד־פעמי'}`, half = said.length * 3.1, fits = w >= 480 && x - half > from && x + half < w && y > 58;
      if (fits) from = x + half + 6;
      return `<g class="chart-change">${fits ? `<line x1="${n(x)}" x2="${n(x)}" y1="${n(y - 6)}" y2="${n(y - 26)}"/>${text(x, y - 32, said, '')}` : ''}<circle cx="${n(x)}" cy="${n(y)}" r="3.5"/></g>`;
    }).join('');
  }
  const gy = P.near ? P.y(goal) : 0;
  const target = P.near ? `<g class="chart-goal"><line x1="${PAD.l}" x2="${w - PAD.r}" y1="${n(gy)}" y2="${n(gy)}"/>${text(PAD.l + 6, gy < PAD.t + 16 ? gy + 16 : gy - 7, `יעד ${iso(money(goal))}`, '', 'end')}</g>` : '';
  const said = deposits ? `. בסוף ${money(series[end])}, מתוכם ${money(deposits[end])} הפקדות` : '';
  return `<svg class="balance" viewBox="0 0 ${w} ${h}" role="img" tabindex="0" aria-label="${esc('גרף לאורך זמן' + said + '. חיצים מראים ערכים.')}"><g class="chart-lines">${grid}${times}</g>${areas}${target}<path class="chart-line" d="${path(series)}"/><path class="chart-rival" d="${rival ? path(rival) : ''}"/>${marks}${words}<line class="chart-cross" y1="${PAD.t}" y2="${h - PAD.b}" x1="0" x2="0" visibility="hidden"/></svg><div class="chart-tip" hidden></div>`;
}

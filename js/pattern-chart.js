// A small candle chart of a trade: the days before it, the plan, and once it is open also what followed. Draws SVG text from what it is given.
import { sma } from './indicators.js';
import { VIEW } from './patterns.js';

const AHEAD = 60;   // days drawn after the entry
/** A chart of a purchase as a drawing. Until it is open nothing in it depends on what followed: the scale is of the days before and of the plan.
 *  trade: { plan: { side, entry, stop, target }, out, won }. grow: once it is open, the scale opens to all the days it was held, and the entry is marked. */
export function patternChart(f, trade, open, { w = 480, h = 305, grow = false } = {}) {
  const { plan, out } = trade, all = open && grow, first = f.at - VIEW + 1, step = w / (VIEW + Math.max(AHEAD, all ? out.at + 6 : 0)), before = f.bars.slice(first, f.at + 1 + (all ? out.at + 1 : 0)), lo = Math.min(plan.stop, ...before.map(b => b[3])), hi = Math.max(plan.target, ...before.map(b => b[2])), pad = (hi - lo) * 0.05;
  const x = i => (i - first + 0.5) * step, y = v => h * (1 - (v - lo + pad) / (hi - lo + 2 * pad)), n = v => v.toFixed(1), from = x(f.at) + step / 2, wide = Math.max(1, step * 0.68);
  const candles = (a, b) => ['up', 'down'].map(k => { let wick = '', body = ''; for (let i = a; i <= b; i++) { const [, o, t, l, c] = f.bars[i]; if ((c >= o) !== (k === 'up')) continue; const top = y(Math.max(o, c)); wick += `M${n(x(i))} ${n(y(t))}V${n(y(l))}`; body += `M${n(x(i) - wide / 2)} ${n(top)}h${n(wide)}v${n(Math.max(1, y(Math.min(o, c)) - top))}h${n(-wide)}z`; } return `<path class="tc-wick is-${k}" d="${wick}"/><path class="tc-body is-${k}" d="${body}"/>`; }).join('');
  const last = open ? f.at + 1 + out.at : f.at, closes = f.bars.slice(0, last + 1).map(b => b[4]), line = (len, cls, a, b) => { const v = sma(closes, len); let d = ''; for (let i = a; i <= b; i++) if (v[i] !== null) d += `${d ? 'L' : 'M'}${n(x(i))} ${n(y(v[i]))}`; return `<path class="pt-avg ${cls}" d="${d}"/>`; };
  const zone = (a, b, cls) => `<rect class="tc-zone ${cls}" x="${n(from)}" y="${n(Math.min(y(a), y(b)))}" width="${n(w - from)}" height="${n(Math.abs(y(a) - y(b)))}"/>`;
  const after = open ? `<g class="pt-after">${candles(f.at + 1, last)}${line(200, 'is-long', f.at, last)}${line(50, '', f.at, last)}</g><circle class="pt-end" cx="${n(x(last))}" cy="${n(Math.max(6, Math.min(h - 6, y(out.exit ?? f.bars[last][4]))))}" r="5"/>${all ? `<circle class="pt-in" cx="${n(x(f.at + 1 + (out.start ?? 0)))}" cy="${n(y(out.fill ?? plan.entry))}" r="5"/>` : ''}` : '';
  return `<svg class="tc pt-chart${open ? ` is-open ${trade.won ? 'is-won' : 'is-lost'}` : ''}" viewBox="0 0 ${w} ${h}" direction="ltr" aria-hidden="true">${zone(plan.target, plan.entry, 'is-target')}${zone(plan.entry, plan.stop, 'is-stop')}<line class="tc-now" x1="${n(from)}" x2="${n(from)}" y1="0" y2="${h}"/>${candles(first, f.at)}${line(200, 'is-long', first, f.at)}${line(50, '', first, f.at)}${after}</svg>`;
}

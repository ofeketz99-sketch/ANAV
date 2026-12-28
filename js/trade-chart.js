// A candlestick chart with indicators and a position drawn on it, as on a trading platform: green from the entry to the
// target, red to the stop, and lines that can be dragged. Draws SVG text from what it is given; training-view.js wires it.
import { closes, sma, ema, rsi, stochRsi, macd } from './indicators.js';

/** The indicators to choose from: [key, name, colour, on the price itself?, class of its line]. The exponential averages are dashed, and
    the longest average is thicker. */
export const INDICATORS = [
  ['sma20', 'ממוצע 20', 'var(--c2)', true], ['sma50', 'ממוצע 50', 'var(--c1)', true], ['sma150', 'ממוצע 150', 'var(--c3)', true], ['sma200', 'ממוצע 200', 'var(--c4)', true, 'is-long'],
  ['ema9', 'EMA 9', 'var(--c2)', true, 'is-dash'], ['ema21', 'EMA 21', 'var(--c4)', true, 'is-dash'], ['rsi', 'RSI', 'var(--c1)', false], ['stoch', 'Stoch RSI', 'var(--c1)', false], ['macd', 'MACD', 'var(--c1)', false],
];
/** All that was chosen, computed over every bar given (never past them): { key: list or { … } }. */
export function computeAll(bars, show) {
  const v = closes(bars), out = {};
  for (const k of show) {
    const m = /^(sma|ema)(\d+)$/.exec(k);
    if (m) out[k] = (m[1] === 'sma' ? sma : ema)(v, Number(m[2]));
    else if (k === 'rsi') out.rsi = rsi(v);
    else if (k === 'stoch') out.stoch = stochRsi(v);
    else if (k === 'macd') out.macd = macd(v);
  }
  return out;
}
export function niceTicks(lo, hi, n = 6) {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw), out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(8)));
  return out;
}
const AXIS = 62, TOP = 10, GAP = 8;
const num = v => (Math.abs(v) >= 1000 ? v.toFixed(0) : v.toFixed(2));
// Kept left to right inside a Hebrew sentence.
const apart = t => '\u2066' + t + '\u2069';
const pct = v => apart((v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1) + '%');

/** Which days are shown: { first, room }. n: days before the decision · future: places after it · shown: days that went by since.
    A position that is held keeps the last candle at 70% of the width at most: what is right of it (room) is where its lines are read and pulled. */
export function daysShown({ at, n, future, shown, holding }) {
  const room = holding ? Math.ceil((n + future) * 0.3) : 3;
  return { first: Math.max(0, at - n + 1 + Math.max(0, shown + room - future)), room };
}
/** Where everything stands. off: how much of the first bar has already gone by (0 to 1), while the chart slides · first: index of the first bar shown · slots: places for bars, the empty future included. */
export function layout({ bars, first, slots, width, height, plan, show, hold, edit, held, off = 0, roomy = false }) {
  const panes = ['rsi', 'stoch', 'macd'].filter(k => show.includes(k)), sub = panes.length ? Math.max(44, Math.min(74, height * 0.14)) : 0;
  const plotW = width - AXIS, priceH = height - 22 - panes.length * (sub + GAP), step = plotW / slots, seen = bars.slice(first);
  let range = hold;
  if (!range) {
    const all = [...seen.map(b => b[3]), ...seen.map(b => b[2]), ...(plan ? [plan.stop, plan.target, plan.entry] : []), ...(held?.path || []).filter((p, i, l) => !l[i + 1] || l[i + 1].from > first).flatMap(p => [p.stop, p.target])];
    const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo || 1) * (edit || roomy ? 0.14 : 0.06);   // room to pull a line into
    range = [Math.max(0, lo - pad), hi + pad];
  }
  const [lo, hi] = range;
  return {
    width, height, plotW, priceH, step, first, off, range, panes, sub, x: i => (i - first - off + 0.5) * step, y: v => TOP + (priceH - TOP) * (1 - (v - lo) / (hi - lo)),
    price: y => lo + (hi - lo) * (1 - (y - TOP) / (priceH - TOP)), paneTop: k => priceH + GAP + panes.indexOf(k) * (sub + GAP),
  };
}
// ── Dragging a line ──
const LEAST = 0.5, MOST = 1000;   // the prices a line can be dragged to before the entry
export const mostOf = price => Math.max(MOST, price * 10);   // a held position may have gone up many times over, and its lines go on from there
/** Where a dragged line lands: [price, free]. Free is false when another line, or the end of the prices, stopped it. */
export function dragTo(plan, line, price, [lo, hi]) {
  const { side, entry, stop, target } = plan, gap = Math.min((hi - lo) / 200, Math.abs(target - stop) / 4), above = (line === 'target') === side > 0;
  const [a, b] = line === 'entry' ? [Math.min(stop, target) + gap, Math.max(stop, target) - gap] : above ? [entry + gap, MOST] : [LEAST, entry - gap], v = Math.max(a, Math.min(b, price));
  // Close to the last price, the entry holds on to it.
  return [line === 'entry' && Math.abs(v - 100) < (hi - lo) / 80 && a <= 100 && b >= 100 ? 100 : Number(v.toFixed(2)), v === price];
}
/** The same for a position that is already held. was: the lines before · price: the last close. The stop only comes closer to the price, unless it is loose. */
export function holdTo(plan, was, line, price, last, [lo, hi], loose = false) {
  const up = plan.side > 0, gap = (hi - lo) / 200, above = (line === 'target') === up, near = above ? last + gap : last - gap;
  // A line the price is already past, or closer to than the gap, stays where it was until it is pulled away.
  const [a, b] = line === 'target' ? (up ? [near, mostOf(last)] : [Math.min(LEAST, last / 10), near]) : up ? [loose ? LEAST : was.stop, Math.max(was.stop, near)] : [Math.min(was.stop, near), loose ? mostOf(last) : was.stop], v = Math.max(a, Math.min(b, price));
  return [Number(v.toFixed(2)), v === price];
}
/** How deep a height on the chart is inside its edge: 0 to 1 at the top, 0 to -1 at the bottom. */
export const edgeOf = (y, L) => {
  const near = Math.min(40, L.priceH * 0.09);   // less than the room left there, so that a line at rest is never inside it
  return y < TOP + near ? Math.min(1, (TOP + near - y) / near) : y > L.priceH - near ? -Math.min(1, (y - L.priceH + near) / near) : 0;
};
/** The scale after a line was held at the edge for a while: it opens that way, faster the deeper it is, and the other end stays. */
export function stretch([lo, hi], edge, seconds, most = MOST) {
  const more = (hi - lo) * (Math.exp((0.1 + 0.6 * edge * edge) * seconds) - 1);
  return edge > 0 ? [lo, Math.max(hi, Math.min(most * 1.05, hi + more))] : edge < 0 ? [Math.max(0, lo - more), hi] : [lo, hi];
}
/** The price at a height, kept inside the chart. */
export const priceAt = (y, L) => L.price(Math.max(TOP + 4, Math.min(L.priceH - 6, y)));
const path = (list, L, y) => {
  let d = '', pen = false;
  for (let i = Math.max(0, L.first); i < list.length; i++) {
    if (list[i] === null) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${L.x(i).toFixed(1)} ${y(list[i]).toFixed(1)}`;
    pen = true;
  }
  return d;
};
function candles(bars, L, now) {
  const w = Math.max(1, Math.min(13, L.step * 0.68)), part = { up: ['', ''], down: ['', ''] };
  for (let i = L.first; i < bars.length; i++) {
    const [, o, h, l, c] = bars[i], x = L.x(i), p = part[c >= o ? 'up' : 'down'], top = L.y(Math.max(o, c)), hgt = Math.max(1, L.y(Math.min(o, c)) - top);
    p[0] += `M${x.toFixed(1)} ${L.y(h).toFixed(1)}V${L.y(l).toFixed(1)}`;
    p[1] += `M${(x - w / 2).toFixed(1)} ${top.toFixed(1)}h${w.toFixed(1)}v${hgt.toFixed(1)}h${(-w).toFixed(1)}z`;
  }
  return Object.entries(part).map(([k, [wick, body]]) => `<path class="tc-wick is-${k}" d="${wick}"/><path class="tc-body is-${k}" d="${body}"/>`).join('');
}
// Labels keep apart from each other; the lines stay in their true place.
export function spread(at, gap, lo, hi) {
  const order = at.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), y = order.map(o => o[0]);
  for (let k = 0; k < 30; k++) {
    for (let i = 1; i < y.length; i++) { const d = gap - (y[i] - y[i - 1]); if (d > 0) { y[i - 1] -= d / 2; y[i] += d / 2; } }
    y[0] = Math.max(lo, y[0]); y[y.length - 1] = Math.min(hi, y[y.length - 1]);
  }
  const out = [];
  order.forEach(([, i], k) => { out[i] = y[k]; });
  return out;
}
const span = (L, { from, to }) => { const x0 = Math.max(0, L.x(from) - L.step / 2); return [x0, Math.max(x0 + 6, Math.min(L.plotW, L.x(to) + L.step / 2))]; };
// A position that is held: the lines as they stood until now, a step at each decision, and from the last price on what is still ahead,
// green up to the target, amber down to the stop, and what the stop already keeps.
const ahead = (L, o) => span(L, { from: o.held.now + 1, to: Math.max(o.held.now + 1, o.to) });
function heldZones(plan, L, o) {
  const [x0, x1] = ahead(L, o), price = o.bars[o.held.now][4], box = (k, a, b) => `<rect class="tc-zone is-${k}" x="${x0.toFixed(1)}" y="${Math.min(L.y(a), L.y(b)).toFixed(1)}" width="${(x1 - x0).toFixed(1)}" height="${Math.abs(L.y(a) - L.y(b)).toFixed(1)}"/>`;
  return ((plan.target - price) * plan.side > 0 ? box('target', price, plan.target) : '') + box('give', price, plan.stop) + ((plan.stop - plan.entry) * plan.side > 0 ? box('kept', plan.stop, plan.entry) : '');
}
function heldSteps(L, { path: list, now }) {
  const x = i => Math.max(0, L.x(i) - L.step / 2), end = x(now + 1);
  return [['target', 'target'], ['stop', 'stop'], ['avg', 'entry']].map(([k, cls]) => `<path class="tc-step is-${cls}" d="${list.map((p, i) => `${i ? 'V' : `M${x(p.from).toFixed(1)} `}${L.y(p[k]).toFixed(1)}H${(list[i + 1] ? Math.min(end, x(list[i + 1].from)) : end).toFixed(1)}`).join('')}"/>`).join('');
}
// The two areas go behind the candles; the lines and the labels in front of them.
function zones(plan, L, o) {
  const [x0, x1] = span(L, o), w = x1 - x0, y = { target: L.y(plan.target), entry: L.y(plan.entry), stop: L.y(plan.stop) }, risk = o.risk || Math.abs(plan.entry - plan.stop), box = (k, a, b) => `<rect class="tc-zone is-${k}" x="${x0.toFixed(1)}" y="${Math.min(a, b).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.abs(a - b).toFixed(1)}"/>`;
  // Faint lines at every whole R on the way to the target.
  let steps = '';
  const total = Math.abs(plan.target - plan.entry) / risk;
  if (total <= 12) for (let n = 1; n < total - 0.05; n++) steps += `<line class="tc-r" x1="${x0}" x2="${x1}" y1="${L.y(plan.entry + plan.side * n * risk)}" y2="${L.y(plan.entry + plan.side * n * risk)}"/>`;
  // A stop that was moved past the entry keeps a gain, so there is no loss to paint.
  return box('target', y.entry, y.target) + ((plan.entry - plan.stop) * plan.side > 0 ? box('stop', y.entry, y.stop) : '') + steps;
}
function position(plan, L, o) {
  const { edit, exit, risk } = o, open = o.held?.open, [x0, x1] = open ? ahead(L, o) : span(L, o), w = x1 - x0, total = Math.abs(plan.target - plan.entry) / (risk || Math.abs(plan.entry - plan.stop));
  const kinds = ['target', 'entry', 'stop'], y = Object.fromEntries(kinds.map(k => [k, L.y(plan[k])]));
  const text = {
    target: `יעד ${pct(plan.side * (plan.target / plan.entry - 1) * 100)} · ${apart(total.toFixed(1) + 'R')}`,
    entry: plan.side > 0 ? 'כניסה, לונג' : 'כניסה, שורט',
    stop: `סטופ ${pct(plan.side * (plan.stop / plan.entry - 1) * 100)}`,
  };
  if (open) Object.assign(text, o.held.text);
  // A narrow area, as on a phone, has room for short labels only.
  const narrow = w < 150, half = narrow ? 30 : 64, short = { target: apart(total.toFixed(1) + 'R'), entry: 'כניסה', stop: pct(plan.side * (plan.stop / plan.entry - 1) * 100), ...(open ? o.held.short : {}) };
  const at = spread(kinds.map(k => y[k]), 24, 14, L.priceH - 12), mid = Math.min(L.plotW - half - 2, Math.max(half + 2, x0 + w / 2 + (narrow ? 4 : 0)));
  return `<g class="tc-pos">${o.held ? heldSteps(L, o.held) : x0 > 0 ? ['target', 'stop'].map(k => `<line class="tc-back is-${k}" x1="0" x2="${x0.toFixed(1)}" y1="${y[k].toFixed(1)}" y2="${y[k].toFixed(1)}"/>`).join('') : ''}${kinds.map(k => `<line class="tc-line is-${k}" x1="${x0.toFixed(1)}" x2="${x1.toFixed(1)}" y1="${y[k].toFixed(1)}" y2="${y[k].toFixed(1)}"/><line class="tc-guide is-${k}" x1="${x1.toFixed(1)}" x2="${L.plotW}" y1="${y[k].toFixed(1)}" y2="${y[k].toFixed(1)}"/>`).join('')}
    ${exit ? `<line class="tc-path ${exit.good ? 'is-target' : 'is-stop'}" x1="${L.x(exit.start)}" y1="${L.y(exit.fill)}" x2="${L.x(exit.at)}" y2="${L.y(exit.price)}"/><circle class="tc-dot ${exit.good ? 'is-target' : 'is-stop'}" cx="${L.x(exit.at)}" cy="${L.y(exit.price)}" r="5"/>` : ''}
    ${!edit && !open && (o.held || w < (L.plotW < 400 ? 60 : 170)) ? '' : kinds.map((k, i) => `<g class="tc-label is-${k}" transform="translate(${mid.toFixed(1)} ${at[i].toFixed(1)})"><rect x="${-half}" y="-11" width="${2 * half}" height="22" rx="11"/><text y="4">${(narrow ? short : text)[k]}</text></g>`).join('')}
    ${edit ? kinds.filter(k => !edit.length || edit.includes(k)).map(k => `<rect class="tc-grab" data-line="${k}" x="${x0.toFixed(1)}" y="${(y[k] - 15).toFixed(1)}" width="${(L.width - x0).toFixed(1)}" height="30"/>`).join('') : ''}</g>`;
}
function pane(k, L, data) {
  const top = L.paneTop(k), h = L.sub, name = { rsi: 'RSI 14', stoch: 'Stoch RSI 14, 3, 3', macd: 'MACD 12, 26, 9' }[k];
  let y, lines = '', levels = [], last = [];
  if (k === 'macd') {
    const { line, signal, hist } = data.macd, seen = [line, signal, hist].flatMap(l => l.slice(L.first)).filter(v => v !== null), m = Math.max(1e-6, ...seen.map(Math.abs)) * 1.1;
    y = v => top + h / 2 - v / m * (h / 2);
    const w = Math.max(1, L.step * 0.6);
    let up = '', down = '';
    for (let i = L.first; i < hist.length; i++) if (hist[i] !== null) { const a = y(Math.max(0, hist[i])), b = Math.max(0.5, Math.abs(y(hist[i]) - y(0))), d = `M${(L.x(i) - w / 2).toFixed(1)} ${a.toFixed(1)}h${w.toFixed(1)}v${b.toFixed(1)}h${(-w).toFixed(1)}z`; if (hist[i] >= 0) up += d; else down += d; }
    lines = `<path class="tc-hist is-up" d="${up}"/><path class="tc-hist is-down" d="${down}"/><path class="tc-ind" style="stroke:var(--c1)" d="${path(line, L, y)}"/><path class="tc-ind" style="stroke:var(--c2)" d="${path(signal, L, y)}"/>`;
    levels = [0];
    last = [[line.at(-1), 'var(--c1)'], [signal.at(-1), 'var(--c2)']];
  } else {
    y = v => top + 4 + (h - 8) * (1 - v / 100);
    levels = k === 'rsi' ? [30, 70] : [20, 80];
    lines = `<rect class="tc-band" x="0" width="${L.plotW}" y="${y(levels[1])}" height="${y(levels[0]) - y(levels[1])}"/>` + (k === 'rsi' ? `<path class="tc-ind" style="stroke:var(--c1)" d="${path(data.rsi, L, y)}"/>` : `<path class="tc-ind" style="stroke:var(--c1)" d="${path(data.stoch.k, L, y)}"/><path class="tc-ind" style="stroke:var(--c2)" d="${path(data.stoch.d, L, y)}"/>`);
    last = k === 'rsi' ? [[data.rsi.at(-1), 'var(--c1)']] : [[data.stoch.k.at(-1), 'var(--c1)'], [data.stoch.d.at(-1), 'var(--c2)']];
  }
  return `<g class="tc-pane"><line class="tc-split" x1="0" x2="${L.width}" y1="${top - GAP / 2}" y2="${top - GAP / 2}"/>${levels.map(v => `<line class="tc-level" x1="0" x2="${L.plotW}" y1="${y(v)}" y2="${y(v)}"/><text class="tc-tick" x="${L.plotW + 8}" y="${y(v) + 4}">${v}</text>`).join('')}${lines}
    <text class="tc-name" x="8" y="${top + 13}">${name} ${last.map(([v, c]) => (v === null || v === undefined ? '' : `<tspan style="fill:${c}" dx="6">${v.toFixed(k === 'macd' ? 2 : 0)}</tspan>`)).join('')}</text></g>`;
}
/** o: { bars, first, slots, width, height, plan, show, data, edit, from, to, exit, cut, hold, mark, acts, risk, dates, label } · cut: the last bar known when deciding.
 *  edit: true, or the names of the lines that can be dragged · acts: [{ i, kind }], the bars at which something was decided, numbered in their order ·
 *  held: { open, now, path, text, short } for a position that is managed: the last bar, the lines along the way (training-manage.js) and the words on them · risk: that of the plan, when the stop was moved. */
export function tradeChart(o) {
  const L = layout(o), { bars, show, plan } = o, data = o.data || computeAll(bars, show), last = bars.at(-1), ticks = niceTicks(...L.range, Math.max(3, Math.round(L.priceH / 62)));
  const tags = [...(plan ? ['target', 'entry', 'stop'].map(k => [k, plan[k]]) : []), ...(plan && Math.abs(last[4] - plan.entry) < 0.005 ? [] : [['last', last[4]]])];
  const tagY = spread(tags.map(([, v]) => L.y(v)), 21, 10, L.priceH - 8), over = INDICATORS.filter(i => i[3] && show.includes(i[0]));
  const days = [];
  for (let i = L.first; i < L.first + o.slots; i++) if ((i - o.cut) % 20 === 0 && L.x(i) > 26 && L.x(i) < L.plotW - 20) days.push([L.x(i), o.dates ? (bars[i] ? bars[i][0].slice(2).split('-').reverse().join('/') : '') : i === o.cut ? 'היום' : (i > o.cut ? '+' : '−') + Math.abs(i - o.cut)]);
  const every = Math.ceil(days.length * (o.dates ? 62 : 42) / L.plotW), zero = days.findIndex(d => d[1] === 'היום');
  const mark = (o.mark || []).filter(m => m.i >= L.first && bars[m.i]).map(m => `<g class="tc-mark" transform="translate(${L.x(m.i).toFixed(1)} ${(L.y(bars[m.i][2]) - 13).toFixed(1)})"><circle r="8"/><text y="4">!</text></g>`).join('') + (o.acts || []).map(({ i, kind }, k) => (i < L.first || !bars[i] ? '' : `<g class="tc-mark is-act is-${kind}" transform="translate(${L.x(i).toFixed(1)} ${Math.min(L.priceH - 10, L.y(bars[i][3]) + 14).toFixed(1)})"><circle r="8"/><text y="4">${k + 1}</text></g>`)).join('');
  const svg = `<svg class="tc" width="${L.width}" height="${L.height}" viewBox="0 0 ${L.width} ${L.height}" direction="ltr" role="img" aria-label="${o.label}">
    ${ticks.map(v => `<line class="tc-grid" x1="0" x2="${L.plotW}" y1="${L.y(v).toFixed(1)}" y2="${L.y(v).toFixed(1)}"/>${tagY.some(y => Math.abs(y - L.y(v)) < 22) ? '' : `<text class="tc-tick" x="${L.plotW + 8}" y="${(L.y(v) + 4).toFixed(1)}">${num(v)}</text>`}`).join('')}
    ${days.filter((_, i) => (i - Math.max(0, zero)) % every === 0).map(([x, t]) => `<line class="tc-grid" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="0" y2="${L.height - 20}"/><text class="tc-tick is-mid" x="${x.toFixed(1)}" y="${L.height - 5}">${t}</text>`).join('')}
    <rect class="tc-future" x="${(L.x(o.cut) + L.step / 2).toFixed(1)}" y="0" width="${Math.max(0, L.plotW - L.x(o.cut) - L.step / 2).toFixed(1)}" height="${L.height - 20}"/>
    <clipPath id="tcPrice"><rect width="${L.plotW}" height="${L.priceH}"/></clipPath><g clip-path="url(#tcPrice)">${plan ? (o.held?.open ? heldZones : zones)(plan, L, o) : ''}
    ${candles(bars, L)}${over.map(([k, , c, , cls = '']) => `<path class="tc-ind ${cls}" style="stroke:${c}" d="${path(data[k], L, L.y)}"/>`).join('')}</g>
    <line class="tc-now" x1="${(L.x(o.cut) + L.step / 2).toFixed(1)}" x2="${(L.x(o.cut) + L.step / 2).toFixed(1)}" y1="0" y2="${L.height - 20}"/>${mark}
    ${plan ? position(plan, L, o) : ''}
    ${L.panes.map(k => pane(k, L, data)).join('')}
    ${tags.map(([k, v], i) => `<g class="tc-tag is-${k}"${['target', 'entry', 'stop'].includes(k) && o.edit && (!o.edit.length || o.edit.includes(k)) ? ` data-line="${k}"` : ''} transform="translate(${L.plotW + 3} ${tagY[i].toFixed(1)})"><rect y="-10" width="${AXIS - 6}" height="20" rx="5"/><text x="${(AXIS - 6) / 2}" y="4">${num(v)}</text></g>`).join('')}
    <g class="tc-cross" hidden><line class="v" y1="0" y2="${L.height - 20}"/><line class="h" x1="0" x2="${L.plotW}"/></g>
  </svg>`;
  return { svg, L, data };
}

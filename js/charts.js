// The site's data charts, drawn as SVG: lines, areas, bars, rings, points, heat maps and tables, from the results of
// chart-data.js, and the value of the portfolio over time. Colours come from the tokens, so a chart follows the look.
// Every mark carries its details (data-tip), shown by one card under the pointer or on focus. Money is in agorot and cents.
import { CURRENCIES, signOf } from './money.js';
import { inLight, rgbOf } from './look.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
// In this fixed order (tokens.css), checked for colour blindness. A ninth part never gets a colour of its own.
export const COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map(i => `var(--c${i})`);
export const COLOR_NAMES = ['הצבע הראשי', 'ים', 'זהב', 'שזיף', 'תכלת', 'זית', 'אפור', 'ים עמוק'];
const colorAt = i => COLORS[((i % COLORS.length) + COLORS.length) % COLORS.length];
/** The colours names already have elsewhere (the sectors of the plan). Only when all have one and no two share it (but the grey of 0, for what has none of its own), and no other colour was chosen for the chart. */
export const tonesFor = (tones, names, chosen) => { const t = tones && !chosen ? names.map(n => tones[n]) : [], own = t.filter(Boolean); return t.length && t.every(Number.isInteger) && new Set(own).size === own.length ? t.map(i => `var(--c${i})`) : null; };
const UP = 'var(--gain-fill)', DOWN = 'var(--loss-fill)';

// ── Numbers ──
const LRM = '\u200e', SIGN = Object.fromEntries(Object.keys(CURRENCIES).map(c => [c, signOf(c)]));
const nf = d => new Intl.NumberFormat('he-IL', { maximumFractionDigits: d });
const nf0 = nf(0), nf1 = nf(1), nf2 = nf(2);
export function full(v, unit) {
  if (!Number.isFinite(v)) return '–';
  const a = Math.abs(v), neg = v < 0 ? LRM + '−' : '';
  if (SIGN[unit]) return neg + SIGN[unit] + (a < 1e5 && a % 100 ? nf2 : nf0).format(a / 100);
  if (unit === 'pct') return neg + nf2.format(a) + '%';
  if (unit === 'days') return nf1.format(v) + ' ימים';
  return neg + nf2.format(a);
}
// For an axis: short, with its unit when it is short too.
export function short(v, unit) {
  const neg = v < 0 ? '−' : '', a = Math.abs(v), m = SIGN[unit] ? a / 100 : a;
  const t = m >= 1e6 ? nf1.format(m / 1e6) + 'M' : m >= 1e4 ? nf0.format(m / 1e3) + 'K' : m >= 1e3 ? nf1.format(m / 1e3) + 'K' : (m < 10 ? nf2 : nf1).format(m);
  return neg + (SIGN[unit] || '') + t + (unit === 'pct' ? '%' : '');
}
/** Round steps that hold [lo, hi]. whole: steps of one or more (days, counts). */
export function niceTicks(lo, hi, n = 4, whole = false) {
  if (!(hi > lo)) { const pad = Math.abs(lo) * .05 || 1; lo -= pad; hi += pad; }
  const rough = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(rough));
  let step = [1, 2, 2.5, 5, 10].map(x => x * p).find(s => s >= rough - 1e-12);
  if (whole) step = Math.max(1, Math.ceil(step));
  const a = Math.floor(lo / step + 1e-9) * step, ticks = [];
  for (let v = a; v < hi + step - 1e-9 * step; v += step) { ticks.push(+v.toPrecision(12)); if (v >= hi - 1e-9) break; }
  return { lo: ticks[0], hi: ticks[ticks.length - 1], step, ticks };
}
/** One way to write a date everywhere: 05/03/26. dateLabel takes a moment in time instead of 2026-03-05. */
export const dateLabel = at => dayLabel(new Date(at).toLocaleDateString('sv'));
export const dayLabel = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
export function xLabel(x, grain) {
  if (!x) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return dayLabel(x);
  if (grain === 'month' && /^\d{4}-\d{2}$/.test(x)) return x.slice(5, 7) + '/' + x.slice(2, 4);
  return String(x);
}

// ── Pieces ──
// rows: [name, value, colour]. The colour is that of the mark on the chart, and is left out where there is only one.
const tip = (head, rows) => ` data-tip="${esc(JSON.stringify([String(head), rows.filter(Boolean).map(r => r.map(String))]))}" tabindex="0"`;
const ids = p => (p.ids?.length ? ` data-ids="${esc(p.ids.join(','))}"` : '');
const svg = (w, h, inner, label = '') => `<svg class="ch-svg" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="Heebo, Arial, sans-serif" role="group"${label ? ` aria-label="${esc(label)}"` : ''} direction="ltr">${inner}</svg>`;
const text = (x, y, s, o = {}) => `<text x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" text-anchor="${o.anchor || 'middle'}" font-size="${o.size || 12}" fill="var(${o.ink || '--ink-3'})"${o.extra || ''}>${esc(s)}</text>`;
const hline = (x1, x2, y, zero) => `<line x1="${x1}" x2="${x2}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(${zero ? '--line-strong' : '--line'})" stroke-opacity="${zero ? 1 : .55}"/>`;
const none = t => `<p class="ch-none">${t}</p>`;
const hebrew = s => /^[^A-Za-z\u0590-\u05FF]*[\u0590-\u05FF]/.test(s);
/** The lines a chart is compared with, above it: each with its own dashes and its value. */
const refLegend = (refs, unit) => (refs.length ? `<ul class="ch-legend is-refs">${refs.map((f, i) => `<li><i class="${i % 2 ? 'is-dots' : 'is-dashes'}"></i>${esc(f.label)} <b><bdi>${full(f.value, unit)}</bdi></b>${f.note ? `<span>${esc(f.note)}</span>` : ''}</li>`).join('')}</ul>` : '');
export const legendHtml = items => `<ul class="ch-legend">${items.map(([c, t]) => `<li><i style="background:${c}"></i>${esc(t)}</li>`).join('')}</ul>`;
// A bar with a rounded end, flat where it stands on the axis.
function bar(x, y0, y1, w, fill, round = true) {
  const top = Math.min(y0, y1), h = Math.max(1, Math.abs(y1 - y0)), r = round ? Math.min(4, w / 2, h) : 0, up = y1 <= y0;
  const d = up ? `M${x} ${top + h}V${top + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${top + h}Z` : `M${x} ${top}V${top + h - r}q0 ${r} ${r} ${r}h${w - 2 * r}q${r} 0 ${r} ${-r}V${top}Z`;
  return `<path class="ch-mark" d="${d.replace(/-?\d+\.\d{2,}/g, n => (+n).toFixed(1))}" fill="${fill}"/>`;
}

/** A chart of a chart-data.js result. width: of its box. Returns HTML. */
export function drawResult(r, cfg, width, height = 240) {
  const w = Math.max(260, Math.round(width || 520));
  if (r.errors) return `<p class="ch-none is-error">${r.errors.map(esc).join('<br>')}</p>`;
  if (cfg.type === 'kpi') { const s = r.series[0], p = s.points[0]; return `<button type="button" class="ch-kpi"${ids(p)}><strong>${full(p.y, s.unit)}</strong><small>${esc(s.name)} · ${r.count} רשומות</small></button>`; }
  if (cfg.type === 'table') return tableOf(r);
  if (cfg.type === 'scatter') return scatter(r, w, height, cfg);
  if (!r.xs?.length) return none('אין נתונים בטווח.');
  if (cfg.type === 'heatmap') return heat(r);
  const s = r.series[0], positive = s.points.filter(p => p.y > 0).length;
  // Many categories are read as a sorted list of bars with their names, not as thin slices or crowded columns.
  if (r.kind === 'cat' && r.series.length === 1 && ((cfg.type === 'donut' && positive > COLORS.length) || (cfg.type === 'bar' && r.xs.length > 10 && !r.ordered))) return rows(r, cfg, w, height);
  if (cfg.type === 'donut') return ring(r, cfg);
  // Two units never share one scale: each gets a plot of its own over the same dates, and the more there are the lower each is.
  const units = r.units, plots = units.map((u, i) => axes({ ...r, series: r.series.filter(x => x.axis === units.indexOf(u)) }, cfg, w, Math.max(units.length > 1 ? 112 : 0, Math.round(height * [1, .72, .54, .44][Math.min(3, units.length - 1)])), units.length > 1, r.series));
  return plots.join('');
}

// all: the series of every plot of the chart. The details under the pointer name them all, whichever plot it is on.
function axes(r, cfg, W, H, named, all = r.series) {
  const L = 52, R = 10, T = 12, B = 24, xs = r.xs, n = xs.length, unit = r.series[0].unit;
  const stacked = cfg.type === 'stacked', bars = cfg.type === 'bar' || stacked, whole = unit === 'days' || unit === 'count';
  let lo = Infinity, hi = -Infinity;
  if (stacked) xs.forEach((x, i) => { let p = 0, m = 0; for (const s of r.series) { const y = s.points[i].y || 0; if (y >= 0) p += y; else m += y; } hi = Math.max(hi, p); lo = Math.min(lo, m); });
  else for (const s of r.series) for (const p of s.points) if (Number.isFinite(p.y)) { hi = Math.max(hi, p.y); lo = Math.min(lo, p.y); }
  if (hi === -Infinity) return none('אין נתונים בטווח.');
  const refs = r.refs || [];
  for (const f of refs) { hi = Math.max(hi, f.value); lo = Math.min(lo, f.value); }
  if (bars || cfg.type === 'area') { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  const nt = niceTicks(lo, hi, 4, whole), Y = v => T + (1 - (v - nt.lo) / (nt.hi - nt.lo)) * (H - T - B);
  const slot = (W - L - R) / n, X = i => L + slot * (i + .5), base = Y(Math.max(nt.lo, Math.min(nt.hi, 0)));
  const single = r.series.length === 1 && !r.series[0].group, own = tonesFor(r.groupTones, all.map(s => s.group), cfg.color), colOf = s => own?.[all.indexOf(s)] || colorAt(all.indexOf(s) + (cfg.color || 0)), col = j => colOf(r.series[j]);   // its place among all of them, so that no two plots share a colour
  let g = nt.ticks.map(v => hline(L, W - R, Y(v), v === 0) + text(L - 7, Y(v) + 3.5, short(v, unit), { anchor: 'end' })).join('');
  const room = r.grain === 'month' && r.kind !== 'cat' ? 34 : r.grain && String(xs[0] ?? '').length > 7 ? 64 : 58, every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((W - L - R) / room))));
  xs.forEach((x, i) => { if ((n - 1 - i) % every === 0) { const t = xLabel(x, r.grain); g += text(Math.min(W - 26, X(i)), H - 6, t.length > 14 ? t.slice(0, 13) + '…' : t, { anchor: X(i) + 28 > W && every === 1 && slot > 80 ? 'end' : 'middle' }); } });
  const per = stacked ? 1 : r.series.length, bw = Math.max(1.5, Math.min(per > 1 ? 28 : 52, slot * (per > 1 ? .72 : .6) / per));
  if (!bars) r.series.forEach((s, j) => {
    let d = '', pen = false; const pts = s.points.map((p, i) => [i, p.y]).filter(([, y]) => Number.isFinite(y));
    s.points.forEach((p, i) => { if (!Number.isFinite(p.y)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.y).toFixed(1)}`; pen = true; });
    if (cfg.type === 'area' && pts.length > 1) g += `<path d="M${pts.map(([i, y]) => `${X(i).toFixed(1)} ${Y(y).toFixed(1)}`).join('L')}L${X(pts.at(-1)[0]).toFixed(1)} ${base.toFixed(1)}L${X(pts[0][0]).toFixed(1)} ${base.toFixed(1)}Z" fill="${col(j)}" fill-opacity=".12"/>`;
    g += `<path d="${d}" fill="none" stroke="${col(j)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (n <= 16) g += pts.map(([i, y]) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="${n === 1 ? 4 : 3}" fill="${col(j)}" stroke="var(--surface)" stroke-width="1.5"/>`).join('');
  });
  // Bars that are alone on their plot are green and red when some of them are below zero.
  const fillOf = (s, y) => (!bars || stacked || r.plain || s.group || all.some(t => t !== s && t.axis === s.axis) ? colOf(s) : y < 0 ? DOWN : s.points.some(p => p.y < 0) ? UP : colOf(s));
  // One target for each place on the axis: its details name every series there.
  const each = bars && single && !stacked && r.plain ? tonesFor(r.tones, xs.map(String), cfg.color) : null;   // one bar for each name
  xs.forEach((x, i) => {
    const at = r.series.map((s, j) => ({ s, j, p: s.points[i] })).filter(o => Number.isFinite(o.p.y));
    if (!at.length) return;
    let marks = '', p0 = 0, m0 = 0;
    if (bars) at.forEach(({ j, p }) => {
      const fill = single && !stacked ? (r.plain ? each?.[i] || col(0) : p.y >= 0 ? (lo < 0 ? UP : col(0)) : DOWN) : col(j);
      if (stacked) { const a = p.y >= 0 ? p0 : m0; marks += `<rect class="ch-mark" x="${(X(i) - bw / 2).toFixed(1)}" y="${Math.min(Y(a), Y(a + p.y)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(Y(a) - Y(a + p.y)) - 1.5).toFixed(1)}" rx="2" fill="${fill}"/>`; if (p.y >= 0) p0 += p.y; else m0 += p.y; } else marks += bar(X(i) - bw * per / 2 + bw * j + .5, base, Y(p.y), bw - 1, fill);
    });
    else marks = `<line class="ch-cross" x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="var(--line-strong)"/>`;
    const list = { ids: [...new Set(at.flatMap(o => o.p.ids || []))] };
    g += `<g class="ch-hit"${ids(list)}${tip(xLabel(x, r.grain), all.filter(s => Number.isFinite(s.points[i].y)).map(s => [s.name || '', full(s.points[i].y, s.unit), ...(all.length > 1 ? [fillOf(s, s.points[i].y)] : [])]))}><rect x="${(X(i) - slot / 2).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${H - T - B}" fill="transparent" class="ch-ghost"/>${marks}</g>`;
  });
  if (cfg.labels && n <= 24) r.series.forEach(s => s.points.forEach((p, i) => { if (Number.isFinite(p.y)) g += text(X(i), Y(p.y) - 6, short(p.y, unit), { size: 10, ink: '--ink-2' }); }));
  // Drawn over the marks. What they are and how much is written in the legend, so that nothing covers the bars.
  refs.forEach((f, i) => {
    const y = Y(f.value);
    g += `<g pointer-events="none"><line x1="${L}" x2="${W - R}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--ink-2)" stroke-width="1.5" stroke-dasharray="${i % 2 ? '2 3' : '6 4'}"/></g>`;
  });
  const head = named && r.series.length === 1 ? `<p class="ch-plot-name">${esc(r.series[0].name)}</p>` : '';
  const legend = (cfg.legend === false && !named) || r.series.length < 2 ? '' : legendHtml(r.series.map((s, j) => [col(j), s.name || s.group]));
  return head + refLegend(refs, unit) + svg(W, H, g, cfg.title) + legend;
}

// Sorted bars with their names beside them, as many as the height holds. A longer list ends with a line that joins the rest;
// where some are below zero (a loss, a refund) the lowest are kept as well, since they are as telling as the highest.
const REST = 'כל השאר';
function rows(r, cfg, W, height) {
  const s = r.series[0], all = s.points.map((p, i) => ({ p, x: String(p.x ?? r.xs[i]), y: p.y })).filter(o => Number.isFinite(o.y) && (cfg.type !== 'donut' || o.y > 0)).sort((a, b) => b.y - a.y);
  if (!all.length) return none('אין נתונים בטווח.');
  const fits = Math.max(6, Math.floor((height - 4) / 22)), cut = all.length > fits, low = cut ? Math.min(all.filter(o => o.y < 0).length, Math.floor(fits / 3)) : 0;
  const rest = cut ? all.slice(fits - 1 - low, all.length - low) : [], list = cut ? [...all.slice(0, fits - 1 - low), null, ...(low ? all.slice(-low) : [])] : all;
  const RH = Math.max(22, Math.min(34, (height - 4) / list.length)), H = Math.max(height, list.length * RH + 4), pad = Math.min(5, RH * .2);
  const name = Math.min(160, Math.round(W * .32)), lo = Math.min(0, ...all.map(o => o.y)), hi = Math.max(0, ...all.map(o => o.y)) || 1;
  const right = W - name - (lo < 0 ? 54 : 6), left = 58, X = v => right - (v - lo) / (hi - lo) * (right - left), total = cfg.type === 'donut' ? all.reduce((a, o) => a + o.y, 0) : 0;
  const own = tonesFor(r.tones, list.map(o => o?.x ?? REST), cfg.color);
  let g = `<line x1="${X(0).toFixed(1)}" x2="${X(0).toFixed(1)}" y1="0" y2="${H}" stroke="var(--line-strong)"/>`;
  list.forEach((o, i) => {
    const y = 2 + i * RH;
    if (!o) { g += text(W - 2, y + RH / 2 + 4, `ועוד ${rest.length}, ביחד ${total ? nf1.format(rest.reduce((a, x) => a + x.y, 0) / total * 100) + '%' : full(rest.reduce((a, x) => a + x.y, 0), s.unit)}`, { anchor: 'start', size: 12, extra: ' direction="rtl"' }); return; }
    const a = X(0), b = X(o.y), v = total ? nf1.format(o.y / total * 100) + '%' : short(o.y, s.unit), he = hebrew(o.x);
    g += `<g class="ch-hit"${ids(o.p)}${tip(o.x, [[s.name, full(o.y, s.unit)], total ? ['חלק', v] : null])}><rect class="ch-ghost" x="0" y="${y.toFixed(1)}" width="${W}" height="${RH.toFixed(1)}" fill="transparent"/><rect class="ch-mark" x="${Math.min(a, b).toFixed(1)}" y="${(y + pad).toFixed(1)}" width="${Math.max(1, Math.abs(a - b)).toFixed(1)}" height="${(RH - 2 * pad).toFixed(1)}" rx="3" fill="${o.y < 0 ? DOWN : own?.[i] || colorAt(cfg.color || 0)}"/>`
      + text(o.y < 0 ? b + 5 : b - 5, y + RH / 2 + 4, v, { anchor: o.y < 0 ? 'start' : 'end', ink: '--ink-2' })
      + text(W - 2, y + RH / 2 + 4, name_(o.x), { anchor: he ? 'start' : 'end', size: 12, ink: '--ink', extra: ` direction="${he ? 'rtl' : 'ltr'}"` }) + '</g>';
  });
  return svg(W, H, g, cfg.title);
}

// A name cut by the card company can end in an open bracket.
const name_ = t => { const s = t.replace(/[\s(]+$/, ''); return s.length > 24 ? s.slice(0, 23) + '…' : s; };

function ring(r, cfg) {
  const s = r.series[0], pts = s.points.filter(p => p.y > 0), total = pts.reduce((a, p) => a + p.y, 0);
  if (!total) return none('אין ערכים חיוביים לחלוקה.');
  const c = 80, R = 74, q = 48, at = (rad, a) => `${(c + rad * Math.cos(a)).toFixed(2)} ${(c + rad * Math.sin(a)).toFixed(2)}`;
  let a = -Math.PI / 2, g = '';
  const own = tonesFor(r.tones, pts.map(p => p.x), cfg.color);
  const items = pts.map((p, i) => {
    const part = p.y / total, b = a + part * Math.PI * 2, big = part > .5 ? 1 : 0, fill = own?.[i] || colorAt(i + (cfg.color || 0));
    const d = part > .9999 ? `M${at(R, 0)}A${R} ${R} 0 1 1 ${at(R, Math.PI)}A${R} ${R} 0 1 1 ${at(R, 0)}M${at(q, 0)}A${q} ${q} 0 1 0 ${at(q, Math.PI)}A${q} ${q} 0 1 0 ${at(q, 0)}Z` : `M${at(R, a)}A${R} ${R} 0 ${big} 1 ${at(R, b)}L${at(q, b)}A${q} ${q} 0 ${big} 0 ${at(q, a)}Z`;
    a = b;
    g += `<path class="ch-hit ch-mark" d="${d}" fill="${fill}" fill-rule="evenodd" stroke="var(--surface)" stroke-width="2"${ids(p)}${tip(p.x, [['ערך', full(p.y, s.unit)], ['חלק', nf1.format(part * 100) + '%']])}/>`;
    return { p, part, fill };
  });
  return `<div class="ch-ring">${svg(160, 160, g + text(80, 85, short(total, s.unit), { size: 15, ink: '--ink', extra: ' font-weight="800"' }), cfg.title)}<ul>${items.map(x => `<li><button type="button"${ids(x.p)}><i style="background:${x.fill}"></i><bdi>${esc(x.p.x)}</bdi><b>${nf1.format(x.part * 100)}%</b></button></li>`).join('')}</ul></div>`;
}

// Days for the foot of a chart over time: the first of each month where there are enough, otherwise first and last included.
function timeTicks(lo, hi, n) {
  const day = 864e5, firsts = [];
  for (let d = new Date(lo), k = d.getUTCDate() === 1 ? 0 : 1; ; k++) { const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, 1); if (t > hi) break; firsts.push(t); }
  if (firsts.length > 3) { const every = Math.ceil(firsts.length / n); return { lo, hi, ticks: firsts.filter((_, i) => i % every === 0) }; }
  if (!(hi > lo)) { lo -= day; hi += day; }
  const k = Math.min(n, Math.round((hi - lo) / day) + 1);
  return { lo, hi, ticks: Array.from({ length: k }, (_, i) => lo + Math.round((hi - lo) / day * i / (k - 1)) * day) };
}
// Many small sums and a few huge ones would all lie on one line, so there small sums get more of the height (a log on both sides
// of zero, straight near it). Its ticks are round sums, far enough apart.
function squeezed(values) {
  const abs = values.map(Math.abs).filter(v => v > 0).sort((a, b) => a - b), mid = abs[Math.floor(abs.length / 2)], top = abs.at(-1);
  if (abs.length < 12 || top < mid * 12) return null;
  const f = v => Math.sign(v) * Math.log1p(Math.abs(v) / mid), lo = Math.min(0, ...values), hi = Math.max(0, ...values), pad = (f(hi) - f(lo)) * .05, ticks = [0];
  for (let p = 10 ** Math.floor(Math.log10(mid)); p <= top; p *= 10) for (const v of [p, 2 * p, 5 * p]) for (const s of [v, -v]) if (s >= lo && s <= hi && ticks.every(t => Math.abs(f(t) - f(s)) > (f(hi) - f(lo)) * .13)) ticks.push(s);
  return { f, lo: f(lo) - (lo < 0 ? pad : 0), hi: f(hi) + pad, ticks };
}
function scatter(r, W, H, cfg) {
  const P = r.points, L = 56, R = 24, T = 12, B = 40;
  if (!P?.length) return none('אין נקודות להציג.');
  const ux = r.xMetric.f.unit, uy = r.yMetric.f.unit, whole = u => u === 'days' || u === 'count', X0 = P.map(p => p.x), Y0 = P.map(p => p.y);
  const tx = r.time ? timeTicks(Math.min(...X0), Math.max(...X0), Math.max(2, Math.floor((W - L - R) / 92))) : niceTicks(Math.min(...X0), Math.max(...X0), 5, whole(ux)), ty = niceTicks(Math.min(0, ...Y0), Math.max(0, ...Y0), 4, whole(uy));
  const X = v => L + (v - tx.lo) / (tx.hi - tx.lo) * (W - L - R), sq = r.yMetric.f.plain ? squeezed(Y0) : null, Y = sq ? v => T + (1 - (sq.f(v) - sq.lo) / (sq.hi - sq.lo)) * (H - T - B) : v => T + (1 - (v - ty.lo) / (ty.hi - ty.lo)) * (H - T - B);
  const iso = v => new Date(v).toISOString().slice(0, 10), ink = p => (r.yMetric.f.plain ? colorAt(cfg.color || 0) : p.y >= 0 ? UP : DOWN);
  let g = (sq || ty).ticks.map(v => hline(L, W - R, Y(v), v === 0) + text(L - 7, Y(v) + 3.5, short(v, uy), { anchor: 'end' })).join('') + tx.ticks.map(v => text(Math.min(W - 25, X(v)), H - B + 16, r.time ? dayLabel(iso(v)) : short(v, ux))).join('');
  for (const p of P) { const c = `cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}"`; g += `<g class="ch-hit"${ids(p)}${tip(p.label || '', [[r.xMetric.f.label, r.time ? dayLabel(iso(p.x)) : full(p.x, ux)], [r.yMetric.f.label, full(p.y, uy)]])}><circle ${c} r="11" fill="transparent"/><circle class="ch-mark" ${c} r="4.5" fill="${ink(p)}"${P.length > 150 ? ' fill-opacity=".7"' : ''} stroke="var(--surface)" stroke-width="1.5"/></g>`; }
  g += text((L + W - R) / 2, H - 5, r.xMetric.f.label, { ink: '--ink-2' }) + `<text transform="translate(12 ${((T + H - B) / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="12" fill="var(--ink-2)">${esc(r.yMetric.f.label + (sq ? ' (סולם לוגריתמי)' : ''))}</text>`;
  return svg(W, H, g, `${r.xMetric.f.label}, ${r.yMetric.f.label}`);
}

function heat(r) {
  const max = Math.max(1e-9, ...r.series.flatMap(s => s.points.map(p => Math.abs(p.y || 0))));
  const cell = v => (Number.isFinite(v) ? `background:color-mix(in srgb, ${r.plain && v >= 0 ? 'var(--accent)' : v >= 0 ? UP : DOWN} ${(8 + 44 * Math.abs(v) / max).toFixed(0)}%, transparent)` : '');
  return `<div class="table-wrap"><table class="table ch-heat"><thead><tr><th></th>${r.xs.map(x => `<th>${esc(xLabel(x, r.grain))}</th>`).join('')}</tr></thead><tbody>${r.series.map(s => `<tr><th>${esc(s.group || s.name)}</th>${s.points.map((p, i) => (Number.isFinite(p.y) ? `<td class="ch-hit" style="${cell(p.y)}"${ids(p)}${tip(s.group || s.name, [[xLabel(r.xs[i], r.grain), full(p.y, s.unit)]])}><bdi>${short(p.y, s.unit)}</bdi></td>` : '<td></td>')).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function tableOf(r) {
  if (r.kind === 'scatter') return none('טבלה לא זמינה לפיזור.');
  if (r.kind === 'single') return `<table class="table"><tbody>${r.series.map(s => `<tr><td>${esc(s.name)}</td><td class="num"><bdi>${full(s.points[0].y, s.unit)}</bdi></td></tr>`).join('')}</tbody></table>`;
  return `<div class="table-wrap ch-table"><table class="table"><thead><tr><th></th>${r.series.map(s => `<th>${esc(s.name || 'ערך')}</th>`).join('')}</tr></thead><tbody>${r.xs.map((x, i) => `<tr><td>${esc(xLabel(x, r.grain))}</td>${r.series.map(s => `<td class="num"${ids(s.points[i])}><bdi>${full(s.points[i].y, s.unit)}</bdi></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/** Lines over dates. rows: [{ date, … }] · lines: [{ key, label, color, dash }] · dots: { key, label } from marks · money(v) for the details. */
export function timeChart({ rows: list, lines, marks = [], markLabel = '', unit = 'ILS', width, height = 250, money = v => full(v, unit), more = () => [], label = '', flows = [], flowLabel = '' }) {
  // flows: [{ date, v }] money in and out, in a strip of its own under the lines, over the same dates.
  const STRIP = flows.length ? 52 : 0, W = Math.max(280, Math.round(width || 640)), H = height, L = 52, R = 10, T = 12, B = 24;
  const have = list.filter(r => lines.some(l => Number.isFinite(r[l.key])));
  if (have.length < 2) return none('אין מספיק ימים להצגה.');
  const vals = [...have.flatMap(r => lines.map(l => r[l.key])), ...marks.map(m => m.value)].filter(Number.isFinite), nt = niceTicks(Math.min(...vals), Math.max(...vals), 4);
  const day = d => Date.parse(d + 'T00:00:00Z'), t0 = day(list[0].date), t1 = day(list.at(-1).date), X = d => L + (day(d) - t0) / (t1 - t0 || 1) * (W - L - R), Y = v => T + (1 - (v - nt.lo) / (nt.hi - nt.lo)) * (H - T - B);
  let g = nt.ticks.map(v => hline(L, W - R, Y(v), false) + text(L - 7, Y(v) + 3.5, short(v, unit), { anchor: 'end' })).join('');
  const many = Math.max(2, Math.floor((W - L - R) / 92));
  for (let i = 0; i < many; i++) { const d = new Date(t0 + (t1 - t0) * i / (many - 1)).toISOString().slice(0, 10); g += text(X(d), H - 6, dayLabel(d), { anchor: i === 0 ? 'start' : i === many - 1 ? 'end' : 'middle' }); }
  lines.forEach((l, j) => {
    let d = '', pen = false; const pts = [];
    for (const r of list) { const v = r[l.key]; if (!Number.isFinite(v)) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(r.date).toFixed(1)} ${Y(v).toFixed(1)}`; pts.push([X(r.date), Y(v)]); pen = true; }
    if (!j && pts.length > 1) g += `<path d="M${pts.map(p => p.map(n => n.toFixed(1)).join(' ')).join('L')}L${pts.at(-1)[0].toFixed(1)} ${H - B}L${pts[0][0].toFixed(1)} ${H - B}Z" fill="${l.color}" fill-opacity=".08"/>`;
    g += `<path d="${d}" fill="none" stroke="${l.color}" stroke-width="2" stroke-linejoin="round"${l.dash ? ' stroke-dasharray="5 4"' : ''}/>`;
  });
  g += marks.filter(m => day(m.date) >= t0 && day(m.date) <= t1).map(m => `<circle cx="${X(m.date).toFixed(1)}" cy="${Y(m.value).toFixed(1)}" r="${marks.length > 40 ? 2 : 4}" fill="var(--c3)" stroke="var(--surface)" stroke-width="${marks.length > 40 ? 0 : 1.5}"/>`).join('');
  const at = Object.fromEntries(marks.map(m => [m.date, m.value])), tone = c => (lines.length + (marks.length ? 1 : 0) > 1 ? [c] : []);
  g += have.map((r, i) => {
    const x = X(r.date), a = i ? (X(have[i - 1].date) + x) / 2 : L, b = i < have.length - 1 ? (X(have[i + 1].date) + x) / 2 : W - R;
    return `<g class="ch-hit"${tip(dayLabel(r.date), [...lines.map(l => (Number.isFinite(r[l.key]) ? [l.label, money(r[l.key]), ...tone(l.color)] : null)), at[r.date] === undefined ? null : [markLabel, money(at[r.date]), ...tone('var(--c3)')], ...more(r)]).replace(' tabindex="0"', '')}><rect x="${a.toFixed(1)}" y="${T}" width="${Math.max(1, b - a).toFixed(1)}" height="${H - T - B}" fill="transparent"/><line class="ch-cross" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T}" y2="${H - B}" stroke="var(--line-strong)"/></g>`;
  }).join('');
  if (STRIP) {
    const top = Math.max(...flows.map(f => Math.abs(f.v))), mid = H + STRIP / 2;
    g += hline(L, W - R, mid, false) + text(L - 7, mid - 9, '+', { anchor: 'end' }) + text(L - 7, mid + 16, '−', { anchor: 'end' });
    g += flows.filter(f => day(f.date) >= t0 && day(f.date) <= t1).map(f => { const h = Math.max(2, Math.abs(f.v) / top * (STRIP / 2 - 4)); return `<g class="ch-hit"${tip(dayLabel(f.date), [[f.v > 0 ? 'הפקדה' : 'משיכה', money(Math.abs(f.v))]])}><rect x="${(X(f.date) - 5).toFixed(1)}" y="${H}" width="10" height="${STRIP}" fill="transparent"/><rect x="${(X(f.date) - 2).toFixed(1)}" y="${(f.v > 0 ? mid - h : mid).toFixed(1)}" width="4" height="${h.toFixed(1)}" rx="1.5" fill="var(--c2)"/></g>`; }).join('');
  }
  const names = [...lines.map(l => [l.color, l.label]), ...(marks.length ? [['var(--c3)', markLabel]] : [])];
  return (names.length > 1 ? legendHtml(names) : '') + svg(W, H + STRIP, g, label) + (STRIP && flowLabel ? `<p class="sub strip-note">${esc(flowLabel)}</p>` : '');
}

/** Lines over a count of things (entry after entry), from `from` on. lines: [{ name, color, dash, values }]; a dashed line is what the others are
 *  compared with, and has the colour of the words. band: { lo, hi } around the first line. skip: places at the start that do not set the scale. */
export function runChart({ from = 0, lines, band = null, width, height = 230, unit = 'R', say, head, more = () => [], label = '', bounds = null, zero = false, skip = 0 }) {
  const W = Math.max(260, Math.round(width || 520)), H = height, L = 50, R = 12, T = 12, B = 38, count = Math.max(...lines.map(l => l.values.length)), last = from + count - 1;
  if (count < 2) return none('הגרף מתחיל מהכניסה השנייה.');
  const calm = v => (count > 3 * skip ? v.slice(skip) : v), vals = [...lines.flatMap(l => calm(l.values)), ...(band ? [...calm(band.lo), ...calm(band.hi)] : []), 0].filter(Number.isFinite);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (bounds) [lo, hi] = bounds;
  const nt = niceTicks(lo, hi, 4), tx = niceTicks(from, last, Math.max(4, Math.floor((W - L - R) / 80)), true).ticks.filter(v => v >= from && v <= last);
  const X = i => L + i / (count - 1) * (W - L - R), Y = v => T + (1 - (Math.max(nt.lo, Math.min(nt.hi, v)) - nt.lo) / (nt.hi - nt.lo)) * (H - T - B), ink = l => (l.dash ? 'var(--ink-2)' : l.color), xy = (v, i) => `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`;
  let g = nt.ticks.map(v => hline(L, W - R, Y(v), v === 0) + text(L - 7, Y(v) + 4, unit === 'R' ? short(v) + (v ? 'R' : '') : short(v, 'pct'), { anchor: 'end' })).join('') + tx.map(v => text(X(v - from), H - B + 17, v)).join('') + text((L + W - R) / 2, H - 5, 'מספר הכניסה', { ink: '--ink-2' });
  if (band) {
    const at = band.lo.map((v, i) => i).filter(i => Number.isFinite(band.lo[i]));
    if (at.length > 1) g += `<path d="M${at.map(i => xy(band.hi[i], i)).join('L')}L${at.toReversed().map(i => xy(band.lo[i], i)).join('L')}Z" fill="${lines[0].color}" fill-opacity=".1"/>`;
  }
  for (const l of lines.toReversed()) {
    let d = '', pen = false, end = -1;
    l.values.forEach((v, i) => { if (!Number.isFinite(v)) { pen = false; return; } d += (pen ? 'L' : 'M') + xy(v, i); pen = true; end = i; });
    if (end < 0) continue;
    g += `<path d="${d}" fill="none" stroke="${ink(l)}" stroke-width="${l.dash ? 1.5 : 2}" stroke-linejoin="round" stroke-linecap="round"${l.dash ? ' stroke-dasharray="6 4"' : ''}/>` + (l.dash ? '' : `<circle cx="${X(end).toFixed(1)}" cy="${Y(l.values[end]).toFixed(1)}" r="4" fill="${l.color}" stroke="var(--surface)" stroke-width="2"/>`);
  }
  const every = Math.max(1, Math.ceil(count / ((W - L - R) / 3))), spots = Array.from({ length: count }, (_, i) => i).filter(i => i % every === 0 || i === count - 1);
  g += spots.map((i, k) => {
    const x = X(i), a = k ? (X(spots[k - 1]) + x) / 2 : L, b = k < spots.length - 1 ? (X(spots[k + 1]) + x) / 2 : W - R;
    return `<g class="ch-hit"${tip(head(from + i), [...lines.map(l => (Number.isFinite(l.values[i]) ? [l.name, say(l.values[i]), ink(l)] : null)), ...more(from + i)]).replace(' tabindex="0"', '')}><rect x="${a.toFixed(1)}" y="${T}" width="${Math.max(1, b - a).toFixed(1)}" height="${H - T - B}" fill="transparent"/><line class="ch-cross" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T}" y2="${H - B}" stroke="var(--line-strong)"/></g>`;
  }).join('');
  return `<ul class="ch-legend is-run">${lines.map(l => `<li><i class="${l.dash ? 'is-dashes' : 'is-line'}"${l.dash ? '' : ` style="background:${l.color}"`}></i>${esc(l.name)} <b><bdi>${esc(say(l.values.findLast(Number.isFinite) ?? null))}</bdi></b></li>`).join('')}</ul>` + svg(W, H, g, label);
}
/** Entries by their order: what they add up to on top, and the result of each one under it, on the same places. Two panels, each with its own scale.
 *  lines: as in runChart, with one value for each entry. trades: [{ id, v, day, head, rows }]; a press on one opens it (data-round). */
export function tradesChart({ lines, trades, width, height = 340, unit = 'R', say, label = '' }) {
  const n = trades.length, W = Math.max(260, Math.round(width || 520)), L = 50, R = 12, T = 12, slot = (W - L - R) / n;
  if (!n) return none('עוד אין עסקאות.');
  const scale = (vals, a, b, k) => { const v = vals.filter(Number.isFinite), t = niceTicks(Math.min(0, ...v), Math.max(0, ...v), k); return { t, y: x => a + (1 - (x - t.lo) / (t.hi - t.lo)) * (b - a) }; };
  // One result that is far from the others would leave them too low to see: it is cut, and has its number on it.
  const sizes = trades.map(t => Math.abs(t.v)).sort((a, b) => a - b), most = Math.max(4 * sizes[Math.floor(n / 2)], 1e-9), cut = v => Math.max(-most, Math.min(most, v)), far = v => Math.abs(v) > most + 1e-9;
  // Every bar that is cut has its number. Numbers that would touch go one above the other, each with a thin line to its bar, and the drawing grows by their rows.
  const X = i => L + slot * (i + .5), ROW = 13, above = [], under = [], marks = trades.map((t, i) => ({ t, i })).filter(({ t }) => far(t.v)).map(({ t, i }) => {
    const words = short(Math.round(t.v), unit === 'R' ? '' : 'pct') + (unit === 'R' ? 'R' : ''), half = words.length * 3.6 + 2, x = Math.min(W - half, X(i)), rows = t.v > 0 ? above : under;
    let row = rows.findIndex(end => x - half >= end);
    if (row < 0) row = rows.length;
    rows[row] = x + half;
    return { x, at: X(i), row, words, up: t.v > 0 };
  });
  const B = 24 + ROW * under.length, GAP = 35 + ROW * above.length, H = height + ROW * (Math.max(0, above.length - 1) + under.length), low = Math.round((height - 84) * .36), y1 = H - B - low, y0 = y1 - GAP;
  const lo = Math.min(0, ...trades.map(t => cut(t.v))), hi = Math.max(0, ...trades.map(t => cut(t.v))), span = hi - lo || 1, down = { t: { ticks: niceTicks(lo, hi || lo + span, 5).ticks.filter(v => v >= lo - 1e-9 && v <= hi + 1e-9) }, y: x => y1 + (hi - x) / span * low };
  const up = scale(lines.flatMap(l => l.values), T, y0, 4), ink = l => (l.dash ? 'var(--ink-2)' : l.color);
  const axis = ({ t, y }) => t.ticks.map(v => hline(L, W - R, y(v), v === 0) + text(L - 7, y(v) + 4, unit === 'R' ? short(v) + (v ? 'R' : '') : short(v, 'pct'), { anchor: 'end' })).join('');
  let g = axis(up) + axis(down) + text(W - R, y1 - 9 - ROW * above.length, 'התוצאה של כל עסקה', { anchor: 'end', ink: '--ink-2' });
  let free = -Infinity;   // the first entry of each day has its date, where there is room for it
  trades.forEach((t, i) => { const x = Math.min(W - R - 25, Math.max(L + 25, X(i))); if ((i && t.day === trades[i - 1].day) || x - free < 66) return; free = x; g += text(x, H - 6, dayLabel(t.day)); });
  for (const l of lines.toReversed()) g += `<path d="M${[0, ...l.values].map((v, i) => `${(i ? X(i - 1) : L).toFixed(1)} ${up.y(v).toFixed(1)}`).join('L')}" fill="none" stroke="${ink(l)}" stroke-width="${l.dash ? 1.5 : 2}" stroke-linejoin="round" stroke-linecap="round"${l.dash ? ' stroke-dasharray="6 4"' : ''}/>` + (l.dash ? '' : `<circle cx="${X(n - 1).toFixed(1)}" cy="${up.y(l.values.at(-1)).toFixed(1)}" r="4" fill="${l.color}" stroke="var(--surface)" stroke-width="2"/>`);
  const w = Math.min(28, Math.max(1, slot - Math.min(2, slot * .25)));
  g += trades.map((t, i) => `<g class="ch-hit is-link" data-round="${esc(t.id)}"${tip(t.head, [...t.rows, ...lines.map(l => [l.name, say(l.values[i]), ink(l)])]).replace(' tabindex="0"', '')}><rect x="${(L + slot * i).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${H - T - B}" fill="transparent"/><line class="ch-cross" x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${T}" y2="${H - B}" stroke="var(--line-strong)"/>${bar(X(i) - w / 2, down.y(0), down.y(cut(t.v)), w, t.v < 0 ? DOWN : UP, w > 5)}</g>`).join('');
  g += marks.map(m => { const y = m.up ? y1 - 5 - ROW * m.row : H - B + 11 + ROW * m.row; return (m.row ? `<line x1="${m.at.toFixed(1)}" x2="${m.at.toFixed(1)}" y1="${m.up ? y1 : H - B}" y2="${m.up ? y + 2 : y - 10}" stroke="var(--line-strong)"/>` : '') + text(m.x, y, m.words, { ink: '--ink' }); }).join('');
  return `<ul class="ch-legend is-run">${lines.map(l => `<li><i class="${l.dash ? 'is-dashes' : 'is-line'}"${l.dash ? '' : ` style="background:${l.color}"`}></i>${esc(l.name)} <b><bdi>${esc(say(l.values.at(-1)))}</bdi></b></li>`).join('')}</ul>` + svg(W, H, g, label);
}
/** How many of each kind, as columns with their number on top. bars: [{ name, n, color }]. */
export function countChart({ bars, width, height = 230, foot = 26, label = '', total }) {
  const W = Math.max(260, Math.round(width || 520)), H = height, T = 24, B = foot, slot = W / bars.length, most = Math.max(1, ...bars.map(b => b.n)), w = Math.min(44, slot * .6), Y = n => T + (1 - n / most) * (H - T - B);
  return svg(W, H, hline(0, W, H - B, true) + bars.map((b, i) => { const x = slot * (i + .5); return `<g class="ch-hit"${tip('\u2066' + b.name + '\u2069', [['כניסות', b.n], ['מכל הכניסות', Math.round(100 * b.n / (total || 1)) + '%']])}><rect x="${(slot * i).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H}" fill="transparent"/>${b.n ? bar(x - w / 2, H - B, Y(b.n), w, b.color) : ''}${text(x, Y(b.n) - 7, b.n, { ink: '--ink' })}${text(x, H - 8, b.name, { ink: '--ink-2' })}</g>`; }).join(''), label);
}

/** The price of one trade's paper, with the days it was held, its buys and sales, target and stop. */
export function tradeChart({ bars: B, trade: t, txs, plan = {}, today, width, height = 260, sign = '$' }) {
  const end = t.endDate || today;
  let i0 = B.findIndex(b => b[0] >= t.startDate), i1 = B.findIndex(b => b[0] > end);
  if (i0 < 0) i0 = B.length - 1;
  if (i1 < 0) i1 = B.length;
  const s = Math.max(0, i0 - 10), V = B.slice(s, Math.min(B.length, i1 + 30));
  const prices = [...V.flatMap(b => [b[2], b[3]]), ...txs.map(x => x.price), plan.target, plan.stop].filter(v => v > 0);
  const nt = niceTicks(Math.min(...prices), Math.max(...prices), 4), W = Math.max(280, Math.round(width || 640)), H = height, L = 52, R = 10, T = 14, F = 24;
  const X = i => L + (V.length < 2 ? 0 : i / (V.length - 1)) * (W - L - R), Y = v => T + (1 - (v - nt.lo) / (nt.hi - nt.lo)) * (H - T - F), num = v => sign + nf2.format(v);
  const at = d => { const k = V.findIndex(b => b[0] >= d); return k < 0 ? V.length - 1 : k; };
  const a = X(Math.max(0, i0 - s)), b = X(Math.min(V.length - 1, Math.max(0, i1 - 1 - s)));
  let g = `<rect x="${a.toFixed(1)}" y="${T}" width="${Math.max(2, b - a).toFixed(1)}" height="${H - T - F}" fill="var(--accent-soft)" rx="3"/>` + nt.ticks.map(v => hline(L, W - R, Y(v), false) + text(L - 7, Y(v) + 3.5, nf2.format(v), { anchor: 'end' })).join('');
  [0, Math.floor((V.length - 1) / 2), V.length - 1].forEach((k, j) => { g += text(X(k), H - 6, dayLabel(V[k][0]), { anchor: ['start', 'middle', 'end'][j] }); });
  const level = (v, c, name) => (v > 0 ? `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="${c}" stroke-width="1.5" stroke-dasharray="6 4"/>${text(W - R, Y(v) - 5, `${name} ${nf2.format(v)}`, { anchor: 'end', ink: '--ink-2' })}` : '');
  g += level(plan.target, 'var(--gain)', 'יעד') + level(plan.stop, 'var(--loss)', 'סטופ');
  g += `<path d="${V.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(x[4]).toFixed(1)}`).join('')}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>`;
  const slot = (W - L - R) / Math.max(1, V.length - 1);
  g += V.map((x, i) => `<g class="ch-hit"${tip(dayLabel(x[0]), [['סגירה', num(x[4])], ['גבוה', num(x[2])], ['נמוך', num(x[3])]]).replace(' tabindex="0"', '')}><rect x="${(X(i) - slot / 2).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${H - T - F}" fill="transparent"/><line class="ch-cross" x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${T}" y2="${H - F}" stroke="var(--line-strong)"/></g>`).join('');
  g += txs.map(x => { const cx = X(at(x.date)), cy = Y(x.price), buy = x.type === 'buy'; return `<g class="ch-hit"${tip((buy ? 'קנייה ' : 'מכירה ') + dayLabel(x.date), [['כמות', nf2.format(x.qty)], ['מחיר', num(x.price)]])}><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="13" fill="transparent"/><path class="ch-mark" d="${buy ? `M${cx} ${cy}l-6.5 11h13z` : `M${cx} ${cy}l-6.5 -11h13z`}" fill="${buy ? 'var(--gain)' : 'var(--loss)'}" stroke="var(--surface)" stroke-width="1.5"/></g>`; }).join('');
  return `<ul class="ch-legend"><li><i style="background:var(--accent)"></i>סגירה יומית</li><li><i style="background:var(--a200)"></i>תקופת ההחזקה</li><li><i class="is-up"></i>קנייה</li><li><i class="is-down"></i>מכירה</li></ul>${svg(W, H, g, 'מחיר עם כניסות ויציאות')}`;
}

// ── The details card: one for the page ──
let card = null, on = null;
function showTip(el, x, y) {
  if (!card) { card = document.createElement('div'); card.className = 'ch-tip'; card.setAttribute('role', 'tooltip'); }
  // Inside an open dialog the card belongs to it: the page itself lies under the dialog.
  const host = el.closest('dialog[open]') || document.body;
  if (card.parentElement !== host) host.append(card);
  if (on !== el) {
    on = el;
    const [head, list] = JSON.parse(el.dataset.tip);
    card.innerHTML = (head ? `<b><bdi>${esc(head)}</bdi></b>` : '') + list.map(([k, v, c]) => `<span>${c ? `<i style="background:${esc(c)}"></i>` : list.some(x => x[2]) ? '<i></i>' : ''}${esc(k)}<strong><bdi>${esc(v)}</bdi></strong></span>`).join('');
    card.hidden = false;
  }
  const w = card.offsetWidth, h = card.offsetHeight;
  card.style.left = Math.max(6, Math.min(innerWidth - w - 6, x + 14 + w > innerWidth ? x - w - 14 : x + 14)) + 'px';
  card.style.top = Math.max(6, y - h - 12 < 6 ? y + 16 : y - h - 12) + 'px';
}
function hideTip() { on = null; if (card) card.hidden = true; }
if (typeof document !== 'undefined') {
  document.addEventListener('pointermove', e => { const el = e.target.closest?.('[data-tip]'); if (el) showTip(el, e.clientX, e.clientY); else if (on) hideTip(); }, { passive: true });
  // A finger does not hover: a press tells what is under it, and a press elsewhere closes.
  document.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; const el = e.target.closest?.('[data-tip]'); if (el) showTip(el, e.clientX, e.clientY); else if (on) hideTip(); }, { passive: true });
  document.addEventListener('focusin', e => { const el = e.target.closest?.('[data-tip]'); if (el && el.matches(':focus-visible')) { const r = el.getBoundingClientRect(); showTip(el, r.left + r.width / 2, r.top + 8); } });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('scroll', hideTip, { passive: true, capture: true });
}

/** A chart as a file of its own: the token colours written in, on a white sheet with the title and the date. */
// els: the plots of the chart, one under the other, each with the names of its lines (its legend on the page) under it.
// A picture is on white paper, so it is made in the light look also when the site is dark.
export const exportSvg = (els, title, stamp) => inLight(() => pictureOf(els, title, stamp));
function pictureOf(els, title, stamp) {
  const css = getComputedStyle(document.documentElement), probe = document.createElement('i'); document.body.append(probe);
  const real = name => { probe.style.color = ''; probe.style.color = `var(${name})`; return css.getPropertyValue(name) ? `rgb(${rgbOf(getComputedStyle(probe).color).join(', ')})` : '#475569'; };
  const w = Math.max(...els.map(el => el.viewBox.baseVal.width)), parts = [];
  let h = 0;
  for (const el of els) {
    const c = el.cloneNode(true), box = el.viewBox.baseVal, next = el.nextElementSibling, before = el.previousElementSibling;
    c.querySelectorAll('.ch-cross, .ch-ghost, [fill="transparent"]').forEach(x => x.remove());
    c.querySelectorAll('[data-tip]').forEach(x => { x.removeAttribute('data-tip'); x.removeAttribute('data-ids'); x.removeAttribute('tabindex'); });
    for (const [k, v] of Object.entries({ x: 0, y: h, width: box.width, height: box.height })) c.setAttribute(k, v);
    parts.push(new XMLSerializer().serializeToString(c));
    h += box.height;
    const names = next?.matches('.ch-legend') ? [...next.children].map(li => [li.querySelector('i')?.getAttribute('style')?.replace(/^background:\s*/, ''), li.textContent]) : before?.matches('.ch-plot-name') ? [['', before.textContent]] : [];
    let x = w - 10;
    if (names.length) h += 16;
    for (const [color, name] of names) {
      const wide = name.length * 6.4 + 34;
      if (x - wide < 0 && x < w - 10) { x = w - 10; h += 18; }
      parts.push(`${color ? `<rect x="${x - 10}" y="${h - 9}" width="10" height="10" rx="2" fill="${esc(color)}"/>` : ''}<text x="${x - (color ? 15 : 0)}" y="${h}" text-anchor="start" direction="rtl" font-size="12" fill="#475569">${esc(name)}</text>`);
      x -= wide;
    }
    if (names.length) h += 12;
  }
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h + 36}" viewBox="0 -36 ${w} ${h + 36}" font-family="Heebo, Arial, sans-serif"><rect x="0" y="-36" width="${w}" height="${h + 36}" fill="#ffffff"/><text x="${w - 8}" y="-15" text-anchor="start" direction="rtl" font-size="14" font-weight="700" fill="#0B1220">${esc(title)}</text><text x="8" y="-15" font-size="12" fill="#475569">A.NAV · ${esc(stamp)}</text>${parts.join('')}</svg>`;
  const out = doc.replace(/var\((--[\w-]+)\)/g, (_, n) => real(n));
  probe.remove();
  return { text: out, width: w, height: h + 36 };
}

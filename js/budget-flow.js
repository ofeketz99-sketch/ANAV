// The cash-flow ribbon of the budget calculator: income on the right, where it goes on the left, the free rest at the end.
// Each part has its name, sum and share beside it, so there is no legend. Pure: it returns HTML.
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
// One for each part, by its place in the budget, so a part keeps its colour when another is emptied.
const COLORS = ['var(--k-violet)', 'var(--k-sea)', 'var(--k-amber)', 'var(--k-pink)', 'var(--k-blue)', 'var(--k-teal)'];

/** items: [[name, sum]] · w, h: of its box · tone: of what is left ('gain' or '') */
export function budgetFlowChart(items, income, money, { w = 620, h = 300, tone = 'gain' } = {}) {
  const parts = items.map(([name, v], i) => ({ name: String(name), v: Math.max(0, Number(v) || 0), fill: COLORS[i % COLORS.length] })).filter(p => p.v > 0);
  const spent = parts.reduce((sum, p) => sum + p.v, 0), left = income - spent, all = Math.max(1, spent, income);
  if (left > 0) parts.push({ name: 'יתרה פנויה', v: left, fill: tone === 'gain' ? 'var(--gain-fill)' : 'var(--ink-3)' });
  const narrow = w < 520, side = narrow ? 104 : 150, end = narrow ? 70 : 104, bar = 12, T = 8, gap = Math.min(16, h * 0.04), LINE = 34;
  const x0 = side, x1 = w - end, tall = Math.max(60, h - 2 * T - gap * Math.max(0, parts.length - 1)), mid = (x0 + bar + x1) / 2, n = v => v.toFixed(1);
  const top = T + (h - 2 * T - tall) / 2;   // the income stands in the middle of the height
  let from = top, to = T;
  for (const p of parts) { p.t = Math.max(1.5, p.v / all * tall); p.from = from; p.to = to; from += p.t; to += p.t + gap; p.y = p.to + p.t / 2; }
  // The names keep a line of their own even beside a thin part.
  for (let i = 0; i < parts.length; i++) parts[i].y = Math.max(parts[i].y, i ? parts[i - 1].y + LINE : LINE / 2);
  for (let i = parts.length - 1; i >= 0; i--) parts[i].y = Math.min(parts[i].y, i === parts.length - 1 ? h - LINE / 2 : parts[i + 1].y - LINE);
  const label = (x, y, name, sum, cls = '') => `<text direction="rtl" x="${n(x)}" y="${n(y - 3)}" class="flow-name">${esc(name)}</text><text direction="rtl" x="${n(x)}" y="${n(y + 14)}" class="flow-sum${cls}">${sum}</text>`;
  const iso = s => `\u2066${esc(s)}\u2069`;
  const bands = parts.map(p => {
    const a = p.from, b = p.to, d = `M${n(x1)} ${n(a)}C${n(mid)} ${n(a)} ${n(mid)} ${n(b)} ${n(x0 + bar)} ${n(b)}V${n(b + p.t)}C${n(mid)} ${n(b + p.t)} ${n(mid)} ${n(a + p.t)} ${n(x1)} ${n(a + p.t)}Z`;
    return `<g class="flow-part"><path d="${d}" fill="${p.fill}"/><rect x="${n(x0)}" y="${n(b)}" width="${bar}" height="${n(p.t)}" rx="3" fill="${p.fill}"/>${label(x0 - 12, p.y, p.name, `${iso(money(p.v))} · ${iso(Math.round(100 * p.v / Math.max(1, income)) + '%')}`)}</g>`;
  }).join('');
  const got = Math.min(1, income / all) * (from - top), over = from - top - got;
  return `<svg class="flow" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(`הכנסה ${money(income)}. ${parts.map(p => `${p.name} ${money(p.v)}`).join(', ')}`)}">${bands}
    <rect x="${n(x1)}" y="${n(top)}" width="${bar}" height="${n(got)}" rx="3" fill="var(--accent)"/>${label(w - 2, top + got / 2, 'הכנסה', iso(money(income)))}${over > 0.5 && left < 0 ? `<rect x="${n(x1)}" y="${n(top + got)}" width="${bar}" height="${n(over)}" rx="3" fill="var(--loss-fill)"/>${label(w - 2, Math.min(h - LINE / 2, Math.max(top + got + over / 2, top + got / 2 + LINE)), 'חריגה', iso(money(-left)), ' is-over')}` : ''}</svg>`;
}

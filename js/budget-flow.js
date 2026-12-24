// The cash-flow ribbon of the budget calculator: income on the right, where it goes on the left, the free rest at the end.
// Each part has its name, sum and share beside it, so there is no legend. Savings that are split into goals fan out into
// them. Pure: it returns HTML.
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
// One for each part, by its place in the budget, so a part keeps its colour when another is emptied.
const COLORS = [2, 3, 4, 6, 7].map(i => `var(--c${i})`);   // the first is the income's, the fifth the savings': the sixth is a grey in some looks, and its shades say nothing
export const SAVINGS = 'חיסכון';
// The goals are shades of the savings' colour, from full to pale: here and in the window that splits them.
export const goalTone = (i, n) => `color-mix(in oklab, var(--c5) ${Math.round(100 - 52 * i / Math.max(1, n - 1))}%, var(--surface))`;
const REST_TONE = 'color-mix(in oklab, var(--ink-3) 45%, var(--surface))';

// The goals as the chart shows them, or null when they cannot be drawn as parts of the savings (none has a sum, or they add up
// to more). What has no goal yet is a part of its own, and past `most` rows the smallest goals are one.
export function splitOf(goals, savings, most = Infinity) {
  let rows = goals.map((g, i) => ({ name: g.name || 'יעד ' + (i + 1), v: g.amount, fill: goalTone(i, goals.length) })).filter(g => g.v > 0);
  const rest = savings - rows.reduce((sum, g) => sum + g.v, 0);
  if (!rows.length || rest < -0.005) return null;
  const room = most - (rest >= 0.5 ? 1 : 0);
  if (rows.length > room) {
    if (room < 2) return null;
    const kept = new Set([...rows].sort((a, b) => b.v - a.v).slice(0, room - 1)), small = rows.filter(g => !kept.has(g));
    rows = [...rows.filter(g => kept.has(g)), { name: `עוד ${small.length} יעדים`, v: small.reduce((sum, g) => sum + g.v, 0), fill: small[0].fill }];
  }
  if (rest >= 0.5) rows.push({ name: 'בלי יעד', v: rest, fill: REST_TONE });
  return rows;
}

// The height the chart asks for, so that in a narrow window each goal still has a line of its own (up to ten).
export const flowHeight = goals => 260 + 19 * Math.min(10, goals.filter(g => g.amount > 0).length + 1);

/** items: [[name, sum]] · w, h: of its box · tone: of what is left ('gain' or '') · goals: [{ name, amount }] of the savings */
export function budgetFlowChart(items, income, money, { w = 620, h = 300, tone = 'gain', goals = [] } = {}) {
  const parts = items.map(([name, v], i) => ({ name: String(name), v: Math.max(0, Number(v) || 0), fill: name === SAVINGS ? 'var(--c5)' : COLORS[i % COLORS.length] })).filter(p => p.v > 0);
  const spent = parts.reduce((sum, p) => sum + p.v, 0), left = income - spent, all = Math.max(1, spent, income);
  if (left > 0) parts.push({ name: 'יתרה פנויה', v: left, fill: tone === 'gain' ? 'var(--gain-fill)' : 'var(--ink-3)' });
  const T = 8, narrow = w < 520, room = h - 2 * T, gap = Math.min(12, h * 0.03), LINE = Math.min(34, (room - gap * (parts.length - 1)) / Math.max(1, parts.length)), HEAD = 20, ROW = 19;
  // Every part keeps the height of its words, however thin it is; a goal has one line, under the line of the savings.
  const saved = parts.find(p => p.name === SAVINGS), free = room - gap * (parts.length - 1) - LINE * (parts.length - 1);
  if (saved) saved.goals = splitOf(goals, saved.v, Math.floor((free - HEAD) / ROW));
  const split = !!saved?.goals, side = narrow ? (split ? 146 : 104) : split ? 200 : 150, end = narrow ? 70 : 104, bar = 12;
  const x0 = side, x1 = w - end, mid = (x0 + bar + x1) / 2, n = v => v.toFixed(1);
  const tallOf = (p, k) => (p.goals ? HEAD + p.goals.reduce((sum, g) => sum + Math.max(ROW, g.v * k), 0) : Math.max(LINE, p.v * k));
  const fits = k => parts.reduce((sum, p) => sum + tallOf(p, k), gap * (parts.length - 1)) <= room + 0.01;
  // Pixels for one unit of money: the most that fits.
  let k = 0;
  for (let step = room / all / 2, i = 0; i < 24; i++, step /= 2) if (fits(k + step)) k += step;
  k = Math.max(k, 24 / all);
  const tall = all * k, top = T + (room - tall) / 2;   // the income stands in the middle of the height
  const iso = s => `\u2066${esc(s)}\u2069`, share = v => iso(Math.round(100 * v / Math.max(1, income)) + '%');
  const label = (x, y, name, sum, cls = '') => `<text direction="rtl" x="${n(x)}" y="${n(y - 3)}" class="flow-name">${esc(name)}</text><text direction="rtl" x="${n(x)}" y="${n(y + 14)}" class="flow-sum${cls}">${sum}</text>`;
  // One line: a name, cut to the room it has, and its sum.
  const line = (y, name, sum, cls) => {
    const most = Math.max(3, Math.floor((x0 - 20 - sum.replace(/[\u2066\u2069]/g, '').length * 7.4) / 6.6)), cut = name.length > most ? name.slice(0, most - 1).trimEnd() + '…' : name;
    return `<text direction="rtl" x="${n(x0 - 12)}" y="${n(y)}" class="flow-line${cls}">\u2068${esc(cut)}\u2069 <tspan class="flow-sum">${sum}</tspan></text>`;
  };
  let from = top, to = T + Math.max(0, room - parts.reduce((sum, p) => sum + tallOf(p, k), gap * (parts.length - 1))) / 2;
  // A ribbon from where it leaves the income to a bar in the middle of its own place.
  const ribbon = (v, fill, place) => {
    const t = Math.max(1.5, v * k), a = from, b = to + (place - t) / 2;
    from += v * k; to += place;
    return `<path d="M${n(x1)} ${n(a)}C${n(mid)} ${n(a)} ${n(mid)} ${n(b)} ${n(x0 + bar)} ${n(b)}V${n(b + t)}C${n(mid)} ${n(b + t)} ${n(mid)} ${n(a + t)} ${n(x1)} ${n(a + t)}Z" fill="${fill}"/><rect x="${n(x0)}" y="${n(b)}" width="${bar}" height="${n(t)}" rx="${n(Math.min(3, t / 2))}" fill="${fill}"/>`;
  };
  const bands = parts.map(p => {
    let html;
    if (p.goals) {
      html = line(to + 13, p.name, iso(money(p.v)) + (narrow ? '' : ` · ${share(p.v)}`), ' is-head');
      to += HEAD;
      html += p.goals.map(g => {
        const place = Math.max(ROW, g.v * k), y = to + place / 2 + 4.5;
        return `<g class="flow-part"><title>${esc(`${g.name}: ${money(g.v)}`)}</title>${ribbon(g.v, g.fill, place)}${line(y, g.name, iso(money(g.v)), '')}</g>`;
      }).join('');
    } else {
      const place = tallOf(p, k), y = to + place / 2;
      html = `<g class="flow-part">${ribbon(p.v, p.fill, place)}${label(x0 - 12, y, p.name, `${iso(money(p.v))} · ${share(p.v)}`)}</g>`;
    }
    to += gap;
    return html;
  }).join('');
  const got = Math.min(1, income / all) * tall, over = tall - got;
  const said = p => `${p.name} ${money(p.v)}${p.goals ? ` (${p.goals.map(g => `${g.name} ${money(g.v)}`).join(', ')})` : ''}`;
  return `<svg class="flow" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(`הכנסה ${money(income)}. ${parts.map(said).join(', ')}`)}">${bands}
    <rect x="${n(x1)}" y="${n(top)}" width="${bar}" height="${n(got)}" rx="3" fill="var(--accent)"/>${label(w - 2, top + got / 2, 'הכנסה', iso(money(income)))}${over > 0.5 && left < 0 ? `<rect x="${n(x1)}" y="${n(top + got)}" width="${bar}" height="${n(over)}" rx="3" fill="var(--loss-fill)"/>${label(w - 2, Math.min(h - 17, Math.max(top + got + over / 2, top + got / 2 + 34)), 'חריגה', iso(money(-left)), ' is-over')}` : ''}</svg>`;
}

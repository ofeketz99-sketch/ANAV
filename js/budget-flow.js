// The cash-flow ribbon of the budget calculator: income on the right, where it goes on the left, the free rest at the end.
// Each part has its name, sum and share beside it, so there is no legend. A part that is split (the savings into goals, an expense into
// items) opens into them in a second stage, which is there only when something is split. Pure: it returns HTML.
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
// One for each part, by its place in the budget, so a part keeps its colour when another is emptied.
const COLORS = [2, 3, 4, 6, 7].map(i => `var(--c${i})`);   // the first is the income's, the fifth the savings': the sixth is a grey in some looks, and its shades say nothing
export const SAVINGS = 'חיסכון';
const toneOf = (name, i) => (name === SAVINGS ? 'var(--c5)' : COLORS[i % COLORS.length]);
// What a part is split into are shades of its colour, from full to pale: here and in the window that splits it.
export const splitTone = (i, n, tone = 'var(--c5)') => `color-mix(in oklab, ${tone} ${Math.round(100 - 52 * i / Math.max(1, n - 1))}%, var(--surface))`;
export const partTone = (items, name) => toneOf(name, items.findIndex(([n]) => n === name));
const REST_TONE = 'color-mix(in oklab, var(--ink-3) 45%, var(--surface))';
// Savings have goals, an expense has items.
export const wordsOf = name => (name === SAVINGS ? { one: 'יעד', many: 'יעדים', rest: 'בלי יעד' } : { one: 'פריט', many: 'פריטים', rest: 'כל השאר' });

// The rows of a split as the chart shows them, or null when they cannot be drawn as parts of the whole (none has a sum, or they
// add up to more). What is not in any of them is a part of its own, and past `most` rows the smallest are one.
export function splitOf(goals, whole, most = Infinity, { tone, words = wordsOf(SAVINGS) } = {}) {
  let rows = goals.map((g, i) => ({ name: g.name || `${words.one} ${i + 1}`, v: g.amount, fill: splitTone(i, goals.length, tone) })).filter(g => g.v > 0);
  const rest = whole - rows.reduce((sum, g) => sum + g.v, 0);
  if (!rows.length || rest < -0.005) return null;
  const room = most - (rest >= 0.5 ? 1 : 0);
  if (rows.length > room) {
    if (room < 2) return null;
    const kept = new Set([...rows].sort((a, b) => b.v - a.v).slice(0, room - 1)), small = rows.filter(g => !kept.has(g));
    rows = [...rows.filter(g => kept.has(g)), { name: `עוד ${small.length} ${words.many}`, v: small.reduce((sum, g) => sum + g.v, 0), fill: small[0].fill }];
  }
  if (rest >= 0.5) rows.push({ name: words.rest, v: rest, fill: REST_TONE });
  return rows;
}

// From this width a split part has a second stage of its own. In less than that it fans out in the one column there is.
const WIDE = 560, HEAD = 20, LINE = 34, TAP = 44;
const rowsOf = wide => (wide ? { ROW: 22, AIR: 8, GAP: 24 } : { ROW: 19, AIR: 0, GAP: 14 });
const least = (n, wide) => { const { ROW, AIR } = rowsOf(wide); return !n ? LINE : wide ? Math.max(LINE, n * ROW + (n - 1) * AIR) : HEAD + n * ROW; };

// On a phone the parts only, each as tall as a finger needs.
export const shortHeight = items => Math.max(260, (items.filter(([, v]) => v > 0).length + 1) * (TAP + 8) + 16);

// The height the chart asks for, so that each row of each split has a line of its own (up to ten in a part).
export function flowHeight(items, splits = {}, w = 620) {
  const wide = w >= WIDE, parts = items.filter(([, v]) => v > 0), rows = parts.map(([name, v]) => Math.min(10, splitOf(splits[name] || [], v)?.length || 0));
  if (!rows.some(Boolean)) return 260;
  return Math.max(260, Math.round(rows.reduce((sum, n) => sum + least(n, wide) + rowsOf(wide).GAP, LINE) + (wide ? 90 : 40)));
}

/** items: [[name, sum]] · w, h: of its box · tone: of what is left ('gain' or '') · splits: { name: [{ name, amount }] } of the items
 *  short: the parts alone, for a phone. A part that is split is then a button (data-flow-part) with an arrow, and its items open by a press */
export function budgetFlowChart(items, income, money, { w = 620, h = 300, tone = 'gain', splits = {}, short = false } = {}) {
  const parts = items.map(([name, v], i) => ({ name: String(name), v: Math.max(0, Number(v) || 0), fill: toneOf(name, i) })).filter(p => p.v > 0);
  const spent = parts.reduce((sum, p) => sum + p.v, 0), left = income - spent, all = Math.max(1, spent, income);
  const cut = (p, most) => splitOf(splits[p.name] || [], p.v, most, { tone: p.fill, words: wordsOf(p.name) });
  for (const p of parts) { p.goals = cut(p); if (short) { p.more = !!p.goals; p.goals = null; } }
  if (left > 0) parts.push({ name: 'יתרה פנויה', v: left, fill: tone === 'gain' ? 'var(--gain-fill)' : 'var(--ink-3)' });
  // In two stages the words of a part stand over its bar, so there is room for them over the first one and between any two.
  const narrow = w < 520, wide = w >= WIDE, open = wide && parts.some(p => p.goals), T = open ? 24 : 8, room = h - 2 * T, { ROW, AIR, GAP } = rowsOf(wide);
  const gap = open ? GAP : Math.min(GAP, h * 0.035), gaps = gap * (parts.length - 1), line1 = Math.min(short ? TAP : LINE, (room - gaps) / Math.max(1, parts.length));
  // Every part keeps the height of its words, however thin it is, and so does every row of a split.
  const rowOf = (g, k) => Math.max(ROW, g.v * k);
  const tallOf = (p, k) => (p.goals ? Math.max(line1, p.goals.reduce((sum, g) => sum + rowOf(g, k), wide ? AIR * (p.goals.length - 1) : HEAD)) : Math.max(line1, p.v * k));
  const fits = k => parts.reduce((sum, p) => sum + tallOf(p, k), gaps) <= room + 0.01;
  // Too many rows for the height: the longest split gives up its smallest ones, until they fit.
  while (!fits(24 / all) && parts.some(p => p.goals)) {
    const p = parts.reduce((a, b) => ((b.goals?.length || 0) > (a.goals?.length || 0) ? b : a));
    p.goals = cut(p, p.goals.length - 1);
  }
  const split = parts.some(p => p.goals), two = wide && split, end = narrow ? (short ? 80 : 70) : 104, bar = 12;
  // x0: the bars of the parts. xs: the bars of what they are split into, in the second stage.
  const side = narrow ? (split || short ? 146 : 104) : 150, xs = two ? Math.max(side, Math.min(230, w * 0.2)) : side, x0 = two ? xs + Math.max(150, Math.min(230, w * 0.2)) : split && !narrow ? 200 : side;
  const xg = two ? xs : x0, x1 = w - end, n = v => v.toFixed(1);
  // Pixels for one unit of money: the most that fits.
  let k = 0;
  for (let step = room / all / 2, i = 0; i < 24; i++, step /= 2) if (fits(k + step)) k += step;
  k = Math.max(k, 24 / all);
  const tall = all * k, top = T + (room - tall) / 2;   // the income stands in the middle of the height
  const iso = s => `\u2066${esc(s)}\u2069`, share = v => iso(Math.round(100 * v / Math.max(1, income)) + '%');
  const label = (x, y, name, sum, cls = '') => `<text direction="rtl" x="${n(x)}" y="${n(y - 3)}" class="flow-name">${esc(name)}</text><text direction="rtl" x="${n(x)}" y="${n(y + 14)}" class="flow-sum${cls}">${sum}</text>`;
  // One line: a name, cut to the room it has, and its sum.
  const line = (x, y, name, sum, cls) => {
    const most = Math.max(3, Math.floor((x - 8 - sum.replace(/[\u2066\u2069]/g, '').length * 7.4) / 6.6)), short = name.length > most ? name.slice(0, most - 1).trimEnd() + '…' : name;
    return `<text direction="rtl" x="${n(x)}" y="${n(y)}" class="flow-line${cls}">\u2068${esc(short)}\u2069 <tspan class="flow-sum">${sum}</tspan></text>`;
  };
  // Beside the bar the ribbons of the first stage run level for as long as the longest words, which so never touch one.
  const brief = w < 760, headOf = p => `${p.name} ${money(p.v)}${brief ? '' : ` · ${Math.round(100 * p.v / Math.max(1, income))}%`}`;
  const flat = two ? Math.min((x1 - x0) * 0.66, Math.max(...parts.filter(p => p.goals).map(p => headOf(p).length * 7.2)) + 4) : 0;
  // A ribbon of t pixels from (xr, a) to a bar at (xl, b), level for its last `level` pixels.
  const ribbon = (xr, a, xl, b, t, fill, level = 0) => {
    const xe = xl + Math.max(bar, level), mid = (xr + xe) / 2;
    return `<path d="M${n(xr)} ${n(a)}C${n(mid)} ${n(a)} ${n(mid)} ${n(b)} ${n(xe)} ${n(b)}${xe > xl + bar ? `H${n(xl + bar)}V${n(b + t)}H${n(xe)}` : `V${n(b + t)}`}C${n(mid)} ${n(b + t)} ${n(mid)} ${n(a + t)} ${n(xr)} ${n(a + t)}Z" fill="${fill}"/><rect x="${n(xl)}" y="${n(b)}" width="${bar}" height="${n(t)}" rx="${n(Math.min(3, t / 2))}" fill="${fill}"/>`;
  };
  const thick = v => Math.max(1.5, v * k);
  let from = top, to = T + Math.max(0, room - parts.reduce((sum, p) => sum + tallOf(p, k), gaps)) / 2;
  const bands = parts.map(p => {
    const place = tallOf(p, k), t = thick(p.v), b = to + (place - t) / 2, sum = iso(money(p.v)), said = `${sum} · ${share(p.v)}`;
    let html;
    if (!p.goals) {
      const mid = to + place / 2, press = p.more ? ` is-more" data-flow-part="${esc(p.name)}" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${esc(`${p.name} ${money(p.v)}, פירוט`)}` : '';
      // What opens is a box around the words, with an arrow at its end.
      const box = p.more ? `<rect class="flow-tap" x="1" y="${n(mid - 21)}" width="${n(x0 - 6)}" height="42" rx="10"/><path class="flow-arrow" d="M${n(17)} ${n(mid - 5)}l-5 5 5 5"/>` : '';
      html = `<g class="flow-part${press}">${ribbon(x1, from, x0, b, t, p.fill, flat)}${box}${label(x0 - (short ? 15 : 12), mid, p.name, said)}</g>`;
    }
    else {
      // Two stages: the part is one ribbon, and opens from its bar. One: its rows leave the income themselves.
      // Its words stand over its bar, and never on a ribbon.
      const rows = p.goals.reduce((sum, g) => sum + rowOf(g, k), AIR * (p.goals.length - 1));
      let a = two ? b : from, y = two ? to + (place - rows) / 2 : to + HEAD;
      const inner = p.goals.map(g => {
        const tallRow = rowOf(g, k), thin = thick(g.v), at = y + tallRow / 2;
        const out = `<g class="flow-part"><title>${esc(`${g.name}: ${money(g.v)}`)}</title>${ribbon(two ? x0 : x1, a, xg, at - thin / 2, thin, g.fill)}${line(xg - 12, at + 4.5, g.name, iso(money(g.v)), '')}</g>`;
        a += g.v * k; y += tallRow + AIR;
        return out;
      }).join('');
      html = two
        ? `<g class="flow-part">${ribbon(x1, from, x0, b, t, p.fill, flat)}<text direction="rtl" text-anchor="end" x="${n(x0)}" y="${n(b - 7)}" class="flow-line is-head">${esc(p.name)} <tspan class="flow-sum">${brief ? sum : said}</tspan></text></g>${inner}`
        : line(x0 - 12, to + 13, p.name, narrow ? sum : said, ' is-head') + inner;
    }
    from += p.v * k; to += place + gap;
    return html;
  }).join('');
  const got = Math.min(1, income / all) * tall, over = tall - got;
  const said = p => `${p.name} ${money(p.v)}${p.goals ? ` (${p.goals.map(g => `${g.name} ${money(g.v)}`).join(', ')})` : ''}`;
  return `<svg class="flow" viewBox="0 0 ${w} ${h}" role="${short ? 'group' : 'img'}" aria-label="${esc(`הכנסה ${money(income)}. ${parts.map(said).join(', ')}`)}">${bands}
    <rect x="${n(x1)}" y="${n(top)}" width="${bar}" height="${n(got)}" rx="3" fill="var(--accent)"/>${label(w - 2, top + got / 2, 'הכנסה', iso(money(income)))}${over > 0.5 && left < 0 ? `<rect x="${n(x1)}" y="${n(top + got)}" width="${bar}" height="${n(over)}" rx="3" fill="var(--loss-fill)"/>${label(w - 2, Math.min(h - 17, Math.max(top + got + over / 2, top + got / 2 + 34)), 'חריגה', iso(money(-left)), ' is-over')}` : ''}</svg>`;
}

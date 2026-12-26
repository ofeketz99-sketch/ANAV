// A trial, seen only at ?style: the four shapes the user drew (one round corner, a side that goes in, a corner drawn to a point,
// a side that swells), each on the whole site or all of them together, and the leading result of every calculator on the accent.
// Nothing is saved with the user's data, and without ?style nothing of this is loaded. Once it is decided on, the chosen shape
// becomes a setting with a way back to the regular look, and this file and styles/style-demo.css are deleted.
const KEY = 'anav.styleDemo2', root = document.documentElement;
const draw = d => `<svg viewBox="0 0 22 22" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ROWS = [
  ['shape', 'צורה', [
    ['', 'רגילה', 'M6 3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z'],
    ['corner', 'פינה עגולה', 'M3 3h16v7a9 9 0 0 1-9 9H3z'],
    ['dent', 'צד שקוע', 'M3 3h16q-6 8 0 16H3z'],
    ['tail', 'פינה לחוד', 'M3 3h16v13H10q-5 0-7 5z'],
    ['bulge', 'צד תפוח', 'M3 3h13q6 8 0 16H3z'],
    ['mix', 'שילוב', 'M3 3h6v6H3zM13 3h6q-3 3 0 6h-6zM3 13h6v3a3 3 0 0 1-3 3H3zM13 13h4q3 3 0 6h-4z']]],
  ['strong', 'עוצמה', [['', 'עדינה'], ['on', 'בולטת']]],
  ['lead', 'תיבה ראשית', [['', 'רגילה'], ['on', 'צבועה']]],
];
let now = { shape: 'mix', strong: 'on', lead: '' };
try { now = { ...now, ...JSON.parse(sessionStorage.getItem(KEY)) }; } catch (_) { /* the first look */ }

// The parts of the site by size: [selector, how deep a curve is, how round a corner is, the colour of its edge]. Gentle, and strong.
const FIELD = 'input:not([type="range"], [type="checkbox"], [type="radio"], [type="color"], [type="file"])';
const PARTS = {
  card: ['.main .card:not(.kpi), .sidebar', [8, 15], [26, 54], '--line'],
  box: ['.main .kpi:not(.pos-pair *)', [7, 13], [18, 34], '--edge'],
  button: ['.btn-primary, .btn-ghost', [4, 8], [11, 19], '--edge'],
  icon: ['.icon-btn:not(.quick-btn)', [3, 6], [11, 18], '--line'],
  chip: ['.inv-chip, .tr-tags button', [4, 7], [10, 16], '--line'],
  group: ['.seg, .area-tabs, .notes-mode, .top-currency', [4, 7], [11, 18], '--line'],
  field: [`${FIELD}, select, textarea, .slider-track`, [0, 0], [10, 17], '--field-line'],
};
// Where a part cannot take the shape (a field has no room for a point), it is simply sharp, with the one round corner when that is the shape.
const MIX = { card: 'corner', box: 'dent', button: 'tail', icon: 'corner', chip: 'bulge', group: 'corner', field: 'corner' };
const SHAPES = {
  corner: (sel, d, r) => `${sel} { border-radius: 3px 3px ${r}px 3px; }`,
  bulge: (sel, d) => (d ? `${sel} { border-radius: 3px ${d}px ${d}px 3px / 3px 50% 50% 3px; }` : ''),
  // The side is cut by an ellipse, and the same ellipse draws the edge along the cut. What is outside the box (a menu, a halo) stays.
  dent: (sel, d, r, line) => (d ? `${sel} { --cut: ${3 * d}px 67.1% at calc(100% + ${2 * d}px) 50%; background-image: radial-gradient(var(--cut), var(${line}) calc(100% + 1px), transparent calc(100% + 1.6px)); background-origin: border-box; background-repeat: no-repeat; -webkit-mask: radial-gradient(var(--cut), transparent calc(100% - .4px), #000 calc(100% + .4px)) no-clip; mask: radial-gradient(var(--cut), transparent calc(100% - .4px), #000 calc(100% + .4px)) no-clip; box-shadow: none; }` : ''),
  tail: (sel, d, r, line, part) => (['card', 'box', 'button', 'chip'].includes(part) ? `:is(${sel}) { ${part === 'button' || part === 'chip' ? 'position: relative; ' : ''}overflow: visible; }
:is(${sel})::after { content: ''; position: absolute; top: calc(100% + 1px - var(--w, 1px)); left: -1px; width: ${d * 1.6}px; height: ${Math.min(d, 11) + 1}px; box-sizing: border-box; border-left: var(--w, 1px) solid var(${line}); background: radial-gradient(100% 100% at 100% 100%, var(${line}) 100%, transparent calc(100% + var(--w, 1px))) border-box, var(--fill); -webkit-mask: radial-gradient(100% 100% at 100% 100%, transparent calc(100% - .5px), #000 100%) border-box; mask: radial-gradient(100% 100% at 100% 100%, transparent calc(100% - .5px), #000 100%) border-box; pointer-events: none; }` : ''),
};
const link = document.createElement('link'), shapes = document.createElement('style');
link.rel = 'stylesheet';
link.href = new URL('../styles/style-demo.css', import.meta.url);
document.head.append(link, shapes);

const bar = document.createElement('section');
bar.id = 'styleDemo';
bar.className = 'card';
bar.setAttribute('aria-label', 'הדגמת סגנון');
bar.innerHTML = ROWS.map(([key, name, list]) => `<div class="seg" role="group" aria-label="${name}"><span>${name}</span>${list.map(([v, t, d]) => `<button type="button" data-demo="${key}" data-v="${v}" title="${t}">${d ? draw(d) : ''}<b>${t}</b></button>`).join('')}</div>`).join('') + '<button type="button" class="btn-ghost" data-hide title="הסרגל חוזר ברענון הדף">הסתרה</button>';
document.body.append(bar);
function show() {
  for (const [key] of ROWS) if (now[key]) root.setAttribute(`data-demo-${key}`, now[key]); else root.removeAttribute(`data-demo-${key}`);
  for (const b of bar.querySelectorAll('[data-demo]')) b.setAttribute('aria-pressed', String(now[b.dataset.demo] === b.dataset.v));
  const k = now.strong ? 1 : 0;
  shapes.textContent = !now.shape ? '' : Object.entries(PARTS).map(([part, [sel, d, r, line]]) => {
    const own = `:is(${sel}):not(#styleDemo, #styleDemo *, .phone .topbar *, .phone .area-tabs, .phone #budImportCard, .tr-side)`, shape = now.shape === 'mix' ? MIX[part] : now.shape;
    return `${own} { border-radius: 3px; }\n${SHAPES[shape](own, d[k], r[k], line, part)}`;
  }).join('\n');
  sessionStorage.setItem(KEY, JSON.stringify(now));
}
bar.addEventListener('click', e => { const b = e.target.closest('button'); if (b?.dataset.hide !== undefined) bar.hidden = true; else if (b) { now[b.dataset.demo] = b.dataset.v; show(); } });
show();

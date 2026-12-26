// A trial, seen only at ?style: boxes and buttons as notes and scraps of paper. No two have the same outline, and the paper
// floats a little behind the content, which itself stays straight and still. Also the leading result on the accent.
// Nothing is saved with the user's data, and without ?style nothing of this is loaded. Once it is decided on, the chosen look
// becomes a setting with a way back to the regular one, and this file and styles/style-demo.css are deleted.
const KEY = 'anav.styleDemo3', root = document.documentElement;
const draw = d => `<svg viewBox="0 0 22 22" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ROWS = [
  ['shape', 'צורה', [
    ['', 'רגילה', 'M6 3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z'],
    ['note', 'פתקים', 'M3 4q8-2 15 0 2 7 0 11-2 4-7 3-5-1-9 2 2-8 1-16z'],
    ['cut', 'גזור ביד', 'M4 3l14 2 1 6-2 7-8 1-6-2 1-8z'],
    ['torn', 'נייר קרוע', 'M3 3q8 1 16 0-1 7 0 13l-2 2-2-1-2 2-3-2-2 2-3-1-2 1q1-8 0-16z'],
    ['mix', 'מעורב', 'M3 4q4-1 7 0-1 3 0 6-4-1-7 0 1-3 0-6zM13 3l6 1-1 6-6-1zM4 13l6 1v4l-2 1-2-1-3 1zM13 13q4 1 6 0v3q0 3-3 3h-3z']]],
  ['strong', 'עוצמה', [['', 'עדינה'], ['on', 'בולטת']]],
  ['float', 'תנועה', [['', 'בלי'], ['on', 'ריחוף']]],
  ['lead', 'תיבה ראשית', [['', 'רגילה'], ['on', 'צבועה']]],
];
let now = { shape: 'note', strong: 'on', float: 'on', lead: '', seed: 1 };
try { now = { ...now, ...JSON.parse(sessionStorage.getItem(KEY)) }; } catch (_) { /* the first look */ }

// ── The shapes ──
const PAPER = '.main .card, .sidebar, .btn-primary, .btn-ghost, .icon-btn:not(.quick-btn), .inv-chip, .seg, .area-tabs, .notes-mode, .top-currency';
const FIELD = 'input:not([type="range"], [type="checkbox"], [type="radio"], [type="color"], [type="file"]), select, textarea, .slider-track';
const NOT = '#styleDemo, #styleDemo *, .phone .topbar *, .phone .area-tabs, #budImportCard, .tr-side, #quizBody .q-top *';
const PAD = 12, ROOM = 30;   // how far the paper, and its shadow, may go out of the box
/** The same key always gives the same numbers, so a box keeps its shape when the screen is drawn again. */
function dice(key) {
  let h = 2166136261 ^ (now.seed * 7919);
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const f = n => n.toFixed(1);
function outline(w, h, kind, roll) {
  const small = Math.min(w, h), a = Math.max(1.6, Math.min(9, small * .085)) * (now.strong ? 1 : .5), way = (lo, hi) => lo + (hi - lo) * roll();
  if (kind === 'mix') kind = ['note', 'note', 'cut', 'torn'][Math.floor(roll() * 4)];
  const out = kind === 'cut' ? .8 : .55, odd = Math.floor(roll() * 4), curl = (odd + 1 + Math.floor(roll() * 3)) % 4;
  // Corners, clockwise from the top left. In a note one is wide and round and another is drawn out to a point.
  const P = [[0, 0, -1, -1], [w, 0, 1, -1], [w, h, 1, 1], [0, h, -1, 1]].map(([x, y, sx, sy], i) => {
    if (kind === 'note' && i === curl) return [x + sx * a * .25, y + sy * a * 1.05];
    const j = () => a * way(-1, kind === 'torn' ? .2 : out);
    return [x + sx * j(), y + sy * j()];
  });
  const R = P.map((_, i) => (kind === 'cut' ? 0 : kind === 'note' && i === odd ? Math.min(small * .44, a * way(3.2, 5.5)) : kind === 'note' && i !== curl ? a * way(.4, 1.6) : 1.2));
  const rough = kind === 'torn' ? [2, 3, 1][Math.floor(roll() * 3)] : -1;
  let d = '';
  P.forEach((p, i) => {
    const q = P[(i + 1) % 4], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / len, uy = (q[1] - p[1]) / len, nx = uy, ny = -ux;   // n points out of the box
    const s = [p[0] + ux * R[i], p[1] + uy * R[i]], e = [q[0] - ux * R[(i + 1) % 4], q[1] - uy * R[(i + 1) % 4]];
    d += i ? `Q${f(p[0])} ${f(p[1])} ${f(s[0])} ${f(s[1])}` : `M${f(s[0])} ${f(s[1])}`;
    if (i === rough) {
      const n = Math.max(4, Math.round(len / (small > 80 ? 8 : 5)));
      for (let k = 1; k < n; k++) { const t = (k + way(-.3, .3)) / n, o = Math.sin(t * 5 + p[0]) * a * .3 + way(-1, 1) * Math.min(2.6, a * .6); d += `L${f(s[0] + (e[0] - s[0]) * t + nx * o)} ${f(s[1] + (e[1] - s[1]) * t + ny * o)}`; }
      d += `L${f(e[0])} ${f(e[1])}`;
    } else if (kind === 'cut') {
      const t = way(.25, .75), o = a * way(-.7, .7);
      d += `L${f(s[0] + (e[0] - s[0]) * t + nx * o)} ${f(s[1] + (e[1] - s[1]) * t + ny * o)}L${f(e[0])} ${f(e[1])}`;
    } else {
      // A side goes in or out by an amount of its own, and never exactly in its middle.
      const o = 2 * a * (kind === 'torn' ? way(-.4, .3) : roll() < .5 ? way(-1.1, -.45) : way(.3, .65)), t = way(.32, .68);
      d += `Q${f(s[0] + (e[0] - s[0]) * t + nx * o)} ${f(s[1] + (e[1] - s[1]) * t + ny * o)} ${f(e[0])} ${f(e[1])}`;
    }
    if (i === 3) d += `Q${f(P[0][0])} ${f(P[0][1])} ${f(P[0][0] + (P[1][0] - P[0][0]) / (Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) || 1) * R[0])} ${f(P[0][1] + (P[1][1] - P[0][1]) / (Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) || 1) * R[0])}Z`;
  });
  return d;
}
const moved = (d, by) => d.replace(/-?\d+\.\d/g, n => f(Number(n) + by));
// Only the edge and what is outside of it: a paper that is partly see-through must not show its own shadow.
const mask = (d, w, h, edge, soft, up) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><filter id="b" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="${up}"/></filter><clipPath id="c"><path clip-rule="evenodd" d="M0 0H${w}V${h}H0Z${d}"/></clipPath><g clip-path="url(#c)"><path d="${d}" transform="translate(0 ${up})" filter="url(#b)" opacity="${soft}"/></g><path d="${d}" fill="none" stroke="#000" stroke-width="2" opacity="${edge}"/></svg>`)}")`;

// ── Dressing the page ──
const seen = new WeakMap(), sizes = new ResizeObserver(list => { for (const x of list) if (seen.has(x.target)) paper(x.target); });
const keyOf = el => { const box = el.closest('[id]'), name = box?.id || ''; return name + (box === el ? '' : el.tagName + [...(box || document.body).querySelectorAll(el.tagName)].indexOf(el)); };
function bare(el) {
  for (const k of ['paper', 'paperAt', 'paperCut', 'scrap']) delete el.dataset[k];
  for (const k of ['--p', '--m', '--ms', '--ph', '--bw', '--turn', '--time', '--late', '--dx', '--dy', '--scrap']) el.style.removeProperty(k);
}
function paper(el) {
  const w = el.offsetWidth, h = el.offsetHeight;
  if (!w || !h || !now.shape) return;
  const key = seen.get(el), is = `${w}x${h}`;
  if (el.dataset.paper === is) return;
  const roll = dice(key), d = outline(w, h, now.shape, roll), by = moved(d, PAD), far = moved(d, ROOM), W = w + 2 * ROOM, H = h + 2 * ROOM, set = (k, v) => el.style.setProperty(k, v), way = () => 2 * roll() - 1;
  // A box that scrolls has no paper behind it: it is cut to the shape itself, inside its own size.
  if (el.dataset.paperCut !== undefined) { set('--p', `path("${moved(outline(w - 12, h - 12, now.shape, dice(key)), 6)}")`); el.dataset.paper = is; return; }
  const up = Math.min(w, h) > 48 ? 6 : 3;   // a small paper floats lower
  set('--p', `path("${by}")`);
  set('--ph', `${H}px`);
  set('--m', mask(far, W, H, .2, .3, up));
  set('--ms', mask(far, W, H, 1, .2, up));
  set('--turn', `${(way() * Math.min(2, 4 / (Math.max(w, h) / 2) * 57.3) * (now.strong ? 1 : .5)).toFixed(2)}deg`);
  set('--time', `${(7 + 6 * roll()).toFixed(1)}s`);
  set('--late', `${(-12 * roll()).toFixed(1)}s`);
  set('--dx', `${(way() * 1.6).toFixed(1)}px`);
  set('--dy', `${((roll() < .5 ? -1 : 1) * (1.2 + 1.6 * roll()) * (w > 120 ? 1 : .5)).toFixed(1)}px`);
  el.dataset.paper = is;
}
function dress() {
  if (!now.shape) return;
  // A part that moved to another place (the tabs of a screen go up to the top bar) may have lost its position, or its edge.
  for (const el of document.querySelectorAll('[data-paper]')) {
    const s = getComputedStyle(el);
    if (s.borderTopStyle === 'none' || s.borderTopWidth === '0px' || el.matches(NOT)) { sizes.unobserve(el); seen.delete(el); bare(el); } else if (s.position === 'static') el.dataset.paperAt = '';
  }
  for (const el of document.querySelectorAll(PAPER)) {
    if (seen.has(el) || el.matches(NOT) || !el.offsetWidth) continue;
    const s = getComputedStyle(el);
    if (s.position === 'fixed' || s.borderTopStyle === 'none' || s.borderTopWidth === '0px') continue;
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { if (!el.matches('.sidebar')) { scrap(el); continue; } el.dataset.paperCut = ''; }
    if (s.position === 'static') el.dataset.paperAt = '';
    el.style.setProperty('--bw', s.borderTopWidth);
    seen.set(el, keyOf(el));
    paper(el);
    sizes.observe(el);
  }
  for (const el of document.querySelectorAll(FIELD)) if (el.dataset.scrap === undefined && !el.matches(NOT) && el.offsetWidth) scrap(el);
}
/** What cannot have a paper behind it (a field, a box that scrolls) only gets corners that are not alike. */
function scrap(el) {
  const roll = dice(keyOf(el)), r = () => `${Math.round(3 + roll() * roll() * (now.strong ? 17 : 9))}px`;
  el.dataset.scrap = '';
  el.style.setProperty('--scrap', `${r()} ${r()} ${r()} ${r()} / ${r()} ${r()} ${r()} ${r()}`);
}
let due = 0;
const later = () => { due ||= requestAnimationFrame(() => { due = 0; dress(); }); };
new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'open'] });
addEventListener('resize', later);

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../styles/style-demo.css', import.meta.url);
document.head.append(link);
const bar = document.createElement('section');
bar.id = 'styleDemo';
bar.className = 'card';
bar.setAttribute('aria-label', 'הדגמת סגנון');
bar.innerHTML = ROWS.map(([key, name, list]) => `<div class="seg" role="group" aria-label="${name}"><span>${name}</span>${list.map(([v, t, d]) => `<button type="button" data-demo="${key}" data-v="${v}" title="${t}">${d ? draw(d) : ''}<b>${t}</b></button>`).join('')}</div>`).join('') + '<button type="button" class="btn-ghost" data-mix title="צורות חדשות לכל התיבות">ערבוב</button><button type="button" class="btn-ghost" data-hide title="הסרגל חוזר ברענון הדף">הסתרה</button>';
document.body.append(bar);
function show() {
  for (const [key] of ROWS) if (now[key]) root.setAttribute(`data-demo-${key}`, now[key]); else root.removeAttribute(`data-demo-${key}`);
  for (const b of bar.querySelectorAll('[data-demo]')) b.setAttribute('aria-pressed', String(now[b.dataset.demo] === b.dataset.v));
  sizes.disconnect();
  for (const el of document.querySelectorAll('[data-paper], [data-paper-at], [data-scrap]')) { seen.delete(el); bare(el); }
  dress();
  try { sessionStorage.setItem(KEY, JSON.stringify(now)); } catch (_) { /* only for this visit */ }
}
bar.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.hide !== undefined) { bar.hidden = true; return; }
  if (b.dataset.mix !== undefined) now.seed++; else now[b.dataset.demo] = b.dataset.v;
  show();
});
link.addEventListener('load', show);

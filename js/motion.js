// Motion: page transitions, sliding markers and lists that rearrange. Nothing here touches data.
// The new page is always applied at once; what leaves the screen is a picture of the old one, so a quick click never
// meets a half-switched page. With reduced motion, or in a hidden tab, things simply switch.

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const motionOff = () => reduced.matches || document.hidden;

// ── The chosen transition: random by default ──
export const KINDS = { random: 'אקראי', slide: 'החלקה לצד', depth: 'צלילה לעומק', morph: 'שינוי צורה', wipe: 'קו סורק', cascade: 'מפל', flip: 'היפוך כרטיסים', scatter: 'פיזור מהמרכז', gather: 'איסוף לנקודה', sequence: 'אחד אחד', pop: 'החלפה בפופ', fade: 'החלפה בעמעום', none: 'ללא מעבר' };
const KIND_KEY = 'anav.transition';
export function getKind() {
  try { const k = localStorage.getItem(KIND_KEY); return Object.hasOwn(KINDS, k) ? k : 'random'; } catch (_) { return 'random'; }
}
export function setKind(k) { try { localStorage.setItem(KIND_KEY, k); } catch (_) { /* no storage */ } }

const rand = (a, b) => a + Math.random() * (b - a);
const shuffle = list => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};
// Each kind comes up once before any repeats, and never the same one twice in a row.
let bag = [], lastKind = '';
function nextKind() {
  const chosen = getKind();
  if (chosen !== 'random') return chosen;
  if (!bag.length) {
    bag = shuffle(Object.keys(KINDS).filter(k => k !== 'random' && k !== 'none'));
    if (bag.at(-1) === lastKind) bag.reverse();
  }
  return (lastKind = bag.pop());
}

const ease = {
  in: t => t ** 2.6,
  inOut: t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  out: t => 1 - (1 - t) ** 3.4,
  back: t => 1 + 2.3 * (t - 1) ** 3 + 1.3 * (t - 1) ** 2,
};
const REST = { x: 0, y: 0, s: 1, r: 0 };
// One flight, sampled into keyframes: a curved line (bend, px), its own easing and its own opacity curve.
function fly(el, from, to, { dur, delay = 0, easing = ease.out, bend = 0, opacity = () => 1, fill = 'backwards' }) {
  const a = { ...REST, ...from }, b = { ...REST, ...to };
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
  const steps = 16;
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, e = easing(t), arc = bend * Math.sin(Math.PI * Math.min(1, e)), mix = k => a[k] + (b[k] - a[k]) * e;
    return {
      transform: `translate(${(mix('x') + nx * arc).toFixed(2)}px, ${(mix('y') + ny * arc).toFixed(2)}px) rotate(${mix('r').toFixed(2)}deg) scale(${Math.max(0, mix('s')).toFixed(4)})`,
      opacity: Math.max(0, Math.min(1, opacity(t))),
    };
  });
  return el.animate(frames, { duration: dur, delay, fill });
}
const appear = t => t * 3;
const vanishLate = t => (t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45);

// ── What moves: every box on its own, and the objects inside it ──
const CONTAINERS = '#calcView, #portfolioView, #budgetsView, .page-head, .kpis, .grid-2, .port-panel, #budMain, #budMonthPanel, #budAllPanel, #budFixedPanel, #budMonthsPanel, #budCardsPanel, #budLabelsPanel, #budInsightsPanel, #budInsights';
const PARTS = 'h2, .sub, .slider-row, .btn-ghost, .btn-primary, .seg, .bar-row, .chart svg, textarea, .notes-mode, tbody tr';
const onScreen = r => r.bottom > 0 && r.top < innerHeight;
const centre = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
function collect(root) {
  const units = [];
  const visit = el => {
    if (el.matches('.float-panel, [hidden]')) return;
    if (el.matches(CONTAINERS)) { for (const c of el.children) visit(c); return; }
    const rect = el.getBoundingClientRect();
    if (rect.width && rect.height && onScreen(rect)) units.push({ el, rect });
  };
  for (const c of root.children) visit(c);
  return units;
}

// A still picture of a box, laid exactly over it. Rows below the screen are left out, so a long table stays light.
function ghostOf({ el, rect }, layer, origin) {
  const ghost = el.cloneNode(true);
  const picks = ghost.querySelectorAll('select');
  el.querySelectorAll('select').forEach((s, i) => { picks[i].selectedIndex = s.selectedIndex; });
  const rows = el.querySelectorAll('tbody tr');
  if (rows.length > 30) {
    const heads = ghost.querySelectorAll('thead th'), copies = ghost.querySelectorAll('tbody tr');
    el.querySelectorAll('thead th').forEach((c, i) => { heads[i].style.width = c.offsetWidth + 'px'; });
    ghost.querySelectorAll('table').forEach(t => { t.style.tableLayout = 'fixed'; });
    rows.forEach((r, i) => { if (r.getBoundingClientRect().top > innerHeight) copies[i].remove(); });
  }
  // Ids stay only inside drawings, where gradients are looked up by them.
  for (const n of [ghost, ...ghost.querySelectorAll('*')]) {
    if (!n.closest('svg')) n.removeAttribute('id');
    n.removeAttribute('name');
  }
  ghost.classList.add('ghost');
  Object.assign(ghost.style, { left: rect.left - origin.left + 'px', top: rect.top - origin.top + 'px', width: rect.width + 'px', height: rect.height + 'px', translate: 'none', transform: 'none' });
  layer.append(ghost);
  return { el: ghost, rect, source: el };
}
function partsOf({ el }) {
  if (!el.matches('.card') || el.matches('.kpi')) return [];
  return [...el.querySelectorAll(PARTS)].filter(p => { const r = p.getBoundingClientRect(); return r.width && onScreen(r); }).slice(0, 26);
}
// The objects of a box drift apart as it leaves, and settle one after another as it arrives.
// Table rows only fade and shrink: they sit in a scroller.
function partsOut(unit, delay, dur) {
  for (const p of partsOf(unit)) {
    const to = p.matches('tr') ? { s: 0.96 } : { x: rand(-70, 70), y: rand(-50, 50), r: rand(-10, 10), s: rand(0.6, 0.9) };
    fly(p, {}, to, { dur, delay: delay + rand(0, 80), easing: ease.in, opacity: t => 1 - t * 0.9, fill: 'both' });
  }
}
function partsIn(unit, delay) {
  const parts = partsOf(unit), order = shuffle(parts.map((_, i) => i));
  return parts.map((p, i) => {
    const row = p.matches('tr');
    const from = row ? { s: 0.97 } : { x: rand(-22, 22), y: rand(8, 26), s: 0.94 };
    return fly(p, from, {}, { dur: 380, delay: delay + 90 + Math.min(260, row ? i * 16 : order[i] * 14), opacity: t => t * 1.8 });
  });
}
// Charts draw themselves once, when their page opens.
function drawCharts(root, delay) {
  const out = [];
  for (const path of root.querySelectorAll('.chart .chart-line')) {
    if (!path.getClientRects().length) continue;
    const len = path.getTotalLength(), dash = `${len} ${len}`;
    out.push(path.animate([{ strokeDasharray: dash, strokeDashoffset: len }, { strokeDasharray: dash, strokeDashoffset: 0 }], { duration: 900, delay, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'backwards' }));
  }
  for (const bar of root.querySelectorAll('.bar-fill')) {
    out.push(bar.animate([{ width: '0%' }, { width: bar.style.width }], { duration: 650, delay: delay + rand(0, 160), easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
  }
  return out;
}
function spark(layer, at, origin, delay, dur) {
  const dot = document.createElement('i');
  dot.className = 'motion-spark';
  Object.assign(dot.style, { left: at.x - origin.left + 'px', top: at.y - origin.top + 'px' });
  layer.append(dot);
  dot.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.6 }, { transform: 'scale(0)', opacity: 0 }], { duration: dur, delay, easing: 'ease-in-out', fill: 'both' });
}

// How each kind leaves. Returns the moment (ms) the screen is clear.
const LEAVE = {
  scatter(ghosts, { stage }) {
    for (const g of ghosts) {
      const c = centre(g.rect), d = rand(0, 130);
      const to = { x: rand(stage.left, stage.right) - c.x, y: rand(stage.top, stage.bottom) - c.y, r: rand(-26, 26), s: rand(0.2, 0.45) };
      fly(g.el, {}, to, { dur: 430, delay: d, easing: ease.inOut, bend: rand(-120, 120), opacity: vanishLate, fill: 'both' });
      partsOut(g, d, 380);
    }
    return 520;
  },
  gather(ghosts, { from }) {
    for (const g of ghosts) {
      const c = centre(g.rect);
      fly(g.el, {}, { x: from.x - c.x, y: from.y - c.y, s: 0.03, r: rand(-40, 40) }, { dur: 420, delay: rand(0, 150), easing: ease.in, bend: rand(-140, 140), opacity: t => (t < 0.8 ? 1 : (1 - t) * 5), fill: 'both' });
    }
    return 540;
  },
  sequence(ghosts) {
    const step = Math.min(60, 340 / Math.max(1, ghosts.length));
    shuffle(ghosts).forEach((g, i) => fly(g.el, {}, { x: rand(-26, 26), y: rand(-26, 26), s: 0.86, r: rand(-4, 4) }, { dur: 190, delay: i * step, easing: ease.in, opacity: t => 1 - t, fill: 'both' }));
    return ghosts.length * step + 170;
  },
};
// How each kind arrives, one box at a time.
const ARRIVE = {
  scatter: (u, delay, { middle }) => { const c = centre(u.rect); return fly(u.el, { x: middle.x - c.x, y: middle.y - c.y, s: 0.06, r: rand(-22, 22) }, {}, { dur: 620, delay: delay + rand(0, 150), easing: ease.back, bend: rand(-60, 60), opacity: appear }); },
  gather: (u, delay, { to }) => { const c = centre(u.rect); return fly(u.el, { x: to.x - c.x, y: to.y - c.y, s: 0.03, r: rand(-30, 30) }, {}, { dur: 600, delay: delay + rand(0, 170), bend: rand(-130, 130), opacity: appear }); },
  sequence: (u, delay, { order, step }) => fly(u.el, { y: 22, s: 0.9 }, {}, { dur: 320, delay: delay + order.get(u) * step, easing: ease.back, opacity: t => t * 2 }),
};

// Each new box with the old box nearest to it; `left` are old boxes nobody took.
function pairUp(units, ghosts) {
  const left = new Set(ghosts), pairs = new Map();
  for (const u of units) {
    const c = centre(u.rect);
    let match = null, best = Infinity;
    for (const g of left) { const p = centre(g.rect), dist = Math.hypot(p.x - c.x, p.y - c.y); if (dist < best) { best = dist; match = g; } }
    if (match) left.delete(match);
    pairs.set(u, match);
  }
  return { pairs, left };
}
const byPlace = (a, b) => a.rect.top - b.rect.top || b.rect.right - a.rect.right;
// Kinds where the old page and the new one move together. Each returns the animations of the new boxes.
const TOGETHER = {
  // Down the menu the page moves on (to the left, as one reads); up the menu it comes back.
  slide(units, ghosts, { forward, box }) {
    const d = (forward ? 1 : -1) * Math.min(420, box.width * 0.3), lag = r => 110 * Math.max(0, r.top - box.top) / innerHeight;
    for (const g of ghosts) fly(g.el, {}, { x: d }, { dur: 360, delay: lag(g.rect), easing: ease.inOut, opacity: t => 1 - t * 1.25, fill: 'both' });
    return units.map(u => fly(u.el, { x: -d }, {}, { dur: 560, delay: 120 + lag(u.rect), opacity: t => t * 1.8 }));
  },
  // One camera: the old page passes by, the new one comes up from behind it.
  depth(units, ghosts, { middle }) {
    const from = (r, k) => { const c = centre(r); return { x: (c.x - middle.x) * k, y: (c.y - middle.y) * k, s: 1 + k }; };
    for (const g of ghosts) fly(g.el, {}, from(g.rect, 0.2), { dur: 400, easing: ease.inOut, opacity: t => 1 - t * 1.3, fill: 'both' });
    return units.map(u => fly(u.el, from(u.rect, -0.14), {}, { dur: 600, delay: 130, opacity: t => t * 1.7 }));
  },
  // Every box becomes the box that takes its place.
  morph(units, ghosts) {
    const { pairs, left } = pairUp(units, ghosts);
    const over = (a, b) => { const p = centre(a), q = centre(b); return `translate(${p.x - q.x}px, ${p.y - q.y}px) scale(${a.width / b.width}, ${a.height / b.height})`; };
    const timing = { duration: 540, easing: 'cubic-bezier(.45, 0, .1, 1)' };
    for (const g of left) fly(g.el, {}, { s: 0.94 }, { dur: 260, easing: ease.inOut, opacity: t => 1 - t, fill: 'both' });
    return units.map(u => {
      const g = pairs.get(u);
      if (!g) return fly(u.el, { s: 0.94 }, {}, { dur: 380, delay: 200, opacity: t => t * 1.5 });
      g.el.animate([{ transform: 'none', opacity: 1 }, { opacity: 0, offset: 0.6 }, { transform: over(u.rect, g.rect), opacity: 0 }], { ...timing, fill: 'both' });
      return u.el.animate([{ transform: over(g.rect, u.rect), opacity: 0 }, { opacity: 1, offset: 0.5 }, { transform: 'none', opacity: 1 }], { ...timing, fill: 'backwards' });
    });
  },
  // A line of light crosses the page; behind it the page is already the new one.
  wipe(units, ghosts, { box, layer, origin }) {
    const all = 640, part = r => ({ delay: all * (box.right - r.right) / box.width, duration: all * r.width / box.width });
    const beam = document.createElement('i');
    beam.className = 'motion-beam';
    beam.style.left = box.right - origin.left + 'px';
    layer.append(beam);
    beam.animate([{ transform: 'none', opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.9 }, { transform: `translateX(${-box.width}px)`, opacity: 0 }], { duration: all, fill: 'both' });
    for (const g of ghosts) g.el.animate([{ clipPath: 'inset(-40px 0 -40px -40px)' }, { clipPath: 'inset(-40px 100% -40px -40px)' }], { ...part(g.rect), fill: 'both' });
    return units.map(u => u.el.animate([{ clipPath: 'inset(-40px -40px -40px 100%)' }, { clipPath: 'inset(-40px -40px -40px 0)' }], { ...part(u.rect), fill: 'backwards' }));
  },
  // The old boxes fall away, the new ones drop into place from the top down.
  cascade(units, ghosts) {
    const lag = n => Math.min(55, 380 / Math.max(1, n));
    [...ghosts].sort(byPlace).reverse().forEach((g, i) => fly(g.el, {}, { y: 150, r: rand(-3, 3) }, { dur: 300, delay: i * lag(ghosts.length) * 0.5, easing: ease.in, opacity: t => 1 - t, fill: 'both' }));
    return [...units].sort(byPlace).map((u, i) => fly(u.el, { y: -90 }, {}, { dur: 520, delay: 220 + i * lag(units.length), opacity: t => t * 2 }));
  },
  // Cards turn over, from the menu's side outwards.
  flip(units, ghosts, { box }) {
    const turn = d => `perspective(1400px) rotateY(${d}deg)`, lag = r => 260 * (box.right - r.right) / box.width + 120 * Math.max(0, r.top - box.top) / innerHeight;
    for (const g of ghosts) g.el.animate([{ transform: turn(0), opacity: 1 }, { opacity: 1, offset: 0.8 }, { transform: turn(-90), opacity: 0 }], { duration: 230, delay: lag(g.rect), easing: 'cubic-bezier(.5, 0, .9, .6)', fill: 'both' });
    return units.map(u => u.el.animate([{ transform: turn(90), opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: turn(0), opacity: 1 }], { duration: 440, delay: 230 + lag(u.rect), easing: 'cubic-bezier(.15, .7, .25, 1)', fill: 'backwards' }));
  },
};

let run = null; // the last transition: { layer, entering, enterAt, separate, timer }
function finish() {
  if (!run) return;
  clearTimeout(run.timer);
  run.entering.forEach(a => a.cancel());
  run.layer.remove();
  run = null;
}
reduced.addEventListener('change', finish);

/** Switches the page inside `root`: `apply` draws the new one. `first`: the page is just loading, nothing leaves.
 * `replay`: the same page again, to show what the chosen transition looks like. */
export function pageTransition(root, apply, { first = false, replay = false } = {}) {
  const kind = first ? 'scatter' : nextKind();
  const toTop = () => { if (!first && scrollY > 0) scrollTo({ top: 0, behavior: 'instant' }); };
  if (motionOff() || kind === 'none') { finish(); apply(); toTop(); return; }

  // A click while the old page is still leaving: let it finish, and only change what comes in.
  const now = performance.now();
  const leaving = run && run.separate && now < run.enterAt ? run : null;
  if (leaving) { clearTimeout(run.timer); run.entering.forEach(a => a.cancel()); } else finish();

  const layer = leaving?.layer || document.createElement('div');
  if (!leaving) { layer.className = 'motion-layer'; layer.setAttribute('aria-hidden', 'true'); layer.inert = true; document.body.append(layer); }
  const origin = layer.getBoundingClientRect();
  const view = () => [...root.children].find(v => !v.hidden);
  const place = () => [...document.querySelectorAll('.tree-item')].findIndex(a => a.getAttribute('aria-current') === 'page');
  const oldPlace = place(), oldView = view(), old = first || leaving ? [] : collect(root);
  const text = new Map(old.map(u => [u.el, u.el.textContent]));
  let ghosts = old.map(u => ghostOf(u, layer, origin));

  apply();
  toTop();
  let units = collect(root);

  // Between tabs of one area the heading and the tab bar are the same objects: they stay, and slide if they moved.
  const entering = [];
  if (!replay && oldView === view() && oldView.id !== 'calcView') {
    for (const u of [...units]) {
      const g = ghosts.find(x => x.source === u.el);
      if (!g || !(u.el.matches('.area-tabs') || (!u.el.matches('.kpi') && text.get(u.el) === u.el.textContent))) continue;
      g.el.remove();
      ghosts = ghosts.filter(x => x !== g);
      units = units.filter(x => x !== u);
      const dy = g.rect.top - u.rect.top;
      if (Math.abs(dy) > 1) entering.push(fly(u.el, { y: dy }, {}, { dur: 420 }));
    }
  }

  const box = root.getBoundingClientRect();
  const stage = { left: box.left + 60, right: box.right - 60, top: Math.max(90, box.top), bottom: innerHeight - 60 };
  const middle = { x: (box.left + box.right) / 2, y: (stage.top + stage.bottom) / 2 };
  const side = x => ({ x, y: rand(stage.top + 60, stage.bottom - 60) });
  const [from, to] = shuffle([side(stage.left), side(stage.right)]);
  const step = Math.min(65, 380 / Math.max(1, units.length));
  const scene = { box, layer, origin, forward: place() >= oldPlace, stage, middle, from, to, step, order: new Map(shuffle(units).map((u, i) => [u, i])) };

  let clear = 0, end;
  const separate = !!ARRIVE[kind] || !!leaving;
  if (separate) {
    const arrive = ARRIVE[kind] || ARRIVE.sequence;
    clear = leaving ? run.enterAt - now : ghosts.length ? LEAVE[kind](ghosts, scene) : 0;
    if (kind === 'gather') { if (!leaving) spark(layer, from, origin, 120, 520); spark(layer, to, origin, Math.max(0, clear - 160), 560); }
    for (const u of units) entering.push(arrive(u, clear, scene), ...partsIn(u, clear + (arrive === ARRIVE.sequence ? scene.order.get(u) * step : 160)));
    end = clear + 1000;
  } else if (TOGETHER[kind]) {
    entering.push(...TOGETHER[kind](units, ghosts, scene));
    end = 1000;
  } else {
    // Each new box takes the place of the old box nearest to it, at its own random moment.
    const { pairs, left } = pairUp(units, ghosts);
    const swapOut = (g, d) => (kind === 'pop'
      ? fly(g.el, {}, { s: 0.55, r: rand(-7, 7) }, { dur: 230, delay: d, easing: t => ease.in(t) - 0.35 * Math.sin(Math.PI * t) * (1 - t), opacity: t => 1.5 - t * 1.5, fill: 'both' })
      : fly(g.el, {}, { s: 0.985, y: -6 }, { dur: 380, delay: d, easing: ease.inOut, opacity: t => 1 - t, fill: 'both' }));
    for (const u of units) {
      const d = rand(0, 340);
      if (pairs.get(u)) swapOut(pairs.get(u), d);
      entering.push(kind === 'pop'
        ? fly(u.el, { s: 0.5, r: rand(-6, 6) }, {}, { dur: 420, delay: d + 170, easing: ease.back, opacity: appear })
        : fly(u.el, { s: 0.985, y: 8 }, {}, { dur: 460, delay: d + 90, opacity: t => t * 1.2 }));
    }
    for (const g of left) swapOut(g, rand(0, 260));
    end = 950;
  }
  entering.push(...drawCharts(root, clear + 320));
  // The arrivals end by themselves; only the pictures of the old page are taken away. `run` stays, so that the next
  // transition can cancel an arrival still running on a slow computer before it measures the boxes.
  run = { layer, entering, enterAt: now + clear, separate, timer: setTimeout(() => layer.remove(), end) };
}

// ── A list drawn again after a change: new rows grow in, removed ones shrink away, the rest slide to their places ──
export function rearrange(list, draw, keyOf = el => el.textContent) {
  if (motionOff() || !list.checkVisibility()) { draw(); return; }
  const before = new Map([...list.children].map(el => [keyOf(el), { el, rect: el.getBoundingClientRect() }]));
  draw();
  const box = list.getBoundingClientRect();
  for (const el of list.children) {
    const key = keyOf(el), was = before.get(key);
    before.delete(key);
    if (!was) { fly(el, { s: 0.92, y: -10 }, {}, { dur: 420, easing: ease.back, opacity: t => t * 2 }); continue; }
    const dy = was.rect.top - el.getBoundingClientRect().top;
    if (Math.abs(dy) > 1) fly(el, { y: dy }, {}, { dur: 380 });
  }
  if (list.matches('tbody')) return; // a removed table row has no place to be shown outside its table; the rest close the gap
  for (const { el, rect } of before.values()) {
    el.classList.add('is-leaving');
    Object.assign(el.style, { top: rect.top - box.top + 'px', width: rect.width + 'px' });
    list.append(el);
    fly(el, {}, { s: 0.9, x: 40 }, { dur: 240, easing: ease.in, opacity: t => 1 - t, fill: 'both' }).finished.then(() => el.remove(), () => el.remove());
  }
}

// ── The filled marker of a tab bar or a switch: one shape that slides to the chosen button ──
export function initMarkers() {
  for (const bar of document.querySelectorAll('.area-tabs, .seg, .notes-mode')) {
    const mark = document.createElement('span');
    mark.className = 'slide-mark';
    mark.setAttribute('aria-hidden', 'true');
    bar.prepend(mark);
    bar.classList.add('has-mark');
    let placed = false;
    const place = slide => {
      const on = bar.querySelector('[aria-selected="true"], [aria-pressed="true"]');
      if (!on || !on.offsetWidth) { placed = false; return; }
      mark.style.transition = slide && placed ? '' : 'none';
      Object.assign(mark.style, { left: on.offsetLeft + 'px', top: on.offsetTop + 'px', width: on.offsetWidth + 'px', height: on.offsetHeight + 'px' });
      placed = true;
    };
    new MutationObserver(() => place(true)).observe(bar, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-pressed'] });
    new ResizeObserver(() => place(false)).observe(bar);
    document.fonts?.ready.then(() => place(false));
  }
}

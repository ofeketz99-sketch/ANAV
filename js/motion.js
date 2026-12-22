// Motion: page transitions, sliding markers and lists that rearrange. Nothing here touches data.
// The new page is always applied at once; what leaves the screen is a picture of the old one, so a quick click never
// meets a half-switched page. With reduced motion, or in a hidden tab, things simply switch.

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const motionOff = () => reduced.matches || document.hidden;

// ── The chosen transition: random by default ──
export const KINDS = { random: 'אקראי', morph: 'שינוי צורה', cascade: 'מפל', flip: 'היפוך כרטיסים', gather: 'איסוף לנקודה', sequence: 'אחד אחד', pop: 'החלפה בפופ', fade: 'החלפה בעמעום', none: 'ללא מעבר' };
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
  // A fall that ends with one small bounce.
  drop: t => (t < 0.7 ? (t / 0.7) ** 2 : 1 - 0.035 * Math.sin(Math.PI * (t - 0.7) / 0.3)),
  back: t => 1 + 2.3 * (t - 1) ** 3 + 1.3 * (t - 1) ** 2,
};
const REST = { x: 0, y: 0, s: 1, r: 0 };
// One flight, sampled into keyframes: a curved line (bend, px), its own easing and its own opacity curve.
function fly(el, from, to, { dur, delay = 0, easing = ease.out, bend = 0, opacity = () => 1, fill = 'backwards' }) {
  const a = { ...REST, ...from }, b = { ...REST, ...to };
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
  const steps = easing === ease.drop ? 40 : 16;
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
// What is written in a box melts into a blur and comes out of one, so the box itself can change its shape under it.
const BLUR = 'blur(16px)', SHARP = 'blur(0px)';
const insides = el => (el.matches('.card') ? [...el.children].filter(c => c.getClientRects().length) : [el]);
const melt = (el, { dur, delay = 0 }) => insides(el).forEach(c => c.animate(
  [{ filter: SHARP, ...(c !== el && { opacity: 1 }) }, { filter: BLUR, ...(c !== el && { opacity: 0 }) }], { duration: dur, delay, easing: 'ease-in', fill: 'both' }));
const clearUp = (el, { dur, delay = 0 }) => insides(el).map(c => c.animate(
  [{ filter: BLUR, ...(c !== el && { opacity: 0 }) }, { filter: SHARP, ...(c !== el && { opacity: 1 }) }], { duration: dur, delay, easing: 'ease-out', fill: 'backwards' }));

// ── What moves: every box on its own, and the objects inside it ──
const CONTAINERS = '#calcView, #portfolioView, #budgetsView, #growthView, .growth-grid, .growth-side, .growth-results, .growth-cards, .page-head, .kpis, .grid-2, .port-panel, #budMain, #budMonthPanel, #budAllPanel, #budFixedPanel, #budMonthsPanel, #budCardsPanel, #budLabelsPanel, #budInsightsPanel, #budInsights';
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
// The objects of a box settle one after another as it arrives. Table rows only fade and shrink: they sit in a scroller.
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
  // Every box falls off the screen at its own moment and its own speed; then the page stays empty for a breath.
  cascade(ghosts) {
    let last = 0;
    for (const g of ghosts) {
      const delay = rand(0, 260), dur = rand(380, 640);
      last = Math.max(last, delay + dur);
      fly(g.el, {}, { y: innerHeight - g.rect.top + 60, r: rand(-9, 9) }, { dur, delay, easing: t => t ** 2.2, fill: 'both' });
    }
    return last + 220;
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
  cascade: (u, delay) => fly(u.el, { y: -u.rect.bottom - 40, r: rand(-3, 3) }, {}, { dur: rand(620, 1050), delay: delay + rand(0, 480), easing: ease.drop }),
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
// Kinds where the old page and the new one move together. Each returns the animations of the new boxes.
const TOGETHER = {
  // Every box becomes the box that takes its place.
  morph(units, ghosts) {
    const { pairs, left } = pairUp(units, ghosts);
    const over = (a, b) => { const p = centre(a), q = centre(b); return `translate(${p.x - q.x}px, ${p.y - q.y}px) scale(${a.width / b.width}, ${a.height / b.height})`; };
    const timing = { duration: 760, easing: 'cubic-bezier(.45, 0, .1, 1)' };
    for (const g of left) { melt(g.el, { dur: 260 }); fly(g.el, {}, { s: 0.94 }, { dur: 340, easing: ease.inOut, opacity: t => 1 - t, fill: 'both' }); }
    return units.flatMap(u => {
      const g = pairs.get(u);
      if (!g) return [fly(u.el, { s: 0.94 }, {}, { dur: 420, delay: 300, opacity: t => t * 1.5 }), ...clearUp(u.el, { dur: 460, delay: 300 })];
      melt(g.el, { dur: 270 });
      g.el.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.36 }, { opacity: 0, offset: 0.56 }, { transform: over(u.rect, g.rect), opacity: 0 }], { ...timing, fill: 'both' });
      return [u.el.animate([{ transform: over(g.rect, u.rect), opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.48 }, { transform: 'none', opacity: 1 }], { ...timing, fill: 'backwards' }),
        ...clearUp(u.el, { dur: 420, delay: 400 })];
    });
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
  const kind = first ? 'sequence' : nextKind();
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
  const oldView = view(), old = first || leaving ? [] : collect(root);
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
  const side = x => ({ x, y: rand(stage.top + 60, stage.bottom - 60) });
  const [from, to] = shuffle([side(stage.left), side(stage.right)]);
  const step = Math.min(65, 380 / Math.max(1, units.length));
  const scene = { box, from, to, step, order: new Map(shuffle(units).map((u, i) => [u, i])) };

  let clear = 0, end, charts = 320;
  const separate = !!ARRIVE[kind] || !!leaving;
  if (separate) {
    const arrive = ARRIVE[kind] || ARRIVE.sequence;
    clear = leaving ? run.enterAt - now : ghosts.length ? LEAVE[kind](ghosts, scene) : 0;
    if (kind === 'gather') { if (!leaving) spark(layer, from, origin, 120, 520); spark(layer, to, origin, Math.max(0, clear - 160), 560); }
    for (const u of units) {
      entering.push(arrive(u, clear, scene));
      if (arrive !== ARRIVE.cascade) entering.push(...partsIn(u, clear + (arrive === ARRIVE.sequence ? scene.order.get(u) * step : 160)));
    }
    end = clear + 1000;
    if (arrive === ARRIVE.cascade) charts = 600;
  } else if (TOGETHER[kind]) {
    entering.push(...TOGETHER[kind](units, ghosts, scene));
    end = 1000;
    if (kind === 'morph') charts = 450;
  } else {
    // Each new box takes the place of the old box nearest to it, at its own random moment.
    const { pairs, left } = pairUp(units, ghosts);
    const pop = kind === 'pop';
    const swapOut = (g, d) => {
      melt(g.el, { dur: pop ? 220 : 620, delay: d });
      if (pop) fly(g.el, {}, { s: 0.55, r: rand(-7, 7) }, { dur: 280, delay: d, easing: t => ease.in(t) - 0.35 * Math.sin(Math.PI * t) * (1 - t), opacity: t => 1.8 - t * 1.8, fill: 'both' });
      else fly(g.el, {}, {}, { dur: 760, delay: d, opacity: t => 1.5 - t * 1.5, fill: 'both' });
    };
    for (const u of units) {
      const d = rand(0, pop ? 340 : 260);
      if (pairs.get(u)) swapOut(pairs.get(u), d);
      if (pop) entering.push(fly(u.el, { s: 0.5, r: rand(-6, 6) }, {}, { dur: 460, delay: d + 200, easing: ease.back, opacity: appear }), ...clearUp(u.el, { dur: 480, delay: d + 260 }));
      else entering.push(fly(u.el, {}, {}, { dur: 700, delay: d + 420, opacity: t => t * 1.4 }), ...clearUp(u.el, { dur: 900, delay: d + 460 }));
    }
    for (const g of left) swapOut(g, rand(0, 260));
    charts = pop ? 420 : 760;
    end = 1100;
  }
  entering.push(...drawCharts(root, clear + charts));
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

// ── Magnetism: what is read or pressed leans towards a pointer near it, and springs back. The result cards, the buttons
// and the menu's items; never a chart, a form's fields or a table. Things move by whole screen pixels only, without
// turning or growing: anything else makes the browser smooth their text, which looked like a blur on every hover ──
const PULL = [ // selector, reach outside the box (px), strongest pull (px)
  ['.main .kpi:not(:has(input))', 60, 13],
  ['.topbar .icon-btn, .main .btn-primary', 38, 10],
  ['.main .btn-ghost:not(:disabled), .tree-item', 6, 5],
];
export function initMagnet() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const bodies = new Map(); // element → its spring
  let mouse = null, dirty = false, frame = 0, last = 0;
  const release = b => Object.assign(b, { tx: 0, ty: 0 });
  function aim() {
    const near = new Set();
    for (const [selector, reach, pull] of PULL) {
      for (const el of document.querySelectorAll(selector)) {
        if (el.closest('.motion-layer')) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !onScreen(r)) continue;
        const b = bodies.get(el) || { x: 0, y: 0, sx: 0, sy: 0 }, left = r.left - b.sx, top = r.top - b.sy;
        const gap = Math.hypot(Math.max(left - mouse.x, 0, mouse.x - left - r.width), Math.max(top - mouse.y, 0, mouse.y - top - r.height));
        if (gap > reach) continue;
        const lean = (at, size) => Math.max(-1, Math.min(1, at / (size / 2))) * pull * (1 - gap / reach);
        bodies.set(el, Object.assign(b, { tx: lean(mouse.x - left - r.width / 2, r.width), ty: lean(mouse.y - top - r.height / 2, r.height) }));
        near.add(el);
      }
    }
    for (const [el, b] of bodies) if (!near.has(el)) release(b);
  }
  function tick(now) {
    const k = 1 - Math.exp(-Math.min(50, now - last) / 85), dpr = devicePixelRatio || 1, whole = v => Math.round(v * dpr) / dpr;
    last = now;
    if (dirty) { dirty = false; if (mouse && !motionOff()) aim(); else bodies.forEach(release); }
    let busy = false;
    for (const [el, b] of bodies) {
      b.x += (b.tx - b.x) * k; b.y += (b.ty - b.y) * k;
      const moving = Math.abs(b.tx - b.x) + Math.abs(b.ty - b.y) > 0.1;
      if (!el.isConnected || (!moving && !b.tx && !b.ty)) { el.style.translate = ''; bodies.delete(el); continue; }
      busy = busy || moving;
      const sx = whole(b.x), sy = whole(b.y);
      if (sx !== b.sx || sy !== b.sy) { b.sx = sx; b.sy = sy; el.style.translate = `${sx}px ${sy}px`; }
    }
    frame = busy || dirty ? requestAnimationFrame(tick) : 0;
  }
  const wake = () => { dirty = true; if (!frame) { last = performance.now() - 16; frame = requestAnimationFrame(tick); } };
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || motionOff()) return;
    mouse = { x: e.clientX, y: e.clientY };
    // A soft light in the card under the pointer (CSS, --lx and --ly).
    const card = e.target.closest?.('.main .card');
    if (card) { const r = card.getBoundingClientRect(); card.style.setProperty('--lx', Math.round(mouse.x - r.left) + 'px'); card.style.setProperty('--ly', Math.round(mouse.y - r.top) + 'px'); }
    wake();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse = null; wake(); });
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

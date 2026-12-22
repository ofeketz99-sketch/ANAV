// Motion: page transitions, magnetic boxes, sliding markers and lists that rearrange. Nothing here touches data.
// The new page is always applied at once; what leaves the screen is a picture of the old one, so a quick click never
// meets a half-switched page. With reduced motion, or in a hidden tab, things simply switch.

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const motionOff = () => reduced.matches || document.hidden;

// ── The chosen transition: random by default ──
export const KINDS = { random: 'אקראי', scatter: 'פיזור מהמרכז', gather: 'איסוף לנקודה', sequence: 'אחד אחד', pop: 'החלפה בפופ', fade: 'החלפה בעמעום', none: 'ללא מעבר' };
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
    bag = shuffle(['scatter', 'gather', 'sequence', 'pop', 'fade']);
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

let run = null; // the last transition: { layer, entering, enterAt, separate, timer }
function finish() {
  if (!run) return;
  clearTimeout(run.timer);
  run.entering.forEach(a => a.cancel());
  run.layer.remove();
  run = null;
}
reduced.addEventListener('change', finish);

/** Switches the page inside `root`: `apply` draws the new one. `first`: the page is just loading, nothing leaves. */
export function pageTransition(root, apply, { first = false } = {}) {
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
  const oldView = view(), old = first || leaving ? [] : collect(root);
  const text = new Map(old.map(u => [u.el, u.el.textContent]));
  let ghosts = old.map(u => ghostOf(u, layer, origin));

  apply();
  toTop();
  let units = collect(root);

  // Between tabs of one area the heading and the tab bar are the same objects: they stay, and slide if they moved.
  const entering = [];
  if (oldView === view() && oldView.id !== 'calcView') {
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
  const scene = { stage, middle, from, to, step, order: new Map(shuffle(units).map((u, i) => [u, i])) };

  let clear = 0, end;
  const separate = !!ARRIVE[kind] || !!leaving;
  if (separate) {
    const arrive = ARRIVE[kind] || ARRIVE.sequence;
    clear = leaving ? run.enterAt - now : ghosts.length ? LEAVE[kind](ghosts, scene) : 0;
    if (kind === 'gather') { if (!leaving) spark(layer, from, origin, 120, 520); spark(layer, to, origin, Math.max(0, clear - 160), 560); }
    for (const u of units) entering.push(arrive(u, clear, scene), ...partsIn(u, clear + (arrive === ARRIVE.sequence ? scene.order.get(u) * step : 160)));
    end = clear + 1000;
  } else {
    // Each new box takes the place of the old box nearest to it, at its own random moment.
    const free = new Set(ghosts);
    const swapOut = (g, d) => (kind === 'pop'
      ? fly(g.el, {}, { s: 0.55, r: rand(-7, 7) }, { dur: 230, delay: d, easing: t => ease.in(t) - 0.35 * Math.sin(Math.PI * t) * (1 - t), opacity: t => 1.5 - t * 1.5, fill: 'both' })
      : fly(g.el, {}, { s: 0.985, y: -6 }, { dur: 380, delay: d, easing: ease.inOut, opacity: t => 1 - t, fill: 'both' }));
    for (const u of units) {
      const d = rand(0, 340), c = centre(u.rect);
      let match = null, best = Infinity;
      for (const g of free) { const p = centre(g.rect), dist = Math.hypot(p.x - c.x, p.y - c.y); if (dist < best) { best = dist; match = g; } }
      if (match) { free.delete(match); swapOut(match, d); }
      entering.push(kind === 'pop'
        ? fly(u.el, { s: 0.5, r: rand(-6, 6) }, {}, { dur: 420, delay: d + 170, easing: ease.back, opacity: appear })
        : fly(u.el, { s: 0.985, y: 8 }, {}, { dur: 460, delay: d + 90, opacity: t => t * 1.2 }));
    }
    for (const g of free) swapOut(g, rand(0, 260));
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

// ── Magnetism: boxes and buttons lean towards a pointer near them, and spring back ──
const PULL = [ // selector, reach outside the box (px), strongest pull (px), tilt (deg)
  ['.kpi', 46, 7, 3.2],
  ['.icon-btn, .btn-primary, .btn-ghost, .area-tabs button, .brand-mark', 22, 4, 0],
  ['.main .card:not(.kpi):not(.float-panel), .sidebar', 26, 3, 0],
];
export function initMagnet() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const bodies = new Map(), art = document.querySelector('.bg-art'); // element → its spring
  let mouse = null, dirty = false, frame = 0, last = 0;
  const release = b => Object.assign(b, { tx: 0, ty: 0, trx: 0, try: 0 });
  function aim() {
    const near = new Set();
    for (const [selector, reach, pull, tilt] of PULL) {
      for (const el of document.querySelectorAll(selector)) {
        if (el.closest('.motion-layer')) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !onScreen(r)) continue;
        const b = bodies.get(el) || { x: 0, y: 0, rx: 0, ry: 0, tilt }, left = r.left - b.x, top = r.top - b.y;
        const gap = Math.hypot(Math.max(left - mouse.x, 0, mouse.x - left - r.width), Math.max(top - mouse.y, 0, mouse.y - top - r.height));
        if (gap > reach) continue;
        const nx = Math.max(-1, Math.min(1, (mouse.x - left - r.width / 2) / (r.width / 2)));
        const ny = Math.max(-1, Math.min(1, (mouse.y - top - r.height / 2) / (r.height / 2)));
        // A box in use (a slider held, a value typed) stays still.
        const force = el.matches('.card') && el.contains(document.activeElement) ? 0 : 1 - gap / reach;
        bodies.set(el, Object.assign(b, { tx: nx * pull * force, ty: ny * pull * force, trx: -ny * tilt * force, try: nx * tilt * force }));
        near.add(el);
        if (el.matches('.card')) { el.style.setProperty('--mx', mouse.x - left + 'px'); el.style.setProperty('--my', mouse.y - top + 'px'); }
      }
    }
    for (const [el, b] of bodies) if (!near.has(el)) release(b);
  }
  function tick(now) {
    const k = 1 - Math.exp(-Math.min(50, now - last) / 85);
    last = now;
    if (dirty) { dirty = false; if (mouse && !motionOff()) aim(); else bodies.forEach(release); }
    let busy = false;
    for (const [el, b] of bodies) {
      b.x += (b.tx - b.x) * k; b.y += (b.ty - b.y) * k; b.rx += (b.trx - b.rx) * k; b.ry += (b.try - b.ry) * k;
      const moving = Math.abs(b.tx - b.x) + Math.abs(b.ty - b.y) + Math.abs(b.trx - b.rx) + Math.abs(b.try - b.ry) > 0.02;
      if (!el.isConnected || (!moving && !b.tx && !b.ty)) { el.style.translate = ''; if (b.tilt) el.style.transform = ''; bodies.delete(el); continue; }
      busy = busy || moving;
      el.style.translate = `${b.x.toFixed(2)}px ${b.y.toFixed(2)}px`;
      if (b.tilt) el.style.transform = `perspective(700px) rotateX(${b.rx.toFixed(2)}deg) rotateY(${b.ry.toFixed(2)}deg)`;
    }
    frame = busy || dirty ? requestAnimationFrame(tick) : 0;
  }
  const wake = () => { dirty = true; if (!frame) { last = performance.now() - 16; frame = requestAnimationFrame(tick); } };
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || motionOff()) return;
    mouse = { x: e.clientX, y: e.clientY };
    // The shapes behind the page shift a little with the pointer, each by its own depth.
    art.style.setProperty('--px', (mouse.x / innerWidth - 0.5).toFixed(3));
    art.style.setProperty('--py', (mouse.y / innerHeight - 0.5).toFixed(3));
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

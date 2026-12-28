// Motion: page transitions, sliding markers and lists that rearrange. Nothing here touches data.
// The new page is always applied at once; what leaves the screen is a picture of the old one, so a quick click never
// meets a half-switched page. With reduced motion, or in a hidden tab, things simply switch.

import { WITHIN, BETWEEN, turns, isBig, canMorph } from './transition-rules.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const motionOff = () => reduced.matches || document.hidden;

// ── Which transition: inside an area one list, between areas another (transition-rules.js), each by turns ──
export const KINDS = { flip: 'היפוך כרטיסים', morph: 'שינוי צורה', pop: 'החלפה בפופ', sequence: 'אחד אחד', cascade: 'מפל', gather: 'איסוף לנקודה' };
const KIND_KEY = 'anav.transition';
// Anything but "none" is on, also the name of a single transition that was kept here before.
export function transitionsOn() { try { return localStorage.getItem(KIND_KEY) !== 'none'; } catch (_) { return true; } }
export function setTransitions(on) { try { localStorage.setItem(KIND_KEY, on ? 'on' : 'none'); } catch (_) { /* no storage */ } }
const nextWithin = turns(WITHIN), nextBetween = turns(BETWEEN);

const rand = (a, b) => a + Math.random() * (b - a);
const shuffle = list => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};
const ease = {
  in: t => t ** 2.6,
  inOut: t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  out: t => 1 - (1 - t) ** 3.4,
  // A fall that ends with one small bounce.
  drop: t => (t < 0.7 ? (t / 0.7) ** 2 : 1 - 0.035 * Math.sin(Math.PI * (t - 0.7) / 0.3)),
  back: t => 1 + 2.3 * (t - 1) ** 3 + 1.3 * (t - 1) ** 2,
};
// How long every movement here takes, against the times written below: one place to make them all slower or faster.
const PACE = 1.35;
const play = (el, frames, { duration, delay = 0, ...rest }) => el.animate(frames, { ...rest, duration: duration * PACE, delay: delay * PACE });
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
  return play(el, frames, { duration: dur, delay, fill });
}
const appear = t => t * 3;
// What is written in a box melts into a blur and comes out of one, so the box itself can change its shape under it.
const BLUR = 'blur(8px)', SHARP = 'blur(0px)';
const insides = el => (el.matches('.card') ? [...el.children].filter(c => c.getClientRects().length) : [el]);
const melt = (el, { dur, delay = 0 }) => insides(el).forEach(c => play(c, 
  [{ filter: SHARP, ...(c !== el && { opacity: 1 }) }, { filter: BLUR, ...(c !== el && { opacity: 0 }) }], { duration: dur, delay, easing: 'ease-in', fill: 'both' }));
const clearUp = (el, { dur, delay = 0 }) => insides(el).map(c => play(c, 
  [{ filter: BLUR, ...(c !== el && { opacity: 0 }) }, { filter: SHARP, ...(c !== el && { opacity: 1 }) }], { duration: dur, delay, easing: 'ease-out', fill: 'backwards' }));

// ── What moves: every box on its own, and the objects inside it ──
const CONTAINERS = '#listView, #homeView, #homeBody, #quizView, #quizBody, .q-cols, #trainingView, #trainingBody, #calendarView, #calendarBody, .tr-grid, #calcView, #portfolioView, #budgetsView, #growthView, .growth-grid, .growth-side, .growth-results, .growth-cards, .page-head, .kpis, .pos-cards, .grid-2, .port-panel, #planBody, .plan-grid, #budMain, #budMonthPanel, #budAllPanel, #budFixedPanel, #budMonthsPanel, #budLabelsPanel';
const PARTS = 'h2, .sub, .slider-row, .btn-ghost, .btn-primary, .log-entry, .seg, .bar-row, .chart svg, textarea, .notes-mode, tbody tr, .phone-row';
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
// On a phone most boxes are big, and are only exchanged in their place: there the rows inside them rise one after another, in every transition.
const onPhone = () => document.documentElement.classList.contains('phone');
function partsIn(unit, delay, calm) {
  const rise = calm && onPhone();
  const parts = partsOf(unit), order = shuffle(parts.map((_, i) => i));
  return parts.map((p, i) => {
    const row = p.matches('tr');
    const from = rise ? { y: 26, s: 0.97 } : calm ? (row ? {} : { y: 8 }) : row ? { s: 0.97 } : { x: rand(-22, 22), y: rand(8, 26), s: 0.94 };
    return fly(p, from, {}, { dur: rise ? 240 : 180, delay: delay + 20 + (rise ? Math.min(200, i * 22) : Math.min(80, (row ? i : order[i]) * 5)), opacity: t => t * 1.8 });
  });
}
// Charts draw themselves once, when their page opens.
function drawCharts(root, delay) {
  const out = [];
  for (const path of root.querySelectorAll('.chart .chart-line')) {
    if (!path.getClientRects().length) continue;
    const len = path.getTotalLength(), dash = `${len} ${len}`;
    out.push(play(path, [{ strokeDasharray: dash, strokeDashoffset: len }, { strokeDasharray: dash, strokeDashoffset: 0 }], { duration: 420, delay, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'backwards' }));
  }
  for (const bar of root.querySelectorAll('.bar-fill')) {
    out.push(play(bar, [{ width: '0%' }, { width: bar.style.width }], { duration: 300, delay: delay + rand(0, 60), easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
  }
  return out;
}
function spark(layer, at, origin, delay, dur) {
  const dot = document.createElement('i');
  dot.className = 'motion-spark';
  Object.assign(dot.style, { left: at.x - origin.left + 'px', top: at.y - origin.top + 'px' });
  layer.append(dot);
  play(dot, [{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.6 }, { transform: 'scale(0)', opacity: 0 }], { duration: dur, delay, easing: 'ease-in-out', fill: 'both' });
}

// What a big box does in every transition, in place of what the small ones do: it is exchanged where it stands.
const STILL = {
  leave: (g, delay = 0) => fly(g.el, {}, { s: 0.985 }, { dur: 120, delay, easing: ease.in, opacity: t => 1 - t, fill: 'both' }),
  arrive: (u, delay) => fly(u.el, { y: 10, s: 0.985 }, {}, { dur: 200, delay, opacity: t => t * 2 }),
};

// How each kind leaves. Returns the moment (ms) the screen is clear.
const LEAVE = {
  // Every box falls off the screen at its own moment and its own speed; the new ones start as the last are leaving.
  cascade(ghosts) {
    let last = 150;
    for (const g of ghosts) {
      if (g.big) { STILL.leave(g); continue; }
      const delay = rand(0, 60), dur = rand(140, 200);
      last = Math.max(last, delay + dur);
      fly(g.el, {}, { y: innerHeight - g.rect.top + 60, r: rand(-9, 9) }, { dur, delay, easing: t => t ** 2.2, fill: 'both' });
    }
    return last - 50;
  },
  gather(ghosts, { from }) {
    for (const g of ghosts) {
      if (g.big) { STILL.leave(g, 40); continue; }
      const c = centre(g.rect);
      fly(g.el, {}, { x: from.x - c.x, y: from.y - c.y, s: 0.03, r: rand(-40, 40) }, { dur: 160, delay: rand(0, 40), easing: ease.in, bend: rand(-140, 140), opacity: t => (t < 0.8 ? 1 : (1 - t) * 5), fill: 'both' });
    }
    return 170;
  },
  sequence(ghosts) {
    const step = Math.min(16, 90 / Math.max(1, ghosts.length));
    shuffle(ghosts).forEach((g, i) => fly(g.el, {}, g.big ? { s: 0.985 } : { x: rand(-26, 26), y: rand(-26, 26), s: 0.86, r: rand(-4, 4) }, { dur: 90, delay: i * step, easing: ease.in, opacity: t => 1 - t, fill: 'both' }));
    return ghosts.length * step + 50;
  },
};
// How each kind arrives, one box at a time.
const ARRIVE = {
  cascade: (u, delay) => fly(u.el, { y: -u.rect.bottom - 40, r: rand(-3, 3) }, {}, { dur: rand(220, 310), delay: delay + rand(0, 90), easing: ease.drop }),
  gather: (u, delay, { to }) => { const c = centre(u.rect); return fly(u.el, { x: to.x - c.x, y: to.y - c.y, s: 0.03, r: rand(-30, 30) }, {}, { dur: 240, delay: delay + rand(0, 50), bend: rand(-130, 130), opacity: appear }); },
  sequence: (u, delay, { order, step }) => fly(u.el, u.big ? { y: 10, s: 0.985 } : { y: 22, s: 0.9 }, {}, { dur: 180, delay: delay + order.get(u) * step, easing: u.big ? ease.out : ease.back, opacity: t => t * 2 }),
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
  morph(units, ghosts, { pairs, left, screen }) {
    const over = (a, b) => { const p = centre(a), q = centre(b); return `translate(${p.x - q.x}px, ${p.y - q.y}px) scale(${a.width / b.width}, ${a.height / b.height})`; };
    const timing = { duration: 320, easing: 'cubic-bezier(.45, 0, .1, 1)' };
    for (const g of left) { if (g.big) { STILL.leave(g); continue; } melt(g.el, { dur: 110 }); fly(g.el, {}, { s: 0.94 }, { dur: 150, easing: ease.inOut, opacity: t => 1 - t, fill: 'both' }); }
    return units.flatMap(u => {
      const g = pairs.get(u);
      if (g && !canMorph(g.rect, u.rect, screen)) { STILL.leave(g); return [STILL.arrive(u, 100)]; }
      if (!g && u.big) return [STILL.arrive(u, 100)];
      if (!g) return [fly(u.el, { s: 0.94 }, {}, { dur: 180, delay: 120, opacity: t => t * 1.5 }), ...clearUp(u.el, { dur: 190, delay: 120 })];
      melt(g.el, { dur: 110 });
      play(g.el, [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.36 }, { opacity: 0, offset: 0.56 }, { transform: over(u.rect, g.rect), opacity: 0 }], { ...timing, fill: 'both' });
      return [play(u.el, [{ transform: over(g.rect, u.rect), opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.48 }, { transform: 'none', opacity: 1 }], { ...timing, fill: 'backwards' }),
        ...clearUp(u.el, { dur: 170, delay: 150 })];
    });
  },
  // Cards turn over, from the menu's side outwards.
  flip(units, ghosts, { box }) {
    const turn = d => `perspective(1400px) rotateY(${d}deg)`, lag = r => 90 * (box.right - r.right) / box.width + 40 * Math.max(0, r.top - box.top) / innerHeight;
    for (const g of ghosts) if (g.big) STILL.leave(g); else play(g.el, [{ transform: turn(0), opacity: 1 }, { opacity: 1, offset: 0.8 }, { transform: turn(-90), opacity: 0 }], { duration: 110, delay: lag(g.rect), easing: 'cubic-bezier(.5, 0, .9, .6)', fill: 'both' });
    return units.map(u => u.big ? STILL.arrive(u, 110) : play(u.el, [{ transform: turn(90), opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: turn(0), opacity: 1 }], { duration: 200, delay: 110 + lag(u.rect), easing: 'cubic-bezier(.15, .7, .25, 1)', fill: 'backwards' }));
  },
};

// ── On a phone ──
// The boxes there are as long as the lists in them, and pictures of whole boxes, each a layer of its own, took hundreds of megabytes of the
// graphics memory; a phone answers that by closing the page. So nothing is copied there: the open page moves off by itself, and the new one
// comes in from the side it is on. Only what is on the screen moves, and it is let go of at once when it arrives.
const TURN = { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' };
let pulled = null, turning = [];   // what a finger holds now: { list, dx }; the movements that are still running
// The tabs stay in their place: between two tabs they are the same row.
const moversOf = (root, tabs) => {
  const v = [...root.children].find(x => !x.hidden), out = [];
  const add = el => {
    if (el.matches('#budMain')) { [...el.children].forEach(add); return; }
    const r = el.getBoundingClientRect();
    if ((tabs || !el.matches('.area-tabs')) && !el.matches('.float-panel') && r.width && r.height && onScreen(r)) out.push(el);
  };
  [...(v?.children || [])].forEach(add);
  return out;
};
const rest = () => { turning.forEach(a => a.cancel()); turning = []; };
/** The page under the finger, moved by dx. */
export function dragPage(root, dx) {
  if (!pulled) { rest(); pulled = { list: moversOf(root, false), dx: 0 }; }
  pulled.dx = dx;
  for (const el of pulled.list) el.style.translate = `${dx.toFixed(1)}px 0`;
}
/** The finger was lifted: 0 brings the page back to its place, 1 or -1 sends it off that way. Resolves when it is there. */
export function letGo(way) {
  if (!pulled) return Promise.resolve();
  const { list, dx } = pulled, to = way * innerWidth;
  pulled = null;
  for (const el of list) el.style.translate = '';
  if (motionOff()) return Promise.resolve();
  const duration = way ? Math.max(60, 150 * (1 - Math.abs(dx) / innerWidth)) : 200;
  turning = list.map(el => el.animate([{ translate: `${dx.toFixed(1)}px 0` }, { translate: `${to}px 0` }], { duration, easing: way ? 'ease-in' : TURN.easing, fill: way ? 'forwards' : 'none' }));
  return Promise.allSettled(turning.map(a => a.finished));
}
/** side: 1 the new page is the next one and comes from the left, -1 from the right, 0 it has no side and only rises into its place. */
function turnPage(root, apply, side) {
  const open = () => [...root.children].find(v => !v.hidden), was = open();
  rest(); pulled = null;
  apply();
  if (scrollY > 0) scrollTo({ top: 0, behavior: 'instant' });
  const from = side ? `${-side * Math.round(innerWidth * 0.34)}px 0` : '0 14px';
  turning = moversOf(root, was !== open()).map(el => el.animate([{ translate: from, opacity: 0 }, { opacity: 1, offset: 0.6 }, { translate: '0 0', opacity: 1 }], TURN));
}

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
 * `replay`: the same page again, to show what a transition looks like. `as`: this transition, whatever the turn is.
 * In all of them a big box, the old or the new, is only exchanged in its place (`STILL`). */
export function pageTransition(root, apply, { first = false, replay = false, as = '', side: way = 0, area = () => null } = {}) {
  const toTop = () => { if (!first && scrollY > 0) scrollTo({ top: 0, behavior: 'instant' }); };
  if (motionOff() || (!as && !first && !transitionsOn())) { finish(); rest(); apply(); toTop(); return; }
  // The site opens on a phone as a page that is ready under the symbol, with nothing flying in.
  if (onPhone()) { finish(); if (first) apply(); else turnPage(root, apply, way); return; }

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

  const from0 = area();
  apply();
  toTop();
  const inside = from0 !== null && from0 === area();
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
      if (Math.abs(dy) > 1) entering.push(fly(u.el, { y: dy }, {}, { dur: 220 }));
    }
  }

  const screen = { width: innerWidth, height: innerHeight }, { pairs, left } = pairUp(units, ghosts);
  for (const x of [...units, ...ghosts]) x.big = isBig(x.rect, screen);
  const kind = as || (first ? 'sequence' : inside ? nextWithin() : nextBetween());
  layer.dataset.kind = kind;

  const box = root.getBoundingClientRect();
  const stage = { left: box.left + 60, right: box.right - 60, top: Math.max(90, box.top), bottom: innerHeight - 60 };
  const side = x => ({ x, y: rand(stage.top + 60, stage.bottom - 60) });
  const [from, to] = shuffle([side(stage.left), side(stage.right)]);
  const step = Math.min(20, 120 / Math.max(1, units.length));
  const scene = { box, from, to, step, pairs, left, screen, order: new Map(shuffle(units).map((u, i) => [u, i])) };

  let clear = 0, end, charts = 100;
  const separate = !!ARRIVE[kind] || !!leaving;
  if (separate) {
    const arrive = ARRIVE[kind] || ARRIVE.sequence;
    clear = leaving ? (run.enterAt - now) / PACE : ghosts.length ? LEAVE[kind](ghosts, scene) : 0;
    if (kind === 'gather' && !onPhone()) { if (!leaving) spark(layer, from, origin, 0, 220); spark(layer, to, origin, Math.max(0, clear - 60), 240); }
    for (const u of units) {
      if (u.big && arrive !== ARRIVE.sequence) { entering.push(STILL.arrive(u, clear + 40)); if (onPhone()) entering.push(...partsIn(u, clear + 40, true)); continue; }
      entering.push(arrive(u, clear, scene));
      if (arrive !== ARRIVE.cascade) entering.push(...partsIn(u, clear + (arrive === ARRIVE.sequence ? scene.order.get(u) * step : 60), u.big));
    }
    end = clear + 300;
    if (arrive === ARRIVE.cascade) charts = 200;
  } else if (TOGETHER[kind]) {
    entering.push(...TOGETHER[kind](units, ghosts, scene));
    end = 400;
    if (kind === 'morph') charts = 160;
  } else {
    // Pop: each new box takes the place of the old box nearest to it, at its own random moment.
    const swapOut = (g, d) => {
      if (g.big) { STILL.leave(g, d); return; }
      melt(g.el, { dur: 100, delay: d });
      fly(g.el, {}, { s: 0.55, r: rand(-7, 7) }, { dur: 130, delay: d, easing: t => ease.in(t) - 0.35 * Math.sin(Math.PI * t) * (1 - t), opacity: t => 1.8 - t * 1.8, fill: 'both' });
    };
    for (const u of units) {
      const d = rand(0, 90);
      if (pairs.get(u)) swapOut(pairs.get(u), d);
      if (u.big) entering.push(STILL.arrive(u, d + 80));
      else entering.push(fly(u.el, { s: 0.5, r: rand(-6, 6) }, {}, { dur: 220, delay: d + 80, easing: ease.back, opacity: appear }), ...clearUp(u.el, { dur: 200, delay: d + 100 }));
    }
    for (const g of left) swapOut(g, rand(0, 60));
    charts = 140;
    end = 350;
  }
  if (!separate && onPhone()) for (const u of units) if (u.big) entering.push(...partsIn(u, 90, true));
  entering.push(...drawCharts(root, clear + charts));
  // The arrivals end by themselves; only the pictures of the old page are taken away. `run` stays, so that the next
  // transition can cancel an arrival still running on a slow computer before it measures the boxes.
  run = { layer, entering, enterAt: now + clear * PACE, separate, timer: setTimeout(() => layer.remove(), end * PACE) };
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
    if (!was) { fly(el, { s: 0.92, y: -10 }, {}, { dur: 220, easing: ease.back, opacity: t => t * 2 }); continue; }
    const dy = was.rect.top - el.getBoundingClientRect().top;
    if (Math.abs(dy) > 1) fly(el, { y: dy }, {}, { dur: 220 });
  }
  if (list.matches('tbody')) return; // a removed table row has no place to be shown outside its table; the rest close the gap
  for (const { el, rect } of before.values()) {
    el.classList.add('is-leaving');
    Object.assign(el.style, { top: rect.top - box.top + 'px', width: rect.width + 'px' });
    list.append(el);
    fly(el, {}, { s: 0.9, x: 40 }, { dur: 140, easing: ease.in, opacity: t => 1 - t, fill: 'both' }).finished.then(() => el.remove(), () => el.remove());
  }
}

/** What stands under `el` slides to its new place when `change` makes it taller or shorter (a row that opens). */
export function glide(el, change) {
  const under = [];
  for (let at = el; at && !at.matches('main'); at = at.parentElement) for (let n = at.nextElementSibling; n; n = n.nextElementSibling) if (n.getClientRects().length) under.push([n, n.getBoundingClientRect().top]);
  change();
  if (motionOff()) return;
  for (const [n, was] of under) { const dy = was - n.getBoundingClientRect().top; if (Math.abs(dy) > 1) fly(n, { y: dy }, {}, { dur: 200 }); }
}

// ── Tilt: the box under the pointer, and only it, turns its face to the pointer, as if pressed into the page at that spot.
// It never leaves its place, so it cannot touch its neighbours. Never a chart, a form's fields or a table ──
const TILT = [ // selector, how deep the pressed edge sinks (px), how near the eye is (px): a low, wide item needs a near one to show
  ['.main .kpi:not(:has(input), .pos-pair > *), .main .pos-pair', 16, 700],   // the loss and the gain are one box
  ['.tree-item:not(.float-panel *, .sheet *)', 15, 260],   // the menu only: in the settings and in windows nothing moves
  ['.main .btn-primary, .main .btn-ghost:not(:disabled)', 5, 300],
];
export const TILTS = { all: 'בכל מקום', content: 'רק בתוכן, לא בתפריט', off: 'כבויה' };
let tiltMode = 'all';
export function setTilt(mode) { tiltMode = Object.hasOwn(TILTS, mode) ? mode : 'all'; }
const MAX_TURN = 9; // degrees
export function initTilt() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const bodies = new Map(); // element → its turn now (x, y, z) and the one it goes to (tx, ty, tz)
  const all = TILT.map(([selector]) => selector).join(', ');
  let mouse = null, over = null, dirty = false, frame = 0, last = 0;
  // The box's place at rest: measured without its turn, so that an edge sinking away from the pointer does not end the hover.
  function restRect(el) {
    const was = el.style.transform;
    el.style.transform = '';
    const r = el.getBoundingClientRect();
    el.style.transform = was;
    return r;
  }
  const inside = r => mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
  function aim() {
    bodies.forEach(b => Object.assign(b, { tx: 0, ty: 0, tz: 0 }));
    if (!mouse || motionOff() || tiltMode === 'off') { over = null; return; }
    const hit = document.elementFromPoint(mouse.x, mouse.y);
    const el = hit?.closest(all) || (over?.isConnected && over.parentElement.contains(hit) && inside(restRect(over)) ? over : null);
    over = el && tiltMode === 'content' && el.matches('.tree-item') ? null : el;
    if (!over) return;
    const r = restRect(el), [, depth, eye] = TILT.find(([selector]) => el.matches(selector));
    const at = (p, start, size) => Math.max(-1, Math.min(1, (p - start - size / 2) / (size / 2)));
    const turn = size => Math.min(MAX_TURN, Math.atan(depth / (size / 2)) * 180 / Math.PI);
    const b = bodies.get(el) || { x: 0, y: 0, z: 0 };
    bodies.set(el, Object.assign(b, { tx: -at(mouse.y, r.top, r.height) * turn(r.height), ty: at(mouse.x, r.left, r.width) * turn(r.width), tz: -Math.min(depth, 16) / 2, eye }));
  }
  function tick(now) {
    const k = 1 - Math.exp(-Math.min(50, now - last) / 45);
    last = now;
    if (dirty) { dirty = false; aim(); }
    let busy = false;
    for (const [el, b] of bodies) {
      b.x += (b.tx - b.x) * k; b.y += (b.ty - b.y) * k; b.z += (b.tz - b.z) * k;
      const moving = Math.abs(b.tx - b.x) + Math.abs(b.ty - b.y) + Math.abs(b.tz - b.z) > 0.05;
      // At rest nothing is left on the box, so its text is drawn sharp again.
      if (!el.isConnected || (!moving && !b.tz)) { el.style.transform = ''; bodies.delete(el); continue; }
      busy = busy || moving;
      el.style.transform = `perspective(${b.eye}px) translateZ(${b.z.toFixed(2)}px) rotateX(${b.x.toFixed(2)}deg) rotateY(${b.y.toFixed(2)}deg)`;
    }
    frame = busy || dirty ? requestAnimationFrame(tick) : 0;
  }
  const wake = () => { dirty = true; if (!frame) { last = performance.now() - 16; frame = requestAnimationFrame(tick); } };
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || motionOff()) return;
    mouse = { x: e.clientX, y: e.clientY };
    wake();
  }, { passive: true });
  document.addEventListener('scroll', () => { if (mouse) wake(); }, { passive: true, capture: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse = null; wake(); });
  // A window that a press opened covers what is under the pointer: the button behind it goes back to its rest.
  for (const e of ['click', 'keyup']) document.addEventListener(e, () => { if (mouse) setTimeout(wake, 60); }, { passive: true, capture: true });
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

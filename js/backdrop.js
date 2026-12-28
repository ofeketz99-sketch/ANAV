// What is behind the page: a choice of quiet scenes, kept in this browser. Five are rendered
// (backdrop-gl.js); the others are drawn here once, as plain SVG or CSS, and drift as a whole (app.css). How much they move is a choice. The small pictures in the settings are the same
// drawings. Nothing follows the pointer: movement behind the text made it go soft for a moment on every hover.
import { GL_SCENES, colourNow, playScene, stillScene, drawSmall } from './backdrop-gl.js';
import { motionOff } from './motion.js';
import { onPhone } from './lite.js';

export const BACKDROPS = { silk: 'קפלי משי', glass: 'זכוכית נוזלית', paper: 'שכבות נייר', ink: 'דיו במים', caustic: 'אור במים', aurora: 'זוהר רך', waves: 'גלי שוק', contour: 'קווי גובה', dots: 'רשת נקודות', shapes: 'צורות תלת־ממד', plain: 'נקי' };
const KEY = 'anav.backdrop', MOVE_KEY = 'anav.backdrop.motion';
// How fast time passes in a rendered scene. A name that was kept before (calm) is the first of these.
export const MOVES = { live: ['מורגשת', 4], slow: ['עדינה', 1.4], off: ['בלי', 0] };
export function getBackdrop() {
  try { const k = localStorage.getItem(KEY); return Object.hasOwn(BACKDROPS, k) ? k : 'silk'; } catch (_) { return 'silk'; }
}
export const moveOf = kept => (Object.hasOwn(MOVES, kept) ? kept : 'live');
const move = () => { try { return moveOf(localStorage.getItem(MOVE_KEY)); } catch (_) { return 'live'; } };

const W = 1600, H = 900;
const svg = inner => `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${inner}</svg>`;

// Layers of soft hills that climb slowly, like prices over years.
function waves() {
  const layer = (n, base, rise, size) => {
    let d = '';
    for (let x = 0; x <= W; x += 20) {
      const t = x / W;
      const y = base - rise * t - size * (Math.sin(t * 5.2 + n * 1.7) + 0.45 * Math.sin(t * 11 + n * 2.9) + 0.18 * Math.sin(t * 23 + n));
      d += `${x ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
    }
    return `<path class="wave-fill" d="${d}V${H}H0Z"/><path class="wave-line" d="${d}"/>`;
  };
  return svg([[1, 520, 300, 46], [2, 640, 280, 40], [3, 750, 240, 34], [4, 850, 180, 28]].map(a => layer(...a)).join(''));
}

// Height lines of an imagined landscape (marching squares over a few smooth hills).
function contour() {
  const hills = [[260, 230, 300, 1], [1320, 200, 340, 1.15], [820, 700, 420, 1.05], [1500, 820, 260, 0.8], [90, 830, 260, 0.75], [760, 120, 220, 0.5]];
  const at = (x, y) => hills.reduce((sum, [cx, cy, r, h]) => sum + h * Math.exp(-((x - cx) ** 2 + ((y - cy) * 1.15) ** 2) / (2 * (r * 0.62) ** 2)), 0) + 0.05 * Math.sin(x / 90) * Math.cos(y / 70);
  const step = 20, cols = W / step, rows = H / step;
  const grid = Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: cols + 1 }, (_, i) => at(i * step, j * step)));
  let out = '';
  for (let n = 1; n <= 12; n++) {
    const level = n * 0.09;
    let d = '';
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i + 1], e = grid[j + 1][i], x = i * step, y = j * step;
      const cut = (p, q) => step * (level - p) / (q - p), pts = [];
      if (a > level !== b > level) pts.push([x + cut(a, b), y]);
      if (b > level !== c > level) pts.push([x + step, y + cut(b, c)]);
      if (e > level !== c > level) pts.push([x + cut(e, c), y + step]);
      if (a > level !== e > level) pts.push([x, y + cut(a, e)]);
      for (let k = 0; k + 1 < pts.length; k += 2) d += `M${pts[k].map(v => v.toFixed(1)).join(' ')}L${pts[k + 1].map(v => v.toFixed(1)).join(' ')}`;
    }
    out += `<path class="contour-line${n % 4 ? '' : ' is-major'}" d="${d}"/>`;
  }
  return svg(out);
}
const DRAW = { ...Object.fromEntries(Object.keys(GL_SCENES).map(k => [k, () => '<canvas></canvas>'])), waves, contour, aurora: () => '<i></i><i></i><i></i>' };
const drawn = {};
const sceneOf = kind => (drawn[kind] ??= DRAW[kind]?.() ?? '');

export function initBackdrop(root, picker, movePick) {
  const scene = document.createElement('div');
  let live = null;   // the rendered scene that is playing
  root.append(scene);
  const show = kind => {
    root.dataset.kind = kind;
    scene.className = 'scene scene-' + kind;
    live?.stop();
    live = null;
    const gl = Object.hasOwn(GL_SCENES, kind);
    scene.innerHTML = gl ? '' : sceneOf(kind);
    // A browser that cannot render it gets the soft glow in its place; the choice itself is kept.
    // On a phone it is a still picture: drawing all the time heats the phone, and takes the memory the page itself needs.
    if (gl && onPhone()) live = stillScene(scene, kind, { onFail: () => { live = null; scene.className = 'scene scene-aurora'; scene.innerHTML = sceneOf('aurora'); } });
    else if (gl) live = playScene(scene, kind, { still: () => motionOff() || move() === 'off', pace: () => MOVES[move()][1], onFail: () => { live = null; scene.className = 'scene scene-aurora'; scene.innerHTML = sceneOf('aurora'); } });
    picker.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.backdrop === kind)));
  };
  picker.innerHTML = Object.entries(BACKDROPS).map(([k, label]) =>
    `<button type="button" data-backdrop="${k}"><span class="scene scene-${k}" aria-hidden="true">${sceneOf(k)}</span>${label}</button>`).join('');
  picker.addEventListener('click', e => {
    const b = e.target.closest('[data-backdrop]');
    if (!b) return;
    try { localStorage.setItem(KEY, b.dataset.backdrop); } catch (_) { /* no storage */ }
    show(b.dataset.backdrop);
  });
  const markMove = k => { root.dataset.move = onPhone() ? 'off' : k; movePick.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === k))); };
  movePick.insertAdjacentHTML('beforeend', Object.entries(MOVES).map(([k, [label]]) => `<button type="button" data-val="${k}">${label}</button>`).join(''));
  markMove(move());
  movePick.addEventListener('click', e => {
    const k = e.target.closest('[data-val]')?.dataset.val;
    if (!k) return;
    try { localStorage.setItem(MOVE_KEY, k); } catch (_) { /* no storage */ }
    markMove(k); live?.wake();
  });
  document.addEventListener('visibilitychange', () => live?.wake());
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => live?.wake());
  // The small rendered pictures are made when the settings first show them, and again when the main colour has changed.
  let made = '', seen = false;
  const small = () => {
    const colour = colourNow().join();
    if (!seen || made === colour) return;
    made = colour;
    drawSmall([...picker.querySelectorAll('button')].filter(b => Object.hasOwn(GL_SCENES, b.dataset.backdrop)).map(b => [b.querySelector('canvas'), b.dataset.backdrop]));
  };
  new IntersectionObserver(([x]) => { seen = x.isIntersecting; small(); }).observe(picker);
  new MutationObserver(small).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  show(getBackdrop());
}

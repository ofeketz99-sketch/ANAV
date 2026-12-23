// What a press feels like. Each effect has one job, so that it says something, and most of what can be clicked has none:
//   key    – the main action of a screen or a window, and the keys of the pocket calculator: a raised key that goes down (CSS only)
//   dent   – an ordinary button: a soft hollow under the finger, for as long as it is held
//   ring   – the round tools of the top bar and choosing a colour or a backdrop: a thin line that leaves the edge
//   sparks – never for a press: only once something was really completed (celebrate), such as an import or a restore
// Menus, tabs, links, rows of tables and deleting stay quiet. No text is resized, so it never goes soft.
import { motionOff } from './motion.js';

const DENT = '.btn-ghost:not(.table *), .log-entry, .inv-chip, .icon-btn.sq', RING = '.topbar .icon-btn, .swatches button, #backdropPick button';
export const PRESSES = { on: 'פעילים', off: 'כבויים' };
let mode = 'on', spot = null; // spot: where the last press was, for the sparks
export function setPress(v) {
  mode = Object.hasOwn(PRESSES, v) ? v : 'on';
  document.documentElement.dataset.press = mode;
}

function dent(el, x, y) {
  el.style.setProperty('--px', x + 'px');
  el.style.setProperty('--py', y + 'px');
  el.classList.add('dent', 'is-down');
  const since = performance.now();
  const up = () => {
    for (const e of UP) removeEventListener(e, up, true);
    // A quick tap is held for a moment, or there would be nothing to see.
    setTimeout(() => {
      el.classList.remove('is-down');
      setTimeout(() => { if (!el.classList.contains('is-down')) el.classList.remove('dent'); }, 280);
    }, Math.max(0, 90 - (performance.now() - since)));
  };
  for (const e of UP) addEventListener(e, up, true);
}
const UP = ['pointerup', 'pointercancel', 'keyup', 'blur'];
const ring = el => el.animate([{ boxShadow: '0 0 0 0 color-mix(in srgb, var(--accent) 55%, transparent)' }, { boxShadow: '0 0 0 8px transparent' }], { duration: 420, easing: 'cubic-bezier(.2, .7, .3, 1)' });

function press(target, x, y) {
  const el = target.closest?.('button, a, [role="button"]');
  if (!el || el.disabled) return;
  const r = el.getBoundingClientRect();
  spot = { x: x ?? r.left + r.width / 2, y: y ?? r.top + r.height / 2, at: performance.now() };
  if (mode === 'off') return;
  if (el.matches(RING)) { if (!motionOff()) ring(el); } else if (el.matches(DENT)) dent(el, spot.x - r.left, spot.y - r.top);
}
export function initPress() {
  document.addEventListener('pointerdown', e => { if (!e.button) press(e.target, e.clientX, e.clientY); }, { passive: true, capture: true });
  document.addEventListener('keydown', e => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target.matches?.('button, a, [role="button"]')) press(e.target); }, { passive: true, capture: true });
}

/** Something was completed: a few sparks where the user pressed for it. */
export function celebrate() {
  if (mode === 'off' || motionOff() || !spot) return;
  const layer = document.createElement('div');
  layer.className = 'sparks';
  layer.popover = 'manual';   // above an open window as well
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  layer.showPopover();
  const n = 12, all = Array.from({ length: n }, (_, k) => {
    const dot = document.createElement('i'), a = (k + Math.random() * .6) / n * 2 * Math.PI, far = 26 + k % 3 * 13;
    Object.assign(dot.style, { left: spot.x + 'px', top: spot.y + 'px' });
    layer.append(dot);
    return dot.animate([{ transform: 'scale(1)', opacity: 1 }, { opacity: 1, offset: .5 }, { transform: `translate(${(Math.cos(a) * far).toFixed(1)}px, ${(Math.sin(a) * far + 8).toFixed(1)}px) scale(.3)`, opacity: 0 }], { duration: 560 + k % 3 * 90, easing: 'cubic-bezier(.12, .75, .3, 1)', fill: 'both' }).finished;
  });
  Promise.allSettled(all).then(() => layer.remove());
}

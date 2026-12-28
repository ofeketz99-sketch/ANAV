// On a phone the pages turn with a finger: the open page follows it sideways, and when it is let go the next one takes its place. The
// site reads from the right, so the next page waits on the left and a pull to the right brings it. What needs the sideways movement
// for itself (a slider, a line of a chart, a row that is pushed along) keeps it, and so do the edges of the screen, which belong to the phone.
import { onPhone } from './lite.js';
import { dragPage, letGo } from './motion.js';

const EDGE = 22, START = 12, FAR = 0.26, QUICK = 0.4;   // px, px, part of the width, px in a millisecond
const OWN = '.slider-row, .pos-line, .pos-zone, .tc-grab, .tc-tag, input, textarea, select, dialog, .float-panel, #txPanel, [popover], [data-no-swipe]';

/** What a finger that moved this far means: 1 to the next page, -1 to the one before, 0 to stay. */
export function turnOf(dx, ms, width) {
  const far = Math.abs(dx) > width * FAR, quick = Math.abs(dx) > 36 && Math.abs(dx) / Math.max(1, ms) > QUICK;
  return far || quick ? Math.sign(dx) : 0;
}
/** The page beside this one in the list, or '' at its ends and for a page that is not in it. */
export const beside = (pages, now, way) => (pages.includes(now) ? pages[pages.indexOf(now) + way] || '' : '');
/** Which way from one page to another: 1 forward, -1 back, 0 when they are not on one list. */
export const wayOf = (pages, from, to) => (pages.includes(from) && pages.includes(to) ? Math.sign(pages.indexOf(to) - pages.indexOf(from)) : 0);

// A row inside the page that can itself be pushed sideways.
function pushed(el, root) {
  for (let at = el; at && at !== root; at = at.parentElement) if (at.scrollWidth > at.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(at).overflowX)) return true;
  return false;
}

/** root: the pages' box · pages(): their addresses in order · now(): the open one · go(hash, side) */
export function initSwipe(root, { pages, now, go }) {
  let t = null;
  const end = () => { t = null; };
  root.addEventListener('touchstart', e => {
    if (t?.on) letGo(0);
    end();
    const { clientX: x, clientY: y } = e.touches[0];
    if (!onPhone() || e.touches.length > 1 || x < EDGE || x > innerWidth - EDGE || e.target.closest(OWN) || pushed(e.target, root)) return;
    t = { x, y, at: performance.now(), on: false, dx: 0 };
  }, { passive: true });
  root.addEventListener('touchmove', e => {
    if (!t) return;
    if (e.touches.length > 1) { if (t.on) letGo(0); end(); return; }
    const dx = e.touches[0].clientX - t.x, dy = e.touches[0].clientY - t.y;
    if (!t.on) {
      if (Math.hypot(dx, dy) < START) return;
      const list = pages(), here = now();
      if (Math.abs(dx) < Math.abs(dy) * 1.4 || !list.includes(here)) { end(); return; }
      Object.assign(t, { on: true, next: beside(list, here, 1), before: beside(list, here, -1), from: dx, at: performance.now() });
    }
    t.dx = dx - t.from;
    const open = t.dx > 0 ? t.next : t.before;
    dragPage(root, open ? t.dx : t.dx * 0.22);   // at the end of the list the page gives a little, and comes back
  }, { passive: true });
  root.addEventListener('touchend', () => {
    if (!t?.on) { end(); return; }
    const way = turnOf(t.dx, performance.now() - t.at, innerWidth), to = way > 0 ? t.next : way < 0 ? t.before : '';
    end();
    if (to) go(to, way); else letGo(0);
  }, { passive: true });
  root.addEventListener('touchcancel', () => { if (t?.on) letGo(0); end(); }, { passive: true });
}

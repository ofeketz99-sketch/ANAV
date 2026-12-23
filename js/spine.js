// The menu's spine: one trunk down each open group, a curved branch to each item, and the last item as the trunk's own
// end. The open page's branch is violet, growing out of the grey trunk without a visible start; when the page changes, that violet runs along the trunk to it.
import { motionOff } from './motion.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 30, X = 20, LEAN = 3, DROP = 22; // the trunk leans a little to the right; a branch leaves it DROP px above its item
const make = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
// The violet is a few faint strokes on top of each other, all ending at the item and each starting a little later: together
// they fade in smoothly, at rest and on the way.
const LAYERS = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3];
const EASE = 'cubic-bezier(.5, 0, .2, 1)';

function createSpine(list) {
  const items = [...list.querySelectorAll(':scope > li')];
  const svg = make('svg', { class: 'spine', 'aria-hidden': 'true', width: W });
  const trunk = make('path'), branches = items.map(() => make('path')), marks = LAYERS.map(() => make('path', { class: 'spine-mark' }));
  svg.append(trunk, ...branches, ...marks);
  for (const li of items) {
    li.addEventListener('pointerenter', () => branches[items.indexOf(li)].classList.add('is-near'));
    li.addEventListener('pointerleave', () => branches[items.indexOf(li)].classList.remove('is-near'));
  }
  list.append(svg);
  let ys = [], height = 0, active = -1, running = [];

  const trunkX = y => X + LEAN * Math.min(1, Math.max(0, y / height));
  const start = i => { const y = ys[i] - DROP; return `${trunkX(y).toFixed(2)} ${y}`; };
  const out = i => { const x = trunkX(ys[i] - DROP), y = ys[i]; return `C${x.toFixed(2)} ${y - 7} ${(x - 5).toFixed(2)} ${y} 3 ${y}`; };
  const back = i => { const x = trunkX(ys[i] - DROP), y = ys[i]; return `M3 ${y}C${(x - 5).toFixed(2)} ${y} ${x.toFixed(2)} ${y - 7} ${start(i)}`; };
  const stop = () => { running.forEach(a => a.cancel()); running = []; };
  const dash = ([a, b], total) => ({ strokeDasharray: `${(b - a) * total} ${total * 2}`, strokeDashoffset: -a * total });
  const rest = () => marks.forEach((m, i) => {
    m.setAttribute('d', active < 0 || ys[active] == null ? '' : `M${start(active)}${out(active)}`);
    if (active >= 0 && ys[active] != null) Object.assign(m.style, dash([1 - LAYERS[i], 1], m.getTotalLength()));
  });

  function layout() {
    height = list.offsetHeight;
    if (!height) return;
    svg.setAttribute('height', height);
    svg.setAttribute('viewBox', `0 0 ${W} ${height}`);
    ys = items.map(li => (li.offsetHeight ? li.offsetTop + li.offsetHeight / 2 : null)); // null: not shown on a phone (lite.js)
    trunk.setAttribute('d', `M${X} -4L${start(ys.findLastIndex(y => y !== null))}`);
    branches.forEach((b, i) => b.setAttribute('d', ys[i] === null ? '' : `M${start(i)}${out(i)}`));
    stop();
    rest();
  }
  // The violet as a piece moving along a path, from one place on it to another; `from` and `to` get the layer's share.
  function runAlong(d, from, to, duration, done) {
    marks.forEach((m, i) => {
      m.setAttribute('d', d);
      const total = m.getTotalLength();
      running.push(m.animate([dash(from(total, LAYERS[i]), total), dash(to(total, LAYERS[i]), total)], { duration, easing: EASE, fill: 'both' }));
    });
    const mine = running;
    mine[0].finished.then(() => { if (running === mine) { stop(); done(); } }, () => {});
  }
  new ResizeObserver(layout).observe(list);
  layout();
  return {
    list, items,
    // The items stand in a new order: the same branches, measured again.
    reorder() { items.splice(0, items.length, ...list.querySelectorAll(':scope > li')); active = -1; layout(); },
    get active() { return active; },
    // Marks an item, or none (-1).
    mark(i) {
      if (i === active) return;
      const was = active;
      active = i;
      stop();
      if ([was, i].some(k => k >= 0 && ys[k] === null)) { layout(); return; }
      if (!ys.length || motionOff() || !list.checkVisibility()) { rest(); return; }
      const size = 34; // about the length of a branch
      if (was >= 0 && i >= 0) {
        const share = (t, k) => k * size / t;
        runAlong(`${back(was)}L${start(i)}${out(i)}`, (t, k) => [0, share(t, k)], (t, k) => [1 - share(t, k), 1], 200 + Math.min(100, Math.abs(ys[i] - ys[was]) / 2), rest);
      } else if (i >= 0) runAlong(`M${start(i)}${out(i)}`, () => [0, 0], (t, k) => [1 - k, 1], 180, rest);
      else runAlong(`M${start(was)}${out(was)}`, (t, k) => [1 - k, 1], () => [1, 1], 110, rest);
    },
  };
}

export function createSpines(tree) {
  const spines = [...tree.querySelectorAll('details > ul')].map(createSpine);
  return {
    reorder() { spines.forEach(s => s.reorder()); this.update(); },
    update() {
      const link = tree.querySelector('.tree-item[aria-current="page"]');
      for (const s of spines) s.mark(s.items.findIndex(li => li.contains(link)));
    },
  };
}

// The menu's spine: one trunk down each open group, a curved branch to each item, and the last item as the trunk's own
// end. The open page's branch is violet with a soft edge; when the page changes, that violet runs along the trunk to it.
import { motionOff } from './motion.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 30, X = 20, LEAN = 3, DROP = 22; // the trunk leans a little to the right; a branch leaves it DROP px above its item
const make = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const EASE = 'cubic-bezier(.5, 0, .2, 1)';

function createSpine(list) {
  const items = [...list.children];
  const svg = make('svg', { class: 'spine', 'aria-hidden': 'true', width: W });
  const trunk = make('path'), branches = items.map(() => make('path')), marks = ['spine-halo', 'spine-mark'].map(c => make('path', { class: c }));
  svg.append(trunk, ...branches, ...marks);
  items.forEach((li, i) => {
    li.addEventListener('pointerenter', () => branches[i].classList.add('is-near'));
    li.addEventListener('pointerleave', () => branches[i].classList.remove('is-near'));
  });
  list.append(svg);
  let ys = [], height = 0, active = -1, running = [];

  const trunkX = y => X + LEAN * Math.min(1, Math.max(0, y / height));
  const start = i => { const y = ys[i] - DROP; return `${trunkX(y).toFixed(2)} ${y}`; };
  const out = i => { const x = trunkX(ys[i] - DROP), y = ys[i]; return `C${x.toFixed(2)} ${y - 7} ${(x - 5).toFixed(2)} ${y} 3 ${y}`; };
  const back = i => { const x = trunkX(ys[i] - DROP), y = ys[i]; return `M3 ${y}C${(x - 5).toFixed(2)} ${y} ${x.toFixed(2)} ${y - 7} ${start(i)}`; };
  const stop = () => { running.forEach(a => a.cancel()); running = []; };
  const rest = () => marks.forEach(m => m.setAttribute('d', active < 0 || !ys.length ? '' : `M${start(active)}${out(active)}`));

  function layout() {
    height = list.offsetHeight;
    if (!height) return;
    svg.setAttribute('height', height);
    svg.setAttribute('viewBox', `0 0 ${W} ${height}`);
    ys = items.map(li => li.offsetTop + li.offsetHeight / 2);
    trunk.setAttribute('d', `M${X} -4L${start(ys.length - 1)}`);
    branches.forEach((b, i) => b.setAttribute('d', `M${start(i)}${out(i)}`));
    stop();
    rest();
  }
  // The violet as a piece of `size` px moving along a path, from one place on it to another.
  function runAlong(d, from, to, duration, done) {
    for (const m of marks) {
      m.setAttribute('d', d);
      const total = m.getTotalLength(), frame = ([a, b]) => ({ strokeDasharray: `${(b - a) * total} ${total * 2}`, strokeDashoffset: -a * total });
      running.push(m.animate([frame(from(total)), frame(to(total))], { duration, easing: EASE, fill: 'both' }));
    }
    const mine = running;
    mine[0].finished.then(() => { if (running === mine) { stop(); done(); } }, () => {});
  }
  new ResizeObserver(layout).observe(list);
  layout();
  return {
    list, items,
    get active() { return active; },
    // Marks an item, or none (-1).
    mark(i) {
      if (i === active) return;
      const was = active;
      active = i;
      stop();
      if (!ys.length || motionOff() || !list.checkVisibility()) { rest(); return; }
      const size = 34; // about the length of a branch
      if (was >= 0 && i >= 0) {
        const share = t => size / t;
        runAlong(`${back(was)}L${start(i)}${out(i)}`, t => [0, share(t)], t => [1 - share(t), 1], 420 + Math.min(220, Math.abs(ys[i] - ys[was])), rest);
      } else if (i >= 0) runAlong(`M${start(i)}${out(i)}`, () => [0, 0], () => [0, 1], 380, rest);
      else runAlong(`M${start(was)}${out(was)}`, () => [0, 1], () => [0, 0], 220, rest);
    },
  };
}

export function createSpines(tree) {
  const spines = [...tree.querySelectorAll('details > ul')].map(createSpine);
  return {
    update() {
      const link = tree.querySelector('.tree-item[aria-current="page"]');
      for (const s of spines) s.mark(s.items.findIndex(li => li.contains(link)));
    },
  };
}

// The menu's spine: two fine strands that weave down each open group and part around every item, a curved twig to each
// item, and one violet crystal that sits at the open page and glides (or flies, between groups) when it changes.
import { motionOff } from './motion.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 30, MID = 18, AMP = 4.5, TWIG = 9;
const GEM = `<path class="gem-l" d="M0-8.5-4.8-3-4.8 3 0 8.5Z"/><path class="gem-r" d="M0-8.5 4.8-3 4.8 3 0 8.5Z"/>
  <path class="gem-core" d="M0-8.5-1.9-2.6-1.9 3.2 0 8.5 1.9 3.2 1.9-2.6Z"/><path class="gem-top" d="M0-8.5-4.8-3-1.9-2.6Z"/><path class="gem-low" d="M0 8.5 4.8 3 1.9 3.2Z"/>
  <path class="gem-glint" d="M-3.6-2.2-3.6 1.8"/>`;
const make = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const easeInOut = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

// One strand through the points, with vertical tangents, so it swings smoothly from side to side.
const strandPath = pts => pts.map(([x, y], i) => {
  if (!i) return `M${x} ${y}`;
  const [px, py] = pts[i - 1], half = (y - py) / 2;
  return `C${px} ${py + half} ${x} ${y - half} ${x} ${y}`;
}).join('');
// Where that strand is at height y.
function strandX(pts, y) {
  let i = 1;
  while (i < pts.length - 1 && pts[i][1] < y) i++;
  const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
  const want = Math.min(1, Math.max(0, (y - y0) / (y1 - y0 || 1)));
  let lo = 0, hi = 1;
  for (let k = 0; k < 14; k++) { const t = (lo + hi) / 2; if (1.5 * t * (1 - t) + t ** 3 < want) lo = t; else hi = t; }
  return x0 + (x1 - x0) * (3 * lo * lo - 2 * lo ** 3);
}

function createSpine(list, index) {
  const items = [...list.children];
  const svg = make('svg', { class: 'spine', 'aria-hidden': 'true', width: W });
  svg.innerHTML = `<defs>
      <linearGradient id="spineInk${index}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100"><stop offset="0" stop-color="#a5b4fc" stop-opacity="0"/><stop offset=".12" stop-color="#a5b4fc"/><stop offset=".85" stop-color="#8b5cf6"/><stop offset="1" stop-color="#8b5cf6" stop-opacity="0"/></linearGradient>
      <clipPath id="spineLit${index}"><rect x="0" y="-10" width="${W}" height="0"/></clipPath>
    </defs>
    <g class="spine-base"><path/><path/></g>
    <g class="spine-lit" clip-path="url(#spineLit${index})"><path/><path/></g>
    <g class="twigs"></g><g class="gem-slot"><g class="gem">${GEM}</g></g>`;
  svg.querySelectorAll('.spine-base path, .spine-lit path').forEach(p => p.setAttribute('stroke', `url(#spineInk${index})`));
  const base = [...svg.querySelectorAll('.spine-base path')], lit = [...svg.querySelectorAll('.spine-lit path')];
  const clip = svg.querySelector('clipPath rect'), ink = svg.querySelector('linearGradient');
  const twigs = svg.querySelector('.twigs'), slot = svg.querySelector('.gem-slot');
  const twigEls = items.map(li => {
    const g = make('g', { class: 'twig' });
    g.append(make('path'), make('circle', { r: 1.5, cx: 3 }));
    twigs.append(g);
    li.addEventListener('pointerenter', () => g.classList.add('is-near'));
    li.addEventListener('pointerleave', () => g.classList.remove('is-near'));
    return g;
  });
  list.parentElement.classList.add('has-spine');
  list.append(svg);
  let ys = [], active = -1, gemY = 0, frame = 0;

  function place(y) {
    gemY = y;
    slot.setAttribute('transform', `translate(${MID} ${y.toFixed(2)})`);
    clip.setAttribute('height', Math.max(0, y + 10).toFixed(2));
  }
  function layout() {
    const h = list.offsetHeight;
    if (!h) return;
    svg.setAttribute('height', h);
    svg.setAttribute('viewBox', `0 0 ${W} ${h}`);
    ink.setAttribute('y1', -8);
    ink.setAttribute('y2', h + 4);
    ys = items.map(li => li.offsetTop + li.offsetHeight / 2);
    const weave = side => [[MID, -8], ...ys.map((y, i) => [MID + side * AMP * (i % 2 ? -1 : 1), y]), [MID, h + 4]];
    const pair = [weave(1), weave(-1)];
    pair.forEach((pts, i) => { const d = strandPath(pts); base[i].setAttribute('d', d); lit[i].setAttribute('d', d); });
    ys.forEach((y, i) => {
      const x = strandX(pair[i % 2 ? 0 : 1], y - TWIG).toFixed(2);
      twigEls[i].children[0].setAttribute('d', `M${x} ${y - TWIG}C${x} ${y - 2} 10 ${y} 3 ${y}`);
      twigEls[i].children[1].setAttribute('cy', y);
    });
    cancelAnimationFrame(frame);
    if (active >= 0) place(ys[active]);
  }
  function glide(to) {
    cancelAnimationFrame(frame);
    const from = gemY, start = performance.now(), dur = 380 + Math.min(260, Math.abs(to - from) * 1.2);
    const step = now => {
      const t = Math.min(1, Math.max(0, (now - start) / dur));
      place(from + (to - from) * easeInOut(t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }
  new ResizeObserver(layout).observe(list);
  layout();
  return {
    list, items, svg, slot,
    get active() { return active; },
    // Marks an item, or none (-1).
    mark(i) {
      const was = active;
      active = i;
      twigEls.forEach((g, k) => g.classList.toggle('is-on', k === i));
      svg.classList.toggle('has-gem', i >= 0);
      if (i < 0 || !ys.length || was === i) return;
      if (was >= 0 && !motionOff()) glide(ys[i]);
      else { cancelAnimationFrame(frame); place(ys[i]); }
    },
  };
}

export function createSpines(tree) {
  const spines = [...tree.querySelectorAll('details > ul')].map(createSpine);
  let land = null;
  function fly(from, spine) {
    const to = spine.slot.getBoundingClientRect(), box = tree.getBoundingClientRect();
    if (!from.width || !to.width || !spine.list.checkVisibility()) return;
    const at = r => ({ x: r.left + r.width / 2 - box.left - 15, y: r.top + r.height / 2 - box.top - 15 });
    const a = at(from), b = at(to);
    const gem = make('svg', { class: 'gem-flight', viewBox: '-15 -15 30 30', width: 30, height: 30, 'aria-hidden': 'true' });
    gem.innerHTML = `<g class="gem">${GEM}</g>`;
    tree.append(gem);
    spine.svg.classList.add('is-awaiting');
    gem.animate(Array.from({ length: 13 }, (_, i) => {
      const e = easeInOut(i / 12), arc = Math.sin(Math.PI * e);
      return { transform: `translate(${a.x + (b.x - a.x) * e - arc * 26}px, ${a.y + (b.y - a.y) * e}px) rotate(${-360 * e}deg) scale(${1 + arc * 0.35})` };
    }), { duration: 560, fill: 'both' });
    const timer = setTimeout(() => land?.(), 560);
    land = () => { clearTimeout(timer); gem.remove(); spine.svg.classList.remove('is-awaiting'); land = null; };
  }
  return {
    update() {
      const link = tree.querySelector('.tree-item[aria-current="page"]');
      const next = spines.find(s => s.list.contains(link)), last = spines.find(s => s.active >= 0);
      land?.();
      const from = last && last !== next && last.list.checkVisibility() ? last.slot.getBoundingClientRect() : null;
      for (const s of spines) s.mark(s === next ? s.items.findIndex(li => li.contains(link)) : -1);
      if (from && next && !motionOff()) fly(from, next);
    },
  };
}

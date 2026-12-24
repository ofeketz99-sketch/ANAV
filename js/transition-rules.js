// Which page transition comes up, and what a big box may do in it. Pure, no page.

/** Inside one area of the menu, and between two areas. */
export const WITHIN = ['flip', 'morph', 'pop', 'sequence'], BETWEEN = ['cascade', 'gather'];

/** Draws from a list by turns: each kind once, in a random order, before any repeats, and never the same one twice in a row. */
export function turns(kinds, random = Math.random) {
  let bag = [], last = '';
  return () => {
    if (!bag.length) {
      bag = [...kinds];
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      if (bag.length > 1 && bag.at(-1) === last) bag.unshift(bag.pop());
    }
    return (last = bag.pop());
  };
}

// ── A big box never turns, flies or changes its size much. It is a rule for each box and not for the page: beside a big one that
// is quietly exchanged in its place, the small ones still move as the transition has it ──
/** From this part of the screen (what is seen of the box) a box is big. */
export const BIG = 0.3;
export function isBig(r, screen) {
  const w = Math.min(r.right, screen.width) - Math.max(r.left, 0), h = Math.min(r.bottom, screen.height) - Math.max(r.top, 0);
  return w > 0 && h > 0 && w * h > BIG * screen.width * screen.height;
}
/** Whether one box can become the other without stretching or crossing the screen. */
export function steady(a, b, screen) {
  const near = (p, q) => Math.max(p, q) / Math.min(p, q) <= 1.3, mid = (r, from, size) => r[from] + r[size] / 2;
  return near(a.width, b.width) && near(a.height, b.height)
    && Math.abs(mid(a, 'left', 'width') - mid(b, 'left', 'width')) <= screen.width * 0.15 && Math.abs(mid(a, 'top', 'height') - mid(b, 'top', 'height')) <= screen.height * 0.15;
}
/** Whether the old box may turn into the new one: small ones always, a big one only into one much like it. */
export const canMorph = (a, b, screen) => !(isBig(a, screen) || isBig(b, screen)) || steady(a, b, screen);

// Long tables end where the window ends: they scroll in their own place under a fixed head, and the page itself stays put.
// Marked data-fill. The height is kept in --fill, and only app.css says when it is used (a wide window).
const LEAST = 240, BAR = 60, EDGE = 18;

/** top: where the table starts on the page · under: what comes after it · tall: the window's height. */
export function fillHeight(top, under, tall) {
  const rest = tall - top - under;
  // One that starts far down gets a whole window of its own, for when the page is scrolled to it.
  return Math.round(rest >= LEAST ? rest : Math.max(LEAST, tall - BAR - 2 * EDGE));
}
// The place on the page by layout alone: while one screen changes to another its boxes are moved and scaled.
export const topOf = el => { let y = 0; for (let e = el; e; e = e.offsetParent) y += e.offsetTop; return y; };
/** The height a chart should have so that `last`, the lowest thing on its screen, ends where the window ends. was: its height now. */
export function fitTo(last, was, least, most) {
  if (!last?.offsetHeight) return was;
  return Math.round(Math.max(least, Math.min(most, was + innerHeight - EDGE - topOf(last) - last.offsetHeight)));
}
export function initFill(main) {
  let frame = 0;
  function fit() {
    frame = 0;
    // Measured against its own screen: the page around it may be as tall as the menu.
    for (const view of main.children) for (const el of view.querySelectorAll('[data-fill]')) {
      if (!el.offsetHeight) continue;
      const top = topOf(el), h = fillHeight(top, topOf(view) + view.offsetHeight - top - el.offsetHeight + EDGE, innerHeight) + 'px';
      if (el.style.getPropertyValue('--fill') !== h) el.style.setProperty('--fill', h);
    }
  }
  const soon = () => { frame ||= requestAnimationFrame(fit); };
  // At once, before the screen is painted: a frame later the page would first show a scroll bar and then lose it.
  const watch = new ResizeObserver(fit);
  for (const view of main.children) watch.observe(view);
  addEventListener('resize', soon);
}

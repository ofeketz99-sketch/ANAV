// A small window that opens beside its button, over the page: nothing moves to make room for it. It stays open while its values
// change, and closes by a press outside, Escape, its button again, or a move to another screen.
/** wide: its width, when it is not the button's own · opening: called before it opens, to draw it. Returns { open, close, place, isOpen }. */
export function bindPop(button, pop, { wide = 0, opening } = {}) {
  const isOpen = () => pop.matches(':popover-open');
  // In the page's own coordinates, so that it scrolls with its button. Under the button, or over it when there is no room.
  function place() {
    if (!isOpen()) return;
    pop.style.width = Math.min(innerWidth - 16, wide || Math.max(300, button.offsetWidth)) + 'px';
    const b = button.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight; // its own size: it is still growing
    const over = b.bottom + 6 + h > innerHeight - 8 && b.top - h - 6 > 8;
    const top = over ? b.top - h - 6 : Math.max(8, Math.min(b.bottom + 6, innerHeight - h - 8));
    pop.classList.toggle('is-over', over);
    pop.style.left = Math.max(8, Math.min(b.right - w, innerWidth - w - 8)) + scrollX + 'px';
    pop.style.top = top + scrollY + 'px';
  }
  function close(back) {
    if (!isOpen()) return;
    pop.hidePopover();
    button.setAttribute('aria-expanded', 'false');
    if (back) button.focus({ preventScroll: true });
  }
  function open() {
    if (isOpen()) return;
    opening?.();
    pop.showPopover();
    button.setAttribute('aria-expanded', 'true');
    place();
  }
  button.addEventListener('click', () => (isOpen() ? close() : open()));
  // The lists that open from inside it (a slider's range, a unit) are windows of their own, on the page's body.
  document.addEventListener('pointerdown', e => { if (isOpen() && !pop.contains(e.target) && !button.contains(e.target) && !e.target.closest('.range-pop, .ask')) close(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen()) close(true); });
  addEventListener('resize', place);
  addEventListener('hashchange', () => close());
  return { open, close, place, isOpen };
}

// A button that opens a short list of actions under it, instead of a row of buttons. The list closes by itself: a press on an
// action, a press outside, or Escape (a popover of the browser).
export function bindMenu(button, menu) {
  let shut = 0;
  menu.addEventListener('toggle', e => { button.setAttribute('aria-expanded', String(e.newState === 'open')); if (e.newState === 'closed') shut = performance.now(); });
  button.addEventListener('click', () => {
    if (performance.now() - shut < 250) return;   // this very press has just closed it
    menu.showPopover();
    const b = button.getBoundingClientRect(), m = menu.getBoundingClientRect(), rtl = getComputedStyle(button).direction === 'rtl';
    const left = Math.max(8, Math.min(innerWidth - m.width - 8, b.left < innerWidth / 2 ? b.left : rtl ? b.right - m.width : b.left));
    menu.style.left = left + 'px';
    menu.style.top = (b.bottom + m.height + 12 > innerHeight && b.top > m.height + 12 ? b.top - m.height - 6 : b.bottom + 6) + 'px';
    menu.querySelector('button:not([hidden])')?.focus({ focusVisible: false });
  });
  menu.addEventListener('click', e => { if (e.target.closest('button')) menu.hidePopover(); });
  menu.addEventListener('keydown', e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], list = [...menu.querySelectorAll('button:not([hidden])')];
    if (step) { e.preventDefault(); list.at((list.indexOf(document.activeElement) + step) % list.length)?.focus(); }
  });
  addEventListener('scroll', () => { if (menu.matches(':popover-open')) menu.hidePopover(); }, { passive: true });
}

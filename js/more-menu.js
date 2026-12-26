// A button that opens a short list of actions under it, instead of a row of buttons. The list closes by itself: a press on an
// action, a press outside, or Escape (a popover of the browser).
export function bindMenu(button, menu) {
  let shut = 0;
  menu.addEventListener('toggle', e => { button.setAttribute('aria-expanded', String(e.newState === 'open')); if (e.newState === 'closed') shut = performance.now(); });
  button.addEventListener('click', () => {
    if (performance.now() - shut < 250) return;   // this very press has just closed it
    show(button, menu);
  });
  menu.addEventListener('click', e => { if (e.target.closest('button')) menu.hidePopover(); });
  menu.addEventListener('keydown', e => walk(e, menu));
  addEventListener('scroll', () => { if (menu.matches(':popover-open')) menu.hidePopover(); }, { passive: true });
}
function show(button, menu) {
  menu.showPopover();
  const b = button.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight, rtl = getComputedStyle(button).direction === 'rtl';   // its own size: it is still growing
  menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.left < innerWidth / 2 ? b.left : rtl ? b.right - w : b.left)) + 'px';
  menu.style.top = Math.max(8, b.bottom + h + 12 > innerHeight ? (b.top > h + 12 ? b.top - h - 6 : innerHeight - h - 8) : b.bottom + 6) + 'px';
  menu.querySelector('button:not([hidden])')?.focus({ focusVisible: false });
}
function walk(e, menu) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], list = [...menu.querySelectorAll('button:not([hidden])')];
  if (step) { e.preventDefault(); list.at((list.indexOf(document.activeElement) + step) % list.length)?.focus(); }
}
/** The same list for a button of a row, made when it is opened and removed when it closes. pick(value of data-pick, its button) runs after it closed;
 *  stay: it stays open, for a list that more than one thing is chosen from. */
export function openMenu(button, html, pick, { stay = false } = {}) {
  const menu = document.createElement('div');
  menu.className = 'more-menu is-row'; menu.popover = 'auto'; menu.innerHTML = html;
  const gone = () => menu.matches(':popover-open') && menu.hidePopover();
  menu.addEventListener('toggle', e => { if (e.newState === 'closed') { removeEventListener('scroll', gone); setTimeout(() => menu.remove(), 300); } });
  menu.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (!stay) { menu.hidePopover(); button.focus({ preventScroll: true }); } pick(b.dataset.pick, b); });
  menu.addEventListener('keydown', e => walk(e, menu));
  document.body.append(menu);
  show(button, menu);
  addEventListener('scroll', gone, { passive: true });
}

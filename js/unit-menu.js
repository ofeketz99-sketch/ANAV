// The way a value is set (a percent, an amount, a price, R), chosen from a list: a long press, a right click or the menu key on its button.
// A plain press still moves on to the next way (app.js).
const HOLD = 450, SLIP = 10;

/** box: holds the buttons · options(group): [{ val, unit, label, on }] · pick(group, val) */
export function initUnitMenu(box, { options, pick }) {
  let timer = 0, from = null, held = false;
  const stop = () => { clearTimeout(timer); from = null; }, at = e => e.target.closest('[data-pos-mode]');
  box.addEventListener('pointerdown', e => {
    held = false; stop();
    const b = at(e);
    if (!b || e.button || e.pointerType === 'mouse') return;
    from = [e.clientX, e.clientY];
    timer = setTimeout(() => { held = true; stop(); open(b); }, HOLD);
  });
  box.addEventListener('pointermove', e => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > SLIP) stop(); });
  for (const t of ['pointerup', 'pointercancel']) box.addEventListener(t, stop);
  // Before the slider under the button, which opens its range on the same gestures.
  box.addEventListener('contextmenu', e => {
    const b = at(e);
    if (!b) return;
    e.preventDefault(); e.stopPropagation(); stop();
    if (!held) { held = e.pointerType === 'touch'; open(b); }
  }, true);
  // Lifting the finger after a long press is not a press.
  box.addEventListener('click', e => { if (held && at(e)) { held = false; e.preventDefault(); e.stopPropagation(); } }, true);

  function open(b) {
    document.querySelector('.range-pop:popover-open')?.close();
    const group = b.dataset.posMode, pop = document.createElement('div');
    pop.className = 'range-pop unit-menu'; pop.popover = 'manual';
    pop.setAttribute('role', 'menu'); pop.setAttribute('aria-label', b.dataset.name || '');
    pop.innerHTML = options(group).map(o => `<button type="button" role="menuitemradio" aria-checked="${o.on}" data-val="${o.val}"><b dir="ltr">${o.unit}</b>${o.label}</button>`).join('');
    document.body.append(pop);
    pop.showPopover();
    const r = b.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.min(Math.max(8, r.left), Math.max(8, innerWidth - w - 8)) + 'px';
    pop.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    const outside = e => { if (!pop.contains(e.target)) pop.close(); }, gone = () => pop.close(), items = [...pop.children];
    pop.close = () => { if (pop.matches(':popover-open')) pop.hidePopover(); setTimeout(() => pop.remove(), 400); document.removeEventListener('pointerdown', outside, true); removeEventListener('scroll', gone); removeEventListener('hashchange', gone); };
    document.addEventListener('pointerdown', outside, true); addEventListener('scroll', gone); addEventListener('hashchange', gone);
    const back = () => { pop.close(); box.querySelector(`[data-pos-mode="${group}"]`)?.focus({ preventScroll: true }); };
    pop.addEventListener('click', e => {
      const o = e.target.closest('[data-val]');
      if (!o) return;
      if (o.getAttribute('aria-checked') !== 'true') pick(group, o.dataset.val);
      back();
    });
    pop.addEventListener('keydown', e => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) { e.preventDefault(); items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus(); }
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); back(); }
    });
    (items.find(o => o.getAttribute('aria-checked') === 'true') || items[0]).focus({ preventScroll: true });
  }
}

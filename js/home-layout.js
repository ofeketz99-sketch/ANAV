// The order of the home screen's cards, and the small window that sets it: the whole page as a sketch, where a card is dragged
// to its place or hidden. What is chosen applies at once, and is kept with the home's settings (store.home).
import { openSheet } from './sheet.js';
import { icon } from './icons.js';

/** [id, name, takes the whole row] in the order the page has before anyone changes it. */
export const CARDS = [['invest', 'תשואת ההשקעות'], ['budget', 'חיובים'], ['todo', 'דורש טיפול', true], ['chart', 'גרפים', true], ['movers', 'מה הזיז את התיק'], ['changes', 'מה השתנה בחיובים']];
const NAME = Object.fromEntries(CARDS), WIDE = new Set(CARDS.filter(c => c[2]).map(c => c[0])), IDS = CARDS.map(c => c[0]);
const known = v => [...new Set(Array.isArray(v) ? v.filter(k => IDS.includes(k)) : [])];

/** The saved choice, cleaned: { order: every card, off: the hidden ones }. A card that is new to the site takes its usual place. */
export function layoutOf(ui) {
  const order = known(ui?.order);
  IDS.forEach((k, i) => { if (!order.includes(k)) order.splice(IDS.slice(0, i).reduce((at, x) => Math.max(at, order.indexOf(x) + 1), 0), 0, k); });
  return { order, off: known(ui?.off) };
}
/** The cards on show, with their width. A half card that has no neighbour takes the whole row, so no hole is left. */
export function placed({ order, off }) {
  const list = order.filter(k => !off.includes(k)).map(id => ({ id, wide: WIDE.has(id) }));
  for (let i = 0; i < list.length; i++) {
    if (list[i].wide) continue;
    if (list[i + 1] && !list[i + 1].wide) i++; else list[i].wide = true;
  }
  return list;
}
/** The order after a card moved to the place of another one. */
export function moved(order, id, to) {
  const from = order.indexOf(id), at = order.indexOf(to);
  if (from < 0 || at < 0 || from === at) return order;
  const out = order.filter(k => k !== id);
  out.splice(at, 0, id);
  return out;
}

const LINES = '<i></i><i></i><i></i>';
const SKETCH = { invest: '<b></b><i></i>', budget: '<b></b><i></i>', todo: LINES, changes: LINES, movers: '<i style="width:80%"></i><i style="width:55%"></i><i style="width:35%"></i>', chart: '<svg viewBox="0 0 100 24" preserveAspectRatio="none"><path d="M0 22L18 16L34 18L52 10L70 12L100 2"/></svg>' };

/** get() → the home's settings, set({ order, off }) keeps and draws them. */
export function arrange({ get, set }) {
  const sheet = openSheet({ title: 'סידור דף הבית', sub: 'גוררים כרטיס למקום אחר, או מסתירים אותו. השינוי מיידי.', html: '<div class="hl-page" role="list" aria-label="הדף כולו"></div><div class="hl-off"></div><div class="form-actions"><button type="button" class="btn-ghost" data-reset></button></div>' });
  sheet.el.classList.add('is-small');
  const page = sheet.body.querySelector('.hl-page'), tray = sheet.body.querySelector('.hl-off'), reset = sheet.body.querySelector('[data-reset]');
  let now = layoutOf(get()), drag = null;
  reset.innerHTML = icon('rotate-ccw') + ' סידור מקורי';
  function draw(focus) {
    page.innerHTML = placed(now).map(({ id, wide }) => `<div class="hl-card${wide ? ' is-wide' : ''}" role="listitem" tabindex="0" data-id="${id}" aria-label="${NAME[id]}. חצים מזיזים, Delete מסתיר"><span>${icon('grip-vertical')}${NAME[id]}</span><button type="button" class="icon-btn mini" data-hide="${id}" aria-label="הסתרת ${NAME[id]}" title="הסתרה">${icon('x')}</button><div class="hl-sketch" aria-hidden="true">${SKETCH[id]}</div></div>`).join('') || '<p class="sub">כל הכרטיסים מוסתרים.</p>';
    tray.innerHTML = now.off.length ? `<span class="sub">מוסתרים</span>${now.off.map(k => `<button type="button" class="inv-chip" data-show="${k}">${icon('plus')} ${NAME[k]}</button>`).join('')}` : '';
    reset.disabled = !now.off.length && now.order.join() === IDS.join();
    if (focus) page.querySelector(`[data-id="${focus}"]`)?.focus({ preventScroll: true });
  }
  // While a card is dragged only its place in the grid changes; the page itself is drawn once it is let go.
  function place() {
    const list = placed(now);
    for (const el of page.children) { const at = list.findIndex(c => c.id === el.dataset.id); el.style.order = at; el.classList.toggle('is-wide', list[at].wide); }
  }
  const keep = (next, focus) => { now = next; set({ order: now.order, off: now.off }); draw(focus); };
  page.addEventListener('pointerdown', e => {
    const card = e.target.closest('.hl-card');
    if (!card || e.button || e.target.closest('button')) return;
    drag = { id: card.dataset.id, from: now.order, over: card.dataset.id };
    card.classList.add('is-held');
    page.setPointerCapture(e.pointerId);
  });
  page.addEventListener('pointermove', e => {
    if (!drag) return;
    const over = [...page.children].find(el => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; })?.dataset.id;
    // The cards change size as they move, so the same neighbour is not swapped twice without leaving it.
    if (!over || over === drag.over) return;
    drag.over = over;
    if (over === drag.id) return;
    now = { ...now, order: moved(now.order, drag.id, over) };
    place();
  });
  const drop = back => {
    if (!drag) return;
    const { id, from } = drag;
    drag = null;
    if (back) { now = { ...now, order: from }; draw(id); } else if (now.order.join() !== from.join()) keep(now, id); else draw(id);
  };
  page.addEventListener('pointerup', () => drop(false));
  page.addEventListener('pointercancel', () => drop(true));
  const hide = id => keep({ ...now, off: [...now.off, id] });
  page.addEventListener('keydown', e => {
    if (!e.target.matches('.hl-card')) return;
    const id = e.target.dataset.id, list = placed(now).map(c => c.id), step = { ArrowUp: -1, ArrowRight: -1, ArrowDown: 1, ArrowLeft: 1 }[e.key], to = step && list[list.indexOf(id) + step];
    if (step || e.key === 'Delete') e.preventDefault();
    if (to) keep({ ...now, order: moved(now.order, id, to) }, id);
    else if (e.key === 'Delete') { hide(id); page.querySelector('.hl-card')?.focus(); }
  });
  sheet.body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b?.dataset.hide) { hide(b.dataset.hide); (page.querySelector('.hl-card') || tray.querySelector('button')).focus(); }
    else if (b?.dataset.show) keep({ ...now, off: now.off.filter(k => k !== b.dataset.show) }, b.dataset.show);
    else if (b === reset) { keep({ order: [...IDS], off: [] }); page.querySelector('.hl-card').focus(); }
  });
  draw();
}

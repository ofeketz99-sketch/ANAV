// The order of the home screen's cards, and the small window that arranges a page (the home, a board, a screen: panel-layout.js): the whole page as a sketch, where a card is dragged
// to its place or hidden. What is chosen applies at once, and is kept with the home's settings (store.home).
import { openSheet } from './sheet.js';
import { icon } from './icons.js';

/** [id, name, takes the whole row] in the order the page has before anyone changes it. */
export const CARDS = [['invest', 'תשואת ההשקעות'], ['budget', 'חיובים'], ['todo', 'דורש טיפול', true], ['chart', 'גרפים', true], ['movers', 'מה הזיז את התיק'], ['changes', 'מה השתנה בחיובים']];
const NAME = Object.fromEntries(CARDS), WIDE = new Set(CARDS.filter(c => c[2]).map(c => c[0])), IDS = CARDS.map(c => c[0]);

/** The saved choice, cleaned: { order: every card, off: the hidden ones }. A card that is new to the site takes its usual place. */
export function layoutOf(ui, ids = IDS) {
  const known = v => [...new Set(Array.isArray(v) ? v.filter(k => ids.includes(k)) : [])], order = known(ui?.order);
  ids.forEach((k, i) => { if (!order.includes(k)) order.splice(ids.slice(0, i).reduce((at, x) => Math.max(at, order.indexOf(x) + 1), 0), 0, k); });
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

const PICTURE = { line: SKETCH.chart, table: LINES, kpi: '<b></b><i style="width:60%"></i>', kpis: '<div class="hl-row"><b></b><b></b><b></b><b></b></div>', bars: '<div class="hl-bars"><i style="height:40%"></i><i style="height:75%"></i><i style="height:55%"></i><i style="height:100%"></i><i style="height:65%"></i></div>', dots: '<svg viewBox="0 0 100 24"><g><circle cx="12" cy="18" r="2"/><circle cx="30" cy="12" r="2"/><circle cx="48" cy="15" r="2"/><circle cx="66" cy="7" r="2"/><circle cx="86" cy="5" r="2"/></g></svg>', ring: '<svg viewBox="0 0 100 24"><circle class="is-ring" cx="50" cy="12" r="9"/></svg>' };
export const picture = kind => PICTURE[kind] || PICTURE.table;
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** The home page: get() → its settings, set({ order, off }) keeps and draws them. */
export function arrange({ get, set }) {
  return arrangeWindow({ title: 'סידור דף הבית', read: () => layoutOf(get()), name: id => NAME[id], sketch: id => SKETCH[id], keep: set,
    place: now => placed(now).map(c => ({ id: c.id, cls: c.wide ? 'is-wide' : '' })), original: { order: [...IDS], off: [] } });
}

/**
 * The window that arranges a page: a sketch of it where a card is dragged to its place or hidden, at once.
 * read() → { order, off } · place(now) → the cards on show [{ id, cls }] · keep(now) saves and draws the page · name(id), sketch(id)
 * original: what "סידור מקורי" goes back to (none: no such button). kind: a class of the sketch.
 * tools(id) → more buttons of a card, trayTools(id) of a hidden one, more() → buttons under the page: each with data-act (and data-of),
 * reported to act(name, id). Returns { redraw, close }.
 */
export function arrangeWindow({ title, sub = 'גוררים כרטיס למקום אחר, או מסתירים אותו. השינוי מיידי.', read, name, sketch, place: placeOf, keep: save, original, kind = '', tools = () => '', trayTools = () => '', more = () => '', act = () => {}, onClose = () => {} }) {
  const sheet = openSheet({ title, sub, onClose, html: `<div class="hl-page ${kind}" role="list" aria-label="הדף כולו"></div><div class="hl-off"></div><div class="form-actions hl-foot"></div>` });
  sheet.el.classList.add('is-small');
  if (kind) sheet.el.classList.add('is-medium');
  const page = sheet.body.querySelector('.hl-page'), tray = sheet.body.querySelector('.hl-off'), foot = sheet.body.querySelector('.hl-foot');
  let now = read(), drag = null;
  function draw(focus) {
    page.innerHTML = placeOf(now).map(({ id, cls }) => { const n = esc(name(id)); return `<div class="hl-card ${cls}" role="listitem" tabindex="0" data-id="${esc(id)}" aria-label="${n}. חצים מזיזים, Delete מסתיר"><span>${icon('grip-vertical')}${n}</span><button type="button" class="icon-btn mini" data-hide="${esc(id)}" aria-label="הסתרת ${n}" title="הסתרה">${icon('x')}</button><div class="hl-sketch" aria-hidden="true">${sketch(id)}</div>${tools(id)}</div>`; }).join('') || '<p class="sub">כל הכרטיסים מוסתרים.</p>';
    tray.innerHTML = now.off.length ? `<span class="sub">מוסתרים</span>${now.off.map(k => `<span class="hl-chip"><button type="button" class="inv-chip" data-show="${esc(k)}">${icon('plus')} ${esc(name(k))}</button>${trayTools(k)}</span>`).join('')}` : '';
    foot.innerHTML = more() + (original ? `<button type="button" class="btn-ghost" data-reset${!now.off.length && now.order.join() === original.order.join() ? ' disabled' : ''}>${icon('rotate-ccw')} סידור מקורי</button>` : '');
    if (focus) page.querySelector(`[data-id="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  }
  // While a card is dragged only its place in the grid changes; the page itself is drawn once it is let go.
  function place() {
    const list = placeOf(now);
    for (const el of page.children) { const at = list.findIndex(c => c.id === el.dataset.id); el.style.order = at; el.className = `hl-card ${list[at].cls}${el.dataset.id === drag?.id ? ' is-held' : ''}`; }
  }
  const keep = (next, focus) => { now = next; save({ order: now.order, off: now.off }); draw(focus); };
  page.addEventListener('pointerdown', e => {
    const card = e.target.closest('.hl-card');
    if (!card || e.button || e.target.closest('button')) return;
    drag = { id: card.dataset.id, from: now.order, over: card.dataset.id };
    card.classList.add('is-held');
    page.setPointerCapture(e.pointerId);
    requestAnimationFrame(slide);
  });
  function reach(e) {
    const over = [...page.children].find(el => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; })?.dataset.id;
    // The cards change size as they move, so the same neighbour is not swapped twice without leaving it.
    if (!over || over === drag.over) return;
    drag.over = over;
    if (over === drag.id) return;
    now = { ...now, order: moved(now.order, drag.id, over) };
    place();
  }
  // A page longer than the window moves by itself while a card is held at its top or its foot.
  function slide() {
    if (!drag) return;
    const box = sheet.body.getBoundingClientRect(), { at } = drag, step = !at ? 0 : at.clientY < box.top + 50 ? -10 : at.clientY > Math.min(box.bottom, innerHeight) - 50 ? 10 : 0;
    if (step) { const was = sheet.body.scrollTop; sheet.body.scrollTop += step; if (sheet.body.scrollTop !== was) reach(at); }
    requestAnimationFrame(slide);
  }
  page.addEventListener('pointermove', e => { if (drag) { drag.at = { clientX: e.clientX, clientY: e.clientY }; reach(e); } });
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
    const id = e.target.dataset.id, list = placeOf(now).map(c => c.id), step = { ArrowUp: -1, ArrowRight: -1, ArrowDown: 1, ArrowLeft: 1 }[e.key], to = step && list[list.indexOf(id) + step];
    if (step || e.key === 'Delete') e.preventDefault();
    if (to) keep({ ...now, order: moved(now.order, id, to) }, id);
    else if (e.key === 'Delete') { hide(id); page.querySelector('.hl-card')?.focus(); }
  });
  sheet.body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b?.dataset.hide) { hide(b.dataset.hide); (page.querySelector('.hl-card') || tray.querySelector('button')).focus(); }
    else if (b?.dataset.show) keep({ ...now, off: now.off.filter(k => k !== b.dataset.show) }, b.dataset.show);
    else if (b?.dataset.reset !== undefined) { keep({ order: [...original.order], off: [] }); page.querySelector('.hl-card').focus(); }
    else if (b?.dataset.act) act(b.dataset.act, b.dataset.of);
  });
  draw();
  return { redraw(focus) { now = read(); draw(focus); }, close: sheet.close };
}

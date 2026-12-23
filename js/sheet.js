// A window over the page, for what is opened from a row or a chart: the site's own dialog, with a title and a close button.
import { icon } from './icons.js';

/** firm: a press outside does not close it, for a window that holds work in progress. Returns { el, body, rename, close }. The window is removed once it closes. on.close runs after it. */
export function openSheet({ title, sub = '', html = '', wide = false, firm = false, onClose = () => {} }) {
  const el = document.createElement('dialog');
  el.className = 'sheet' + (wide ? ' is-wide' : '');
  el.setAttribute('aria-label', title);
  el.innerHTML = `<header class="float-head"><div><h2></h2><p class="sub"></p></div><button type="button" class="icon-btn" aria-label="סגירה">${icon('x')}</button></header><div class="sheet-body"></div>`;
  const head = el.querySelector('h2'), note = el.querySelector('.sub'), body = el.querySelector('.sheet-body');
  const rename = (t, s = '') => { head.textContent = t; note.textContent = s; note.hidden = !s; el.setAttribute('aria-label', t); };
  rename(title, sub);
  body.innerHTML = html;
  const close = () => el.close();
  el.querySelector('.icon-btn').addEventListener('click', close);
  // Presses inside belong to the window: the panels of the page do not close by them.
  el.addEventListener('pointerdown', e => {
    e.stopPropagation();
    if (firm || e.target !== el) return;
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  });
  el.addEventListener('close', () => { setTimeout(() => el.remove(), 400); onClose(); });
  document.body.append(el);
  el.showModal();
  return { el, body, rename, close };
}

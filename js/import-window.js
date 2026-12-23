// The window that every import is confirmed in (investments and budget): short lines that open, and the buttons always in sight.
import { openSheet } from './sheet.js';
import { icon } from './icons.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
/**
 * A file's name often mixes Hebrew, digits and Latin, and the browser would then shuffle its parts. Each part between the
 * underscores is kept whole, and they follow one another in the direction of the name.
 */
export function fileName(name) {
  const text = String(name ?? ''), parts = text.split(/(_)/).filter(Boolean);
  return `<bdi dir="${/[\u0590-\u05ff]/.test(text) ? 'rtl' : 'ltr'}" class="file-name" title="${esc(text)}">${parts.map(p => p === '_' ? p : `<bdi dir="auto">${esc(p)}</bdi>`).join('')}</bdi>`;
}
/** A part that opens and closes. key: remembered while the window is drawn again. */
export const fold = (key, head, body, { open = false, cls = '' } = {}) => `<details class="fold ${cls}" data-fold-key="${esc(key)}"${open ? ' open' : ''}><summary>${icon('chevron-down', 'chev')}<span class="fold-head">${head}</span></summary><div class="fold-body">${body}</div></details>`;
export const count = (n, tone = '') => `<b class="count${tone ? ' is-' + tone : ''}">${n.toLocaleString('he-IL')}</b>`;

/** Draws html again in body without closing what is open, and without moving the page or losing the field that was reached. */
export function redraw(body, html) {
  const open = new Map([...body.querySelectorAll('[data-fold-key]')].map(d => [d.dataset.foldKey, d.open])), top = body.scrollTop;
  body.innerHTML = html;
  for (const d of body.querySelectorAll('[data-fold-key]')) if (open.has(d.dataset.foldKey)) d.open = open.get(d.dataset.foldKey);
  body.scrollTop = top;
}

/** onConfirm(): the user agreed · onCancel(): the window closed without it. Returns { body, draw(html, { ready, label, status }), done() }. */
export function openImport({ title, sub, onConfirm, onCancel }) {
  let agreed = false;
  const w = openSheet({ title, sub, wide: true, firm: true, onClose: () => { if (!agreed) onCancel(); } });
  w.el.classList.add('import-window');
  const foot = document.createElement('footer');
  foot.className = 'sheet-foot';
  foot.innerHTML = `<p class="foot-say" role="status"></p><button type="button" class="btn-ghost" data-import="cancel">ביטול</button><button type="button" class="btn-primary" data-import="confirm">${icon('check')} <span></span></button>`;
  w.el.append(foot);
  const yes = foot.querySelector('[data-import="confirm"]'), say = foot.querySelector('.foot-say');
  foot.querySelector('[data-import="cancel"]').addEventListener('click', w.close);
  yes.addEventListener('click', () => onConfirm());
  return {
    body: w.body,
    draw(html, { ready, label = 'אישור הייבוא', status = '' }) { redraw(w.body, html); yes.disabled = !ready; yes.querySelector('span').textContent = label; say.textContent = status; },
    done() { agreed = true; w.close(); },
  };
}

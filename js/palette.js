// Quick search (Ctrl+K): screens, saved scenarios, papers and actions, in one list. The items come from app.js each time it opens.
import { icon } from './icons.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
// Hebrew punctuation is typed in several ways (ארה״ב, ארה"ב), so it is not compared.
const flat = s => String(s ?? '').toLowerCase().replace(/["'׳״.,\-־&]/g, '').replace(/\s+/g, ' ').trim();
/** Items that hold every typed word, in their title or group; a title that starts with the text comes first. */
export function search(items, text, limit = 12) {
  const q = flat(text), words = q.split(' ').filter(Boolean);
  if (!words.length) return items.filter(x => x.first).slice(0, 40);
  const rank = x => { const t = flat(x.title); return t.startsWith(q) ? 0 : t.includes(q) ? 1 : 2; };
  return items.map((x, i) => ({ x, i, all: flat(`${x.title} ${x.group} ${x.also || ''}`) })).filter(({ all }) => words.every(w => all.includes(w)))
    .sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).slice(0, limit).map(({ x }) => x);
}

/** items: () => [{ title, group, icon, run, first?, also? }] · fallback: text => item or null, shown last. */
export function createPalette({ items, fallback }) {
  const box = document.getElementById('palette'), input = document.getElementById('paletteInput'), list = document.getElementById('paletteList');
  let all = [], shown = [], at = 0;
  function mark(i) {
    at = Math.max(0, Math.min(shown.length - 1, i));
    list.querySelectorAll('[role=option]').forEach((el, k) => el.setAttribute('aria-selected', String(k === at)));
    const on = list.querySelector('[aria-selected=true]');
    if (on) { input.setAttribute('aria-activedescendant', on.id); on.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }
  function draw() {
    const text = input.value.trim(), extra = text && fallback(text);
    shown = [...search(all, text), ...(extra ? [extra] : [])];
    let group = '';
    list.innerHTML = shown.map((x, i) => {
      const head = !text && x.group !== group ? `<li class="palette-group" role="presentation">${esc(group = x.group)}</li>` : '';
      return `${head}<li role="option" id="palette-${i}" data-i="${i}" aria-selected="false"><i class="ico">${icon(x.icon)}</i><span>${esc(x.title)}</span>${text ? `<small>${esc(x.group)}</small>` : ''}</li>`;
    }).join('') || '<li class="palette-none" role="presentation">לא נמצא כלום</li>';
    mark(0);
  }
  function open() {
    if (box.open) return;
    all = items();
    input.value = '';
    box.showModal();
    draw();
    input.focus();
  }
  function choose(i) { const x = shown[i]; if (!x) return; box.close(); x.run(); }
  input.addEventListener('input', draw);
  input.addEventListener('keydown', e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); mark((at + step + shown.length) % Math.max(1, shown.length)); }
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); choose(at); }
  });
  list.addEventListener('pointermove', e => { const li = e.target.closest('[data-i]'); if (li && Number(li.dataset.i) !== at) mark(Number(li.dataset.i)); });
  list.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) choose(Number(li.dataset.i)); });
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  // By the key's place: on a Hebrew keyboard the letter itself is another one.
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyK') { e.preventDefault(); if (box.open) box.close(); else open(); } });
  return { open };
}

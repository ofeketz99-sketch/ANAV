// The installed site on a phone fills the whole screen, without the phone's own bar of buttons at the bottom. A browser allows this
// only as an answer to a press, so it starts with the first press after the site opens, and again after the phone took it back (a
// swipe and "back", a file picker). The phone hides its clock together with the buttons: the two cannot be separated from a site.
import { alone } from './pwa.js';
import { onPhone } from './lite.js';

const KEY = 'anav.fullScreen';
const wanted = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (_) { return true; } };

/** row: the choice in the settings, on this device only; it is shown where it does something */
export function initFullScreen(row) {
  const root = document.documentElement, can = () => !!root.requestFullscreen && document.fullscreenEnabled && onPhone() && matchMedia('(pointer: coarse)').matches && alone();
  const draw = () => { row.hidden = !can(); row.querySelectorAll('[data-full]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.full === 'on') === wanted()))); };
  row.addEventListener('click', e => {
    const b = e.target.closest('[data-full]');
    if (!b) return;
    try { localStorage.setItem(KEY, b.dataset.full); } catch (_) { /* no storage */ }
    draw();
    if (!wanted() && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  });
  // After everything else that the press did: a window or a file picker that it opened comes first.
  addEventListener('click', () => {
    if (document.fullscreenElement || !wanted() || !can() || document.querySelector('dialog[open], [popover]:popover-open')) return;
    root.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* the next press asks again */ });
  });
  draw();
}

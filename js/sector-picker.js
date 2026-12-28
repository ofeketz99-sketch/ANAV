// The sign of a sector (its icon in its colour), the same wherever the sector is shown, and the small window where they are chosen.
// The colour is one of the eight of the charts (--c1 to --c8) or brown (--c9), so it suits both looks; the name always stands beside it.
import { icon } from './icons.js';
import { openSheet } from './sheet.js';
import { SECTOR_ICONS, findIcons } from './sector-icons.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const COLOUR_NAMES = ['צבע ההדגשה', 'ים', 'זהב', 'שזיף', 'תכלת', 'זית', 'אפור', 'ים עמוק', 'חום'];
// Drawings whose middle is not the middle of their square, and how far off it is: [right, down]. Here they stand in a box, where it shows.
const OFF = { flame: [0, 0.5], radiation: [0, 0.88], wallet: [0.5, 0], 'heart-pulse': [0, 0.5], stethoscope: [0, -0.5], gem: [0, 0.5], hammer: [0, 0.5], car: [0, 1], ship: [0, -0.5], droplets: [0, 0.5], house: [0, -0.5] };
const centred = id => (OFF[id] ? icon(id).replace('viewBox="0 0 24 24"', `viewBox="${OFF[id].join(' ')} 24 24"`) : icon(id));
export const signOf = s => `<span class="sec-sign" style="--sec: var(--c${s.color})" aria-hidden="true">${centred(s.icon)}</span>`;
export const tagOf = s => `<span class="sec-tag">${signOf(s)}<bdi>${esc(s.name)}</bdi></span>`;
/** For a paper that is in no sector. */
export const NOWHERE = { name: 'לא משויך', icon: 'shapes', color: 0 };

/** get() → the sector now · set({ icon } or { color }): each choice applies at once, and the window stays open. */
export function pickSign({ get, set, onClose }) {
  const sheet = openSheet({ title: 'אייקון וצבע', html: `<div class="pick-top"><span></span><input type="text" placeholder="חיפוש: שבבים, energy…" aria-label="חיפוש אייקון" autocomplete="off" spellcheck="false" /></div>
    <div class="pick-icons" role="group" aria-label="אייקונים"></div><div class="pick-colours" role="group" aria-label="צבע"></div>`, onClose });
  sheet.el.classList.add('is-small');
  const search = sheet.body.querySelector('input'), grid = sheet.body.querySelector('.pick-icons'), colours = sheet.body.querySelector('.pick-colours');
  function mark() {
    const s = get();
    sheet.body.querySelector('.pick-top > span').innerHTML = signOf(s);
    sheet.rename('אייקון וצבע', s.name);
    grid.style.setProperty('--sec', `var(--c${s.color})`);
    for (const b of grid.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.icon === s.icon));
    for (const b of colours.children) b.setAttribute('aria-pressed', String(Number(b.dataset.color) === s.color));
  }
  function draw() {
    const found = findIcons(search.value);
    grid.innerHTML = found.map(id => { const [name] = SECTOR_ICONS[id].split(' '); return `<button type="button" data-icon="${id}" title="${esc(name)}" aria-label="${esc(name)}">${icon(id)}</button>`; }).join('') || '<p class="sub">לא נמצא אייקון כזה. אפשר לנסות מילה אחרת.</p>';
    mark();
  }
  colours.innerHTML = COLOUR_NAMES.map((n, i) => `<button type="button" data-color="${i + 1}" style="--sec: var(--c${i + 1})" title="${n}" aria-label="${n}">${icon('check')}</button>`).join('');
  search.addEventListener('input', draw);
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); grid.querySelector('button')?.click(); } });
  sheet.body.addEventListener('click', e => { const b = e.target.closest('[data-icon], [data-color]'); if (!b) return; set(b.dataset.icon ? { icon: b.dataset.icon } : { color: Number(b.dataset.color) }); mark(); });
  draw();
  search.focus();
}

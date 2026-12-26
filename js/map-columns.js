// The question "what is in each column?", for a file whose header was not understood: the first rows of the file, with a
// choice above every column. Used by both imports (budget and investments).
import { ROLES, missingRoles } from './columns.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const needText = (kind, col) => missingRoles(kind, col).map(any => any.map(r => ROLES[kind][r].label).join(' או ')).join(', ');

export function mapForm(kind, maps) {
  return maps.map(({ file, t }, i) => {
    const byCol = Object.fromEntries(Object.entries(t.col).map(([role, c]) => [c, role])), cols = t.heads.map((_, c) => c).filter(c => t.titles[c] || t.body.some(r => String(r.v[c] ?? '').trim()));
    const pick = c => `<select data-map-col="${c}" aria-label="מה יש בעמודה ${esc(t.titles[c] || c + 1)}"><option value="">לא לייבא</option>${Object.entries(ROLES[kind]).map(([r, d]) => `<option value="${r}"${byCol[c] === r ? ' selected' : ''}>${esc(d.label)}</option>`).join('')}</select>`;
    const need = needText(kind, t.col);
    return `<div class="import-sheet" data-map="${i}"><h3><bdi>${esc(file)}</bdi></h3><p class="sub">לא היה אפשר לזהות בוודאות את העמודות. צריך לבחור מה יש בכל אחת. הבחירה תישמר לקבצים הבאים מאותו סוג.</p>
      <div class="table-wrap"><table class="table map-table"><thead><tr>${cols.map(c => `<th>${pick(c)}</th>`).join('')}</tr>${t.titles.some(Boolean) ? `<tr>${cols.map(c => `<th>${esc(t.titles[c])}</th>`).join('')}</tr>` : ''}</thead>
      <tbody>${t.body.slice(0, 5).map(r => `<tr>${cols.map(c => `<td>${esc(r.v[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="import-actions"><button type="button" class="btn-ghost is-strong" data-map-done="${i}"${need ? ' disabled' : ''}>קריאה לפי הבחירה</button> <span class="note" data-map-need>${need ? 'חסר: ' + esc(need) : ''}</span></div></div>`;
  }).join('');
}
const chosen = box => Object.fromEntries([...box.querySelectorAll('[data-map-col]')].filter(s => s.value).map(s => [s.value, Number(s.dataset.mapCol)]));

/** done(form, columns) is called when the user finished choosing. getMaps: the list that mapForm was drawn from. */
export function bindMaps(root, kind, getMaps, done) {
  root.addEventListener('change', e => {
    const s = e.target.closest('[data-map-col]'), box = s?.closest('[data-map]');
    if (!box) return;
    // A role belongs to one column: choosing it here frees it there.
    for (const o of box.querySelectorAll('[data-map-col]')) if (o !== s && s.value && o.value === s.value) o.value = '';
    const need = needText(kind, chosen(box));
    box.querySelector('[data-map-need]').textContent = need ? 'חסר: ' + need : '';
    box.querySelector('[data-map-done]').disabled = !!need;
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-map-done]');
    if (b) done(getMaps()[Number(b.dataset.mapDone)].t.form, chosen(b.closest('[data-map]')));
  });
}

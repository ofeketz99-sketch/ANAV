// The export to Excel: everything in one file, or only the parts that were chosen.
import { openSheet } from './sheet.js';
import { icon } from './icons.js';

/** Sheets of several parts in one workbook, where no two may have the same name. groups: [{ title, sheets }] */
export function joinSheets(groups) {
  const cut = (s, n = 31) => s.slice(0, n), low = s => cut(s).toLowerCase(), used = new Set();
  const shared = name => groups.filter(g => g.sheets.some(s => low(s.name) === low(name))).length > 1;
  return groups.flatMap(g => g.sheets.map(s => {
    const base = shared(s.name) ? cut(s.name, 30 - g.title.length) + ' ' + g.title : cut(s.name);
    let name = base;
    for (let n = 2; used.has(low(name)); n++) name = cut(base, 28) + ' ' + n;
    used.add(low(name));
    return { ...s, name };
  }));
}

/** parts: [{ id, title, text, empty }] · onExport(ids) */
export function openExport(parts, onExport) {
  const have = parts.filter(p => !p.empty), box = (attr, on, title, text = '', off = false) => `<label class="check"><input type="checkbox" ${attr}${on ? ' checked' : ''}${off ? ' disabled' : ''} /> <span>${title}${text ? `<small>${text}</small>` : ''}</span></label>`;
  const w = openSheet({ title: 'ייצוא ל־Excel', html: `<div class="export-list">${box('data-all', true, '<b>הכול</b>')}${parts.map(p => box(`data-part="${p.id}"`, !p.empty, p.title, p.text, p.empty)).join('')}</div>` });
  const foot = document.createElement('footer');
  foot.className = 'sheet-foot';
  foot.innerHTML = `<button type="button" class="btn-primary">${icon('download')} הורדה</button>`;
  w.el.append(foot);
  const all = w.body.querySelector('[data-all]'), each = [...w.body.querySelectorAll('[data-part]:not(:disabled)')], go = foot.querySelector('button');
  const sync = () => { const n = each.filter(x => x.checked).length; all.checked = n > 0 && n === have.length; all.indeterminate = n > 0 && n < have.length; go.disabled = !n; };
  w.body.addEventListener('change', e => { if (e.target === all) for (const x of each) x.checked = all.checked; sync(); });
  go.addEventListener('click', () => { const ids = each.filter(x => x.checked).map(x => x.dataset.part); w.close(); onExport(ids); });
  sync();
}

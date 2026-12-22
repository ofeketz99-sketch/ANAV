// The budget screen: import card statements, see a month as in the Excel, label each charge.
// All numbers come from BudgetEngine, parsing from BudgetImport. This file only reads the form, shows results and saves.
import { BudgetEngine as B } from './budget-engine.js';
import { BudgetImport as I } from './budget-import.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmt0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const ils = c => (c < 0 ? '−' : '') + '₪' + fmt0.format(Math.abs(Math.round(c / 100)));
const dayMonth = d => (d && d.length >= 10 ? d.slice(8) + '/' + d.slice(5, 7) : '');

// The budget lives in the app's store under `budget`, so the same backup file keeps it.
export function createBudgetView({ getStore, setStore, persist }) {
  const state = () => B.normalize(getStore().budget || null);
  const save = next => { setStore({ ...getStore(), budget: next }); persist(); };
  let month = '';
  let pending = null; // the import preview, until the user confirms or cancels it

  const months = s => Object.keys(s.months).sort();
  // The month on screen: the chosen one, else the newest one that exists.
  const current = s => {
    const all = months(s);
    if (!all.length) return '';
    return all.includes(month) ? month : all[all.length - 1];
  };

  function renderMonths(s, cur) {
    const all = months(s);
    $('budMonth').innerHTML = all.map(k => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(B.monthName(k))}</option>`).join('');
    $('budMonth').disabled = !all.length;
  }

  function renderSummary(s, rows) {
    const t = B.summary(rows, s.settings);
    const need = Object.entries(t.need).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} ${ils(v)}`).join(' · ');
    const kpi = (label, value) => `<article class="card kpi"><span class="kpi-label">${label}</span><strong class="kpi-value">${value}</strong></article>`;
    $('budSummary').innerHTML =
      kpi('סך החודש', ils(t.total)) +
      kpi('חיובים', t.n) +
      kpi('ממתינים לסיווג', t.review) +
      kpi('לפי צורך', need || '–');
  }

  // Each row: the charge, and the three choices the user makes (category, sub-category, one-time or monthly).
  function renderRows(s, rows) {
    const C = B.catalog(s);
    const catOpts = sel => C.list.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    const subOpts = (cat, sel) => {
      const c = C.get(cat);
      const subs = c ? c.subs : [];
      return '<option value="">בלי תת קטגוריה</option>' + subs.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    };
    const typeOpts = sel => ['', ...B.TYPES].map(t => `<option value="${esc(t)}" ${t === (sel || '') ? 'selected' : ''}>${t ? esc(t) : 'בחירה'}</option>`).join('');
    $('budBody').innerHTML = rows.map(r => `
      <tr class="${r.ok ? '' : 'is-review'}">
        <td>${esc(dayMonth(r.date))}</td>
        <td>${esc(r.name)}</td>
        <td>${esc(r.card)}</td>
        <td class="num">${ils(r.cents)}</td>
        <td><select aria-label="קטגוריה של ${esc(r.name)}" data-id="${esc(r.id)}" data-field="cat">${r.cat ? '' : '<option value="">בחירה</option>'}${catOpts(r.cat)}</select></td>
        <td><select aria-label="תת קטגוריה של ${esc(r.name)}" data-id="${esc(r.id)}" data-field="sub">${subOpts(r.cat, r.sub)}</select></td>
        <td>${esc(r.need || '')}</td>
        <td><select aria-label="שוטף או חד״פ של ${esc(r.name)}" data-id="${esc(r.id)}" data-field="type">${typeOpts(r.type)}</select></td>
      </tr>`).join('');
  }

  function render() {
    const s = state();
    const cur = current(s);
    renderMonths(s, cur);
    const empty = !cur;
    $('budEmpty').hidden = !empty;
    $('budMain').hidden = empty;
    if (empty) { $('budBody').innerHTML = ''; $('budSummary').innerHTML = ''; return; }
    month = cur;
    const rows = s.months[cur].rows;
    renderSummary(s, rows);
    renderRows(s, rows);
  }

  // Changing one choice of a charge. Unless it is one-time or the user asked for this charge only, the shop is remembered.
  function onChange(e) {
    const el = e.target.closest('select[data-field]');
    if (!el) return;
    const s = state();
    const field = el.dataset.field;
    const patch = field === 'cat' ? { cat: el.value, sub: '' } : { [field]: el.value };
    const res = B.setLabel(s, el.dataset.id, patch, $('budOnly').checked);
    if (!res.row) return;
    save(res.state);
    render();
  }

  // ---------- import: read the files, show what will change, save only on confirm ----------
  async function onFiles(e) {
    const picked = [...e.target.files];
    e.target.value = '';
    if (!picked.length) return;
    const files = [];
    for (const f of picked) {
      try { files.push({ name: f.name, sheets: await I.open(await f.arrayBuffer()) }); }
      catch (err) { files.push({ name: f.name, error: err.message || 'לא ניתן לקרוא' }); }
    }
    pending = I.plan(files, state());
    renderImport();
  }

  function renderImport() {
    if (!pending) { $('budImport').hidden = true; return; }
    const lines = pending.statements.map(p => {
      const sec = p.s.sections;
      const n = sec.pending.length + sec.regular.length + sec.immediate.length;
      const status = p.skip ? `<span class="note">לא ייובא: ${esc(p.skip)}</span>` : `<span>${n} חיובים</span>`;
      return `<li><strong>${esc(p.file)}</strong> · ${esc(B.monthName(p.s.period))} · כרטיס ${esc(p.s.card)} · ${status}</li>`;
    });
    const bad = pending.bad.map(b => `<li class="note">${esc(b.file)}: ${esc(b.message)}</li>`);
    const hist = pending.history ? '<li class="note">זוהה קובץ "פיננסים" ללימוד סיווגים. הוא עדיין לא נקלט בגרסה הזו.</li>' : '';
    $('budImportList').innerHTML = lines.concat(bad, hist).join('') || '<li class="note">לא נבחרו קבצים.</li>';
    const any = pending.statements.some(p => !p.skip);
    $('budConfirm').disabled = !any;
    $('budImport').hidden = false;
  }

  function confirmImport() {
    if (!pending) return;
    let next = state();
    for (const p of pending.statements) if (!p.skip) next = B.addStatement(next, p.s).state;
    const all = months(next);
    if (all.length) month = all[all.length - 1];
    pending = null;
    save(next);
    render();
  }

  function cancelImport() { pending = null; renderImport(); }

  function bind() {
    $('budBody').addEventListener('change', onChange);
    $('budMonth').addEventListener('change', e => { month = e.target.value; render(); });
    $('budPick').addEventListener('click', () => $('budFile').click());
    $('budFile').addEventListener('change', onFiles);
    $('budConfirm').addEventListener('click', confirmImport);
    $('budCancel').addEventListener('click', cancelImport);
  }

  return { render, bind };
}

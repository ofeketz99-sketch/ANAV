// The labels screen beyond the categories: the user's own classifications (who paid, a project...), what was learned about
// each shop, and words that decide a category. The rules are BudgetEngine's; this file draws them and reports each edit.
import { BudgetEngine as B } from './budget-engine.js';
import { ask } from './ask.js';
import { icon } from './icons.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const many = (n, one, more) => (n === 1 ? one : n + ' ' + more);
const opts = (pairs, sel) => pairs.map(([v, l]) => `<option value="${esc(v)}"${v === (sel || '') ? ' selected' : ''}>${esc(l)}</option>`).join('');
export const LABEL_PAGES = { cats: 'קטגוריות', dims: 'סיווגים משלי', shops: 'בתי עסק', words: 'מילים' };

/** ctx: state(), save(next) (saved and drawn), say(text) */
export function createLabels(box, ctx) {
  let page = '', q = '';
  const apply = (r, text = '') => { if (r.error) { ctx.say(r.error); return false; } ctx.save(r.state); ctx.say(text + (text && r.changed ? `, ${many(r.changed, 'חיוב אחד עודכן', 'חיובים עודכנו')}` : '')); return true; };
  const bin = (attrs, name) => `<button type="button" class="icon-btn mini" ${attrs} aria-label="מחיקה: ${esc(name)}" title="מחיקה">${icon('trash-2')}</button>`;
  // How a shop or a word is labelled: four choices in a row.
  function cells(C, v, name) {
    const subs = C.get(v.cat)?.subs || [], pick = (k, label, inner) => `<td><select data-l="${k}" aria-label="${label}: ${esc(name)}">${inner}</select></td>`;
    return pick('cat', 'קטגוריה', opts(C.list.map(c => [c.id, c.name]), v.cat)) + (subs.length ? pick('sub', 'תת קטגוריה', opts([['', '–'], ...subs.map(x => [x.id, x.name])], v.sub)) : '<td>–</td>')
      + pick('type', 'שוטף או חד״פ', opts(B.TYPES.map(t => [t, t === 'חדפ' ? 'חד״פ' : t]), v.type)) + pick('need', 'צורך או מותרות', opts(B.NEEDS.map(t => [t, t]), v.need));
  }
  const HEAD = '<th>קטגוריה</th><th>תת קטגוריה</th><th>שוטף או חד״פ</th><th>צורך</th>';
  const adder = (form, hint, extra = '') => `<form class="import-actions" data-form="${form}"><input type="text" name="name" maxlength="60" placeholder="${hint}" aria-label="${hint}" required autocomplete="off" />${extra}<button type="submit" class="btn-ghost">הוספה</button></form>`;

  function dims(s) {
    const use = B.dimUsage(s);
    return `<section class="card"><p class="sub">סיווג משלך, מעבר לקטגוריה. למשל "מי שילם": אני, בן או בת הזוג, משותף. כל סיווג מקבל עמודה בטבלאות החיובים.</p>${adder('dim', 'שם סיווג חדש')}</section>
      ${s.dims.map(d => `<section class="card dim" data-dim="${esc(d.id)}"><div class="dim-head"><input type="text" maxlength="40" value="${esc(d.name)}" data-dim-name aria-label="שם הסיווג" />
        <label class="check" title="ערך שניתן לחיוב יינתן גם לשאר החיובים של אותו בית עסק שעוד אין להם ערך, וגם בקבצים הבאים"><input type="checkbox" data-dim-shop${d.shop ? ' checked' : ''} /> לפי בית העסק</label><small class="kpi-note">${use[d.id] ? many(use[d.id].rows, 'חיוב אחד', 'חיובים') : 'לא בשימוש'}</small>${bin('data-dim-del', d.name)}</div>
        <div class="dim-values">${d.values.map(v => `<span><input type="text" maxlength="40" value="${esc(v.name)}" data-val-name="${esc(v.id)}" aria-label="ערך של ${esc(d.name)}" /><small>${use[d.id]?.values[v.id] || 0}</small>${bin(`data-val-del="${esc(v.id)}"`, v.name)}</span>`).join('')}</div>${adder('value', 'ערך חדש')}</section>`).join('')}`;
  }
  function shopRows(s) {
    const C = B.catalog(s), text = q.trim().toUpperCase(), all = Object.entries(B.learnedOf(s).shops).sort((a, b) => a[0].localeCompare(b[0], 'he'));
    const list = all.filter(([k, v]) => !text || `${k} ${C.name(v.cat) || ''}`.toUpperCase().includes(text));
    return list.slice(0, 300).map(([k, v]) => `<tr data-shop="${esc(k)}"><td><b>${esc(k)}</b><small class="cell-note">${Object.hasOwn(s.shops, k) ? 'סיווג שלי' : v.firm ? 'מהאקסל' : 'מגיליון ישן, יוצע לאישור'}</small></td>${cells(C, v, k)}<td>${bin('data-shop-del', k)}</td></tr>`).join('')
      || `<tr><td colspan="6" class="sub">${all.length ? 'אין בית עסק כזה.' : 'עוד לא נלמד דבר. סיווג של חיוב נזכר כאן לפי בית העסק.'}</td></tr>`;
  }
  function words(s) {
    const C = B.catalog(s), list = Object.entries(s.words).sort((a, b) => a[0].localeCompare(b[0], 'he'));
    return `<section class="card"><p class="sub">כל בית עסק שהמילה מופיעה בשמו יקבל את הקטגוריה. סיווג של בית עסק מסוים קודם למילה.</p>${adder('word', 'מילה בשם בית העסק', `<select name="cat" aria-label="קטגוריה למילה">${opts(C.list.map(c => [c.id, c.name]))}</select>`)}
      ${list.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>מילה</th>${HEAD}<th>חיובים</th><th></th></tr></thead><tbody>${list.map(([k, v]) => `<tr data-word="${esc(k)}"><td><b>${esc(k)}</b></td>${cells(C, v, k)}<td class="num">${B.wordHits(s, k)}</td><td>${bin('data-word-del', k)}</td></tr>`).join('')}</tbody></table></div>` : ''}</section>`;
  }
  function render(next) {
    page = next;
    const s = ctx.state();
    if (page === 'dims') box.innerHTML = dims(s);
    else if (page === 'words') box.innerHTML = words(s);
    else if (page === 'shops') box.innerHTML = `<section class="card"><p class="sub">איך מסווג כל בית עסק, גם בקבצים הבאים. שינוי כאן מעדכן את החיובים שסווגו לפיו. מחיקה שוכחת את הכלל.</p><div class="import-actions"><input type="search" data-shop-find value="${esc(q)}" placeholder="חיפוש בית עסק או קטגוריה" aria-label="חיפוש" /></div><div class="table-wrap"><table class="table"><thead><tr><th>בית עסק</th>${HEAD}<th></th></tr></thead><tbody>${shopRows(s)}</tbody></table></div></section>`;
    else box.innerHTML = '';
  }
  box.addEventListener('input', e => { if (e.target.matches('[data-shop-find]')) { q = e.target.value; box.querySelector('tbody').innerHTML = shopRows(ctx.state()); } });
  box.addEventListener('change', e => {
    const t = e.target, s = ctx.state(), dim = t.closest('[data-dim]')?.dataset.dim, tr = t.closest('tr');
    let r = null;
    if (t.dataset.l) r = tr.dataset.shop !== undefined ? B.setShop(s, tr.dataset.shop, { [t.dataset.l]: t.value }) : B.setWord(s, tr.dataset.word, { [t.dataset.l]: t.value });
    else if (t.matches('[data-dim-name]')) r = B.editDim(s, dim, { name: t.value });
    else if (t.matches('[data-dim-shop]')) r = B.editDim(s, dim, { shop: t.checked });
    else if (t.dataset.valName) r = B.renameDimValue(s, dim, t.dataset.valName, t.value);
    if (r && !apply(r, 'נשמר')) render(page);
  });
  box.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, v = B.clean(f.elements.name.value), s = ctx.state(), kind = f.dataset.form, dim = f.closest('[data-dim]')?.dataset.dim;
    const r = kind === 'dim' ? B.addDim(s, v) : kind === 'value' ? B.addDimValue(s, dim, v) : B.setWord(s, v, { cat: f.elements.cat.value });
    if (apply(r, `"${v}" נוסף`)) (dim ? box.querySelector(`[data-dim="${CSS.escape(dim)}"] form input`) : box.querySelector(kind === 'dim' ? '.dim:last-child form input' : 'form input'))?.focus();
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const s = ctx.state(), dim = s.dims.find(d => d.id === b.closest('[data-dim]')?.dataset.dim), tr = b.closest('tr');
    if (b.matches('[data-dim-del]')) { if (await ask(`למחוק את הסיווג "${dim.name}" מכל החיובים?`, { yes: 'מחיקה', danger: true })) apply(B.removeDim(ctx.state(), dim.id), 'הסיווג נמחק'); }
    else if (b.dataset.valDel) { const v = dim.values.find(x => x.id === b.dataset.valDel); if (!B.dimUsage(s)[dim.id]?.values[v.id] || await ask(`למחוק את "${v.name}"? החיובים שסומנו בו יישארו בלי ערך.`, { yes: 'מחיקה', danger: true })) apply(B.removeDimValue(ctx.state(), dim.id, v.id, ''), 'הערך נמחק'); }
    else if (b.matches('[data-word-del]')) apply(B.dropWord(s, tr.dataset.word), 'המילה נמחקה');
    else if (b.matches('[data-shop-del]')) {
      const k = tr.dataset.shop, shops = { ...s.shops }, learned = { ...s.history?.shops };
      delete shops[k]; delete learned[k];
      apply({ state: B.relabel({ ...s, shops, history: s.history ? { ...s.history, shops: learned } : s.history }) }, `"${k}" נשכח`);
    }
  });
  return { render };
}

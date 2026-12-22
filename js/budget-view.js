// The budget screen: import card statements, see a month as in the Excel, look at every charge, label each one.
// All numbers come from BudgetEngine, parsing from BudgetImport. This file only reads the form, shows results and saves.
import { BudgetEngine as B } from './budget-engine.js';
import { BudgetImport as I } from './budget-import.js';
import { BudgetInsights as X } from './budget-insights.js';
import { signOf } from './money.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmt0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// The charges are in shekels; they are shown in the currency chosen in the settings, at today's rate.
let shown = { cur: 'ILS', rate: 1 };
const ils = c => (c < 0 ? '−' : '') + signOf(shown.cur) + fmt0.format(Math.abs(Math.round(c / shown.rate / 100)));
const ils2 = c => (c < 0 ? '−' : '') + signOf(shown.cur) + fmt2.format(Math.abs(c) / shown.rate / 100);
const dayMonth = d => (d && d.length >= 10 ? d.slice(8) + '/' + d.slice(5, 7) : '');
const NOCAT = 'ללא קטגוריה';
// The status of a charge. "wait" and "review" both need the user; "off" charges are not counted at all.
const STATUS = {
  wait: ['מחכים', r => r.share !== 0 && !r.ok],
  nocat: ['בלי קטגוריה', r => r.share !== 0 && !r.cat],
  review: ['לאישור', r => r.share !== 0 && !!r.cat && !r.ok],
  done: ['מסווגים ומאושרים', r => r.share !== 0 && r.ok],
  off: ['לא נכללים', r => r.share === 0],
  all: ['הכול', () => true],
};
const CHIPS = ['all', 'wait', 'nocat', 'review', 'done', 'off'];

// The budget lives in the app's store under `budget`, so the same backup file keeps it.
export function createBudgetView({ getStore, setStore, persist, getCurrency = () => ({ cur: 'ILS', rate: 1 }), onImport = () => {}, onHistory = () => {} }) {
  const state = () => B.normalize(getStore().budget || null);
  // Undo: every save keeps the state before it (40 steps); "ביטול" and the button step back one.
  const history = [];
  const save = next => {
    history.push(getStore().budget || null);
    if (history.length > 40) history.shift();
    setStore({ ...getStore(), budget: next });
    persist();
    $('budUndo').disabled = false;
    onHistory();
  };
  function undo() {
    if (!history.length) return;
    const prev = history.pop();
    setStore({ ...getStore(), budget: prev });
    persist();
    $('budUndo').disabled = !history.length;
    onHistory();
    render();
  }
  let month = '';
  let tab = 'month';
  let pending = null; // the import preview, until the user confirms or cancels it
  const ui = { status: 'all', from: '', to: '', cat: '', q: '', limit: 300, sel: new Set(), cmpA: '', cmpB: '' };

  const months = s => Object.keys(s.months).sort();
  // The month on screen: the chosen one, else the newest one that exists.
  const current = s => {
    const all = months(s);
    if (!all.length) return '';
    return all.includes(month) ? month : all[all.length - 1];
  };
  const catOpts = (C, sel, first) => (first !== undefined ? `<option value="">${first}</option>` : '') +
    C.list.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const subOpts = (C, cat, sel) => {
    const c = C.get(cat);
    const subs = c ? c.subs : [];
    return '<option value="">בלי תת קטגוריה</option>' + subs.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  };
  const typeOpts = sel => ['', ...B.TYPES].map(t => `<option value="${esc(t)}" ${t === (sel || '') ? 'selected' : ''}>${t ? esc(t) : 'בחירה'}</option>`).join('');
  const needOpts = sel => ['', ...B.NEEDS].map(t => `<option value="${esc(t)}" ${t === (sel || '') ? 'selected' : ''}>${t ? esc(t) : 'בחירה'}</option>`).join('');
  const catOf = (C, r) => (r.cat ? (C.name(r.cat) || NOCAT) : NOCAT);
  const badge = r => {
    if (r.share === 0) return '<span class="note">לא נכלל</span>';
    if (!r.cat) return '<span class="note">בלי קטגוריה</span>';
    if (!r.ok) return '<span class="note">לאישור</span>';
    return '<span>מאושר</span>';
  };
  const mineOf = r => B.mine(r);

  // ---------- month view ----------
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
      kpi('סך החודש', ils(t.total)) + kpi('חיובים', t.n) + kpi('ממתינים לסיווג', t.review) + kpi('לפי צורך', need || '–');
  }
  function renderRows(s, rows) {
    const C = B.catalog(s);
    $('budBody').innerHTML = rows.map(r => `
      <tr class="${r.ok ? '' : 'is-review'}">
        <td>${esc(dayMonth(r.date))}</td>
        <td>${esc(r.name)}</td>
        <td>${esc(r.card)}</td>
        <td class="num">${ils(r.cents)}</td>
        <td><select aria-label="קטגוריה של ${esc(r.name)}" data-id="${esc(r.id)}" data-field="cat">${catOpts(C, r.cat, r.cat ? undefined : 'בחירה')}</select></td>
        <td><select aria-label="תת קטגוריה של ${esc(r.name)}" data-id="${esc(r.id)}" data-field="sub">${subOpts(C, r.cat, r.sub)}</select></td>
        <td>${esc(r.need || '')}</td>
        <td><select aria-label="שוטף או חד״פ של ${esc(r.name)}" data-id="${esc(r.id)}" data-field="type">${typeOpts(r.type)}</select></td>
      </tr>`).join('');
  }
  function renderMonth(s) {
    const cur = current(s);
    renderMonths(s, cur);
    month = cur;
    const rows = s.months[cur].rows;
    renderSummary(s, rows);
    renderRows(s, rows);
  }

  // ---------- all charges ----------
  function allRows(s) {
    const out = [];
    for (const k of months(s)) {
      if (ui.from && k < ui.from) continue;
      if (ui.to && k > ui.to) continue;
      for (const r of s.months[k].rows) out.push({ ...r, _month: k });
    }
    return out;
  }
  function visibleRows(s) {
    const C = B.catalog(s);
    const q = ui.q.trim().toUpperCase();
    return allRows(s)
      .filter(r => STATUS[ui.status][1](r))
      .filter(r => !ui.cat || (ui.cat === NOCAT ? !r.cat : r.cat === ui.cat))
      .filter(r => !q || (r.name + ' ' + catOf(C, r) + ' ' + (r.sub ? C.subName(r.cat, r.sub) : '')).toUpperCase().includes(q))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : mineOf(b) - mineOf(a)));
  }
  function renderAll(s) {
    const C = B.catalog(s);
    const keys = months(s);
    const all = allRows(s);
    const count = k => all.filter(STATUS[k][1]).length;
    const list = visibleRows(s);
    const page = list.slice(0, ui.limit);
    const total = list.reduce((a, r) => a + (r.share === 0 ? 0 : mineOf(r)), 0);
    const monthOpts = sel => '<option value="">הכול</option>' + keys.slice().reverse().map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(B.monthName(k))}</option>`).join('');
    $('budChips').innerHTML = CHIPS.map(k => `<button type="button" class="inv-chip" data-status="${k}" aria-pressed="${ui.status === k}">${STATUS[k][0]} ${count(k)}</button>`).join('');
    $('budFrom').innerHTML = monthOpts(ui.from);
    $('budTo').innerHTML = monthOpts(ui.to);
    $('budAllCat').innerHTML = catOpts(C, ui.cat, 'כל הקטגוריות') + `<option value="${NOCAT}" ${ui.cat === NOCAT ? 'selected' : ''}>${NOCAT}</option>`;
    $('budAllSearch').value = ui.q;
    $('budAllTotal').innerHTML = `<span>חיובים ${list.length}</span><span>סה״כ ${ils(total)}</span>`;
    $('budAllBulk').hidden = !ui.sel.size;
    $('budAllBulk').innerHTML = `<b>נבחרו ${ui.sel.size}</b> <select data-bulk="cat" aria-label="קטגוריה לנבחרים">${catOpts(C, '', 'קטגוריה')}</select> <select data-bulk="type" aria-label="שוטף או חד״פ לנבחרים">${typeOpts('')}</select> <button type="button" class="btn-ghost" data-act="bulk-clear">ביטול הבחירה</button>`;
    $('budAllBody').innerHTML = page.map(r => `
      <tr data-id="${esc(r.id)}" class="${r.share === 0 ? 'is-off' : ''}">
        <td><input type="checkbox" data-sel="${esc(r.id)}" aria-label="בחירת ${esc(r.name)}" ${ui.sel.has(r.id) ? 'checked' : ''} /></td>
        <td>${esc(dayMonth(r.date))}<br><small>${esc(B.monthName(r._month))}</small></td>
        <td>${esc(r.name)}</td>
        <td class="num">${r.share === 0 ? ils2(r.cents) : ils2(mineOf(r))}</td>
        <td><select aria-label="שוטף או חד״פ" data-id="${esc(r.id)}" data-field="type">${typeOpts(r.type)}</select></td>
        <td><select aria-label="מותרות או צורך" data-id="${esc(r.id)}" data-field="need">${needOpts(r.need)}</select></td>
        <td><select aria-label="קטגוריה" data-id="${esc(r.id)}" data-field="cat">${catOpts(C, r.cat, r.cat ? undefined : 'בחירה')}</select></td>
        <td>${r.cat && C.get(r.cat)?.subs.length ? `<select aria-label="תת קטגוריה" data-id="${esc(r.id)}" data-field="sub">${subOpts(C, r.cat, r.sub)}</select>` : ''}</td>
        <td>${badge(r)}</td>
        <td class="bud-tools">
          ${r.ok || !r.cat || r.share === 0 ? '' : `<button type="button" data-act="ok" data-id="${esc(r.id)}" title="אישור ההצעה" aria-label="אישור ההצעה">✓</button>`}
          <button type="button" data-act="half" data-id="${esc(r.id)}" aria-pressed="${r.share === 0.5}" title="רק חצי מהסכום שלי" aria-label="רק חצי מהסכום שלי">½</button>
          <button type="button" data-act="off" data-id="${esc(r.id)}" aria-pressed="${r.share === 0}" title="לא לכלול בסיכום" aria-label="לא לכלול בסיכום">✕</button>
        </td>
      </tr>`).join('') || `<tr><td colspan="10" class="note">${ui.status === 'wait' ? 'אין חיובים שמחכים לסיווג או לאישור.' : 'אין חיובים שמתאימים לסינון.'}</td></tr>`;
    $('budAllMore').hidden = list.length <= page.length;
  }

  // ---------- fixed charges: standing orders, repeats every month without one, and instalments ----------
  function renderFixed(s) {
    const cur = current(s);
    const money = c => ils2(c);
    const list = B.recurring(s.months, cur, B.catalog(s));
    const rep = B.repeats(s.months, cur);
    const inst = B.installments(s.months[cur].rows);
    const keys = months(s);
    $('budStanding').innerHTML = list.map(f => `<tr><td><b>${esc(f.name)}</b>${f.missing ? '<br><small>לא הופיע בחודש הזה</small>' : ''}</td><td>${money(f.last.cents)}</td><td>${f.change ? (f.change > 0 ? 'עלה ' : 'ירד ') + money(Math.abs(f.change)) : '–'}</td><td>${f.months} מתוך ${keys.length}</td></tr>`).join('') || '<tr><td colspan="4" class="note">אין הוראות קבע או מינויים בקבצים שנקלטו.</td></tr>';
    $('budRepeats').innerHTML = rep.map(f => `<tr><td><b>${esc(f.name)}</b>${f.missing ? '<br><small>לא הופיע בחודש הזה</small>' : ''}</td><td>${money(f.last.cents)}</td><td>${money(f.avg)}</td><td>${f.change ? (f.change > 0 ? 'עלה ' : 'ירד ') + money(Math.abs(f.change)) : '–'}</td><td>${f.months} מתוך ${f.of}</td></tr>`).join('') || '<tr><td colspan="5" class="note">אין חיובים שחוזרים בלי הוראת קבע.</td></tr>';
    $('budInst').innerHTML = inst.map(x => `<tr><td><b>${esc(x.row.name)}</b><br><small>תשלום ${x.row.inst.n} מתוך ${x.row.inst.of}</small></td><td>${money(x.row.cents)}</td><td>${x.left}</td><td>${ils(x.rest)}</td></tr>`).join('') || '<tr><td colspan="4" class="note">אין תשלומים בחודש הזה.</td></tr>';
    $('budInstTitle').textContent = 'עסקאות בתשלומים, ' + B.monthName(cur);
  }

  // ---------- months: categories month by month, and two months side by side ----------
  function renderMonthsTab(s) {
    const C = B.catalog(s);
    const keys = months(s);
    const S = keys.map(k => [k, B.summary(s.months[k].rows, s.settings)]);
    const sum = n => S.reduce((t, x) => t + (x[1].cat[n] || 0), 0);
    const names = [...new Set(S.flatMap(x => Object.keys(x[1].cat)))].sort((a, b) => sum(b) - sum(a));
    const name = id => (id === NOCAT || id === "ללא" || id === X.NOCAT ? NOCAT : (C.name(id) || id));
    $("budMonthsTable").innerHTML = `<thead><tr><th>קטגוריה</th>${S.map(([k]) => `<th><button type="button" class="btn-ghost" data-open-month="${esc(k)}">${esc(B.monthName(k))}</button></th>`).join("")}</tr></thead>
      <tbody>${names.map(n => `<tr><td><b>${esc(name(n))}</b></td>${S.map(([, t]) => `<td class="num">${t.cat[n] ? ils(t.cat[n]) : "–"}</td>`).join("")}</tr>`).join("")}
      <tr><td><b>סה״כ</b></td>${S.map(([, t]) => `<td class="num"><b>${ils(t.total)}</b></td>`).join("")}</tr></tbody>`;
    if (keys.length < 2) { $("budCmp").innerHTML = ""; return; }
    if (!keys.includes(ui.cmpA)) ui.cmpA = keys.includes(month) ? month : keys[keys.length - 1];
    if (!keys.includes(ui.cmpB) || ui.cmpB === ui.cmpA) { const i = keys.indexOf(ui.cmpA); ui.cmpB = keys[i > 0 ? i - 1 : 1]; }
    const c = X.compare(s, ui.cmpA, ui.cmpB, {});
    const pick = (id, v) => `<select id="${id}" aria-label="${id === "budCmpA" ? "חודש ראשון" : "חודש להשוואה"}">${keys.slice().reverse().map(k => `<option value="${k}" ${k === v ? "selected" : ""}>${esc(B.monthName(k))}</option>`).join("")}</select>`;
    const chg = (d, p) => d ? `${d > 0 ? "+" : "−"}${ils(Math.abs(d))}${p === null ? "" : " · " + fmt0.format(Math.abs(Math.round(p))) + "%"}` : "–";
    $("budCmp").innerHTML = `<div class="import-actions"><span>השוואה</span>${pick("budCmpA", ui.cmpA)}<span>מול</span>${pick("budCmpB", ui.cmpB)}</div>
      <table class="table"><thead><tr><th>קטגוריה</th><th>${esc(B.monthName(ui.cmpA))}</th><th>${esc(B.monthName(ui.cmpB))}</th><th>הפרש</th></tr></thead><tbody>
      ${c.rows.map(r => `<tr><td><b>${esc(name(r.id))}</b></td><td class="num">${r.a ? ils(r.a) : "–"}</td><td class="num">${r.b ? ils(r.b) : "–"}</td><td class="num">${chg(r.diff, r.pct)}</td></tr>`).join("")}
      <tr><td><b>סה״כ</b></td><td class="num">${ils(c.total.a)}</td><td class="num">${ils(c.total.b)}</td><td class="num">${chg(c.total.diff, c.total.pct)}</td></tr></tbody></table>`;
  }

  // ---------- cards: what each card took in the month, and the name the user gave it ----------
  function renderCards(s) {
    const cur = current(s);
    const cards = B.cardList(s);
    const by = B.byCard(s.months[cur].rows, s.settings);
    const label = c => s.cardNames?.[c.card] || (c.issuer ? c.issuer + " " : "") + c.card;
    $("budCardsTable").innerHTML = `<thead><tr><th>כרטיס</th><th>שם לכרטיס</th><th>סה״כ החודש</th><th>חיובים</th><th>הוראות קבע</th><th>בחו״ל</th><th>תשלומים שנותרו</th><th>החיוב הגדול</th></tr></thead>
      <tbody>${cards.map(c => { const x = by[c.card]; return `<tr>
        <td><b>${esc(label(c))}</b><br><small>${c.months} חודשים נקלטו</small></td>
        <td><input type="text" maxlength="24" value="${esc(s.cardNames?.[c.card] || "")}" data-card="${esc(c.card)}" aria-label="שם לכרטיס ${esc(c.card)}" /></td>
        <td class="num">${x ? ils(x.total) : "–"}</td>
        <td class="num">${x ? x.n : 0}</td>
        <td class="num">${x ? ils(x.standing) : "–"}</td>
        <td class="num">${x && x.abroad ? ils(x.abroad) : "–"}</td>
        <td class="num">${x && x.inst ? ils(x.inst) : "–"}</td>
        <td>${x && x.largest ? esc(x.largest.name) + " " + ils(x.largest.cents) : "–"}</td>
      </tr>`; }).join("") || `<tr><td colspan="8" class="note">אין כרטיסים שנקלטו.</td></tr>`}</tbody>`;
  }
  function onCardName(e) {
    const el = e.target.closest("input[data-card]");
    if (!el) return;
    const res = B.nameCard(state(), el.dataset.card, el.value);
    save(res.state);
    render();
  }

  // ---------- labels: the categories and their sub-categories, as the user keeps them ----------
  function renderLabels(s) {
    const C = B.catalog(s);
    const cats = C.list;
    const needOpt = sel => B.NEEDS.map(n => `<option value="${esc(n)}" ${n === sel ? "selected" : ""}>${esc(n)}</option>`).join("");
    const toOpt = (self) => '<option value="">להשאיר בלי קטגוריה</option>' + cats.filter(c => c.id !== self).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
    $("budLabelsBody").innerHTML = cats.map((c, i) => `
      <tr>
        <td><input type="text" maxlength="40" value="${esc(c.name)}" data-cat-name="${esc(c.id)}" aria-label="שם הקטגוריה" /></td>
        <td><select data-cat-need="${esc(c.id)}" aria-label="צורך או מותרות">${needOpt(c.need)}</select></td>
        <td>
          ${c.subs.map(x => `<div class="import-actions"><input type="text" maxlength="40" value="${esc(x.name)}" data-sub-name="${esc(c.id)}|${esc(x.id)}" aria-label="שם תת הקטגוריה" /><button type="button" class="btn-ghost" data-act="sub-del" data-id="${esc(c.id)}" data-sub="${esc(x.id)}">מחיקה</button></div>`).join("")}
          <div class="import-actions"><input type="text" maxlength="40" placeholder="תת קטגוריה חדשה" data-sub-new="${esc(c.id)}" aria-label="תת קטגוריה חדשה" /><button type="button" class="btn-ghost" data-act="sub-add" data-id="${esc(c.id)}">הוספה</button></div>
        </td>
        <td>
          <button type="button" class="btn-ghost" data-act="cat-up" data-id="${esc(c.id)}" ${i === 0 ? "disabled" : ""} aria-label="העלאה">↑</button>
          <button type="button" class="btn-ghost" data-act="cat-down" data-id="${esc(c.id)}" ${i === cats.length - 1 ? "disabled" : ""} aria-label="הורדה">↓</button>
          <select data-cat-to="${esc(c.id)}" aria-label="להעביר את החיובים ל">${toOpt(c.id)}</select>
          <button type="button" class="btn-ghost" data-act="cat-del" data-id="${esc(c.id)}">מחיקה</button>
        </td>
      </tr>`).join("") || `<tr><td colspan="4" class="note">אין קטגוריות.</td></tr>`;
  }
  function applyLabel(res) {
    if (res.error) { $("budLabelsMsg").textContent = res.error; return; }
    $("budLabelsMsg").textContent = "";
    if (res.state) save(res.state);
    render();
  }
  function onLabelsChange(e) {
    const el = e.target;
    const s = state();
    if (el.dataset.catName) return applyLabel(B.editCat(s, el.dataset.catName, { name: el.value }));
    if (el.dataset.catNeed) return applyLabel(B.editCat(s, el.dataset.catNeed, { need: el.value }));
    if (el.dataset.subName) { const [c, sub] = el.dataset.subName.split("|"); return applyLabel(B.renameSub(s, c, sub, el.value)); }
  }
  function onLabelsClick(e) {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const s = state();
    const id = b.dataset.id;
    const act = b.dataset.act;
    if (act === "cat-up") return applyLabel(B.moveCat(s, id, -1));
    if (act === "cat-down") return applyLabel(B.moveCat(s, id, 1));
    if (act === "cat-del") {
      const to = b.closest("tr").querySelector("[data-cat-to]").value;
      return applyLabel(B.removeCat(s, id, to || undefined));
    }
    if (act === "sub-add") {
      const input = b.parentElement.querySelector("[data-sub-new]");
      const res = B.addSub(s, id, input.value);
      if (!res.error) input.value = "";
      return applyLabel(res);
    }
    if (act === "sub-del") return applyLabel(B.removeSub(s, id, b.dataset.sub, ""));
  }
  function onNewCat() {
    const input = $("budNewCat");
    const res = B.addCat(state(), input.value);
    if (!res.error) input.value = "";
    applyLabel(res);
  }

  // ---------- conclusions: what the imported months say, in words and in tables ----------
  const DAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  const pctOf = v => fmt0.format(Math.round(v)) + '%';
  function sentence(f) {
    if (f.kind === 'trend') return f.up ? `ההוצאות במגמת עלייה (${pctOf(Math.abs(f.pct))})` : `ההוצאות במגמת ירידה (${pctOf(Math.abs(f.pct))})`;
    if (f.kind === 'flat') return 'ההוצאות יציבות לאורך החודשים';
    if (f.kind === 'recent') return f.last
      ? `החודש האחרון ${f.pct > 0 ? 'גבוה' : 'נמוך'} ב־${pctOf(Math.abs(f.pct))} מהחודש שלפניו`
      : `שלושת החודשים האחרונים ${f.pct > 0 ? 'גבוהים' : 'נמוכים'} ב־${pctOf(Math.abs(f.pct))} מהתקופה שלפניהם`;
    if (f.kind === 'group-up') return `${esc(f.group.name)} עלה ב־${ils(Math.abs(f.group.diff))}`;
    if (f.kind === 'group-down') return `${esc(f.group.name)} ירד ב־${ils(Math.abs(f.group.diff))}`;
    if (f.kind === 'biggest') return `${esc(f.group.name)} הוא הגדול ביותר: ${pctOf(f.group.share)} מההוצאות`;
    if (f.kind === 'lux') return `מותרות הם ${pctOf(f.pct)} מההוצאות`;
    if (f.kind === 'small') return `${f.n} חיובים קטנים עד ₪50 בסך ${ils(f.total)}`;
    if (f.kind === 'standing') return `הוראות קבע הן ${pctOf(f.pct)} מהחיובים`;
    if (f.kind === 'every-month') return `בכל החודשים חוזרים: ${f.shops.map(x => esc(x.name)).join(', ')}`;
    if (f.kind === 'peak') return `${esc(B.monthName(f.month.key))} היה החודש הגבוה (${ils(f.month.total)})`;
    return '';
  }
  function renderInsights(s) {
    const a = X.analyze(s, {}, {});
    const F = X.findings(a);
    const body = a.groups.map(g => `<tr><td><b>${esc(g.name)}</b></td><td class="num">${ils(g.total)}</td><td class="num">${ils(g.avg)}</td><td class="num">${g.share === null ? "–" : pctOf(g.share)}</td><td class="num">${g.months}</td></tr>`).join("");
    $("budInsights").innerHTML = `
      <section class="card"><h2>מסקנות</h2><ul>${F.map(f => `<li>${sentence(f)}</li>`).join("") || `<li class="note">עוד אין מספיק חודשים מלאים למסקנות.</li>`}</ul></section>
      <section class="card table-wrap"><h2>קטגוריות</h2><table class="table"><thead><tr><th>קטגוריה</th><th>סה״כ</th><th>ממוצע לחודש</th><th>אחוז</th><th>חודשים</th></tr></thead><tbody>${body || `<tr><td colspan="5" class="note">אין נתונים.</td></tr>`}</tbody></table></section>
      <section class="card table-wrap"><h2>בתי העסק הגדולים</h2><table class="table"><thead><tr><th>בית עסק</th><th>סה״כ</th><th>חיובים</th><th>חודשים</th><th>ממוצע</th></tr></thead><tbody>${a.shops.slice(0, 10).map(x => `<tr><td>${esc(x.name)}</td><td class="num">${ils(x.total)}</td><td class="num">${x.n}</td><td class="num">${x.months}</td><td class="num">${ils(x.avg)}</td></tr>`).join("") || `<tr><td colspan="5" class="note">אין נתונים.</td></tr>`}</tbody></table></section>
      <section class="card table-wrap"><h2>לפי גודל חיוב</h2><table class="table"><thead><tr><th>גודל</th><th>חיובים</th><th>סה״כ</th></tr></thead><tbody>${a.sizes.map(x => `<tr><td>${esc(x.label)}</td><td class="num">${x.n}</td><td class="num">${ils(x.total)}</td></tr>`).join("")}</tbody></table></section>
      <section class="card table-wrap"><h2>לפי יום בשבוע</h2><table class="table"><thead><tr><th>יום</th><th>חיובים</th><th>סה״כ</th></tr></thead><tbody>${a.weekdays.map((x, d) => `<tr><td>${DAYS[d]}</td><td class="num">${x.n}</td><td class="num">${ils(x.total)}</td></tr>`).join("")}</tbody></table></section>`;
  }

  // What the calculators read from here: the average of the last three whole months, all of it and by category (shekels).
  function averages() {
    const s = state(), all = X.analyze(s, { wholeOnly: false }).series.filter(m => m.total > 0), whole = all.filter(m => m.whole);
    const used = (whole.length ? whole : all).slice(-3), C = B.catalog(s);
    if (!used.length) return null;
    const mean = of => used.reduce((sum, m) => sum + (of(m) || 0), 0) / used.length / 100;
    const ids = [...new Set(used.flatMap(m => Object.keys(m.cat)))].filter(id => C.name(id));
    return { months: used.length, total: mean(m => m.total), cats: ids.map(id => ({ id, name: C.name(id), avg: mean(m => m.cat[id]) })).sort((a, b) => b.avg - a.avg) };
  }
  function render() {
    shown = getCurrency();
    const s = state();
    // No month yet (or an undo took the last one away): the empty card, on every tab.
    const empty = !current(s);
    $('budEmpty').hidden = !empty;
    $('budMain').hidden = empty;
    if (empty) { $('budBody').innerHTML = ''; $('budSummary').innerHTML = ''; return; }
    $('budTabs').querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $('budMonthPanel').hidden = tab !== 'month';
    $('budAllPanel').hidden = tab !== 'charges';
    $('budFixedPanel').hidden = tab !== 'fixed';
    $('budMonthsPanel').hidden = tab !== 'months';
    $('budCardsPanel').hidden = tab !== 'cards';
    $('budLabelsPanel').hidden = tab !== 'labels';
    $('budInsightsPanel').hidden = tab !== 'insights';
    if (tab === 'month') renderMonth(s);
    else if (tab === 'charges') renderAll(s);
    else if (tab === 'months') renderMonthsTab(s);
    else if (tab === 'cards') renderCards(s);
    else if (tab === 'labels') renderLabels(s);
    else if (tab === 'insights') renderInsights(s);
    else renderFixed(s);
  }

  // ---------- writes: one place, always saved ----------
  // A charge's own fields. Category, sub-category, type and need change through the labels (setLabel), which also teach the shop.
  function patchRows(ids, f) {
    const s = state();
    const months2 = {};
    for (const [k, m] of Object.entries(s.months)) months2[k] = { ...m, rows: m.rows.map(r => (ids.has(r.id) ? f(r) : r)) };
    save({ ...s, months: months2 });
  }
  function labelChange(id, field, value, only) {
    const s = state();
    const patch = field === 'cat' ? { cat: value, sub: '' } : { [field]: value };
    const res = B.setLabel(s, id, patch, only);
    if (!res.row) return;
    save(res.state);
  }
  function onSelectChange(e) {
    const el = e.target.closest('select[data-field]');
    if (!el) return;
    labelChange(el.dataset.id, el.dataset.field, el.value, $('budOnly').checked);
    render();
  }
  function onRowAct(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.dataset.id;
    const act = b.dataset.act;
    if (act === 'ok') patchRows(new Set([id]), r => ({ ...r, ok: true }));
    if (act === 'half') patchRows(new Set([id]), r => ({ ...r, share: r.share === 0.5 ? 1 : 0.5 }));
    if (act === 'off') patchRows(new Set([id]), r => ({ ...r, share: r.share === 0 ? 1 : 0 }));
    render();
  }
  function onAllChange(e) {
    const el = e.target;
    if (el.dataset.field) {
      labelChange(el.dataset.id, el.dataset.field, el.value, $('budOnly').checked);
      render();
    } else if (el.dataset.bulk) {
      const ids = new Set(ui.sel);
      const s = state();
      let next = s;
      for (const id of ids) {
        const res = B.setLabel(next, id, el.dataset.bulk === 'cat' ? { cat: el.value, sub: '' } : { type: el.value }, true);
        if (res.row) next = res.state;
      }
      save(next);
      ui.sel.clear();
      render();
    } else if (el.dataset.sel !== undefined) {
      el.checked ? ui.sel.add(el.dataset.sel) : ui.sel.delete(el.dataset.sel);
      render();
    }
  }
  function onAllClick(e) {
    const chip = e.target.closest('[data-status]');
    if (chip && chip.closest('#budChips')) { ui.status = chip.dataset.status; render(); return; }
    const act = e.target.closest('[data-act]');
    if (act && act.dataset.act === 'bulk-clear') { ui.sel.clear(); render(); return; }
    if (e.target.id === 'budAllMore') { ui.limit += 300; render(); return; }
    if (e.target.id === 'budAllAll') {
      const s = state();
      const ids = visibleRows(s).slice(0, ui.limit).map(r => r.id);
      const on = ids.every(id => ui.sel.has(id));
      for (const id of ids) on ? ui.sel.delete(id) : ui.sel.add(id);
      render();
    }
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
    $('budConfirm').disabled = !pending.statements.some(p => !p.skip);
    $('budImport').hidden = false;
  }
  function confirmImport() {
    if (!pending) return;
    let next = state();
    const files = [];
    for (const p of pending.statements) {
      if (p.skip) continue;
      const r = B.addStatement(next, p.s);
      next = r.state;
      files.push({ kind: 'charges', name: p.file, month: p.s.period, card: p.s.card, n: r.rows.length });
    }
    const all = months(next);
    if (all.length) month = all[all.length - 1];
    pending = null;
    save(next);
    onImport(files);
    render();
    renderImport();
  }
  function cancelImport() { pending = null; renderImport(); }

  // The old site's screens of the budget area, in its order (98-area-shell.js). The tab bar tells the app, which keeps
  // the menu and the address in step.
  const VIEWS = ['month', 'charges', 'fixed', 'months', 'cards', 'insights', 'labels'];
  let onTab = v => setView(v);
  function setView(v) { tab = VIEWS.includes(v) ? v : 'month'; render(); }
  function bind(opts = {}) {
    if (opts.onTab) onTab = opts.onTab;
    $('budTabs').addEventListener('click', e => {
      const b = e.target.closest('[data-tab]');
      if (b) onTab(b.dataset.tab);
    });
    $('budBody').addEventListener('change', onSelectChange);
    $('budMonth').addEventListener('change', e => { month = e.target.value; render(); });
    $('budOnly').addEventListener('change', () => {});
    $('budPick').addEventListener('click', () => $('budFile').click());
    $('budFile').addEventListener('change', onFiles);
    $('budUndo').addEventListener('click', undo);
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ' && !$('budgetsView').hidden && !$('budMain').hidden && !e.target.closest?.('input, textarea, select')) { e.preventDefault(); undo(); }
    });
    $('budConfirm').addEventListener('click', confirmImport);
    $('budCancel').addEventListener('click', cancelImport);
    $('budAllBody').addEventListener('change', onAllChange);
    $('budAllBody').addEventListener('click', onRowAct);
    $('budAllPanel').addEventListener('click', onAllClick);
    $('budAllPanel').addEventListener('change', e => {
      if (e.target.id === 'budFrom') { ui.from = e.target.value; ui.limit = 300; render(); }
      else if (e.target.id === 'budTo') { ui.to = e.target.value; ui.limit = 300; render(); }
      else if (e.target.id === 'budAllCat') { ui.cat = e.target.value; ui.limit = 300; render(); }
    });
    $('budAllSearch').addEventListener('input', e => { ui.q = e.target.value; ui.limit = 300; render(); });
    $('budAllBulk').addEventListener('change', onAllChange);
    $('budCardsPanel').addEventListener('change', onCardName);
    $('budLabelsPanel').addEventListener('change', onLabelsChange);
    $('budLabelsPanel').addEventListener('click', onLabelsClick);
    $('budNewCatBtn').addEventListener('click', onNewCat);
    $('budMonthsPanel').addEventListener('click', e => {
      const b = e.target.closest('[data-open-month]');
      if (b) { month = b.dataset.openMonth; onTab('month'); }
    });
    $('budMonthsPanel').addEventListener('change', e => {
      if (e.target.id === 'budCmpA') ui.cmpA = e.target.value;
      if (e.target.id === 'budCmpB') ui.cmpB = e.target.value;
      render();
    });
  }

  // From the quick search: the charges, filtered by this text.
  function find(text) { ui.q = text; ui.limit = 300; $('budAllSearch').value = text; onTab('charges'); }
  return { render, bind, averages, find, undo, canUndo: () => history.length > 0, hasData: () => months(state()).length > 0, setView, view: () => tab };
}

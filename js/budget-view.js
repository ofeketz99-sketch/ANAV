// The budget screen: import card statements, see a month as in the Excel, look at every charge, label each one.
// All numbers come from BudgetEngine, parsing from BudgetImport. This file only reads the form, shows results and saves.
import { BudgetEngine as B } from './budget-engine.js';
import { BudgetImport as I } from './budget-import.js';
import { mapForm, bindMaps } from './map-columns.js';
import { openImport, fold, count, fileName } from './import-window.js';
import { BudgetInsights as X } from './budget-insights.js';
import { signOf } from './money.js';
import { HomeData } from './home-data.js';
import { createLabels, LABEL_PAGES } from './budget-labels.js';
import { openQuick, waits } from './budget-quick.js';
import { budgetSheets } from './budget-export.js';
import { ask, tell } from './ask.js';
import { openSheet } from './sheet.js';
import { bindMenu } from './more-menu.js';
import * as N from './income.js';
import * as Q from './quick-expense.js';
import { createQuick } from './quick-view.js';
import { isLite } from './lite.js';
import { createIncomeView } from './income-view.js';
import { createBoards } from './boards-view.js';
import { ChartData } from './chart-data.js';
import { drawResult, dayLabel } from './charts.js';
import { budgetDatasets, catTones, budgetRanges, periodText, budgetBoard, PACE, SPLIT, STACK } from './budget-charts.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmt0 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// The charges are in shekels; they are shown in the currency chosen in the settings, at today's rate.
let shown = { cur: 'ILS', rate: 1 };
const ils = c => (c < 0 ? '−' : '') + signOf(shown.cur) + fmt0.format(Math.abs(Math.round(c / shown.rate / 100)));
const ils2 = c => (c < 0 ? '−' : '') + signOf(shown.cur) + fmt2.format(Math.abs(c) / shown.rate / 100);
// The kind of a charge as it is written: what is kept has no quotation mark.
const typeName = t => (t === 'חדפ' ? 'חד״פ' : t);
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
const ODD = .12;   // how far from its average a month has to be to stand out in the table
const PAGE = 60;   // rows of the long list drawn at first; the rest come as it is scrolled
const CHIPS = ['all', 'wait', 'nocat', 'review', 'done', 'off'];

// Sorting a table of charges by a column: [column, 1 or -1]. What is empty stays last both ways, and equal ones by date.
export function sortCharges(rows, [key, dir], C, dims = []) {
  const dim = key.startsWith('tag:') && dims.find(d => 'tag:' + d.id === key);
  const of = dim ? r => dim.values.find(v => v.id === r.tags?.[dim.id])?.name || '' : {
    date: r => r.date, name: r => r.name, card: r => r.card, amt: r => (r.share === 0 ? r.cents : B.mine(r)), type: r => r.type || '', need: r => r.need || '',
    cat: r => (r.cat ? C.name(r.cat) || '' : ''), sub: r => (r.sub ? C.subName(r.cat, r.sub) || '' : ''), state: r => (r.share === 0 ? 4 : r.ok ? 3 : r.cat ? 2 : 1),
  }[key];
  if (!of) return rows;
  return rows.slice().sort((a, b) => {
    const x = of(a), y = of(b);
    if (x === '' || y === '') { if (x !== y) return x === '' ? 1 : -1; } else {
      const d = typeof x === 'number' ? x - y : x.localeCompare(y, 'he');
      if (d) return d * dir;
    }
    return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
  });
}

// The budget lives in the app's store under `budget`, so the same backup file keeps it.
export const BUDGET_VIEWS = ['month', 'charts', 'charges', 'fixed', 'months', 'cards', 'insights', 'labels', 'income'];
/** Screens that became a part of another one: their addresses still open that part. */
export const BUDGET_PART = { charts: 'months', insights: 'months', cards: 'labels' };
const TITLE = { month: 'החודש', income: 'הכנסות', charges: 'כל החיובים', fixed: 'התחייבויות', months: 'מגמות', labels: 'כרטיסים וקטגוריות' };
const SUB = {
  month: 'כמה חויב החודש, על מה, ומה עוד מחכה לסיווג.', income: 'מה נכנס בכל חודש, ומה נשאר אחרי החיובים.', charges: 'חיפוש, סינון וסיווג של כל החיובים מכל הכרטיסים.',
  fixed: 'הוראות קבע, חיובים שחוזרים ותשלומים שכבר התחייבת להם.', months: 'איך ההוצאות משתנות מחודש לחודש, ובאיזו קטגוריה.', labels: 'שמות הכרטיסים, הקטגוריות, היעדים והתגיות.',
};
export function createBudgetView({ onDone = () => {}, getStore, setStore, persist, getCurrency = () => ({ cur: 'ILS', rate: 1 }), onImport = () => {}, onHistory = () => {}, quickPlan = () => ({}), onQuick = () => {}, onFresh = () => {}, incomePlan = { state: () => ({ value: null }) } }) {
  const state = () => B.normalize(getStore().budget || null);
  // Undo: every save keeps the state before it (40 steps); the button in the top bar and Ctrl+Z step back one.
  const history = [];
  const step = () => { const { budget = null, incomes = null } = getStore(); history.push({ budget, incomes }); if (history.length > 40) history.shift(); };
  const save = next => {
    step();
    setStore({ ...getStore(), budget: next });
    persist();
    onHistory();
    live.sync();
  };
  // The incomes are a part of their own beside the budget (income.js), with the same undo.
  const incomes = () => N.normalize(getStore().incomes);
  const saveIncomes = next => { step(); setStore({ ...getStore(), incomes: next }); persist(); onHistory(); };
  function undo() {
    if (!history.length) return;
    const prev = history.pop(), had = state().months, { incomes: gone, ...rest } = getStore();
    setStore({ ...rest, budget: prev.budget, ...(prev.incomes ? { incomes: prev.incomes } : {}) });
    persist();
    onHistory();
    // A month that comes back is the one shown.
    month = Object.keys(state().months).find(k => !had[k]) || month;
    say('');
    render();
    live.sync();
    quick?.undone();
  }
  let quick = null; // the window of quick classification, while it is open
  // The month and the card that were chosen last (the old site kept them under anav.budget.ui.v1).
  const kept = getStore().budgetUi || (() => { try { return JSON.parse(localStorage.getItem('anav.budget.ui.v1') || 'null'); } catch (_) { return null; } })() || {};
  let month = B.isMonth(kept.month) ? kept.month : '';
  let card = typeof kept.card === 'string' ? kept.card : '';
  // The column each table is sorted by, or none: the order it always had.
  const sortOf = v => (Array.isArray(v) && typeof v[0] === 'string' && Math.abs(v[1]) === 1 ? [v[0], v[1]] : null);
  const sorts = { budBody: sortOf(kept.sort), budAllBody: sortOf(kept.sortAll) };
  function remember() {
    const u = getStore().budgetUi || {};
    const next = { ...u, month, card, sort: sorts.budBody || undefined, sortAll: sorts.budAllBody || undefined };
    if (JSON.stringify(u) === JSON.stringify(next)) return;
    setStore({ ...getStore(), budgetUi: next });
    persist();
  }
  // The expenses written down when they happen (quick-view.js): the panel of the top bar, and the month as it goes.
  const live = createQuick({ state, save, plan: quickPlan, money: c => ils(c), money2: c => ils2(c), today: () => today(), added: onQuick,
    show: k => { month = k; onTab('month'); }, refresh: x => { if (x) month = x.date.slice(0, 7); render(); onFresh(); } });
  const thisMonth = () => new Date().toLocaleDateString('sv').slice(0, 7);
  if (B.normalize(getStore().budget || null).quick.some(e => e.date.slice(0, 7) === thisMonth())) month = thisMonth();   // what is followed now comes first
  let labPage = 'cats';
  let tab = 'month';
  let pending = null; // the import preview, until the user confirms or cancels it
  const ui = { status: 'all', from: '', to: '', cat: '', q: '', limit: PAGE, sel: new Set(), cmpA: '', cmpB: '' };

  const months = s => Object.keys(s.months).sort();
  // The month on screen: the chosen one, else the newest one that exists.
  const current = s => {
    const all = months(s);
    if (!all.length) return '';
    return all.includes(month) ? month : all[all.length - 1];
  };
  // The month of "החודש" may be one without a statement: the present one, or one that something was written in.
  const monthList = s => [...new Set([...months(s), ...(s.quick.length || months(s).length ? [thisMonth()] : []), ...s.quick.map(e => e.date.slice(0, 7))])].sort();
  const monthShown = s => (monthList(s).includes(month) ? month : current(s) || monthList(s).at(-1) || '');
  const catOpts = (C, sel, first) => (first !== undefined ? `<option value="">${first}</option>` : '') +
    C.list.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const subOpts = (C, cat, sel) => {
    const c = C.get(cat);
    const subs = c ? c.subs : [];
    return '<option value="">בלי תת קטגוריה</option>' + subs.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.name.replace('\\', '/'))}</option>`).join('');
  };
  const typeOpts = sel => ['', ...B.TYPES].map(t => `<option value="${esc(t)}" ${t === (sel || '') ? 'selected' : ''}>${t ? esc(typeName(t)) : 'בחירה'}</option>`).join('');
  const needOpts = sel => ['', ...B.NEEDS].map(t => `<option value="${esc(t)}" ${t === (sel || '') ? 'selected' : ''}>${t ? esc(t) : 'בחירה'}</option>`).join('');
  const catOf = (C, r) => (r.cat ? (C.name(r.cat) || NOCAT) : NOCAT);
  const badge = r => {
    if (r.share === 0) return '<span class="note">לא נכלל</span>';
    if (!r.cat) return '<span class="note">בלי קטגוריה</span>';
    if (!r.ok) return '<span class="note">לאישור</span>';
    return '<span>מאושר</span>';
  };
  const mineOf = r => B.mine(r);
  const cardName = (s, c) => { const x = B.cardList(s).find(y => y.card === c); return s.cardNames?.[c] || (x?.issuer ? x.issuer + ' ' : '') + c; };
  // The months as the chosen card sees them. Edits always go to the whole state.
  const seen = s => ({ ...s, months: B.onlyCard(s.months, card) });
  // The user's own classifications: a column for each, in both tables of charges.
  const tagName = (d, r) => d.values.find(v => v.id === r.tags?.[d.id])?.name || '';
  const tagCells = (s, r) => s.dims.map(d => `<td><select aria-label="${esc(d.name)} של ${esc(r.name)}" data-id="${esc(r.id)}" data-tag="${esc(d.id)}"><option value="">–</option>${d.values.map(v => `<option value="${esc(v.id)}"${v.id === r.tags?.[d.id] ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select></td>`).join('');
  function tagHeads(s, body, at) {
    const row = $(body).closest('table').tHead.rows[0];
    row.querySelectorAll('[data-dim-head]').forEach(x => x.remove());
    for (const d of s.dims) { const th = document.createElement('th'); th.dataset.dimHead = ''; th.dataset.key = 'tag:' + d.id; th.textContent = d.name; at === undefined ? row.append(th) : row.insertBefore(th, row.cells[at + s.dims.indexOf(d)]); }
    for (const th of row.querySelectorAll('[data-key]')) {
      const on = sorts[body]?.[0] === th.dataset.key;
      if (!th.firstElementChild) th.innerHTML = `<button type="button" class="sort-btn" title="מיון לפי העמודה">${esc(th.textContent)}</button>`;
      th.setAttribute('aria-sort', on ? (sorts[body][1] > 0 ? 'ascending' : 'descending') : 'none');
    }
  }
  function onSort(e) {
    const th = e.target.closest('.sort-btn')?.closest('th');
    if (!th) return false;
    const body = th.closest('table').tBodies[0].id, key = th.dataset.key, was = sorts[body];
    // The first press: the largest sums and the newest charges first, texts by the alphabet. Another press turns it round.
    sorts[body] = was?.[0] === key ? [key, -was[1]] : [key, key === 'amt' || key === 'date' ? -1 : 1];
    render();
    $(body).closest('table').tHead.querySelector(`[data-key="${CSS.escape(key)}"] button`)?.focus({ preventScroll: true });
    return true;
  }
  function renderCardPick(s) {
    const list = B.cardList(s);
    if (card && !list.some(c => c.card === card)) card = '';
    $('budCardPick').hidden = list.length < 2 || !['month', 'charts', 'charges', 'fixed', 'months'].includes(tab);
    $('budCard').innerHTML = '<option value="">כל הכרטיסים</option>' + list.map(c => `<option value="${esc(c.card)}"${c.card === card ? ' selected' : ''}>${esc(cardName(s, c.card))}</option>`).join('');
  }
  // ---------- charts: a board of the budget's own, and a few that stand at the top of other screens ----------
  const hasGoals = s => Object.values(s.targets || {}).some(v => v > 0);
  const chartData = (more = {}) => budgetDatasets(seen(state()), { shown, whole: !card, tones: catTones(state()), ...more });
  const openCharges = { says: 'לחיצה על שורה מציגה את כל החיובים של בית העסק.', go: r => find(r.name) };
  const boards = typeof document === 'undefined' ? null : createBoards({   // the tests have no page
    root: 'budChartsPanel', get: () => getStore().budgetBoards, set: d => { setStore({ ...getStore(), budgetBoards: d }); persist(); },
    ready: () => budgetBoard(hasGoals(state())), ranges: () => budgetRanges(months(state())), span: range => periodText(months(seen(state())), range), datasets: range => chartData({ range }),
    hasData: () => true, open: { charges: openCharges, shops: openCharges }, first: { dataset: 'charges', x: 'month', grain: 'month', metrics: [{ field: 'amount', agg: 'sum' }], type: 'bar' },
  });
  const strips = {};
  function strip(id, cfgs, D, height, span = '') {
    const el = $(id);
    strips[id] = { cfgs, D };
    el.innerHTML = cfgs.map((c, i) => `<section class="card widget${cfgs.length === 1 ? ' is-l' : ''}" data-strip="${i}"><header><h2>${esc(c.title)}</h2>${span ? `<span class="span-text">${esc(span)}</span>` : ''}</header><div class="widget-body"></div></section>`).join('');
    cfgs.forEach((c, i) => { const box = el.children[i].lastElementChild; box.innerHTML = drawResult(ChartData.compute(c, D, {}), c, box.clientWidth, height); });
  }
  function onStrip(e) {
    const hit = e.target.closest('[data-ids]');
    if (!hit || (e.type === 'keydown' && !['Enter', ' '].includes(e.key))) return;
    e.preventDefault();
    const { cfgs, D } = strips[e.currentTarget.id];
    boards.records(cfgs[hit.closest('[data-strip]').dataset.strip], hit.dataset.ids.split(','), D);
  }
  // What was imported, month by month and card by card, and what is still missing.
  function renderHave(s) {
    const cov = B.coverage(s, today()), day = dayLabel;
    const where = x => esc(B.monthName(x.month)) + (cov.cards.length > 1 ? ` (${esc(cardName(s, x.card))})` : '');
    $('budHave').hidden = !cov.months.length;
    if (!cov.months.length) return;
    const miss = cov.missing, soft = cov.cards.flatMap(c => cov.months.filter(k => c.cells[k].state === 'partial').map(k => ({ card: c.card, month: k })));
    const say = l => l.slice(0, 4).map(where).join(', ') + (l.length > 4 ? ` ועוד ${l.length - 4}` : '');
    $('budHaveSum').innerHTML = miss.length ? `<b>${miss.length === 1 ? 'חסר דף חיוב' : `חסרים ${miss.length} דפי חיוב`}</b><span class="have-which">: ${say(miss)}</span>` : soft.length ? `<b>לא סופי</b><span class="have-which">: ${say(soft)}. כדאי לייבא שוב</span>` : 'כל דפי החיוב נקלטו';
    if (miss.length) $('budHaveSum').innerHTML += ' <button type="button" class="link-btn" data-manual-first>הזנת סכום</button>';
    $('budHave').classList.toggle('is-missing', miss.length > 0);
    $('budHaveSum').title = miss.length ? say(miss) : soft.length ? `${say(soft)}. כדאי לייבא שוב` : '';
    const hand = (k, c, x) => `<td class="num"><button type="button" class="link-btn${x.manual ? '' : ' is-loss'}" data-manual="${k}|${esc(c.card)}" title="${x.manual ? 'שינוי הסכום שהוזן' : 'הזנת הסכום שחויב, גם 0'}">${x.manual ? ils(x.total) : 'חסר · הזנה'}</button>${x.manual ? '<small class="cell-note">הוזן ידנית</small>' : ''}</td>`;
    const cell = (x, k, c) => (x.manual || x.state === 'missing' ? hand(k, c, x) : x.state === 'final' ? `<td class="num" title="${x.chargeDate ? 'חיוב ' + day(x.chargeDate) : ''}">${ils(x.total)}</td>` : x.state === 'partial' ? `<td class="num" title="${x.asOf ? 'נכון ל־' + day(x.asOf) : ''}">${ils(x.total)}<small class="cell-note">לא סופי</small></td>` : '<td>–</td>');
    $('budHaveTable').innerHTML = `<thead><tr><th>חודש הקניות</th>${cov.cards.map(c => `<th>${esc(cardName(s, c.card))}</th>`).join('')}</tr></thead><tbody>${cov.months.slice().reverse().map(k => `<tr><td><b>${esc(B.monthName(k))}</b></td>${cov.cards.map(c => cell(c.cells[k], k, c)).join('')}</tr>`).join('')}</tbody>`;
  }
  // The sum of a month whose statement is missing. Saved like any change, so it can be undone; a file read later replaces it.
  function askManual(k, c) {
    const s = state(), x = B.coverage(s, today()).cards.find(y => y.card === c)?.cells[k], more = B.coverage(s, today()).missing.length;
    if (!x || (x.state !== 'missing' && !x.manual)) return;
    const sheet = openSheet({ title: `כמה חויב ב${B.monthName(k)}?`, sub: `${cardName(s, c)}. במקום דף חיוב שחסר. אם תייבא אחר כך את הדף, הוא יחליף את הסכום.`, html: `<form><label>סכום החיוב (₪)<input name="sum" type="number" step="0.01" inputmode="decimal" dir="ltr" required value="${x.manual ? x.total / 100 : 0}" /></label><div class="form-actions"><button type="submit" class="btn-primary">שמירה</button>${x.manual ? '<button type="button" class="btn-ghost" data-clear>ביטול ההזנה</button>' : more > 1 ? '<button type="button" class="btn-ghost is-strong" data-next>שמירה ולחודש החסר הבא</button>' : ''}</div></form>` });
    const form = sheet.body.querySelector('form'), input = form.elements.sum;
    const put = cents => { save(B.setManual(state(), k, c, cents)); render(); sheet.close(); say(cents === null ? 'ההזנה בוטלה.' : `${B.monthName(k)}: נרשם חיוב של ${ils(cents)}.`); };
    const sum = () => (input.reportValidity() ? Math.round(Number(input.value) * 100) : null);
    input.select();
    form.addEventListener('submit', e => { e.preventDefault(); const v = sum(); if (v !== null) put(v); });
    form.addEventListener('click', e => {
      if (e.target.closest('[data-clear]')) put(null);
      if (e.target.closest('[data-next]')) { const v = sum(); if (v === null) return; put(v); const n = B.coverage(state(), today()).missing[0]; if (n) askManual(n.month, n.card); }
    });
  }
  // The monthly target of each category, against what was spent (every card), and where the month is heading.
  function renderGoals(s, cur) {
    const box = $('budGoals'), last = months(s).at(-1);
    box.hidden = !s.months[cur] || !Object.keys(s.targets || {}).length;
    if (box.hidden) { box.innerHTML = ''; return; }
    const now = today(), [y, m] = cur.split('-').map(Number), pace = now.slice(0, 7) === cur ? Number(now.slice(8)) / new Date(y, m, 0).getDate() : null;
    const list = B.targetReport(s, B.summary(s.months[cur].rows, s.settings), pace), over = list.filter(g => g.over).length;
    const ahead = cur === last ? HomeData.budget(s, now)?.catForecast || {} : {};
    box.innerHTML = `<div class="card-head"><h2>יעדים לחודש${card ? ', כל הכרטיסים' : ''}</h2><span class="sub">${over ? (over === 1 ? 'קטגוריה אחת מעל היעד' : over + ' קטגוריות מעל היעד') : 'הכול בתוך היעד'}</span></div><div class="goals">${list.map(g => `<div class="goal${g.over ? ' is-over' : ''}"><span><b>${esc(g.name)}</b><span class="num">${ils(g.spent)} מתוך ${ils(g.target)}</span></span><i style="--w:${Math.min(100, g.pct).toFixed(1)}%"></i><small>${g.over ? 'מעל היעד ב־' + ils(-g.left) : 'נשאר ' + ils(g.left) + (g.ahead ? ' · מהר מהקצב של החודש' : '')}${ahead[g.id] !== undefined ? ' · צפי לסוף החודש ' + ils(ahead[g.id]) : ''}</small></div>`).join('')}</div>`;
  }

  // ---------- month view ----------
  function renderMonths(s, cur) {
    const all = monthList(s);
    $('budMonth').innerHTML = all.map(k => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(B.monthName(k))}${s.months[k] ? '' : ', בזמן אמת'}</option>`).join('');
    $('budMonth').disabled = !all.length;
  }
  function renderSummary(s, rows, cur) {
    const t = B.summary(rows, s.settings);
    const need = Object.entries(t.need).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="amt"><small>${esc(k)}</small>${ils(v)}</span>`).join('');
    const kpi = (label, value) => `<article class="card kpi"><span class="kpi-label">${label}</span><strong class="kpi-value">${value}</strong></article>`;
    $('budSummary').innerHTML =
      kpi(s.quick.length ? 'סך דפי החיוב' : 'סך החודש', ils(t.total)) + incomeCard(cur, kpi) + kpi('חיובים', t.n) + kpi('ממתינים לסיווג', t.review) + kpi('לפי צורך', need ? `<span class="kpi-pairs">${need}</span>` : '–');
  }
  // What was charged in each month on every card, and whether that is all of it. Read once for each drawing.
  let spentBy = null;
  function spent(k) {
    if (!spentBy) {
      const s = state(), cov = B.coverage(s, today()), now = today().slice(0, 7);
      spentBy = new Map(months(s).map(m => [m, { cents: B.summary(s.months[m].rows, s.settings).total, whole: m < now && cov.cards.every(c => !['missing', 'partial'].includes(c.cells[m]?.state)) }]));
    }
    return spentBy.get(k) || null;
  }
  // The income of the month beside its charges: what is left, or a way to write it. Always of every card.
  function incomeCard(cur, kpi) {
    const d = incomes(), total = N.monthOf(d, cur).total, s = spent(cur), left = N.leftOf(total, s?.cents);
    if (d.newer) return '';
    if (total === null) return kpi('הכנסה בחודש', '<button type="button" class="link-btn inc-missing" data-income>חסר · הזנה</button>');
    return kpi(`נשאר${s && !s.whole ? ' בינתיים' : ''} מהכנסה של ${ils(total)}${card ? ', כל הכרטיסים' : ''}`, `<button type="button" class="link-btn${left < 0 ? ' is-loss' : ''}" data-income title="למסך ההכנסות">${ils(left)}</button>`);
  }
  const income = createIncomeView({
    get: () => getStore().incomes, set: saveIncomes, spent, first: () => months(state())[0], money: c => ils(c), monthName: B.monthName, today: () => today(), plan: incomePlan, refresh: () => render(),
  });
  function renderRows(s, rows) {
    const C = B.catalog(s);
    $('budBody').innerHTML = rows.map(r => `
      <tr class="${r.ok ? '' : 'is-review'}">
        <td data-cell="${esc(r.date)}">${esc(dayMonth(r.date))}</td>
        <td>${esc(r.name)}</td>
        <td>${esc(r.card)}</td>
        <td class="num">${ils(r.cents)}</td>
        <td><select aria-label="קטגוריה של ${esc(r.name)}" data-id="${esc(r.id)}" data-field="cat">${catOpts(C, r.cat, r.cat ? undefined : 'בחירה')}</select></td>
        <td><select aria-label="תת קטגוריה של ${esc(r.name)}" data-id="${esc(r.id)}" data-field="sub">${subOpts(C, r.cat, r.sub)}</select></td>
        <td>${esc(r.need || '')}</td>
        <td><select aria-label="שוטף או חד״פ של ${esc(r.name)}" data-id="${esc(r.id)}" data-field="type">${typeOpts(r.type)}</select></td>${tagCells(s, r)}
      </tr>`).join('') || `<tr><td colspan="${8 + s.dims.length}" class="sub">אין חיובים בחודש הזה בכרטיס שנבחר.</td></tr>`;
  }
  function renderMonth(s) {
    const cur = monthShown(s), read = !!s.months[cur];
    renderMonths(s, cur);
    month = cur;
    const rows = seen(s).months[cur]?.rows || [];
    live.render(cur);
    for (const id of ['budSummary', 'budMonthCharts', 'budMonthTable']) $(id).hidden = !read;
    $('budOnly').closest('label').hidden = !read;
    quickButton('budQuick', rows);
    if (read) renderSummary(s, rows, cur);
    renderGoals(s, cur);
    // One chart of this month alone, and one of it beside the two before it.
    strip('budMonthCharts', rows.length ? [SPLIT, { ...PACE, dataset: 'pace' }] : [], { charges: budgetDatasets({ ...s, months: { [cur]: { rows } } }, { shown, tones: catTones(s) }).charges, pace: chartData({ last: cur }).charges }, 240);
    tagHeads(s, 'budBody');
    renderRows(s, sorts.budBody ? sortCharges(rows, sorts.budBody, B.catalog(s), s.dims) : rows.slice().sort(newest));
  }
  function quickButton(id, rows) {
    const n = rows.filter(waits).length;
    $(id).hidden = !n;
    $(id).textContent = 'סיווג מהיר, ' + n;
  }
  const newest = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  function startQuick(rows) {
    const ids = rows.filter(waits).map(r => r.id);
    if (!ids.length) return;
    quick = openQuick(ids, { state, save, money: ils2, cardName, patch: (id, f) => patchRows(new Set([id]), f), closed: text => { quick = null; render(); say(text); } });
  }
  async function deleteMonth() {
    const s = state(), k = monthShown(s), n = s.months[k].rows.length, all = B.cardList(s).length > 1 ? ', של כל הכרטיסים' : '';
    if (!await ask(`למחוק את ${B.monthName(k)}? יימחקו ${n === 1 ? 'חיוב אחד' : n + ' חיובים'}${all}. הסיווגים שנלמדו נשארים. אפשר לחזור אחורה בכפתור הביטול.`, { yes: 'מחיקה', danger: true })) return;
    const { [k]: gone, ...rest } = state().months;
    ui.sel.clear();
    save({ ...state(), months: rest });
    render();
    say(`${B.monthName(k)} נמחק.`);
  }
  // ---------- all charges ----------
  function allRows(s) {
    const out = [];
    for (const k of months(s)) {
      if (ui.from && k < ui.from) continue;
      if (ui.to && k > ui.to) continue;
      for (const r of s.months[k].rows) if (!card || r.card === card) out.push({ ...r, _month: k });
    }
    return out;
  }
  function visibleRows(s) {
    const C = B.catalog(s);
    const q = ui.q.trim().toUpperCase();
    const list = allRows(s)
      .filter(r => STATUS[ui.status][1](r))
      .filter(r => !ui.cat || (ui.cat === NOCAT ? !r.cat : r.cat === ui.cat))
      .filter(r => !q || (r.name + ' ' + catOf(C, r) + ' ' + (r.sub ? C.subName(r.cat, r.sub) : '') + ' ' + s.dims.map(d => tagName(d, r)).join(' ')).toUpperCase().includes(q));
    return sorts.budAllBody ? sortCharges(list, sorts.budAllBody, C, s.dims) : list.sort((a, b) => newest(a, b) || mineOf(b) - mineOf(a));
  }
  function renderAll(s) {
    const C = B.catalog(s);
    const keys = months(s);
    const all = allRows(s);
    const count = k => all.filter(STATUS[k][1]).length;
    const list = visibleRows(s);
    quickButton('budAllQuick', all);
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
    $('budAllTotal').hidden = !!ui.sel.size;   // in the same line, so that choosing a charge does not move the table
    $('budAllBulk').innerHTML = `<b>נבחרו ${ui.sel.size}</b> <select data-bulk="cat" aria-label="קטגוריה לנבחרים">${catOpts(C, '', 'קטגוריה')}</select> <select data-bulk="type" aria-label="שוטף או חד״פ לנבחרים">${typeOpts('')}</select> ${s.dims.map(d => `<select data-bulk-tag="${esc(d.id)}" aria-label="${esc(d.name)} לנבחרים"><option value="">${esc(d.name)}</option>${d.values.map(v => `<option value="${esc(v.id)}">${esc(v.name)}</option>`).join('')}<option value="-">בלי ערך</option></select>`).join('')} <button type="button" class="btn-ghost" data-act="bulk-clear">ביטול הבחירה</button>`;
    tagHeads(s, 'budAllBody', 8);
    $('budAllBody').innerHTML = page.map(r => allRow(s, C, r)).join('') || `<tr><td colspan="${10 + s.dims.length}" class="sub">${ui.status === 'wait' ? 'אין חיובים שמחכים לסיווג או לאישור.' : 'אין חיובים שמתאימים לסינון.'}</td></tr>`;
    moreLeft(list.length - page.length);
  }
  const moreLeft = n => { $('budAllMore').hidden = n <= 0; $('budAllMore').textContent = `עוד ${Math.max(0, n)} חיובים`; };
  // The next part of the list is added under what is there, so nothing that was drawn is drawn again.
  function showMore(count = 150) {
    const s = state(), C = B.catalog(s), list = visibleRows(s), from = ui.limit;
    if (list.length <= from) { moreLeft(0); return; }
    ui.limit += count;
    $('budAllBody').insertAdjacentHTML('beforeend', list.slice(from, ui.limit).map(r => allRow(s, C, r)).join(''));
    moreLeft(list.length - ui.limit);
  }
  const allRow = (s, C, r) => `
      <tr data-id="${esc(r.id)}" class="${r.share === 0 ? 'is-off' : ''}">
        <td><input type="checkbox" data-sel="${esc(r.id)}" aria-label="בחירת ${esc(r.name)}" ${ui.sel.has(r.id) ? 'checked' : ''} /></td>
        <td data-cell="${esc(r.date)}|${esc(B.monthName(r._month))}">${esc(dayLabel(r.date))}<small>${esc(B.monthName(r._month))}</small></td>
        <td>${esc(r.name)}</td>
        <td class="num">${r.share === 0 ? ils2(r.cents) : ils2(mineOf(r))}</td>
        <td><select aria-label="שוטף או חד״פ" data-id="${esc(r.id)}" data-field="type">${typeOpts(r.type)}</select></td>
        <td><select aria-label="מותרות או צורך" data-id="${esc(r.id)}" data-field="need">${needOpts(r.need)}</select></td>
        <td><select aria-label="קטגוריה" data-id="${esc(r.id)}" data-field="cat">${catOpts(C, r.cat, r.cat ? undefined : 'בחירה')}</select></td>
        <td>${r.cat && C.get(r.cat)?.subs.length ? `<select aria-label="תת קטגוריה" data-id="${esc(r.id)}" data-field="sub">${subOpts(C, r.cat, r.sub)}</select>` : ''}</td>
        ${tagCells(s, r)}<td>${badge(r)}</td>
        <td class="bud-tools">
          ${r.ok || !r.cat || r.share === 0 ? '' : `<button type="button" data-act="ok" data-id="${esc(r.id)}" title="אישור ההצעה" aria-label="אישור ההצעה">✓</button>`}
          <button type="button" data-act="half" data-id="${esc(r.id)}" aria-pressed="${r.share === 0.5}" title="רק חצי מהסכום שלי" aria-label="רק חצי מהסכום שלי">½</button>
          <button type="button" data-act="off" data-id="${esc(r.id)}" aria-pressed="${r.share === 0}" title="לא לכלול בסיכום" aria-label="לא לכלול בסיכום">✕</button>
        </td>
      </tr>`;

  // ---------- fixed charges: standing orders, repeats every month without one, and instalments ----------
  function renderFixed(all) {
    const cur = current(all), s = seen(all);
    const money = c => ils2(c);
    const list = B.recurring(s.months, cur, B.catalog(s));
    const rep = B.repeats(s.months, cur);
    const inst = B.installments(s.months[cur]?.rows || []);
    const keys = months(s);
    $('budStanding').innerHTML = list.map(f => `<tr><td><b>${esc(f.name)}</b>${f.missing ? '<br><small>לא הופיע בחודש הזה</small>' : ''}</td><td>${money(f.last.cents)}</td><td>${f.change ? (f.change > 0 ? 'עלה ' : 'ירד ') + money(Math.abs(f.change)) : '–'}</td><td class="is-one">${f.months} מתוך ${keys.length}</td></tr>`).join('') || '<tr><td colspan="4" class="note">אין הוראות קבע או מינויים בקבצים שנקלטו.</td></tr>';
    $('budRepeats').innerHTML = rep.map(f => `<tr><td><b>${esc(f.name)}</b>${f.missing ? '<br><small>לא הופיע בחודש הזה</small>' : ''}</td><td>${money(f.last.cents)}</td><td>${money(f.avg)}</td><td>${f.change ? (f.change > 0 ? 'עלה ' : 'ירד ') + money(Math.abs(f.change)) : '–'}</td><td class="is-one">${f.months} מתוך ${f.of}</td></tr>`).join('') || '<tr><td colspan="5" class="note">אין חיובים שחוזרים בלי הוראת קבע.</td></tr>';
    $('budInst').innerHTML = inst.map(x => `<tr><td><b>${esc(x.row.name)}</b><br><small>תשלום ${x.row.inst.n} מתוך ${x.row.inst.of}</small></td><td>${money(x.row.cents)}</td><td>${x.left}</td><td>${ils(x.rest)}</td></tr>`).join('') || '<tr><td colspan="4" class="note">אין תשלומים בחודש הזה.</td></tr>';
    $('budInstTitle').textContent = 'עסקאות בתשלומים, ' + B.monthName(cur);
  }

  // ---------- months: categories month by month, and two months side by side ----------
  function renderMonthsTab(all) {
    const s = seen(all);
    const C = B.catalog(s);
    const keys = months(s);
    strip('budMonthsCharts', [STACK], chartData(), 230, periodText(keys));
    const back = keys.slice().reverse(), S = back.map(k => [k, B.summary(s.months[k].rows, s.settings)]);
    const sum = n => S.reduce((t, x) => t + (x[1].cat[n] || 0), 0);
    const names = [...new Set(S.flatMap(x => Object.keys(x[1].cat)))].sort((a, b) => sum(b) - sum(a));
    const G = new Map(X.analyze(all, { card }, {}).groups.map(g => [g.id, g])), NONE = [NOCAT, 'ללא', X.NOCAT], groupOf = id => G.get(id) || (NONE.includes(id) ? G.get(X.NOCAT) : null);
    const more = id => { const g = groupOf(id); return `<td class="num"><b>${ils(sum(id))}</b></td><td class="num">${g ? ils(g.avg) : '–'}</td><td class="num">${g && g.share !== null ? pctOf(g.share) : '–'}</td>`; };
    // A full month that is far from the usual of its category gets a pale shade: red above, green below.
    const shade = (v, id, k) => {
      const usual = groupOf(id)?.avg;
      if (!v || !(usual > 0) || !spent(k)?.whole || Math.abs(v / usual - 1) < ODD) return '';
      const off = v / usual - 1, by = Math.round(Math.abs(off) * 100);
      return ` style="background: color-mix(in srgb, var(--${off > 0 ? 'loss' : 'gain'}) ${Math.min(20, Math.round(by * .42))}%, transparent)" title="${by}% ${off > 0 ? 'מעל' : 'מתחת ל'}${off > 0 ? ' ה' : ''}ממוצע"`;
    };
    const name = id => (id === NOCAT || id === "ללא" || id === X.NOCAT ? NOCAT : (C.name(id) || id));
    $("budMonthsTable").innerHTML = `<thead><tr><th>קטגוריה</th><th>סה״כ</th><th title="ממוצע של החודשים המלאים">ממוצע לחודש</th><th title="מתוך ההוצאה בחודשים המלאים">אחוז</th>${S.map(([k]) => `<th><button type="button" class="btn-ghost" data-open-month="${esc(k)}">${esc(B.monthName(k))}</button></th>`).join("")}</tr></thead>
      <tbody>${names.map(n => `<tr><td><b>${esc(name(n))}</b></td>${more(n)}${S.map(([k, t]) => `<td class="num"${shade(t.cat[n], n, k)}>${t.cat[n] ? ils(t.cat[n]) : "–"}</td>`).join("")}</tr>`).join("")}
      <tr><td><b>סה״כ</b></td><td class="num"><b>${ils(S.reduce((n, [, t]) => n + t.total, 0))}</b></td><td></td><td></td>${S.map(([, t]) => `<td class="num"><b>${ils(t.total)}</b></td>`).join("")}</tr>${incomeRows(back)}</tbody>`;
    if (keys.length < 2) { $("budCmp").innerHTML = ""; return; }
    if (!keys.includes(ui.cmpA)) ui.cmpA = keys.includes(month) ? month : keys[keys.length - 1];
    if (!keys.includes(ui.cmpB) || ui.cmpB === ui.cmpA) { const i = keys.indexOf(ui.cmpA); ui.cmpB = keys[i > 0 ? i - 1 : 1]; }
    const c = X.compare(s, ui.cmpA, ui.cmpB, { card });
    const pick = (id, v) => `<select id="${id}" aria-label="${id === "budCmpA" ? "חודש ראשון" : "חודש להשוואה"}">${keys.slice().reverse().map(k => `<option value="${k}" ${k === v ? "selected" : ""}>${esc(B.monthName(k))}</option>`).join("")}</select>`;
    const chg = (d, p) => d ? `${d > 0 ? "+" : "−"}${ils(Math.abs(d))}${p === null || Math.abs(p) > 999 ? "" : " · " + fmt0.format(Math.abs(Math.round(p))) + "%"}` : "–";
    $("budCmp").innerHTML = `<div class="import-actions"><span>השוואה</span>${pick("budCmpA", ui.cmpA)}<span>מול</span>${pick("budCmpB", ui.cmpB)}</div>
      <table class="table"><thead><tr><th>קטגוריה</th><th>${esc(B.monthName(ui.cmpA))}</th><th>${esc(B.monthName(ui.cmpB))}</th><th>הפרש</th></tr></thead><tbody>
      ${c.rows.map(r => `<tr><td><b>${esc(name(r.id))}</b></td><td class="num">${r.a ? ils(r.a) : "–"}</td><td class="num">${r.b ? ils(r.b) : "–"}</td><td class="num">${chg(r.diff, r.pct)}</td></tr>`).join("")}
      <tr><td><b>סה״כ</b></td><td class="num">${ils(c.total.a)}</td><td class="num">${ils(c.total.b)}</td><td class="num">${chg(c.total.diff, c.total.pct)}</td></tr></tbody></table>`;
  }

  // Under the total: what came in and what was left. Only when every card is counted, as the income has no card.
  function incomeRows(keys) {
    const d = incomes(), total = keys.map(k => N.monthOf(d, k).total), left = keys.map((k, i) => N.leftOf(total[i], spent(k)?.cents));
    if (card || total.every(v => v === null)) return '';
    const line = (name, list, note) => { const known = list.filter(v => v !== null), sum = known.reduce((a, b) => a + b, 0); return `<tr title="${note}"><td><b>${name}</b></td><td class="num"><b>${ils(sum)}</b></td><td class="num">${ils(sum / known.length)}</td><td></td>${list.map(v => `<td class="num${v < 0 ? ' is-loss' : ''}">${v === null ? '<span class="inc-missing">חסר</span>' : ils(v)}</td>`).join('')}</tr>`; };
    return line('הכנסה', total, 'הסכום והממוצע הם של החודשים שהוזנו') + line('נשאר אחרי החיובים', left, 'רק חודשים שהוזנה בהם הכנסה');
  }

  // ---------- cards: what each card took in the month, and the name the user gave it ----------
  function renderCards(s) {
    const cur = current(s);
    const cards = B.cardList(s);
    const by = B.byCard(s.months[cur].rows, s.settings);
    const label = c => s.cardNames?.[c.card] || (c.issuer ? c.issuer + " " : "") + c.card;
    $("budCardsTable").innerHTML = `<thead><tr><th>כרטיס</th><th>שם לכרטיס</th><th>סה״כ ב${esc(B.monthName(cur))}</th><th>חיובים</th><th>הוראות קבע</th><th>בחו״ל</th><th>תשלומים שנותרו</th><th>החיוב הגדול</th></tr></thead>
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
    $('budLabPages').innerHTML = Object.entries({ cats: LABEL_PAGES.cats, cards: 'כרטיסים', ...LABEL_PAGES }).map(([k, l]) => `<button type="button" class="inv-chip" data-lab="${k}" aria-pressed="${labPage === k}">${l}</button>`).join('');
    $('budLabCats').hidden = labPage !== 'cats';
    labels ||= createLabels($('budLabMore'), { state, save: next => { save(next); render(); }, say });
    $('budCardsCard').hidden = labPage !== 'cards';
    labels.render(labPage === 'cards' ? 'cats' : labPage);
    if (labPage === 'cards') renderCards(s);
    if (labPage !== 'cats') return;
    const C = B.catalog(s);
    const cats = C.list;
    const needOpt = sel => B.NEEDS.map(n => `<option value="${esc(n)}" ${n === sel ? "selected" : ""}>${esc(n)}</option>`).join("");
    const toOpt = (self) => '<option value="">אחרי מחיקה: בלי קטגוריה</option>' + cats.filter(c => c.id !== self).map(c => `<option value="${esc(c.id)}">אחרי מחיקה: ${esc(c.name)}</option>`).join("");
    $("budLabelsBody").innerHTML = cats.map((c, i) => `
      <tr>
        <td><input type="text" maxlength="40" value="${esc(c.name)}" data-cat-name="${esc(c.id)}" aria-label="שם הקטגוריה" /></td>
        <td><input type="number" min="0" step="50" inputmode="numeric" class="target-in" value="${s.targets?.[c.id] ? s.targets[c.id] / 100 : ''}" placeholder="–" data-cat-target="${esc(c.id)}" aria-label="יעד חודשי בשקלים: ${esc(c.name)}" /></td>
        <td><select data-cat-need="${esc(c.id)}" aria-label="צורך או מותרות">${needOpt(c.need)}</select></td>
        <td>
          ${c.subs.map(x => `<div class="import-actions"><input type="text" maxlength="40" value="${esc(x.name)}" data-sub-name="${esc(c.id)}|${esc(x.id)}" aria-label="שם תת הקטגוריה" /><button type="button" class="btn-ghost" data-act="sub-del" data-id="${esc(c.id)}" data-sub="${esc(x.id)}">מחיקה</button></div>`).join("")}
          <div class="import-actions"><input type="text" maxlength="40" placeholder="תת קטגוריה חדשה" data-sub-new="${esc(c.id)}" aria-label="תת קטגוריה חדשה" /><button type="button" class="btn-ghost" data-act="sub-add" data-id="${esc(c.id)}">הוספה</button></div>
        </td>
        <td>
          <button type="button" class="btn-ghost" data-act="cat-up" data-id="${esc(c.id)}" ${i === 0 ? "disabled" : ""} aria-label="העלאה">↑</button>
          <button type="button" class="btn-ghost" data-act="cat-down" data-id="${esc(c.id)}" ${i === cats.length - 1 ? "disabled" : ""} aria-label="הורדה">↓</button>
          <select data-cat-to="${esc(c.id)}" title="לאן יעברו החיובים כשמוחקים את הקטגוריה" aria-label="לאן יעברו החיובים אחרי מחיקה">${toOpt(c.id)}</select>
          <button type="button" class="btn-ghost" data-act="cat-del" data-id="${esc(c.id)}">מחיקה</button>
        </td>
      </tr>`).join("") || `<tr><td colspan="5" class="note">אין קטגוריות.</td></tr>`;
    $("budHigh").value = B.ceiling(s.settings) || ""; $("budSmall").value = s.settings.small;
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
    if (el.dataset.catTarget) {
      const v = el.value.trim(), n = Number(v);
      if (v !== '' && !(n >= 0 && n <= 1e7)) { $('budLabelsMsg').textContent = 'יעד לא תקין'; return; }
      return applyLabel(B.setTarget(s, el.dataset.catTarget, Math.round(n * 100)));
    }
    if (el.dataset.limit === 'high') { const n = Number(el.value), own = n > 0 && n <= 1e7; applyLabel({ state: { ...s, settings: { ...s.settings, high: own ? n : B.SETTINGS.high, own: own ? 1 : 0 } } }); return; }
    if (el.dataset.limit) { const n = Number(el.value); if (el.value !== '' && n >= 0 && n <= 1e7) applyLabel({ state: { ...s, settings: { ...s.settings, [el.dataset.limit]: n } } }); else render(); return; }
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
    const a = X.analyze(s, { card }, {});
    const F = X.findings(a);
    $('budMonthsPanel').classList.toggle('is-early', !F.length && !a.shops.length);
    $('budFindings').innerHTML = `<h2>מסקנות</h2><ul>${F.map(f => `<li>${sentence(f)}</li>`).join("") || `<li class="note">עוד אין מספיק חודשים מלאים למסקנות.</li>`}</ul>`;
    $('budShops').innerHTML = `<h2>בתי העסק הגדולים</h2><table class="table"><thead><tr><th>בית עסק</th><th>סה״כ</th><th>חיובים</th><th>חודשים</th><th>ממוצע</th></tr></thead><tbody>${a.shops.slice(0, 10).map(x => `<tr><td>${esc(x.name)}</td><td class="num">${ils(x.total)}</td><td class="num">${x.n}</td><td class="num">${x.months}</td><td class="num">${ils(x.avg)}</td></tr>`).join("") || `<tr><td colspan="5" class="note">אין נתונים.</td></tr>`}</tbody></table>`;
    $('budSizes').innerHTML = `<h2>לפי גודל חיוב</h2><table class="table"><thead><tr><th>גודל</th><th>חיובים</th><th>סה״כ</th></tr></thead><tbody>${a.sizes.map(x => `<tr><td>${esc(x.label)}</td><td class="num">${x.n}</td><td class="num">${ils(x.total)}</td></tr>`).join("")}</tbody></table>`;
    $('budDays').innerHTML = `<h2>לפי יום בשבוע</h2><table class="table"><thead><tr><th>יום</th><th>חיובים</th><th>סה״כ</th></tr></thead><tbody>${a.weekdays.map((x, d) => `<tr><td>${DAYS[d]}</td><td class="num">${x.n}</td><td class="num">${ils(x.total)}</td></tr>`).join("")}</tbody></table>`;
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
  // The control that was just used stays the one in focus after its table is drawn again.
  function render() {
    const at = document.activeElement?.closest?.('#budMain') && document.activeElement, d = at?.dataset;
    draw();
    if (!at || at.isConnected) return;
    const key = Object.keys(d).map(k => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${CSS.escape(d[k])}"]`).join('');
    const same = key && [...$('budMain').querySelectorAll(at.localName + key)].filter(x => x.offsetHeight);
    if (same?.length === 1) same[0].focus({ preventScroll: true });
  }
  function draw() {
    shown = getCurrency();
    spentBy = null;
    const s = state(), noMonths = !current(s), written = s.quick.length > 0;
    // No month yet (or an undo took the last one away): the empty card, on every tab.
    const lean = isLite() && tab === 'month', empty = noMonths && tab !== 'income' && !(tab === 'month' && (written || lean));
    $('budgetsView').toggleAttribute('data-lean', lean);   // the short site's month is one screen: without the tabs, the tools and the tables
    $('budgetsTitle').textContent = TITLE[BUDGET_PART[tab] || tab];
    $('budgetsSub').textContent = SUB[BUDGET_PART[tab] || tab];
    $('budMonthDelete').hidden = tab !== 'month' || !s.months[monthShown(s)];
    renderHave(s);
    $('budEmpty').hidden = !empty;
    $('budMain').hidden = empty;
    renderCardPick(s);
    if (empty) { $('budBody').innerHTML = ''; $('budSummary').innerHTML = ''; $('budLive').innerHTML = ''; return; }
    $('budTabs').querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === (BUDGET_PART[tab] || tab))));
    $('budTrendParts').hidden = tab !== 'months' && tab !== 'charts';
    $('budTrendParts').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.budPart === tab)));
    $('budMonthPanel').hidden = tab !== 'month';
    $('budChartsPanel').hidden = tab !== 'charts';
    $('budAllPanel').hidden = tab !== 'charges';
    $('budFixedPanel').hidden = tab !== 'fixed';
    $('budMonthsPanel').hidden = tab !== 'months';
    $('budLabelsPanel').hidden = tab !== 'labels';
    $('budIncomePanel').hidden = tab !== 'income';
    if (lean) live.render();
    else if (tab === 'month') renderMonth(s);
    else if (tab === 'charts') boards.render();
    else if (tab === 'charges') renderAll(s);
    else if (tab === 'months') { renderMonthsTab(s); renderInsights(s); }
    else if (tab === 'labels') renderLabels(s);
    else if (tab === 'income') income.render();
    else renderFixed(s);
    remember();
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
  function tagChange(el) {
    const res = B.setTag(state(), [el.dataset.id], el.dataset.tag, el.value, $('budOnly').checked);
    if (!res.error) save(res.state);
    render();
  }
  function onSelectChange(e) {
    if (e.target.dataset.tag) { tagChange(e.target); return; }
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
    if (el.dataset.tag) tagChange(el);
    else if (el.dataset.bulkTag) {
      if (!el.value) return;
      const res = B.setTag(state(), new Set(ui.sel), el.dataset.bulkTag, el.value === '-' ? '' : el.value, true);
      ui.sel.clear();
      if (!res.error) save(res.state);
      render();
    } else if (el.dataset.field) {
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
    if (onSort(e)) return;
    const chip = e.target.closest('[data-status]');
    if (chip && chip.closest('#budChips')) { ui.status = chip.dataset.status; render(); return; }
    const act = e.target.closest('[data-act]');
    if (act && act.dataset.act === 'bulk-clear') { ui.sel.clear(); render(); return; }
    if (e.target.id === 'budAllMore') { showMore(); return; }
    if (e.target.id === 'budAllAll') {
      const s = state();
      const ids = visibleRows(s).slice(0, ui.limit).map(r => r.id);
      const on = ids.every(id => ui.sel.has(id));
      for (const id of ids) on ? ui.sel.delete(id) : ui.sel.add(id);
      render();
    }
  }

  // ---------- import: read the files, show what will change, save only on confirm ----------
  let importOver = () => {};   // told when the preview closes, with or without an import
  // files: [{ name, sheets }] as readFile gives them, or [{ name, error }]. Resolves when the preview has closed.
  const importFiles = files => new Promise(done => {
    importOver = done;
    readPlan(files.map(f => (f.error ? f : { name: f.name, sheets: I.tables(f.sheets) })), getStore().importMaps || {});
  });
  let importWin = null; // the window of the preview
  function readPlan(files, kept) {
    pending = { ...I.plan(files, state(), kept), files, kept };
    if (!importWin) {
      importWin = openImport({ title: 'אישור ייבוא דפי חיוב', sub: 'הקבצים נקראים בדפדפן בלבד. שום דבר לא נשמר לפני האישור.', onConfirm: confirmImport, onCancel: () => { pending = importWin = null; importOver(); } });
      importWin.body.addEventListener('change', onImportChange);
      bindMaps(importWin.body, 'card', () => pending.maps, (form, col) => readPlan(pending.files, { ...pending.kept, [form]: col }));
    }
    renderImport();
  }
  // What a file of another company does not say, or was only understood from its text, is shown to be corrected.
  function askLine(p, i) {
    const { s } = p, old = (state().months[s.period]?.rows || []).filter(r => r.card === s.card).length;
    return `<div class="import-ask"><label>חודש ההוצאות <input type="month" data-stmt="${i}" data-part="period" value="${esc(s.period)}" /></label><label>4 ספרות של הכרטיס <input inputmode="numeric" maxlength="4" size="5" data-stmt="${i}" data-part="card" value="${esc(/^\d{4}$/.test(s.card) ? s.card : '')}" placeholder="0000" /></label>${s.ask.month ? '<span class="note">החודש לא כתוב בקובץ. כדאי לבדוק אותו.</span>' : ''}${old ? `<span class="note">כבר רשומים ${old} חיובים בחודש ובכרטיס האלה, והם יוחלפו.</span>` : ''}</div>`;
  }
  const unread = s => (s.problems.length ? `<p class="sub"><b class="is-loss">${s.problems.length} שורות לא נכללו:</b><br>${s.problems.slice(0, 40).map(esc).join('<br>')}</p>` : '');
  function onImportChange(e) {
    if (e.target.dataset.part) { setPart(e); return; }
    const i = e.target.dataset.pend;
    if (i !== undefined) { pending.statements[i].pending = e.target.checked; renderImport(); }
  }
  function setPart(e) {
    const { stmt, part } = e.target.dataset, s = pending?.statements[stmt]?.s, v = e.target.value;
    if (!s) return;
    if (part === 'period' && B.isMonth(v)) { s.period = v; s.month = B.shift(v, 1); s.ask.month = false; }
    if (part === 'card') s.card = /^\d{4}$/.test(v) ? v : 'ללא מספר';
    renderImport();
  }
  const takenOf = p => [...p.s.sections.regular, ...p.s.sections.immediate, ...(p.pending ? p.s.sections.pending : [])];
  // One line for each statement. It is open only when something in it has to be answered or checked.
  function statementLine(p, i) {
    const { s } = p, rows = takenOf(p), wait = s.sections.pending.length, wrong = s.matches === false, ask = s.generic && (s.ask.month || !/^\d{4}$/.test(s.card));
    const head = `<b>${esc(B.monthName(s.period))}</b> · כרטיס ${esc(s.card)} · ${rows.length} חיובים, ${ils(rows.reduce((t, r) => t + r.cents, 0))}${wrong ? ' · <b class="is-loss">הסכום לא תואם לסך שבקובץ</b>' : ''}${s.problems.length ? ` · <span class="is-loss">${s.problems.length} שורות לא נכללו</span>` : ''}<small>${fileName(p.file)}</small>`;
    const table = `<div class="table-wrap"><table class="table imp-rows"><thead><tr><th>תאריך</th><th>בית עסק</th><th>סכום</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(dayLabel(r.date))}</td><td><bdi>${esc(r.name)}</bdi></td><td>${ils2(r.cents)}</td></tr>`).join('')}</tbody></table></div>`;
    return fold('stmt-' + i, head, (s.generic ? askLine(p, i) : '') + (wait ? `<label class="check"><input type="checkbox" data-pend="${i}"${p.pending ? ' checked' : ''} /> לכלול גם ${wait} עסקאות שטרם נקלטו</label>` : '') + unread(s) + (rows.length ? fold('rows-' + i, `${count(rows.length)} חיובים`, table, { open: false }) : ''), { open: ask || wrong });
  }
  function renderImport() {
    if (!pending) return;
    const all = pending.statements.map((p, i) => ({ p, i })), taken = all.filter(x => !x.p.skip), left = all.filter(x => x.p.skip), sum = taken.reduce((t, { p }) => t + takenOf(p).length, 0);
    const line = (name, text, cls = '') => `<li>${fileName(name)}<small${cls}>${esc(text)}</small></li>`;
    importWin.draw(mapForm('card', pending.maps)
      + overlap(taken.map(x => x.p))
      + (taken.length ? `<section class="imp-part"><h3>${taken.length === 1 ? 'דף חיוב אחד לייבוא' : count(taken.length, 'new') + ' דפי חיוב לייבוא'}</h3>${taken.map(x => statementLine(x.p, x.i)).join('')}</section>` : '')
      + (pending.history ? `<section class="imp-part"><h3>האקסל "פיננסים"</h3><p class="sub">${pending.history.rows} חיובים מסווגים ב־${pending.history.sheets} גיליונות. ילמדו ממנו הסיווגים, והסכומים עצמם לא ייובאו.</p></section>` : '')
      + (pending.bad.length ? `<section class="imp-part"><h3>${count(pending.bad.length, 'loss')} קבצים שלא נקראו</h3><ul class="imp-list">${pending.bad.map(b => line(b.file, b.message, ' class="is-loss"')).join('')}</ul></section>` : '')
      + (left.length ? fold('left', `${count(left.length)} דפים שלא ייובאו, כי יש חדשים מהם`, `<ul class="imp-list">${left.map(({ p }) => line(p.file, B.monthName(p.s.period) + ' · כרטיס ' + p.s.card + ' · ' + p.skip)).join('')}</ul>`) : ''),
      { ready: !!pending.history || taken.length > 0, label: sum ? `אישור וייבוא של ${sum.toLocaleString('he-IL')} חיובים` : 'אישור הייבוא', status: taken.length || pending.history ? '' : pending.maps.length ? 'צריך לבחור מה יש בכל עמודה.' : 'אין דף חיוב לייבוא.' });
  }
  // What was written down by hand and is also in these statements.
  function overlap(list) {
    let next = state();
    if (!next.quick.length || !list.length) return '';
    for (const p of list) next = B.addStatement(next, p.s, { pending: p.pending }).state;
    const t = Q.settle(next), text = [t.n && `${t.n === 1 ? 'הוצאה אחת שרשמת מופיעה' : t.n + ' הוצאות שרשמת מופיעות'} בדף, וההתאמה תמנע ספירה כפולה.`, t.ask && `${t.ask === 1 ? 'הוצאה אחת דומה מאוד לחיוב בדף' : t.ask + ' הוצאות דומות מאוד לחיובים בדף'}. ההחלטה אם זו אותה הוצאה תחכה במסך החודש.`].filter(Boolean).join(' ');
    return text ? `<p class="sub">${text}</p>` : '';
  }
  function confirmImport() {
    if (!pending) return;
    let next = state();
    if (pending.history) next = B.relabel({ ...next, history: pending.history });
    const files = [], learned = pending.history;
    for (const p of pending.statements) {
      if (p.skip) continue;
      const r = B.addStatement(next, p.s, { pending: p.pending });
      next = r.state;
      files.push({ kind: 'charges', name: p.file, month: p.s.period, card: p.s.card, n: r.rows.length });
    }
    const tied = files.length ? Q.settle(next) : { state: next, n: 0, ask: 0 }, all = months(next);
    next = tied.state;
    if (files.length) month = files.map(f => f.month).sort().at(-1);
    else if (!all.includes(month)) month = all.at(-1) || '';
    const kept = pending.kept;
    pending = null;
    if (Object.keys(kept).length) setStore({ ...getStore(), importMaps: kept });
    save(next);
    onImport(files, [files.length && (files.length === 1 ? 'נקלט דף חיוב אחד.' : `נקלטו ${files.length} דפי חיוב.`), learned && 'נלמדו סיווגים מהאקסל.', tied.n && (tied.n === 1 ? 'הוצאה אחת שרשמת הותאמה לדף ולא תיספר פעמיים.' : tied.n + ' הוצאות שרשמת הותאמו לדף ולא ייספרו פעמיים.'), tied.ask && 'יש סכום דומה שצריך החלטה, במסך החודש.'].filter(Boolean).join(' '), 'charges');
    importWin.done();
    importWin = null;
    say(learned ? `נלמדו סיווגים מ־${learned.rows} חיובים באקסל.` : '');
    render();
    importOver();
  }
  const today = () => new Date().toLocaleDateString('sv');
  const say = text => { $('budNote').textContent = text; $('budLabelsMsg').textContent = text; };
  let labels = null;

  const clearHistory = () => { history.length = 0; onHistory(); };
  // The old site's screens of the budget area, in its order (98-area-shell.js). The tab bar tells the app, which keeps
  // the menu and the address in step.
  let onTab = v => setView(v);
  function setView(v) {
    if (v === 'cards') labPage = 'cards';
    tab = v === 'charts' ? v : BUDGET_PART[v] || (BUDGET_VIEWS.includes(v) ? v : 'month');
    render();
  }
  function bind(opts = {}) {
    if (opts.onTab) onTab = opts.onTab;
    live.bind();
    $('budTrendParts').addEventListener('click', e => { const b = e.target.closest('[data-bud-part]'); if (b) onTab(b.dataset.budPart); });
    $('budTabs').addEventListener('click', e => {
      const b = e.target.closest('[data-tab]');
      if (b) onTab(b.dataset.tab);
    });
    $('budBody').addEventListener('change', onSelectChange);
    for (const id of ['budMonthCharts', 'budMonthsCharts']) for (const t of ['click', 'keydown']) $(id).addEventListener(t, onStrip);
    $('budMonth').addEventListener('change', e => { month = e.target.value; render(); });
    $('budOnly').addEventListener('change', () => {});
    $('budHave').addEventListener('click', e => {
      if (e.target.closest('[data-manual-first]')) { e.preventDefault(); const n = B.coverage(state(), today()).missing[0]; if (n) askManual(n.month, n.card); return; }
      const b = e.target.closest('[data-manual]');
      if (b) askManual(...b.dataset.manual.split('|'));
    });
    bindMenu($('budMore'), $('budMenu'));
    $('budCard').addEventListener('change', e => { card = e.target.value; ui.sel.clear(); render(); });
    $('budLabPages').addEventListener('click', e => { const b = e.target.closest('[data-lab]'); if (b) { labPage = b.dataset.lab; say(''); render(); } });
    $('budMonthPanel').addEventListener('click', onSort);
    $('budSummary').addEventListener('click', e => { if (e.target.closest('[data-income]')) { income.open(monthShown(state())); onTab('income'); } });
    $('budQuick').addEventListener('click', () => { const s = state(); startQuick(seen(s).months[monthShown(s)]?.rows || []); });
    $('budAllQuick').addEventListener('click', () => startQuick(allRows(state()).sort(newest)));
    $('budMonthDelete').addEventListener('click', deleteMonth);
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ' && !$('budgetsView').hidden && !$('budMain').hidden && !e.target.closest?.('input, textarea, select')) { e.preventDefault(); undo(); }
    });
    $('budAllBody').addEventListener('change', onAllChange);
    const wrap = $('budAllBody').closest('.table-wrap');
    wrap.addEventListener('scroll', () => { if (!$('budAllMore').hidden && wrap.scrollTop + wrap.clientHeight > wrap.scrollHeight - 900) showMore(); }, { passive: true });
    $('budAllBody').addEventListener('click', onRowAct);
    $('budAllPanel').addEventListener('click', onAllClick);
    $('budAllPanel').addEventListener('change', e => {
      if (e.target.id === 'budFrom') { ui.from = e.target.value; ui.limit = PAGE; render(); }
      else if (e.target.id === 'budTo') { ui.to = e.target.value; ui.limit = PAGE; render(); }
      else if (e.target.id === 'budAllCat') { ui.cat = e.target.value; ui.limit = PAGE; render(); }
    });
    $('budAllSearch').addEventListener('input', e => { ui.q = e.target.value; ui.limit = PAGE; render(); });
    $('budAllBulk').addEventListener('change', onAllChange);
    $('budCardsCard').addEventListener('change', onCardName);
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
  function find(text) { ui.q = text; ui.limit = PAGE; $('budAllSearch').value = text; onTab('charges'); }
  // What the income can give the budget calculator, in shekels.
  function incomeGives() {
    const d = incomes(), now = today().slice(0, 7), avg = N.average(d, now), last = N.latest(d, now);
    return avg ? { avg: { months: avg.months, total: avg.cents / 100 }, last: { name: B.monthName(last.month), total: last.cents / 100 } } : null;
  }
  // Expenses that a phone sent: what is not here yet is added.
  function takeQuick(list) {
    const t = Q.take(state(), list);
    if (t.n) { save(Q.settle(t.state).state); render(); }
    return t.n;
  }
  return { live, takeQuick, importFiles, sheets: only => (only ? budgetSheets(B.normalize(only)) : budgetSheets(state(), incomes())), incomeGives, arrangeBoard: () => boards.arrange(), tab: () => tab, replace: next => { save(next); ui.sel.clear(); render(); }, render, bind, averages, find, undo, canUndo: () => history.length > 0, hasData: () => months(state()).length > 0, state, replaced: clearHistory, charges: (cat, from, to) => { Object.assign(ui, { status: 'all', cat, from, to, q: '', limit: 300 }); card = ''; onTab('charges'); }, waiting: () => { Object.assign(ui, { status: 'wait', cat: '', from: '', to: '', q: '', limit: 300 }); card = ''; onTab('charges'); }, showMonth: k => { if (k) month = k; onTab('month'); }, setView, view: () => tab };
}

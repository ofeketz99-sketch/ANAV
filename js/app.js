// App wiring: the look switch, the sidebar, the magnetic KPI cards, and the calculators (one renderer for all).
import { CALCS } from './calculators.js';
import { loadSaved, saveSaved, buildData, backupText, parseBackup, clampValues } from './backup.js';
import { evaluate } from './pocket.js';
import { exportWorkbook } from './xlsx.js';
import { solveMonthly } from './finance.js';
import { createPortfolioView } from './portfolio-view.js';
import { createBudgetView } from './budget-view.js';
import { budgetFlowChart } from './budget-flow.js';
import * as ALLOC from './allocation.js';
import { hydrateIcons, icon } from './icons.js';

// Backup reminder: after two weeks without a backup, the status line says so.
const LAST_BACKUP_KEY = 'anav.lastBackup';
function backupReminder() {
  let last = 0;
  try { last = Number(localStorage.getItem(LAST_BACKUP_KEY)) || 0; } catch (_) { /* no storage */ }
  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  if (days === null || days >= 14) $('saveStatus').textContent = days === null ? 'עדיין לא נוצר גיבוי. כדאי לגבות את הנתונים.' : `הגיבוי האחרון לפני ${days} ימים. כדאי לגבות שוב.`;
}

const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const money = v => '₪' + fmt.format(Math.round(v));
const show = v => (typeof v === 'number' ? (Number.isFinite(v) ? money(v) : '–') : String(v));


// ── Icons: every <i data-icon> becomes its Lucide SVG ─────────
hydrateIcons();

// ── Menu (gear) and pocket calculator (calculator icon): floating panels, closed by default ──
function setPanel(panel, button, open) {
  panel.hidden = !open;
  panel.classList.toggle('is-open', open);
  button.setAttribute('aria-expanded', String(open));
}
const menuPanel = $('settingsPanel'), menuBtn = $('sidebarToggle');
const calcPanel = $('calcPanel'), calcBtn = $('calcToggle');
// Gear = settings and data (backup, restore, Excel, print, undo). Calculator icon = pocket calculator. Opening one closes the other.
menuBtn.addEventListener('click', () => { setPanel(calcPanel, calcBtn, false); setPanel(menuPanel, menuBtn, menuPanel.hidden); });
calcBtn.addEventListener('click', () => { setPanel(menuPanel, menuBtn, false); setPanel(calcPanel, calcBtn, calcPanel.hidden); });
$('settingsClose').addEventListener('click', () => setPanel(menuPanel, menuBtn, false));
$('calcClose').addEventListener('click', () => setPanel(calcPanel, calcBtn, false));
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  setPanel(menuPanel, menuBtn, false);
  setPanel(calcPanel, calcBtn, false);
});
document.addEventListener('pointerdown', e => {
  if (!menuPanel.hidden && !menuPanel.contains(e.target) && !menuBtn.contains(e.target)) setPanel(menuPanel, menuBtn, false);
  if (!calcPanel.hidden && !calcPanel.contains(e.target) && !calcBtn.contains(e.target)) setPanel(calcPanel, calcBtn, false);
});
document.querySelectorAll('[data-calc], [data-view]').forEach(a => a.addEventListener('click', () => setPanel(menuPanel, menuBtn, false)));

// ── Magnetic KPI cards (fine pointer only, not with reduced motion) ──
const canMagnet = matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches;
function bindMagnet(card) {
  card.addEventListener('pointermove', e => {
    const r = card.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const nx = (x - r.width / 2) / (r.width / 2), ny = (y - r.height / 2) / (r.height / 2);
    card.style.setProperty('--mx', x + 'px');
    card.style.setProperty('--my', y + 'px');
    card.classList.add('is-moving');
    card.style.transform = `perspective(900px) translate3d(${nx * 3}px, ${ny * 3 - 1}px, 0) rotateX(${-ny * 1.6}deg) rotateY(${nx * 1.6}deg)`;
  });
  card.addEventListener('pointerleave', () => { card.classList.remove('is-moving'); card.style.transform = ''; });
}

// ── Calculator screens ────────────────────────────────────────
let current = 'mortgage';
const defaultsOf = c => Object.fromEntries(c.fields.map(f => [f[0], f[5]]));
// The saved state: our calculators' values, plus anything else kept from earlier versions (see backup.js).
let store = loadSaved() || buildData({});
const values = {};
for (const [key, c] of Object.entries(CALCS)) {
  values[key] = { ...defaultsOf(c), ...(store.values?.[key] || {}) };
}
function persist() {
  const { version, values: stored, ...preserved } = store;
  store = buildData(Object.fromEntries(Object.keys(CALCS).map(k => [k, values[k]])), preserved);
  saveSaved(store);
}

function buildForm(key) {
  const c = CALCS[key], form = $('calcForm');
  const locked = goalLocked(key);
  form.innerHTML = c.fields.map(([name, label, min, max, step, , unit]) =>
    `<label>${label} (${unit})<input name="${name}" type="number" min="${min}" max="${max}" step="${step}" value="${values[key][name]}" inputmode="decimal"${locked && name === 'monthly' ? ' readonly' : ''} /></label>`
  ).join('');
  if (key === 'budget') form.insertAdjacentHTML('beforeend', '<div class="form-actions"><button type="button" class="btn-ghost" id="allocOpen">פילוח החיסכון החודשי</button></div>');
  $('lockRow').hidden = !GOAL_CALCS.includes(key);
  $('lockGoal').checked = locked;
}

// ── Goal lock (נעילת יעד): with the goal fixed, the monthly deposit is solved from the same future-value formula ──
const GOAL_CALCS = ['savings', 'index'];
const goalLocked = key => GOAL_CALCS.includes(key) && !!store.goalLocks?.[key];

function readForm(key) {
  const out = {};
  for (const f of CALCS[key].fields) {
    const v = parseFloat($('calcForm').elements[f[0]].value);
    out[f[0]] = Number.isFinite(v) ? v : values[key][f[0]];
  }
  return out;
}

// ── Undo (ביטול פעולה אחרונה): each change of a calculator's inputs is one step, up to 50 ──
const undoStack = [];
const undoBtn = $('undoBtn');
function undo() {
  const step = undoStack.pop();
  if (!step) return;
  values[step.key] = step.before;
  persist();
  if (step.key === current) { buildForm(current); render(); }
  updateUndo();
  $('saveStatus').textContent = 'הפעולה האחרונה בוטלה';
}
function updateUndo() { undoBtn.disabled = undoStack.length === 0; }
undoBtn.addEventListener('click', undo);
$('printBtn').addEventListener('click', () => window.print());
$('excelBtn').addEventListener('click', () => {
  try {
    const bytes = exportWorkbook(store, CALCS, values, (key, v) => CALCS[key].compute(v, eventsOf(key)));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'finance-export-' + new Date().toISOString().slice(0, 10) + '.xlsx';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    $('saveStatus').textContent = 'קובץ Excel נוצר';
  } catch (err) {
    alert('לא ניתן לייצא ל-Excel: ' + err.message);
  }
});
document.addEventListener('keydown', e => {
  // On the budget screen its own undo handles Ctrl+Z (budget-view.js), so the calculators' undo stays put.
  if (!$('budgetsView').hidden) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) {
    e.preventDefault(); undo();
  }
});

function render() {
  const c = CALCS[current];
  const s = readForm(current);
  if (goalLocked(current)) {
    s.monthly = solveMonthly(s, s.rate, current === 'index' ? s.fees : 0);
    $('calcForm').elements.monthly.value = s.monthly;
  }
  if (JSON.stringify(s) !== JSON.stringify(values[current])) {
    undoStack.push({ key: current, before: { ...values[current] } });
    if (undoStack.length > 50) undoStack.shift();
    updateUndo();
  }
  values[current] = s;
  persist();
  $('pageTitle').textContent = c.title;
  $('pageSub').textContent = c.subtitle;
  renderNotes();
  renderScenarios();
  renderPlanned();
  const res = c.compute(s, eventsOf(current));
  if (!res) {
    $('formNote').textContent = 'בדוק את הנתונים: הערכים חייבים להיות חיוביים ומתאימים לטווח.';
    $('kpis').innerHTML = '';
    $('chart').innerHTML = '';
    $('scheduleBody').innerHTML = '';
    return;
  }
  $('formNote').textContent = '';
  $('kpis').innerHTML = res.kpis.map(([label, v]) =>
    `<article class="card kpi magnet" data-magnetic><span class="kpi-label">${label}</span><strong class="kpi-value">${show(v)}</strong></article>`
  ).join('');
  if (canMagnet) document.querySelectorAll('#kpis [data-magnetic]').forEach(bindMagnet);
  $('chartTitle').textContent = res.series ? 'לאורך זמן' : 'לאן הולך הכסף?';
  if (res.series) {
    drawChart(res.series, res.seriesMax);
    $('scheduleHead').innerHTML = `<tr><th>שנה</th><th>יתרה / ערך בסוף השנה (₪)</th><th>${res.table[0] ? res.table[0][2] : ''}</th></tr>`;
    $('scheduleBody').innerHTML = res.table.map(([y, end, label, val]) =>
      `<tr><td>${y}</td><td class="num">${money(end)}</td><td class="num">${money(val)}</td></tr>`
    ).join('');
  } else {
    // A calculator without a time series (the budget): a bar chart of its parts and a two-column table.
    const parts = res.table.map(([, , label, val]) => [label, val]);
    if (current === 'budget') $('chart').innerHTML = budgetFlowChart(parts, values.budget.income, money);
    else drawBars(parts);
    $('scheduleHead').innerHTML = `<tr><th>${res.tableHead[0]}</th><th>${res.tableHead[1]}</th></tr>`;
    $('scheduleBody').innerHTML = res.table.map(([, , label, val]) =>
      `<tr><td>${label}</td><td class="num">${money(val)}</td></tr>`
    ).join('');
  }
}

// Balance per year as SVG. The scale starts at zero.
function drawChart(monthly, maxY) {
  const box = $('chart');
  const w = box.clientWidth || 520, h = box.clientHeight || 260;
  const pad = { l: 56, r: 12, t: 12, b: 28 };
  const points = [];
  for (let m = 0; m < monthly.length; m += 12) points.push(monthly[m]);
  if (points[points.length - 1] !== monthly[monthly.length - 1]) points.push(monthly[monthly.length - 1]);
  const top = Math.max(maxY || 1, 1);
  const x = i => pad.l + (i / Math.max(1, points.length - 1)) * (w - pad.l - pad.r);
  const y = v => pad.t + (1 - v / top) * (h - pad.t - pad.b);
  const line = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const grid = [0, 0.25, 0.5, 0.75, 1].map(f => {
    const yy = y(top * f).toFixed(1);
    return `<line x1="${pad.l}" x2="${w - pad.r}" y1="${yy}" y2="${yy}" stroke="var(--chart-grid)"/>` +
      `<text x="${pad.l - 8}" y="${yy}" text-anchor="end" dominant-baseline="middle" font-size="11" fill="var(--ink-3)">${fmt.format(Math.round(top * f / 1000))}k</text>`;
  }).join('');
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="גרף לאורך זמן">
    <defs><linearGradient id="fillG" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--accent)" stop-opacity="0.16"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/>
    </linearGradient></defs>
    ${grid}<path d="${area}" fill="url(#fillG)"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
  </svg>`;
}

// ── Scenarios (תרחישים): saved inputs per calculator, compared on their results. Same shape as the old app. ──
const MAX_SCENARIOS = 12;
// Planned deposits (שינויים עתידיים בהפקדות) per calculator: [{ month, type: 'monthly'|'once', amount }], month 1 = first month.
const eventsOf = key => (GOAL_CALCS.includes(key) ? (store.events?.[key] || []) : []);
const scenariosOf = key => (store.scenarios?.[key] || []);
function renderScenarios() {
  const list = scenariosOf(current), c = CALCS[current];
  const kpiLabels = (c.compute(readForm(current)) || { kpis: [] }).kpis.map(([label]) => label);
  const rows = list.map(rec => {
    const r = c.compute(rec.values);
    const cells = kpiLabels.map((_, i) => `<td class="num">${r ? show(r.kpis[i][1]) : '–'}</td>`).join('');
    return `<tr><td>${escapeHtml(rec.name)}</td>${cells}<td><button type="button" class="subtle" data-scenario-load="${rec.id}">טען</button> <button type="button" class="subtle" data-scenario-delete="${rec.id}">מחק</button></td></tr>`;
  }).join('');
  $('scenarioHead').innerHTML = `<tr><th>תרחיש</th>${kpiLabels.map(l => `<th>${l}</th>`).join('')}<th></th></tr>`;
  $('scenarioBody').innerHTML = rows || `<tr><td colspan="${kpiLabels.length + 2}">אין תרחישים שמורים למחשבון הזה.</td></tr>`;
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
$('scenarioSave').addEventListener('click', () => {
  const name = $('scenarioName').value.trim();
  if (!name) { $('scenarioMessage').textContent = 'יש להזין שם לתרחיש.'; return; }
  const list = scenariosOf(current);
  if (list.length >= MAX_SCENARIOS) { $('scenarioMessage').textContent = 'אפשר לשמור עד 12 תרחישים למחשבון.'; return; }
  store.scenarios = { ...(store.scenarios || {}), [current]: [...list, { id: 's' + Date.now() + Math.floor(Math.random() * 9999), name: name.slice(0, 42), values: { ...values[current] }}] };
  persist();
  $('scenarioName').value = '';
  $('scenarioMessage').textContent = 'התרחיש נשמר.';
  renderScenarios();
});
$('scenarioBody').addEventListener('click', e => {
  const load = e.target.closest('[data-scenario-load]'), del = e.target.closest('[data-scenario-delete]');
  if (load) {
    const rec = scenariosOf(current).find(r => r.id === load.dataset.scenarioLoad);
    if (!rec) return;
    undoStack.push({ key: current, before: { ...values[current] } }); updateUndo();
    values[current] = { ...defaultsOf(CALCS[current]), ...rec.values };
    persist(); buildForm(current); render();
    $('scenarioMessage').textContent = 'התרחיש נטען.';
  } else if (del) {
    store.scenarios = { ...(store.scenarios || {}), [current]: scenariosOf(current).filter(r => r.id !== del.dataset.scenarioDelete) };
    persist(); renderScenarios();
  }
});

// ── Planned deposits: a list of dated changes, fed into the same futureValue as the chart ──
function renderPlanned() {
  const on = GOAL_CALCS.includes(current);
  $('planned').hidden = !on;
  if (!on) return;
  const list = eventsOf(current);
  const label = e => {
    const y = Math.floor((e.month - 1) / 12) + 1, m = ((e.month - 1) % 12) + 1;
    return `${e.type === 'monthly' ? 'הפקדה חודשית חדשה' : 'הפקדה חד־פעמית'}: ${money(e.amount)} · שנה ${y}, חודש ${m}`;
  };
  $('plannedList').innerHTML = list.length
    ? list.slice().sort((a, b) => a.month - b.month).map((e, i) =>
        `<li>${escapeHtml(label(e))} <button type="button" class="subtle" data-planned-delete="${i}">מחק</button></li>`).join('')
    : '<li class="note">אין שינויים מתוכננים.</li>';
}
$('plannedAdd').addEventListener('click', () => {
  const year = Number($('plannedYear').value), month = Number($('plannedMonth').value), amount = Number($('plannedAmount').value);
  const years = values[current].years;
  if (!Number.isInteger(year) || year < 1 || year > years) { $('plannedError').textContent = 'השנה חייבת להיות בתוך משך החיסכון.'; return; }
  if (!Number.isInteger(month) || month < 1 || month > 12) { $('plannedError').textContent = 'החודש חייב להיות בין 1 ל-12.'; return; }
  if (!Number.isFinite(amount) || amount < 0) { $('plannedError').textContent = 'הסכום חייב להיות מספר חיובי.'; return; }
  store.events = { ...(store.events || {}), [current]: [...eventsOf(current), { month: (year - 1) * 12 + month, type: $('plannedKind').value, amount }] };
  $('plannedError').textContent = '';
  persist(); renderPlanned(); render();
});
$('plannedList').addEventListener('click', e => {
  const b = e.target.closest('[data-planned-delete]');
  if (!b) return;
  const sorted = eventsOf(current).slice().sort((a, b2) => a.month - b2.month);
  sorted.splice(Number(b.dataset.plannedDelete), 1);
  store.events = { ...(store.events || {}), [current]: sorted };
  persist(); renderPlanned(); render();
});

// ── Lock and reset: the goal lock per calculator (savings, index), and back to the calculator's defaults ──
$('lockGoal').addEventListener('change', e => {
  store.goalLocks = { ...(store.goalLocks || {}), [current]: e.target.checked };
  persist();
  buildForm(current);
  render();
});
$('resetBtn').addEventListener('click', () => {
  if (!confirm('לאפס את נתוני המחשבון לברירות המחדל?')) return;
  undoStack.push({ key: current, before: { ...values[current] } }); updateUndo();
  values[current] = defaultsOf(CALCS[current]);
  persist(); buildForm(current); render();
  $('saveStatus').textContent = 'המחשבון אופס. אפשר לבטל בכפתור ביטול.';
});

// ── Pocket calculator (מחשבון כיס): the expression is read by pocket.js, never by eval ──
const pocketDisplay = $('pocketDisplay');
document.querySelectorAll('[data-pk]').forEach(b => b.addEventListener('click', () => {
  const k = b.dataset.pk;
  $('pocketError').textContent = '';
  if (k === 'C') pocketDisplay.value = '';
  else if (k === 'back') pocketDisplay.value = pocketDisplay.value.slice(0, -1);
  else if (k === '=') {
    try { pocketDisplay.value = String(Math.round(evaluate(pocketDisplay.value) * 1e9) / 1e9); }
    catch (_) { $('pocketError').textContent = 'תרגיל לא תקין'; }
  } else pocketDisplay.value += k;
  pocketDisplay.focus();
}));

// ── Notebook (פנקס): shared or one per calculator, saved in the same keys as the old app ──
const notesInput = $('notesInput');
const notesMode = () => (store.notesMode === 'separate' ? 'separate' : 'shared');
function notesNow() { return notesMode() === 'shared' ? (store.notes || '') : (store.notesByTab?.[current] || ''); }
function renderNotes() {
  const note = notesNow(), mode = notesMode();
  if (notesInput.value !== note) notesInput.value = note;
  $('notesCounter').textContent = note.length + ' תווים';
  document.querySelectorAll('[data-notes-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.notesMode === mode)));
  notesInput.placeholder = mode === 'shared' ? 'הערות לכל המחשבונים...' : 'הערות עבור ' + CALCS[current].title + '...';
}
notesInput.addEventListener('input', () => {
  if (notesMode() === 'shared') store.notes = notesInput.value;
  else store.notesByTab = { ...(store.notesByTab || {}), [current]: notesInput.value };
  persist();
  $('notesCounter').textContent = notesInput.value.length + ' תווים';
  $('notesSaveStatus').textContent = 'נשמר מקומית';
});
document.querySelectorAll('[data-notes-mode]').forEach(b => b.addEventListener('click', () => {
  store.notesMode = b.dataset.notesMode === 'separate' ? 'separate' : 'shared';
  persist();
  renderNotes();
}));

// Horizontal bars for a list of [label, value] pairs. Widths are relative to the largest value.
function drawBars(items) {
  const top = Math.max(1, ...items.map(([, v]) => Math.abs(v)));
  $('chart').innerHTML = `<div class="bars">${items.map(([label, v]) =>
    `<div class="bar-row"><span class="bar-label">${label}</span><span class="bar-track"><span class="bar-fill" style="width:${(100 * Math.abs(v) / top).toFixed(1)}%"></span></span><span class="bar-value">${money(v)}</span></div>`
  ).join('')}</div>`;
}

// Navigation: the sidebar links open a calculator by its key in the address (#loan, #savings, #mortgage).
function openCalc(key) {
  if (!CALCS[key]) key = 'mortgage';
  showView('calc');
  current = key;
  buildForm(key);
  document.querySelectorAll('[data-calc]').forEach(a => {
    const on = a.dataset.calc === key;
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  render();
}
document.querySelectorAll('[data-calc]').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  history.replaceState(null, '', '#' + a.dataset.calc);
  openCalc(a.dataset.calc);
}));
$('calcForm').addEventListener('input', render);
window.addEventListener('resize', render);
// ── Views: the calculators, or the investments screen (תיק השקעות) ──
const portfolioView = createPortfolioView({ getStore: () => store, setStore: s => { store = s; }, persist });
portfolioView.bind();
$('portExcelBtn').addEventListener('click', () => portfolioView.exportXlsx());
const budgetView = createBudgetView({ getStore: () => store, setStore: s => { store = s; }, persist });
budgetView.bind();
function showView(name) {
  $('calcView').hidden = name !== 'calc';
  $('portfolioView').hidden = name !== 'portfolio';
  $('budgetsView').hidden = name !== 'budgets';
  document.querySelectorAll('[data-view]').forEach(a => { if (a.dataset.view === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
document.querySelectorAll('[data-view]').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  const view = a.dataset.view;
  history.replaceState(null, '', '#' + view);
  showView(view);
  if (view === 'portfolio') portfolioView.render();
  else if (view === 'budgets') budgetView.render();
}));
if ((location.hash || '') === '#portfolio') { showView('portfolio'); portfolioView.render(); }
else if ((location.hash || '') === '#budgets') { showView('budgets'); budgetView.render(); }
else openCalc((location.hash || '#mortgage').slice(1));
backupReminder();

// ── Backup and restore (same file format as the old app) ──
$('backupBtn').addEventListener('click', () => {
  const text = backupText(store);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'finance-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  $('saveStatus').textContent = 'קובץ גיבוי נוצר';
  try { localStorage.setItem(LAST_BACKUP_KEY, String(Date.now())); } catch (_) { /* no storage */ }
});
$('restoreBtn').addEventListener('click', () => $('restoreFile').click());
$('restoreFile').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 2500000) throw new Error('קובץ גדול מדי');
    const data = parseBackup(await file.text());
    if (!confirm('לשחזר את הנתונים מהקובץ? הפעולה תחליף את הנתונים הנוכחיים.')) return;
    const { version, values: incoming, ...rest } = data;
    const clean = clampValues(incoming, Object.fromEntries(Object.entries(CALCS).map(([k, c]) => [k, c.fields])));
    for (const [key, c] of Object.entries(CALCS)) values[key] = { ...defaultsOf(c), ...(clean[key] || {}) };
    store = buildData({}, rest);
    persist();
    undoStack.length = 0; updateUndo();
    openCalc(current);
    $('saveStatus').textContent = 'הגיבוי שוחזר';
  } catch (err) {
    alert('לא ניתן לשחזר: ' + err.message);
  }
});

// ── Excel import (נתונים ← ייבוא מאקסל): opens the investments screen with a preview ──
$('importBtn').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  setPanel(menuPanel, menuBtn, false);
  history.replaceState(null, '', '#portfolio');
  showView('portfolio');
  portfolioView.render();
  await portfolioView.importFile(file);
});

// ── Savings split (פילוח החיסכון): goals that add up to the budget's savings. Changes flow to the budget, not back. ──
const ALLOC_LIMIT = CALCS.budget.fields.find(f => f[0] === 'savings')[3];
const allocItems = () => ALLOC.normalize(store.allocation || null, ALLOC_LIMIT).items;
// Adding or clearing goals keeps the budget savings as it is; changing an amount sets it to the goals’ total.
function saveAlloc(items, syncBudget = true) {
  store.allocation = { version: 2, items };
  if (syncBudget) values.budget.savings = ALLOC.total(items);
  persist();
  buildForm('budget');
  render();
  renderAlloc();
}
function renderAlloc() {
  const items = allocItems();
  const sum = ALLOC.total(items);
  $('allocTotal').textContent = money(sum) + ' מתוך ' + money(ALLOC_LIMIT);
  $('allocNote').textContent = Math.abs(values.budget.savings - sum) < 0.005 ? 'תואם לתקציב' : 'החיסכון בתקציב הוגדר בנפרד';
  $('allocBar').innerHTML = ALLOC.shares(items).filter(x => x.amount > 0)
    .map(x => '<span title="' + escapeHtml(x.name) + ': ' + money(x.amount) + '" style="width:' + x.share.toFixed(2) + '%"></span>').join('');
  $('allocList').innerHTML = items.map(x => `<div class="alloc-row">
      <input type="text" maxlength="60" value="${escapeHtml(x.name)}" data-alloc-name="${x.id}" aria-label="שם היעד" />
      <input type="number" min="0" max="${ALLOC.remaining(items, x.id, ALLOC_LIMIT)}" step="50" value="${x.amount}" data-alloc-amount="${x.id}" aria-label="סכום חודשי ליעד" />
      <button type="button" class="btn-ghost" data-alloc-remove="${x.id}">מחיקה</button>
    </div>`).join('') || '<p class="note">אין יעדים. מוסיפים יעד כדי לפלח את החיסכון.</p>';
  $('allocAdd').disabled = items.length >= ALLOC.MAX_GOALS;
}
function openAlloc(open) {
  $('allocPanel').hidden = !open;
  if (open) renderAlloc();
}
document.addEventListener('click', e => {
  if (e.target.closest('#allocOpen')) return openAlloc(true);
  if (e.target.closest('#allocClose')) return openAlloc(false);
  if (e.target.closest('#allocAdd')) { const r = ALLOC.add(allocItems()); if (!r.error) saveAlloc(r.items, false); return; }
  if (e.target.closest('#allocReset')) return saveAlloc([], false);
  const rm = e.target.closest('[data-alloc-remove]');
  if (rm) return saveAlloc(ALLOC.remove(allocItems(), Number(rm.dataset.allocRemove)));
});
document.addEventListener('change', e => {
  const n = e.target.closest('[data-alloc-name]');
  if (n) return saveAlloc(ALLOC.update(allocItems(), Number(n.dataset.allocName), { name: n.value }, ALLOC_LIMIT));
  const a = e.target.closest('[data-alloc-amount]');
  if (a) saveAlloc(ALLOC.update(allocItems(), Number(a.dataset.allocAmount), { amount: a.value }, ALLOC_LIMIT));
});

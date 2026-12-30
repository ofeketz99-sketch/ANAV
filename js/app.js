// App wiring: the menu, the panels, and the calculators (one renderer for all). Motion is in motion.js, the menu's spine in spine.js.
import { CALCS, BUDGET_PARTS, YEARLY_PART, unitIn } from './calculators.js';
import { createHome } from './home-view.js';
import { createQuiz } from './quiz-view.js';
import { factsOf, incomeNow } from './quiz-facts.js';
import { STORAGE_KEY, loadSaved, buildData, siteBackupText, parseBackup, clampValues, mergeRestore, adoptOldKeys } from './backup.js';
import { createFolderFile, folder, database } from './folder-file.js';
import { NAME as SITE_FILE, DAMAGED, SITE, sameSite, siteText, parseSite } from './site-file.js';
import { createTabSave, partsChanged } from './tab-save.js';
import { HISTORY_KEY } from './history.js';
import { evaluate } from './pocket.js';
import { calculatorSheets, xlsxOf } from './xlsx.js';
import { scaleOf, clamp } from './slider-scale.js';
import { createSliderField, withUnit } from './slider-field.js';
import { GOAL_CALCS, SOLVE_CHOICES, planOf, pinnedOf, adoptGoalLocks, solveGoal } from './goal-lock.js';
import { KINDS, motionOff, transitionsOn, setTransitions, pageTransition, letGo, rearrange, glide, initTilt, setTilt, initMarkers } from './motion.js';
import { initMenuGroups } from './menu-groups.js';
import { createSpines } from './spine.js';
import { WITHIN } from './transition-rules.js';
import { initLite, isLite, onPhone, leanOf } from './lite.js';
import { createPhone, areaOf, nameOf as areaName } from './phone.js';
import { initPwa } from './pwa.js';
import { initBackdrop } from './backdrop.js';
import { initPress, setPress, celebrate } from './press.js';
import { createPortfolioView, PORT_VIEWS, PORT_PART } from './portfolio-view.js';
import { createBudgetView, BUDGET_VIEWS, BUDGET_PART } from './budget-view.js';
import { balanceChart, balancePlot, monthsOf } from './balance-chart.js';
import { budgetFlowChart, flowHeight, shortHeight, splitOf, splitTone, partTone, wordsOf } from './budget-flow.js';
import * as ALLOC from './allocation.js';
import { hydrateIcons, icon } from './icons.js';
import { positionModes, positionModeValue, readParts, writeParts, countParts } from './position.js';
import { initUnitMenu } from './unit-menu.js';
import { bindPop } from './pop.js';
import { initFill } from './fill.js';
import { withAverage, averagesOf } from './averages.js';
import { reportsOf } from './reports.js';
import { openPicture } from './position-picture.js';
import { atrNow, setReports, setAverages, averageChips, positionIn, positionSetup, positionMarket, modeSwitch, fixedUnit, modeOptions, positionNote, setBars, chartHeight, chartRoom, fitChart, priceRange, holdChart, dragLines, riskLadder, positionHints, atrPick, partsTable, PART_WAYS, priceOfLine, setUsdRate as setPositionUsd } from './position-view.js';
import { morph } from './morph.js';
import { createPositionLive } from './position-live.js';
import { attachTicker } from './ticker.js';
import { createGrowthView } from './growth-view.js';
import { signOf, convert, currencyOf, CURRENCIES, SHEET_MONEY } from './money.js';
import { applyLook, ordered } from './look.js';
import { LINKABLE, GIVES, screenOf, linksOf, canFeed, takersOf } from './links.js';
import { createTraining } from './training-view.js';
import { createCalendar } from './calendar-view.js';
import { createSettings } from './settings-view.js';
import { setShortMiss } from './training.js';
import { createFiles } from './files-view.js';
import { addImports, restoredImports, dataOfFiles } from './imports.js';
import { createImporter } from './import-files.js';
import { joinSheets, openExport } from './export-files.js';
import { pageSheets, printPage, openAll, tableRows } from './page-export.js';
import { openMenu } from './more-menu.js';
import { createPalette } from './palette.js';
import { ask, tell } from './ask.js';
import { openSheet } from './sheet.js';
import { SCREENS, applyLayouts, arrangeScreen } from './panel-layout.js';
import { createTrail } from './trail.js';
import * as Q from './quick-expense.js';
import { initSwipe, wayOf } from './swipe.js';
import { initFullScreen } from './full-screen.js';
import { initKeys, initSwitches, showKeys } from './keys.js';

// Backup reminder: after two weeks without a backup, the status line says so.
const LAST_BACKUP_KEY = 'anav.lastBackup';
const FILE_SAYS = { ask: 'הדפדפן מבקש לאשר שוב גישה לתיקייה. לחיצה מאשרת.', missing: 'התיקייה לא נמצאה. השינויים נשמרים בדפדפן ויירשמו בקובץ כשתחזור.', bad: 'הקובץ שבתיקייה לא נקרא, ולכן לא נכתב מעליו.', newer: 'הקובץ נשמר בגרסה חדשה יותר של האתר.', error: 'הכתיבה לקובץ נכשלה. השינויים נשמרים בדפדפן.' };
let drawnFile = '', oldFolder = null, siteFile = null;   // the file of the whole site in a folder, when the browser can keep one (below, "One file")
let backupWhen = () => '';
function backupReminder() {
  let last = 0;
  try { last = Number(localStorage.getItem(LAST_BACKUP_KEY)) || 0; } catch (_) { /* no storage */ }
  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  const due = days === null || days >= 14, when = days === null ? 'עדיין לא נוצר גיבוי' : days === 0 ? 'הגיבוי האחרון היום' : days === 1 ? 'הגיבוי האחרון אתמול' : `הגיבוי האחרון לפני ${days} ימים`;
  backupWhen = () => when;
  const st = siteFile?.status() || { state: 'off' }, kept = st.state !== 'off';
  if (due && !kept) $('saveStatus').textContent = when + '. כדאי לגבות את הנתונים.';
  // In the top bar: a dot on the button of the files when a backup is due; a press then opens the backup.
  // With a file in a folder, the dot is about that file.
  $('backupState').classList.toggle('is-due', kept ? st.state !== 'ok' : due || !!oldFolder);
  $('backupState').title = kept ? (st.state === 'ok' ? `כל הנתונים נשמרים לבד בקובץ ${SITE_FILE}` : FILE_SAYS[st.state]) : when;
  $('backupState').title = 'קבצים וגיבוי. ' + $('backupState').title;
  $('backupState').setAttribute('aria-label', $('backupState').title);
}

const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
// Of the open calculator, in its currency.
const money = v => signOf(curOf(current)) + fmt.format(Math.round(v));
const show = v => (typeof v === 'number' ? (Number.isFinite(v) ? money(v) : '–') : String(v));


// ── Icons: every <i data-icon> becomes its Lucide SVG ─────────
hydrateIcons();

// ── Settings (gear), pocket calculator and notebook: floating panels, closed by default ──
function setPanel(panel, button, open) {
  panel.hidden = !open;
  panel.classList.toggle('is-open', open);
  button.setAttribute('aria-expanded', String(open));
}
// Gear = settings and data (backup, restore, Excel, print, undo), calculator = pocket calculator, notebook = the notes.
// One is open at a time; Escape or a click elsewhere closes it.
const menuPanel = $('settingsPanel'), menuBtn = $('sidebarToggle');
const PANELS = [[menuPanel, menuBtn, 'settingsClose'], [$('calcPanel'), $('calcToggle'), 'calcClose'], [$('notesPanel'), $('notesToggle'), 'notesClose'], [$('quickPanel'), $('quickToggle'), 'quickClose']];
for (const [panel, button, close] of PANELS) {
  button.addEventListener('click', () => {
    const open = panel.hidden;
    for (const [p, b] of PANELS) setPanel(p, b, p === panel && open);
    if (open && panel.id === 'notesPanel') $('notesInput').focus();
    if (open && panel.id === 'quickPanel') budgetView.live.opened();
  });
  $(close).addEventListener('click', () => { setPanel(panel, button, false); button.focus(); });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') for (const [p, b] of PANELS) setPanel(p, b, false); });
document.addEventListener('pointerdown', e => {
  for (const [p, b] of PANELS) if (!p.hidden && !p.contains(e.target) && !b.contains(e.target)) setPanel(p, b, false);
});
document.querySelectorAll('[data-calc], [data-view]').forEach(a => a.addEventListener('click', () => setPanel(menuPanel, menuBtn, false)));

// ── Motion ────────────────────────────────────────────────────
initBackdrop(document.querySelector('.bg-art'), $('backdropPick'), $('backdropMove'));
initPress();
initTilt();
initMarkers();
initSwitches();
const fitTables = initFill($('main'));
const markTransition = () => $('transitionPick').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.val === 'on') === transitionsOn())));
markTransition();
$('transitionPick').addEventListener('click', e => { const b = e.target.closest('[data-val]'); if (b) { setTransitions(b.dataset.val !== 'none'); markTransition(); } });
// A look at the transitions, one at each press: the open page changes places with itself.
let shownKind = -1;
$('transitionTry').addEventListener('click', () => {
  const kinds = Object.keys(KINDS), as = kinds[shownKind = (shownKind + 1) % kinds.length];
  $('transitionNote').textContent = `הדגמה: ${KINDS[as]}, ${WITHIN.includes(as) ? 'בתוך אזור' : 'בין אזורים'}. לחיצה נוספת מציגה את הבא.`;
  pageTransition($('main'), () => {}, { replay: true, as });
});

// ── Calculator screens ────────────────────────────────────────
let current = 'mortgage';
const defaultsOf = c => ({ ...c.extras, ...Object.fromEntries(c.fields.map(f => [f[0], f[5]])) });
// The fields on screen: the position calculator shows one of several ways to set the same thing.
const fieldsNow = key => CALCS[key].fields.filter(f => !CALCS[key].shows || CALCS[key].shows(values[key], f[0], curOf(key)));
const curOf = key => currencyOf(store.settings, key);
const unitNow = (key, f) => unitIn(CALCS[key], values[key], f, curOf(key));
const computeOf = (key, v = values[key], events = []) => (key === 'position' && setPositionUsd(rates().USD), CALCS[key].compute(v, events, curOf(key)));
const formShape = key => key + curOf(key) + '|' + fieldsNow(key).map(f => f[0] + unitNow(key, f)).join();
let builtShape = '';
// The saved state: our calculators' values, plus anything else kept from earlier versions (see backup.js).
const savedState = loadSaved();
let store = adoptGoalLocks(adoptOldKeys(savedState || buildData({})));
// ── The user's own order of the screens, inside each area: in the menu and in the area's tabs ──
const AREAS = [['calc', 'מחשבונים'], ['portfolio', 'השקעות', '#portTabs', 'portTab'], ['budgets', 'הוצאות וחיובים', '#budTabs', 'tab']]
  .map(([id, title, bar, attr]) => {
    const list = document.querySelector(`.tree [data-area="${id}"]`), keyOf = li => { const a = li.firstElementChild; return a.dataset.sub || a.dataset.calc; };
    return { id, title, bar: bar && document.querySelector(bar), attr, list, keyOf, keys: [...list.children].map(keyOf) };
  });
function applyOrder() {
  for (const a of AREAS) {
    const items = new Map([...a.list.querySelectorAll(':scope > li')].map(li => [a.keyOf(li), li])), order = ordered(a.keys, store.settings?.order?.[a.id]);
    if (order.join() === [...items.keys()].join()) continue;
    a.list.prepend(...order.map(k => items.get(k)));
    if (a.bar) { const tabs = new Map([...a.bar.querySelectorAll('button')].map(b => [b.dataset[a.attr], b])); a.bar.append(...order.map(k => tabs.get(k))); }
  }
}
applyOrder();
applyLook(store.settings);
setAverages(store.settings);
setTilt(store.settings?.tilt);
setPress(store.settings?.press);
setShortMiss(store.settings?.shortMiss);
const lite = initLite($('liteToggle'), () => { spines.reorder(); if (isLite() && leanOf(location.hash) !== location.hash) go(leanOf(location.hash)); else route(); });
const spines = createSpines(document.querySelector('.tree'));
initMenuGroups(document.querySelector('.tree'), { open: $('treeOpen'), close: $('treeClose') });
const values = {};
for (const [key, c] of Object.entries(CALCS)) {
  values[key] = { ...defaultsOf(c), ...(store.values?.[key] || {}) };
}
// Another tab may have the site open too: a save joins what each of them changed (tab-save.js). The prices of the past can be loaded again.
const tabSave = createTabSave({ free: () => localStorage.removeItem(HISTORY_KEY) });
tabSave.start(buildData(values, store));
let persistTimer = 0, ringTimer = 0;
// While a slider moves, the state is saved once it rests (it holds the whole budget too, so it is large).
function persistSoon() { clearTimeout(persistTimer); persistTimer = setTimeout(() => persist(), 250); }
window.addEventListener('pagehide', () => { if (persistTimer) persist(); });
// what: 'prices' when only live prices came in, which is no reason to write the file again.
function persist(what) {
  clearTimeout(persistTimer); persistTimer = 0;
  const { version, values: stored, ...preserved } = store;
  store = buildData(Object.fromEntries(Object.keys(CALCS).map(k => [k, values[k]])), preserved);
  const kept = tabSave.save(store);
  if (kept.state) takeFromTab(kept.state);
  sayUnsaved(!kept.ok);
  if (what !== 'prices') { siteFile?.save(); clearTimeout(ringTimer); ringTimer = setTimeout(() => budgetView.live.sync(), 300); }
}

// What another tab changed is taken in here. The screen is drawn again once the action that saved is over.
let tabParts = null;
function takeFromTab(next) {
  const parts = partsChanged(next, buildData(values, store)), { version, values: theirs, ...rest } = next;
  if (parts.includes('values')) for (const [key, c] of Object.entries(CALCS)) values[key] = { ...defaultsOf(c), ...(theirs[key] || {}) };
  store = buildData(theirs, rest);
  if (!tabParts) { tabParts = new Set(); setTimeout(() => { const all = tabParts; tabParts = null; redrawParts(all); }); }
  for (const p of parts) tabParts.add(p);
}
// When this tab is returned to, or is seen beside the other one; not in the middle of typing or of an open window.
let lookTimer = 0;
function lookAtTabs() {
  clearTimeout(lookTimer);
  if (document.visibilityState === 'hidden') return;
  if (inTheMiddle()) { lookTimer = setTimeout(lookAtTabs, 3000); return; }
  const next = tabSave.pull(buildData(values, store));
  if (next) takeFromTab(next);
}
let typed = 0;
document.addEventListener('input', () => { typed = Date.now(); }, true);
const inTheMiddle = () => !!document.querySelector('dialog[open], :is(.float-panel, #txPanel):not([hidden]) form, #txForm:not([hidden]):focus-within') || Date.now() - typed < 8000;
window.addEventListener('storage', e => { if (e.key === STORAGE_KEY) lookAtTabs(); });
document.addEventListener('visibilitychange', lookAtTabs);
window.addEventListener('pageshow', e => { if (e.persisted) lookAtTabs(); });
// The browser did not keep the last change: it is said at once and stays until a save succeeds.
function sayUnsaved(on) {
  let el = $('unsaved');
  if (!on) { el?.classList.remove('is-on'); return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'unsaved'; el.className = 'quick-toast'; el.setAttribute('role', 'alert');
    el.innerHTML = '<span></span><button type="button" data-copy>הורדת גיבוי</button><button type="button" data-again>ניסיון נוסף</button>';
    el.addEventListener('click', e => { if (e.target.closest('[data-copy]')) downloadBackup(); else if (e.target.closest('[data-again]')) persist(); });
    document.body.append(el);
  }
  const says = siteFile?.status().state === 'ok' ? `הדפדפן לא שומר את השינויים. הם נכתבים רק לקובץ ${SITE_FILE}.` : 'השינויים האחרונים לא נשמרו בדפדפן. סגירת הדף תמחק אותם.';
  if (el.firstChild.textContent !== says) el.firstChild.textContent = says;
  el.classList.add('is-on');
}

// ── The sliders. Each value has a default (its own, or one the user kept: store.resetPoints, the old site's key) ──
let sliders = new Map(); // field → its slider, for the open calculator
const customDefault = (key, id) => { const v = store.resetPoints?.[key]?.[id]; return typeof v === 'number' && Number.isFinite(v) ? v : null; };
const defaultOf = (key, f) => clamp(customDefault(key, f[0]) ?? f[5], f[2], f[3]);
const patchTab = (part, key, value) => { store[part] = { ...store[part], [key]: value }; };
// The ranges of sliders the user set by hand (a long press): store.sliderRanges[screen][field].
const rangeOf = (key, id) => store.sliderRanges?.[key]?.[id];
function keepRange(key, id, r) {
  const { [id]: was, ...rest } = store.sliderRanges?.[key] || {};
  patchTab('sliderRanges', key, r ? { ...rest, [id]: r } : rest);
  persistSoon();
}
// The equity cannot be more than the price.
const topOf = (key, f, v = values[key]) => (key === 'mortgage' && f[0] === 'equity' ? Math.min(f[3], Math.max(1, v.price)) : f[3]);

// What seldom changes in each calculator: one line that says it, and a small window over the page to change it.
// say gets a reader of the fields: their value with its unit, or '' when it is not on screen or is zero and `none` is asked for.
const FOLDED = {
  position: { fields: ['account', 'maxPos', 'maxPosAmt', 'fee', 'fx'], icon: 'briefcase', say: v => `תיק ${v('account')} · עד ${v('maxPos') || v('maxPosAmt')} בפוזיציה · עמלה ${v('fee')}` },
  mortgage: { fields: ['extra'], icon: 'plus', say: v => `תשלום נוסף בחודש: ${v('extra', 'ללא')}` },
  loan: { fields: ['extra'], icon: 'plus', say: v => `תשלום נוסף בחודש: ${v('extra', 'ללא')}` },
  index: { fields: ['fees', 'inflation'], icon: 'sliders-horizontal', say: v => `דמי ניהול ${v('fees')} · אינפלציה ${v('inflation')}` },
};
const accountPop = bindPop($('accountBox'), $('accountPop')), plannedPop = bindPop($('plannedBox'), $('planned')), yearlyPop = bindPop($('yearlyBox'), $('yearly')), allocPop = bindPop($('allocOpen'), $('alloc'));
function buildForm(key) {
  const c = CALCS[key], form = $('calcForm'), saving = GOAL_CALCS.includes(key);
  const fields = saving ? [...c.fields].sort((a, b) => (b[0] === 'goal') - (a[0] === 'goal')) : fieldsNow(key), isPos = key === 'position';
  builtShape = formShape(key);
  sliders = new Map();
  form.classList.add('is-position');
  form.classList.toggle('has-words', !isPos);   // units that are words take a wider square
  $('accountSliders').classList.toggle('has-words', !isPos);
  for (const p of [accountPop, plannedPop, yearlyPop, allocPop]) p.close();
  const rows = fields.map(f => {
    const [id, label, min, max] = f, unit = unitNow(key, f);
    const s = createSliderField(
      { id, label, unit, min, max, scale: scaleOf(key, f), value: values[key][id], def: defaultOf(key, f), lock: !saving ? '' : id === 'goal' ? 'goal' : 'value', unitBtn: isPos ? modeSwitch(values.position, id, unit, signOf(curOf(key))) : fixedUnit(unit), range: rangeOf(key, id) },
      { change: (v, how) => changeValue(id, v, how), settle: endStep, range: r => keepRange(key, id, r), keep: () => keepDefault(id), lock: () => (id === 'goal' ? toggleGoal() : togglePin(id)) });
    sliders.set(id, s);
    return s.el;
  }), folded = FOLDED[key], ofAccount = el => !!folded?.fields.includes(el.dataset.field);
  form.replaceChildren(...rows.filter(el => !ofAccount(el)));
  $('accountSliders').replaceChildren(...rows.filter(ofAccount));
  $(isPos ? 'accountTools' : 'dataTools').prepend($('linksOpen'));
  if (saving) sliders.get('goal').el.insertAdjacentHTML('afterend', `<div class="goal-options" id="goalOptions" data-fold hidden><div>
    <span class="goal-ask" id="goalAsk">מה לחשב לפי היעד?</span>
    <div class="inv-chips" role="group" aria-labelledby="goalAsk">${SOLVE_CHOICES.map(([id, label]) => `<button type="button" class="inv-chip" data-solve="${id}">${label}</button>`).join('')}</div>
    <p class="goal-feedback" id="goalFeedback" role="status"></p></div></div>`);
  if (saving) buildPlannedSliders();
  $('positionTools').hidden = $('positionLog').hidden = key !== 'position';
  $('paperBox').hidden = $('accountTools').hidden = !isPos;
  $('accountBox').hidden = !folded;
  if (folded) $('accountBox').firstElementChild.innerHTML = icon(folded.icon);
  $('plannedBox').hidden = !saving;
  $('yearlyBox').hidden = $('allocOpen').hidden = key !== 'budget';
  $('calcView').classList.toggle('is-trade', isPos);
  $('calcView').classList.toggle('is-budget', key === 'budget');
  if (!isPos) $('positionSaved').hidden = true;
  $('posRisks').hidden = $('positionKeep').hidden = !isPos;
  $('scenarioName').parentElement.hidden = isPos;
  $('scenarioName').placeholder = `שם התרחיש${CALCS[key].example ? ', למשל: ' + CALCS[key].example : ''}`;
  $('schedule').hidden = isPos || key === 'budget';
  $('paperHead').hidden = key !== 'position' || !values.position.symbol;
}
// Everything the sliders show, from the state.
function syncForm(smooth) {
  if (formShape(current) !== builtShape) buildForm(current);
  const hints = current === 'position' ? positionHints(positionIn(values.position, curOf('position'))) : {};
  if (current === 'position') { syncPosition(); drawPlanCap(); drawAtr(); } else { $('positionCap').hidden = $('posParts').hidden = true; $('calcView').classList.remove('has-parts'); }
  if (FOLDED[current]) $('accountSum').innerHTML = FOLDED[current].say((id, none) => {
    const f = fieldsNow(current).find(x => x[0] === id), v = values[current][id];
    return !f ? '' : none && !v ? none : `<bdi dir="ltr">${withUnit(v, unitNow(current, f))}</bdi>`;
  });
  const plan = planOf(store, current), pinned = pinnedOf(store, current), linked = linksOf(store, current);
  for (const f of fieldsNow(current)) {
    const id = f[0], s = sliders.get(id), top = topOf(current, f);
    s.setMax(Math.min(scaleOf(current, f).hi, top), top);
    s.set(values[current][id], { smooth });
    s.setHint(hints[id]);
    s.setDefault(Math.min(defaultOf(current, f), top), customDefault(current, id) !== null);
    if (linked[id]) s.setState('linked');
    else if (GOAL_CALCS.includes(current)) s.setState(plan.locked && id === plan.solve ? 'computed' : pinned.includes(id) || (plan.locked && id === 'goal') ? 'locked' : 'free');
    else s.setState('free');
  }
  const locks = pinned.length + (plan.locked ? 1 : 0);
  $('unlockBtn').hidden = !locks;
  $('unlockCount').textContent = locks;
  if (!GOAL_CALCS.includes(current)) return;
  $('goalOptions').hidden = !plan.locked;
  $('goalOptions').querySelectorAll('[data-solve]').forEach(b => { b.disabled = pinned.includes(b.dataset.solve) || !!linked[b.dataset.solve]; b.setAttribute('aria-pressed', String(b.dataset.solve === plan.solve)); });
}

// ── Locks: a value held still, or the goal held and one value solved for it (goal-lock.js) ──
const goalLocked = key => planOf(store, key).locked;
function applyGoal(key = current) {
  const plan = planOf(store, key);
  if (!plan.locked) return;
  const held = [...pinnedOf(store, key), ...Object.keys(linksOf(store, key))];
  const r = solveGoal({ fields: CALCS[key].fields, values: values[key], solve: plan.solve, pinned: held, events: eventsOf(key), fee: key === 'index' ? values.index.fees : 0, sign: signOf(curOf(key)) });
  if (r.field && r.field !== plan.solve) patchTab('goalPlans', key, { ...plan, solve: r.field });
  if (r.field) values[key] = { ...values[key], [r.field]: r.value };
  if (key !== current) return;
  const note = $('goalFeedback');
  note.textContent = r.message;
  note.dataset.tone = r.reached ? 'good' : 'warn';
}
const manualsOf = key => Object.fromEntries(SOLVE_CHOICES.map(([id]) => [id, values[key][id]]));
function toggleGoal() {
  const plan = planOf(store, current), locked = !plan.locked;
  pushUndo();
  patchTab('goalManuals', current, locked ? manualsOf(current) : null);
  patchTab('goalPlans', current, { ...plan, locked });
  render({ smooth: true });
}
function togglePin(id) {
  const pinned = pinnedOf(store, current);
  pushUndo();
  patchTab('goalPinned', current, pinned.includes(id) ? pinned.filter(x => x !== id) : [...pinned, id]);
  render({ smooth: true });
}
$('unlockBtn').addEventListener('click', () => {
  pushUndo();
  patchTab('goalPinned', current, []);
  patchTab('goalManuals', current, null);
  patchTab('goalPlans', current, { ...planOf(store, current), locked: false });
  render();
});
// Another value is solved: the one solved until now goes back to what it was.
$('calcForm').addEventListener('click', e => {
  const b = e.target.closest('[data-solve]');
  if (!b || b.getAttribute('aria-pressed') === 'true') return;
  const plan = planOf(store, current), before = store.goalManuals?.[current]?.[plan.solve];
  pushUndo();
  if (Number.isFinite(before)) values[current] = { ...values[current], [plan.solve]: before };
  patchTab('goalPlans', current, { ...plan, solve: b.dataset.solve });
  render({ smooth: true });
});
$('calcForm').addEventListener('submit', e => e.preventDefault());
// The value now becomes the default; asked again at that same value, the original default returns.
function keepDefault(id) {
  const f = CALCS[current].fields.find(x => x[0] === id), v = values[current][id];
  const { [id]: was, ...rest } = store.resetPoints?.[current] || {};
  patchTab('resetPoints', current, was === v || v === f[5] ? rest : { ...rest, [id]: v });
  persist();
  syncForm();
}
function changeValue(id, v, how) {
  const f = CALCS[current].fields.find(x => x[0] === id), next = { ...values[current], [id]: clamp(v, f[2], topOf(current, f)) };
  if (current === 'mortgage') next.equity = Math.min(next.equity, next.price);
  if (current === 'position' && id === 'entry') next.live = false;   // a price of the user's own: it no longer follows the market
  if (current === 'position' && id === 'fx') next.fxLive = false;
  pushUndo(id, how);
  values[current] = next;
  if (goalLocked(current) && store.goalManuals?.[current]) patchTab('goalManuals', current, { ...store.goalManuals[current], [id]: next[id] });
  if (how === 'drag' || how === 'key') { sliders.get(id).set(next[id]); renderSoon(); } else render({ smooth: true });
}
let renderFrame = 0;
function renderSoon() { if (!renderFrame) renderFrame = requestAnimationFrame(() => { renderFrame = 0; render({ soon: true }); }); }

// ── Undo (ביטול פעולה אחרונה): each change of a calculator's inputs is one step, up to 50 ──
const undoStack = [];
const undoBtn = $('undoBtn');
const LOCK_PARTS = ['goalPlans', 'goalPinned', 'goalManuals', 'links', 'events', 'advanced'];
// One drag, or a quick run of arrow presses on one slider, is one step.
let openStep = null;
function endStep() { if (openStep) openStep.until = performance.now(); }
function pushUndo(id = '', how = '', key = current) {
  const now = performance.now(), tag = key + '.' + id;
  const same = id && openStep?.tag === tag && now < openStep.until;
  if (!same) {
    undoStack.push({ key, before: { ...values[key] }, locks: LOCK_PARTS.map(p => store[p]?.[key]), goals: store.allocation, splits: store.budgetSplits });
    if (undoStack.length > 50) undoStack.shift();
    updateUndo();
  }
  openStep = { tag, until: how === 'drag' ? Infinity : how === 'key' ? now + 700 : 0 };
}
function undo() {
  const step = undoStack.pop();
  if (!step) return;
  openStep = null;
  values[step.key] = step.before;
  step.locks?.forEach((v, i) => patchTab(LOCK_PARTS[i], step.key, v));
  if (step.key === 'budget') { if (step.goals) store.allocation = step.goals; else delete store.allocation; if (step.splits) store.budgetSplits = step.splits; else delete store.budgetSplits; }
  persist();
  if (step.key === current) render({ smooth: true });
  updateUndo();
}
// The button in the top bar undoes on the screen that is open: a calculator, or the budget (which has its own steps).
const areaNow = () => ['calc', 'portfolio', 'budgets', 'growth', 'home', 'quiz', 'training', 'calendar', 'list'].find(a => !$(a + 'View').hidden);
const planOpen = () => areaNow() === 'portfolio' && portfolioView.view() === 'plan';   // it has steps of its own (plan-view.js)
function updateUndo() { const a = areaNow(); undoBtn.disabled = !(a === 'calc' ? undoStack.length : a === 'budgets' ? budgetView.canUndo() : planOpen() && portfolioView.plan.canUndo()); }
undoBtn.addEventListener('click', () => (areaNow() === 'budgets' ? budgetView.undo() : planOpen() ? portfolioView.plan.undo() : areaNow() === 'calc' && undo()));
// ── Export of the screen that is open (page-export.js) ──
const screenView = () => $(areaNow() + 'View');
function screenName() {
  const tab = screenView().querySelector('.area-tabs [aria-selected="true"], #trainTabs [aria-selected="true"]') || $('topTools').querySelector('[aria-selected="true"]'), title = $('topTitle').querySelector('h1').textContent.trim(), sub = tab?.textContent.trim();
  // What was chosen for the whole screen, as a month or a card, is part of its name.
  const picked = [...$('topTools').querySelectorAll('select'), ...(areaNow() === 'budgets' && $('budMonth').checkVisibility() ? [$('budMonth')] : [])].filter(s => s.checkVisibility() && (s.selectedIndex > 0 || s.id === 'budMonth')).map(s => s.selectedOptions[0]?.textContent.trim());
  return [title, sub !== title && sub, ...picked].filter(Boolean).join(', ');
}
const fileName = () => `ANAV-${screenName().replace(/[\\/:*?"<>|]/g, '')}-${new Date().toLocaleDateString('sv')}`;
function exportPage(kind) {
  const view = screenView();
  openAll(view);
  if (kind === 'pdf') { printPage(fileName(), screenName()); return; }
  try { download(xlsxOf(joinSheets([{ title: screenName(), sheets: [...pageSheets(view, screenName()), ...(areaNow() === 'growth' ? growthView.tables().map(t => ({ name: t.name, table: true, rows: tableRows(t.head, t.rows) })) : [])] }])), fileName() + '.xlsx'); }
  catch (err) { tell('לא ניתן לייצא את הדף ל־Excel: ' + err.message); }
}
const EXPORT_MENU = `<small>ייצוא הדף הזה</small><button type="button" data-pick="pdf">${icon('printer')} PDF, דרך חלון ההדפסה</button><button type="button" data-pick="excel">${icon('file-spreadsheet')} Excel</button>`;
$('pageExport').addEventListener('click', () => openMenu($('pageExport'), EXPORT_MENU, exportPage));
$('printBtn').addEventListener('click', () => exportPage('pdf'));
// ── Export to Excel (export-files.js): everything, one part of the site, or only what came from the chosen files ──
function download(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
const EXPORTS = {
  budget: ['הוצאות', () => budgetView.sheets()],
  portfolio: ['השקעות', () => portfolioView.sheets()],
  calculators: ['מחשבונים', () => {
    for (const key of Object.keys(CALCS)) { followLinks(key); applyGoal(key); }
    return calculatorSheets(store, CALCS, values, (key, v) => computeOf(key, v, eventsOf(key)), { curOf, unitIn });
  }],
};
function saveExcel(make) {
  try { const groups = make(); download(xlsxOf(joinSheets(groups)), (groups.length === 1 ? `ANAV-${groups[0].title}-` : 'ANAV-') + new Date().toLocaleDateString('sv') + '.xlsx'); files.say('קובץ ה־Excel ירד.'); }
  catch (err) { tell('לא ניתן לייצא ל־Excel: ' + err.message); }
}
function exportExcel() {
  const months = Object.keys(store.budget?.months || {}).length, pf = store.portfolio, n = (pf?.transactions || []).length;
  openExport([
    { id: 'budget', title: 'הוצאות וחיובים', text: months ? many(months, 'חודש אחד', 'חודשים') : 'אין עדיין נתונים', empty: !months },
    { id: 'portfolio', title: 'השקעות', text: n ? many(n, 'פעולה אחת', 'פעולות') : 'אין עדיין נתונים', empty: !n && !(pf?.snapshots || []).length },
    { id: 'calculators', title: 'מחשבונים ופנקס' },
  ], ids => saveExcel(() => ids.map(id => ({ title: EXPORTS[id][0], sheets: EXPORTS[id][1]() }))));
}
function exportFiles(keys) {
  const { budget, ids, unknown } = dataOfFiles(store, keys), groups = [...(budget ? [{ title: 'הוצאות', sheets: budgetView.sheets(budget) }] : []), ...(ids.size ? [{ title: 'השקעות', sheets: portfolioView.sheets(ids) }] : [])];
  if (!groups.length) { tell(unknown ? 'הקבצים האלה יובאו בגרסה קודמת, ולכן לא ידוע אילו פעולות הגיעו מהם. אפשר לייצא את כל ההשקעות.' : 'בקבצים שנבחרו אין נתונים לייצוא.'); return; }
  saveExcel(() => groups);
}
document.addEventListener('keydown', e => {
  // On the budget screen its own undo handles Ctrl+Z (budget-view.js), so the calculators' undo stays put.
  if (areaNow() !== 'calc') return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ' && !document.activeElement?.matches('textarea, input:not([type=range])')) {
    e.preventDefault(); undo();
  }
});

// smooth: the sliders glide to their new values (a reset, an undo, a typed value); soon: a slider is moving.
function render({ smooth = false, soon = false } = {}) {
  const c = CALCS[current];
  // What the open calculator takes from others cannot change while its own slider moves.
  if (!soon) followLinks(current);
  applyGoal();
  const s = values[current];
  syncForm(smooth);
  if (soon) persistSoon(); else { persist(); renderLinks(); }
  $('pageTitle').textContent = c.title;
  $('pageSub').textContent = c.subtitle;
  renderNotes();
  if (!soon || current !== 'position') renderScenarios(); else drawNow();
  renderRisks();
  renderPlanned();
  renderYearly();
  renderAlloc();
  $('compareNote').innerHTML = '';
  let res = computeOf(current, s, eventsOf(current));
  if (!res) {
    $('formNote').textContent = 'בדוק את הנתונים: הערכים חייבים להיות חיוביים ומתאימים לטווח.';
    $('kpis').innerHTML = '';
    $('chart').innerHTML = '';
    $('scheduleBody').innerHTML = '';
    return;
  }
  $('formNote').textContent = '';
  if (res.cards) morph($('kpis'), res.cards); else drawKpis(res.kpis);
  const leftCard = $('kpis').querySelector('.kpi-value'), tone = current === 'budget' ? leftTone(res.table.map(([, , label, val]) => [label, val])) : '';
  leftCard.classList.toggle('is-gain', tone === 'gain'); leftCard.classList.toggle('is-loss', tone === 'loss');
  if (current === 'position' && fitChart()) res = computeOf(current, s);
  const rival = comparedOf(current), other = rival && computeOf(current, rival.values, inputsOf(current, rival));
  if (other) $('compareNote').innerHTML = compareText(rival.name, res, other);
  drawAverages();
  $('chartTitle').textContent = res.chartTitle || (res.series ? CALCS[current].chart || 'לאורך זמן' : 'לאן הולך הכסף?');
  $('schedule').style.setProperty('--rows', res.table.length + 1);
  if (res.series) {
    drawChart({ series: res.series, max: res.seriesMax, deposits: res.deposits, goal: res.goal, changes: res.deposits && eventsOf(current), rival: other?.series });
    // In a plan that is saved into, what was put in and what was earned are two columns.
    const sign = signOf(curOf(current)), put = !!res.deposits;
    $('scheduleHead').innerHTML = `<tr><th>שנה</th>${put ? '<th>הופקד בשנה</th>' : ''}${put ? `<th>${res.table[0]?.[2] || ''}</th><th>שווי בסוף השנה (${sign})</th>` : `<th>יתרה בסוף השנה (${sign})</th><th>${res.table[0]?.[2] || ''}</th>`}</tr>`;
    $('scheduleBody').innerHTML = res.table.map(([y, end, label, val, paid]) => {
      const cell = v => `<td class="num">${v < 0 ? `<bdi dir="ltr">−${money(-v)}</bdi>` : money(v)}</td>`;
      return `<tr><td>${y}</td>${put ? cell(paid) + cell(val) + cell(end) : cell(end) + cell(val)}</tr>`;
    }).join('');
  } else {
    // A calculator without a time series: the budget's chart says where the money goes, so there is no table that says it again.
    const parts = res.table.map(([, , label, val]) => [label, val]);
    if (res.chart) morph($('chart'), res.chart);
    else drawFlow(parts);
  }
}

// The first result of both, and the difference: what is on the screen now, less the scenario.
function compareText(name, now, other) {
  const [label, a] = now.kpis[0], [wasLabel, b] = other.kpis[0], sum = typeof a === 'number' && typeof b === 'number';
  const line = now.series && other.series ? '<li><i style="background:var(--accent)"></i>הנתונים כאן</li><li><i class="is-dashed"></i>' + escapeHtml(name) + '</li>' : '';
  // The budget says "left" or "over" with the same positive number, so different names are not subtracted.
  const gap = sum && label === wasLabel ? ` (הפרש ${a < b ? '\u200e−' : a > b ? '\u200e+' : ''}${money(Math.abs(a - b))})` : '';
  return (line ? `<ul class="ch-legend">${line}</ul>` : '') + `<p class="sub">${escapeHtml(label)}: ${show(a)}. בתרחיש "${escapeHtml(name)}"${label === wasLabel ? '' : ', ' + escapeHtml(wasLabel)}: ${show(b)}${gap}.</p>`;
}

// The result cards stay in place while their numbers change, so a slider can move without the cards being rebuilt.
function drawKpis(kpis) {
  const cards = [...$('kpis').querySelectorAll(':scope > .kpi')];
  if (cards.length === kpis.length && kpis.every(([, , note], i) => !!note === !!cards[i].children[2])) {
    kpis.forEach(([label, v, note], i) => {
      cards[i].children[0].textContent = label;
      cards[i].children[1].textContent = show(v);
      if (cards[i].children[2]) cards[i].children[2].innerHTML = note || '';
    });
    return;
  }
  $('kpis').innerHTML = kpis.map(([label, v, note]) =>
    `<article class="card kpi"><span class="kpi-label">${label}</span><strong class="kpi-value">${show(v)}</strong>${note ? `<small class="kpi-note">${note}</small>` : ''}</article>`
  ).join('');
}

// The balance over the years (balance-chart.js), in the size of its box. With the same number of points it bends to its new shape (CSS).
let lastChart = null, chartAt = null;
new ResizeObserver(() => { if ($('chart').querySelector('svg.balance')) drawChart(lastChart); else if (current === 'budget' && lastFlow && $('chart').querySelector('svg.flow')) drawFlow(lastFlow); }).observe($('chart'));
function drawChart(plan) {
  const box = $('chart');
  lastChart = { ...plan, w: box.clientWidth || 520, h: box.clientHeight || 260 };
  chartAt = null;
  morph(box, balanceChart(lastChart, { sign: signOf(curOf(current)), money }));
}
// What the chart says at one month: a line through it and a small window beside it.
function pointChart(m) {
  const svg = $('chart').querySelector('svg.balance'), tip = $('chart').querySelector('.chart-tip');
  if (!svg || !tip) return;
  const { series, deposits, rival } = lastChart, cross = svg.querySelector('.chart-cross');
  if (m === null) { chartAt = null; tip.hidden = true; cross.setAttribute('visibility', 'hidden'); return; }
  const P = balancePlot(lastChart), row = (label, v) => `<span>${label}<strong><bdi>${money(v)}</bdi></strong></span>`, x = P.x(m), y = Math.floor(m / 12), rest = m % 12;
  chartAt = m;
  cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
  tip.innerHTML = `<b>${!m ? 'היום' : !rest ? 'סוף שנה ' + y : `שנה ${y + 1}, חודש ${rest}`}</b>`
    + (m < series.length ? row(deposits ? 'שווי' : 'יתרה', series[m]) + (deposits ? row('הפקדות', deposits[m]) + row(series[m] < deposits[m] ? 'הפסד' : 'רווח', Math.abs(series[m] - deposits[m])) : '') : '')
    + (rival && m < rival.length ? row('בתרחיש', rival[m]) : '');
  tip.hidden = false;
  const width = $('chart').clientWidth;
  tip.style.left = Math.round(Math.max(4, Math.min(width - tip.offsetWidth - 4, x + (x > width / 2 ? -tip.offsetWidth - 14 : 14)))) + 'px';
}
const chartMonths = () => monthsOf(Math.max(lastChart.series.length, lastChart.rival?.length || 0) - 1);
$('chart').addEventListener('pointermove', e => {
  const svg = e.target.closest('svg.balance');
  if (!svg) return;
  const at = balancePlot(lastChart).monthAt(e.clientX - svg.getBoundingClientRect().left);
  pointChart(chartMonths().reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)));
});
$('chart').addEventListener('pointerleave', () => pointChart(null));
$('chart').addEventListener('focusout', () => pointChart(null));
$('chart').addEventListener('keydown', e => {
  const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (!dir || !e.target.matches('svg.balance')) return;
  e.preventDefault();
  const all = chartMonths();
  pointChart(chartAt === null ? all[dir > 0 ? 0 : all.length - 1] : all[Math.min(all.length - 1, Math.max(0, all.indexOf(chartAt) + dir))]);
});

// ── Scenarios (תרחישים): saved inputs per calculator, compared on their results. Same shape as the old app. ──
// A position is a scenario of its calculator: the same record, saved and opened from the top of its screen as well.
const MAX_SCENARIOS = 12, MAX_POSITIONS = 60, topScenarios = () => (current === 'position' ? MAX_POSITIONS : MAX_SCENARIOS);
// Planned deposits (שינויים עתידיים בהפקדות) per calculator: [{ month, type: 'monthly'|'once', amount }], month 1 = first month.
// The budget's yearly expenses, in the old site's place: advanced.budget.annualItems [{ id, title, amount }].
const MAX_YEARLY = 30;
const eventsOf = key => (GOAL_CALCS.includes(key) ? (store.events?.[key] || []) : key === 'budget' ? yearlyOf(store.advanced?.budget) : []);
const yearlyOf = part => (Array.isArray(part?.annualItems) ? part.annualItems : []).filter(x => x && typeof x.title === 'string' && Number(x.amount) > 0).slice(0, MAX_YEARLY);
const inputsOf = (key, rec) => (key === 'budget' ? yearlyOf(rec.advanced) : Array.isArray(rec.events) ? rec.events : []);
// The scenario the open calculator is compared with (compareIds, the old site's key): a dashed line, and a sentence.
// On a phone the list that stops the comparison is not there, so neither is the comparison.
// The saved positions are in one table with the open one, so there is nothing to switch on.
const comparedOf = key => (isLite() || key === 'position' ? null : scenariosOf(key).find(x => x.id === store.compareIds?.[key])) || null;
const scenariosOf = key => (store.scenarios?.[key] || []);
function renderScenarios() {
  if (current === 'position') { renderPositions(); return; }
  const list = scenariosOf(current);
  const kpiLabels = (computeOf(current, values[current], eventsOf(current)) || { kpis: [] }).kpis.map(([label]) => label);
  const rows = list.map(rec => {
    const r = computeOf(current, rec.values, inputsOf(current, rec)), on = rec.id === store.compareIds?.[current];
    const cells = kpiLabels.map((label, i) => `<td class="num" data-label="${label}">${r ? show(r.kpis[i][1]) : '–'}</td>`).join('');
    return `<tr><td>${escapeHtml(rec.name)}</td>${cells}<td><button type="button" class="subtle" data-scenario-compare="${rec.id}" aria-pressed="${on}">${on ? 'הפסקת השוואה' : 'השוואה'}</button> <button type="button" class="subtle" data-scenario-load="${rec.id}">טעינה</button> <button type="button" class="subtle" data-scenario-delete="${rec.id}">מחיקה</button></td></tr>`;
  }).join('');
  $('scenariosTitle').textContent = 'תרחישים';
  $('scenarios').querySelector('.sub').textContent = 'אפשר לשמור את הנתונים הנוכחיים, לחזור אליהם ולהשוות. עד 12 תרחישים לכל מחשבון.';
  $('scenarioHead').innerHTML = `<tr><th>תרחיש</th>${kpiLabels.map(l => `<th>${l}</th>`).join('')}<th></th></tr>`;
  $('scenarioBody').innerHTML = rows || `<tr><td colspan="${kpiLabels.length + 2}">אין תרחישים שמורים למחשבון הזה.</td></tr>`;
}
// The open position and under it the saved ones, the newest first. Each saved one is in the currency it was saved in.
const cellsIn = (kpis, cur) => kpis.map(([, v]) => (typeof v === 'number' ? (Number.isFinite(v) ? signOf(cur) + fmt.format(Math.round(v)) : '–') : String(v)));
function renderPositions() {
  const list = scenariosOf('position').slice().reverse(), now = computeOf('position'), labels = now.kpis.map(([l]) => l);
  const row = (kpis, cur) => cellsIn(kpis, cur).map((t, i) => `<td class="num" data-label="${labels[i]}">${t}</td>`).join('');
  $('scenariosTitle').textContent = 'פוזיציות שמורות';
  $('scenarios').querySelector('.sub').textContent = 'הפוזיציה שפתוחה עכשיו, ומתחתיה השמורות.';
  $('scenarioHead').innerHTML = `<tr><th>פוזיציה</th>${labels.map(l => `<th>${l}</th>`).join('')}<th></th></tr>`;
  $('scenarioBody').innerHTML = `<tr class="is-now"><td>עכשיו: <bdi>${escapeHtml(values.position.symbol || 'בלי נייר')}</bdi></td>${row(now.kpis, curOf('position'))}<td></td></tr>` + (list.map(rec => {
    const cur = rec.cur || curOf('position'), name = escapeHtml(rec.name);
    return `<tr><td><bdi>${name}</bdi></td>${row(CALCS.position.compute({ ...defaultsOf(CALCS.position), ...rec.values }, [], cur).kpis, cur)}<td><span class="row-tools"><button type="button" class="icon-btn sq" data-scenario-load="${rec.id}" title="פתיחה" aria-label="פתיחת ${name}">${icon('folder-open')}</button><button type="button" class="icon-btn sq" data-scenario-delete="${rec.id}" title="מחיקה" aria-label="מחיקת ${name}">${icon('trash-2')}</button></span></td></tr>`;
  }).join('') || `<tr><td colspan="${labels.length + 2}">אין עדיין פוזיציות שמורות.</td></tr>`);
  drawSavedPositions();
}
// While a slider or a line moves only the numbers of the open one change.
function drawNow() {
  const row = $('scenarioBody').querySelector('.is-now');
  if (row) cellsIn(computeOf('position').kpis, curOf('position')).forEach((t, i) => { const td = row.children[i + 1]; if (td.textContent !== t) td.textContent = t; });
}
// The same trade at other risks. A press takes the risk of its row.
function renderRisks() {
  if (current !== 'position') return;
  const cur = curOf('position'), sum = v => signOf(cur) + fmt.format(Math.round(v)), top = topOf('position', CALCS.position.fields.find(f => f[0] === 'risk'));
  morph($('riskRows'), riskLadder(values.position, cur, innerHeight >= 950 ? 5 : 3, top).map(({ pct, on, p }) =>
    `<tr class="${on ? 'is-now' : ''}"><td><button type="button" class="risk-pick" data-risk="${pct}" aria-pressed="${on}" title="${on ? 'הסיכון עכשיו' : 'מעבר לסיכון הזה'}"><bdi dir="ltr">${pct}%</bdi></button></td><td class="num">${p.units}${p.limit === 'cap' ? ' <small title="הכמות נעצרה בתקרה לפוזיציה">בתקרה</small>' : ''}</td><td class="num">${p.qty > 0 ? sum(p.valueIls) : '–'}</td><td class="num">${p.qty > 0 ? sum(p.loss) : '–'}</td><td class="num">${p.qty > 0 ? sum(p.gain) : '–'}</td></tr>`).join(''));
}
$('riskRows').addEventListener('click', e => {
  const b = e.target.closest('[data-risk]');
  if (!b || b.getAttribute('aria-pressed') === 'true') return;
  const pct = Number(b.dataset.risk), s = values.position;
  if (s.riskBy === 'amt') changeValue('riskAmt', Math.round(s.account * pct) / 100); else changeValue('risk', pct);
});
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
const rowKey = tr => tr.querySelector('[data-scenario-load]')?.dataset.scenarioLoad || tr.className;
// The saved positions, above the sliders: one press opens one.
function drawSavedPositions() {
  const list = current === 'position' ? scenariosOf('position') : [], box = $('positionSaved');
  box.hidden = !list.length;
  box.innerHTML = list.length ? `<label class="icon-btn sq" title="פתיחת פוזיציה שמורה">${icon('folder-open')}<b class="sq-count">${list.length}</b><select id="positionOpen" aria-label="פתיחת פוזיציה שמורה"><option value="">פתיחת פוזיציה (${list.length})</option>${list.slice().reverse().map(x => `<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label>` : '';
}
$('positionSaved').addEventListener('change', e => { const rec = scenariosOf('position').find(x => x.id === e.target.value); if (rec) { loadScenario(rec.id); noteDone(`הפוזיציה "${escapeHtml(rec.name)}" נפתחה עם המחיר שנשמר.`); } });
// Beside the card's name, for a few seconds: something was done, and nothing has to follow.
function noteDone(html) {
  const box = $('formNote');
  box.innerHTML = `<span class="note-ok">${html}</span>`;
  const said = box.firstChild;
  setTimeout(() => said.remove(), 5000);
}
$('positionKeep').addEventListener('click', () => $('positionSave').click());
$('positionSave').addEventListener('click', () => {
  const s = values.position, sheet = openSheet({ title: 'שמירת פוזיציה', sub: 'נשמרים כל הנתונים: הנייר, המחיר, הסטופ, היעד והסיכון.', html: `<form><label>שם<input name="name" type="text" maxlength="42" required value="${escapeHtml([s.symbol || 'פוזיציה', new Date().toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })].join(' '))}" /></label><p class="note"><span class="note-ok">שם שכבר קיים יוחלף בנתונים החדשים.</span></p><div class="form-actions"><button type="submit" class="btn-primary">שמירה</button></div></form>` });
  sheet.body.querySelector('input').select();
  sheet.body.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim();
    if (!name) return;
    const kept = scenariosOf('position').filter(x => x.name !== name);
    if (kept.length >= MAX_POSITIONS) { e.target.querySelector('.note').textContent = `אפשר לשמור עד ${MAX_POSITIONS} פוזיציות. אפשר למחוק ישנות בטבלה.`; return; }
    store.scenarios = { ...store.scenarios, position: kept };
    saveScenario(name);
    sheet.close();
    noteDone(`הפוזיציה "${escapeHtml(name)}" נשמרה.`);
    celebrate();
  });
});
// Red is only for what did not work.
const say = (text, wrong) => { $('scenarioMessage').textContent = text; $('scenarioMessage').classList.toggle('note-ok', !wrong); };
$('scenarioSave').addEventListener('click', () => {
  const name = $('scenarioName').value.trim();
  if (!name) { say('צריך לכתוב שם.', true); return; }
  if (scenariosOf(current).length >= topScenarios()) { say(`אפשר לשמור עד ${topScenarios()} למחשבון.`, true); return; }
  saveScenario(name);
  $('scenarioName').value = '';
  say('נשמר.');
});
function saveScenario(name) {
  const list = scenariosOf(current);
  store.scenarios = { ...(store.scenarios || {}), [current]: [...list, { id: 's' + Date.now() + Math.floor(Math.random() * 9999), name: name.slice(0, 42), values: { ...values[current], ...(current === 'position' ? { live: false, fxLive: false } : {}) }, ...(current === 'position' ? { cur: curOf('position') } : {}),
    ...(current === 'budget' ? { advanced: { annualItems: eventsOf('budget') } } : GOAL_CALCS.includes(current) ? { events: eventsOf(current) } : {}),
    lockState: GOAL_CALCS.includes(current) ? { ...planOf(store, current), pinned: pinnedOf(store, current), manuals: store.goalManuals?.[current] || null } : undefined }] };
  persist();
  rearrange($('scenarioBody'), renderScenarios, rowKey);
}
$('scenarioBody').addEventListener('click', e => {
  const load = e.target.closest('[data-scenario-load]'), cmp = e.target.closest('[data-scenario-compare]'), del = e.target.closest('[data-scenario-delete]');
  if (load) loadScenario(load.dataset.scenarioLoad);
  else if (cmp) {
    const id = cmp.dataset.scenarioCompare;
    patchTab('compareIds', current, store.compareIds?.[current] === id ? null : id);
    render();
    document.querySelector(`[data-scenario-compare="${id}"]`)?.focus({ preventScroll: true });
  }
  else if (del) {
    store.scenarios = { ...(store.scenarios || {}), [current]: scenariosOf(current).filter(r => r.id !== del.dataset.scenarioDelete) };
    rearrange($('scenarioBody'), render, rowKey);
  }
});
function loadScenario(id) {
    const rec = scenariosOf(current).find(r => r.id === id);
    if (!rec) return;
    pushUndo();
    values[current] = { ...defaultsOf(CALCS[current]), ...rec.values };
    // Its sums are in the currency it was saved in.
    if (current === 'position' && rec.cur && rec.cur !== curOf('position')) { setSettings({ currency: { ...store.settings?.currency, position: rec.cur } }); syncTopbar(); }
    if (current === 'budget' && rec.advanced) patchTab('advanced', 'budget', { ...store.advanced?.budget, annualItems: yearlyOf(rec.advanced) });
    if (GOAL_CALCS.includes(current) && Array.isArray(rec.events)) patchTab('events', current, rec.events);
    // It brings its own numbers, so nothing here follows another screen any more.
    patchTab('links', current, {});
    // The scenario's own locks, or none: a lock left on from before would change its numbers.
    if (GOAL_CALCS.includes(current)) {
      const l = rec.lockState || {};
      patchTab('goalPlans', current, { locked: l.locked === true, solve: l.solve || 'monthly' });
      patchTab('goalPinned', current, Array.isArray(l.pinned) ? l.pinned : []);
      patchTab('goalManuals', current, l.manuals || null);
    }
    render({ smooth: true });
    say('נטען.');
}

// ── Planned deposits: a list of dated changes, fed into the same futureValue as the chart ──
// Their year, month and amount are set on sliders too.
const planned = {};
function buildPlannedSliders() {
  const years = Math.max(1, Math.ceil(values[current].years));
  const make = (id, label, unit, min, max, hi, step, value) => createSliderField({ id, label, unit, min, max, scale: { lo: min, hi, step }, value, fixed: id !== 'plannedAmount', unitBtn: fixedUnit(unit) },
    { change: (v, how) => planned[id].set(how === 'type' ? Math.round(v) : v, { smooth: how === 'type' || how === 'jump' }) });
  planned.plannedYear = make('plannedYear', 'שנה בחיסכון', 'שנה', 1, years, years, 1, 1);
  planned.plannedMonth = make('plannedMonth', 'חודש בשנה', 'חודש', 1, 12, 12, 1, 1);
  planned.plannedAmount = make('plannedAmount', 'סכום', signOf(curOf(current)), 0, 10000000, 50000, 250, 3000);
  $('plannedSliders').replaceChildren(...Object.values(planned).map(s => s.el));
}
function renderPlanned() {
  const on = GOAL_CALCS.includes(current);
  if (!on) return;
  const years = Math.max(1, Math.ceil(values[current].years));
  if (planned.plannedYear.value > years) planned.plannedYear.set(years);
  planned.plannedYear.setMax(years);
  const list = eventsOf(current);
  $('plannedSum').textContent = 'שינויים בהפקדות: ' + (list.length || 'ללא');
  $('plannedBox').classList.toggle('has-items', !!list.length);
  const label = e => {
    const y = Math.floor((e.month - 1) / 12) + 1, m = ((e.month - 1) % 12) + 1;
    return `${e.type === 'monthly' ? 'הפקדה חודשית חדשה' : 'הפקדה חד־פעמית'}: ${money(e.amount)} · שנה ${y}, חודש ${m}`;
  };
  $('plannedList').innerHTML = list.length
    ? list.slice().sort((a, b) => a.month - b.month).map((e, i) =>
        `<li>${escapeHtml(label(e))} <button type="button" class="subtle" data-planned-delete="${i}">מחיקה</button></li>`).join('')
    : '<li class="note">אין שינויים מתוכננים.</li>';
  plannedPop.place();
}
$('plannedAdd').addEventListener('click', () => {
  const year = planned.plannedYear.value, month = planned.plannedMonth.value, amount = planned.plannedAmount.value;
  const years = values[current].years;
  if (!Number.isInteger(year) || year < 1 || (year - 1) * 12 + month > Math.round(years * 12)) { $('plannedError').textContent = 'השנה חייבת להיות בתוך משך החיסכון.'; return; }
  if (!Number.isInteger(month) || month < 1 || month > 12) { $('plannedError').textContent = 'החודש חייב להיות בין 1 ל-12.'; return; }
  if (!Number.isFinite(amount) || amount < 0) { $('plannedError').textContent = 'הסכום חייב להיות מספר חיובי.'; return; }
  pushUndo();
  store.events = { ...(store.events || {}), [current]: [...eventsOf(current), { month: (year - 1) * 12 + month, type: $('plannedKind').value, amount }] };
  $('plannedError').textContent = '';
  rearrange($('plannedList'), () => render({ smooth: true }));
});
$('plannedList').addEventListener('click', e => {
  const b = e.target.closest('[data-planned-delete]');
  if (!b) return;
  const sorted = eventsOf(current).slice().sort((a, b2) => a.month - b2.month);
  sorted.splice(Number(b.dataset.plannedDelete), 1);
  pushUndo();
  store.events = { ...(store.events || {}), [current]: sorted };
  rearrange($('plannedList'), () => render({ smooth: true }));
});

// ── Yearly expenses of the budget calculator: a twelfth of each counts in the month ──
function renderYearly() {
  if (current !== 'budget') return;
  const list = eventsOf('budget'), total = list.reduce((sum, x) => sum + Number(x.amount), 0);
  $('yearlySum').textContent = 'הוצאות שנתיות: ' + (total ? money(total) : 'ללא');
  $('yearlyBox').classList.toggle('has-items', !!total);
  $('yearlyUnit').textContent = signOf(curOf('budget')) + ' לשנה';
  $('yearlyList').innerHTML = list.map((x, i) => `<li><span>${escapeHtml(x.title)}: ${money(x.amount)} לשנה</span> <button type="button" class="subtle" data-yearly-delete="${i}">מחיקה</button></li>`).join('') || '<li class="note">אין הוצאות שנתיות.</li>';
  $('yearlyTotal').textContent = total ? `סך הכול ${money(total)} לשנה, ${money(total / 12)} בחודש בממוצע.` : '';
  yearlyPop.place();
}
function setYearly(list) {
  pushUndo();
  patchTab('advanced', 'budget', { ...store.advanced?.budget, annualItems: list });
  rearrange($('yearlyList'), () => render({ smooth: true }));
}
$('yearlyForm').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('yearlyName').value.trim(), amount = Number($('yearlyAmount').value), list = eventsOf('budget');
  const error = !title ? 'יש להזין שם להוצאה.' : !(amount > 0 && amount <= 1000000) ? 'הסכום חייב להיות בין 1 ל־1,000,000.' : list.length >= MAX_YEARLY ? `אפשר לשמור עד ${MAX_YEARLY} הוצאות.` : '';
  $('yearlyError').textContent = error;
  if (error) return;
  setYearly([...list, { id: 'a' + Date.now(), title: title.slice(0, 70), amount }]);
  $('yearlyName').value = ''; $('yearlyAmount').value = ''; $('yearlyName').focus();
});
$('yearlyList').addEventListener('click', e => {
  const b = e.target.closest('[data-yearly-delete]');
  if (b) setYearly(eventsOf('budget').filter((_, i) => i !== Number(b.dataset.yearlyDelete)));
});

// ── The split of the budget (פילוח התקציב): each part into items with monthly amounts, the savings into goals ──
// The savings are as in ANAV-OLD 98-allocation-planner.js: changing an amount, deleting a goal or clearing the list sets the
// budget's savings to the goals' total. An expense is only detailed: its sum stays, and what is not in an item is "the rest".
// Adding (at zero) or renaming changes no sum, and changing a sum by hand never changes its split. Each of these is one undo step.
const FIELD_OF = Object.fromEntries(Object.entries(BUDGET_PARTS).map(([id, name]) => [name, id]));
let allocPart = 'savings', allocSliders = [], allocShape = '';
const allocLimit = (part = allocPart) => CALCS.budget.fields.find(f => f[0] === part)[3];
const allocWords = (part = allocPart) => wordsOf(BUDGET_PARTS[part]);
const allocItems = (part = allocPart) => ALLOC.normalize((part === 'savings' ? store.allocation : store.budgetSplits?.[part]) || null, allocLimit(part), values.budget[part], allocWords(part).one).items;
const allocLinked = () => !!linksOf(store, 'budget')[allocPart];   // it follows another screen, so its split does not set it
const allocTone = () => partTone(Object.values(BUDGET_PARTS).map(name => [name]), BUDGET_PARTS[allocPart]);
// The splits by the names of the chart. The yearly expenses are a list already, a twelfth of each in the month.
const budgetSplits = () => ({ ...Object.fromEntries(Object.entries(FIELD_OF).map(([name, id]) => [name, allocItems(id)])), [YEARLY_PART]: eventsOf('budget').map(x => ({ name: x.title, amount: Number(x.amount) / 12 || 0 })) });
function saveAlloc(items, { tag = '', how = '', sync = allocPart === 'savings' } = {}) {
  pushUndo(tag && allocPart + tag, how);
  if (allocPart === 'savings') store.allocation = { version: 2, items };
  else {
    const { [allocPart]: was, ...rest } = store.budgetSplits || {};
    store.budgetSplits = items.length ? { ...rest, [allocPart]: { version: 2, items } } : rest;
  }
  if (sync && !allocLinked()) values.budget = { ...values.budget, [allocPart]: ALLOC.total(items) };
  if (how === 'drag' || how === 'key') renderSoon(); else render({ smooth: true });
}
function renderAlloc() {
  if (current !== 'budget') return;
  const items = allocItems(), sum = ALLOC.total(items), whole = values.budget[allocPart], rest = whole - sum, words = allocWords(), name = BUDGET_PARTS[allocPart], shape = allocPart + signOf(curOf('budget')) + items.length;
  const done = Object.keys(BUDGET_PARTS).filter(id => allocItems(id).length);
  $('allocSum').textContent = 'פילוח: ' + (done.map(id => BUDGET_PARTS[id]).join(', ') || 'ללא');
  $('allocOpen').classList.toggle('has-items', !!items.length);
  $('allocTitle').textContent = 'פילוח: ' + name;
  if (!$('allocParts').childElementCount) $('allocParts').innerHTML = Object.entries(BUDGET_PARTS).map(([id, label]) => `<button type="button" class="inv-chip" data-alloc-part="${id}">${label}</button>`).join('');
  for (const b of $('allocParts').children) b.setAttribute('aria-pressed', b.dataset.allocPart === allocPart);
  $('allocHint').textContent = allocPart === 'savings' ? 'שינוי של יעד מעדכן את החיסכון בתקציב.' : `${name}: ${money(whole)} בחודש. הפריטים מפרטים את הסכום ולא משנים אותו.`;
  $('allocAddText').textContent = words.one + ' חדש';
  if (shape !== allocShape || !items.length) buildAlloc(items);
  allocShape = shape;
  items.forEach((x, i) => {
    const { slider, name } = allocSliders[i];
    slider.set(x.amount);
    if (document.activeElement !== name) name.value = x.name;
  });
  const most = Math.max(whole, sum), even = Math.abs(rest) < 0.5;
  $('allocBar').innerHTML = items.map((x, i) => `<span style="width:${most ? (100 * x.amount / most).toFixed(3) : 0}%;background:${splitTone(i, items.length, allocTone())}"></span>`).join('');
  $('allocNote').textContent = !items.length ? '' : even ? 'כל הסכום מחולק' : rest > 0 ? `${money(rest)} ${allocPart === 'savings' ? 'עדיין בלי יעד' : 'עדיין בלי פירוט'}` : `ה${words.many} גדולים מהסכום ב־${money(-rest)}, ולכן לא מוצגים בגרף`;
  $('allocSync').hidden = !items.length || even || allocLinked();
  $('allocSync').textContent = `עדכון ${name} ל־${money(sum)}`;
  $('allocAdd').disabled = items.length >= ALLOC.MAX_GOALS;
  $('allocReset').disabled = !items.length;
  allocPop.place();
}
$('allocParts').addEventListener('click', e => {
  const b = e.target.closest('[data-alloc-part]');
  if (!b) return;
  endStep();
  allocPart = b.dataset.allocPart;
  renderAlloc();
});
// A goal is a slider like the fields of the calculator, with a name that can be typed and the goal's own shade.
function buildAlloc(items) {
  const unit = signOf(curOf('budget')), limit = allocLimit(), word = allocWords().one;
  allocSliders = items.map((x, i) => {
    const label = x.name || `${word} ${i + 1}`;
    const slider = createSliderField({ id: 'goal-' + x.id, label: escapeHtml(label), unit, min: 0, max: limit, scale: { lo: 0, hi: limit, step: 50 }, value: x.amount,
      unitBtn: `<button type="button" class="unit-btn alloc-remove" data-alloc-remove="${x.id}" title="מחיקת ה${word}" aria-label="מחיקת ה${word} ${escapeHtml(label)}">${icon('x')}</button>` },
    { change: (v, how) => setAllocAmount(x.id, v, how), settle: endStep });
    const name = document.createElement('input');
    Object.assign(name, { type: 'text', className: 'alloc-name', maxLength: 60, value: x.name, placeholder: `${word} ${i + 1}`, autocomplete: 'off' });
    name.setAttribute('aria-label', `שם ${word} ${i + 1}`);
    name.addEventListener('input', () => {
      slider.range.setAttribute('aria-label', name.value); slider.box.setAttribute('aria-label', name.value + ', הקלדת סכום');
      saveAlloc(ALLOC.update(allocItems(), x.id, { name: name.value }, limit), { tag: 'goal-name' + x.id, how: 'drag', sync: false });
    });
    name.addEventListener('blur', endStep);
    name.addEventListener('keydown', e => { if (e.key === 'Enter') name.blur(); });
    slider.range.setAttribute('aria-label', label);
    slider.el.querySelector('.slider-name > label').replaceWith(name);
    slider.el.style.setProperty('--goal', splitTone(i, items.length, allocTone()));
    return { slider, name };
  });
  $('allocList').replaceChildren(...allocSliders.map(s => s.slider.el));
}
// An amount is held to what is free for that goal. Dragged, it is whole.
function setAllocAmount(id, v, how) {
  const items = ALLOC.update(allocItems(), id, { amount: how === 'type' ? v : Math.round(v) }, allocLimit());
  allocSliders[id - 1].slider.set(items[id - 1].amount);
  saveAlloc(items, { tag: 'goal' + id, how });
}
const allocKey = el => el.querySelector('.alloc-name')?.value || '';
$('allocAdd').addEventListener('click', () => {
  const r = ALLOC.add(allocItems(), allocWords().one);
  if (r.error) return;
  rearrange($('allocList'), () => saveAlloc(r.items, { sync: false }), allocKey);
  const { name } = allocSliders.at(-1);
  name.focus(); name.select();
});
$('allocSync').addEventListener('click', () => saveAlloc(allocItems(), { sync: true }));
$('allocReset').addEventListener('click', async () => {
  if (await ask(allocPart === 'savings' ? 'למחוק את כל יעדי החיסכון? גם החיסכון בתקציב יתאפס. אפשר לבטל בכפתור הביטול.' : `למחוק את הפילוח של ${BUDGET_PARTS[allocPart]}? הסכום בתקציב יישאר. אפשר לבטל בכפתור הביטול.`, { yes: 'מחיקה', danger: true })) saveAlloc([]);
});
$('allocList').addEventListener('click', e => {
  const rm = e.target.closest('[data-alloc-remove]');
  if (rm) rearrange($('allocList'), () => saveAlloc(ALLOC.remove(allocItems(), Number(rm.dataset.allocRemove))), allocKey);
});

// Reset: every free value glides to its default. Locked values and planned deposits stay, as in the old site.
$('resetBtn').addEventListener('click', () => {
  const plan = planOf(store, current), pinned = pinnedOf(store, current), next = { ...values[current] };
  for (const f of CALCS[current].fields) if (!pinned.includes(f[0]) && !linksOf(store, current)[f[0]] && !(plan.locked && (f[0] === 'goal' || f[0] === plan.solve))) next[f[0]] = defaultOf(current, f);
  if (current === 'mortgage') next.equity = Math.min(next.equity, next.price);
  pushUndo();
  values[current] = next;
  if (plan.locked) patchTab('goalManuals', current, { ...manualsOf(current), [plan.solve]: store.goalManuals?.[current]?.[plan.solve] });
  render({ smooth: true });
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

// ── Position calculator: its market, symbol and the way each value is set; the account size comes from the investments,
// and a planned entry opens the log's buy form over the calculator, filled. The log comes up only once the form is saved ──
function setPosition(patch) {
  pushUndo();
  values.position = { ...values.position, ...patch };
  render({ smooth: true });
  positionLive.tick();
}
// A paper of the plan has a cap: what is left up to it, after what is already held, is offered as the cap of the position. Only a press takes it.
function drawPlanCap() {
  const b = $('positionCap'), r = values.position.symbol ? portfolioView.plan.roomFor(values.position.symbol) : null;
  b.hidden = !r;
  if (!r) return;
  const least = CALCS.position.fields.find(f => f[0] === 'maxPosAmt')[2], room = r.room === null ? null : Math.floor(convert(r.room / 100, 'ILS', curOf('position'), rates()) ?? -1), known = room !== null && room >= 0;
  b.disabled = !known || room < least;
  b.dataset.room = known ? room : '';
  b.innerHTML = !known ? 'תקרה: חסר מחיר או שער' : room < least ? 'הגיעה לתקרה' : `עד התקרה <bdi dir="ltr">${money(room)}</bdi>`;
  b.title = known ? `התקרה בתוכנית התיק היא ${r.cap}% מהתיק. ${room < least ? 'מה שמוחזק כבר מגיע אליה.' : 'לחיצה קובעת את מה שנשאר עד אליה כתקרת הפוזיציה.'}` : 'שווי התיק לא ידוע, ולכן אי אפשר לחשב כמה נשאר עד התקרה.';
}
$('positionCap').addEventListener('click', () => { const room = Number($('positionCap').dataset.room); if (room > 0) setPosition({ capBy: 'amt', maxPosAmt: room }); });
$('positionPicture').addEventListener('click', () => {
  const s = values.position, p = positionIn(s, curOf('position'));
  if (!(p.qty > 0)) { $('formNote').textContent = 'אין כמות לקנייה בנתונים האלה, ולכן אין מה לשמור כתמונה.'; return; }
  openPicture({ p, symbol: s.symbol || '', name: positionLive.nameNow(), averages: averagesOf(store.settings) });
});
function syncPosition() {
  setReports(reportsOf(values.position.symbol, values.position.market, () => { if (current === 'position' && !$('calcView').hidden && !line) render(); }));
  const box = $('positionSetup'), s = values.position, shape = [s.market, s.symbol, s.fractional].join('|');
  drawPaper();
  if (box.dataset.shape === shape) return;
  box.dataset.shape = shape;
  const focus = document.activeElement?.closest('#accountMarket [data-pos-market]')?.dataset.posMarket;
  box.innerHTML = positionSetup(s);
  $('accountMarket').innerHTML = positionMarket(s);
  if (focus) $('accountMarket').querySelector(`[data-pos-market="${focus}"]`)?.focus({ preventScroll: true });
  attachTicker($('posSymbol'), { data: () => portfolioView.papers(), pick: pickPaper, bad: () => { $('formNote').textContent = 'לא נמצא סימול כזה. סימול הוא אותיות באנגלית ומספרים.'; } });
}
// A chosen paper brings its market and follows its price from now on (position-live.js).
function pickPaper({ symbol, market }) {
  const s = values.position;
  if (symbol === (s.symbol || '') && (!market || market === s.market)) return;
  // The ATR is of the paper that was here. Without a paper there is none, and the stop stays where it is, in percent.
  const plain = !symbol && s.stopBy === 'atr' ? { stopBy: 'pct', stop: positionModeValue(positionIn(s, curOf('position')), 'stop') || 5 } : {};
  setPosition({ symbol, market: market || portfolioView.instrument(symbol).market || s.market, live: !!symbol, fxLive: !!symbol, atr: 0, parts: writeParts(readParts(s.parts).map(x => ({ ...x, at: 0 }))), ...plain });
}
const positionLive = createPositionLive({
  get: () => values.position,
  put(next) {
    values.position = clampValues({ position: next }, { position: CALCS.position.fields }).position;
    if (current === 'position' && !$('calcView').hidden) render(); else persistSoon();
  },
  quotes: () => portfolioView.market(),
  busy: () => !!line || openStep?.until === Infinity || !!document.activeElement?.closest?.(':is(#calcForm, #accountSliders, #posParts) :is(input, .slider-value)'),
  draw: () => { if (current === 'position') drawPaper(); },
  past(id, bars) { setBars(id, bars); values.position = { ...values.position, atr: Number(atrNow(values.position).toPrecision(6)) }; persistSoon(); if (current === 'position' && !$('calcView').hidden && !line) render(); },
});
function drawPaper() {
  const html = positionLive.head(), box = $('paperHead');
  box.hidden = !html;
  if (html && box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
}
$('paperHead').addEventListener('click', e => { if (e.target.closest('.live-chip')) positionLive.press(); });
$('accountMarket').addEventListener('click', e => { const b = e.target.closest('[data-pos-market]'); if (b && b.dataset.posMarket !== values.position.market) setPosition({ market: b.dataset.posMarket }); });
$('accountMarket').addEventListener('change', e => {
  if (e.target.id === 'posFractional') setPosition({ fractional: e.target.checked });
});
// The size by ATR, under the stop. A second press goes back to the same stop in percent.
const atrBox = Object.assign(document.createElement('div'), { className: 'atr-pick', id: 'atrPick' });
function drawAtr() {
  const html = atrPick(values.position, positionIn(values.position, curOf('position'))), row = $('calcForm').querySelector(':is([data-field="stop"], [data-field="stopPrice"], [data-field="stopAtr"])');
  if (atrBox.previousElementSibling !== row) row?.after(atrBox);
  atrBox.hidden = !html;
  if (atrBox.dataset.html !== (html || '')) morph(atrBox, atrBox.dataset.html = html || '');
  drawParts();
}
// The entry in parts: how many are beside the ATR, and where and how large each is, in a table of its own that is there only when there is more than one.
function drawParts() {
  const box = $('posParts'), html = current === 'position' ? partsTable(positionIn(values.position, curOf('position'))) : '', typed = document.activeElement?.closest('#posParts input');
  $('calcView').classList.toggle('has-parts', !!html);
  box.hidden = !html;
  if (typed && html && typed.value !== typed.defaultValue) return;   // a number is being typed
  morph(box, html);
  box.querySelectorAll('input').forEach(i => { if (i.value !== i.defaultValue) i.value = i.defaultValue; });
}
const partsNow = () => { const list = readParts(values.position.parts); return list.length ? list : [{ at: 0, w: 1 }]; };
$('posParts').addEventListener('click', e => { const way = PART_WAYS.find(w => w[0] === e.target.closest('[data-part-way]')?.dataset.partWay); if (way) setPosition({ parts: writeParts(partsNow().map((x, i, l) => ({ ...x, w: way[2](i, l.length) }))) }); });
$('posParts').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
$('posParts').addEventListener('change', e => {
  const box = e.target, at = box.dataset.partAt, i = Number(at ?? box.dataset.partW), v = Number(box.value.replace(/[^\d.]/g, ''));
  box.defaultValue = box.value;   // typed: from here on it is drawn from the plan
  if (at === '0') { if (v > 0) setPosition({ entry: v, live: false }); else render(); return; }
  if (at === undefined && !(v > 0)) { render(); return; }
  setPosition({ parts: writeParts(partsNow().map((x, k) => (k !== i ? x : at === undefined ? { ...x, w: clamp(v, 0.1, 20) } : { ...x, at: v || 0 }))) });   // an empty price goes back to its even place
});
atrBox.addEventListener('click', e => {
  const more = e.target.closest('[data-parts]');
  if (more) { setPosition({ parts: countParts(values.position.parts, partsNow().length + Number(more.dataset.parts)) }); return; }
  const b = e.target.closest('[data-atr]');
  if (!b) return;
  if (b.getAttribute('aria-pressed') === 'true') setMode('stop', 'pct'); else setPosition({ stopBy: 'atr', stopAtr: Number(b.dataset.atr) });
  atrBox.querySelector(`[data-atr="${b.dataset.atr}"]`)?.focus({ preventScroll: true });
});
// Another way to set a value starts from what it is now.
function setMode(group, val) {
  const g = positionModes[group], id = g.modes.find(m => m[0] === val)[1], f = CALCS.position.fields.find(x => x[0] === id);
  const v = positionModeValue(positionIn(values.position, curOf('position')), id);
  setPosition({ [g.key]: val, ...(v > 0 ? { [id]: clamp(v, f[2], f[3]) } : {}) });
  document.querySelector(`[data-pos-mode="${group}"]`)?.focus({ preventScroll: true });
}
for (const box of ['calcForm', 'accountSliders']) {
  initUnitMenu($(box), { options: group => modeOptions(values.position, group, signOf(curOf('position'))), pick: setMode });
  $(box).addEventListener('click', e => { const b = e.target.closest('[data-pos-mode]'); if (b) setMode(b.dataset.posMode, b.dataset.val); });
}
// The entry, the stop and the target lines of the chart can be dragged, each alone, and the coloured area moves the three together;
// the sliders follow, and the whole drag is one undo step.
let line = null, settling = 0;
$('chart').addEventListener('pointerdown', e => {
  const kind = e.target.closest('[data-line]')?.dataset.line;
  if (!kind || e.button) return;
  e.preventDefault();
  const p = positionIn(values.position, curOf('position')), range = priceRange(p);
  line = { kind, range, from: e.clientY, plan: p, moved: false };
  cancelAnimationFrame(settling);
  holdChart(range, chartRoom(p));
  $('chart').setPointerCapture(e.pointerId);
  $('chart').classList.add('is-pulling');
  $('chart').classList.toggle('is-moving', kind === 'all');
});
$('chart').addEventListener('pointermove', e => {
  if (!line) return;
  const { kind, range, from, plan } = line, dy = e.clientY - from;
  // A press that hardly moved changes nothing.
  if (!line.moved && Math.abs(dy) < 3) return;
  line.moved = true;
  const s = values.position, set = dragLines(s, plan, kind, priceOfLine(plan, kind === 'all' ? 'entry' : kind) - dy * (range[1] - range[0]) / chartHeight(), range);
  for (const f of CALCS.position.fields) if (f[0] in set) set[f[0]] = clamp(set[f[0]], f[2], f[3]);
  if (Object.entries(set).every(([id, v]) => s[id] === v)) return;
  pushUndo('line-' + kind, 'drag');
  values.position = { ...s, ...set, ...('entry' in set ? { live: false } : {}) };   // an entry of the user's own no longer follows the market
  renderSoon();
});
function dropLine() {
  if (!line) return;
  const from = line.range;
  line = null;
  $('chart').classList.remove('is-pulling', 'is-moving');
  endStep();
  settle(from);
}
// The averages on the chart: a small switch for each beside the chart's name, and their look in the settings.
function drawAverages() {
  const html = current === 'position' ? averageChips(positionIn(values.position, curOf('position'))) : '', box = $('chartAverages');
  box.hidden = !html;
  morph(box, html);
}
$('chartAverages').addEventListener('click', e => {
  const n = e.target.closest('[data-average]')?.dataset.average;
  if (!n) return;
  setSettings(withAverage(store.settings, n, { on: !averagesOf(store.settings)[n].on }));
  setAverages(store.settings);
  render();
});
// The line was let go: the scale of prices glides to the one that suits the new plan.
function settle(from) {
  const open = () => current === 'position' && !$('calcView').hidden, end = () => { holdChart(null); if (open()) render(); };
  holdChart(null);
  const to = priceRange(positionIn(values.position, curOf('position'))), t0 = performance.now(), room = chartRoom(positionIn(values.position, curOf('position')));
  if (motionOff() || !open()) { end(); return; }
  const step = now => {
    const t = Math.min(1, Math.max(0, (now - t0) / 260)), k = 1 - (1 - t) ** 3;
    if (t === 1 || !open()) { end(); return; }
    holdChart(from.map((v, i) => v + (to[i] - v) * k), room);
    morph($('chart'), computeOf('position').chart);
    settling = requestAnimationFrame(step);
  };
  settling = requestAnimationFrame(step);
}
$('chart').addEventListener('pointerup', dropLine);
$('chart').addEventListener('pointercancel', dropLine);
$('positionFill').addEventListener('click', () => {
  const c = portfolioView.summary(), at = id => CALCS.position.fields.find(f => f[0] === id), patch = {};
  const account = convert(c.accountIls, 'ILS', curOf('position'), rates());
  if (account > 0) patch.account = clamp(Math.round(account), at('account')[2], at('account')[3]);
  if (c.usdIls > 0) patch.fx = clamp(Number(c.usdIls.toFixed(4)), at('fx')[2], at('fx')[3]);
  if (Object.keys(patch).length) setPosition(patch);
  const missing = c.missingPrices.length ? `חסר מחיר ל־${c.missingPrices.join(', ')}, ולכן שווי התיק לא ידוע.` : 'אין עדיין שווי לתיק באזור ההשקעות.';
  $('accountNote').textContent = patch.account ? '' : missing + (patch.fx ? ' שער הדולר עודכן.' : '');
  accountPop.place();
});
$('positionLog').addEventListener('click', () => {
  const s = values.position, p = positionIn(s, curOf('position')), round = v => Number(v.toFixed(v >= 1 ? 4 : 8));
  if (!(p.qty > 0)) { $('formNote').textContent = 'אין כמות לקנייה בנתונים האלה, ולכן אין מה לרשום.'; return; }
  portfolioView.openBuy({ symbol: s.symbol || '', market: p.market, qty: p.parts[0].qty || p.qty, price: round(p.entry), stop: round(p.stop), target: round(p.target), fee: s.fee, fxRate: p.cur !== 'USD' ? '' : p.accountCur === 'ILS' ? s.fx : rates().USD ?? '', note: positionNote(p) });
});

// The budget: from the income to its parts, in the size of its box.
let lastFlow = null;
function drawFlow(parts) {
  lastFlow = parts;
  const box = $('chart'), splits = budgetSplits(), short = onPhone();
  box.style.setProperty('--flow-h', (short ? shortHeight(parts) : flowHeight(parts, splits, box.clientWidth || 620)) + 'px');
  morph(box, budgetFlowChart(parts, values.budget.income, money, { w: box.clientWidth || 620, h: box.clientHeight || 300, tone: leftTone(parts), splits, short }));
}
// On a phone the chart has the parts alone. What a part is split into opens from the bottom, by a press on its words.
function openFlowPart(name) {
  const whole = lastFlow?.find(([part]) => part === name)?.[1], rows = whole > 0 && splitOf(budgetSplits()[name] || [], whole, Infinity, { tone: partTone(lastFlow, name), words: wordsOf(name) });
  if (!rows) return;
  const share = v => Math.round(100 * v / whole) + '%';
  const sheet = openSheet({ title: name, sub: money(whole) + ' בחודש', html: `<ul class="flow-detail">${rows.map(g => `<li style="--tone:${g.fill};--part:${(100 * g.v / whole).toFixed(2)}%"><span>${escapeHtml(g.name)}</span><b class="num">${money(g.v)}</b><small class="num">${share(g.v)}</small><i></i></li>`).join('')}</ul>` });
  addEventListener('hashchange', sheet.close, { once: true });
}
$('chart').addEventListener('click', e => { const part = e.target.closest('[data-flow-part]'); if (part) openFlowPart(part.dataset.flowPart); });
$('chart').addEventListener('keydown', e => { const part = (e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-flow-part]'); if (part) { e.preventDefault(); openFlowPart(part.dataset.flowPart); } });
// What is left of the month: from 500 shekels it is green, below zero red, and between them as any other number.
const ENOUGH = 500;
function leftTone(parts) {
  const left = values.budget.income - parts.reduce((sum, [, v]) => sum + v, 0), ils = Math.round(convert(left, curOf('budget'), 'ILS', rates()) ?? left);
  return ils < 0 ? 'loss' : ils >= ENOUGH ? 'gain' : '';
}

// Navigation: the sidebar links open a calculator by its key in the address (#loan, #savings, #mortgage).
function openCalc(key) {
  if (!CALCS[key]) key = 'mortgage';
  showView('calc');
  if (current !== key) $('scenarioMessage').textContent = '';
  current = key;
  buildForm(key);
  markMenu('calc', key);
  render();
  if (key === 'position') positionLive.tick();
}
document.querySelectorAll('[data-calc]').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  go('#' + a.dataset.calc);
}));
// On a phone the keyboard and the browser's bar change the height alone, again and again; only another width is drawn anew.
let drawnWidth = innerWidth;
window.addEventListener('resize', () => { if (onPhone() && innerWidth === drawnWidth) return; drawnWidth = innerWidth; if (!$('calcView').hidden) render(); });

// ── Links: a field that follows a value of another screen (links.js) ──
const nameOf = screen => ({ portfolio: 'תיק השקעות', budgets: 'הוצאות וחיובים' }[screen] || CALCS[screen].title.replace('מחשבון ', ''));
// Everything the investments and the budget can give, read once for each drawing of the list.
function dataSources() {
  const out = [], account = portfolioView.summary().accountIls, b = budgetView.averages(), pay = budgetView.incomeGives();
  if (account !== null) out.push(['portfolio.total', 'שווי התיק', account]);
  if (pay) out.push(['budgets.income', pay.avg.months === 1 ? 'הכנסה, חודש אחד' : `הכנסה, ממוצע ${pay.avg.months} חודשים`, pay.avg.total], ['budgets.income.last', 'הכנסה, ' + pay.last.name, pay.last.total]);
  if (b) {
    const over = b.months === 1 ? 'חודש אחד' : `ממוצע ${b.months} חודשים`;
    out.push(['budgets.total', `כל ההוצאות, ${over}`, b.total], ...b.cats.map(c => ['budgets.cat:' + c.id, `${c.name}, ${over}`, c.avg]));
  }
  return out;
}
// [name, amount in the other screen's own currency, that currency]; the amount is null when there is none now.
function readSource(source, data) {
  const screen = screenOf(source), id = source.slice(screen.length + 1);
  if (!CALCS[screen]) { const found = (data || dataSources()).find(([k]) => k === source); return found ? [found[1], found[2], 'ILS'] : ['אין נתון', null, 'ILS']; }
  const [name, read] = GIVES[screen][id], v = read(values[screen], computeOf(screen, values[screen], eventsOf(screen)));
  return [name, Number.isFinite(v) ? v : null, curOf(screen)];
}
function followLinks(key, seen = new Set()) {
  if (seen.has(key)) return;
  seen.add(key);
  for (const [id, source] of Object.entries(linksOf(store, key))) {
    const screen = screenOf(source);
    if (CALCS[screen]) { followLinks(screen, seen); applyGoal(screen); }
    const [, v, cur] = readSource(source), here = convert(v, cur, curOf(key), rates()), f = CALCS[key].fields.find(x => x[0] === id);
    if (here !== null) values[key] = { ...values[key], [id]: clamp(Math.round(here * 100) / 100, f[2], topOf(key, f)) };
  }
  if (key === 'mortgage') values.mortgage.equity = Math.min(values.mortgage.equity, values.mortgage.price);
}
const amountIn = (v, cur) => (v === null ? 'אין נתון' : signOf(cur) + fmt.format(Math.round(v)));
function renderLinks() {
  const able = LINKABLE[current] || [], links = linksOf(store, current), takers = takersOf(store, current), n = Object.keys(links).length;
  const labelOf = (key, id) => CALCS[key].fields.find(f => f[0] === id)[1];
  $('linksBox').hidden = $('linksOpen').hidden = !able.length;
  $('linksBadge').textContent = n || '';
  $('linksCount').textContent = [n && `${n} מחוברים`, takers.length && `מזין ${takers.length}`].filter(Boolean).join(' · ');
  if (!$('linksBox').open) return;
  const data = dataSources();
  $('linksList').innerHTML = Object.entries(links).map(([id, source]) => {
    const [name, v, cur] = readSource(source, data), here = convert(v, cur, curOf(current), rates());
    const why = v === null ? 'אין נתון כרגע, נשאר הערך האחרון' : here === null ? 'חסר שער מטבע, נשאר הערך האחרון' : Math.abs(values[current][id] - here) > 0.01 ? 'מחוץ לטווח השדה, נלקח הערך הקרוב' : '';
    return `<li><span><b>${labelOf(current, id)}</b> ← ${nameOf(screenOf(source))}: ${escapeHtml(name)} <bdi>(${amountIn(v, cur)})</bdi>${why ? `<small>${why}</small>` : ''}</span><button type="button" class="subtle" data-unlink="${id}">ניתוק</button></li>`;
  }).join('') + takers.map(([key, id]) => `<li><span>${nameOf(key)}: ${labelOf(key, id)} ← <b>מכאן</b></span><a class="subtle" href="#${key}">מעבר</a></li>`).join('');
  const chosen = [$('linkField').value, $('linkSource').value], free = able.filter(id => !links[id]);
  $('linkField').innerHTML = free.map(id => `<option value="${id}">${labelOf(current, id)}</option>`).join('');
  const group = (screen, items) => (items.length ? `<optgroup label="${nameOf(screen)}">${items.map(([k, name, v, cur]) => `<option value="${escapeHtml(k)}">${nameOf(screen)}: ${escapeHtml(name)} (${amountIn(v, cur)})</option>`).join('')}</optgroup>` : '');
  $('linkSource').innerHTML = Object.keys(GIVES).filter(k => k !== current && canFeed(store, k, current)).map(k => group(k, Object.keys(GIVES[k]).map(id => [`${k}.${id}`, ...readSource(`${k}.${id}`)]))).join('')
    + ['portfolio', 'budgets'].map(k => group(k, data.filter(([s]) => screenOf(s) === k).map(d => [...d, 'ILS']))).join('');
  [$('linkField'), $('linkSource')].forEach((el, i) => { if ([...el.options].some(o => o.value === chosen[i])) el.value = chosen[i]; });
  document.querySelector('.links-add').hidden = !free.length;
}
$('linksBox').addEventListener('toggle', () => { $('linksOpen').setAttribute('aria-expanded', String($('linksBox').open)); renderLinks(); });
$('linksOpen').addEventListener('click', () => { accountPop.close(); const box = $('linksBox'); box.open = !box.open; if (box.open) box.scrollIntoView({ block: 'nearest' }); });
$('linkAdd').addEventListener('click', () => {
  const id = $('linkField').value, source = $('linkSource').value;
  if (!id || !source) return;
  pushUndo();
  patchTab('links', current, { ...linksOf(store, current), [id]: source });
  render({ smooth: true });
});
$('linksList').addEventListener('click', e => {
  const b = e.target.closest('[data-unlink]');
  if (!b) return;
  const { [b.dataset.unlink]: gone, ...rest } = linksOf(store, current);
  pushUndo();
  patchTab('links', current, rest);
  render();
});

// ── Areas: the calculators, investments (four screens) and the spending (five); older addresses open the part they became. One menu item is marked at a time; each area remembers the screen it was on (anav.shell.v1, the
// old site's key: {area: 'calc' | 'invest' | 'budget', view, budgetView}). Addresses: #mortgage, #portfolio/holdings, #budgets/charges.
const portfolioView = createPortfolioView({ glide, getStore: () => store, setStore: s => { store = s; }, persist, getCurrency: curOf, onImport: logImports, onUndo: () => updateUndo(), onHistory: () => { if (!$('homeView').hidden && !portfolioView.history.status.running) home.render(); }, year: () => home.year() });
let importSaid = [];   // what the imports of one choice of files brought in, told together
function logImports(list, text, kind) { store.imports = addImports(store, list); persist(); importSaid.push(text); files.say(importSaid.join(' '), kind); if (list.length) celebrate(); if (!$('homeView').hidden) home.render(); }
// The window of the files: the one place that imports, exports, deletes and backs up.
const files = createFiles({
  getStore: () => store, pick: () => $('importFile').click(), take: list => importFiles(list), exportAll: exportExcel, exportFiles,
  backup: { state: backupLines, save: saveBackup, restore: () => $('restoreFile').click(), auto: () => siteFileClick(), open: () => $('workFile').click(), send: () => sendPhone(), stop: () => siteFile.stop() },
  apply({ budget, portfolio, imports }) {
    if (budget !== store.budget) budgetView.replace(budget);
    if (portfolio !== store.portfolio) portfolioView.replace(portfolio);
    store.imports = imports;
    persist();
    if (!$('homeView').hidden) home.render();
  },
});
function openFiles(tab) { for (const [p, b] of PANELS) setPanel(p, b, false); files.open(tab); }
function pickFiles(tab) { openFiles(tab); $('importFile').click(); }
document.addEventListener('click', e => {
  const open = e.target.closest('[data-open-files]'), pick = e.target.closest('[data-import-files]');
  if (open) openFiles(open.dataset.openFiles); else if (pick) pickFiles(pick.dataset.importFiles);
});
const importer = createImporter({ getStore: () => store, market: () => portfolioView.market(), restore: f => restoreFrom(f), charges: f => budgetView.importFiles(f), trades: f => portfolioView.importFiles(f) });
async function importFiles(list) {
  importSaid = [];
  const rest = [];
  for (const f of list) if (!/\.txt$/i.test(f.name) || !takePhone(await f.text())) rest.push(f);
  return importer(rest);
}
// Expenses that were written on a phone (quick-expense.js). False: it is another file.
function takePhone(text, quiet = false) {
  const got = Q.unpack(text);
  if (!got) return false;
  const n = budgetView.takeQuick(got);
  if (!quiet || n) files.say(n ? (n === 1 ? 'נוספה הוצאה אחת מהטלפון.' : `נוספו ${n} הוצאות מהטלפון.`) : 'כל ההוצאות שבקובץ כבר כאן.');
  return true;
}
$('importFile').addEventListener('change', e => { const list = [...e.target.files]; e.target.value = ''; importFiles(list); });
// The income of the budget calculator, taken from the income screen: only after a press there, or in the calculator's own links.
const INCOME = 'budgets.income', incomePlan = {
  state() {
    const cur = curOf('budget'), linked = linksOf(store, 'budget').income || '', from = linked.startsWith(INCOME) ? linked : INCOME, v = convert(readSource(from)[1], 'ILS', cur, rates()), f = CALCS.budget.fields.find(x => x[0] === 'income');
    return { linked: linked.startsWith(INCOME), own: amountIn(values.budget.income, cur), value: v === null ? null : amountIn(v, cur), near: v !== null && (v < f[2] || v > f[3]) };
  },
  link() { pushUndo('', '', 'budget'); patchTab('links', 'budget', { ...linksOf(store, 'budget'), income: INCOME }); followLinks('budget'); persist(); },
  unlink() { const { income, ...rest } = linksOf(store, 'budget'); pushUndo('', '', 'budget'); patchTab('links', 'budget', rest); persist(); },
};
// The three parts of the budget calculator that are followed during the month, in agorot.
const quickPlan = () => Object.fromEntries(Q.PARTS.map(([id]) => [id, Math.round((convert(values.budget[id], curOf('budget'), 'ILS', rates()) ?? values.budget[id]) * 100)]));
const budgetView = createBudgetView({ quickPlan, onQuick: x => keepOut(x.id), onFresh: () => { if (!$('homeView').hidden) home.render(); }, incomePlan, onDone: celebrate, onImport: logImports, onHistory: () => updateUndo(), getStore: () => store, setStore: s => { store = s; }, persist, getCurrency: () => { const cur = curOf('budgets'), rate = convert(1, cur, 'ILS', rates()); return rate ? { cur, rate } : { cur: 'ILS', rate: 1 }; } });
// Shekels for one unit. The dollar's is the investments' own, so there is one rate for the whole site.
function rates() { return { ...store.settings?.rates, USD: portfolioView.usdRate() ?? store.settings?.rates?.USD ?? null }; }
portfolioView.bind({ onPrices: () => { if (!$('homeView').hidden) home.render(); }, onTab: v => go('#portfolio/' + v), onPlanned: () => go('#portfolio/log'), onSaved: () => { if (!$('homeView').hidden) home.render(); } });
budgetView.bind({ onTab: v => go('#budgets/' + v) });
const growthView = createGrowthView({ root: $('growthView'), getState: () => store.growth, setState: g => { store.growth = g; persistSoon(); }, getCurrency: () => curOf('growth'), getRange: id => rangeOf('growth', id), setRange: (id, r) => keepRange('growth', id, r), getAccount: () => convert(portfolioView.summary().accountIls, 'ILS', curOf('growth'), rates()) });
const home = createHome({ spend: () => $('quickToggle').click(), trade: () => portfolioView.openTx('buy'), indexCame: () => { if (areaNow() === 'portfolio' && portfolioView.view() === 'performance' && isLite()) portfolioView.render(); }, portfolio: portfolioView, budget: budgetView, ui: () => store.home || {}, setUi: patch => { store.home = { ...store.home, ...patch }; persist(); }, go: hash => go(hash), importCharges: () => pickFiles('charges'), file: () => siteFile?.status() || null, fixFile: () => siteFileClick(), saveBackup: () => saveBackup(), backupDue: () => ($('backupState').classList.contains('is-due') ? backupWhen() : '') });
// What the questionnaire may set beside an answer of the owner. Read again only when something in it changed.
let quizSaw = [], quizKnows = null;
function quizData() {
  const day = new Date().toLocaleDateString('en-CA'), now = [store.budget, store.incomes, store.portfolio, day];
  if (!quizKnows || now.some((v, i) => v !== quizSaw[i])) {
    quizSaw = now; quizKnows = { facts: factsOf({ budget: store.budget, incomes: store.incomes, holdings: store.portfolio?.transactions?.length ? portfolioView.compute().holdings : [] }, day), income: incomeNow(store.incomes, day) };
  }
  return quizKnows;
}
const quiz = createQuiz({ get: () => store.quiz, set: q => { store.quiz = q; persist(); }, known: quizData });
const training = createTraining({ get: () => store.training, set: t => { store.training = t; persist(); }, onTab: v => go('#training/' + v) });
const calendar = createCalendar($('calendarBody'));
const SHELL_KEY = 'anav.shell.v1';
const TRAIN_VIEWS = ['test', 'patterns', 'plans', 'stats', 'log'];
// An opening screen chosen when it was a screen of its own is now the screen it became a part of.
function startNow() {
  const start = store.settings?.start, [head, sub] = (start || '').slice(1).split('/'), now = { portfolio: PORT_PART, budgets: BUDGET_PART }[head]?.[sub];
  return now ? `#${head}/${now}` : start;
}
function readShell() {
  try { const v = JSON.parse(localStorage.getItem(SHELL_KEY) || 'null'); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; }
}
function saveShell(patch) {
  try { localStorage.setItem(SHELL_KEY, JSON.stringify({ ...readShell(), ...patch })); } catch (_) { /* no storage */ }
}
function showView(name) {
  $('calcView').hidden = name !== 'calc';
  $('portfolioView').hidden = name !== 'portfolio';
  $('budgetsView').hidden = name !== 'budgets';
  $('growthView').hidden = name !== 'growth';
  $('homeView').hidden = name !== 'home';
  $('quizView').hidden = name !== 'quiz';
  $('trainingView').hidden = name !== 'training';
  $('calendarView').hidden = name !== 'calendar';
  $('listView').hidden = name !== 'list';
  placeTools();   // before the screen is drawn: what fills the window measures from where it starts
}
// Exactly one item in the menu is the current page.
function markMenu(area, key) {
  document.querySelectorAll('.tree-item').forEach(a => {
    const on = area === 'calc' ? a.dataset.calc === key : a.dataset.view === area && (a.dataset.sub || '') === (key || '');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  spines.update();
}
let listNow = '';
// The menu of the short site exports the page it was opened from.
let menuFrom = { hash: '#home', name: '' };
$('phoneMenu').addEventListener('click', () => { if (areaNow() !== 'list') menuFrom = { hash: pageNow() || '#home', name: screenName() }; go('#more'); });
const exportFrom = () => { go(menuFrom.hash); setTimeout(() => openMenu($('phoneMenu'), EXPORT_MENU, exportPage), 450); };
// Among the views of the short site the position calculator is one of its own.
const phoneView = () => (isLite() && areaNow() === 'calc' && current === 'position' ? 'position' : areaNow());
const phone = createPhone({
  go: hash => go(hash),
  calcs: () => [...document.querySelectorAll('.tree [data-area="calc"] a')].map(a => ({ hash: a.getAttribute('href'), title: a.textContent.trim(), icon: a.querySelector('[data-icon]').dataset.icon })),
  more: () => (isLite() ? [
    { title: 'לוח המסחר', icon: 'calendar-days', hash: '#calendar' },
    { title: 'קבצים וגיבוי', icon: 'folder-open', run: () => $('backupState').click(), due: $('backupState').classList.contains('is-due') },
    { title: 'הגדרות', icon: 'settings', run: () => openSettings('data') }, { title: 'חיפוש', icon: 'search', run: () => $('searchOpen').click() },
    { title: 'מטבע', icon: 'circle-dollar-sign', run: () => openSettings('money') },
    { title: 'ייצוא: ' + (menuFrom.name || 'בית'), icon: 'file-up', run: exportFrom }, { title: 'כל הכלים', icon: 'layout-grid', run: lite.flip },
  ] : [
    { title: 'פנקס', icon: 'sticky-note', run: () => $('notesToggle').click() }, { title: 'מחשבון כיס', icon: 'calculator', run: () => $('calcToggle').click() },
    { title: 'קבצים וגיבוי', icon: 'folder-open', run: () => $('backupState').click(), due: $('backupState').classList.contains('is-due') },
    { title: 'אימון מסחר', icon: 'candles', hash: '#training' }, { title: 'לוח המסחר', icon: 'calendar-days', hash: '#calendar' },
    ...(lite.isFull() ? [{ title: 'שאלון אפיון פיננסי', icon: 'list-checks', hash: '#quiz' }] : []),
    { title: 'הגדרות', icon: 'settings', run: () => openSettings('data') },
    { title: lite.isFull() ? 'תצוגה קצרה לטלפון' : 'כל הכלים', icon: 'layout-grid', run: lite.flip },
  ]),
  spend: () => $('quickToggle').click(),
  add: () => document.querySelector('#logCard [data-tx-open="buy"]').click(),
  canBack: () => !$('navBack').disabled, stepBack: () => { if ($('navBack').disabled) return false; $('navBack').click(); return true; },
});
const syncPhone = () => phone.sync(phoneView(), areaNow() === 'list' ? listNow : areaNow() === 'portfolio' ? portfolioView.view() : areaNow() === 'budgets' ? budgetView.tab() : '');
function route() {
  const [head, sub] = (location.hash || '').slice(1).split('/');
  const shell = readShell();
  if (head === 'portfolio') {
    const v = PORT_VIEWS.includes(sub) ? sub : (PORT_VIEWS.includes(shell.view) ? shell.view : 'log');
    showView('portfolio'); markMenu('portfolio', PORT_PART[v] || v);
    portfolioView.setView(v);
    saveShell({ area: 'invest', view: v });
  } else if (head === 'budgets') {
    const v = BUDGET_VIEWS.includes(sub) ? sub : (BUDGET_VIEWS.includes(shell.budgetView) ? shell.budgetView : 'month');
    showView('budgets'); markMenu('budgets', BUDGET_PART[v] || v);
    budgetView.setView(v);
    saveShell({ area: 'budget', budgetView: v });
  } else if (head === 'growth') {
    showView('growth'); markMenu('calc', 'growth');
    growthView.render();
    saveShell({ area: 'calc', calc: 'growth' });
  } else if (head === 'home') {
    showView('home'); markMenu('home');
    home.render();
    portfolioView.history.load();
  } else if ((head === 'calcs' || head === 'more') && onPhone()) {   // the two lists of the bar (phone.js)
    listNow = head;
    showView('list'); markMenu('list', head);
    phone.list(head);
  } else if (head === 'quiz') {
    showView('quiz'); markMenu('quiz');
    quiz.render();
  } else if (head === 'calendar') {
    showView('calendar'); markMenu('calendar');
    calendar.render();
  } else if (head === 'training') {
    const v = TRAIN_VIEWS.includes(sub) ? sub : (TRAIN_VIEWS.includes(shell.trainView) ? shell.trainView : 'test');
    showView('training'); markMenu('training');
    training.setView(v);
    saveShell({ trainView: v });
  } else {
    openCalc(head || 'mortgage');
    saveShell({ area: 'calc', calc: current });
  }
  if (areaNow() !== 'training') training.leave();
  // The screen itself, for the next visit: also the ones that have no area of their own.
  saveShell({ last: head ? '#' + head + (sub ? '/' + sub : '') : '#' + current });
  // Behind a screen that is mostly a long table the background steps back.
  document.body.toggleAttribute('data-quiet', (areaNow() === 'portfolio' && ['log', 'holdings'].includes(portfolioView.view())) || (areaNow() === 'budgets' && ['charges', 'fixed', 'months', 'labels'].includes(budgetView.tab())));
  fitTables();
  syncTopbar();
}
// The top bar follows the open screen: its currency (where it has one to choose) and its undo.
const sheetNow = () => ({ calc: () => current, growth: () => 'growth', budgets: () => 'budgets', home: () => 'home', quiz: () => 'quiz', training: () => 'training', calendar: () => 'calendar', list: () => 'list', portfolio: () => portfolioView.view() })[areaNow()]();
// In a wide window the head of the screen stands in the top bar: its name, what it is for, and its tools. The tools themselves
// move, so they work the same in both places; in a narrower window and in print they are at the head of the screen.
const wideBar = matchMedia('screen and (min-width: 1051px)'), headTools = new Map();
const roomyBar = matchMedia('screen and (min-width: 1500px)');   // the line about the statements needs more room
for (const q of [wideBar, roomyBar]) q.addEventListener('change', () => { placeTools(); syncTitle(); fitTables(); });
function placeTools() {
  for (const el of document.querySelectorAll('.main .page-head > :not(.eyebrow, h1, .sub), #trainTabs, #budHave, #budImportCard > .import-actions')) {
    if (!headTools.has(el)) { const mark = document.createComment(''); el.before(mark); headTools.set(el, { mark, view: el.closest('.main > *') }); }
  }
  for (const [el, { mark, view }] of headTools) {
    if ((el.id === 'budHave' ? roomyBar : wideBar).matches && !view.hidden) $('topTools').append(el);
    else if (el.parentElement === $('topTools')) mark.after(el);
  }
}
function syncTitle() {
  const head = document.querySelector('.main > :not([hidden]) .page-head'), [name, why] = $('topTitle').querySelector('.top-name').children;
  name.textContent = (onPhone() && areaName(areaNow())) || (head?.querySelector('h1')?.textContent || '').replace(/^מחשבון /, '');
  why.textContent = why.title = name.title = head?.querySelector('.sub')?.textContent.trim() || '';
}
document.addEventListener('click', e => { const have = $('budHave'); if (have.open && have.parentElement === $('topTools') && !have.contains(e.target) && !e.target.closest('dialog')) have.open = false; });
function syncTopbar() {
  const sheet = sheetNow(), list = SHEET_MONEY[sheet], pick = $('topCurrency');
  pick.hidden = !list;
  if (list) {
    // The buttons stay while the list is the same, so the mark slides and the focus is kept.
    if (pick.dataset.list !== list.join()) {
      pick.dataset.list = list.join();
      pick.querySelectorAll('button').forEach(b => b.remove());
      pick.insertAdjacentHTML('beforeend', list.map(c => `<button type="button" data-cur="${c}" title="${CURRENCIES[c][1]}" aria-label="${CURRENCIES[c][1]}">${CURRENCIES[c][0]}</button>`).join(''));
    }
    pick.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cur === curOf(sheet))));
  }
  updateUndo();
  syncTitle();
  syncPhone();
  document.querySelectorAll('[data-arrange-screen]').forEach(b => { b.hidden = !SCREENS[screenNow()] && screenNow() !== 'budgets/charts'; });
}
// The order of the cards inside a screen (panel-layout.js), set in the same small window as the home's.
const screenNow = () => ({ budgets: () => 'budgets/' + budgetView.tab(), portfolio: () => 'portfolio/' + portfolioView.view() })[areaNow()]?.() || '';
const redoLayouts = () => applyLayouts(store.layouts);
redoLayouts();
document.addEventListener('click', e => {
  if (!e.target.closest('[data-arrange-screen]')) return;
  if (screenNow() === 'budgets/charts') budgetView.arrangeBoard();
  else arrangeScreen(screenNow(), { get: () => store.layouts, set: next => { store.layouts = next; persist(); redoLayouts(); if (areaNow() === 'budgets') budgetView.render(); } });
});
$('topCurrency').addEventListener('click', e => {
  // On a phone only the sign in use is shown, and a press passes to the other one.
  const sheet = sheetNow(), hit = e.target.closest('[data-cur]')?.dataset.cur, cur = onPhone() && hit === curOf(sheet) ? SHEET_MONEY[sheet].find(c => c !== hit) : hit;
  if (!cur || cur === curOf(sheet)) return;
  setSettings({ currency: { ...store.settings?.currency, [sheet]: cur } });
  route();
  settings.refresh();
  // Real data cannot be shown in a currency without a rate: the place to set one opens.
  if (['holdings', 'budgets'].includes(sheet) && cur !== 'ILS' && !rates()[cur]) openSettings('money');
});
function openSettings(tab) { for (const [p, b] of PANELS) setPanel(p, b, p === menuPanel); settings.open(tab); }
function go(hash, side) {
  if (location.hash === hash) { route(); return; }
  const from = pageNow();
  trail.push(hash);
  pageTransition($('main'), route, { area, side: side ?? wayOf(pagesNow(from), from, hash) });
}
// ── The pages of a phone, in the order a finger turns them (swipe.js): home, the tabs of the investments and of the spending, the two lists.
// Among the calculators it passes from one to the next, and their list is before the first ──
function pageNow() {
  return ({ home: () => '#home', portfolio: () => '#portfolio/' + portfolioView.view(), budgets: () => '#budgets/' + budgetView.tab(), growth: () => '#growth', calc: () => '#' + current, list: () => '#' + listNow, training: () => '#training/' + readShell().trainView })[areaNow()]?.() || '';
}
function pagesNow(now = pageNow()) {
  if (!onPhone()) return [];
  const tabs = (bar, attr, head) => [...$(bar).querySelectorAll('button')].filter(b => !(isLite() && 'desk' in b.dataset)).map(b => `#${head}/${b.dataset[attr]}`);
  const calcs = ['#calcs', ...[...document.querySelectorAll('.tree [data-area="calc"] a')].map(a => a.getAttribute('href'))];
  if (now !== '#calcs' && calcs.includes(now) && !(isLite() && now === '#position')) return isLite() ? [] : calcs;
  // A finger on the test holds the chart, so it is left by its tabs only.
  if (now.startsWith('#training/')) return now === '#training/test' ? [] : ['#training/patterns', '#training/plans', '#training/stats', '#training/log'];
  if (isLite()) return ['#home', ...tabs('portTabs', 'portTab', 'portfolio'), '#position', '#budgets/month'];
  return ['#home', ...tabs('portTabs', 'portTab', 'portfolio'), ...tabs('budTabs', 'tab', 'budgets'), '#calcs', '#more'];
}
initSwipe($('main'), { pages: pagesNow, now: pageNow, go: (hash, way) => letGo(way).then(() => go(hash, way)) });
// The area of the open screen: the list of the menu that its item is in.
function area() { return onPhone() ? areaOf(phoneView(), listNow === 'calcs' ? 'calc' : 'more') : document.querySelector('.tree-item[aria-current="page"]')?.closest('ul') ?? null; }
document.querySelectorAll('[data-view]').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  go('#' + a.dataset.view + (a.dataset.sub ? '/' + a.dataset.sub : ''));
}));
window.addEventListener('hashchange', () => { trail.arrived(); pageTransition($('main'), route, { area }); });
// A shared link of the growth screen (?tool=growth&…) opens it with its numbers.
if (growthView.fromLink(location.search)) history.replaceState(null, '', location.pathname + '#growth');
// No address: the screen chosen in the settings, else the last one that was open (the old site kept only its area).
if (!location.hash) {
  const shell = readShell(), start = startNow();
  if (start === '#home' || start && [...document.querySelectorAll('.tree-item[href]')].some(a => a.getAttribute('href') === start)) history.replaceState(null, '', start);
  else if (/^#[a-z]+(\/[a-z]+)?$/.test(shell.last || '')) history.replaceState(null, '', shell.last);
  else if (shell.area === 'invest') history.replaceState(null, '', '#portfolio');
  else if (shell.area === 'budget') history.replaceState(null, '', '#budgets');
  else if (CALCS[shell.calc] || shell.calc === 'growth') history.replaceState(null, '', '#' + shell.calc);
  else history.replaceState(null, '', '#home');
  // A screen that the short site does not have, left open on the computer or before.
  if (isLite() && leanOf(location.hash) !== location.hash) history.replaceState(null, '', leanOf(location.hash));
}
// Back and forward, by the names the screens have in the menu.
const trail = createTrail({ back: $('navBack'), forward: $('navForward'), name: hash => {
  if (hash === '#home') return 'בית';
  const [head, sub] = hash.slice(1).split('/'), part = { portfolio: PORT_PART, budgets: BUDGET_PART }[head]?.[sub] || (head === 'training' ? '' : sub), all = [...document.querySelectorAll('a.tree-item')];
  return (all.find(a => a.getAttribute('href') === '#' + head + (part ? '/' + part : '')) || all.find(a => a.getAttribute('href').split('/')[0] === '#' + head))?.textContent.trim() || '';
} });
pageTransition($('main'), route, { first: true });
// The page is drawn: the symbol that stood in its place (index.html) goes.
// With a work file it stays until the file was read, so that an older copy is never shown first; a slow disk is not waited for.
function endSplash() {
  const splash = $('splash');
  if (!splash) return;
  // The letters come first, for a short while at most: otherwise every line moves a little once they arrive.
  const letters = Promise.race([document.fonts?.load('600 16px Heebo', 'אa').catch(() => {}), new Promise(r => setTimeout(r, 900))]);
  letters.then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
    splash.classList.add('is-done');
    setTimeout(() => splash.remove(), 400);
  })));
}
// Where the page stood when it was left: only for the same screen, and only if nothing moved it since.
{
  const { scroll } = readShell();
  if (scroll?.y > 0 && scroll.at === location.hash) requestAnimationFrame(() => requestAnimationFrame(() => { if (scrollY < 2) scrollTo({ top: scroll.y, behavior: 'instant' }); }));
}
window.addEventListener('pagehide', () => saveShell({ scroll: { at: location.hash, y: Math.round(scrollY) } }));
backupReminder();
// Prices follow the market while the window is in view, on the screen that shows them. Each layer decides by the age of
// its price and by the market's hours whether there is anything to ask (market-data.js).
function liveTick() {
  if (document.visibilityState === 'hidden') return;
  const area = areaNow();
  if (area === 'calc' && current === 'position') positionLive.tick();
  if (area === 'portfolio' || area === 'home') portfolioView.tick();
}
setInterval(liveTick, 5000);
setTimeout(liveTick, 400);   // the first prices, once the page is drawn
document.addEventListener('visibilitychange', liveTick);

// ── Settings (settings-view.js): kept in the store, so a backup carries them ──
function applySettings() {
  applyLook(store.settings);
  setAverages(store.settings);
  setTilt(store.settings?.tilt);
  setPress(store.settings?.press);
  setShortMiss(store.settings?.shortMiss);
  applyOrder();
  spines.reorder();
  settings.refresh();
}
const setSettings = patch => { store.settings = { ...store.settings, ...patch }; persist(); };
const settings = createSettings({
  get: () => ({ ...store.settings, start: startNow() }), rates,
  areas: () => AREAS.map(a => ({ id: a.id, title: a.title, items: [...a.list.querySelectorAll(':scope > li > a')].map(x => ({ key: x.dataset.sub || x.dataset.calc, title: x.textContent.trim(), hash: x.getAttribute('href') })) })),
  on: {
    look(patch) { setSettings(patch); applyLook(store.settings); setTilt(store.settings.tilt); setPress(store.settings.press); },
    average(n, patch) { setSettings(withAverage(store.settings, n, patch)); applyLook(store.settings); },
    shortMiss(yes) { setSettings({ shortMiss: yes || undefined }); setShortMiss(yes); if (areaNow() === 'training') route(); },
    money(patch) { setSettings(patch); route(); },
    order(area, keys) { setSettings({ order: area ? { ...store.settings?.order, [area]: keys } : {} }); applyOrder(); spines.reorder(); },
    // The dollar goes to the investments; the others stay here.
    rate({ USD, ...others }, source, date) {
      if (USD) portfolioView.setUsdRate(USD, source, date);
      setSettings({ rates: { ...store.settings?.rates, ...others }, ...(date ? { ratesDate: date } : {}) });
      route();
    },
    start(hash) { setSettings({ start: hash }); },
  },
});
settings.refresh();

// ── Quick search (palette.js): every screen, the saved scenarios, the papers, and what the settings can do ──
function showSymbol({ symbol, held }) {
  go('#portfolio/' + (held ? 'holdings' : 'log'));
  if (!held) portfolioView.showTrades();
  const row = [...document.querySelectorAll(held ? '#holdingsBody tr' : '#tradesBody tr')].find(tr => tr.cells[0]?.querySelector('b')?.textContent === symbol);
  if (!row) return;
  row.scrollIntoView({ block: 'center' });
  row.classList.add('is-found');
  setTimeout(() => row.classList.remove('is-found'), 2200);
}
// The names the screens had before, so a search for them still finds the place.
const WAS = { '#portfolio/log': 'לוג השקעות תנועות כספיות מזומן הפקדות', '#portfolio/holdings': 'פילוח תיק אחזקות מה יש לי עכשיו', '#portfolio/plan': 'סקטורים יעדים חלוקת התיק תקרה', '#portfolio/performance': 'לוחות וגרפים שווי', '#budgets/income': 'משכורת משכורות שכר מקור הכנסה נטו', '#budgets/months': 'חודשים גרפים מסקנות', '#budgets/fixed': 'קבועים ותשלומים הוראות קבע', '#budgets/labels': 'סיווגים לפי כרטיס', '#budgets/month': 'ניהול תקציב הוצאות בפועל', '#budget': 'תקציב חודשי' };
const palette = createPalette({
  items: () => [
    ...AREAS.flatMap(a => [...a.list.querySelectorAll(':scope > li > a')].map(x => ({ title: x.textContent.trim(), also: WAS[x.getAttribute('href')], group: a.title, icon: x.querySelector('[data-icon]').dataset.icon, first: true, run: () => go(x.getAttribute('href')) }))),
    { title: 'בית', group: 'מסך', icon: 'house', first: true, run: () => go('#home') }, { title: 'שאלון אפיון פיננסי', also: 'הציון הפיננסי המנטלי תוכן', group: 'תוכן', icon: 'list-checks', first: true, run: () => go('#quiz') },
    { title: 'לוח המסחר', also: 'לוח שנה וול סטריט ימי מסחר חגים אינפלציה ריבית מדד פד CPI PCE FOMC Clarity', group: 'תוכן', icon: 'calendar-days', first: true, run: () => go('#calendar') },
    ...[['test', 'אימון ובחינת פוזיציות'], ['patterns', 'בחינת זיהוי תבניות בגרפים'], ['plans', 'אסטרטגיות מסחר: מה עובד'], ['stats', 'סטטיסטיקת הבחינות'], ['log', 'יומן הבחינות']].map(([v, title]) => ({ title, also: 'גרף נרות סימולציה ריפליי', group: 'אימון מסחר', icon: 'candles', first: v === 'test', run: () => go('#training/' + v) })),
    ...Object.keys(CALCS).flatMap(k => scenariosOf(k).map(s => ({ title: s.name, group: 'תרחיש · ' + nameOf(k), icon: 'bookmark', run: () => { go('#' + k); loadScenario(s.id); } }))),
    ...portfolioView.symbols().map(s => ({ title: s.symbol, also: s.name, group: s.held ? 'סימול · מוחזק' : 'סימול · ביומן', icon: 'circle-dollar-sign', run: () => showSymbol(s) })),
    ...[['קבצים וגיבוי', 'folder-open', () => openFiles()], ['ייבוא קבצים', 'download', () => pickFiles()], ['הוצאה חדשה', 'coins', () => $('quickPanel').hidden && $('quickToggle').click()], ['ייצוא ל־Excel', 'file-spreadsheet', exportExcel], ['הורדת גיבוי', 'upload', saveBackup], ['שחזור מגיבוי', 'rotate-ccw', () => $('restoreFile').click()], ['הדף הזה ל־PDF או להדפסה', 'printer', () => exportPage('pdf')], ['הדף הזה ל־Excel', 'file-up', () => exportPage('excel')],
      ['פנקס', 'sticky-note', () => $('notesPanel').hidden && $('notesToggle').click()], ['מחשבון כיס', 'calculator', () => $('calcPanel').hidden && $('calcToggle').click()],
      ['צבעים ומראה', 'settings', () => openSettings('look')], ['רקע ותנועה', 'settings', () => openSettings('motion')], ['הגדרות מסחר: שורט וממוצעים', 'settings', () => openSettings('trade')], ['מטבעות ושערים', 'settings', () => openSettings('money')], ['סידור המסכים', 'settings', () => openSettings('order')], ['קיצורי מקלדת', 'keyboard', showKeys],
    ].map(([title, ic, run]) => ({ title, group: 'פעולה', icon: ic, run })),
  ],
  fallback: text => (budgetView.hasData() ? { title: `חיפוש "${text}" בחיובים`, group: 'הוצאות וחיובים', icon: 'search', run: () => { go('#budgets/charges'); budgetView.find(text); } } : null),
});
$('searchOpen').addEventListener('click', palette.open);
initKeys({ search: palette.open, menu: document.querySelector('.tree'), back: $('navBack'), forward: $('navForward') });
$('keysBtn').addEventListener('click', () => { setPanel(menuPanel, menuBtn, false); showKeys(); });
$('backupState').addEventListener('click', () => openFiles($('backupState').classList.contains('is-due') ? 'backup' : ''));

// ── Backup and restore (same file format as the old app) ──
function saveBackup() {
  downloadBackup();
  $('saveStatus').textContent = 'קובץ גיבוי נוצר';
  files.say('קובץ הגיבוי ירד.');
  celebrate();
  try { localStorage.setItem(LAST_BACKUP_KEY, String(Date.now())); } catch (_) { /* no storage */ }
  backupReminder();
  files.status();
}
// One file of the whole site, as the old site saved it.
function downloadBackup(name = 'ANAV-') {
  download(new Blob([siteBackupText(store)], { type: 'application/json;charset=utf-8' }), name + new Date().toLocaleDateString('sv') + '.anav');
}
$('budFromBackup').addEventListener('click', () => $('restoreFile').click());
$('restoreFile').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (file) await restoreFrom(file);
});
// Another state takes the place of the one on screen: from a backup, or from the file in the folder.
function takeState(incoming, rest) {
  if (incoming) {
    const clean = clampValues(incoming, Object.fromEntries(Object.entries(CALCS).map(([k, c]) => [k, c.fields])));
    for (const [key, c] of Object.entries(CALCS)) values[key] = { ...defaultsOf(c), ...(clean[key] || {}) };
  }
  store = adoptGoalLocks(buildData({}, rest));
  persist();
  redrawParts();
}
// Views that hold a copy or steps of their own start again from the state. parts: only what changed; without it, everything.
function redrawParts(parts) {
  const has = (...names) => !parts || names.some(n => parts.has(n));
  if (has('values', 'allocation', 'budgetSplits', ...LOCK_PARTS)) { undoStack.length = 0; updateUndo(); }
  if (has('budget', 'incomes')) budgetView.replaced();
  if (has('quiz')) quiz.reset();
  if (has('training')) training.reset();
  if (has('portfolioPlans')) portfolioView.plan.reset();
  if (has('settings')) applySettings();
  if (has('layouts')) redoLayouts();
  renderNotes();
  route();
}
async function restoreFrom(file) {
  try {
    if (file.size > 25000000) throw new Error('קובץ גדול מדי');
    const data = parseBackup(await file.text());
    const part = data.values ? '' : data.budget ? `ההוצאות (${many(Object.keys(data.budget.months || {}).length, 'חודש אחד', 'חודשים')})` : `ההשקעות (${many((data.portfolio.transactions || []).length, 'פעולה אחת', 'פעולות')})`;
    if (!await ask((part ? `בקובץ יש רק את ${part}. לשחזר אותן? הן יחליפו את מה שיש כאן, וכל השאר יישאר כמו שהוא. לפני` : 'לשחזר את הנתונים מהקובץ? הם יחליפו את הנתונים הנוכחיים. לפני') + ' כן יורד למחשב קובץ עם מה שיש כאן עכשיו.', { yes: 'שחזור' })) return;
    downloadBackup('ANAV-before-restore-');
    const list = restoredImports(store, data), { version, values: incoming, ...rest } = mergeRestore(store, data);
    takeState(part ? null : incoming, { ...rest, imports: addImports({ imports: list }, [{ kind: 'restore', name: file.name }]) });
    $('saveStatus').textContent = 'הגיבוי שוחזר';
    files.say('הגיבוי שוחזר.', 'backup');
    celebrate();
  } catch (err) {
    tell('לא ניתן לשחזר: ' + err.message);
  }
}
const many = (n, one, more) => (n === 1 ? one : n + ' ' + more);

initPwa($('installApp'), $('barColor'));
initFullScreen($('fullRow'));

// ── A device that cannot keep the file open (an iPhone, most phones): the work file is opened by hand, and what was written here is sent to the computer ──
// Ids of expenses that were written here: 0 until they are sent. An opened file takes the place of everything but those it has not got yet.
const OUTBOX = 'anav.quickHere';
const outbox = () => { try { return JSON.parse(localStorage.getItem(OUTBOX) || '{}') || {}; } catch (_) { return {}; } };
const setOutbox = o => { try { localStorage.setItem(OUTBOX, JSON.stringify(o)); } catch (_) { /* no storage */ } };
const byHand = () => !siteFile || (siteFile.status().state === 'off' && onPhone());
function keepOut(id) { if (byHand()) { setOutbox({ ...outbox(), [id]: 0 }); files.status(); } }
const unsent = () => { const o = outbox(); return (store.budget?.quick || []).filter(e => o[e.id] === 0); };
async function sendPhone() {
  const list = unsent();
  if (!list.length) return;
  const file = new File([Q.packText(list)], Q.phoneFileName(new Date()), { type: 'text/plain' });
  try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }); else download(file, file.name); }
  catch (e) { if (e?.name !== 'AbortError') tell('הקובץ לא נשלח. אפשר לנסות שוב.'); return; }
  const o = outbox();
  for (const e of list) o[e.id] = Date.now();
  setOutbox(o);
  files.say(`הקובץ מוכן. כשהוא בתיקייה של ${SITE_FILE}, המחשב קולט אותו לבד.`, 'backup');
}
async function openWork(file) {
  try {
    if (file.size > 25000000) throw new Error('הקובץ גדול מדי');
    const data = parseSite(await file.text()), here = outbox(), mine = (store.budget?.quick || []).filter(e => e.id in here), day = /"exportedAt":\s*"([^"]+)"/.exec(await file.slice(0, 400).text())?.[1];
    if (SITE.count(store) && !localStorage.getItem('anav.workOpened') && !await ask(`לפתוח את הקובץ ${file.name}? הוא יחליף את מה שיש כאן, חוץ מהוצאות שנרשמו במכשיר הזה.`, { yes: 'פתיחה' })) return;
    const { version, values: incoming, ...rest } = data;
    takeState(incoming, rest);
    budgetView.takeQuick(mine);
    const have = new Set((data.budget?.quick || []).map(e => e.id));
    setOutbox(Object.fromEntries(Object.entries(here).filter(([id]) => !have.has(id))));
    try { localStorage.setItem('anav.workOpened', day || new Date().toISOString()); } catch (_) { /* no storage */ }
    files.say('הקובץ נפתח.', 'backup');
  } catch (e) { tell(e?.reason === 'newer' ? FILE_SAYS.newer : 'זה לא קובץ עבודה תקין של האתר.'); }
}
$('workFile').addEventListener('change', e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) openWork(file); });

// ── One file: everything on the site, in one file that keeps itself up to date in a folder the user chose (folder-file.js, site-file.js) ──
if (typeof window.showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined') {
  siteFile = createFolderFile({
    name: SITE_FILE, damaged: DAMAGED, parse: parseSite, text: siteText, same: sameSite, B: SITE, db: database('anav-site-file'), delay: 2000, kept: () => tabSave.ok(),
    get: () => buildData(values, store),
    use(next) { const { version, values: incoming, ...rest } = next; takeState(incoming, rest); },
    status: drawSiteFile,
    // What a phone sent into the same folder is taken in once.
    inbox: { fresh: name => Q.isPhoneFile(name) && !(store.phoneFiles || []).includes(name), take: (text, name) => { takePhone(text, true); store.phoneFiles = [...(store.phoneFiles || []), name].slice(-200); persist(); } },
    exclusive: f => (navigator.locks ? navigator.locks.request('anav-site-file', f) : f()),
  });
  drawSiteFile(siteFile.status());
  const opening = siteFile.start(!!savedState).catch(() => {});
  Promise.race([opening, new Promise(r => setTimeout(r, 5000))]).then(endSplash);
  opening.then(openGate);
  opening.then(async () => {
    // Before this file there was one of the budget alone. Whoever kept it is told that it is no longer written.
    if (siteFile.status().state !== 'off' || !(await indexedDB.databases?.())?.some(d => d.name === 'anav-budget-file')) return;
    oldFolder = await database('anav-budget-file').get('folder') || null;
    if (oldFolder) { drawnFile = ''; drawSiteFile(siteFile.status()); }
  }).catch(() => {});
  // On the way out, what waits is written now. On the way back, another computer may have written to it meanwhile.
  document.addEventListener('visibilitychange', () => {
    const st = siteFile.status();
    if (document.visibilityState === 'hidden') { if (st.pending) siteFile.sync(); } else look();
  });
  // The file may be written to while the site is open: by the cloud, by another computer. It is looked at whenever the window is
  // returned to, and every few seconds while it is in view; not in the middle of typing or of an open window.
  const look = () => { if (document.visibilityState === 'visible' && !inTheMiddle() && ['ok', 'missing', 'error', 'bad', 'newer', 'ask'].includes(siteFile.status().state)) siteFile.check().catch(() => {}); };
  addEventListener('focus', look);
  addEventListener('pageshow', e => { if (e.persisted) look(); });
  setInterval(look, 10000);
} else endSplash();
// The site opened and the file was not read: this is said at once, with the way to it, and not only by the colour of an icon.
async function openGate() {
  const st = siteFile.status().state;
  if (st === 'ok') return;
  if (st === 'off') {
    // Once, in a browser that holds data and was never given the file.
    if (byHand() || !SITE.count(store) || localStorage.getItem('anav.fileAsked')) return;
    localStorage.setItem('anav.fileAsked', '1');
    if (await ask(`האתר עובד עכשיו מהעותק שבדפדפן הזה. לבחור את התיקייה של קובץ העבודה ${SITE_FILE}, כדי שהאתר יפתח תמיד אותו?`, { yes: 'בחירת התיקייה', no: 'לא עכשיו' })) await siteFileClick();
    return;
  }
  const act = st === 'ask' ? 'פתיחת הקובץ' : st === 'newer' ? '' : 'ניסיון נוסף';
  const says = (st === 'ask' ? `כדי לפתוח את קובץ העבודה ${SITE_FILE} הדפדפן צריך אישור. כדאי לבחור בו "אישור בכל ביקור", ואז זה לא יישאל שוב.` : FILE_SAYS[st]) + ' עד אז מוצג העותק האחרון שבדפדפן.';
  if (await ask(says, act ? { yes: act, no: 'המשך בלי הקובץ' } : { yes: 'הבנתי', no: '' }) && act) await siteFileClick();
}
// What the backup tab of the files window shows.
function backupLines() {
  const st = siteFile?.status(), on = !!st && st.state !== 'off';
  let opened = '';
  try { opened = localStorage.getItem('anav.workOpened') || ''; } catch (_) { /* no storage */ }
  return { when: backupWhen(), hand: byHand() ? { unsent: unsent().length, opened: opened && new Date(opened).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) } : null, auto: !st ? null : {
    on, bad: on && st.state !== 'ok',
    act: !on ? 'בחירת תיקייה' : st.state === 'ok' ? '' : st.state === 'ask' ? 'אישור גישה' : 'ניסיון נוסף',
    text: !on ? (oldFolder ? 'קובץ התקציב הנפרד (anav-budget.json) כבר לא מתעדכן. ' : '') + `כל שינוי יישמר לבד בקובץ ${SITE_FILE}, בתיקייה שבוחרים פעם אחת.` : FILE_SAYS[st.state] || (st.pending ? 'שומר…' : `כל שינוי נשמר לבד בקובץ ${SITE_FILE}, בתיקייה "${st.folder}".`),
  } };
}
function drawSiteFile(st) {
  const key = [st.state, st.pending, st.folder].join('|');
  if (st.state === 'ok' && st.savedAt) try { localStorage.setItem(LAST_BACKUP_KEY, String(Date.parse(st.savedAt))); } catch (_) { /* no storage */ }
  if (key === drawnFile) return;
  const was = drawnFile.split('|')[0];
  drawnFile = key;
  backupReminder();
  files.status();
  if (was && was !== st.state && !$('homeView').hidden) home.render();
}
async function siteFileClick() {
  const st = siteFile.status().state;
  if (st === 'off') {
    let dir;
    try { dir = folder(await window.showDirectoryPicker({ id: 'anav-site', mode: 'readwrite', ...(oldFolder ? { startIn: oldFolder } : {}) })); }
    catch (e) { if (e?.name !== 'AbortError') tell('הדפדפן לא אפשר לבחור את התיקייה הזו.'); return; }
    let names;
    try { names = await dir.list(); } catch (_) { tell('לא ניתן לקרוא את התיקייה הזו.'); return; }
    let whole = false;
    if (names.includes(SITE_FILE)) {
      const how = await ask(`בתיקייה כבר יש קובץ ${SITE_FILE}. לפתוח אותו? הוא יחליף את מה שמוצג כאן, ולפני כן יורד גיבוי של מה שכאן. באיחוד הרישומים משני הצדדים נשמרים, ובמקום שיש הבדל נשאר מה שבקובץ.`, { yes: 'פתיחת הקובץ', other: 'איחוד' });
      if (!how) return;
      whole = how === true;
      if (whole && SITE.count(store)) downloadBackup('ANAV-before-open-');
    }
    let done;
    try { done = await siteFile.choose(dir, { whole }); } catch (e) { tell(FILE_SAYS[e?.reason] || FILE_SAYS.bad); return; }
    if (done === 'ok') { celebrate(); if (oldFolder) { oldFolder = null; database('anav-budget-file').del('folder').catch(() => {}); } }
  } else if (st === 'ask') await siteFile.allow();
  else if (st === 'bad') { if (await ask('הקובץ בתיקייה לא נקרא. לשמור אותו בצד בשם אחר ולכתוב קובץ חדש מהנתונים שכאן?', { yes: 'כתיבת קובץ חדש' })) await siteFile.rewrite(); }
  else await siteFile.sync();
}

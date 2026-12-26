// Saving, loading and backups, in the same format as ANAV-OLD (scripts/src/18-persistence-and-undo.js, 20-export-and-backups.js).
// A backup is { kind: 'finance-calculators-backup', createdAt, data: { version: 1, values: {...}, ...more } }.
// Keys this version does not show yet (position, notes, scenarios, ...) are kept as they came, so nothing is lost.

import { isQuiz, upgrade } from './quiz-store.js';

export const STORAGE_KEY = 'mirvach.finance.calculators.v1';
const BACKUP_KIND = 'finance-calculators-backup';
const SITE_FORMAT = 'anav-site-backup', BUDGET_FORMAT = 'anav-budget-backup', PORTFOLIO_FORMAT = 'anav-portfolio-backup';

// Read the saved state from the browser. Returns null when there is none or it is not a version 1 state.
export function loadSaved(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return isValidData(data) ? data : null;
  } catch (_) {
    return null;
  }
}

export function saveSaved(data, storage = globalThis.localStorage) {
  try { storage?.setItem(STORAGE_KEY, JSON.stringify(data)); return true; } catch (_) { return false; }
}

export function isValidData(data) {
  return !!data && data.version === 1 && !!data.values && typeof data.values === 'object' && !Array.isArray(data.values);
}

// The whole state as one object: the values per calculator, plus everything else kept from earlier saves.
export function buildData(values, preserved = {}) {
  return { ...preserved, version: 1, values };
}

// The text of a backup file.
export function backupText(data, now = new Date()) {
  return JSON.stringify({ kind: BACKUP_KIND, createdAt: now.toISOString(), data }, null, 2);
}

// The parts the old site keeps under their own keys (anav.budget.v1, anav.portfolio.v1, anav.allocation.planner.v1).
// Here they live in the same saved state, under these names.
export const PARTS = ['budget', 'portfolio', 'allocation', 'growth', 'dashboards', 'quiz'];
const CHOICES = ['settings', 'budgetUi', 'investUi', 'home', 'importMaps', 'training', 'budgetBoards', 'layouts', 'portfolioPlans', 'incomes', 'budgetSplits'];
const OLD_KEYS = { budget: 'anav.budget.v1', portfolio: 'anav.portfolio.v1', allocation: 'anav.allocation.planner.v1', growth: 'anav.growth.v1', dashboards: 'anav.dashboards.v1', quiz: 'anav.quiz.v1' };
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

// The text of a whole-site file (ANAV-<date>.anav), in the old site's own format: each part under its name, so either site
// can read it. What only this site has (settings, links, the list of imports) goes with the calculators' part.
export function siteBackupText(store, now = new Date()) {
  const at = now.toISOString(), { budget, portfolio, dashboards, allocation, growth, quiz, budgetUi, ...data } = store, { market, ...ledger } = portfolio || {};
  const prefs = { [OLD_KEYS.growth]: growth, [OLD_KEYS.quiz]: quiz, 'anav.budget.ui.v1': budgetUi };
  return JSON.stringify({
    format: SITE_FORMAT, version: 1, exportedAt: at,
    calculators: { kind: BACKUP_KIND, createdAt: at, data },
    portfolio: portfolio ? { format: 'anav-portfolio-backup', version: 1, exportedAt: at, portfolio: ledger, ...(market ? { market } : {}) } : null,
    budget: budget ? { format: 'anav-budget-backup', version: 1, exportedAt: at, budget } : null,
    dashboards: dashboards || null,
    extras: { planner: allocation || null, prefs: Object.fromEntries(Object.entries(prefs).filter(([, v]) => isObj(v))) },
  }, null, 1);
}

function budgetOf(file) {
  if (file.format !== BUDGET_FORMAT || !isObj(file.budget)) throw new Error('חלק התקציב בקובץ לא תקין');
  if (file.version > 1 || file.budget.schema > 1) throw new Error('הקובץ נשמר בגרסה חדשה יותר של האתר');
  return file.budget;
}
function portfolioOf(file) {
  if (file.format !== PORTFOLIO_FORMAT || !isObj(file.portfolio)) throw new Error('חלק ההשקעות בקובץ לא תקין');
  return { ...file.portfolio, ...(isObj(file.market) ? { market: file.market } : {}) };
}

// Checks a backup file (the calculators' file or a whole-site file) and returns its data, or throws a Hebrew message.
// A whole-site file (ANAV-OLD 98-site-backup.js) also brings its budget, portfolio and savings plan, each checked
// the way the old site checks it; a part the file does not have is simply absent from the result. A file of the budget alone
// (also the one kept in a folder, anav-budget.json) or of the investments alone gives only that part, without `values`.
export function parseBackup(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (_) { throw new Error('הקובץ אינו JSON תקין'); }
  if (parsed?.format === BUDGET_FORMAT) return { budget: budgetOf(parsed) };
  if (parsed?.format === PORTFOLIO_FORMAT) return { portfolio: portfolioOf(parsed) };
  const site = parsed?.format === SITE_FORMAT ? parsed : null;
  if (site) parsed = site.calculators || {};
  if (parsed?.kind !== BACKUP_KIND || !isValidData(parsed.data)) throw new Error('זה אינו קובץ גיבוי נתמך');
  if (!site) return parsed.data;
  const data = { ...parsed.data };
  if (site.budget) data.budget = budgetOf(site.budget);
  if (site.portfolio) data.portfolio = portfolioOf(site.portfolio);
  const planner = site.extras?.planner;
  if (isObj(planner) && Array.isArray(planner.items)) data.allocation = planner;
  const growth = site.extras?.prefs?.[OLD_KEYS.growth];
  if (isObj(growth)) data.growth = growth;
  if (site.dashboards) {
    if (!isObj(site.dashboards) || !Array.isArray(site.dashboards.boards)) throw new Error('חלק הלוחות בקובץ לא תקין');
    data.dashboards = site.dashboards;
  }
  const quiz = site.extras?.prefs?.[OLD_KEYS.quiz], seen = site.extras?.prefs?.['anav.budget.ui.v1'];
  if (isQuiz(quiz)) data.quiz = upgrade(quiz);   // the first version is brought over; a newer one is kept as it is
  if (isObj(seen)) data.budgetUi = seen;
  return data;
}

// Restoring a file: the file's state, with the budget, portfolio and savings plan kept from here when the file has none
// (as the old site leaves a missing part as it is). A file of one part alone changes that part and nothing else.
export function mergeRestore(current, incoming) {
  if (!incoming.values) return { ...current, ...incoming };
  const out = { ...incoming };
  if (!isObj(out.portfolioPlans)) delete out.portfolioPlans;   // a damaged plan in a file does not take the place of a good one
  if (!isObj(out.incomes)) delete out.incomes;
  if (!isObj(out.budgetSplits)) delete out.budgetSplits;
  if (!isQuiz(out.quiz)) delete out.quiz;
  for (const k of [...PARTS, ...CHOICES]) if (out[k] === undefined && current?.[k] !== undefined) out[k] = current[k];
  return out;
}

// The first time this site opens in a browser that has the old site's data under its own keys, that data is taken.
// A part already here is never replaced.
export function adoptOldKeys(data, storage = globalThis.localStorage) {
  const out = { ...data };
  for (const k of PARTS) {
    if (out[k] !== undefined) continue;
    try {
      const v = JSON.parse(storage?.getItem(OLD_KEYS[k]) || 'null');
      if (isObj(v)) out[k] = v;
    } catch (_) { /* unreadable: leave it */ }
  }
  return out;
}

// Clamps each value to its field's range, as the old restore does. Choices that are not numbers (the position's
// market, its symbol, the way each value is set) are kept as they are.
export function clampValues(values, fieldsByCalc) {
  const out = {};
  for (const [key, inputs] of Object.entries(values)) {
    const fields = fieldsByCalc[key];
    if (!fields || !inputs || typeof inputs !== 'object') { out[key] = inputs; continue; }
    out[key] = Object.fromEntries(Object.entries(inputs).filter(([, v]) => typeof v === 'string' || typeof v === 'boolean'));
    for (const [name, , min, max, , fallback] of fields) {
      const v = Number(inputs[name]);
      out[key][name] = Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
    }
  }
  return out;
}

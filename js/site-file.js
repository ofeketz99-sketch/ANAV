// The one file of the whole site, ANAV.anav, that keeps itself up to date in a folder the user chose (folder-file.js). It is an
// ordinary backup file (backup.js), so it can also be restored by hand, on any device. Here: its format, and how two versions of
// the site's state are joined when two computers wrote to it. Pure functions, no DOM.
import { siteBackupText, parseBackup, buildData } from './backup.js';
import { BudgetEngine as B } from './budget-engine.js';
import { PortfolioStore } from './portfolio-store.js';
import { FileError } from './folder-file.js';
import { fileKey, importsOf } from './imports.js';

export const NAME = 'ANAV.anav', DAMAGED = 'ANAV-damaged-';
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** Equal in content: the order of the keys does not count, and a key without a value is like no key. */
export function equal(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  for (const k of Object.keys(a)) if (!equal(a[k], b[k])) return false;
  for (const k of Object.keys(b)) if (b[k] !== undefined && a[k] === undefined) return false;
  return true;
}
// Live prices are loaded again by themselves: they go into the file with the next change, and are not a change of their own.
const noPrices = s => { if (!s?.portfolio?.market) return s; const { market, ...portfolio } = s.portfolio; return { ...s, portfolio }; };
export const sameSite = (a, b) => equal(noPrices(a), noPrices(b));

export const siteText = (state, now) => siteBackupText(state, now);
export function parseSite(text) {
  let raw = null;
  try { raw = JSON.parse(text); } catch (_) { throw new FileError('bad'); }
  if (raw?.format !== 'anav-site-backup') throw new FileError('bad');
  if (raw.version > 1 || raw.budget?.version > 1 || raw.budget?.budget?.schema > 1 || raw.calculators?.data?.version > 1) throw new FileError('newer');
  try { return parseBackup(text); } catch (_) { throw new FileError('bad'); }
}
// As the state comes back from the file, so what was read can be compared with what is here.
export const normalizeSite = s => parseSite(siteText(isObj(s?.values) ? s : buildData({}, s || {}), new Date(0)));

const size = v => (Array.isArray(v) ? v.length : 0);
/** The records that took work to put in: none here, while the file had some, means the browser lost them. */
export const countSite = s => B.countRows(s?.budget) + size(s?.portfolio?.transactions) + size(s?.portfolio?.snapshots) + size(s?.incomes?.sources);

// The chart that is open in the training, with the position on it: the prices of one do not fit the position of another.
const openChart = x => isObj(x) && x.id === undefined && typeof x.symbol === 'string' && typeof x.date === 'string';
const records = list => Array.isArray(list) && list.every(x => isObj(x) && x.id !== undefined);
// Three ways: what changed on one side only is taken from it; what changed on both is joined part by part, and in the end mine wins.
function join(base, mine, theirs) {
  if (equal(mine, theirs) || equal(theirs, base)) return mine;
  if (equal(mine, base)) return theirs;
  if (mine === undefined) return theirs;   // removed here, changed there
  if (theirs === undefined) return mine;
  if (openChart(mine) && openChart(theirs)) return mine;
  if (isObj(mine) && isObj(theirs)) {
    // Two formats of one part are not mixed: the newer one is kept whole.
    if (Number.isFinite(mine.version) && Number.isFinite(theirs.version) && mine.version !== theirs.version) return mine.version > theirs.version ? mine : theirs;
    const out = {}, b = isObj(base) ? base : {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) { const v = join(b[k], mine[k], theirs[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (records(mine) && records(theirs)) return joinRecords(records(base) ? base : [], mine, theirs);
  return mine;
}
function joinRecords(base, mine, theirs, key = x => x.id) {
  const by = list => new Map(list.map(x => [key(x), x])), b = by(base), m = by(mine), t = by(theirs), out = [];
  for (const x of mine) { const v = join(b.get(key(x)), x, t.get(key(x))); if (v !== undefined) out.push(v); }
  for (const x of theirs) if (!m.has(key(x)) && !(b.has(key(x)) && equal(x, b.get(key(x))))) out.push(x);
  return out;
}
function joinPortfolio(base, mine, theirs) {
  const out = join(base, mine, theirs);
  if (out === mine || out === theirs) return out;
  // The same broker's file read on two computers gave the same action two ids.
  const ids = list => new Set((list || []).map(x => x.id)), here = ids(mine.transactions), there = ids(theirs.transactions);
  const keys = new Set((out.transactions || []).filter(t => t.importKey && here.has(t.id)).map(t => t.importKey));
  if (out.transactions) out.transactions = out.transactions.filter(t => here.has(t.id) || !there.has(t.id) || !keys.has(t.importKey));
  // One account value per date; ours comes first.
  const dates = new Set();
  if (out.snapshots) out.snapshots = out.snapshots.filter(s => !dates.has(s.date) && dates.add(s.date));
  return out;
}
export function mergeSite(base, mine, theirs) {
  const { budget: b0, portfolio: p0, ...b } = base || {}, { budget: b1, portfolio: p1, ...m } = mine, { budget: b2, portfolio: p2, ...t } = theirs;
  const out = join(b, m, t);
  if (out !== m && out !== t && m.imports && t.imports) out.imports = joinRecords(importsOf(b), importsOf(m), importsOf(t), fileKey).sort((x, y) => y.at - x.at);
  const changed = b1 && b2 && !equal(b1, b2) && !equal(b1, b0) && !equal(b2, b0);
  const budget = changed ? B.merge(B.normalize(b0 || null), B.normalize(b1), B.normalize(b2), PortfolioStore) : join(b0, b1, b2);
  const portfolio = p1 && p2 ? joinPortfolio(p0, p1, p2) : join(p0, p1, p2);
  return { ...out, ...(budget ? { budget } : {}), ...(portfolio ? { portfolio } : {}) };
}
export const SITE = { normalize: normalizeSite, empty: () => normalizeSite(null), merge: mergeSite, count: countSite };

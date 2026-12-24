// What came in each month, by its source. Pure (no DOM, no storage). store.incomes = { version, sources: [{ id, name, color }],
// months: { 'YYYY-MM': { sourceId: agorot } } }. Net sums, in the month the money came in. A month or a source with nothing
// written is not known (null) and never 0; a 0 that was typed is kept.
export const VERSION = 1, COLOURS = 8, FIRST = 'משכורת';
const MAX_SOURCES = 20, MAX_CENTS = 1e11;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const isMonth = k => /^\d{4}-(0[1-9]|1[0-2])$/.test(k || '');
export const shift = (k, n) => new Date(Date.UTC(+k.slice(0, 4), +k.slice(5) - 1 + n, 1)).toISOString().slice(0, 7);
const goodSum = v => Number.isInteger(v) && v >= 0 && v <= MAX_CENTS;

/** Reads anything without failing. Data of a newer version is marked `newer`: it is not shown and not written over. */
export function normalize(raw) {
  const d = { version: VERSION, sources: [], months: {} };
  if (!isObj(raw)) return d;
  if (Number(raw.version) > VERSION) return { ...d, newer: true };
  const ids = new Set();
  for (const s of Array.isArray(raw.sources) ? raw.sources : []) {
    const id = isObj(s) && typeof s.id === 'string' ? s.id.slice(0, 40) : '';
    if (!id || ids.has(id) || d.sources.length >= MAX_SOURCES) continue;
    ids.add(id);
    d.sources.push({ id, name: typeof s.name === 'string' ? s.name.slice(0, 40) : '', color: Number.isInteger(s.color) && s.color >= 1 && s.color <= COLOURS ? s.color : freeColour(d.sources) });
  }
  for (const [k, m] of Object.entries(isObj(raw.months) ? raw.months : {})) {
    if (!isMonth(k) || !isObj(m)) continue;
    const row = Object.fromEntries(Object.entries(m).filter(([id, v]) => ids.has(id) && goodSum(v)));
    if (Object.keys(row).length) d.months[k] = row;
  }
  return d;
}
function freeColour(sources) {
  for (let c = 1; c <= COLOURS; c++) if (!sources.some(s => s.color === c)) return c;
  return sources.length % COLOURS + 1;
}
/** Shekels as typed → agorot; null when empty, undefined when it is not a sum. */
export function parseSum(text) {
  const t = String(text ?? '').replace(/[,\s₪]/g, '');
  if (!t) return null;
  const v = /^\d*\.?\d*$/.test(t) && /\d/.test(t) ? Math.round(Number(t) * 100) : NaN;
  return goodSum(v) ? v : undefined;
}

export const monthsOf = d => Object.keys(d.months).sort();
export const nameOf = (d, s) => s.name || 'מקור ' + (d.sources.indexOf(s) + 1);
export function addSource(d, name = '') {
  if (d.sources.length >= MAX_SOURCES) return d;
  const top = d.sources.reduce((m, s) => Math.max(m, Number(/^s(\d+)$/.exec(s.id)?.[1]) || 0), 0);
  return { ...d, sources: [...d.sources, { id: 's' + (top + 1), name: name.slice(0, 40), color: freeColour(d.sources) }] };
}
export const renameSource = (d, id, name) => ({ ...d, sources: d.sources.map(s => (s.id === id ? { ...s, name: String(name).slice(0, 40) } : s)) });
const without = (row, id) => { const { [id]: gone, ...rest } = row || {}; return rest; };
function withMonth(d, k, row) {
  const { [k]: was, ...rest } = d.months;
  return { ...d, months: Object.keys(row).length ? { ...rest, [k]: row } : rest };
}
/** cents null: this source has nothing written in this month. */
export function setSum(d, k, id, cents) {
  if (!isMonth(k) || !d.sources.some(s => s.id === id) || (cents !== null && !goodSum(cents))) return d;
  return withMonth(d, k, cents === null ? without(d.months[k], id) : { ...d.months[k], [id]: cents });
}
/** In how many months the source has a sum. */
export const usedIn = (d, id) => monthsOf(d).filter(k => id in d.months[k]).length;
export function removeSource(d, id) {
  return monthsOf(d).reduce((all, k) => withMonth(all, k, without(d.months[k], id)), { ...d, sources: d.sources.filter(s => s.id !== id) });
}
export const clearMonth = (d, k) => withMonth(d, k, {});
/** The closest month before this one that has something written. */
export const before = (d, k) => monthsOf(d).filter(m => m < k).at(-1) || null;
/** What is empty in this month, as in the last one before it. What was typed here stays. */
export const fillFromBefore = (d, k) => { const from = before(d, k); return from ? withMonth(d, k, { ...d.months[from], ...d.months[k] }) : d; };

/** One month: the sum of what is written, and each source's part of it (percent). */
export function monthOf(d, k) {
  const row = d.months[k];
  if (!row) return { total: null, parts: [] };
  const total = Object.values(row).reduce((a, b) => a + b, 0);
  return { total, parts: d.sources.filter(s => s.id in row).map(s => ({ id: s.id, name: nameOf(d, s), color: s.color, cents: row[s.id], share: total ? 100 * row[s.id] / total : null })) };
}
/** The sources that matter in a month: with a sum in it or in the written months beside it, or never used yet. */
export function sourcesAt(d, k) {
  const near = [d.months[k], d.months[before(d, k)], d.months[monthsOf(d).find(m => m > k)]].filter(Boolean);
  return d.sources.filter(s => near.some(m => s.id in m) || !usedIn(d, s.id));
}
/** The mean of the last months that have something written, up to `last`. */
export function average(d, last, n = 3) {
  const used = monthsOf(d).filter(k => k <= last).slice(-n);
  return used.length ? { months: used.length, cents: Math.round(used.reduce((sum, k) => sum + monthOf(d, k).total, 0) / used.length) } : null;
}
export function latest(d, last) {
  const k = monthsOf(d).filter(m => m <= last).at(-1);
  return k ? { month: k, cents: monthOf(d, k).total } : null;
}
/** What is left of the income after the charges: known only when both are. */
export const leftOf = (income, spent) => (income === null || income === undefined || spent === null || spent === undefined ? null : income - spent);

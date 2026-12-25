// The list of files that were brought in (store.imports): what each one was, when, and what of it is in the data now.
// Only the names and the counts are kept, not the files themselves. Pure functions, no DOM.
const KINDS = ['charges', 'trades', 'restore'];
const MAX = 300;
/** What tells one entry of the list from another. */
export const fileKey = x => [x.kind, x.at, x.name, x.month || '', x.card || ''].join('|');
export const importsOf = store => (Array.isArray(store?.imports) ? store.imports : []).filter(x => x && KINDS.includes(x.kind) && typeof x.name === 'string' && Number.isFinite(x.at));
export const addImports = (store, entries, at = Date.now()) => [...entries.map(e => ({ ...e, at })), ...importsOf(store)].slice(0, MAX);

// Imported actions that no file in the list says are its own.
function unclaimed(store) {
  const own = new Set(importsOf(store).flatMap(x => x.ids || []));
  return (store?.portfolio?.transactions || []).filter(t => (t.source === 'excel' || t.source === 'broker') && !own.has(t.id));
}

/**
 * Takes files out, with what they brought in. keys: of entries in the list · 'before|month|card': a statement whose name is
 * not known · 'before-trades': imported actions of no known file. Returns the three parts of the store, and what went:
 * { budget, portfolio, imports, gone: { files, charges, actions } }. A file that was replaced, or whose actions cannot be told
 * from others, only leaves the list.
 */
export function removeFiles(store, keys) {
  const L = importList(store), out = new Set(keys), gone = { files: 0, charges: 0, actions: 0 };
  let { budget, portfolio } = store;
  const dropCard = (month, card) => {
    const m = budget?.months?.[month];
    if (!m) return;
    const { [card]: meta, ...cards } = m.cards || {}, rows = m.rows.filter(r => r.card !== card), { [month]: old, ...rest } = budget.months;
    gone.charges += m.rows.length - rows.length;
    budget = { ...budget, months: rows.length || Object.keys(cards).length ? { ...budget.months, [month]: { ...m, cards, rows } } : rest };
  };
  for (const x of L.charges) if (out.has(x.key)) { gone.files++; if (x.state === 'live') dropCard(x.month, x.card); }
  for (const x of L.before) if (out.has(x.key)) { gone.files++; dropCard(x.month, x.card); }
  const ids = new Set(), snapIds = new Set();
  for (const x of L.trades) if (out.has(x.key)) { gone.files++; (x.ids || []).forEach(id => ids.add(id)); (x.snapIds || []).forEach(id => snapIds.add(id)); }
  if (out.has('before-trades')) gone.files++, unclaimed(store).forEach(t => ids.add(t.id));
  gone.files += L.restores.filter(x => out.has(x.key)).length;
  if (ids.size || snapIds.size) {
    const transactions = (portfolio?.transactions || []).filter(t => !ids.has(t.id)), snapshots = (portfolio?.snapshots || []).filter(s => !snapIds.has(s.id));
    gone.actions = (portfolio?.transactions || []).length - transactions.length;
    portfolio = { ...portfolio, transactions, snapshots };
  }
  return { budget, portfolio, imports: importsOf(store).filter(x => !out.has(fileKey(x))), gone };
}

/**
 * The data that came from the chosen files, to be exported alone: { budget, ids }. budget: only those months and cards, or null ·
 * ids: of the actions · unknown: chosen files whose actions cannot be told from others.
 */
export function dataOfFiles(store, keys) {
  const L = importList(store), out = new Set(keys), live = [...L.charges.filter(x => x.state === 'live'), ...L.before].filter(x => out.has(x.key)), months = {};
  for (const x of live) {
    const from = store.budget.months[x.month], to = months[x.month] ||= { ...from, cards: {}, rows: [] };
    to.cards[x.card] = from.cards[x.card];
    to.rows.push(...from.rows.filter(r => r.card === x.card));
  }
  const trades = L.trades.filter(x => out.has(x.key)), ids = new Set(trades.flatMap(x => x.ids || []));
  if (out.has('before-trades')) unclaimed(store).forEach(t => ids.add(t.id));
  return { budget: live.length ? { ...store.budget, months } : null, ids, unknown: trades.filter(x => !x.ids).length };
}

/** Statements in groups, for the window: by 'card', 'year' or 'when' (the month they were brought in). Newest first in each. */
export function groupFiles(list, by) {
  const of = { card: x => x.card, year: x => x.month.slice(0, 4), when: x => (x.at ? new Date(x.at).toLocaleDateString('sv').slice(0, 7) : '') }[by], map = new Map();
  for (const x of list) { const k = of(x); if (!map.has(k)) map.set(k, []); map.get(k).push(x); }
  const sorted = l => l.toSorted((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : (b.at || 0) - (a.at || 0)));
  return [...map].sort(([a], [b]) => (by === 'card' ? a.localeCompare(b) : b.localeCompare(a))).map(([key, l]) => ({ key, files: sorted(l), n: l.reduce((s, x) => s + (x.n || 0), 0) }));
}

/**
 * Every entry has its `key`. charges: each file with `state`: 'live', 'replaced' (a later file of that month and card took its place) or 'gone';
 * before: what is in the data from files that came in before this list was kept, so their names are not known.
 */
export function importList(store) {
  const all = importsOf(store).toSorted((a, b) => b.at - a.at), months = store?.budget?.months || {}, seen = new Set();
  const countOf = (month, card) => (months[month]?.rows || []).filter(r => r.card === card).length;
  const charges = all.filter(x => x.kind === 'charges').map(x => {
    const key = x.month + '|' + x.card, meta = months[x.month]?.cards?.[x.card], live = !!meta && !meta.manual, state = !live ? 'gone' : seen.has(key) ? 'replaced' : 'live';
    seen.add(key);
    return { ...x, key: fileKey(x), state, n: state === 'live' ? countOf(x.month, x.card) : x.n || 0 };
  });
  const before = Object.keys(months).sort().reverse().flatMap(month => Object.keys(months[month].cards || {})
    .filter(card => !seen.has(month + '|' + card) && !months[month].cards[card].manual).map(card => ({ key: `before|${month}|${card}`, month, card, n: countOf(month, card), state: 'live' })));
  // A file logged with the ids of what it brought in is followed: `left` is how much of it is still in the log.
  const have = new Set((store?.portfolio?.transactions || []).map(t => t.id)), snaps = new Set((store?.portfolio?.snapshots || []).map(s => s.id));
  const trades = all.filter(x => x.kind === 'trades').map(x => {
    const sum = x.ids ? x.ids.length + (x.snapIds || []).length : 0, left = x.ids ? x.ids.filter(id => have.has(id)).length + (x.snapIds || []).filter(id => snaps.has(id)).length : null;
    return { ...x, key: fileKey(x), left, state: sum && !left ? 'gone' : 'live' };
  });
  const loose = trades.reduce((sum, x) => sum + (x.ids ? 0 : x.transactions || 0), 0);
  return { charges, before, trades, tradesBefore: Math.max(0, unclaimed(store).length - loose), restores: all.filter(x => x.kind === 'restore').map(x => ({ ...x, key: fileKey(x), state: 'live' })) };
}
// After a restore: the file's own list, and from here only what tells of parts the file did not replace.
export function restoredImports(current, incoming) {
  const kept = { charges: 'budget', trades: 'portfolio' };
  return [...importsOf(incoming), ...importsOf(current).filter(x => x.kind === 'restore' || !incoming[kept[x.kind]])]
    .filter((x, i, all) => all.findIndex(y => y.kind === x.kind && y.at === x.at && y.name === x.name && y.month === x.month && y.card === x.card) === i).slice(0, MAX);
}

// The list of files that were brought in (store.imports): what each one was, when, and what of it is in the data now.
// Only the names and the counts are kept, not the files themselves. Pure functions, no DOM.
const KINDS = ['charges', 'trades', 'restore'];
const MAX = 300;
export const importsOf = store => (Array.isArray(store?.imports) ? store.imports : []).filter(x => x && KINDS.includes(x.kind) && typeof x.name === 'string' && Number.isFinite(x.at));
export const addImports = (store, entries, at = Date.now()) => [...entries.map(e => ({ ...e, at })), ...importsOf(store)].slice(0, MAX);

/**
 * charges: each file with `state`: 'live', 'replaced' (a later file of that month and card took its place) or 'gone';
 * before: what is in the data from files that came in before this list was kept, so their names are not known.
 */
export function importList(store) {
  const all = importsOf(store).toSorted((a, b) => b.at - a.at), months = store?.budget?.months || {}, seen = new Set();
  const countOf = (month, card) => (months[month]?.rows || []).filter(r => r.card === card).length;
  const charges = all.filter(x => x.kind === 'charges').map(x => {
    const key = x.month + '|' + x.card, live = !!months[x.month]?.cards?.[x.card], state = !live ? 'gone' : seen.has(key) ? 'replaced' : 'live';
    seen.add(key);
    return { ...x, state };
  });
  const before = Object.keys(months).sort().reverse().flatMap(month => Object.keys(months[month].cards || {})
    .filter(card => !seen.has(month + '|' + card)).map(card => ({ month, card, n: countOf(month, card) })));
  const trades = all.filter(x => x.kind === 'trades'), logged = trades.reduce((sum, x) => sum + (x.transactions || 0), 0);
  const fromExcel = (store?.portfolio?.transactions || []).filter(t => t.source === 'excel' || t.source === 'broker').length;
  return { charges, before, trades, tradesBefore: Math.max(0, fromExcel - logged), restores: all.filter(x => x.kind === 'restore') };
}
// After a restore: the file's own list, and from here only what tells of parts the file did not replace.
export function restoredImports(current, incoming) {
  const kept = { charges: 'budget', trades: 'portfolio' };
  return [...importsOf(incoming), ...importsOf(current).filter(x => x.kind === 'restore' || !incoming[kept[x.kind]])]
    .filter((x, i, all) => all.findIndex(y => y.kind === x.kind && y.at === x.at && y.name === x.name && y.month === x.month && y.card === x.card) === i).slice(0, MAX);
}

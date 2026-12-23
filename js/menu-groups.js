// The menu's groups: open or close all of them at once, and find them on the next visit as they were left. Kept in this
// browser only (a key of its own), because it is about the screen and not about the user's data.
const KEY = 'anav.menu.v1';

/** The names of the closed groups, from what was saved. */
export function closedGroups(raw) {
  try { const v = JSON.parse(raw || 'null'); return Array.isArray(v?.closed) ? v.closed.filter(x => typeof x === 'string') : []; } catch (_) { return []; }
}

export function initMenuGroups(tree, { open, close, storage = globalThis.localStorage }) {
  const groups = [...tree.querySelectorAll(':scope > details')], nameOf = g => g.querySelector('summary').textContent.trim();
  let saved = null;
  try { saved = storage?.getItem(KEY); } catch (_) { /* no storage */ }
  const closed = new Set(closedGroups(saved));
  // As they were left, at once and without the closing movement.
  tree.classList.add('is-still');
  for (const g of groups) g.open = !closed.has(nameOf(g));
  requestAnimationFrame(() => requestAnimationFrame(() => tree.classList.remove('is-still')));
  const sync = () => {
    open.disabled = groups.every(g => g.open);
    close.disabled = groups.every(g => !g.open);
  };
  const keep = () => {
    sync();
    try { storage?.setItem(KEY, JSON.stringify({ closed: groups.filter(g => !g.open).map(nameOf) })); } catch (_) { /* no storage */ }
  };
  // Each button leaves itself unavailable, so the focus moves to the other one.
  const all = (state, other) => { for (const g of groups) g.open = state; sync(); other.focus({ preventScroll: true }); };
  open.addEventListener('click', () => all(true, close));
  close.addEventListener('click', () => all(false, open));
  for (const g of groups) g.addEventListener('toggle', keep);
  sync();
}

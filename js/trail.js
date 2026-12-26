// Back and forward between the screens, as in a browser: each move is a step of the window's own history, so the two arrows of the
// top bar, Alt with the same arrow (keys.js) and the browser's own buttons all do the same. The names of the steps are kept for this tab only,
// so that a reload does not forget them.
const KEY = 'anav.trail', MOST = 60;

/** The steps after a move to `hash` from step `at`: what was ahead is dropped, and a very long list loses its beginning. */
export function stepTo(list, at, hash) {
  const next = [...list.slice(0, at + 1), hash];
  return { list: next, at: next.length - 1 };
}
/** What was kept, when it still tells the truth about the step the window is on; else a new beginning. */
export function readTrail(raw, at, hash) {
  let list = null;
  try { list = JSON.parse(raw || 'null'); } catch (_) { /* a new beginning */ }
  if (Array.isArray(list) && list.every(x => typeof x === 'string') && Number.isInteger(at) && list[at] === hash) return { list, at };
  return { list: [hash], at: 0 };
}

/** back, forward: the two buttons · name(hash): how a screen is called. push(hash) moves on; arrived() after the window moved by itself. */
export function createTrail({ back, forward, name }) {
  let raw = null;
  try { raw = sessionStorage.getItem(KEY); } catch (_) { /* no storage */ }
  let { list, at } = readTrail(raw, history.state?.at, location.hash);
  const mark = () => history.replaceState({ ...history.state, at }, '');
  function keep() {
    try { sessionStorage.setItem(KEY, JSON.stringify(list.length > MOST * 4 ? list.map((x, i) => (Math.abs(i - at) > MOST ? '' : x)) : list)); } catch (_) { /* no storage */ }
    for (const [button, to, word] of [[back, list[at - 1], 'אחורה'], [forward, list[at + 1], 'קדימה']]) {
      const text = to === undefined ? word : `${word}: ${name(to) || 'המסך הקודם'}`;
      // A button that has just become unavailable keeps the focus on its neighbour, not on the page.
      if (to === undefined && button === document.activeElement) queueMicrotask(() => [back, forward].find(b => !b.disabled)?.focus({ preventScroll: true }));
      button.disabled = to === undefined;
      button.title = `${text} (Alt+${button === back ? '→' : '←'})`;
      button.setAttribute('aria-label', text);
    }
  }
  back.addEventListener('click', () => history.back());
  forward.addEventListener('click', () => history.forward());
  mark(); keep();
  return {
    push(hash) { ({ list, at } = stepTo(list, at, hash)); history.pushState({ at }, '', hash); keep(); },
    arrived() {
      const to = history.state?.at;
      if (Number.isInteger(to)) { at = to; list[at] = location.hash; for (let i = 0; i < at; i++) list[i] ??= ''; } else { ({ list, at } = stepTo(list, at, location.hash)); mark(); }   // an address typed by hand
      keep();
    },
  };
}

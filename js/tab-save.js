// Saving in the browser when the site is open in more than one tab. Every tab holds the whole state, so a tab that writes what it
// has would put back what another one changed. Here a save first looks at what is stored: when another tab wrote to it, the two are
// joined by what each changed since they last met (mergeSite, as with the file in the folder). No DOM.
import { STORAGE_KEY } from './backup.js';
import { mergeSite, sameSite, equal } from './site-file.js';

const plain = s => JSON.parse(JSON.stringify(s));
const read = text => { try { const s = JSON.parse(text); return s?.version === 1 && s.values && typeof s.values === 'object' ? s : null; } catch (_) { return null; } };

/** free(): makes room when the browser has none, by dropping what can be loaded again. */
export function createTabSave({ storage = globalThis.localStorage, free = () => {} } = {}) {
  // seen: the text that was stored when this tab last looked · base: the state this tab held then, what its own changes are counted from.
  let seen = null, base = null, ok = true;
  const stored = () => { try { return storage.getItem(STORAGE_KEY); } catch (_) { return null; } };
  const put = text => { try { storage.setItem(STORAGE_KEY, text); return true; } catch (_) { return false; } };
  /** The state with what another tab wrote since, or null when there is nothing new. */
  function meet(state) {
    const raw = stored();
    if (raw === null || raw === seen) return null;
    const theirs = read(raw);
    seen = raw;
    if (!theirs) return null;
    const mine = plain(state), next = plain(mergeSite(JSON.parse(base), mine, theirs));
    base = raw;
    return sameSite(next, mine) ? null : next;
  }
  return {
    start(state) { seen = stored(); base = JSON.stringify(state); },
    /** → the joined state, when it is not the one that was given; else null. */
    pull: meet,
    /** → { ok, state }: was it kept, and the joined state when it is not the one that was given. */
    save(state) {
      const next = meet(state), text = JSON.stringify(next || state);
      ok = put(text);
      if (!ok) { try { free(); } catch (_) { /* no storage at all */ } ok = put(text); }
      if (ok) seen = base = text;
      return { ok, state: next };
    },
    ok: () => ok,
  };
}
/** The parts of the state that are not the same in both. */
export const partsChanged = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !equal(a[k], b[k]));

// The test on the user's own positions: an entry of an earlier test comes back without its name and its end, and the user says whether it
// gained. Here are the rules only: which entries come back, and what is kept. No page and no network.
import { entered } from './training-plans.js';

export const OWN_SIZES = [5, 10, 20];
const LIMIT = 60;
/** The entries that can be asked about: bought, over, and neither a gain nor a loss of nothing. */
export const ownable = rounds => rounds.filter(r => entered(r) && r.out.r !== 0);
/** What was answered on each entry before: Map of its id to { at: the last time, right: was the last answer right }. */
export function askedOf(own) {
  const by = new Map();
  for (const t of own.tests) for (const q of t.list) by.set(q.id, { at: t.at, right: q.said === q.won });
  return by;
}
/** The entries of a new test, as ids. First those that were never asked, the oldest first, because they are the least remembered; then those that
 *  were answered wrong; then the rest, the longest ago first. Half are gains and half are losses, as far as there are enough of each. */
export function chooseOwn(rounds, own, size, random = Math.random) {
  const was = askedOf(own), rank = r => { const a = was.get(r.id); return !a ? 0 : a.right ? 2 : 1; }, when = r => was.get(r.id)?.at || r.at;
  const all = ownable(rounds).sort((a, b) => rank(a) - rank(b) || (when(a) < when(b) ? -1 : 1)), gains = all.filter(r => r.out.r > 0), losses = all.filter(r => r.out.r < 0);
  const odd = size % 2 && random() < 0.5 ? 1 : 0, half = Math.floor(size / 2) + odd, g = Math.min(gains.length, Math.max(half, size - losses.length)), l = Math.min(losses.length, size - g);
  const out = [...gains.slice(0, g), ...losses.slice(0, l)].map(r => r.id);
  for (let i = out.length - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [out[i], out[k]] = [out[k], out[i]]; }
  return out;
}

const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null), text = v => typeof v === 'string' && v.length > 0;
const answers = l => (Array.isArray(l) ? l : []).filter(q => obj(q) && text(q.id) && typeof q.said === 'boolean' && typeof q.won === 'boolean').map(q => ({ id: q.id, said: q.said, won: q.won }));
/** The saved part: { tests: finished, oldest first · open: the one that goes on, with the ids that are still to be asked, or null }. */
export function goodOwn(v) {
  const o = obj(v) || {}, base = t => ({ id: t.id, at: String(t.at || ''), list: answers(t.list) }), open = obj(o.open);
  return {
    tests: (Array.isArray(o.tests) ? o.tests : []).filter(t => obj(t) && text(t.id)).map(base).filter(t => t.list.length).slice(-LIMIT),
    open: open && text(open.id) && Array.isArray(open.ids) ? { ...base(open), ids: open.ids.filter(text) } : null,
  };
}
/** What always giving the same answer would have brought, as a part: the rate to be better than. */
export const steady = list => { const n = list.filter(q => q.won).length; return list.length ? Math.max(n, list.length - n) / list.length : null; };

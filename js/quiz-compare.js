// Two finished questionnaires side by side, and the line of the owner's scores over time. Pure. Only questionnaires of today's
// method: the scores of the first one were made another way and stand on their own.
import { ALL } from './quiz-data.js';
import { look, chosen, evaluate } from './quiz-score.js';
import { mirror } from './quiz-mirror.js';

const scoreOf = x => (x.method !== 1 && x.done ? evaluate(x).score : null);   // made from the answers, so it is always by today's rules
const byDate = (p, q) => String(p.done).localeCompare(String(q.done));
/** The finished ones, the oldest first. */
export const finished = st => st.items.filter(x => scoreOf(x) !== null).sort(byDate);
/** The line: only of the owner, and only from three on. */
export function trend(st) { const list = finished(st).filter(x => x.owner === 'me'); return list.length >= 3 ? list.map(x => ({ id: x.id, name: x.name, at: x.done, score: scoreOf(x) })) : null; }
/** The pair to begin with: this one (or the newest) and the one before it, of the same owner when there is one. */
export function pairOf(st, id) {
  const list = finished(st), b = list.find(x => x.id === id) || list.filter(x => x.owner === 'me').at(-1) || list.at(-1), rest = list.filter(x => x !== b), own = rest.filter(x => x.owner === b?.owner);
  const a = own.filter(x => byDate(x, b) <= 0).at(-1) || own[0] || rest.at(-1);
  return a && b ? [a.id, b.id] : null;
}
const words = (q, v) => (v === undefined ? null : q.num ? String(v) : chosen(q, v).map(o => o[1]).join(', '));

/** same: both are of the owner of the site, so the order in time has a meaning. Then the older one is first. */
export function compare(x, y) {
  const same = x.owner === 'me' && y.owner === 'me', [p, q] = same ? [x, y].sort(byDate) : [x, y], a = mirror(p), b = mirror(q);
  if (a.score === null || b.score === null) return null;
  const A = look(p.answers), B = look(q.answers), asks = (l, id) => l.asked.some(k => k.id === id), ids = l => new Set(l.map(g => g.id)), inA = ids(a.gaps), inB = ids(b.gaps);
  const changed = ALL.filter(k => asks(A, k.id) || asks(B, k.id)).map(k => ({ q: k, topic: k.topic, a: asks(A, k.id) ? words(k, A.a[k.id]) ?? 'לא נענתה' : 'לא נשאלה', b: asks(B, k.id) ? words(k, B.a[k.id]) ?? 'לא נענתה' : 'לא נשאלה', keys: asks(B, k.id) ? B.keys : A.keys })).filter(c => c.a !== c.b);
  const topics = [...new Set([...a.topics, ...b.topics].map(t => t.id))].map(id => { const s = a.topics.find(t => t.id === id), t = b.topics.find(k => k.id === id); return { id, name: (s || t).name, a: s?.score ?? null, b: t?.score ?? null, d: s && t ? t.score - s.score : null }; });
  return { same, items: [p, q], a, b, topics: topics.sort((m, n) => Math.abs(n.d ?? -1) - Math.abs(m.d ?? -1)), closed: a.gaps.filter(g => !inB.has(g.id)), opened: b.gaps.filter(g => !inA.has(g.id)), changed };
}

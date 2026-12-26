// The score of the financial questionnaire, from its answers (quiz-data.js). Pure.
import { TOPICS, ALL, BY, optOf, keysOf } from './quiz-data.js';

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
// The part of each question in the whole. The sums take in every question there is, also those this person is not asked: a topic
// that is mostly not relevant gives little to the score, and one question never carries the full weight of its topic.
const TOTAL = sum(TOPICS, t => t.weight);
export const PART = Object.fromEntries(TOPICS.flatMap(t => { const all = sum(t.qs, q => q.weight); return t.qs.map(q => [q.id, all ? t.weight / TOTAL * q.weight / all : 0]); }));

/** The answers that are answers: of a known question, one of its options. */
export function clean(raw) {
  const out = {};
  for (const q of ALL) {
    const v = raw?.[q.id];
    if (v === undefined || v === null) continue;
    if (q.num) { if (Number.isInteger(v) && v >= 0 && v <= q.num) out[q.id] = v; }
    else if (q.multi) { const list = Array.isArray(v) ? q.opts.map(o => o[0]).filter(id => v.includes(id)) : []; if (list.length) out[q.id] = list; }
    else if (typeof v === 'string' && optOf(q, v)) out[q.id] = v;
  }
  return out;
}
export const chosen = (q, v) => (v === undefined || q.num ? [] : [v].flat().map(id => optOf(q, id)).filter(Boolean));
/** What is asked, and what the answers say about the person (keys). An answer to a question that is hidden says nothing. */
export function look(raw) {
  const a = clean(raw), keys = new Set(), asked = [];
  for (const q of ALL) {
    if (q.when && !q.when(keys)) continue;
    asked.push(q);
    for (const o of chosen(q, a[q.id])) for (const k of keysOf(o)) keys.add(k);
  }
  return { a, keys, asked };
}
export const say = (q, keys) => q.alt?.find(([k]) => keys.has(k))?.[1] || q.text;
/** 0 to 1, or null: not counted. */
export function points(q, v) {
  const list = chosen(q, v).map(o => o[2]).filter(p => p !== null);
  return q.weight && list.length ? sum(list, p => p) / list.length / q.of : null;
}
export function progress(raw) {
  const { a, asked } = look(raw), done = asked.filter(q => a[q.id] !== undefined).length;
  return { done, total: asked.length, pct: Math.round(100 * done / asked.length) };
}
/** The weighted mean of the questions, 0 to 100; ease(id): the part of a question's weight that is taken off. */
export function mean(list, ease = () => 0) {
  const w = r => PART[r.q.id] * (1 - ease(r.q.id)), all = sum(list, w);
  return all > 1e-12 ? 100 * sum(list, r => w(r) * r.s) / all : null;
}
/** The questions that count: [{ q, s }]. */
export const counted = ({ a, asked }) => asked.map(q => ({ q, s: points(q, a[q.id]) })).filter(r => r.s !== null);
/** Each topic: its own score, and how many points of the whole were lost in it. */
export function topicsOf(list) {
  const all = sum(list, r => PART[r.q.id]);
  return TOPICS.map(t => { const own = list.filter(r => r.q.topic === t.id); return { id: t.id, name: t.name, score: own.length ? Math.round(mean(own)) : null, lost: own.length ? 100 * sum(own, r => PART[r.q.id] * (1 - r.s)) / all : 0 }; }).filter(t => t.score !== null);
}
export const BANDS = [[90, 'מצוין', 'הציון בקצה העליון של הסולם.'], [75, 'חזק', 'הציון בחלק הגבוה של הסולם.'], [60, 'יציב', 'הציון מעל אמצע הסולם.'], [40, 'בבנייה', 'הציון סביב אמצע הסולם.'], [0, 'דורש תשומת לב', 'הציון בחלק הנמוך של הסולם.']];
export const bandOf = s => BANDS.find(b => s >= b[0]);

// ── When there is a score at all ───────────────────────────────
// Most of the questions, and every question a limit depends on: without them a serious risk could hide behind a nice number.
// q3, q4, q52 and q71 decide whether the questions of a limit are asked, and q8 is a part of one.
export const PARTLY = 0.7, MUST = ['q3', 'q4', 'q8', 'q34', 'q36', 'q42', 'q51', 'q52', 'q55', 'q57', 'q58', 'q64', 'q71', 'q76', 'q84'];
/** What is still missing for a score: { count, next } (the id of the next question), or null when nothing is. */
export function missing({ a, asked }) {
  const open = q => a[q.id] === undefined, must = asked.filter(q => MUST.includes(q.id) && open(q)), scored = asked.filter(q => q.weight), more = Math.ceil(PARTLY * scored.length - 1e-9) - scored.filter(q => !open(q)).length;
  const own = must.filter(q => q.weight).length;
  if (!must.length && more <= 0) return null;
  return { count: must.length - own + Math.max(own, more), next: (more > own ? asked.find(q => open(q) && (q.weight || must.includes(q))) : must[0]).id };
}

// ── The limits ─────────────────────────────────────────────────
// A serious risk limits the whole score: the lowest limit of all, and 5 less for each other risk. Circumstances do not lift it.
export const LIMITS = [
  ['q57', 50, 'איחור בתשלום או פיגור בהחזר', a => a.q57 === 'yes'],
  ['q58', 50, 'הלוואה שנלקחה כדי להחזיר הלוואה', a => a.q58 === 'stuck'],
  ['q51', 50, 'הימורים או הגרלות ביותר מ־2% מההכנסה', a => a.q51 === 'more'],
  ['q34', 55, 'מינוס כמעט כל הזמן', a => a.q34 === 'always'],
  ['q42', 60, 'שימוש באשראי מתגלגל', a => a.q42 === 'yes'],
  ['q76', 60, 'השקעה של כסף שלווית', a => a.q76 === 'borrowed'],
  ['q55', 60, 'החזר חובות של יותר מ־40% מההכנסה', a => a.q55 === 'p4'],
  ['q64', 65, 'כסף לפחות מחודש מחיה, בלי עזרה מההורים', a => a.q64 === 'm0' && a.q8 === 'no'],
  ['q36', 65, "צ'ק או חיוב שחזר", a => a.q36 === 'yes'],
  ['q84', 75, 'אין ביטוח חיים למי שתלוי בך', a => a.q84 === 'no'],
];
export function limitOf({ a, asked }) {
  const ids = new Set(asked.map(q => q.id)), on = LIMITS.filter(([id, , , is]) => ids.has(id) && is(a));
  return { to: on.length ? Math.max(0, Math.min(...on.map(l => l[1])) - 5 * (on.length - 1)) : 100, why: on.map(l => l[2]), ids: on.map(l => l[0]) };
}

/** { score: null, need } while answers are missing, or the score: raw is what it would be without a limit. */
export function evaluate(item) {
  const seen = look(item.answers), need = missing(seen), list = counted(seen), mark = mean(list);
  if (need || mark === null) return { score: null, need };
  const raw = Math.round(mark), limit = limitOf(seen), score = Math.min(raw, limit.to), b = bandOf(score);
  return { score, raw, limit: score < raw ? limit : null, band: b[1], summary: b[2], topics: topicsOf(list) };
}
/** The picture of the result that is kept with the item, for the list and for comparing. */
export const snapshot = r => ({ score: r.score, raw: r.raw ?? null, topics: Object.fromEntries((r.topics || []).map(t => [t.id, t.score])) });
/** An item after a change. A finished one gets its result again at every change, so no way back to the results shows an old one. */
export function settled(item, now = new Date(), finish = false) {
  const next = { ...item, updated: now.toISOString() };
  if (item.method === 1 || !(item.done || finish)) return next;
  const r = evaluate(next);
  return r.score === null && !item.done ? next : { ...next, done: item.done || next.updated, result: snapshot(r) };
}
export { BY };

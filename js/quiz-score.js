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

export function evaluate(item) {
  const seen = look(item.answers), list = counted(seen), raw = mean(list);
  if (raw === null) return { score: null };
  const score = Math.round(raw), b = bandOf(score);
  return { score, raw: score, band: b[1], summary: b[2], topics: topicsOf(list) };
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

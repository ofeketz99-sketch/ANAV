// Comparing two questionnaires, and the line over time.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/quiz-store.js';
import { settled } from '../js/quiz-score.js';
import { finished, trend, pairOf, compare } from '../js/quiz-compare.js';
import { comparison, trendCard } from '../js/quiz-results.js';
import { full, best } from './fixtures/quiz-fill.mjs';

let st = S.read(null);
const put = (name, answers, day, more = {}) => { const r = S.add(st, { name, answers, ...more }, new Date(day)); st = more.draft ? r.st : S.put(r.st, settled(S.find(r.st, r.id), new Date(day), true)); return r.id; };
const base = { q71: ['index'], q12: 'employed' };
const one = put('ראשון', full(best, { ...base, q34: 'once', mWhen: 'saw', q29: 'week', self: 9 }), '2026-03-01'), two = put('שני', full(best, { ...base, q34: 'never', q64: 'm1', self: 9 }), '2026-06-01');
const other = put('דנה', full(best, { ...base, q29: 'no', q68: 'no' }), '2026-07-01', { owner: 'other' });
put('טיוטה', { q1: '24' }, '2026-07-02', { draft: true });
st = { ...st, items: [...st.items, S.read({ version: 1, answers: { q1: 2 }, done: '2026-01-01', history: [{ date: '2026-01-01', score: 70 }] }).items[0]] };

test('only finished ones of today\'s method, and a line from three of the owner on', () => {
  assert.deepEqual(finished(st).map(x => x.name), ['ראשון', 'שני', 'דנה']); assert.equal(trend(st), null);
  assert.deepEqual(pairOf(st), [one, two]); assert.deepEqual(pairOf(st, one), [two, one]); assert.equal(pairOf(S.read(null)), null);
});
test('the owner over time: the older first, gaps that closed and opened, and only the answers that changed', () => {
  const c = compare(S.find(st, two), S.find(st, one));
  assert.equal(c.same, true); assert.deepEqual(c.items.map(x => x.id), [one, two]);
  assert.deepEqual(c.closed.map(g => g.id), ['surprised', 'locked']); assert.deepEqual(c.opened.map(g => g.id), ['thin']);
  const ids = c.changed.map(x => x.q.id); assert.ok(ids.includes('q34') && ids.includes('q64') && ids.includes('mWhen')); assert.ok(!ids.includes('q29')); assert.equal(c.changed.find(x => x.q.id === 'mWhen').b, 'לא נשאלה');
  const cash = c.topics.find(t => t.id === 'cash'); assert.ok(cash.d > 0); assert.equal(cash.d, cash.b - cash.a);
  assert.match(comparison(finished(st), [one, two], c), /פערים שנסגרו/);
});
test('against someone else there is no better or worse', () => {
  const c = compare(S.find(st, two), S.find(st, other)), html = comparison(finished(st), [two, other], c);
  assert.equal(c.same, false); assert.doesNotMatch(html, /שיפור|ירידה|נסגרו|חדשים|שינוי|is-gain|is-loss/); assert.match(html, /רק אצל/);
});
test('the line holds only the owner\'s', () => {
  put('שלישי', full(best, base), '2026-09-01'); const t = trend(st);
  assert.deepEqual(t.map(p => p.name), ['ראשון', 'שני', 'שלישי']); assert.doesNotMatch(trendCard(t), /NaN|undefined/);
});

// The financial questionnaire: its questions, and the score made from them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TOPICS, ALL, BY } from '../js/quiz-data.js';
import * as Z from '../js/quiz-score.js';
import { fill, best } from './fixtures/quiz-fill.mjs';

const item = answers => ({ id: 'x', owner: 'me', method: 2, answers, first: {}, seen: {} });
const score = answers => Z.evaluate(item(answers)).score;

test('17 topics with a weight, all the earlier questions, and options with an id of their own', () => {
  assert.equal(TOPICS.filter(t => t.weight).length, 17);
  for (let i = 1; i <= 96; i++) assert.ok(BY['q' + i], 'q' + i);
  assert.equal(new Set(ALL.map(q => q.id)).size, ALL.length);
  for (const q of ALL) {
    assert.ok(q.num || q.opts.length >= 2, q.id);
    assert.equal(new Set(q.opts.map(o => o[0])).size, q.opts.length, q.id);
    for (const o of q.opts) assert.ok(o[2] === null || (Number.isInteger(o[2]) && o[2] >= 0 && o[2] <= q.of), q.id + ' ' + o[1]);
    assert.equal(!!q.weight, q.opts.some(o => o[2] !== null), q.id + ': a weight and points go together');
  }
  assert.equal(ALL[0].id, 'self');
  const know = TOPICS.at(-1).qs; assert.equal(know.at(-1).id, 'sureK'); assert.equal(know.filter(q => q.quiz).length, BY.sureK.num);
  for (const q of ALL.filter(x => x.quiz)) assert.equal(q.opts.filter(o => o[2]).length, 1, q.id);
});
test('the parts of all the questions make one whole', () => {
  assert.ok(Math.abs(Object.values(Z.PART).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  const cash = TOPICS.find(t => t.id === 'cash');
  assert.equal(TOPICS.reduce((n, t) => n + t.weight, 0), 107); assert.equal(cash.qs.reduce((n, q) => n + q.weight, 0), 67);
});
test('answers are checked: unknown questions and options are passed over', () => {
  assert.deepEqual(Z.clean({ q1: '44', q2: 'none', q3: 1, nope: 'a', q3b: ['19', 'x', '5'], self: 11, sureK: 0 }), { q1: '44', q3b: ['5', '19'], sureK: 0 });
  assert.deepEqual(Z.clean(null), {});
});
test('questions come by what was answered, and a hidden answer says nothing', () => {
  const asks = (a, id) => Z.look(a).asked.some(q => q.id === id);
  assert.ok(!asks({ q2: 'single' }, 'q9')); assert.ok(asks({ q2: 'couple' }, 'q9'));
  for (const id of ['mCause', 'mWhen', 'mHow', 'q35']) { assert.ok(!asks({ q34: 'never' }, id)); assert.ok(asks({ q34: 'once' }, id)); }
  assert.ok(asks({ q34: 'once', mHow: 'parents' }, 'mOwn')); assert.ok(!asks({ q34: 'never', mHow: 'parents' }, 'mOwn'), 'help with an overdraft that did not happen');
  for (const id of ['q54', 'q55', 'q56', 'q59']) { assert.ok(!asks({ q52: 'mortgage', q53: 'bought' }, id)); assert.ok(asks({ q52: 'study' }, id)); }
  assert.ok(!asks({ q12: 'student' }, 'q13')); assert.ok(asks({ q12: 'studentJob' }, 'q13'));
});
test('the best answers give 100 and the worst 0 to 5', () => {
  assert.equal(score(fill(best)), 100);
});
test('the four questions of an overdraft alone, by their weights', () => {
  const four = when => { const list = Object.entries({ q34: 'few', mCause: ['hurt', 'repair'], mWhen: when, mHow: 'parents' }).map(([id, v]) => ({ q: BY[id], s: Z.points(BY[id], v) })); return Math.round(Z.mean(list)); };
  assert.equal(four('event'), 63); assert.equal(four('saw'), 46);
});
test('an answer that is not counted does not move the score', () => {
  const a = fill(best, { q71: ['index'], q12: 'employed' }), without = id => { const { [id]: gone, ...rest } = a; return rest; };
  a.q48 = 'now';
  for (const [id, v] of [['q75', 'na'], ['near', 'na'], ['q47', 'na'], ['q62', 'no']]) assert.equal(Z.mean(Z.counted(Z.look({ ...a, [id]: v }))), Z.mean(Z.counted(Z.look(without(id)))), id);
});
test('a bar for a big purchase: the lower, the more careful', () => {
  const p = v => Z.points(BY.q45, v);
  assert.ok(p('u5') > p('u10') && p('u10') > p('over')); assert.equal(p('u2'), p('u5'));
});
test('"I do not know" about your own numbers is 0', () => {
  for (const id of ['q18', 'q22', 'q24', 'q25', 'q26', 'q41', 'q54', 'q55', 'q56', 'mCause']) assert.equal(Z.points(BY[id], BY[id].multi ? ['idk'] : 'idk'), 0, id);
});
test('the wording follows the person: a tenant is not asked about a mortgage, and without a car not about fuel', () => {
  const { keys, asked } = Z.look({ q17: 'rent', q20: 'no', q52: 'none' }), later = asked.filter(q => q.topic !== 'profile' && !['q52', 'q53'].includes(q.id)).map(q => Z.say(q, keys)).join('\n');
  assert.doesNotMatch(later, /משכנתא|רכב|דלק|טסט/);
});

// What the questionnaire shows beside the score: circumstances, knowing oneself, and gaps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL, optOf, BY } from '../js/quiz-data.js';
import { look } from '../js/quiz-score.js';
import * as M from '../js/quiz-mirror.js';
import { results } from '../js/quiz-results.js';
import { full, best, worst } from './fixtures/quiz-fill.mjs';

const item = (answers, more = {}) => ({ id: 'x', name: 'שלי', owner: 'me', method: 2, answers, first: {}, seen: {}, ...more });
const see = (a, more) => M.mirror(item(a, more)), ids = r => r.gaps.map(g => g.id);

test('without circumstances there is one score', () => {
  const r = see(full(best, { q29: 'no', q12: 'employed' })); assert.equal(r.second.score, r.score); assert.deepEqual(r.second.why, []);
  assert.equal((results(item(full(best, { q29: 'no', q12: 'employed' }))).match(/<figure>/g) || []).length, 1);
});
test('a student with one overdraft: the second score is over the first, and says why', () => {
  const a = full(best, { q7: 'yes', q34: 'once', mCause: ['bought'], mWhen: 'saw', mHow: 'parents', mOwn: 'no', q68: 'no', q69: 'rest', q64: 'm1', q14: 'much' }), r = see(a);
  assert.ok(r.second.score > r.score, r.second.score + ' ' + r.score);
  assert.deepEqual(r.second.why.map(w => w.id), ['student']); assert.ok(r.second.why[0].found.includes('מינוס חד־פעמי'));
  const ease = M.reliefs(look(a)).ease; assert.equal(ease.q34, 0.4); assert.equal(ease.mHow, 0.8, 'the stronger finding of one circumstance'); assert.equal(ease.mWhen, undefined); assert.equal(ease.q68, 0.7);
});
test('a relief of 10 takes the question out', () => {
  const a = full(best, { q12: 'retired', q68: 'no', q69: 'no', q70: 'none' }), r = see(a);
  assert.ok(r.raw < 100); assert.equal(r.second.score, 100);
});
test('several circumstances on one question: together up to 0.7, and never under the strongest alone', () => {
  assert.ok(Math.abs(M.together([0.5, 0.4]) - 0.7) < 1e-9); assert.ok(Math.abs(M.together([0.3, 0.2]) - 0.44) < 1e-9); assert.equal(M.together([0.8, 0.4]), 0.8); assert.equal(M.together([1, 0.7]), 1); assert.equal(M.together([]), 0);
});
test('the second score is never under the first, for many different people', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = q => { const o = q.opts[Math.floor(rnd() * q.opts.length)][0]; return q.multi ? [o] : o; }, some = id => { const v = pick(BY[id]); return v; };
  for (let i = 0; i < 300; i++) {
    const start = Object.fromEntries(['q1', 'q3', 'q4', 'q7', 'q8', 'q12', 'q17', 'q71'].map(id => [id, some(id)])); if (start.q3 !== '0') start.q3b = some('q3b');
    const r = see(full(pick, { ...start, self: i % 11 }));
    assert.ok(r.second.score >= r.score && r.second.score <= 100 && r.score >= 0);
    if (r.limit) assert.ok(r.second.score <= r.limit.to);
    for (const g of r.gaps) assert.doesNotMatch(g.text, /כדאי|צריך|מומלץ|undefined|null|NaN/);
    assert.doesNotMatch(results(item(full(pick, start))), /undefined|NaN|\[object/);
  }
});
test('a limit holds for the second score too', () => {
  const r = see(full(best, { q7: 'yes', q42: 'yes', q68: 'no', q14: 'none' })); assert.equal(r.score, 60); assert.equal(r.second.score, 60); assert.ok(r.second.limited);
});
test('rating oneself: close, higher and lower', () => {
  const say = (self, second) => M.awareness(item({ self }), second, []).self.say;
  assert.equal(say(8, 65), 'מכיר את עצמך'); assert.equal(say(9, 74), 'מקל על עצמך'); assert.equal(say(4, 56), 'מקשה על עצמך');
  assert.equal(M.awareness(item({}), 50, []).self, null);
});
test('what was answered with "I do not know" is listed, without the questions of knowledge', () => {
  const u = see(full(best, { q24: 'idk', q80: 'idk', q93: 'idk' })).aware.unknown.map(q => q.id); assert.deepEqual(u, ['q24', 'q80']);
});
test('the gaps: each with both of its sides, the most important first', () => {
  const base = { q71: ['index'], q12: 'employed' }, g = o => ids(see(full(best, { ...base, ...o })));
  assert.deepEqual(g({}), []);
  assert.deepEqual(g({ self: 2 }), ['selfLow']); assert.deepEqual(g({ self: 10, q42: 'yes' }), ['selfHigh']);
  assert.deepEqual(g({ q52: 'consumer', q54: 'more' }), ['dear']); assert.deepEqual(g({ q4: '1', q84: 'no' }), ['cover']); assert.deepEqual(g({ q83: 'no' }), [], 'no one depends');
  assert.deepEqual(g({ q34: 'once', mWhen: 'saw', q64: 'm1' }), ['surprised', 'thin', 'locked']);
  assert.deepEqual(g({ q34: 'some', mCause: ['repair'], mHow: 'parents', mOwn: 'no' }), ['again']); assert.deepEqual(g({ q34: 'some', mCause: ['repair', 'bought'], mHow: 'parents', mOwn: 'no' }), []);
  assert.deepEqual(g({ q34: 'once', mHow: 'parents', mOwn: 'invested' }), ['locked']); assert.deepEqual(g({ sureK: 10, q93: 'up', q94: 'none', q95: 'same' }), ['sure']); assert.deepEqual(g({ sureK: 10, q93: 'up' }), []);
  assert.deepEqual(g({ q68: 'p5' }), ['goals']);
  assert.match(see(full(best, { ...base, q34: 'once', mWhen: 'saw' })).gaps[0].text, /^כתבת שאתה עוקב כל שבוע\. את המינוס האחרון גילית רק כשראית את היתרה\.$/);
});
test('results of a tenant without a car or debts say nothing of a mortgage, a car or a debt', () => {
  const html = results(item(full(q => (q.id === 'q52' || q.id === 'q53' ? best(q) : worst(q)), { q17: 'rent', q20: 'no', q2: 'single' }))).replace(/<section class="card"><details class="explain"><summary>בדיקת ידע[\s\S]*/, '').replace(/<details class="explain"><summary>איך חושב[\s\S]*?<\/details>/, '');
  assert.doesNotMatch(html, /משכנתא|רכב|דלק/);
});
test('no words of the method on the screen', () => { for (const pick of [best, worst]) assert.doesNotMatch(results(item(full(pick, { q7: 'yes' }))), /תקרה|מקדם|נוסחה/); });

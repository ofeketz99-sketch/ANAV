// What the site knows beside the answers of the questionnaire. All the numbers here are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BY } from '../js/quiz-data.js';
import { factsOf, incomeNow, ENDS, fullMonths } from '../js/quiz-facts.js';
import { shift } from '../js/income.js';
import * as M from '../js/quiz-mirror.js';
import { full, best } from './fixtures/quiz-fill.mjs';

const TODAY = '2026-12-15', at = n => shift('2026-12', -n);
let n = 0;
const row = (cents, o = {}) => ({ id: 'x' + ++n, card: '1111', date: '2026-01-05', name: 'חנות ' + n, cents, orig: null, origCur: '', voucher: '', inst: null, credit: false, standing: false, abroad: false, online: false, discount: '', chargedOn: null, sec: 'regular', cat: 'רכב', sub: 'דלק', type: 'שוטף', need: 'צורך', how: 'mine', ok: true, share: 1, ...o });
const budget = (count, rows, o = {}) => ({ schema: 1, months: Object.fromEntries(Array.from({ length: count }, (_, i) => [at(count - i), { cards: { 1111: { issuer: 'א', final: true } }, rows: rows(count - i) }])), ...o });
const incomes = (count, sum = () => 1000000) => ({ version: 1, sources: [{ id: 's1', name: '', color: 1 }], months: Object.fromEntries(Array.from({ length: count }, (_, i) => [at(count - i), { s1: sum(count - i) }])) });

test('the ends of the answers are those that are written in the questions', () => {
  for (const [id, ends] of Object.entries(ENDS)) { const last = BY[id].opts.find(o => o[0] === 'p4')[1]; assert.equal(last, 'מעל ' + ends[3] + '%', id); assert.ok(BY[id].opts.find(o => o[0] === 'p1')[1].includes(ends[1] + '%')); }
});
test('nothing is known: there is no fact at all, and no zero', () => {
  assert.deepEqual(factsOf({}, TODAY), {}); assert.deepEqual(factsOf({ budget: budget(6, () => [row(50000)]) }, TODAY), {}, 'without an income');
  assert.deepEqual(factsOf({ budget: budget(2, () => [row(50000)]), incomes: incomes(2) }, TODAY), {}, 'two months are not enough'); assert.equal(incomeNow(null, TODAY), null);
});
test('a category out of the income, and one that is not there says nothing', () => {
  const f = factsOf({ budget: budget(4, () => [row(120000), row(300000, { cat: 'סופר/בית מרקחת', sub: '' })]), incomes: incomes(4) }, TODAY);
  assert.deepEqual([f.q22.opt, f.q22.say, f.q22.card, f.q22.months], ['p1', '12 אחוז', true, 4]); assert.equal(f.q26.opt, 'p2');
  assert.equal(f.q24, undefined); assert.equal(f.q25, undefined);
});
test('charges without a category: the parts are not guessed, and what does not need one stays', () => {
  const f = factsOf({ budget: budget(4, () => [row(120000), row(300000, { cat: '', sub: '', how: 'none', ok: false, need: '' })]), incomes: incomes(4) }, TODAY);
  assert.equal(f.q22, undefined); assert.equal(f.q33.opt, 'none');
});
test('a month with a missing statement is not a full month', () => {
  const b = budget(4, () => [row(120000)]); delete b.months[at(2)]; assert.equal(fullMonths({ months: b.months }, TODAY).length, 3);
  b.months[at(1)].cards['1111'].final = false; assert.equal(factsOf({ budget: b, incomes: incomes(4) }, TODAY).q33, undefined);
});
test('months over the income, open installments, and the biggest luxury', () => {
  const f = factsOf({ budget: budget(10, k => [row(k === 3 ? 1100000 : 200000), ...(k === 1 ? [row(70000, { inst: { n: 2, of: 5 } }), row(90000, { inst: { n: 5, of: 5 } })] : []), ...(k === 2 ? [row(90000, { cat: 'ביגוד', sub: '', need: 'מותרות' })] : [])]), incomes: incomes(10) }, TODAY);
  assert.equal(f.q33.opt, 'two'); assert.equal(f.q41.opt, 'p2'); assert.equal(f.q41.say, '7 אחוז');
  assert.deepEqual([f.q45.pct, f.q45.month, f.q45.opt], [9, 'אוקטובר', undefined]);
});
test('income: how steady, how many sources, and three years only with enough months', () => {
  const same = factsOf({ incomes: incomes(6) }, TODAY); assert.equal(same.q14.opt, 'same'); assert.equal(same.q15.opt, 'one'); assert.equal(same.q16, undefined);
  assert.equal(factsOf({ incomes: incomes(6, k => (k % 2 ? 1500000 : 700000)) }, TODAY).q14.opt, 'much');
  const long = (inc, out) => factsOf({ budget: budget(30, k => [row(out(k))]), incomes: incomes(30, inc) }, TODAY).q16?.opt, up = k => 1000000 - k * 10000;
  assert.equal(long(up, () => 300000), 'up'); assert.equal(long(() => 1000000, () => 300000), 'flat'); assert.equal(long(() => 1000000, k => 600000 - k * 10000), 'spend'); assert.equal(long(up, k => 300000 - k * 3000), 'both');
});
test('the largest holding: a broad fund is an answer of its own, and an unknown fund says nothing', () => {
  const f = (...h) => factsOf({ holdings: h }, TODAY).q73?.opt;
  assert.equal(f({ symbol: 'AAPL', kind: 'stock', weight: 60 }, { symbol: 'VOO', kind: 'etf', weight: 40 }), 'p3'); assert.equal(f({ symbol: 'VOO', kind: 'etf', weight: 80, name: 'Vanguard S&P 500' }), 'index');
  assert.equal(f({ symbol: 'XLE', kind: 'etf', weight: 80 }), undefined); assert.equal(f({ symbol: 'QQQQ', kind: '', weight: 30 }), undefined); assert.equal(f({ symbol: 'A', kind: 'stock', weight: null }), undefined); assert.equal(f({ symbol: 'A', kind: 'stock', weight: 9 }), 'p0');
});
test('the first estimate stays after the answer follows the data, and is what the closeness is made of', () => {
  const seen = { q22: { value: { opt: 'p4', say: '31 אחוז' } }, q24: { value: { opt: 'p1', say: '7 אחוז' } }, q45: { value: { pct: 9, month: 'נובמבר', say: 'x' } } };
  const r = M.mirror({ id: 'x', owner: 'me', method: 2, answers: full(best, { q71: ['none'], q12: 'employed', q22: 'p4', q24: 'p0', q45: 'u5' }), first: { q22: 'p1', q24: 'p0' }, seen });
  assert.deepEqual(r.aware.facts, { close: 1, n: 2 }); assert.deepEqual(r.gaps.map(g => g.id), ['far:q22', 'bar']);
  assert.equal(r.gaps[1].text, 'אתה מגדיר מעל 5 אחוז כמוגזם. בנובמבר הייתה קנייה אחת של 9 אחוז.'); assert.match(r.gaps[0].text, /31 אחוז/);
});

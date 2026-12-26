// Expenses written down as they happen: the budget of the month, what is still to come, and the overlap with the statement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BudgetEngine as B } from '../js/budget-engine.js';
import { PortfolioStore } from '../js/portfolio-store.js';
import * as Q from '../js/quick-expense.js';

const FOOD = B.FOOD, PLAN = { bills: 100000, living: 300000, spending: 100000 }, TODAY = '2026-12-16';
const q = (id, date, cents, cat = FOOD, more = {}) => ({ id, date, cents, cat, sub: '', note: '', pay: 'card', of: 1, at: 0, ...more });
const row = (date, name, cents, more = {}) => ({ date, name, cents, orig: null, origCur: '', voucher: '', inst: null, credit: false, standing: false, abroad: false, online: false, discount: '', chargedOn: null, ...more });
const sheet = (period, rows, more = {}) => ({ period, card: '1234', issuer: 'כאל', final: true, asOf: '', chargeDate: '', sections: { regular: rows, immediate: [], pending: [] }, problems: [], ...more });
const read = (s, ...sheets) => sheets.reduce((a, x) => B.addStatement(a, x).state, s);
const base = (quick = []) => B.normalize({ quick });
const nov = sheet('2026-11', [row('2026-11-10', 'חברת החשמל', 40000, { standing: true }), row('2026-11-28', 'NETFLIX', 5000, { standing: true }), row('2026-11-03', 'KSP', 30000, { inst: { n: 2, of: 4 } })]);
const oct = sheet('2026-10', [row('2026-10-10', 'חברת החשמל', 38000, { standing: true }), row('2026-10-28', 'NETFLIX', 5000, { standing: true })]);

test('a typed sum', () => {
  for (const [t, v] of [['48', 4800], ['48.9', 4890], ['48,90', 4890], ['1,250', 125000], ['1,250.5', 125050], ['₪ 12', 1200], ['', 0], ['0', 0], ['-5', 0], ['abc', 0], ['1.2.3', 0]]) assert.equal(Q.centsOf(t), v, t);
});

test('the month: parts, instalments, what is out, and days', () => {
  const s = base([q('a', '2026-12-02', 60000), q('b', '2026-12-05', 90000, 'קניות מותרות', { of: 3 }), q('c', '2026-12-07', 7000, 'קיזוז'), q('d', '2026-11-20', 20000, 'ביגוד', { of: 2 }), q('e', '2026-11-20', 9900)]);
  const t = Q.monthOf(s, '2026-12', PLAN, TODAY), by = Object.fromEntries(t.parts.map(p => [p.id, p]));
  assert.equal(by.living.spent, 60000); assert.equal(by.spending.spent, 30000 + 10000); assert.equal(t.out, 7000);
  assert.equal(t.spent, 100000); assert.equal(t.left, 400000); assert.equal(t.daysLeft, 16); assert.equal(t.perDay, 25000); assert.ok(t.live);
  assert.equal(Q.monthOf(s, '2027-01', PLAN, TODAY).spent, 30000);
  assert.equal(Q.monthOf(Q.setPart(s, 'קיזוז', 'bills'), '2026-12', PLAN, TODAY).spent, 107000);
});

test('standing orders and instalments are kept aside before they are charged', () => {
  const t = Q.monthOf(read(base(), oct, nov), '2026-12', PLAN, TODAY);
  assert.deepEqual(t.dueList.map(x => x.name), ['NETFLIX']); assert.equal(t.due, 5000);
  assert.deepEqual(t.items.map(x => [x.name, x.kind, x.v]), [['חברת החשמל', 'auto', 40000], ['KSP', 'auto', 30000]]);
  // Written by hand: not expected a second time.
  const by = Q.monthOf(read(base([q('a', '2026-12-11', 41000, 'שירותים', { note: 'חשמל' })]), oct, nov), '2026-12', PLAN, TODAY);
  assert.deepEqual(by.items.map(x => x.kind).sort(), ['auto', 'mine']);
  // The statement of the month came: nothing is expected any more.
  const done = Q.monthOf(read(base(), oct, nov, sheet('2026-12', [row('2026-12-10', 'חברת החשמל', 41500, { standing: true })])), '2026-12', PLAN, '2027-01-12');
  assert.ok(done.closed); assert.equal(done.due, 0); assert.equal(done.spent, 41500);
});

test('the pace: too fast, over, and not because of standing orders', () => {
  assert.equal(Q.monthOf(base([q('a', '2026-12-02', 100000)]), '2026-12', PLAN, TODAY).fast, false);
  assert.equal(Q.monthOf(base([q('a', '2026-12-02', 400000)]), '2026-12', PLAN, TODAY).fast, true);
  assert.ok(Q.monthOf(base([q('a', '2026-12-02', 600000)]), '2026-12', PLAN, TODAY).left < 0);
  assert.equal(Q.monthOf(read(base(), oct, nov), '2026-12', PLAN, '2026-12-11').fast, false);
});

test('the statement: the same expense is counted once, with the category it was given', () => {
  const s = read(base([q('a', '2026-12-08', 15000, 'כלב', { note: 'שוק' }), q('b', '2026-12-09', 20000, FOOD, { pay: 'cash' }), q('c', '2026-12-30', 5000)]), sheet('2026-12', [row('2026-12-10', 'שופרסל', 15000), row('2026-12-11', 'שופרסל', 15000)]));
  const t = Q.settle(s), at = '2027-01-12', m = Q.monthOf(t.state, '2026-12', PLAN, at);
  assert.equal(t.n, 1); assert.equal(t.ask, 0);
  assert.equal(m.spent, 30000 + 20000 + 5000);
  const tied = t.state.months['2026-12'].rows.find(r => r.date === '2026-12-10');
  assert.equal(tied.cat, 'כלב'); assert.equal(tied.how, 'mine'); assert.equal(t.state.quick[0].row, tied.id);
  const r = Q.review(t.state, '2026-12');
  assert.deepEqual([r.sure.length, r.waiting.map(e => e.id).join(), r.cash.length, r.extra.length], [1, 'c', 1, 1]);
  // Again changes nothing, and it lasts through saving; without the month the expense counts again.
  assert.equal(Q.settle(t.state).n, 0);
  assert.deepEqual(B.normalize(JSON.parse(JSON.stringify(t.state))).quick, t.state.quick);
  assert.equal(Q.monthOf({ ...t.state, months: {} }, '2026-12', PLAN, at).spent, 40000);
});

test('one charge takes one expense, and far dates or sums are not the same', () => {
  const s = read(base([q('a', '2026-12-08', 4600), q('b', '2026-12-08', 4600), q('c', '2026-12-01', 9000), q('d', '2026-12-20', 10000)]), sheet('2026-12', [row('2026-12-08', 'שופרסל', 4600), row('2026-12-05', 'שופרסל', 9000), row('2026-12-20', 'שופרסל', 12000)]));
  const m = Q.match(s);
  assert.equal(m.sure.length, 1); assert.equal(m.ask.length, 0);
});

test('a near sum is asked about, and each answer stands', () => {
  const s = read(base([q('a', '2026-12-08', 28000, 'אוכל בחוץ')]), sheet('2026-12', [row('2026-12-09', 'מסעדת הים', 31000)])), { ask: [x] } = Q.match(s);
  assert.equal(x.e.id, 'a');
  const spent = st => Q.monthOf(st, '2026-12', { ...PLAN }, '2027-01-12').spent;
  const same = Q.decide(s, 'a', x.r.id, true), two = Q.decide(s, 'a', x.r.id, false);
  assert.equal(spent(same), 31000); assert.equal(spent(two), 59000);
  assert.equal(Q.match(two).ask.length, 0); assert.equal(Q.match(same).ask.length, 0);
});

test('instalments are matched by their first payment, also when they were not written so', () => {
  const file = sheet('2026-12', [row('2026-12-08', 'KSP', 40010, { inst: { n: 1, of: 3 } }), row('2026-12-09', 'איקאה', 25000, { inst: { n: 1, of: 2 } })]);
  const s = read(base([q('a', '2026-12-08', 120000, 'קניות מותרות', { of: 3 }), q('b', '2026-12-09', 50000, 'קניות מותרות')]), file), t = Q.settle(s);
  assert.equal(t.n, 2);
  assert.equal(Q.monthOf(t.state, '2026-12', PLAN, '2027-01-12').spent, 65010);
  // The next month: the rest is expected from the statement, once.
  assert.equal(Q.monthOf(t.state, '2027-01', PLAN, '2027-01-12').spent + Q.monthOf(t.state, '2027-01', PLAN, '2027-01-12').due, 65010);
});

test('the category of a place, and the most used ones', () => {
  let s = read(base([q('a', '2026-12-01', 5000, 'כלב', { note: 'חנות בשדרה' })]), sheet('2026-11', [row('2026-11-02', 'הירקן של משה', 5000)]));
  s = B.setLabel(s, s.months['2026-11'].rows[0].id, { cat: FOOD }).state;
  assert.equal(Q.guess(s, 'חנות בשדרה').cat, 'כלב'); assert.equal(Q.guess(s, 'הירקן').cat, FOOD); assert.equal(Q.guess(s, 'וולט'.replace('וולט', 'WOLT')).cat, 'אוכל בחוץ');
  assert.equal(Q.guess(s, 'א'), null); assert.equal(Q.guess(s, 'משהו אחר לגמרי'), null);
  assert.equal(Q.frequent(s)[0], 'כלב'); assert.equal(Q.frequent(s).length, 6); assert.ok(Q.places(s).includes('חנות בשדרה'));
});

test('a removed category moves its expenses, and two computers join theirs', () => {
  const s = B.normalize({ quick: [q('a', '2026-12-01', 100, 'כלב')], quickParts: { 'כלב': 'bills', x: 'bills' } });
  assert.deepEqual(s.quickParts, { 'כלב': 'bills' });
  const gone = B.removeCat(s, 'כלב', FOOD).state;
  assert.equal(gone.quick[0].cat, FOOD); assert.equal(B.removeCat(s, 'כלב', '').state.quick[0].cat, '');
  assert.deepEqual(B.normalize(gone).quickParts, {});
  const a = Q.add(s, q('b', '2026-12-02', 200)), b = Q.remove(Q.add(s, q('c', '2026-12-03', 300)), 'a');
  assert.deepEqual(B.merge(s, a, b, PortfolioStore).quick.map(e => e.id).sort(), ['b', 'c']);
  assert.equal(B.normalize({ quick: [q('a', 'x', 1), q('b', '2026-12-01', 0), q('c', '2026-12-01', 1.5), null, q('d', '2026-12-01', 5, 'אין')] }).quick.length, 1);
});

test('from a phone: a file is taken once', () => {
  const s = base([q('a', '2026-12-01', 100)]), text = Q.packText([q('a', '2026-12-01', 100), q('b', '2026-12-02', 200, FOOD, { row: 'x' })]);
  const one = Q.take(s, Q.unpack(text));
  assert.equal(one.n, 1); assert.equal(one.state.quick[1].row, undefined); assert.equal(Q.take(one.state, Q.unpack(text)).n, 0);
  assert.equal(Q.unpack('{}'), null); assert.equal(Q.unpack('x'), null);
  assert.ok(Q.isPhoneFile(Q.phoneFileName(new Date()))); assert.ok(!Q.isPhoneFile('ANAV.anav'));
});

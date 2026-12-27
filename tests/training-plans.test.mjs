import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/training-plans.js';
import * as T from '../js/training.js';
import { goodPosition } from '../js/training-manage.js';
import { plansPage, studies } from '../js/training-plans-view.js';

let n = 0;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
const plan = { id: 'p1', name: 'פריצה', side: 1, rules: ['א', 'ב'], v: 1 };
const round = (r, o = {}) => ({ id: 'r' + ++n, at: '2026-12-23T10:00:00.000Z', symbol: 'AAPL', date: '2015-05-05', act: 'enter', side: 1, entry: 100, stop: 93, target: 114, hold: 60, tags: ['פריצה'], note: '', out: { kind: r > 0 ? 'target' : 'stop', r, at: 3 }, idea: { id: 'p1', v: 1, ok: true }, ...o });

test('a random entry: the measured places, between them, past them, and both sides', () => {
  near(P.randomR(round(1)), 0.14); near(P.randomR(round(1, { stop: 107, target: 86, side: -1 })), -0.15);
  near(P.randomR(round(1, { target: 117.5 })), 0.155); near(P.randomR(round(1, { stop: 99, target: 101 })), -0.01);
  near(P.randomR(round(1, { hold: 250 })), 0.19); assert.ok(Number.isFinite(P.randomR(round(1, { stop: 40, target: 900 }))));
});
test('a managed entry is measured by its first target, and the managing is told apart', () => {
  const x = P.study([round(3, { managed: true, out: { kind: 'exit', r: 3, fixed: 2, at: 9 } }), round(-1)]);
  assert.equal(x.avg, 0.5); assert.equal(x.manage, 1);
});
test('the states: early, promising only as a hint, proven from 60, and not working', () => {
  const set = (k, win, every) => Array.from({ length: k }, (_, i) => round(i % every === 0 ? -1 : win));
  assert.equal(P.study(set(19, 2, 4)).state, 'early'); assert.equal(P.study(set(40, 2, 3)).state, 'hint'); assert.equal(P.study(set(60, 2, 3)).state, 'holds');
  assert.equal(P.study(Array.from({ length: 40 }, (_, i) => round(i % 5 ? -1 : 2))).state, 'weak'); assert.equal(P.study([]).edge, null);
});
test('only tests decide, only the rules of today are counted, and passes are left out', () => {
  const x = P.planStudy(plan, [round(2), round(-1, { idea: { id: 'p1', v: 1, ok: false } }), round(2, { idea: { id: 'p1', v: 2, ok: true } }), round(1, { act: 'pass' })], [round(2)]);
  assert.deepEqual([x.test.n, x.practice.n, x.kept.n, x.broke.n], [2, 1, 1, 1]);
});
test('other rules are a new version; another name is not', () => {
  assert.equal(P.edited(plan, { name: 'אחר', side: 1, rules: ['א', 'ב'] }).v, 1); assert.equal(P.edited(plan, { name: 'פריצה', side: 1, rules: ['א'] }).v, 2); assert.equal(P.edited(plan, { name: 'פריצה', side: 0, rules: ['א', 'ב'] }).v, 2);
});
test('other rules go on with the count when the user says it is the same strategy; another side never does', () => {
  assert.deepEqual(P.edited(plan, { name: 'פריצה', side: 1, rules: ['א', 'ג'], same: true }), { ...plan, rules: ['א', 'ג'] }); assert.equal(P.edited(plan, { name: 'פריצה', side: 0, rules: ['א'], same: true }).v, 2);
  assert.equal(P.changeOf(plan, { side: 1, rules: [' א ', '', 'ב'] }), ''); assert.equal(P.changeOf(plan, { side: 1, rules: ['א'] }), 'rules'); assert.equal(P.changeOf(plan, { side: -1, rules: ['א'] }), 'side');
});
test('strategies are kept by a save, and broken ones are dropped', () => {
  const s = T.readTraining({ rounds: [round(2), round(2, { idea: { id: 5 } })], plans: [plan, { id: 'x' }, null] });
  assert.deepEqual(s.plans, [plan]);
  assert.deepEqual(s.rounds.map(r => r.idea), [{ id: 'p1', v: 1, ok: true }, undefined]);
  assert.deepEqual(T.readTraining({}).plans, []);
});
test('the screen: empty, and with a strategy whose name is written as text', () => {
  const s = T.readTraining({}); assert.match(plansPage(s), /מה עובד אצלך\?/);
  const t = T.readTraining({ plans: [{ ...plan, name: '<b>x' }], rounds: [round(2)] });
  assert.equal(studies(t)[0].practice.n, 1); assert.equal(studies(t)[0].test.n, 0); assert.ok(!plansPage(t).includes('<b>x'));
});

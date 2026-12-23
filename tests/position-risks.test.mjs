import test from 'node:test';
import assert from 'node:assert/strict';
import { riskLadder } from '../js/position-view.js';

const S = { market: 'US', symbol: 'DEMO', account: 3000, risk: 2, entry: 100, stop: 10, rr: 2, target: 'rr', maxPos: 100, fee: 1.5, fx: 3.6 };
const pcts = (s, ...a) => riskLadder(s, 'USD', ...a).map(x => x.pct);

test('the risks around the one set now, in order, and it is marked once', () => {
  assert.deepEqual(pcts(S), [1, 1.5, 2, 3, 4]);
  assert.deepEqual(pcts(S, 3), [1.5, 2, 3]);
  assert.deepEqual(riskLadder(S, 'USD').filter(x => x.on).map(x => x.pct), [2]);
});
test('at the ends, and at a risk that is not a usual one, the number of rows stays the same', () => {
  assert.deepEqual(pcts({ ...S, risk: 0.25 }), [0.25, 0.5, 1, 1.5, 2]);
  assert.deepEqual(pcts({ ...S, risk: 5 }, 5, 5), [1.5, 2, 3, 4, 5]);
  assert.deepEqual(pcts({ ...S, risk: 1.8 }), [1, 1.5, 1.8, 2, 3]);
});
test('each row is the calculator itself; a risk set as a sum is taken as its percent', () => {
  const rows = riskLadder(S, 'USD');
  assert.equal(rows[2].p.qty, 5); assert.equal(rows[2].p.loss, 53);
  assert.equal(rows[4].p.qty, 11);
  assert.deepEqual(pcts({ ...S, riskBy: 'amt', riskAmt: 60 }), [1, 1.5, 2, 3, 4]);
});

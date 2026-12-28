// An entry in parts: the sizes, the average, the loss at the stop, and moving a part on the chart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { positionPlan, readParts, writeParts, countParts } from '../js/position.js';
import { partsTable, dragLines, positionIn, positionNote, priceOfLine, signPlace } from '../js/position-view.js';

const s = { market: 'US', account: 100000, risk: 1, entry: 140, stopBy: 'price', stopPrice: 124, target: 'price', tpPrice: 186, maxPos: 100, fee: 0, fx: 1, fractional: true };
const near = (a, b, e = 0.05) => assert.ok(Math.abs(a - b) <= e, `${a} ${b}`);
test('the text of the parts: read, written, more and fewer, and what is not a part is dropped', () => {
  assert.deepEqual(readParts('*1,132*2,*3'), [{ at: 0, w: 1 }, { at: 132, w: 2 }, { at: 0, w: 3 }]); assert.equal(writeParts(readParts('*1,132*2,*3')), '*1,132*2,*3');
  assert.deepEqual([readParts(''), readParts('*1'), readParts('a,b'), readParts(undefined)], [[], [], [], []]);
  assert.equal(countParts('', 3), '*1,*1,*1'); assert.equal(countParts('*1,132*2,*1', 2), '*1,132*2'); assert.equal(countParts('*1,*1', 1), ''); assert.equal(readParts(countParts('', 99)).length, 5);
});
test('one entry is as it was', () => {
  const a = positionPlan(s), b = positionPlan({ ...s, parts: '' });
  assert.deepEqual(a, b); assert.equal(a.qty, 62.5); assert.equal(a.avg, 140); assert.equal(a.parts.length, 1); assert.equal(a.loss, 1000);
});
test('all the parts together lose what was agreed on, and fewer of them lose less', () => {
  for (const parts of ['*1,*1', '*1,132*2,128*3', '*3,150*1', '*1,*1,*1,*1,*1']) for (const fee of [0, 7.5]) {
    const p = positionPlan({ ...s, parts, fee });
    near(p.loss, 1000); near(p.loss, p.parts.at(-1).loss); near(p.value, p.parts.reduce((a, x) => a + x.qty * x.at, 0), 1e-6);
    p.parts.reduce((was, x) => { assert.ok(x.loss > was && x.loss <= 1000 + 1e-6); return x.loss; }, 0);
    near(p.gain, p.qty * (186 - p.avg) - p.fees, 1e-6); assert.equal(p.fees, fee * (p.parts.length + 1));
  }
});
test('the weights are the ratio of the units; the cap holds the sum of all the parts', () => {
  const p = positionPlan({ ...s, parts: '*1,132*2,128*3' }); near(p.parts[1].qty / p.parts[0].qty, 2, 0.001); near(p.parts[2].qty / p.parts[0].qty, 3, 0.001);
  const c = positionPlan({ ...s, parts: '*1,132*1', maxPos: 5 }); assert.equal(c.limit, 'cap'); near(c.value, 5000, 0.1); assert.ok(c.value <= 5000);
});
test('a part under the stop or over the target is not bought, and the others share the size', () => {
  const p = positionPlan({ ...s, parts: '*1,120*1,190*1' }); assert.deepEqual(p.parts.map(x => x.out), ['', 'stop', 'target']); assert.equal(p.qty, 62.5); near(p.loss, 1000);
  assert.ok(partsTable({ ...p, accountCur: 'USD' }).includes('מתחת לסטופ, לא נקנית'));
});
test('whole shares: never more than the limits, and little is left unused', () => {
  const p = positionPlan({ ...s, fractional: false, account: 5000, parts: '*1,*1,*1' }); assert.ok(p.parts.every(x => Number.isInteger(x.qty))); assert.ok(p.loss <= 50); assert.ok(p.qty >= 3);
});
test('a part with no price of its own follows the stop; one that was moved stays', () => {
  const at = o => positionPlan({ ...s, parts: '*1,*1,130*1', ...o }).parts.map(x => Number(x.at.toFixed(2)));
  assert.deepEqual(at({}), [140, 134.67, 130]); assert.deepEqual(at({ stopPrice: 110 }), [140, 130, 130]);
});
test('dragging: a part alone, between the stop and the target; the whole plan with its parts; the stop not over a part', () => {
  const x = { ...s, parts: '*1,132*1' }, from = positionIn(x, 'USD'), on = [100, 200], go = (kind, to) => positionIn({ ...x, ...dragLines(x, from, kind, to, on) }, 'USD');
  assert.equal(priceOfLine(from, 'p1'), 132); assert.equal(go('p1', 135).parts[1].at, 135); assert.equal(go('p1', 135).entry, 140);
  assert.ok(go('p1', 90).parts[1].at > 124); assert.ok(go('p1', 199).parts[1].at < 186);
  const all = go('all', 145); assert.deepEqual([all.entry, all.parts[1].at], [145, 137]); near(all.stop, 129); near(all.target, 191);
  assert.ok(go('stop', 139).stop < 132);
});
test('in an account in dollars or in shekels the parts are in its money, and the note tells the next ones', () => {
  const p = positionIn({ ...s, market: 'TASE', fx: 4, parts: '*1,132*1' }, 'USD'); near(p.parts.reduce((a, x) => a + x.valueIls, 0), p.valueIls, 0.01); near(p.parts.at(-1).loss, p.loss, 0.01);
  assert.ok(positionNote(p).includes('פעימה 1 מתוך 2')); assert.ok(!positionNote(positionIn(s, 'USD')).includes('פעימה')); assert.equal(partsTable(positionIn(s, 'USD')), '');
});

test('the sign of the next report never stands on a label of a line', () => {
  const free = (tags, h) => { const top = signPlace(tags, h); assert.ok(top >= 0 && top + 34 <= h); for (const t of tags) assert.ok(t + 12 <= top || t - 12 >= top + 34, `${tags} ${top}`); return top; };
  assert.equal(free([60, 150, 250], 338), 300);
  assert.equal(free([120, 240, 320], 338), 4);
  free([20, 200, 320], 338);
});

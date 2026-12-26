import test from 'node:test';
import assert from 'node:assert/strict';
import { readTrail, stepTo } from '../js/trail.js';
import { otherSide, placeOf, stepOf } from '../js/keys.js';
import { tonesFor } from '../js/charts.js';
import { templatePlan } from '../js/portfolio-plan.js';

globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {} });   // the background asks it as it is read
const { MOVES, moveOf } = await import('../js/backdrop.js');

test('the trail: a new screen after going back drops what was ahead', () => {
  let t = { list: ['#home'], at: 0 };
  for (const to of ['#loan', '#savings']) t = stepTo(t.list, t.at, to);
  assert.deepEqual(t, { list: ['#home', '#loan', '#savings'], at: 2 });
  assert.deepEqual(stepTo(t.list, 1, '#quiz'), { list: ['#home', '#loan', '#quiz'], at: 2 });
});
test('the trail is read back after a reload, and starts again when what was kept is broken', () => {
  assert.deepEqual(readTrail(JSON.stringify(['#home', '#loan', '#quiz']), 1, '#loan'), { list: ['#home', '#loan', '#quiz'], at: 1 });
  for (const bad of [null, '{', '5']) assert.equal(readTrail(bad, undefined, '#loan').list.at(-1), '#loan');
});
test('arrows follow the direction of reading, and up and down go between rows', () => {
  assert.equal(stepOf('ArrowLeft'), 1); assert.equal(stepOf('ArrowRight'), -1); assert.equal(stepOf('ArrowLeft', { ltr: true }), -1);
  assert.equal(stepOf('ArrowDown', { rows: true }), 1); assert.equal(stepOf('ArrowDown'), 0); assert.equal(stepOf('Home'), 'first');
  assert.equal(placeOf(1, 2, 3), 2); assert.equal(placeOf(1, 2, 3, true), 0); assert.equal(placeOf(-1, 0, 3, true), 2); assert.equal(placeOf('last', 0, 3), 2);
});
test('a selector of two sides turns over from either side', () => {
  const x = { on: true }, y = { on: false };
  assert.equal(otherSide([x, y]), y); assert.equal(otherSide([y, x]), y); assert.equal(otherSide([x, y, { on: false }]), null); assert.equal(otherSide([y, { on: false }]), null);
});
test('the movement of the background: an unknown choice is the noticeable one', () => {
  assert.equal(moveOf('slow'), 'slow'); assert.equal(moveOf('toString'), 'live'); assert.equal(moveOf(undefined), 'live'); assert.equal(MOVES.off[1], 0);
});
test('every sector of the ready plan has a colour of its own, and what has no sector is grey', () => {
  const tones = templatePlan('x').sectors.map(s => s.color);
  assert.equal(new Set(tones).size, tones.length);
  assert.deepEqual(tonesFor({ a: 9, b: 0 }, ['a', 'b']), ['var(--c9)', 'var(--c0)']);
  assert.equal(tonesFor({ a: 2, b: 2 }, ['a', 'b']), null);
});

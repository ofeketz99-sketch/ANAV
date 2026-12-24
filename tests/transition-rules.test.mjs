// Which transition comes up where, and the rule of the big box.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WITHIN, BETWEEN, turns, isBig, canMorph } from '../js/transition-rules.js';

test('the kinds of each place, as the user chose them, and no fade', () => {
  assert.deepEqual([...WITHIN].sort(), ['flip', 'morph', 'pop', 'sequence']);
  assert.deepEqual([...BETWEEN].sort(), ['cascade', 'gather']);
});
test('each kind comes up once before any repeats, and never twice in a row', () => {
  for (const kinds of [WITHIN, BETWEEN]) {
    const next = turns(kinds), out = Array.from({ length: 400 }, next);
    for (let i = 0; i < out.length; i += kinds.length) assert.equal(new Set(out.slice(i, i + kinds.length)).size, kinds.length);
    out.forEach((k, i) => assert.notEqual(k, out[i - 1]));
  }
});

const screen = { width: 1000, height: 800 }, rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
const small = rect(0, 0, 200, 100), big = rect(0, 100, 800, 3000);
test('only what is seen of a box counts', () => {
  assert.ok(isBig(big, screen)); assert.ok(!isBig(small, screen));
  assert.ok(!isBig(rect(0, 700, 1000, 5000), screen));
  assert.ok(isBig(rect(0, -4000, 1000, 4500), screen));
  assert.ok(!isBig(rect(-900, -900, 100, 100), screen));
});
test('a small box may become any small one; a big one only one much like it', () => {
  assert.ok(canMorph(small, rect(700, 500, 100, 200), screen));
  assert.ok(canMorph(big, rect(20, 110, 850, 3100), screen));
  assert.ok(!canMorph(big, rect(0, 100, 800, 900), screen));
  assert.ok(!canMorph(rect(0, 0, 600, 800), rect(400, 0, 600, 800), screen));
  assert.ok(!canMorph(small, big, screen)); assert.ok(!canMorph(big, small, screen));
});

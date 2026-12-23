// The user's own rotation of page transitions: real chances that always add up to 100.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evenMix, readMix, setShare, toggleKind, shownShares, pickKind } from '../js/transition-mix.js';
const K = ['morph', 'cascade', 'flip', 'gather', 'sequence', 'pop', 'fade', 'none'], usual = K.filter(k => k !== 'none');
const total = m => Object.values(m).reduce((a, b) => a + b, 0);

test('all of them, with "one by one" 80% of the time', () => {
  const m = setShare(evenMix(K, usual), 'sequence', 80), shown = shownShares(m);
  assert.equal(shown.sequence, 80);
  assert.equal(shown.none, 0);
  assert.equal(total(shown), 100);
  for (const k of usual.filter(k => k !== 'sequence')) assert.ok(Math.abs(m[k] - 20 / 6) < 1e-9);
  // Drawn evenly over the whole range, the share that comes up is the share that was set.
  const n = 10000, hits = Array.from({ length: n }, (_, i) => pickKind(m, (i + 0.5) / n));
  assert.ok(Math.abs(hits.filter(k => k === 'sequence').length / n - 0.8) < 0.001);
  assert.ok(!hits.includes('none'));
});
test('up to 100 and back keeps the proportions of the others', () => {
  const m = setShare(evenMix(K, usual), 'pop', 40), back = setShare(setShare(m, 'sequence', 100), 'sequence', m.sequence);
  assert.equal(shownShares(setShare(m, 'sequence', 100)).sequence, 100);
  for (const k of K) assert.ok(Math.abs(back[k] - m[k]) < 1e-3, k);
});
test('in and out of the rotation; the last one stays', () => {
  let m = toggleKind(evenMix(K, usual), 'fade', false);
  assert.equal(m.fade, 0);
  assert.ok(Math.abs(total(m) - 100) < 1e-9);
  m = toggleKind(m, 'none', true);
  assert.ok(Math.abs(m.none - 100 / 7) < 1e-9);
  assert.equal(toggleKind(evenMix(K, ['pop']), 'pop', false).pop, 100);
});
test('what was saved is read safely', () => {
  for (const bad of [null, undefined, 7, {}, { pop: -3, zzz: 5 }, { pop: 'x' }]) assert.deepEqual(readMix(bad, K, usual), evenMix(K, usual));
  assert.equal(readMix({ pop: 3, fade: 1 }, K).pop, 75);
});

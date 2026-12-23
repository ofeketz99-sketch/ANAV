// The user's own rotation of page transitions: real chances that always add up to 100.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evenMix, readMix, setShare, toggleKind, shownShares, pickKind, isBig, suitable, pickSuitable } from '../js/transition-mix.js';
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

// ── Pages with a big box ──
const screen = { width: 1000, height: 800 }, rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
const small = rect(0, 0, 200, 100), big = rect(0, 100, 800, 3000);
test('a big box, leaving or arriving, leaves only calm transitions', () => {
  assert.deepEqual(suitable(K, [[small, small], [null, small]], screen), K);
  for (const pair of [[big, small], [small, big], [big, null], [null, big]]) assert.deepEqual(suitable(K, [[small, small], pair], screen), ['sequence', 'fade', 'none']);
});
test('only what is seen of a box counts', () => {
  assert.ok(!isBig(rect(0, 700, 1000, 5000), screen));
  assert.ok(isBig(rect(0, -4000, 1000, 4500), screen));
  assert.ok(!isBig(rect(-900, -900, 100, 100), screen));
});
test('a big box may change into one much like it', () => {
  assert.ok(suitable(K, [[big, rect(20, 110, 850, 3100)]], screen).includes('morph'));
  assert.ok(!suitable(K, [[big, rect(0, 100, 800, 900)]], screen).includes('morph'));
  assert.ok(!suitable(K, [[rect(0, 0, 600, 800), rect(400, 0, 600, 800)]], screen).includes('morph'));
});
test('the rotation keeps its proportions among what suits, or fades', () => {
  const fit = ['sequence', 'fade', 'none'], m = readMix({ flip: 60, sequence: 30, fade: 10 }, K), n = 1000;
  const hits = Array.from({ length: n }, (_, i) => pickSuitable(m, fit, (i + 0.5) / n));
  assert.equal(hits.filter(k => k === 'sequence').length, 750);
  assert.equal(hits.filter(k => k === 'fade').length, 250);
  assert.equal(pickSuitable(readMix({ flip: 1, pop: 1 }, K), fit, 0.5), 'fade');
});

test('a rotation saved with a kind that is no longer in it: the others keep their proportions, or all are alike', () => {
  const kinds = ['morph', 'fade', 'none'];
  assert.deepEqual(readMix({ sequence: 60, morph: 30, fade: 10 }, kinds), { morph: 75, fade: 25, none: 0 });
  assert.deepEqual(readMix({ sequence: 100 }, kinds, ['morph', 'fade']), { morph: 50, fade: 50, none: 0 });
});

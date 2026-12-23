// The rendered backdrops and the press effects: what can be checked without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
globalThis.document ??= { documentElement: { dataset: {} } };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { GL_SCENES } = await import('../js/backdrop-gl.js');
const { BACKDROPS } = await import('../js/backdrop.js');
const { setPress, PRESSES } = await import('../js/press.js');
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('every rendered scene can be chosen, moves, and is softer than full strength', () => {
  for (const [k, s] of Object.entries(GL_SCENES)) {
    assert.ok(BACKDROPS[k], k);
    assert.match(s.code, /vec3 scene\(vec2 q\)/);
    assert.ok(s.blobs || /\bT\b/.test(s.code), k + ' stands still');
    assert.ok(s.power < .8 && s.scale <= 1, k);
  }
});
test('an unknown press setting means on', () => {
  setPress('off'); assert.equal(document.documentElement.dataset.press, 'off');
  for (const v of [undefined, 'toString', 'x']) { setPress(v); assert.equal(document.documentElement.dataset.press, 'on'); }
  assert.deepEqual(Object.keys(PRESSES), ['on', 'off']);
});
test('the settings have a place for both choices', () => {
  for (const id of ['pressPick', 'backdropMove']) assert.ok(read('index.html').includes(`id="${id}"`), id);
});

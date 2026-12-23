import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const load = async (phone, saved) => {
  globalThis.matchMedia = () => ({ matches: phone, addEventListener() {} });
  globalThis.localStorage = { getItem: () => saved, setItem() {}, removeItem() {} };
  const m = await import('../js/lite.js?' + phone + saved);
  delete globalThis.matchMedia; delete globalThis.localStorage;
  return m;
};
test('the short site is for a phone, until the full one is asked for', async () => {
  assert.equal((await load(true, null)).isLite(), true);
  assert.equal((await load(true, '1')).isLite(), false);
  assert.equal((await load(false, null)).isLite(), false);
});
test('a screen that is left out of the menu is left out of the tabs too', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const menu = [...html.matchAll(/<li data-desk><a [^>]*data-sub="(\w+)"/g)].map(m => m[1]).sort();
  const tabs = [...html.matchAll(/data-desk data-(?:port-)?tab="(\w+)"/g)].map(m => m[1]).sort();
  assert.deepEqual(menu, ['analysis', 'fixed', 'labels', 'months']);
  assert.deepEqual(tabs, menu);
});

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
  assert.deepEqual(menu, ['analysis', 'charges', 'fixed', 'income', 'labels', 'months', 'plan']);
  assert.deepEqual(tabs, menu);
});
test('an address of a screen the short site does not have opens the nearest one', async () => {
  const { leanOf } = await load(true, null);
  for (const h of ['#home', '#portfolio/log', '#portfolio/holdings', '#portfolio/performance', '#position', '#budgets/month', '#calendar', '#more']) assert.equal(leanOf(h), h);
  assert.equal(leanOf('#portfolio/plan'), '#portfolio/holdings'); assert.equal(leanOf('#portfolio/analysis'), '#portfolio/log');
  for (const h of ['#budgets/income', '#budgets/charges', '#budgets']) assert.equal(leanOf(h), '#budgets/month');
  for (const h of ['#mortgage', '#growth', '#calcs']) assert.equal(leanOf(h), '#position');
  for (const h of ['', '#training/log', '#quiz', '#nothing']) assert.equal(leanOf(h), '#home');
});

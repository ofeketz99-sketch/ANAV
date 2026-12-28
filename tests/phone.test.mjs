// The bar of areas on a phone: every screen belongs to one area, and the arrow leads back to a list.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { areaOf, backOf, nameOf, barOf } from '../js/phone.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
test('every screen has an area that is in the bar', () => {
  const bar = [...html.matchAll(/data-go-area="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(bar.filter(a => barOf(false).includes(a)), barOf(false)); assert.deepEqual(bar.filter(a => barOf(true).includes(a)), barOf(true));
  assert.equal(barOf(true).length, 4); assert.equal(areaOf('position'), 'position');
  for (const [, view] of html.matchAll(/<section id="(\w+)View"/g)) assert.ok(bar.includes(areaOf(view, 'more')), view);
  assert.equal(areaOf('growth'), 'calc'); assert.equal(areaOf('training'), 'more'); assert.equal(areaOf('list', 'calc'), 'calc');
});
test('a screen that is opened from a list has a way back to it', () => {
  assert.equal(backOf('calc'), '#calcs'); assert.equal(backOf('growth'), '#calcs'); assert.equal(backOf('calendar'), '#more');
  assert.equal(backOf('calc', true), '#more'); assert.equal(backOf('position', true), '');
  for (const v of ['home', 'portfolio', 'budgets', 'list']) assert.equal(backOf(v), '');
  assert.equal(nameOf('portfolio'), 'השקעות'); assert.equal(nameOf('calc'), '');
});

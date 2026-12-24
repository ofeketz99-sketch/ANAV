// The site has one family of colours: the accent, its shades and its neighbours. Gain, loss and "needs attention" are the only others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLORS, COLOR_NAMES } from '../js/charts.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), tokens = read('styles/tokens.css');

test('every colour of a chart is made from the accent, near its hue, in the light look and in the dark one', () => {
  assert.equal(COLORS.length, 8);
  assert.equal(COLOR_NAMES.length, COLORS.length);
  for (let i = 2; i <= 8; i++) {
    const made = [...tokens.matchAll(new RegExp(`--c${i}: oklch\\(from var\\(--accent\\) [\\d.]+ [\\d.]+ (?:h|calc\\(h ([+-]) (\\d+)\\))\\);`, 'g'))];
    assert.equal(made.length, 2, `--c${i}`);
    for (const m of made) assert.ok(Number(m[2] || 0) <= 40, m[0]);
  }
});

test('what draws charts names no colour of its own', () => {
  for (const f of ['trade-chart', 'value-chart', 'budget-flow', 'growth-view', 'boards-view', 'home-view', 'training-view', 'calendar-view']) assert.doesNotMatch(read(`js/${f}.js`), /['":(]#[0-9a-f]{3,6}\b['";)]/i, f);
  for (const [, name] of (read('styles/app.css') + read('js/charts.js')).matchAll(/var\((--(?:a|c|k-|warn)[\w-]*)/g)) assert.ok(tokens.includes(name + ':') || ['--c', '--act', '--at', '--axis'].includes(name), name);
});

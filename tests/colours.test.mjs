// Where colours come from: the accent and its shades, gain and loss, "needs attention", and one short list for all the charts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLORS, COLOR_NAMES } from '../js/charts.js';
import { ACCENTS, TONES, apart, onDark, seriesOf } from '../js/look.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), tokens = read('styles/tokens.css');

test('beside every accent, in both looks, the colours of charts can be told apart, and none is taken for gain or loss', () => {
  assert.equal(COLORS.length, 8);
  assert.equal(COLOR_NAMES.length, COLORS.length);
  for (const [name, [, hex]] of Object.entries(ACCENTS)) for (const dark of [false, true]) {
    const accent = dark ? onDark(hex) : hex, all = [accent, ...seriesOf(accent, dark)];
    assert.equal(new Set(all).size, 8);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(apart(all[i], all[j]) > 0.12, `${name} ${dark} ${i + 1}-${j + 1}`);
    if (name === 'indigo') for (const tone of TONES.classic.slice(1)) for (const c of all) assert.ok(apart(c, dark ? onDark(tone) : tone) > 0.1, c);
  }
});

test('what draws charts names no colour of its own', () => {
  for (const f of ['trade-chart', 'value-chart', 'budget-flow', 'growth-view', 'boards-view', 'home-view', 'training-view', 'calendar-view', 'plan-view', 'sector-picker']) assert.doesNotMatch(read(`js/${f}.js`), /['":(]#[0-9a-f]{3,6}\b['";)]/i, f);
  for (const [, name] of (read('styles/app.css') + read('js/charts.js')).matchAll(/var\((--(?:a|c|k-|warn)[\w-]*)/g)) assert.ok(tokens.includes(name + ':') || /^--c[2-8]$/.test(name) || ['--c', '--act', '--at', '--axis'].includes(name), name);
});

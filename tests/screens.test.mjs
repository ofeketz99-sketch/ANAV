// The screens that were joined: every address still leads somewhere, and what the code draws is on the page once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PORT_VIEWS, PORT_PART } from '../js/portfolio-view.js';
import { BUDGET_VIEWS, BUDGET_PART } from '../js/budget-view.js';
import { SCREENS } from '../js/panel-layout.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), all = re => [...html.matchAll(re)].map(m => m[1]);
test('the menu and the tabs show the same screens, and an older address opens the screen it became a part of', () => {
  for (const [area, attr, views, part] of [['portfolio', 'port-tab', PORT_VIEWS, PORT_PART], ['budgets', 'tab', BUDGET_VIEWS, BUDGET_PART]]) {
    const tabs = all(new RegExp(`role="tab"(?: data-desk)? data-${attr}="([a-z]+)"`, 'g')), menu = all(new RegExp(`href="#${area}/([a-z]+)"`, 'g'));
    assert.deepEqual(menu, tabs);
    assert.deepEqual(views.filter(v => !part[v]).sort(), [...tabs].sort());
    for (const to of Object.values(part)) assert.ok(tabs.includes(to), to);
  }
});
test('the cards that can be arranged are on the page, each once', () => {
  const ids = all(/\sid="([^"]+)"/g);
  assert.equal(new Set(ids).size, ids.length);
  for (const [box, , cards] of Object.values(SCREENS)) for (const id of [box, ...cards.map(c => c[0])]) assert.ok(ids.includes(id), id);
});

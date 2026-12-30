import test from 'node:test';
import assert from 'node:assert/strict';
import { IDS, CARDS, CHAPTERS, statsLayout, rowsOf, statsPageOf, chaptersOn } from '../js/stats-layout.js';
import { readTraining } from '../js/training.js';

const rows = (saved, has) => rowsOf(statsLayout(saved), has).map(r => (r.title ? r.title + ':' : '') + r.ids.join('+'));
const without = (...ids) => ({ order: IDS, off: ids });

test('statistics layout: with no choice the page is as it always was', () => {
  assert.deepEqual(rows(undefined), ['found', 'kpis', 'time:trades', 'avg+win+size', 'rows', 'months', 'big:gains', 'losses', 'works:plans', 'hold:manage', 'trail', 'stops', 'signs', 'market:sides+trend', 'state+against', 'sectors', 'score:score', 'tests']);
  assert.equal(new Set(IDS).size, CARDS.length);
});
test('statistics layout: no row is left with a hole', () => {
  assert.deepEqual(rows(without('win')).slice(2, 4), ['time:trades', 'avg+size']);
  assert.deepEqual(rows(without('win', 'size')).slice(2, 4), ['time:trades', 'avg']);
  assert.deepEqual(rows(without('trend')).filter(r => r.includes('sides')), ['market:sides+state+against']);
  assert.ok(!rows(undefined, id => id !== 'trail').includes('trail'), 'a card with nothing to show takes no place');
});
test('statistics layout: a card is always under the title of its own chapter', () => {
  const order = ['score', ...IDS.filter(id => id !== 'score')];
  assert.deepEqual(rows({ order, off: [] }).slice(0, 4), ['score:score', 'found', 'kpis', 'time:trades']);
  assert.equal(rows({ order, off: [] }).at(-1), 'score:tests', 'a chapter that was parted has its title again');
  // A half beside a half of another chapter does not share its row.
  const mixed = ['trades', 'avg', 'sides', 'win', ...IDS.filter(id => !['trades', 'avg', 'sides', 'win'].includes(id))];
  assert.deepEqual(rows({ order: mixed, off: [] }).slice(0, 4), ['time:trades', 'avg', 'market:sides', 'time:win']);
  assert.deepEqual(chaptersOn(statsLayout({ order, off: [] }), () => true).map(c => c[0]), ['score', 'time', 'big', 'works', 'hold', 'market']);
});
test('statistics layout: every shown card is on the page once, an id is not repeated, and a chapter with no card has no title', () => {
  const html = Object.fromEntries(IDS.map(id => [id, `<b>${id}</b>`])), order = ['score', ...IDS.filter(id => id !== 'score')];
  const page = statsPageOf(statsLayout({ order, off: ['plans'] }), html, { lead: { time: '<i>lead</i>' }, foot: { market: '<i>foot</i>' } });
  for (const id of IDS) assert.equal(page.split(`<b>${id}</b>`).length - 1, id === 'plans' ? 0 : 1, id);
  assert.equal(page.match(/id="stat-score"/g).length, 1);
  assert.ok(!page.includes(CHAPTERS.find(c => c[0] === 'works')[1]));
  assert.ok(page.includes('</h2><i>lead</i>') && page.includes('<b>sectors</b></div><i>foot</i>'));
  assert.equal(statsPageOf(statsLayout(without(...IDS)), html), '');
});
test('statistics layout: the choice is kept with the training, and a spoiled one is cleaned', () => {
  assert.equal(readTraining(null).prefs.layout, undefined);
  const { layout } = readTraining({ prefs: { layout: { order: ['score', 5, 'x', 'score'], off: 'no' } } }).prefs, now = statsLayout(layout);
  assert.deepEqual([...now.order].sort(), [...IDS].sort()); assert.deepEqual(now.off, []);
});

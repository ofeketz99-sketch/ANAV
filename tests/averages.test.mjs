import test from 'node:test';
import assert from 'node:assert/strict';
import { AVERAGES, averagesFor, averagesOf, dashOf, withAverage } from '../js/averages.js';
import { averageChips, computePosition, positionIn, setAverages, setBars } from '../js/position-view.js';

const s = { market: 'US', symbol: 'MA', account: 100000, risk: 1, entry: 100, stop: 5, rr: 2, target: 'rr', maxPos: 25, fee: 0, fx: 3.6 };
const days = (n, v = i => 100) => Array.from({ length: n }, (_, i) => [`d${i}`, v(i), v(i) + 1, v(i) - 1, v(i)]);
const at = width => { globalThis.document = { getElementById: () => ({ clientWidth: width }) }; };

test('an average is shown until it is hidden, and an unknown look falls back to the original', () => {
  assert.deepEqual(averagesOf({}), { 50: { on: true, ...AVERAGES[50] }, 200: { on: true, ...AVERAGES[200] } });
  assert.deepEqual(averagesOf({ averages: { 50: { color: 'red;}', width: 99, line: 'toString' } } })[50], { on: true, ...AVERAGES[50] });
  let set = withAverage({}, '200', { on: false });
  set = withAverage(set, '200', { width: 3, line: 'dot' });
  assert.deepEqual(averagesOf(set)[200], { on: false, color: AVERAGES[200].color, width: 3, line: 'dot' });
  assert.deepEqual(averagesOf(withAverage(set, '200', { color: undefined, width: undefined, line: undefined }))[200], { on: false, ...AVERAGES[200] });
  assert.equal(dashOf({ line: 'solid', width: 2 }), 'none');
});

test('the averages count days before those that are drawn, and wait until there are enough', () => {
  const a = averagesFor(days(300, i => i + 1), 100);
  assert.equal(a[200].length, 100);
  assert.equal(a[200][0], (2 + 201) / 2);   // day 201: the average of days 2 to 201
  assert.equal(a[50].at(-1), (251 + 300) / 2);
  assert.equal(averagesFor(days(120), 120)[200].at(-1), null);
});

test('the chart draws the averages that are on, a line for every day that is seen', () => {
  at(1000);
  setBars('MA|US', days(470));
  const p = positionIn(s);
  assert.equal(p.averages[200].length, p.bars.length);
  assert.ok(p.averages[200].every(v => v === 100));
  assert.match(computePosition(s).chart, /ma-line is-200/);
  assert.match(averageChips(p), /data-average="200" aria-pressed="true"/);
  setAverages(withAverage({}, '200', { on: false }));
  assert.doesNotMatch(computePosition(s).chart, /ma-line is-200/);
  assert.match(computePosition(s).chart, /ma-line is-50/);
  assert.match(averageChips(positionIn(s)), /data-average="200" aria-pressed="false"/);
  setAverages({});
  setBars('NEW|US', days(100));
  assert.match(averageChips(positionIn({ ...s, symbol: 'NEW' })), /data-average="200" aria-pressed="false"[^>]*disabled/);
  assert.equal(averageChips(positionIn({ ...s, symbol: '' })), '');
  delete globalThis.document;
});

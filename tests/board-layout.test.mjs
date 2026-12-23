import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packBoard, autoTitle } from '../js/boards-view.js';
import { BudgetEngine as B } from '../js/budget-engine.js';
import { fillHeight } from '../js/fill.js';

const rowsOf = list => { const m = new Map(); for (const { span, row } of list) m.set(row, (m.get(row) || 0) + span); return [...m.values()]; };

test('every row of a board is full, whatever the sizes and their order', () => {
  const sizes = ['s', 'm', 'l'];
  for (const perRow of [2, 3]) for (let n = 1; n <= 7; n++) for (let k = 0; k < 3 ** n; k++) {
    const list = Array.from({ length: n }, (_, i) => sizes[Math.floor(k / 3 ** i) % 3]), sums = rowsOf(packBoard(list, perRow));
    assert.ok(sums.every(s => s === sums[0]), `${perRow}: ${list} → ${sums}`);
  }
});

test('a monthly ceiling exists only when the user set one', () => {
  assert.equal(B.ceiling({ high: 4000, own: 0 }), 0);
  assert.equal(B.ceiling({ high: 4000, own: 1 }), 4000);
  assert.equal(B.ceiling({ high: 5200, own: 0 }), 5200);
});

test('a chart is not named by the same word twice', () => {
  const D = { c: { label: 'חיובים', fields: { amount: { label: 'סכום', type: 'num' }, month: { label: 'חודש', type: 'date' } } } };
  assert.equal(autoTitle({ dataset: 'c', x: 'month', metrics: [{ field: 'amount', agg: 'sum' }] }, D), 'סכום לפי חודש');
});

test('names used by a screen after the last change exist: no function is called without its import', () => {
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.match(app, /import \{[^}]*\bmotionOff\b[^}]*\} from '\.\/motion\.js'/);
  const boards = readFileSync(new URL('../js/boards-view.js', import.meta.url), 'utf8');
  assert.equal(boards.match(/\bconst first\b/g), null);
});

test('a table goes down to the end of the window', () => assert.equal(fillHeight(300, 40, 1040), 700));

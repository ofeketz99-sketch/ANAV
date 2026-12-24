import test from 'node:test';
import assert from 'node:assert/strict';
import { computePosition, positionCards, positionIn } from '../js/position-view.js';

const s = { market: 'US', symbol: 'POWL', account: 3000, risk: 2, entry: 169.16, stop: 18.2, target: 'pct', tpPct: 39.4, maxPos: 100, fee: 1.5, fx: 1 };
const text = v => positionCards(positionIn({ ...s, ...v }, 'USD')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const boxes = v => positionCards(positionIn({ ...s, ...v }, 'USD')).match(/<(article|strong)|kpi-words|pos-ratio/g).length;

test('the size with its units, the loss with the risk it uses, and the gain with the ratio', () => {
  const t = text({}), chart = computePosition(s, 'USD').chart;
  for (const part of ['$169', 'מניה אחת', '5.64% מהתיק', '$34', '56% מ־ $60', '$64', '1.88R']) assert.ok(t.includes(part), part + ' in ' + t);
  assert.ok(!t.includes('איזון'));
  assert.ok(!/<span>\$(34|64)<\/span>/.test(chart), 'a sum is said once, in the strip');
  assert.match(chart, /נקודת איזון[^$]*\$172\.16/);
});

test('a stop at the cap is said, and with nothing to buy there are no sums, only why', () => {
  assert.match(text({ account: 10000, maxPos: 10 }), /5 מניות נעצר בתקרה של 10%/);
  const none = text({ account: 1000 });
  assert.match(none, /התקציב קטן מיחידה אחת/); assert.doesNotMatch(none, /\$|%|R/);
  assert.match(text({ account: 100 }), /העמלות גדולות מהסיכון/);
  assert.match(text({ entry: 0 }), /חסרים נתונים/);
});

test('the same boxes in every state, so the height of the screen stays', () => {
  for (const v of [{ account: 1000 }, { account: 10000, maxPos: 10 }, { entry: 0 }]) assert.equal(boxes(v), boxes({}));
});

test('the loss and the gain are never too narrow, whatever the ratio', () => {
  for (const tpPct of [0.1, 18, 900]) {
    const [a, b] = [...positionCards(positionIn({ ...s, tpPct }, 'USD')).matchAll(/flex-grow:([\d.-]+)/g)].map(m => Number(m[1]));
    assert.ok(a >= 30 && b >= 30 && Math.abs(a + b - 100) < 0.2, `${a} ${b}`);
  }
});

// The savings split into goals: the total never passes the limit, and each goal is held to what is free for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/allocation.js';

const LIMIT = 15000;

test('a stored split is held to the limit, later goals get what is left', () => {
  const n = A.normalize({ items: [{ name: 'חירום', amount: 10000 }, { name: 'חופשה', amount: 8000 }] }, LIMIT);
  assert.deepEqual(n.items.map(x => x.amount), [10000, 5000]);
  assert.equal(A.total(n.items), 15000);
});

test('empty or broken input gives an empty split', () => {
  assert.deepEqual(A.normalize(null, LIMIT).items, []);
  assert.deepEqual(A.normalize({ items: 'x' }, LIMIT).items, []);
});

test('a goal without a name gets its number', () => {
  const n = A.normalize({ items: [{ name: '   ', amount: 100 }] }, LIMIT);
  assert.equal(n.items[0].name, 'יעד 1');
});

test('an amount is held to what is free for that goal', () => {
  const items = [{ id: 1, name: 'א', amount: 6000 }, { id: 2, name: 'ב', amount: 4000 }];
  const next = A.update(items, 2, { amount: 99999 }, LIMIT);
  assert.equal(next.find(x => x.id === 2).amount, 9000);
  assert.equal(A.remaining(items, 1, LIMIT), 11000);
});

test('negative and text amounts become zero', () => {
  const items = [{ id: 1, name: 'א', amount: 100 }];
  assert.equal(A.update(items, 1, { amount: -5 }, LIMIT)[0].amount, 0);
  assert.equal(A.update(items, 1, { amount: 'abc' }, LIMIT)[0].amount, 0);
});

test('adding stops at the maximum number of goals', () => {
  let items = [];
  for (let i = 0; i < A.MAX_GOALS; i++) items = A.add(items).items;
  assert.equal(items.length, A.MAX_GOALS);
  assert.match(A.add(items).error, /יותר מדי/);
});

test('removing and renaming keep the other goals', () => {
  let items = A.add([]).items;
  items = A.add(items).items;
  items = A.update(items, 1, { name: 'חירום' }, LIMIT);
  assert.equal(items[0].name, 'חירום');
  items = A.remove(items, 1);
  assert.deepEqual(items.map(x => x.id), [2]);
});

test('shares add up to 100 when there is an amount', () => {
  const items = [{ id: 1, name: 'א', amount: 300 }, { id: 2, name: 'ב', amount: 100 }];
  const s = A.shares(items);
  assert.equal(s[0].share, 75);
  assert.equal(s[1].share, 25);
  assert.equal(A.shares([{ id: 1, name: 'א', amount: 0 }])[0].share, 0);
});

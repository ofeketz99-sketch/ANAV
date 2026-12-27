// The site open in two tabs: no tab puts back what the other one changed, and a save that failed is told.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTabSave, partsChanged } from '../js/tab-save.js';
import { buildData, STORAGE_KEY, loadSaved } from '../js/backup.js';

const buy = (id, more = {}) => ({ id, type: 'buy', date: '2026-01-05', symbol: 'AAA', qty: 1, price: 10, fee: 0, ...more });
function shelf() {
  const kv = new Map(), s = { full: false, writes: 0, getItem: k => kv.get(k) ?? null, removeItem: k => kv.delete(k),
    setItem: (k, v) => { if (s.full) throw new Error('QuotaExceededError'); s.writes++; kv.set(k, v); } };
  return s;
}
const first = () => buildData({ mortgage: { price: 100, rate: 4 }, savings: { goal: 5 } }, { notes: 'א', portfolio: { transactions: [buy('t1')], snapshots: [] } });
function tab(storage, state = loadSaved(storage) || first(), more = {}) {
  const t = { state: JSON.parse(JSON.stringify(state)), keep: createTabSave({ storage, ...more }) };
  t.keep.start(t.state);
  t.save = () => { const r = t.keep.save(t.state); if (r.state) t.state = r.state; return r; };
  t.look = () => { const n = t.keep.pull(t.state); if (n) t.state = n; return n; };
  return t;
}
const opened = () => { const s = shelf(); tab(s).save(); return [s, tab(s), tab(s)]; };

test('a save keeps what another tab changed, and takes it in', () => {
  const [s, a, b] = opened();
  a.state.values.mortgage.price = 500; assert.equal(a.save().state, null);
  b.state.values.savings.goal = 77;
  assert.equal(b.save().state.values.mortgage.price, 500);
  assert.equal(loadSaved(s).values.mortgage.price, 500); assert.equal(loadSaved(s).values.savings.goal, 77);
  assert.equal(a.look().values.savings.goal, 77); assert.equal(a.look(), null);
  a.state.values.mortgage.rate = 6; a.save();
  assert.deepEqual(loadSaved(s).values, { mortgage: { price: 500, rate: 6 }, savings: { goal: 77 } });
});

test('actions added in both tabs stay, a deleted one does not come back', () => {
  const [s, a, b] = opened();
  a.state.portfolio.transactions = [buy('t2')]; a.save();
  b.state.portfolio.transactions.push(buy('t3')); b.save(); a.look(); a.save();
  assert.deepEqual(loadSaved(s).portfolio.transactions.map(t => t.id).sort(), ['t2', 't3']);
});

test('both tabs open on an empty browser: defaults are not a change', () => {
  const s = shelf(), a = tab(s), b = tab(s);
  a.state.values.mortgage.price = 9; a.save(); b.state.notes = 'ב'; b.save();
  assert.equal(loadSaved(s).values.mortgage.price, 9); assert.equal(loadSaved(s).notes, 'ב');
});

test('what the state gained while it was opened is not undone by the first save', () => {
  const s = shelf(); s.setItem(STORAGE_KEY, JSON.stringify(buildData({ mortgage: { price: 1 } })));
  const a = tab(s, first()); assert.equal(a.save().state, null); assert.equal(loadSaved(s).notes, 'א');
});

test('live prices alone do not redraw the other tab', () => {
  const [, a, b] = opened();
  a.state.portfolio.market = { quotes: { AAA: { price: 11 } } }; a.save();
  assert.equal(b.look(), null); assert.equal(b.save().state, null);
});

test('no room: what can be loaded again is dropped first, and a save that still fails says so', () => {
  const [s, a] = opened(); let freed = 0;
  const c = tab(s, undefined, { free: () => { freed++; s.full = false; } });
  s.full = true; c.state.notes = 'ג'; assert.equal(c.save().ok, true); assert.equal(freed, 1); assert.equal(loadSaved(s).notes, 'ג');
  a.look(); s.full = true; a.state.notes = 'ד'; assert.equal(a.save().ok, false); assert.equal(a.keep.ok(), false); assert.equal(loadSaved(s).notes, 'ג');
  s.full = false; assert.equal(a.save().ok, true); assert.equal(loadSaved(s).notes, 'ד');
});

test('a failed save does not lose what the other tab wrote meanwhile', () => {
  const [s, a, b] = opened();
  a.state.values.mortgage.price = 500; a.save();
  s.full = true; b.state.notes = 'ב'; assert.equal(b.save().ok, false); assert.equal(b.state.values.mortgage.price, 500);
  s.full = false; b.save(); assert.equal(loadSaved(s).notes, 'ב'); assert.equal(loadSaved(s).values.mortgage.price, 500);
});

test('damaged text or no storage does not stop the site', () => {
  const s = shelf(), a = tab(s); s.setItem(STORAGE_KEY, '{broken'); assert.equal(a.save().ok, true);
  const none = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(tab(none, first()).save().ok, false);
});

test('the parts that changed', () => assert.deepEqual(partsChanged({ a: 1, b: { c: 1 }, d: 2 }, { a: 1, b: { c: 2 } }), ['b', 'd']));

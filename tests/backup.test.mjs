// Backups: the file format of the old app, the round trip, old files, and nothing lost on the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { backupText, parseBackup, buildData, clampValues, isValidData, loadSaved, saveSaved, STORAGE_KEY } from '../js/backup.js';
import { CALCS } from '../js/calculators.js';

const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const defaults = Object.fromEntries(Object.entries(CALCS).map(([k, c]) => [k, Object.fromEntries(c.fields.map(f => [f[0], f[5]]))]));

test('a backup written by this app is read back unchanged', () => {
  const data = buildData({ ...defaults }, { index: { rate: 6, monthly: 900 }, notes: 'הערה' });
  const back = parseBackup(backupText(data, new Date('2026-12-22T10:00:00Z')));
  assert.deepEqual(back, data);
});

test('a whole-site backup (anav-site-backup) gives the calculators part', () => {
  const inner = { kind: 'finance-calculators-backup', createdAt: 'x', data: { version: 1, values: defaults } };
  const data = parseBackup(JSON.stringify({ format: 'anav-site-backup', calculators: inner }));
  assert.deepEqual(data.values, defaults);
});

test('files that are not backups are refused with a message', () => {
  assert.throws(() => parseBackup('not json'), /JSON/);
  assert.throws(() => parseBackup(JSON.stringify({ kind: 'other', data: { version: 1, values: {} } })), /אינו קובץ גיבוי/);
  assert.throws(() => parseBackup(JSON.stringify({ kind: 'finance-calculators-backup', data: { version: 2, values: {} } })), /אינו קובץ גיבוי/);
});

test('values are clamped to the field ranges on restore, and unknown calculators survive', () => {
  const clamped = clampValues({ savings: { initial: 9e9, monthly: -5, years: 15, rate: 3.5, goal: 500000 }, index: { rate: 6 } },
    { savings: CALCS.savings.fields });
  assert.equal(clamped.savings.initial, 500000);
  assert.equal(clamped.savings.monthly, 0);
  assert.deepEqual(clamped.index, { rate: 6 });
});

test('the saved state round-trips through storage, and damaged saves are ignored', () => {
  const store = memory();
  const data = buildData({ ...defaults });
  assert.equal(saveSaved(data, store), true);
  assert.deepEqual(loadSaved(store), data);
  store.setItem(STORAGE_KEY, '{broken');
  assert.equal(loadSaved(store), null);
  assert.equal(isValidData({ version: 2, values: {} }), false);
});

// ── Whole-site file parts, the restore that keeps what the file lacks, and the old site's own keys ──
import { mergeRestore, adoptOldKeys } from '../js/backup.js';

const calcPart = { kind: 'finance-calculators-backup', createdAt: 'x', data: { version: 1, values: { mortgage: { price: 1 } } } };

test('a whole-site file brings its budget, portfolio and savings plan', () => {
  const data = parseBackup(JSON.stringify({
    format: 'anav-site-backup', version: 1, calculators: calcPart,
    budget: { format: 'anav-budget-backup', version: 1, budget: { months: {} } },
    portfolio: { format: 'anav-portfolio-backup', version: 1, portfolio: { transactions: [] } },
    extras: { planner: { version: 2, items: [{ name: 'חירום', amount: 500 }] } },
  }));
  assert.deepEqual(data.budget, { months: {} });
  assert.deepEqual(data.portfolio, { transactions: [] });
  assert.equal(data.allocation.items[0].name, 'חירום');
});

test('a broken budget part refuses the whole file', () => {
  assert.throws(() => parseBackup(JSON.stringify({ format: 'anav-site-backup', calculators: calcPart, budget: { format: 'x' } })), /התקציב/);
});

test('restoring a calculators-only file keeps the budget, portfolio and goals that are here', () => {
  const here = { version: 1, values: {}, budget: { months: { a: 1 } }, portfolio: { p: 1 }, allocation: { items: [] } };
  const out = mergeRestore(here, { version: 1, values: { mortgage: {} } });
  assert.deepEqual(out.budget, here.budget);
  assert.deepEqual(out.portfolio, here.portfolio);
  assert.deepEqual(out.allocation, here.allocation);
  assert.deepEqual(mergeRestore(here, { version: 1, values: {}, budget: { months: {} } }).budget, { months: {} });
});

test('the old site keys are taken once, and never over data that is already here', () => {
  const mem = new Map([['anav.budget.v1', JSON.stringify({ months: { old: 1 } })], ['anav.allocation.planner.v1', '{broken']]);
  const storage = { getItem: k => mem.get(k) ?? null };
  const out = adoptOldKeys({ version: 1, values: {}, portfolio: { mine: 1 } }, storage);
  assert.deepEqual(out.budget, { months: { old: 1 } });
  assert.deepEqual(out.portfolio, { mine: 1 });
  assert.equal(out.allocation, undefined);
});

test('a position keeps its choices that are not numbers when a file is restored', () => {
  const fields = { position: CALCS.position.fields };
  const out = clampValues({ position: { account: 5e12, market: 'TASE', fractional: true, stopBy: 'price', symbol: 'ABC' } }, fields);
  assert.equal(out.position.account, 100000000);
  assert.deepEqual([out.position.market, out.position.fractional, out.position.stopBy, out.position.symbol], ['TASE', true, 'price', 'ABC']);
});
test('a whole-site file brings the growth screen too', () => {
  const growth = { version: 1, p: { start: 5000 }, favs: [] };
  const data = parseBackup(JSON.stringify({ format: 'anav-site-backup', version: 1, calculators: calcPart, extras: { prefs: { 'anav.growth.v1': growth } } }));
  assert.deepEqual(data.growth, growth);
});

test('a file of one part alone brings that part and leaves everything else', () => {
  const here = { version: 1, values: { savings: { rate: 3 } }, notes: 'הערה', budget: { months: { a: 1 } }, portfolio: { transactions: [1] } };
  const budget = parseBackup(JSON.stringify({ format: 'anav-budget-backup', version: 1, budget: { schema: 1, months: { '2026-01': {} } } }));
  assert.deepEqual(mergeRestore(here, budget), { ...here, budget: { schema: 1, months: { '2026-01': {} } } });
  const ledger = parseBackup(JSON.stringify({ format: 'anav-portfolio-backup', version: 1, portfolio: { transactions: [] }, market: { fx: {} } }));
  assert.deepEqual(mergeRestore(here, ledger), { ...here, portfolio: { transactions: [], market: { fx: {} } } });
});

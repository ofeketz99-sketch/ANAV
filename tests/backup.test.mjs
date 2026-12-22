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

// The saved questionnaires: names, drafts, the first version, backups, and two computers.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/quiz-store.js';
import { settled, evaluate } from '../js/quiz-score.js';
import { siteBackupText, parseBackup, mergeRestore, buildData, backupText } from '../js/backup.js';
import { SITE, mergeSite, siteText, parseSite } from '../js/site-file.js';
import { fill, best } from './fixtures/quiz-fill.mjs';

const copy = x => JSON.parse(JSON.stringify(x)), at = d => new Date(d + 'T10:00:00Z');
const OLD = { version: 1, answers: { q1: 2, q3: 1, q3b: [0, 2], q34: 1, q35: 3, q8: 3, q93: 1 }, pos: 4, done: '2026-10-02', history: [{ date: '2026-09-01', score: 71 }, { date: '2026-10-02', score: 86 }] };
const one = (name, more = {}, day = '2026-12-01') => S.add(S.read(null), { name, ...more }, at(day)).st;

test('a new one, a name, a copy, and the end of it', () => {
  let { st, id } = S.add(S.read(null), { name: '  שלי   דצמבר ' }, at('2026-12-01'));
  assert.deepEqual([st.items[0].name, st.items[0].owner, st.items[0].done, st.items[0].method], ['שלי דצמבר', 'me', null, 2]);
  assert.ok(S.add(st, { name: '   ' }).error); assert.ok(S.rename(st, id, ' ').error);
  st = S.rename(st, id, 'אחר').st;
  st = S.add(st, { name: 'אחר', owner: 'other' }, at('2026-12-02')).st;
  assert.equal(st.items.length, 2, 'the same name twice is fine');
  st = S.duplicate(st, id, at('2026-12-03')).st;
  assert.match(st.items[2].name, /^אחר \(עותק\)$/); assert.equal(new Set(st.items.map(x => x.id)).size, 3);
  st = S.remove(st, id); assert.equal(S.find(st, id), null); assert.equal(st.items.length, 2);
});
test('fifty at most: the next one is refused and none is removed, also when two computers together have more', () => {
  let st = S.read(null);
  for (let i = 0; i < S.MOST; i++) st = S.add(st, { name: 'א' + i }).st;
  assert.match(S.add(st, { name: 'עוד' }).error, /50/);
  assert.equal(S.read({ version: 2, items: [...st.items, ...one('עוד').items] }).items.length, 51);
});
test('the first version becomes one item, with its answers by name and its scores as they were', () => {
  const st = S.read(OLD), [x] = st.items;
  assert.equal(st.items.length, 1); assert.equal(x.method, 1); assert.equal(x.name, 'שאלון קודם');
  assert.deepEqual(x.history, OLD.history); assert.equal(x.result.score, 86);
  assert.deepEqual(x.answers, { q1: '44', q3: '1', q3b: ['5', '18'], q34: 'old1', q35: 'old3', q8: 'large', q93: 'down' });
  assert.deepEqual(S.carried(x), { q1: '44', q3: '1', q3b: ['5', '18'], q8: 'large', q93: 'down' }, 'only questions that did not change');
  assert.deepEqual(S.read(copy(st)), st, 'read again, it is the same');
  assert.equal(settled(x).result.score, 86, 'never made again');
  assert.deepEqual(S.read({ version: 1, answers: {}, history: [] }).items, []);
  assert.deepEqual(S.read({ version: 1, answers: { q1: 99, q2: 'x', toString: 1, zz: 1 } }).items, []);
});
test('someone else\'s questionnaire holds nothing of what the site knows', () => {
  const [x] = S.read({ version: 2, items: [{ id: 'a', name: 'דנה', owner: 'other', answers: { q14: 'same' }, first: { q14: 'same' }, seen: { q14: { value: { opt: 'much' }, at: 'x' } } }] }).items;
  assert.deepEqual([x.first, x.seen], [{}, {}]);
});
test('a finished one is made again at every change; a draft is not finished by one', () => {
  const st = one('שלי'), draft = settled({ ...st.items[0], answers: fill(best) }, at('2026-12-02'));
  assert.equal(draft.done, null); assert.equal(draft.result, null);
  const done = settled(draft, at('2026-12-02'), true); assert.equal(done.result.score, 100);
  const later = settled({ ...done, answers: { ...done.answers, q29: 'no' } }, at('2026-12-05'));
  assert.ok(later.result.score < 100); assert.equal(later.result.score, evaluate(later).score);
  assert.equal(later.done, done.done); assert.notEqual(later.updated, done.updated);
});
test('backup and back, a file of the first version, and a file with a damaged part', () => {
  const store = buildData({ loan: { amount: 5 } }, { quiz: one('שלי', { answers: { q1: '44' } }) });
  assert.deepEqual(parseBackup(siteBackupText(store)).quiz, store.quiz);
  assert.deepEqual(parseBackup(backupText(store)).quiz, store.quiz);
  const old = parseBackup(siteBackupText({ ...store, quiz: OLD }));
  assert.equal(old.quiz.version, 2); assert.equal(old.quiz.items[0].result.score, 86);
  assert.equal(S.read(mergeRestore(store, parseBackup(backupText({ ...store, quiz: OLD }))).quiz).items[0].id, 'v1');
  assert.deepEqual(mergeRestore(store, { version: 1, values: {}, quiz: 'broken' }).quiz, store.quiz);
  const newer = { version: 9, items: [{ id: 'a', odd: 1 }] };
  assert.deepEqual(parseBackup(siteBackupText({ ...store, quiz: newer })).quiz, newer, 'one of a newer version is kept as it is');
});
test('two computers: two new ones both stay, one that was deleted does not come back, and the old one is there once', () => {
  const site = quiz => SITE.normalize(buildData({ loan: { amount: 5 } }, { quiz })), base = site(OLD), was = S.read(base.quiz);
  const mine = site(S.add(was, { name: 'במחשב א' }).st), theirs = site(S.add(S.read(OLD), { name: 'במחשב ב' }).st);
  const both = mergeSite(base, mine, theirs).quiz.items;
  assert.deepEqual(both.map(x => x.name).sort(), ['במחשב א', 'במחשב ב', 'שאלון קודם'].sort());
  const full = site({ version: 2, items: both }), gone = site(S.remove({ version: 2, items: both }, both[1].id));
  assert.equal(mergeSite(full, gone, full).quiz.items.length, 2); assert.equal(mergeSite(full, full, gone).quiz.items.length, 2);
  assert.deepEqual(parseSite(siteText(full)).quiz, full.quiz);
});

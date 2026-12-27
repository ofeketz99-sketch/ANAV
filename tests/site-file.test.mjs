// The one file of the whole site in a folder: what is written, when, and that no side loses what it holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFolderFile } from '../js/folder-file.js';
import { NAME, DAMAGED, SITE, sameSite, siteText, parseSite, mergeSite, normalizeSite, equal } from '../js/site-file.js';
import { buildData } from '../js/backup.js';
import { BudgetEngine as B } from '../js/budget-engine.js';

const copy = x => JSON.parse(JSON.stringify(x));
const buy = (id, symbol, more = {}) => ({ id, type: 'buy', date: '2026-01-05', symbol, qty: 1, price: 10, fee: 0, ...more });
const site = (more = {}) => SITE.normalize(buildData({ mortgage: { price: 100 }, savings: { monthly: 5 } }, { notes: 'א', portfolio: { transactions: [buy('t1', 'AAA')], snapshots: [] }, ...more }));

function folderOf(files = {}) {
  const f = { files, writes: 0, ok: true, name: 'גיבוי', handle: null };
  return Object.assign(f, { permission: async () => f.ok, list: async () => Object.keys(files), read: async n => files[n], write: async (n, t) => { f.writes++; files[n] = t; } });
}
function computer(state) {
  const kv = new Map(), pc = { state, kv, used: 0, seen: null };
  pc.open = () => (pc.file = createFolderFile({ name: NAME, damaged: DAMAGED, parse: parseSite, text: siteText, same: sameSite, B: SITE, delay: 1,
    db: { get: async k => kv.get(k), set: async (k, v) => { kv.set(k, k === 'base' ? copy(v) : v); }, del: async k => { kv.delete(k); } },
    get: () => pc.state, use: s => { pc.used++; pc.state = s; }, status: s => { pc.seen = s; } }));
  pc.open();
  return pc;
}

test('everything goes into one file, and it reads back the same', async () => {
  const dir = folderOf(), a = computer(site({ incomes: { version: 1, sources: [{ id: 's', name: 'שכר' }], months: {} }, quiz: { answers: { a: 1 } }, settings: { theme: 'dark' }, growth: { x: 1 }, allocation: { version: 2, items: [] }, budget: B.normalize(null) }));
  assert.equal(await a.file.choose(dir), 'ok');
  assert.deepEqual(Object.keys(dir.files), ['ANAV.anav']);
  assert.ok(sameSite(parseSite(dir.files[NAME]), a.state));
  for (const k of ['incomes', 'quiz', 'settings', 'growth', 'allocation', 'budget', 'portfolio', 'notes']) assert.ok(parseSite(dir.files[NAME])[k], k);
});

test('a change is written; the same state and live prices alone are not', async () => {
  const dir = folderOf(), a = computer(site());
  await a.file.choose(dir); assert.equal(dir.writes, 1);
  await a.file.sync(); assert.equal(dir.writes, 1);
  a.state = { ...a.state, portfolio: { ...a.state.portfolio, market: { quotes: { AAA: { price: 11 } } } } };
  await a.file.sync(); assert.equal(dir.writes, 1);
  a.state = { ...a.state, notes: 'ב' };
  await a.file.sync(); assert.equal(dir.writes, 2);
  assert.equal(parseSite(dir.files[NAME]).portfolio.market.quotes.AAA.price, 11);
});

test('two computers: each gets the other\'s changes and deletions, and both settle', async () => {
  const dir = folderOf(), a = computer(site()), b = computer(site());
  await a.file.choose(dir); await b.file.choose(dir);
  a.state = { ...a.state, notes: 'מ־א', portfolio: { transactions: [buy('t2', 'BBB')], snapshots: [] } };   // t1 deleted, t2 added
  b.state = { ...b.state, values: { ...b.state.values, savings: { monthly: 9 } } };
  await a.file.sync(); await b.file.sync(); await a.file.sync();
  for (const s of [a.state, b.state]) { assert.equal(s.notes, 'מ־א'); assert.equal(s.values.savings.monthly, 9); assert.deepEqual(s.portfolio.transactions.map(t => t.id), ['t2']); }
  const n = dir.writes; await b.file.sync(); await a.file.sync(); assert.equal(dir.writes, n);
});

test('a new computer takes the file, and adds only what the file lacks', async () => {
  const dir = folderOf(), a = computer(site()), b = computer(SITE.normalize(buildData({ mortgage: { price: 1 } }, { notesByTab: { loan: 'x' } })));
  await a.file.choose(dir); await b.file.choose(dir);
  assert.equal(b.state.values.mortgage.price, 100); assert.equal(b.state.portfolio.transactions.length, 1); assert.equal(b.state.notesByTab.loan, 'x');
});

test('a browser that lost its data does not empty the file, also on its second visit', async () => {
  const dir = folderOf(), a = computer(site());
  dir.handle = dir; await a.file.choose(dir);
  a.state = SITE.normalize(buildData({ mortgage: { price: 1 } })); dir.ok = false; a.open();
  await a.file.start(false); assert.equal(a.seen.state, 'ask'); assert.equal(a.kv.has('base'), false);
  dir.ok = true; a.open(); await a.file.start(true);
  assert.equal(parseSite(dir.files[NAME]).portfolio.transactions.length, 1); assert.equal(a.state.notes, 'א'); assert.equal(a.state.values.mortgage.price, 100);
});

test('changes made while the folder waited for approval are kept', async () => {
  const dir = folderOf(), a = computer(SITE.normalize(buildData({ mortgage: { price: 1 } })));
  dir.handle = dir; await a.file.choose(dir);
  a.state = SITE.normalize(buildData({ mortgage: { price: 2 } })); a.open(); await a.file.start(true);
  assert.equal(a.state.values.mortgage.price, 2); assert.equal(parseSite(dir.files[NAME]).values.mortgage.price, 2);
});

test('a damaged file or one of a newer version is not written over', async () => {
  for (const [t, state] of [['{broken', 'bad'], [JSON.stringify({ format: 'anav-budget-backup' }), 'bad'], [JSON.stringify({ format: 'anav-site-backup', version: 2 }), 'newer']]) {
    const dir = folderOf({ [NAME]: t }), a = computer(site());
    assert.equal(await a.file.choose(dir), state); assert.equal(dir.files[NAME], t); assert.equal(dir.writes, 0);
    if (state === 'bad') { assert.equal(await a.file.rewrite(), 'ok'); assert.equal(Object.keys(dir.files).filter(n => n.startsWith(DAMAGED)).length, 1); }
  }
});

test('merge: both sides added; one account value a date; the same imported action once; imports of both', () => {
  const p = (tx, snaps) => ({ portfolio: { transactions: tx, snapshots: snaps } }), at = (n, name) => ({ kind: 'trades', at: n, name });
  const base = site({ imports: [at(1, 'x')] });
  const mine = { ...base, ...p([buy('t1', 'AAA'), buy('m', 'CCC', { importKey: 'k' })], [{ id: 'a', date: '2026-02-01', value: 1 }]), imports: [at(2, 'm'), at(1, 'x')] };
  const theirs = { ...base, ...p([buy('t1', 'AAA', { price: 12 }), buy('t', 'CCC', { importKey: 'k' })], [{ id: 'b', date: '2026-02-01', value: 2 }]), imports: [at(3, 't'), at(1, 'x')] };
  const out = mergeSite(base, mine, theirs);
  assert.deepEqual(out.portfolio.transactions.map(t => [t.id, t.price]), [['t1', 12], ['m', 10]]);
  assert.deepEqual(out.portfolio.snapshots.map(s => s.id), ['a']);
  assert.deepEqual(out.imports.map(i => i.name), ['t', 'm', 'x']);
  assert.equal(equal({ a: 1, b: undefined }, { a: 1 }), true); assert.equal(equal([1], { 0: 1 }), false);
});
test('the file is what counts: a look finds what was written to it, and only reads it then', async () => {
  const dir = folderOf(), a = computer(site()), b = computer(site()); let stamp = 1, reads = 0;
  const read = dir.read, write = dir.write;
  Object.assign(dir, { stamp: async () => stamp, read: n => { reads++; return read(n); }, write: (n, t) => { stamp++; return write(n, t); } });
  await a.file.choose(dir); await b.file.choose(dir);
  await a.file.check(); reads = 0;
  await a.file.check(); assert.equal(reads, 0);
  b.state = { ...b.state, notes: 'מהמחשב השני' }; await b.file.sync(); reads = 0;
  await a.file.check(); assert.equal(reads, 1); assert.equal(a.state.notes, 'מהמחשב השני');
});
test('an old copy in the browser never wins over the file when the site opens; what was typed since then does', async () => {
  const dir = folderOf(), a = computer(site()), b = computer(site());
  dir.handle = dir; await a.file.choose(dir); await b.file.choose(dir);
  a.state = { ...a.state, notes: 'ישן, לא נכתב', values: { ...a.state.values, savings: { monthly: 7 } } };
  b.state = { ...b.state, notes: 'חדש, בקובץ' }; await b.file.sync();
  a.open(); await a.file.start(true);
  assert.equal(a.state.notes, 'חדש, בקובץ'); assert.equal(a.state.values.savings.monthly, 7);
  a.state = { ...a.state, notes: 'הוקלד עכשיו' }; b.state = { ...b.state, notes: 'גם שם' }; await b.file.sync(); await a.file.sync();
  assert.equal(a.state.notes, 'הוקלד עכשיו');
});
test('opening the file whole leaves nothing of what was in the browser, and a damaged one changes nothing', async () => {
  const dir = folderOf(), a = computer(site()), b = computer(site({ portfolio: { transactions: [buy('old', 'ZZZ')], snapshots: [] }, notesByTab: { loan: 'x' } }));
  await a.file.choose(dir); await b.file.choose(dir, { whole: true });
  assert.deepEqual(b.state.portfolio.transactions.map(t => t.id), ['t1']); assert.equal(b.state.notesByTab?.loan, undefined);
  const c = computer(site({ notes: 'שלי' })); await assert.rejects(c.file.choose(folderOf({ [NAME]: '{' }), { whole: true })); assert.equal(c.state.notes, 'שלי');
});
test('what a phone sent into the folder is taken in once', async () => {
  const dir = folderOf(), a = computer(site()), took = [];
  a.file = createFolderFile({ name: NAME, damaged: DAMAGED, parse: parseSite, text: siteText, same: sameSite, B: SITE, delay: 1, db: { get: async () => {}, set: async () => {}, del: async () => {} }, get: () => a.state, use: s => { a.state = s; },
    inbox: { fresh: n => n.startsWith('phone') && !took.includes(n), take: (t, n) => { took.push(n); a.state = { ...a.state, notes: t }; } } });
  await a.file.choose(dir); dir.files['phone-1'] = 'מהטלפון';
  await a.file.check(); await a.file.check();
  assert.deepEqual(took, ['phone-1']); assert.equal(parseSite(dir.files[NAME]).notes, 'מהטלפון');
});

test('a browser that did not keep its copy does not write its older one over the file on the next visit', async () => {
  const dir = folderOf(), a = computer(site()), old = copy(a.state);
  let kept = true;
  a.open = () => (a.file = createFolderFile({ name: NAME, damaged: DAMAGED, parse: parseSite, text: siteText, same: sameSite, B: SITE, delay: 1, kept: () => kept,
    db: { get: async k => a.kv.get(k), set: async (k, v) => { a.kv.set(k, k === 'base' ? copy(v) : v); }, del: async k => { a.kv.delete(k); } }, get: () => a.state, use: s => { a.state = s; } }));
  dir.handle = dir; a.open(); await a.file.choose(dir);
  kept = false; a.state = { ...a.state, notes: 'חדש' }; await a.file.sync();
  kept = true; a.state = old; a.open(); await a.file.start(true);
  assert.equal(a.state.notes, 'חדש'); assert.equal(parseSite(dir.files[NAME]).notes, 'חדש');
});

test('two open charts of the training are not mixed: one chart is kept whole, with its own position', () => {
  const site = open => normalizeSite({ calculators: { version: 1, training: { version: 1, rounds: [], open } } }), pos = { side: 1, entry: 100, stop: 95, target: 110, hold: 60, tags: [], note: '', acts: [], shown: 9 };
  const mine = { symbol: 'AAPL', date: '2019-01-17' }, theirs = { symbol: 'MSFT', date: '2012-05-02', pos };
  const got = mergeSite(site(null), site(mine), site(theirs)); assert.deepEqual(JSON.parse(JSON.stringify(got)).calculators.training.open, mine);
});
test('strategies of the training written in two tabs are both kept', () => {
  const p = id => ({ id, name: 'א' + id, side: 1, rules: ['כלל'], v: 1 }), site = plans => normalizeSite({ calculators: { version: 1, training: { version: 1, rounds: [], plans } } });
  const got = mergeSite(site([p('0')]), site([p('0'), p('1')]), site([p('0'), p('2')]));
  assert.deepEqual(got.calculators.training.plans.map(x => x.id).sort(), ['0', '1', '2']);
});

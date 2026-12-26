import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convert, currencyOf, fetchRates, signOf, SHEET_MONEY } from '../js/money.js';
import { ACCENTS, DARK_SHEET, TONES, accentOf, contrast, contrastOnWhite, isDark, onDark, ordered, readable } from '../js/look.js';
import { GIVES, LINKABLE, canFeed, linksOf, takersOf } from '../js/links.js';
import { CALCS, unitIn } from '../js/calculators.js';
import { computePosition, positionIn } from '../js/position-view.js';
import { mergeRestore } from '../js/backup.js';

test('amounts move between currencies by the shekel rates, and never by a missing one', () => {
  const rates = { USD: 4, EUR: 5 };
  assert.equal(convert(400, 'ILS', 'USD', rates), 100);
  assert.equal(convert(100, 'EUR', 'USD', rates), 125);
  assert.equal(convert(7, 'GBP', 'GBP', {}), 7);
  assert.equal(convert(7, 'GBP', 'ILS', rates), null);
  assert.equal(convert(null, 'ILS', 'USD', rates), null);
});
test('each screen has its own currency, and an unknown choice falls back', () => {
  const s = { currency: { loan: 'EUR', position: 'EUR', growth: 'XXX' } };
  assert.deepEqual(['loan', 'mortgage', 'position', 'growth'].map(k => currencyOf(s, k)), ['ILS', 'ILS', 'ILS', 'USD']);
  for (const list of Object.values(SHEET_MONEY)) assert.deepEqual([...list].sort(), ['ILS', 'USD']);
  assert.equal(signOf('GBP'), '£');
});
test('the European Central Bank rates become shekels for one unit', async () => {
  const r = await fetchRates(async () => ({ ok: true, json: async () => ({ date: '2026-12-22', rates: { ILS: 4, USD: 1.25, GBP: 0.8 } }) }));
  assert.deepEqual(r, { EUR: 4, USD: 3.2, GBP: 5, date: '2026-12-22' });
  await assert.rejects(fetchRates(async () => ({ ok: true, json: async () => ({ rates: {} }) })));
});
test('in the dark look every accent, gain and loss is readable on the sheet and under dark letters', () => {
  for (const hex of [...Object.values(ACCENTS).map(a => a[1]), ...Object.values(TONES).flatMap(t => t.slice(1)), '#000000', '#ffe600', '#0000ff'])
    assert.ok(contrast(onDark(hex), DARK_SHEET) >= 6 && contrast(onDark(hex), '#0b101b') >= 6, hex + ' ' + onDark(hex));
});
test('the look is light unless it was chosen, or the device is dark and was asked for', () => {
  assert.deepEqual([undefined, {}, { theme: 'dark' }].map(s => isDark(s, true)), [false, false, true]);
  assert.deepEqual([true, false].map(d => isDark({ theme: 'auto' }, d)), [true, false]);
});
test('every accent is readable, also a light one of the user', () => {
  for (const [, hex] of Object.values(ACCENTS)) assert.ok(contrastOnWhite(hex) >= 4.5, hex);
  assert.ok(contrastOnWhite(readable('#ffe600')) >= 4.5);
  assert.equal(readable('#4338ca'), '#4338ca');
  assert.equal(accentOf({ accent: 'red;}' }), ACCENTS.indigo[1]);
});
test('a saved order keeps known screens once and puts new ones at the end', () => {
  assert.deepEqual(ordered(['a', 'b', 'c', 'd'], ['c', 'gone', 'a', 'c']), ['c', 'a', 'b', 'd']);
  assert.deepEqual(ordered(['a', 'b'], undefined), ['a', 'b']);
});
test('links name real fields and real values', () => {
  for (const [key, ids] of Object.entries(LINKABLE)) for (const id of ids) assert.ok(CALCS[key].fields.some(f => f[0] === id && f[6] === '₪'), key + '.' + id);
  for (const [key, gives] of Object.entries(GIVES)) {
    const c = CALCS[key], v = { ...c.extras, ...Object.fromEntries(c.fields.map(f => [f[0], f[5]])) }, r = c.compute(v, []);
    for (const [id, [, read]] of Object.entries(gives)) assert.ok(Number.isFinite(read(v, r)), key + '.' + id);
  }
  assert.deepEqual(linksOf({ links: { budget: { housing: 'mortgage.payment', bills: 'nowhere.x', nothing: 'loan.payment' } } }, 'budget'), { housing: 'mortgage.payment' });
});
test('screens never feed each other in a circle', () => {
  const store = { links: { budget: { housing: 'mortgage.payment' }, savings: { monthly: 'budget.left' } } };
  assert.equal(canFeed(store, 'savings', 'mortgage'), false);
  assert.equal(canFeed(store, 'mortgage', 'savings'), true);
  assert.equal(canFeed(store, 'budget', 'budget'), false);
  assert.deepEqual(takersOf(store, 'mortgage'), [['budget', 'housing']]);
});
test('a position in a dollar account gives the same units as the same account in shekels', () => {
  const c = CALCS.position, base = { ...c.extras, ...Object.fromEntries(c.fields.map(f => [f[0], f[5]])), fx: 4 };
  for (const market of ['US', 'TASE']) {
    const a = positionIn({ ...base, market, account: 400000 }), b = positionIn({ ...base, market, account: 100000 }, 'USD');
    assert.equal(a.qty, b.qty, market);
    assert.ok(Math.abs(a.loss / 4 - b.loss) < 1e-6 && Math.abs(a.valueIls / 4 - b.valueIls) < 1e-6);
  }
  assert.match(computePosition({ ...base, market: 'US' }, 'USD').chart, /\$/);
  assert.equal(c.shows({ ...base, market: 'US' }, 'fx', 'USD'), false);
  assert.equal(c.shows({ ...base, market: 'TASE' }, 'fx', 'USD'), true);
});
test('units follow the currency, except the dollar rate', () => {
  const c = CALCS.position, f = id => c.fields.find(x => x[0] === id);
  assert.equal(unitIn(c, { market: 'US' }, f('account'), 'USD'), '$');
  assert.equal(unitIn(c, { market: 'US' }, f('fx'), 'USD'), '₪');
});
test('a restored file without settings leaves the ones here', () => {
  assert.deepEqual(mergeRestore({ settings: { accent: 'teal' } }, { values: {} }).settings, { accent: 'teal' });
});
test('the budget screen gives the average of its last three whole months, by category', async () => {
  const { createBudgetView } = await import('../js/budget-view.js');
  const { BudgetEngine: B } = await import('../js/budget-engine.js');
  const [a, b] = B.catalog(B.normalize(null)).list;
  const row = (id, m, cents, cat) => ({ id, date: m + '-05', name: 'עסק ' + id, card: '1111', cents, share: 1, cat, ok: true });
  const month = (m, x) => ({ cards: { 1111: { final: true } }, rows: [row(m + 'a', m, x, a.id), row(m + 'b', m, 10000, b.id)] });
  const budget = { months: { '2026-07': month('2026-07', 990000), '2026-08': month('2026-08', 100000), '2026-09': month('2026-09', 200000), '2026-10': month('2026-10', 300000) } };
  const view = createBudgetView({ getStore: () => ({ budget }), setStore() {}, persist() {} });
  assert.deepEqual(view.averages(), { months: 3, total: 2100, cats: [{ id: a.id, name: a.name, avg: 2000 }, { id: b.id, name: b.name, avg: 100 }] });
  assert.equal(createBudgetView({ getStore: () => ({}), setStore() {}, persist() {} }).averages(), null);
});

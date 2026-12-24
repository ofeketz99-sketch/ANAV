// The plan of the portfolio (portfolio-plan.js), beside a made-up log: targets, sectors, papers, and what is really held.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
import * as P from '../js/portfolio-plan.js';
import { SECTOR_ICONS, suggestIcon, findIcons } from '../js/sector-icons.js';
import { icon } from '../js/icons.js';
import { siteBackupText, backupText, parseBackup, mergeRestore } from '../js/backup.js';

const near = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) < d, `${a} ≠ ${b}`);
const buy = (symbol, qty, price, more = {}) => ({ id: 'b' + symbol, type: 'buy', date: '2026-01-05', symbol, qty, price, fee: 0, ...more });
// ₪10,000 put in; AAA in shekels for 2,000, BBB in dollars for $500 at 4. The rest is cash.
const log = { schema: 1, settings: { fees: {} }, snapshots: [], instruments: { AAA: { symbol: 'AAA', market: 'TASE', currency: 'ILS', name: 'א', sector: 'בריאות', kind: '' }, BBB: { symbol: 'BBB', market: 'US', currency: 'USD', name: 'Bee', sector: '', kind: '' } },
  transactions: [{ id: 'd', type: 'deposit', date: '2026-01-01', currency: 'ILS', amount: 10000 }, { id: 'f', type: 'fx', date: '2026-01-02', from: 'ILS', amount: 2000, rate: 4 }, buy('AAA', 20, 100), buy('BBB', 5, 100)] };
const prices = { quotes: { AAA: { price: 100 }, BBB: { price: 100 } }, fx: { USDILS: { rate: 4 } } };
const calc = (market = prices, state = log) => E.compute(state, market, { today: '2026-02-01' });
// A plan of sectors with targets: [name, percent or null, locked].
function planned(...rows) {
  let plan = P.emptyPlan(), ids = [];
  for (const [name, value, locked = false] of rows) { const made = P.addSector(plan, name); ids.push(made.id); plan = P.patchSector(made.plan, made.id, { target: value === null ? null : { by: 'pct', value }, locked }); }
  return { plan, ids };
}
const of = (r, id) => r.sectors.find(s => s.id === id), pcts = plan => plan.sectors.map(s => s.target?.value ?? null);

test('targets may come to less or more than 100, and are left as they are', () => {
  const less = planned(['א', 30], ['ב', 25.5]).plan, more = planned(['א', 80], ['ב', 45]).plan;
  assert.deepEqual(P.allocation(less, null), { sum: 55.5, left: 44.5 });
  assert.deepEqual(P.allocation(more, null), { sum: 125, left: -25 });
  assert.equal(P.distribute(more, null), more);
});
test('a target in shekels is kept as it was typed, and is a percent only when the total is known', () => {
  let { plan, ids: [a] } = planned(['א', null]);
  plan = P.patchSector(plan, a, { target: { by: 'ils', value: 2500 } });
  const s = of(P.compare(plan, calc()), a);
  assert.deepEqual(s.target, { by: 'ils', value: 2500 });
  near(s.targetPct, 25);
  assert.equal(s.targetIls, 250000);
  assert.deepEqual(P.allocation(plan, null), { sum: null, left: null });
});
test('what is left is shared by the sectors that are not locked, by their proportions, and exactly', () => {
  const { plan } = planned(['א', 20, true], ['ב', 10], ['ג', 30]);
  assert.deepEqual(pcts(P.distribute(P.patchSector(plan, P.CASH, { locked: true }), null)), [20, 20, 60, null]);
  const thirds = P.distribute(P.patchSector(planned(['א', 0], ['ב', null], ['ג', 0]).plan, P.CASH, { locked: true }), null);
  assert.deepEqual(pcts(thirds).slice(0, 3).sort(), [33.33, 33.33, 33.34]);
  near(P.allocation(thirds, null).sum, 100);
  assert.deepEqual(pcts(P.distribute(P.emptyPlan(), null)), [100]);   // the cash is a sector like the others
  const all = P.patchSector(planned(['א', 20, true]).plan, P.CASH, { locked: true });
  assert.equal(P.distribute(all, null), all);
  let mixed = planned(['א', 25], ['ב', null]);
  mixed = P.patchSector(P.patchSector(mixed.plan, mixed.ids[1], { target: { by: 'ils', value: 2500 } }), P.CASH, { locked: true });
  assert.deepEqual(P.distribute(mixed, 1000000).sectors.map(s => s.target), [{ by: 'pct', value: 50 }, { by: 'ils', value: 5000 }, null]);
  assert.equal(P.distribute(mixed, null), mixed);
});
test('a new name keeps the papers, and changes the icon only until one is chosen', () => {
  let { plan, ids: [a] } = planned(['בריאות', 10]);
  plan = P.assign(plan, { symbol: 'aaa' }, a);
  assert.equal(plan.sectors[0].icon, 'heart-pulse');
  plan = P.patchSector(plan, a, { name: 'שבבים' });
  assert.equal(plan.sectors[0].icon, 'cpu');
  plan = P.patchSector(P.patchSector(plan, a, { icon: 'rocket' }), a, { name: 'מים' });
  assert.equal(plan.sectors[0].icon, 'rocket');
  assert.equal(P.sectorOfPaper(plan, 'AAA').name, 'מים');
});
test('deleting a sector moves its papers, or leaves them without one, with their own sizes', () => {
  let { plan, ids: [a, b] } = planned(['א', 10], ['ב', 10]);
  plan = P.patchPaper(P.assign(plan, { symbol: 'AAA' }, a), 'AAA', { target: 7, note: 'x' });
  plan = { ...plan, caps: [{ id: 'c', name: 'יחד', limit: 15, sectorIds: [a, b] }] };
  const moved = P.removeSector(plan, a, b), left = P.removeSector(plan, a);
  assert.equal(moved.papers[0].sectorId, b);
  assert.deepEqual([left.papers[0].sectorId, left.papers[0].target, left.papers[0].note], [null, 7, 'x']);
  assert.deepEqual(left.caps[0].sectorIds, [b]);
  assert.equal(P.removeSector(plan, P.CASH), plan);
  assert.deepEqual(P.compare(left, calc()).loose.papers.map(p => [p.symbol, p.held]).sort(), [['AAA', true], ['BBB', true]]);
});
test('a paper is in one sector only, and never in the cash', () => {
  let { plan, ids: [a, b] } = planned(['א', 10], ['ב', 10]);
  plan = P.assign(P.assign(plan, { symbol: 'AAA' }, a), { symbol: 'AAA' }, b);
  assert.deepEqual(plan.papers.map(p => p.sectorId), [b]);
  assert.equal(P.assign(plan, { symbol: 'AAA' }, P.CASH).papers[0].sectorId, null);
  const copy = P.copySector(plan, b);
  assert.equal(copy.plan.papers.length, 1);
  assert.equal(P.moveSector(plan, a, 99).sectors.at(-1).id, a);
});
test('what is held is counted from the log: weight, gap, tolerance and state', () => {
  let { plan, ids: [a, b] } = planned(['א', 21], ['ב', 40]);
  plan = P.assign(P.assign(P.assign(plan, { symbol: 'AAA' }, a), { symbol: 'BBB' }, b), { symbol: 'NEW' }, b);
  const r = P.compare(plan, calc()), sa = of(r, a), sb = of(r, b), cash = of(r, P.CASH);
  assert.equal(r.total, 1000000);
  near(sa.weight, 20); assert.equal(sa.status, 'ok');
  near(sb.gapPct, 20); assert.equal(sb.gapIls, 200000); assert.equal(sb.status, 'short');
  near(cash.weight, 60); assert.equal(cash.status, 'none');
  assert.deepEqual(sb.papers.map(p => p.state), ['held', 'watch']);
  const more = P.compare(plan, calc(prices, { ...log, transactions: [...log.transactions, { ...buy('AAA', 10, 100), id: 'again' }] }));
  near(of(more, a).weight, 30); assert.equal(of(more, a).status, 'over');
});
test('a held paper in no sector is shown, and sizes left empty come from the plan', () => {
  let { plan, ids: [a] } = planned(['א', 10]);
  plan = { ...P.patchPaper(P.assign(plan, { symbol: 'AAA' }, a), 'AAA', { target: 12 }), defaults: { entry: 3, cap: 15, count: 1 } };
  const r = P.compare(plan, calc()), p = of(r, a).papers[0];
  assert.deepEqual(r.loose.papers.map(x => x.symbol), ['BBB']); near(r.loose.weight, 20);
  assert.deepEqual([p.entry, p.cap, p.own.cap, p.overCap], [3, 15, null, true]);
  assert.equal(of(r, a).papersOver, true);
  assert.equal(r.countOver, true);
});
test('a missing price or dollar rate is told, and nothing is guessed', () => {
  let { plan, ids: [a, b] } = planned(['א', 10], ['ב', 40]);
  plan = P.assign(P.assign(plan, { symbol: 'AAA' }, a), { symbol: 'BBB' }, b);
  const price = P.compare(plan, calc({ quotes: { AAA: { price: 100 } }, fx: prices.fx }));
  assert.equal(price.total, null); assert.deepEqual(price.prices, ['BBB']); assert.equal(price.rate, false);
  assert.deepEqual([of(price, b).value, of(price, b).weight, of(price, b).gapIls, of(price, b).status], [null, null, null, 'unknown']);
  assert.equal(of(price, a).value, 200000);
  const rate = P.compare(plan, calc({ quotes: prices.quotes, fx: {} }));
  assert.equal(rate.total, null); assert.deepEqual(rate.prices, []); assert.equal(rate.rate, true);
  assert.equal(of(rate, b).value, null);
  assert.deepEqual(P.afterBuy(plan, calc({ quotes: prices.quotes, fx: {} }), { symbol: 'AAA', market: 'TASE', qty: 1, price: 100 }).missing, { prices: [], rate: true, empty: false });
});
test('a target in shekels is not called missing when the total is not known', () => {
  const { plan, ids: [a, b] } = planned(['א', null], ['ב', null]), r = P.compare(P.patchSector(P.assign(plan, { symbol: 'AAA' }, a), a, { target: { by: 'ils', value: 3000 } }), calc({ quotes: { AAA: { price: 100 } }, fx: prices.fx }));
  assert.deepEqual([of(r, a).status, of(r, a).targetIls, of(r, a).targetPct, of(r, b).status], ['unknown', 300000, null, 'none']);
});

test('cash below zero is shown as it is', () => {
  const r = P.compare(P.emptyPlan(), calc(prices, { ...log, transactions: log.transactions.filter(t => t.type !== 'fx').map(t => (t.type === 'deposit' ? { ...t, amount: 3000 } : t)) })), cash = of(r, P.CASH);
  assert.equal(cash.value, -100000); assert.ok(cash.weight < 0); assert.equal(cash.negative, true);
});
test('a cap shared by a few sectors looks at them together', () => {
  let { plan, ids: [a, b] } = planned(['א', 15], ['ב', 25]);
  plan = { ...P.assign(P.assign(plan, { symbol: 'AAA' }, a), { symbol: 'BBB' }, b), caps: [{ id: 'c', name: 'AI', limit: 42, sectorIds: [a, b] }] };
  const now = P.compare(plan, calc()).caps[0];
  near(now.weight, 40); near(now.target, 40); assert.equal(now.over, false);
  const after = P.afterBuy(plan, calc(), { symbol: 'AAA', market: 'TASE', qty: 5, price: 100 });
  near(after.weight, 25); near(after.targetLeft, -10); near(after.caps[0].weight, 45);
});
test('a buy in dollars, the room up to the cap, and a paper with no sector', () => {
  let { plan, ids: [b] } = planned(['ב', 40]);
  plan = P.patchPaper(P.assign(plan, { symbol: 'BBB' }, b), 'BBB', { cap: 25 });
  const r = P.afterBuy(plan, calc(), { symbol: 'bbb', market: 'US', qty: 1, price: 50 });
  near(r.paper, 22); near(r.capLeft, 3); near(r.targetLeft, 18);
  assert.deepEqual(P.capRoom(plan, calc(), 'BBB'), { cap: 25, held: 200000, most: 250000, room: 50000 });
  assert.equal(P.capRoom(P.patchPaper(plan, 'BBB', { cap: 5 }), calc(), 'BBB').room, 0);
  assert.equal(P.capRoom(plan, calc(), 'AAA'), null);
  assert.equal(P.afterBuy(plan, calc(), { symbol: 'ZZZ', market: 'US', qty: 1, price: 50 }).sector, null);
  assert.equal(P.afterBuy(plan, calc(), { symbol: 'ZZZ', market: 'US', qty: 0, price: 50 }), null);
});
test('from today, from a template, and a copy that leaves the active plan alone', () => {
  const now = P.planFromHoldings(calc(), 'היום');
  assert.deepEqual(now.sectors.map(s => [s.name, s.target.value]), [['בריאות', 20], ['מזומן', 60]]);
  assert.equal(now.papers.find(p => p.symbol === 'BBB').sectorId, null);
  const t = P.templatePlan('ת');
  assert.equal(t.sectors.length, 9); assert.ok(t.sectors.every(s => s.target === null)); assert.equal(t.sectors.at(-1).id, P.CASH);
  let state = P.addPlan(P.normalize(null), now); const copy = P.copyPlan(state, now.id);
  state = P.changePlan(copy.state, copy.id, p => P.patchSector(p, P.CASH, { target: null }));
  assert.equal(P.activePlan(state).id, now.id); near(P.activePlan(state).sectors.at(-1).target.value, 60);
  assert.equal(P.removePlan(state, now.id).activeId, copy.id);
});
test('damaged data is read safely, and a later version is not touched', () => {
  for (const bad of [null, 5, 'x', [], {}, { plans: 7 }, { plans: [null, 3] }]) assert.deepEqual(P.normalize(bad).plans, []);
  const s = P.normalize({ activeId: 'nope', plans: [{ sectors: [null, { name: 5 }, { id: 'a', name: 'א', target: { value: 'NaN' }, color: 99, icon: '__proto__' }, { id: 'a' }], papers: [{ symbol: 'x', sectorId: 'gone', cap: -4 }, { symbol: 'X' }, {}], caps: 'no', defaults: [] }] }), plan = s.plans[0];
  assert.equal(s.activeId, plan.id); assert.equal(new Set(plan.sectors.map(x => x.id)).size, 4);
  assert.deepEqual([plan.papers.length, plan.papers[0].sectorId, plan.papers[0].cap], [1, null, null]);
  P.compare(plan, calc());
  assert.deepEqual(P.normalize(s), s);
  assert.equal(P.isNewer({ version: 2 }), true); assert.equal(P.isNewer(s), false);
});
test('the backup carries the plans, and a file without them leaves those that are here', () => {
  const portfolioPlans = P.addPlan(P.normalize(null), P.templatePlan('ת')), store = { version: 1, values: {}, portfolioPlans };
  for (const text of [siteBackupText(store), backupText(store)]) assert.deepEqual(mergeRestore({ version: 1, values: {} }, parseBackup(text)).portfolioPlans, portfolioPlans);
  const old = parseBackup(siteBackupText({ version: 1, values: {}, portfolio: { transactions: [] } }));
  assert.deepEqual(mergeRestore(store, old).portfolioPlans, portfolioPlans);
  assert.deepEqual(mergeRestore(store, { ...old, portfolioPlans: 'x' }).portfolioPlans, portfolioPlans);
  assert.deepEqual(mergeRestore(store, { portfolio: {} }).portfolioPlans, portfolioPlans);
});
test('every icon is drawn, and is found in Hebrew and in English', () => {
  for (const [id, words] of Object.entries(SECTOR_ICONS)) { assert.ok(icon(id), id); assert.match(words, /[א-ת]/); assert.match(words, /[a-z]/); }
  for (const [name, id] of [['ביוטק', 'dna'], ['AI', 'brain'], ['נדל״ן', 'building-2'], ['ענן ודאטה', 'cloud'], ['Banks', 'landmark'], ['קשקוש', '']]) assert.equal(suggestIcon(name), id, name);
  assert.ok(findIcons('nuc').includes('atom')); assert.ok(findIcons('שבב').includes('cpu')); assert.equal(findIcons('').length, Object.keys(SECTOR_ICONS).length);
});

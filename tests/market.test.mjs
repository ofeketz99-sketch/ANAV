// Live prices, the search of papers, and the daily prices of the past. No network: every source is a made-up answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MarketData as M } from '../js/market-data.js';
import { handle, resetSearchCache } from '../netlify/functions/market.mjs';
import { createHistory, needsOf } from '../js/history.js';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
import { mergePapers, paperOf } from '../js/ticker.js';

const at = s => Date.parse(s);
const quote = iso => ({ price: 10, source: 'yahoo', fetchedAt: iso });

test('a stock is asked for again every minute in trading hours, and rests when the market is closed', () => {
  const open = at('2026-12-22T16:00:00Z');             // Tuesday 11:00 in New York
  assert.equal(M.isOpen('US', open), true);
  assert.equal(M.needsRefresh(quote('2026-12-22T15:59:50Z'), 'stock', open, 'US'), false);
  assert.equal(M.needsRefresh(quote('2026-12-22T15:58:00Z'), 'stock', open, 'US'), true);
  const saturday = at('2026-12-26T16:00:00Z');
  assert.equal(M.isOpen('US', saturday), false);
  assert.equal(M.needsRefresh(quote('2026-12-26T14:00:00Z'), 'stock', saturday, 'US'), false);
  assert.equal(M.needsRefresh({ price: 10, source: 'manual' }, 'stock', saturday, 'US'), true, 'a typed price gives way to a market price');
});
test('daily prices are merged by date, and a range is covered only when it was fetched and is fresh', () => {
  assert.deepEqual(M.mergeBars([['2026-01-02', 1], ['2026-01-05', 2]], [['2026-01-05', 3], ['2026-01-06', 4]]), [['2026-01-02', 1], ['2026-01-05', 3], ['2026-01-06', 4]]);
  const now = at('2026-12-22T12:00:00Z'), e = { from: '2026-01-01', to: '2026-12-22', fetchedAt: '2026-12-22T09:00:00Z' };
  assert.equal(M.covers(e, '2026-02-01', '2026-12-22', '2026-12-22', now), true);
  assert.equal(M.covers(e, '2025-12-01', '2026-12-22', '2026-12-22', now), false);
  assert.equal(M.covers({ ...e, fetchedAt: '2026-12-21T09:00:00Z' }, '2026-02-01', '2026-12-22', '2026-12-22', now), false);
});
test('the site function finds papers by name, in the US and in Tel Aviv, and leaves the rest out', async () => {
  resetSearchCache();
  const answer = { quotes: [{ symbol: 'TEVA', shortname: 'Teva Pharmaceutical', exchange: 'NYQ', exchDisp: 'NYSE', quoteType: 'EQUITY' }, { symbol: 'TEVA.TA', shortname: 'TEVA', exchange: 'TLV', exchDisp: 'Tel Aviv', quoteType: 'EQUITY' }, { symbol: 'TEV.DE', shortname: 'Teva', exchange: 'GER', quoteType: 'EQUITY' }] };
  const res = await handle(new Request('https://x.test/api/market?search=teva'), {}, async () => new Response(JSON.stringify(answer), { headers: { 'content-type': 'application/json' } }));
  const { results } = await res.json();
  assert.deepEqual(results.map(r => r.symbol + ' ' + r.market), ['TEVA US', 'TEVA TASE']);
});
test('a known paper comes before a found one, and is not listed twice', () => {
  const known = [{ symbol: 'NVDA', market: 'US', name: 'NVIDIA' }], found = [{ symbol: 'NVDA', market: 'US', name: 'NVIDIA Corp' }, { symbol: 'NVDX', market: 'US', name: 'x' }];
  const list = mergePapers(known, found);
  assert.deepEqual(list.map(x => x.symbol), ['NVDA', 'NVDX']);
  assert.equal(paperOf('nvda', list)?.symbol, 'NVDA');
});

const book = E.normalize({ transactions: [{ id: 'a', type: 'buy', date: '2026-03-02', symbol: 'AAA', qty: 1, price: 10, fee: 0 }, { id: 'b', type: 'buy', date: '2026-03-02', symbol: 'BAD', qty: 1, price: 10, fee: 0 }], instruments: { AAA: { symbol: 'AAA', market: 'US', currency: 'USD' }, BAD: { symbol: 'BAD', market: 'US', currency: 'USD' } } });
const trades = () => E.compute(book, { quotes: {}, fx: {} }, {}).trades;
test('past prices are loaded for what the trades need, kept, and not asked for twice', async () => {
  const kept = new Map(), asked = [], storage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  const market = { ...M, providers: { fxHistory: async () => ({ '2026-03-02': 3.6 }) }, fetchHistory: async s => { asked.push(s); if (s === 'BAD') { const e = Error('אין נתונים'); e.status = 422; throw e; } return { bars: [['2026-03-02', 10, 11, 9, 10]], source: 'yahoo' }; } };
  const h = createHistory({ state: () => book, trades, changed: () => {}, storage, market });
  assert.deepEqual(Object.keys(needsOf(trades(), E.todayIso(), 63)).sort(), ['AAA', 'BAD']);
  await h.load();
  assert.deepEqual(asked.sort(), ['AAA', 'BAD']);
  assert.equal(h.bars.AAA.bars.length, 1);
  assert.equal(h.bars.USDILS.bars[0][4], 3.6);
  assert.ok(h.bars.BAD.error);
  assert.equal(h.status.running, false);
  await h.load();
  assert.equal(asked.length, 2, 'the paper with an error rests for a day');
  assert.equal(createHistory({ state: () => book, trades, changed: () => {}, storage, market }).bars.AAA.bars.length, 1);
});
test('without a network the message says so and the next try asks again', async () => {
  let n = 0;
  const h = createHistory({ state: () => book, trades, changed: () => {}, storage: null, market: { ...M, providers: { fxHistory: async () => { throw TypeError('x'); } }, fetchHistory: async () => { n++; throw TypeError('Failed to fetch'); } } });
  await h.load();
  assert.match(h.status.message, /אפשר לנסות שוב/);
  await h.load();
  assert.equal(n, 4);
});

// Server-side market quotes for A.NAV (Netlify Function, served at /api/market).
// The provider key lives only in the Netlify environment variable TWELVEDATA_API_KEY; it is never sent to the browser.
// GET /api/market?ping=1            → { ok, provider }  (v136: without a key the provider is 'yahoo', quotes only)
// GET /api/market?symbols=AAPL,TEVA:TASE → { provider, quotes:[{symbol, price, previousClose, asOf, currency, source}], errors:[…] }
//   Without the key the quotes and the daily history come from Yahoo's public chart data (some exchanges are delayed).
// GET /api/market?history=AAPL&start=2026-01-01&end=2026-02-01 → { provider, currency, bars:[[date, open, high, low, close], …] }
// GET /api/market?search=teva       → { results:[{ symbol, market, name, exchange, kind }] }  (US, Tel Aviv, and the coins the site has prices for)
// GET /api/market?strip=1           → { fng, spx, usdils, at }  (header strip; no key needed, each part may be null)
// GET /api/market?profile=DLO[&kind=crypto] → { symbol, name, exchange, logo }  (v138: logo is a data: URL or null)
// GET /api/market?events=320193&start=2020-01-01&end=2020-03-01 → { events:[{ date, after, items }] }  (a company's 8-K reports at the
//   SEC, by its number there; after: it came once the day's trading was over)
import { PAPERS } from '../../js/training-papers.js';   // the SEC's numbers of the big companies, so that most papers need no list from there
const PROVIDER = 'twelvedata';
const TTL_MS = 60_000;          // one quote per symbol per minute at most, shared by all visitors of this function instance
const MAX_SYMBOLS = 30;
const SYMBOL = /^[A-Z0-9.\-]{1,12}(:TASE)?$/;
const cache = new Map();        // symbol → { at, quote }

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': status === 200 ? 'public, max-age=60' : 'no-store', ...extra }
});

// Twelve Data quote → common shape. Tel Aviv prices arrive in agorot (currency "ILA") and are converted to shekels.
export function normalize(symbol, q) {
  if (!q || q.status === 'error' || q.code) return { error: { symbol, message: String(q?.message || 'no data') } };
  let price = Number(q.close), prev = Number(q.previous_close), currency = q.currency || null;
  if (currency === 'ILA') { price /= 100; prev /= 100; currency = 'ILS'; }
  if (!(price > 0)) return { error: { symbol, message: 'no price' } };
  const asOf = Number.isFinite(Number(q.last_quote_at)) ? new Date(Number(q.last_quote_at) * 1000).toISOString()
    : Number.isFinite(Number(q.timestamp)) ? new Date(Number(q.timestamp) * 1000).toISOString() : (q.datetime || null);
  return { quote: { symbol, price, previousClose: prev > 0 ? prev : null, asOf, currency, source: PROVIDER, marketOpen: q.is_market_open ?? null } };
}

async function fetchQuotes(symbols, key, fetchFn) {
  const out = [], errors = [];
  const us = symbols.filter(s => !s.endsWith(':TASE')), tase = symbols.filter(s => s.endsWith(':TASE'));
  const call = async params => {
    const r = await fetchFn('https://api.twelvedata.com/quote?' + new URLSearchParams({ ...params, apikey: key }));
    if (!r.ok) throw new Error('provider HTTP ' + r.status);
    return r.json();
  };
  if (us.length) {
    const j = await call({ symbol: us.join(',') });
    // One symbol returns the quote itself; several return an object keyed by symbol.
    const bySymbol = us.length === 1 ? { [us[0]]: j } : j;
    for (const s of us) { const n = normalize(s, bySymbol[s]); n.quote ? out.push(n.quote) : errors.push(n.error); }
  }
  for (const s of tase) {
    const base = s.slice(0, -5);
    const n = normalize(s, await call({ symbol: base, exchange: 'TASE' }));
    n.quote ? out.push(n.quote) : errors.push(n.error);
  }
  return { out, errors };
}

// Daily bars for trade analysis: [[date, open, high, low, close], …] oldest first. Tel Aviv bars converted from agorot.
const HISTORY_TTL_MS = 6 * 3600_000;
const historyCache = new Map();   // "SYMBOL|start|end" → { at, body }
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export function normalizeSeries(j) {
  if (!j || j.status === 'error' || j.code) return { error: String(j?.message || 'no data'), code: j?.code || null };
  const agorot = j.meta?.currency === 'ILA';
  const k = agorot ? 0.01 : 1;
  const bars = (j.values || []).map(v => [String(v.datetime).slice(0, 10), +v.open * k, +v.high * k, +v.low * k, +v.close * k])
    .filter(b => DATE.test(b[0]) && b.slice(1).every(x => Number.isFinite(x) && x > 0))
    .sort((a, b) => a[0] < b[0] ? -1 : 1);
  return { bars, currency: agorot ? 'ILS' : (j.meta?.currency || null) };
}
async function history(url, key, fetchFn, now) {
  const symbol = (url.searchParams.get('history') || '').trim().toUpperCase();
  const start = url.searchParams.get('start') || '', end = url.searchParams.get('end') || '';
  if (!SYMBOL.test(symbol) || !DATE.test(start) || !DATE.test(end) || start > end) return json({ error: 'bad-request' }, 400);
  const ck = symbol + '|' + start + '|' + end, c = historyCache.get(ck);
  if (c && now - c.at < HISTORY_TTL_MS) return json(c.body, 200, { 'cache-control': 'public, max-age=3600' });
  if (!key) {
    const n = await yahooHistory(symbol, start, end, fetchFn);
    if (n.error) return json({ symbol, provider: 'yahoo', bars: [], error: n.error }, 200, { 'cache-control': 'no-store' });
    const body = { symbol, provider: 'yahoo', currency: n.currency, adjusted: 'splits', bars: n.bars };
    historyCache.set(ck, { at: now, body });
    return json(body, 200, { 'cache-control': 'public, max-age=3600' });
  }
  const tase = symbol.endsWith(':TASE');
  const params = { symbol: tase ? symbol.slice(0, -5) : symbol, interval: '1day', start_date: start, end_date: end, order: 'ASC', outputsize: '5000', apikey: key };
  if (tase) params.exchange = 'TASE';
  const r = await fetchFn('https://api.twelvedata.com/time_series?' + new URLSearchParams(params));
  const j = await r.json().catch(() => null);
  if (r.status === 429 || j?.code === 429) return json({ error: 'rate-limit', retryAfter: 60 }, 429, { 'retry-after': '60' });
  const n = normalizeSeries(j);
  if (n.error) return json({ symbol, provider: PROVIDER, bars: [], error: n.error }, 200, { 'cache-control': 'no-store' });
  const body = { symbol, provider: PROVIDER, currency: n.currency, adjusted: 'provider-default', bars: n.bars };
  historyCache.set(ck, { at: now, body });
  return json(body, 200, { 'cache-control': 'public, max-age=3600' });
}

// Header strip (v073): S&P 500, USD/ILS and CNN Fear & Greed, fetched here so the browser never goes through public CORS proxies.
// Works without the provider key: USD/ILS then comes from Yahoo instead of Twelve Data. Each part fails on its own (null).
const STRIP_TTL_MS = 5 * 60_000;
let stripCache = null;            // { at, body }
const PAGE_HEADERS = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', accept: 'application/json' };
const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
async function getJsonFrom(fetchFn, url, headers) {
  const r = await fetchFn(url, headers ? { headers } : undefined);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
export function normalizeFng(j) {
  const score = Number(j?.fear_and_greed?.score);
  if (!Number.isFinite(score)) return null;
  const history = (j?.fear_and_greed_historical?.data || []).slice(-30).map(d => Number(d.y)).filter(Number.isFinite);
  if (history.length) history[history.length - 1] = score; else history.push(score);
  const rating = String(j.fear_and_greed.rating || '').replace(/_/g, ' ').toUpperCase();
  const sp = (j?.market_momentum_sp500?.data || []).map(d => Number(d.y)).filter(Number.isFinite);
  return { score, rating: rating && rating !== 'UNDEFINED' ? rating : null, history, spx: sp.length > 1 ? { price: sp[sp.length - 1], previousClose: sp[sp.length - 2], source: 'cnn' } : null };
}
export function normalizeYahoo(j) {
  const m = j?.chart?.result?.[0]?.meta, price = num(m?.regularMarketPrice), prev = num(m?.chartPreviousClose ?? m?.previousClose);
  if (!price) return null;
  return { price, previousClose: prev, asOf: Number.isFinite(m.regularMarketTime) ? new Date(m.regularMarketTime * 1000).toISOString() : null, source: 'yahoo' };
}
// v136: stock quotes without the key. TEVA:TASE is TEVA.TA there and is priced in agorot (ILA), like Twelve Data; BRK.B is BRK-B.
export const yahooSymbol = s => s.endsWith(':TASE') ? s.slice(0, -5).replace(/\./g, '-') + '.TA' : s.replace(/\./g, '-');
export function normalizeYahooQuote(symbol, j) {
  const m = j?.chart?.result?.[0]?.meta;
  let price = num(m?.regularMarketPrice), prev = num(m?.chartPreviousClose ?? m?.previousClose), currency = m?.currency || null;
  if (!price) return { error: { symbol, message: String(j?.chart?.error?.description || 'no price') } };
  if (currency === 'ILA') { price /= 100; prev = prev ? prev / 100 : null; currency = 'ILS'; }
  return { quote: { symbol, price, previousClose: prev, asOf: Number.isFinite(m.regularMarketTime) ? new Date(m.regularMarketTime * 1000).toISOString() : null, currency, source: 'yahoo' } };
}
// Daily bars from Yahoo's chart: corrected for splits, not for dividends. A day's date is the exchange's own.
export function normalizeYahooSeries(j) {
  const r = j?.chart?.result?.[0], q = r?.indicators?.quote?.[0];
  if (!r) return { error: String(j?.chart?.error?.description || 'no data') };
  const agorot = r.meta?.currency === 'ILA', k = agorot ? 0.01 : 1, shift = Number(r.meta?.gmtoffset) || 0;
  const days = new Map();
  (r.timestamp || []).forEach((t, i) => {
    const bar = [q?.open?.[i], q?.high?.[i], q?.low?.[i], q?.close?.[i]];
    if (bar.every(x => Number.isFinite(x) && x > 0)) days.set(new Date((t + shift) * 1000).toISOString().slice(0, 10), bar.map(x => Number((x * k).toPrecision(9))));
  });
  return { bars: [...days].map(([d, b]) => [d, ...b]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), currency: agorot ? 'ILS' : r.meta?.currency || null };
}
async function yahooHistory(symbol, start, end, fetchFn) {
  const sec = (d, add = 0) => Math.floor(Date.parse(d + 'T00:00:00Z') / 1000) + add;
  const r = await fetchFn('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(yahooSymbol(symbol)) + '?' + new URLSearchParams({ period1: sec(start), period2: sec(end, 86_400), interval: '1d' }), { headers: PAGE_HEADERS });
  const j = await r.json().catch(() => null);
  if (!r.ok && !j?.chart) throw new Error('provider HTTP ' + r.status);
  const n = normalizeYahooSeries(j);
  return n.error ? n : { ...n, bars: n.bars.filter(b => b[0] >= start && b[0] <= end) };
}

// Which paper is it: by symbol or by company name. Only what the site can price is returned.
const US_EXCHANGES = new Set(['NYQ', 'NMS', 'NGM', 'NCM', 'ASE', 'PCX', 'BTS', 'PNK', 'OQB', 'OQX', 'OEM', 'NYS', 'NAS']);
const COINS = /^(BTC|ETH|SOL|XRP|ADA|DOGE|LTC|AVAX|LINK|DOT)-USD$/;
const SEARCH_KIND = { EQUITY: 'stock', ETF: 'etf', MUTUALFUND: 'fund', CRYPTOCURRENCY: 'crypto' };
export function normalizeSearch(j) {
  const out = [], seen = new Set();
  for (const q of j?.quotes || []) {
    const kind = SEARCH_KIND[q?.quoteType], raw = String(q?.symbol || '').toUpperCase();
    if (!kind) continue;
    let symbol, market;
    if (kind === 'crypto') { if (!COINS.test(raw)) continue; symbol = raw.slice(0, -4); market = 'CRYPTO'; }
    else if (q.exchange === 'TLV' && raw.endsWith('.TA')) { symbol = raw.slice(0, -3).replace(/-/g, '.'); market = 'TASE'; }
    else if (US_EXCHANGES.has(q.exchange)) { symbol = raw.replace(/-/g, '.'); market = 'US'; }
    else continue;
    if (!SYMBOL.test(symbol) || seen.has(symbol + market)) continue;
    seen.add(symbol + market);
    out.push({ symbol, market, name: String(q.longname || q.shortname || '').trim().replace(kind === 'crypto' ? / USD$/ : /$^/, '').slice(0, 80), exchange: market === 'CRYPTO' ? '' : String(q.exchDisp || '').slice(0, 40), kind });
  }
  return out;
}
const SEARCH_TTL_MS = 3600_000, searches = new Map();
async function search(url, fetchFn, now) {
  const q = (url.searchParams.get('search') || '').trim().toLowerCase().slice(0, 40);
  if (!q || /[^\x20-\x7e]/.test(q)) return json({ results: [] });   // the source knows names in English only
  const c = searches.get(q);
  if (c && now - c.at < SEARCH_TTL_MS) return json(c.body, 200, { 'cache-control': 'public, max-age=3600' });
  try {
    const j = await getJsonFrom(fetchFn, 'https://query1.finance.yahoo.com/v1/finance/search?' + new URLSearchParams({ q, quotesCount: '20', newsCount: '0' }), PAGE_HEADERS);
    const body = { results: normalizeSearch(j).slice(0, 10) };
    if (searches.size > 500) searches.clear();
    searches.set(q, { at: now, body });
    return json(body, 200, { 'cache-control': 'public, max-age=3600' });
  } catch (e) { return json({ error: 'provider', message: String(e.message || e) }, 502); }
}
export function resetSearchCache() { searches.clear(); historyCache.clear(); }
async function yahooQuotes(symbols, fetchFn) {
  const out = [], errors = [];
  await Promise.all(symbols.map(async s => {
    try {
      const r = await fetchFn('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(yahooSymbol(s)) + '?range=1d&interval=1d', { headers: PAGE_HEADERS });
      // An unknown symbol answers 404 with a chart.error; that is "no price", not a failure of the provider.
      const j = await r.json().catch(() => null);
      if (!r.ok && !j?.chart) throw new Error('provider HTTP ' + r.status);
      const n = normalizeYahooQuote(s, j);
      n.quote ? out.push(n.quote) : errors.push(n.error);
    } catch (e) { errors.push({ symbol: s, message: String(e.message || e) }); }
  }));
  return { out, errors };
}
const yahoo = (fetchFn, sym) => getJsonFrom(fetchFn, 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=1d&interval=1d', PAGE_HEADERS).then(normalizeYahoo);
async function usdIls(fetchFn, key) {
  if (key) {
    try {
      const n = normalize('USD/ILS', await getJsonFrom(fetchFn, 'https://api.twelvedata.com/quote?' + new URLSearchParams({ symbol: 'USD/ILS', apikey: key })));
      if (n.quote) return { price: n.quote.price, previousClose: n.quote.previousClose, asOf: n.quote.asOf, source: PROVIDER };
    } catch (e) { /* fall through to Yahoo */ }
  }
  return yahoo(fetchFn, 'ILS=X');
}
async function strip(key, fetchFn, now) {
  if (stripCache && now - stripCache.at < STRIP_TTL_MS) return json(stripCache.body, 200, { 'cache-control': 'public, max-age=120' });
  const settle = p => p.then(v => v || null, () => null);
  const [fng, spx, fx] = await Promise.all([
    settle(getJsonFrom(fetchFn, 'https://production.dataviz.cnn.io/index/fearandgreed/graphdata', PAGE_HEADERS).then(normalizeFng)),
    settle(yahoo(fetchFn, '^GSPC')),
    settle(usdIls(fetchFn, key))
  ]);
  const body = { fng, spx: spx || fng?.spx || null, usdils: fx, at: new Date(now).toISOString() };
  if (fng || spx || fx) stripCache = { at: now, body };
  return json(body, 200, { 'cache-control': fng && body.spx && fx ? 'public, max-age=120' : 'no-store' });
}
export function resetStripCache() { stripCache = null; }

// v138: who a symbol is, for the head of the position calculator: the company's name and exchange (Yahoo's chart meta) and its
// logo (financialmodelingprep's public images, no key). The logo comes back inside the JSON as a data: URL, because the site's
// CSP allows images only from itself and data:. Each part may be null; a day per symbol in this instance's memory.
const PROFILE_TTL_MS = 86_400_000, LOGO_MAX = 200_000;
const profiles = new Map();
export const logoSymbol = (s, crypto) => crypto ? s.replace(/[-/]?USDT?$/, '') + 'USD' : s.endsWith(':TASE') ? s.slice(0, -5) + '.TA' : s.replace(/\./g, '-');
export function normalizeProfile(symbol, j, crypto = false) {
  const m = j?.chart?.result?.[0]?.meta;
  if (!m) return { symbol, name: null, exchange: null };
  const name = String(m.longName || m.shortName || '').trim().replace(crypto ? / USD$/ : /$^/, '') || null;
  return { symbol, name, exchange: crypto ? null : String(m.fullExchangeName || m.exchangeName || '').trim() || null };
}
async function logo(fetchFn, sym) {
  try {
    const r = await fetchFn('https://financialmodelingprep.com/image-stock/' + encodeURIComponent(sym) + '.png');
    const type = (r.headers.get('content-type') || '').split(';')[0].trim();
    if (!r.ok || !/^image\/(png|jpeg|webp|gif)$/.test(type)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > 64 && buf.length <= LOGO_MAX ? 'data:' + type + ';base64,' + buf.toString('base64') : null;
  } catch (e) { return null; }
}
async function profile(url, fetchFn, now) {
  const symbol = (url.searchParams.get('profile') || '').trim().toUpperCase(), crypto = url.searchParams.get('kind') === 'crypto';
  if (!SYMBOL.test(symbol)) return json({ error: 'bad-symbols', bad: [symbol] }, 400);
  const id = symbol + (crypto ? '|c' : ''), c = profiles.get(id);
  if (c && now - c.at < PROFILE_TTL_MS) return json(c.body, 200, { 'cache-control': 'public, max-age=86400' });
  const ysym = crypto ? symbol.replace(/[-/]?USDT?$/, '') + '-USD' : yahooSymbol(symbol);
  const [meta, img] = await Promise.all([
    getJsonFrom(fetchFn, 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ysym) + '?range=1d&interval=1d', PAGE_HEADERS).then(j => normalizeProfile(symbol, j, crypto), () => null),
    logo(fetchFn, logoSymbol(symbol, crypto))
  ]);
  const body = { symbol, name: meta?.name || null, exchange: meta?.exchange || null, logo: img };
  if (meta || img) profiles.set(id, { at: now, body });
  return json(body, 200, { 'cache-control': meta && img ? 'public, max-age=86400' : 'no-store' });
}
export function resetProfileCache() { profiles.clear(); }

// What a company reported, and when, from the SEC's public data. A company with many reports keeps the older ones in more files.
const events = new Map();        // the company's number → { at, list, files }
const secJson = (fetchFn, name) => getJsonFrom(fetchFn, 'https://data.sec.gov/submissions/' + name, { 'user-agent': 'market-training-app/1.0', accept: 'application/json' });
const newYork = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
export function normalizeFilings(r) {
  const out = [];
  (r?.form || []).forEach((form, i) => {
    const t = Date.parse(r.acceptanceDateTime?.[i] || '');
    if (form !== '8-K' || !DATE.test(r.filingDate?.[i] || '')) return;
    const p = Number.isFinite(t) ? Object.fromEntries(newYork.formatToParts(t).map(x => [x.type, x.value])) : null;
    out.push({ date: p ? p.year + '-' + p.month + '-' + p.day : r.filingDate[i], after: !!p && Number(p.hour) >= 16, items: String(r.items?.[i] || '').split(',').map(x => x.trim()).filter(Boolean) });
  });
  return out;
}
async function filings(url, fetchFn, now) {
  const id = url.searchParams.get('events') || '', start = url.searchParams.get('start') || '', end = url.searchParams.get('end') || '';
  if (!/^\d{1,10}$/.test(id) || !DATE.test(start) || !DATE.test(end) || start > end) return json({ error: 'bad-request' }, 400);
  try {
    let c = events.get(id);
    if (!c || now - c.at > PROFILE_TTL_MS) {
      const j = await secJson(fetchFn, 'CIK' + id.padStart(10, '0') + '.json');
      c = { at: now, list: normalizeFilings(j?.filings?.recent), files: (j?.filings?.files || []).filter(f => /^CIK\d{10}-submissions-\d{3}\.json$/.test(f?.name || '')) };
      if (events.size > 200) events.clear();
      events.set(id, c);
    }
    const older = c.files.filter(f => f.filingFrom <= end && f.filingTo >= start).slice(0, 3);
    const more = await Promise.all(older.map(f => secJson(fetchFn, f.name).then(normalizeFilings)));
    return json({ events: [...c.list, ...more.flat()].filter(e => e.date >= start && e.date <= end).sort((a, b) => (a.date < b.date ? -1 : 1)) }, 200, { 'cache-control': 'public, max-age=86400' });
  } catch (e) { return json({ error: 'provider', message: String(e.message || e) }, 502); }
}
export function resetEventsCache() { events.clear(); numbers = null; }

// GET /api/market?reports=AAPL → { symbol, reports:[{ date, after }] }: the days on which a company told its results in the last two years, from its
//   8-K reports with item 2.02 (Results of Operations). A company the SEC does not know, or one that reports as a foreign one, has an empty list.
let numbers = null;              // { at, map }: a symbol → the company's number at the SEC
// The SEC has two lists: a full one as JSON, and an old one as lines of text that misses newer companies and serves when the first does not answer.
const LISTS = ['https://www.sec.gov/files/company_tickers.json', 'https://www.sec.gov/include/ticker.txt'];
export function readNumbers(text) {
  if (String(text).trimStart().startsWith('{')) return new Map(Object.values(JSON.parse(text)).filter(c => c?.ticker && c.cik_str).map(c => [String(c.ticker).toUpperCase(), String(c.cik_str)]));
  return new Map(String(text).split('\n').map(l => l.trim().split(/\s+/)).filter(x => x.length === 2 && /^\d{1,10}$/.test(x[1])).map(([s, n]) => [s.toUpperCase(), n]));
}
async function numberOf(symbol, fetchFn, now) {
  if (!numbers || now - numbers.at > 7 * PROFILE_TTL_MS) {
    let map = null;
    for (const list of LISTS) {
      try { const r = await fetchFn(list, { headers: { 'user-agent': 'market-training-app/1.0' } }); if (r.ok) map = readNumbers(await r.text()); } catch (_) { /* the next list */ }
      if (map?.size) break;
    }
    if (map?.size) numbers = { at: now, map }; else if (!numbers) throw new Error('no list');
  }
  return numbers.map.get(symbol.replace(/\./g, '-')) || '';
}
async function reports(url, fetchFn, now) {
  const symbol = (url.searchParams.get('reports') || '').trim().toUpperCase();
  if (!SYMBOL.test(symbol)) return json({ error: 'bad-symbols', bad: [symbol] }, 400);
  const own = PAPERS.find(p => p.symbol === symbol)?.cik;
  try {
    const id = symbol.endsWith(':TASE') ? '' : own || await numberOf(symbol, fetchFn, now);
    let list = [];
    if (id) {
      const day = t => new Date(t).toISOString().slice(0, 10), ask = new URL(url);
      ask.search = '?' + new URLSearchParams({ events: String(id), start: day(now - 740 * 864e5), end: day(now + 864e5) });
      const r = await filings(ask, fetchFn, now), j = await r.json();
      if (!r.ok) return json(j, r.status);
      list = j.events.filter(e => e.items.includes('2.02')).map(({ date, after }) => ({ date, after }));
      // Two of them within a few weeks are one report and a correction, or numbers told ahead of it: the later one is the report.
      list = list.filter((e, i) => !list[i + 1] || Date.parse(list[i + 1].date) - Date.parse(e.date) > 40 * 864e5);
    }
    return json({ symbol, reports: list }, 200, { 'cache-control': 'public, max-age=43200' });
  } catch (e) { return json({ error: 'provider', message: String(e.message || e) }, 502); }
}

export async function handle(request, env = process.env, fetchFn = fetch, now = Date.now()) {
  if (request.method !== 'GET') return json({ error: 'method' }, 405, { allow: 'GET' });
  const url = new URL(request.url);
  const key = env.TWELVEDATA_API_KEY;
  if (url.searchParams.has('ping')) return json({ ok: true, provider: key ? PROVIDER : 'yahoo' }, 200, { 'cache-control': 'no-store' });
  if (url.searchParams.has('strip')) return strip(key, fetchFn, now);
  if (url.searchParams.has('profile')) return profile(url, fetchFn, now);
  if (url.searchParams.has('search')) return search(url, fetchFn, now);
  if (url.searchParams.has('reports')) return reports(url, fetchFn, now);
  if (url.searchParams.has('events')) return filings(url, fetchFn, now);
  if (url.searchParams.has('history')) {
    try { return await history(url, key, fetchFn, now); }
    catch (e) { return json({ error: 'provider', message: String(e.message || e) }, 502); }
  }
  const symbols = [...new Set((url.searchParams.get('symbols') || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean))];
  const bad = symbols.filter(s => !SYMBOL.test(s));
  if (!symbols.length || bad.length || symbols.length > MAX_SYMBOLS) return json({ error: 'bad-symbols', bad }, 400);
  const quotes = [], need = [];
  for (const s of symbols) { const c = cache.get(s); if (c && now - c.at < TTL_MS) quotes.push(c.quote); else need.push(s); }
  let errors = [];
  if (need.length) {
    try {
      const r = key ? await fetchQuotes(need, key, fetchFn) : await yahooQuotes(need, fetchFn);
      for (const q of r.out) { cache.set(q.symbol, { at: now, quote: q }); quotes.push(q); }
      errors = r.errors;
    } catch (e) {
      // Provider down: return what the cache has (marked by asOf) and say so, never invent a price.
      for (const s of need) { const c = cache.get(s); if (c) quotes.push(c.quote); else errors.push({ symbol: s, message: String(e.message || e) }); }
    }
  }
  return json({ provider: key ? PROVIDER : 'yahoo', quotes, errors });
}

export default (request) => handle(request);
export const config = { path: '/api/market' };

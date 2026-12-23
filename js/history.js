// Daily prices of every paper that was ever traded, and of the dollar: for the analysis of trades and for the value of the
// portfolio day by day. They are kept in this browser under a key of their own (the old site's anav.history.v1), not in the
// saved state: they are large, and can always be fetched again.
import { MarketData } from './market-data.js';
import { TradeAnalysis } from './trade-analysis.js';
import { DailyPerformance } from './daily-performance.js';
import { PortfolioEngine as E } from './portfolio-engine.js';

export const HISTORY_KEY = 'anav.history.v1';
const AT_ONCE = 3;   // papers asked for together

/** What the trades need: symbol → { from, to }. */
export function needsOf(trades, today, customDays) {
  const by = {};
  for (const t of trades) {
    const w = TradeAnalysis.windowFor(t, today, customDays), x = by[t.symbol];
    by[t.symbol] = x ? { from: x.from < w.from ? x.from : w.from, to: x.to > w.to ? x.to : w.to } : w;
  }
  return by;
}

/** state: () => the normalized portfolio · trades: () => its trades · days: () => the user's own number of days · changed(): something arrived. */
export function createHistory({ state, trades, days = () => 63, changed, storage = globalThis.localStorage, market = MarketData, now = () => Date.now() }) {
  let hist = {}, cache = null;
  try { const h = JSON.parse(storage?.getItem(HISTORY_KEY) || 'null'); if (h && typeof h === 'object' && !Array.isArray(h)) hist = h; } catch (_) { /* unreadable: fetched again */ }
  const st = { running: false, done: 0, total: 0, message: '' };
  const save = () => { cache = null; try { storage?.setItem(HISTORY_KEY, JSON.stringify(hist)); } catch (_) { st.message = 'אין מקום בדפדפן לשמירת מחירי העבר, והם ייטענו שוב בפעם הבאה.'; } };
  const today = () => E.todayIso(), needs = () => needsOf(trades(), today(), days());
  const has = (s, w) => market.covers(hist[s], w.from, w.to, today(), now());
  const fxRange = () => { const t = E.ordered(state().transactions); return t.length ? { from: TradeAnalysis.addDays(t[0].date, -10), to: today() } : null; };
  // A paper the source does not know is asked again after a day, not at every visit.
  const given = s => hist[s]?.error && now() - Date.parse(hist[s].fetchedAt || 0) < 864e5;
  function missing() {
    const want = needs(), list = Object.keys(want).filter(s => !has(s, want[s]) && !given(s)), fx = fxRange();
    return { papers: list, fx: !!fx && !has('USDILS', fx) };
  }
  async function load(only) {
    if (st.running) return;
    const want = needs(), miss = missing(), list = only ? only.filter(s => want[s] && !has(s, want[s])) : miss.papers;
    if (!list.length && !(miss.fx && !only)) return;
    Object.assign(st, { running: true, done: 0, total: list.length, message: '' });
    changed();
    if (miss.fx && !only) {
      const w = fxRange();
      try {
        const h = await market.providers.fxHistory(w.from, w.to, fetch.bind(globalThis));
        hist.USDILS = { ...w, fetchedAt: new Date(now()).toISOString(), source: 'ecb', error: null, bars: market.mergeBars(hist.USDILS?.bars, Object.entries(h).map(([d, r]) => [d, r, r, r, r])) };
        save();
      } catch (_) { st.message = 'שערי הדולר של העבר לא נטענו. אפשר לנסות שוב.'; }
    }
    const ledger = state(), queue = [...list];
    async function next() {
      for (let s = queue.shift(); s; s = queue.shift()) {
        const w = want[s], e = hist[s], from = e?.bars?.length && e.from < w.from ? e.from : w.from;
        try {
          const r = await market.fetchHistory(s, E.instrumentOf(ledger, s).market, from, w.to, {});
          hist[s] = { from, to: w.to, fetchedAt: new Date(now()).toISOString(), source: r.source, error: r.error || null, bars: market.mergeBars(e?.bars, r.bars) };
        } catch (err) {
          if (err instanceof TypeError || err.rateLimit || err.status >= 500 || /fetch|network|abort/i.test(String(err.message))) st.message = 'חלק מהמחירים לא נטענו. אפשר לנסות שוב.';
          else if (err.notConfigured || err.status === 404) st.message = 'שירות מחירי המניות לא זמין כאן, ולכן אין מחירי עבר למניות.';
          else hist[s] = { ...e, from: e?.from || from, to: e?.to || w.to, fetchedAt: new Date(now()).toISOString(), error: String(err.message || err), bars: e?.bars || [] };
        }
        st.done++;
        save();
        changed();
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, next));
    st.running = false;
    changed();
  }
  // Prices are adjusted for later splits by their source, so nothing here depends on the current portfolio but the ledger.
  function daily() {
    const s = state(), key = JSON.stringify(s.transactions) + today();
    if (cache?.key !== key) cache = { key, value: DailyPerformance.compute(s, hist, { today: today() }) };
    return cache.value;
  }
  return { get bars() { return hist; }, status: st, needs, has, missing, load, daily, replace(h) { hist = h && typeof h === 'object' ? h : {}; save(); } };
}

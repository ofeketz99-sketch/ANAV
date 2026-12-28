// The live side of the position calculator: choosing a paper sets its market, its price and the dollar rate, and the entry
// follows the market until a price is typed (`live` in the calculator's values; `fxLive` for the dollar rate). A typed number
// is never replaced: one press on the price takes the market's again. Above the sliders: who the paper is and what it costs now.
import { icon } from './icons.js';
import { MarketData } from './market-data.js';
import { PositionQuote as Q } from './position-quote.js';
import { positionMarkets, positionModeOf, positionModeValue, positionPlan, positionPrice } from './position.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const roundPrice = v => Number(v >= 1 ? v.toFixed(4) : v.toPrecision(6));
const RETRY = 60e3;

/** The values after the paper's price came. fresh: another paper, so a stop or a target set as a price keeps its distance. */
export function withPrice(s, price, fresh) {
  const entry = roundPrice(price), out = { ...s, entry };
  if (fresh && s.stopBy === 'atr') return out;   // the stop follows the new paper's own movement
  if (!fresh) return out;
  const was = positionPlan(s), next = positionPlan({ ...s, entry, stopBy: 'pct', stop: was.stopPct, target: 'rr', rr: was.rr });
  if (!(next.stop > 0)) return out;
  for (const [group, id] of [['stop', 'stopPrice'], ['target', 'tpPrice']]) if (positionModeOf(s, group) === 'price') out[id] = roundPrice(positionModeValue(next, id));
  return out;
}
export const dayChange = q => (q?.price > 0 && q.previousClose > 0 ? 100 * (q.price / q.previousClose - 1) : null);

/** get: the calculator's values · put(values): saves and draws them, with no undo step · quotes: the portfolio's market
 *  past(id, bars): the paper's last days came
 *  busy: a slider or a line is being moved, or a number typed · draw: the head has something new to show */
export function createPositionLive({ get, put, quotes, busy, draw, past = () => {} }) {
  let paper = '', status = 'idle', quote = null, fx = null, fresh = false, tried = 0, running = 0;
  const who = new Map();   // "AAPL|US" → { name, exchange, logo } or null while asked
  const idOf = s => (s.symbol ? s.symbol + '|' + s.market : '');
  const kind = s => MarketData.kindOf(s.symbol, s.market);

  async function identify(s) {
    const id = idOf(s);
    if (who.has(id)) return;
    who.set(id, null);
    let body = null;
    try {
      const r = await fetch('/api/market?profile=' + encodeURIComponent(s.symbol + (s.market === 'TASE' ? ':TASE' : '')) + (kind(s) === 'crypto' ? '&kind=crypto' : ''));
      if (r.ok) body = await r.json();
    } catch (_) { /* no server: the head shows the symbol only */ }
    const logo = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(body?.logo || '') ? body.logo : '';
    who.set(id, { name: String(body?.name || ''), exchange: String(body?.exchange || ''), logo });
    if (!body) setTimeout(() => who.delete(id), RETRY);
    if (idOf(get()) === id) draw();
  }
  // The last days of the paper, for the chart, and enough before them for an average of 200 days. Once for each paper; without them the chart shows the plan alone.
  const asked = new Set();
  async function days(s) {
    const id = idOf(s);
    if (asked.has(id)) return;
    asked.add(id);
    const iso = t => new Date(t).toISOString().slice(0, 10);
    try {
      const r = await MarketData.fetchHistory(s.symbol, s.market, iso(Date.now() - 720 * 864e5), iso(Date.now()), {});
      if (r.bars.length > 5 && idOf(get()) === id) past(id, r.bars);
      else if (!r.bars.length || idOf(get()) !== id) asked.delete(id);
    } catch (_) { setTimeout(() => asked.delete(id), RETRY); }
  }
  // The number goes into the calculator only while it is the market's to set.
  function apply() {
    const s = get();
    if (idOf(s) !== paper || busy()) return;
    let next = s;
    if (s.live === true && quote?.price > 0 && roundPrice(quote.price) !== s.entry) next = withPrice(next, quote.price, fresh);
    if (s.fxLive === true && fx?.rate > 0 && Number(fx.rate.toFixed(4)) !== s.fx) next = { ...next, fx: Number(fx.rate.toFixed(4)) };
    fresh = false;
    if (next !== s) put(next); else draw();
  }
  async function load(force) {
    const s = get(), id = idOf(s), turn = ++running;
    tried = Date.now();
    const held = quotes(), mine = held.quotes?.[s.symbol], usable = q => q && !['manual', 'excel'].includes(q.source);
    const market = { quotes: quote ? { [s.symbol]: quote } : usable(mine) ? { [s.symbol]: mine } : {}, fx: fx ? { USDILS: fx } : usable(held.fx?.USDILS) ? { USDILS: held.fx.USDILS } : {} };
    let r = null;
    try { r = await MarketData.refresh({ instruments: { [s.symbol]: { market: s.market } } }, market, { symbols: [s.symbol], force }); } catch (_) { /* said by the status */ }
    if (turn !== running || idOf(get()) !== id) return;
    status = r ? Q.outcome(r.report, s.symbol, r.market.stockProvider, navigator.onLine) : 'offline';
    quote = r?.market.quotes[s.symbol] || quote;
    fx = r?.market.fx.USDILS || fx;
    apply();
  }
  /** Called when the screen is drawn and every few seconds while it is on show. */
  function tick(force = false) {
    const s = get(), id = idOf(s);
    if (id !== paper) { paper = id; quote = null; fresh = true; status = id ? 'loading' : 'idle'; running++; force = false; tried = 0; }
    if (!id) return;
    identify(s);
    days(s);
    const due = force || MarketData.needsRefresh(quote, kind(s), Date.now(), s.market);
    if (due && (force || status === 'ok' || Date.now() - tried >= RETRY)) load(force); else if (quote && status === 'ok') apply();
  }
  function head() {
    const s = get(), id = idOf(s);
    if (!id) return '';
    const w = who.get(id), q = id === paper ? quote : null, sign = positionMarkets[s.market]?.sign || '$', now = Date.now();
    const day = dayChange(q), said = Q.describe(q, kind(s), now, MarketData.SOURCES, MarketData.isStale);
    const open = MarketData.isOpen(s.market, now), waiting = !q && (status === 'loading' || id !== paper);
    const state = waiting ? 'wait' : !q ? 'miss' : s.live !== true ? 'typed' : said?.stale || !open ? 'closed' : 'on';
    const text = { wait: 'מחפש מחיר…', miss: Q.MESSAGES[status]?.(s.symbol) || Q.MESSAGES.none(s.symbol), typed: 'למחיר השוק', closed: 'מחיר סגירה', on: 'מחיר חי' }[state];
    const title = { wait: '', miss: 'לחיצה מנסה שוב', typed: 'מחיר הכניסה הוקלד ידנית ולכן לא מתעדכן. לחיצה מחזירה אותו למחיר השוק.', closed: 'המסחר סגור. מחיר הכניסה הוא המחיר האחרון, ויתעדכן כשהמסחר ייפתח.', on: 'מחיר הכניסה עוקב אחרי השוק. הקלדה של מחיר אחר עוצרת את זה.' }[state];
    const mono = esc(s.symbol.replace(/[^A-Z0-9]/g, '').slice(0, 2));
    return `<span class="paper-logo">${w?.logo ? `<img src="${w.logo}" alt="" />` : mono}</span>
      <span class="paper-name"><small dir="ltr" title="${esc([w?.name, w?.exchange].filter(Boolean).join(' · '))}">${esc(w?.name || w?.exchange || positionMarkets[s.market]?.label || '')}</small></span>
      ${q ? `<span class="paper-price"><b dir="ltr">${esc(positionPrice(q.price, sign))}</b><small>${day === null ? '' : `<b dir="ltr" class="${day > 0.005 ? 'is-gain' : day < -0.005 ? 'is-loss' : ''}" title="${kind(s) === 'crypto' ? 'השינוי ב־24 שעות' : 'השינוי מול הסגירה הקודמת'}">${day > 0 ? '+' : day < 0 ? '−' : ''}${Math.abs(day).toFixed(2)}%</b>`}${said ? ` <span>${esc(Q.when(q.asOf, now))}</span>` : ''}</small></span>` : `<small class="paper-said">${esc(text)}</small>`}
      <button type="button" class="icon-btn sq live-chip" data-live="${state}" title="${esc([text + '.', title, said?.title].filter(Boolean).join(' '))}" aria-label="${esc([text + '.', title].filter(Boolean).join(' '))}"${state === 'wait' ? ' disabled' : ''}>${icon('refresh-ccw')}<i class="live-dot" aria-hidden="true"></i></button>`;
  }
  function press() {
    const s = get();
    if (s.live !== true && quote) { put({ ...withPrice(s, quote.price, false), live: true, fxLive: true }); tick(); } else { if (!quote) status = 'loading'; draw(); load(true); }
  }
  return { tick, head, press, nameNow: () => who.get(idOf(get()))?.name || '' };
}

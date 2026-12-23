// The investments area, in the old site's six screens (ANAV-OLD 98-investments.js): log, holdings, performance, cash,
// trade analysis and boards. The entry form is a dialog, opened from the log and cash screens, as in the old site.
// All numbers come from the engine (portfolio-engine.js). This file only reads the form, shows results and saves.
import { ask, tell } from './ask.js';
import { PortfolioEngine as E } from './portfolio-engine.js';
import { OpenRisk } from './open-risk.js';
import { MarketData } from './market-data.js';
import { ExcelImport } from './excel-import.js';
import { readFile } from './file-reader.js';
import { planTrades, learnedFrom } from './trade-import.js';
import { mapForm, bindMaps } from './map-columns.js';
import { portfolioXlsx } from './portfolio-export.js';
import { signOf } from './money.js';
import { attachTicker } from './ticker.js';
import { PositionQuote } from './position-quote.js';
import { dayChange } from './position-live.js';
import { createHistory } from './history.js';
import { createAnalysis } from './analysis-view.js';
import { createBoards } from './boards-view.js';
import { PeriodFilter } from './period.js';
import { ChartData } from './chart-data.js';
import { openSheet } from './sheet.js';
import { timeChart } from './charts.js';

const $ = id => document.getElementById(id);
const fmtNum = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
const ils = minor => (minor === null || minor === undefined ? '–' : (minor < 0 ? '\u200e−' : '') + '₪' + fmtNum.format(Math.abs(Math.round(minor / 100))));
const usd = minor => (minor === null || minor === undefined ? '–' : (minor < 0 ? '\u200e−' : '') + '$' + fmt2.format(Math.abs(minor / 100)));
const pct = v => (v === null || v === undefined || !Number.isFinite(v) ? '–' : fmt2.format(v) + '%');
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const TYPE_LABEL = { buy: 'קנייה', sell: 'מכירה', deposit: 'הפקדה', withdrawal: 'משיכה', fx: 'המרת מט״ח', dividend: 'דיבידנד', fee: 'עמלה' };
export const PORT_VIEWS = ['log', 'holdings', 'performance', 'cash', 'analysis', 'boards'];
const VIEW_TITLE = { log: 'לוג השקעות', holdings: 'פילוח תיק', performance: 'ביצועים', cash: 'תנועות כספיות', analysis: 'ניתוח עסקאות', boards: 'לוחות וגרפים' };
const VIEW_SUB = {
  log: 'כל קנייה ומכירה הופכת אוטומטית לעסקה, לאחזקה ולתנועת מזומן.',
  holdings: 'מה מוחזק, בכמה נקנה, כמה שווה ואיזה חלק מהתיק.',
  performance: 'שווי החשבון לפי תאריך, והתשואה בלי הפקדות ומשיכות.',
  cash: 'הפקדות, משיכות, המרות, דיבידנדים ועמלות.',
  analysis: 'מה קרה למחיר בזמן ההחזקה, ומה קרה אחרי המכירה.',
  boards: 'הגרפים שלך על העסקאות, האחזקות והשווי. לחיצה על גרף מציגה את הרשומות שמאחוריו.',
};
// A summary card, as in the old site: a label, the value, and a short line under it.
const kpi = (label, value, note = '') => `<article class="card kpi"><span class="kpi-label">${label}</span><strong class="kpi-value">${value}</strong>${note ? `<small class="kpi-note">${note}</small>` : ''}</article>`;
const DASH = '–';
// Amounts in both currencies, the dollars first, as the old site's curStack; zero currencies are left out (unless both are zero).
const both = (o, zero = true) => {
  const parts = [];
  if (o.USD) parts.push(usd(o.USD));
  if (o.ILS) parts.push(ils(o.ILS));
  return parts.length ? parts.map(x => `<span class="amt">${x}</span>`).join(' · ') : (zero ? ils(0) : DASH);
};

// The portfolio lives in the app's store under `portfolio`, so it is kept by the same backup file.
export function createPortfolioView({ getStore, setStore, persist, getCurrency = () => 'ILS', onImport = () => {}, onHistory = () => {} }) {
  // Sums of the whole account are counted in shekels and shown in the currency chosen for the screen. What was paid or held
  // in one currency always stays in it.
  const shownIn = () => (getCurrency(view) === 'USD' && usdRate() ? 'USD' : 'ILS');
  const total = minor => (minor === null || minor === undefined || shownIn() === 'ILS' ? ils(minor) : usd(minor / usdRate()));
  const usdRate = () => { const r = Number(marketOf().fx?.USDILS?.rate); return r > 0 ? r : null; };
  // One rate for the whole site: a rate set in the settings replaces the one here, whatever its source.
  function setUsdRate(rate, source = 'manual', asOf = E.todayIso()) {
    const live = raw().market;
    save({ ...raw(), fx: { ...raw().fx, USDILS: { rate, asOf } }, ...(live?.fx?.USDILS ? { market: { ...live, fx: { ...live.fx, USDILS: { rate, asOf, source, fetchedAt: new Date().toISOString() } } } } : {}) });
  }
  const portfolio = () => E.normalize(getStore().portfolio || null);
  const raw = () => getStore().portfolio || E.defaults();
  const save = next => { setStore({ ...getStore(), portfolio: next }); persist(); };
  // Prices: a live quote from the market layer wins; a typed price is the fallback until one arrives.
  const marketOf = () => {
    const live = raw().market || {};
    const manual = Object.fromEntries(Object.entries(raw().prices || {}).map(([sym, p]) => [sym, { price: p.price, asOf: p.asOf, source: 'manual' }]));
    const quotes = { ...manual, ...(live.quotes || {}) };
    const fx = live.fx?.USDILS?.rate ? live.fx : { USDILS: { rate: raw().fx?.USDILS?.rate ?? null, source: 'manual' } };
    return { quotes, fx };
  };
  const computeNow = () => E.compute(portfolio(), marketOf(), {});
  let view = 'log';
  let logMode = 'trades';
  // The user's own choices on these screens: the period of each, where the performance comes from, and the days after a sale.
  const ui = () => getStore().investUi || {};
  const setUi = patch => { setStore({ ...getStore(), investUi: { ...ui(), ...patch } }); persist(); };
  const period = v => PeriodFilter.parse(v === 'boards' ? boards.range() : ui().periods?.[v], E.todayIso());
  const history = createHistory({ state: portfolio, trades: () => computeNow().trades, days: () => ui().customDays || 63, changed: historyCame });
  const analysis = createAnalysis({ portfolio, compute: computeNow, ui, setUi, period, history, money: m => total(m), setPortfolio: next => { save({ ...raw(), ...next }); render(); } });
  const boards = createBoards({
    get: () => getStore().dashboards, set: d => { setStore({ ...getStore(), dashboards: d }); persist(); },
    period: key => PeriodFilter.parse(key, E.todayIso()), openTrade: id => analysis.openTrade(id), hasData: () => portfolio().transactions.length > 0,
    datasets: () => ChartData.build({ pf: portfolio(), calc: computeNow(), daily: history.daily(), E }),
  });
  // Prices of the past arrive one paper at a time; the open screen follows without losing what is typed.
  let drawSoon = 0;
  function historyCame() { clearTimeout(drawSoon); drawSoon = setTimeout(() => { onHistory(); if (!typing() && ['analysis', 'performance', 'boards'].includes(view) && !$('portfolioView').hidden) render(); analysis.redraw(); }, history.status.running ? 350 : 0); }
  function setView(next) {
    if (!PORT_VIEWS.includes(next)) next = 'log';
    view = next;
    render();
    if (['analysis', 'performance', 'boards'].includes(view)) history.load();
  }
  // The period of the open screen: all, the last days, a year, a few years, or two dates.
  const PERIODIC = ['log', 'performance', 'analysis', 'boards'];
  function setPeriod(key) {
    if (view === 'boards') { boards.setRange(key); renderPeriod(); return; }
    setUi({ periods: { ...ui().periods, [view]: key } });
    render();
  }
  function renderPeriod() {
    const box = $('portPeriod');
    box.hidden = !PERIODIC.includes(view) || !portfolio().transactions.length;
    if (box.hidden) return;
    const p = period(view), years = PeriodFilter.years(portfolio(), E.todayIso()), ranges = PeriodFilter.ranges(years);
    const opt = (k, l) => `<option value="${k}"${k === p.key ? ' selected' : ''}>${l}</option>`;
    $('periodPick').innerHTML = opt('all', 'כל הזמן') + `<optgroup label="עד היום">${Object.entries(PeriodFilter.REL).map(([k, l]) => opt(k, l)).join('')}</optgroup><optgroup label="שנים">${years.map(y => opt('y' + y, y)).join('')}${ranges.map(k => opt(k, k.slice(1).replace('-', '–'))).join('')}</optgroup>${p.custom ? opt(p.key, p.label) : ''}<option value="dates">בין תאריכים…</option>`;
  }
  function askDates() {
    const p = period(view), sheet = openSheet({ title: 'בין תאריכים', html: `<form><div class="fields"><label>מתאריך<input name="from" type="date" required value="${p.all ? '' : p.from}" /></label><label>עד תאריך<input name="to" type="date" required value="${p.all || p.to > E.todayIso() ? E.todayIso() : p.to}" /></label></div><div class="form-actions"><button type="submit" class="btn-primary">הצגה</button></div></form>`, onClose: renderPeriod });
    sheet.body.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const f = e.target.elements; sheet.close(); setPeriod(`d${f.from.value}:${f.to.value}`); });
  }

  // Live prices: crypto from Coinbase, the dollar from ECB, stocks from the site function. Only what is held is asked for, and
  // only when its price is due (market-data.js). A failure keeps the old price, and that paper waits longer each time.
  const waits = new Map();   // symbol → { n, until }
  const heldNow = () => computeNow().holdings.map(h => h.symbol);
  let refreshing = false;
  async function refreshPrices(force = true) {
    if (refreshing) return;
    const state = portfolio(), now = Date.now(), before = raw().market || { quotes: {}, fx: {}, status: {} };
    const marketOfPaper = s => state.instruments[s]?.market || (MarketData.CRYPTO.test(s) ? 'CRYPTO' : 'US');
    const symbols = heldNow().filter(s => force || (!(waits.get(s)?.until > now) && MarketData.needsRefresh(before.quotes?.[s], MarketData.kindOf(s, marketOfPaper(s)), now, marketOfPaper(s))));
    const fx = force || (!(waits.get('USDILS')?.until > now) && MarketData.needsRefresh(before.fx?.USDILS, 'fx', now));
    if (!symbols.length && !fx) { if (view === 'holdings') renderLive(); return; }
    refreshing = true;
    $('refreshPrices').disabled = force;
    try {
      const { market, report } = await MarketData.refresh(state, before, { symbols, fx, force: true });
      for (const s of report.updated) waits.delete(s);
      for (const s of [...report.failed, ...report.unsupported]) { const n = Math.min(4, (waits.get(s)?.n || 0) + 1); waits.set(s, { n, until: Date.now() + 60e3 * 2 ** (n - 1) }); }
      // What was typed while the answer was on its way stays.
      const cur = raw().market || {}, got = report.updated;
      const quotes = { ...cur.quotes }, rate = got.includes('USDILS') ? { USDILS: market.fx.USDILS } : {};
      for (const s of got) if (market.quotes[s]) quotes[s] = market.quotes[s];
      if (got.length) save({ ...raw(), market: { ...cur, quotes, fx: { ...cur.fx, ...rate }, status: market.status, stockProvider: market.stockProvider ?? cur.stockProvider, lastRefresh: market.lastRefresh } });
      if (got.length && !typing()) { const was = shownPrices(before); render(); flash(was); } else if (view === 'holdings') renderLive();
      onPrices();
    } catch (err) {
      $('priceStatus').textContent = 'הרענון נכשל: ' + err.message;
    } finally { refreshing = false; $('refreshPrices').disabled = false; }
  }
  const typing = () => !!document.activeElement?.closest?.('#portfolioView input');
  const shownPrices = m => Object.fromEntries(Object.entries(m.quotes || {}).map(([s, q]) => [s, q.price]));
  // A price that moved is marked for a moment in the direction it moved.
  function flash(was) {
    if (view !== 'holdings') return;
    const now = marketOf().quotes;
    document.querySelectorAll('#holdingsBody tr[data-symbol]').forEach(tr => {
      const p = now[tr.dataset.symbol]?.price, w = was[tr.dataset.symbol];
      if (p && w && p !== w) tr.classList.add(p > w ? 'went-up' : 'went-down');
    });
  }
  // One line over the holdings: whether the prices are live, when they were checked, and what has none.
  function renderLive() {
    const state = portfolio(), quotes = marketOf().quotes, held = heldNow(), now = Date.now();
    if (!held.length) { $('priceStatus').textContent = ''; return; }
    const live = held.filter(s => quotes[s]?.fetchedAt), markets = [...new Set(held.map(s => state.instruments[s]?.market || 'US'))];
    const on = live.length && markets.some(m => MarketData.isOpen(m, now) && live.some(s => (state.instruments[s]?.market || 'US') === m));
    const at = live.map(s => quotes[s].fetchedAt).sort().pop(), closed = markets.filter(m => !MarketData.isOpen(m, now)).map(m => E.MARKETS[m].label);
    const none = held.filter(s => !(quotes[s]?.price > 0)), manual = held.filter(s => quotes[s]?.price > 0 && !quotes[s].fetchedAt);
    const parts = [live.length ? (on ? 'מתעדכן לבד' : 'מחירי סגירה') + ' · נבדק ' + PositionQuote.when(at, now) : 'אין כרגע מחירים מהשוק',
      closed.length && live.length ? 'המסחר סגור: ' + closed.join(', ') : '', manual.length ? 'מחיר ידני: ' + manual.join(', ') : '', none.length ? 'אין מחיר: ' + none.join(', ') : ''].filter(Boolean);
    $('priceStatus').innerHTML = `<i class="live-dot" data-live="${on ? 'on' : 'closed'}" aria-hidden="true"></i>${esc(parts.join(' · '))}`;
  }

  function txFromForm() {
    const f = $('txForm').elements;
    const type = f.type.value;
    const base = { id: E.uid('t'), type, date: f.date.value, note: f.note.value.trim() };
    if (type === 'buy' || type === 'sell') {
      Object.assign(base, {
        symbol: E.cleanSymbol(f.symbol.value), qty: Number(f.qty.value), price: Number(f.price.value), fee: Number(f.fee.value || 0),
      });
      const rate = Number(f.fxRate.value);
      if (f.fxRate.value && rate > 0) base.fxRate = rate;
      const stop = Number(f.stop.value);
      if (type === 'buy' && stop > 0) base.tradePlan = planTarget > 0 ? { stop, target: planTarget } : { stop };
      // The market is kept on the instrument, not on the trade.
      base.market = f.market.value;
    } else if (type === 'fx') {
      Object.assign(base, { from: f.currency.value, amount: Number(f.amount.value), rate: Number(f.rate.value) });
    } else {
      Object.assign(base, { currency: f.currency.value, amount: Number(f.amount.value) });
      if (type === 'dividend' || type === 'fee') { const sym = E.cleanSymbol(f.cashSymbol.value); if (sym) base.symbol = sym; }
    }
    return base;
  }

  function applyInstrument(state, tx) {
    if ((tx.type === 'buy' || tx.type === 'sell') && tx.market) {
      const market = tx.market, currency = E.MARKETS[market].currency;
      const known = state.instruments[tx.symbol] || {};
      const found = chosen?.symbol === tx.symbol && chosen.market === market ? chosen : {};
      state.instruments[tx.symbol] = { ...known, symbol: tx.symbol, market, currency, name: known.name || found.name || '', sector: known.sector || '', kind: known.kind || (found.kind === 'crypto' ? 'crypto' : found.kind) || '' };
    }
  }

  function showErrors(errors) {
    const list = Object.entries(errors).map(([k, v]) => `${k}: ${v}`);
    $('txErrors').textContent = list.join(' · ');
    return list.length === 0;
  }

  function saveTx() {
    const tx = txFromForm();
    const state = portfolio();
    const errors = E.validate(state, tx, marketOf(state));
    if (!showErrors(errors)) return;
    const fromPlan = planned;
    const next = { ...raw(), transactions: [...(raw().transactions || []), tx] };
    const nextState = E.normalize(next);
    applyInstrument(nextState, tx);
    // A typed instrument's market and currency are saved with the portfolio, so the engine can read them back.
    save({ ...raw(), ...nextState });
    $('txForm').reset();
    $('txErrors').textContent = '';
    $('txForm').elements.date.value = E.todayIso();
    openTx(false);
    render();
    if (fromPlan) onPlanned();
  }

  async function deleteTx(id) {
    if (!await ask('למחוק את התנועה? אי אפשר לבטל את הפעולה הזו.', { yes: 'מחיקה', danger: true })) return;
    save({ ...raw(), transactions: (raw().transactions || []).filter(t => t.id !== id) });
    render();
  }

  function setPrice(symbol, value) {
    const prices = { ...(raw().prices || {}) };
    const price = Number(value);
    if (Number.isFinite(price) && price > 0) prices[symbol] = { price, asOf: E.todayIso() };
    else delete prices[symbol];
    // The typed price shows until the market gives a newer one.
    const { [symbol]: gone, ...quotes } = raw().market?.quotes || {};
    save({ ...raw(), prices, ...(raw().market ? { market: { ...raw().market, quotes } } : {}) });
    render();
  }

  function setFx(value) {
    const rate = Number(value);
    const fx = { ...(raw().fx || {}) };
    if (Number.isFinite(rate) && rate > 0) fx.USDILS = { rate, asOf: E.todayIso() }; else delete fx.USDILS;
    const { USDILS: gone, ...others } = raw().market?.fx || {};
    save({ ...raw(), fx, ...(raw().market ? { market: { ...raw().market, fx: others } } : {}) });
    render();
  }

  // Saves a whole portfolio record: normalized, with the manual prices and rate kept alongside.
  function persistRaw(next) {
    const state = E.normalize(next);
    save({ ...next, ...state });
  }

  function addSnapshot() {
    const date = $('snapDate').value, value = Number($('snapValue').value);
    if (!E.isDate(date)) { $('snapError').textContent = 'צריך תאריך.'; return; }
    if (date > E.todayIso()) { $('snapError').textContent = 'תאריך עתידי.'; return; }
    if (!(value > 0)) { $('snapError').textContent = 'שווי חיובי בשקלים.'; return; }
    persistRaw({ ...raw(), snapshots: [...(raw().snapshots || []), { id: E.uid('s'), date, value, currency: 'ILS' }] });
    $('snapError').textContent = '';
    $('snapValue').value = '';
    render();
  }

  function deleteSnapshot(id) {
    persistRaw({ ...raw(), snapshots: (raw().snapshots || []).filter(s => s.id !== id) });
    render();
  }

  function renderPerformance(r) {
    const source = ui().perfSource || (r.performance.rows.length ? 'broker' : 'computed');
    document.querySelectorAll('[data-perf-source]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.perfSource === source)));
    $('perfBroker').hidden = source !== 'broker';
    $('perfComputed').hidden = source !== 'computed';
    if (source === 'computed') { analysis.renderComputed($('perfComputed')); return; }
    const per = period('performance'), cut = PeriodFilter.broker(r.performance.rows, per), p = per.all ? r.performance : { rows: cut.rows, twr: cut.twr };
    const money = total;
    $('perfSummary').textContent = p.rows.length
      ? `תשואה בתקופה, בלי הפקדות ומשיכות: ${pct(p.twr)} · ${p.rows.length} רישומים`
      : per.all ? 'אין עדיין רישומי שווי.' : 'אין רישומי שווי בתקופה הזו.';
    const plot = $('perfChart');
    plot.hidden = p.rows.length < 2;
    if (!plot.hidden) plot.innerHTML = timeChart({ rows: p.rows, lines: [{ key: 'value', label: 'שווי החשבון', color: 'var(--accent)' }, { key: 'netDeposits', label: 'הפקדות נטו', color: '#ea580c', dash: true }], width: plot.clientWidth, height: 260, money, label: 'שווי החשבון לאורך זמן' });
    $('perfBody').innerHTML = p.rows.slice().reverse().map(row => `<tr>
      <td>${row.date}</td><td class="num">${money(row.value)}</td><td class="num">${money(row.netDeposits)}</td>
      <td class="num">${money(row.profit)}</td><td class="num">${pct(row.daily)}</td>
      <td><button type="button" class="subtle" data-snap-delete="${row.id}">מחק</button></td></tr>`).join('')
      || '<tr><td colspan="6">אין נקודות.</td></tr>';
  }

  function renderRisk(r) {
    const risk = OpenRisk.compute(r, portfolio().settings.fees);
    const pctOf = v => (v === null || v === undefined ? '–' : pct(v));
    $('riskSummary').textContent = risk.count
      ? `סיכון פתוח בסטופים: ${total(Math.round(risk.totalIls * 100))}${risk.pct === null ? '' : ' (' + pctOf(risk.pct) + ' מהתיק)'} · ${risk.noStop.length} בלי סטופ`
      : (risk.noStop.length ? 'לאף אחזקה אין סטופ. מלאו סטופ בקנייה כדי לראות סיכון.' : 'אין אחזקות פתוחות.');
    const rows = risk.rows.map(x => `<tr><td>${esc(x.symbol)}</td><td class="num">${x.stop}</td><td class="num">${x.ref}${x.basis === 'cost' ? ' (עלות)' : ''}</td><td class="num">${total(Math.round(x.lossIls * 100))}</td><td class="num">${pctOf(risk.accountIls ? (100 * x.lossIls) / risk.accountIls : null)}</td></tr>`);
    for (const x of risk.noStop) rows.push(`<tr><td>${esc(x.symbol)}</td><td colspan="4">בלי סטופ</td></tr>`);
    $('riskBody').innerHTML = rows.join('') || '<tr><td colspan="5">–</td></tr>';
  }

  // What the holdings gained since the previous close, at today's dollar rate. Only when every held paper has both prices.
  const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt2.format(Math.abs(v)) + '%';
  function dayMove(r) {
    const m = marketOf(), rate = Number(m.fx?.USDILS?.rate);
    let sum = 0;
    for (const h of r.holdings) {
      const q = m.quotes[h.symbol];
      if (!(q?.previousClose > 0) || (h.currency === 'USD' && !(rate > 0))) return null;
      sum += h.qty * (q.price - q.previousClose) * 100 * (h.currency === 'USD' ? rate : 1);
    }
    const base = r.totalIls - sum;
    return r.holdings.length && base > 0 ? { ils: Math.round(sum), pct: (100 * sum) / base } : null;
  }
  // פילוח תיק: value, cash in each currency, profit not yet realized, and the dollar rate typed in its card (old site).
  function renderHoldingsKpis(r) {
    const unreal = { USD: 0, ILS: 0 };
    let known = true;
    for (const h of r.holdings) { if (h.unrealized === null) known = false; else unreal[h.currency] += h.unrealized; }
    const day = dayMove(r);
    const valueNote = r.totalIls !== null ? (day ? `היום <b class="${day.ils >= 0 ? 'is-gain' : 'is-loss'}"><bdi>${day.ils >= 0 ? '+' : ''}${total(day.ils)}</bdi> (<bdi dir="ltr">${signed(day.pct)}</bdi>)</b>` : 'כולל מזומן') : (r.missingPrices.length ? 'חסר מחיר: ' + r.missingPrices.map(esc).join(', ') : 'חסר שער דולר');
    const rate = raw().fx?.USDILS?.rate ?? marketOf().fx?.USDILS?.rate ?? '';
    $('portKpis').innerHTML =
      kpi('שווי תיק', r.totalIls === null ? DASH : total(r.totalIls), valueNote) +
      kpi('מזומן', both(r.cash), r.cash.USD < 0 ? 'מזומן דולרי שלילי: חסרה המרת מט״ח?' : 'נגזר מכל הפעולות') +
      kpi('רווח שטרם מומש', known ? both(unreal) : DASH, known ? 'לפי המחירים האחרונים' : 'חסרים מחירים') +
      kpi('שער דולר (USDILS)', `<input class="kpi-input" id="usdIls" type="number" min="0" step="0.0001" inputmode="decimal" value="${rate}" placeholder="3.70" aria-label="שער דולר" />`, 'שקלים לדולר');
  }
  // לוג השקעות: the old log's five cards.
  function renderLogKpis(r) {
    const s = r.summary, u = s.byCurrency.USD, i = s.byCurrency.ILS;
    $('logKpis').innerHTML =
      kpi('רווח נטו בעסקאות סגורות', both({ USD: u.net, ILS: i.net }), 'אחרי כל העמלות') +
      kpi('אחוז הצלחה', s.winRate === null ? DASH : fmtNum.format(s.winRate) + '%', s.closed ? `${(u.wins || 0) + (i.wins || 0)} מתוך ${s.closed} עסקאות סגורות ברווח` : 'אין עדיין עסקאות סגורות') +
      kpi('הצלחה לפי חלקים', s.legWinRate === null ? DASH : fmtNum.format(s.legWinRate) + '%', s.legs ? `${s.legWins} מתוך ${s.legs} מכירות ברווח` : 'אין עדיין מכירות') +
      kpi('עמלות ששולמו', both({ USD: u.fees, ILS: i.fees }, false), `${s.trades} עסקאות · ${s.symbols} ניירות`) +
      kpi('ממוצע ימי החזקה', s.avgDaysClosed === null ? DASH : s.avgDaysClosed.toFixed(1), s.open ? s.open + ' עסקאות פתוחות לא נכללות' : 'עסקאות סגורות');
  }
  // תנועות כספיות: cash in each currency, net deposits, opening capital when there is one.
  function renderCash(r) {
    const open = r.openingCapital || {};
    $('cashKpis').innerHTML =
      kpi('מזומן בשקלים', ils(r.cash.ILS), 'אחרי כל הפעולות') +
      kpi('מזומן בדולרים', usd(r.cash.USD), r.cash.USD < 0 ? 'שלילי: נרשמו קניות בלי המרת מט״ח' : 'אחרי קניות, מכירות והמרות') +
      kpi('הפקדות נטו', ils(r.netDeposits?.ILS ?? 0), 'הפקדות פחות משיכות') +
      (open.ILS || open.USD ? kpi('הון פתיחה', both(open), 'עלות אחזקות מלפני תחילת התיעוד') : '');
    const moves = (raw().transactions || []).filter(t => ['deposit', 'withdrawal', 'fx', 'dividend', 'fee'].includes(t.type));
    $('cashBody').innerHTML = ledgerRows(moves) || '<tr><td colspan="4" class="note">אין עדיין תנועות כספיות. רשום הפקדות ומשיכות כדי שהמזומן יחושב.</td></tr>';
  }

  function renderHoldings(r) {
    const quotes = marketOf().quotes, now = Date.now();
    const from = h => PositionQuote.describe(quotes[h.symbol], MarketData.kindOf(h.symbol, h.market), now, MarketData.SOURCES, MarketData.isStale);
    const today = h => { const d = dayChange(quotes[h.symbol]); return d === null ? DASH : `<span dir="ltr" class="${d > 0.005 ? 'is-gain' : d < -0.005 ? 'is-loss' : ''}">${signed(d)}</span>`; };
    const rows = r.holdings.map(h => `<tr data-symbol="${esc(h.symbol)}">
      <td><button type="button" class="link-btn" data-instrument="${esc(h.symbol)}" title="שם, סקטור וסוג"><b dir="ltr">${esc(h.symbol)}</b></button>${h.name ? `<small class="cell-note">${esc(h.name)}</small>` : ''}</td><td class="num">${fmt2.format(h.qty)}</td><td class="num">${h.avgCost === null ? '–' : (h.currency === 'USD' ? usd(h.avgCost * 100) : ils(h.avgCost * 100))}</td>
      <td class="num"><input class="price-in" data-price="${esc(h.symbol)}" type="number" min="0" step="any" value="${h.price ?? ''}" aria-label="מחיר ${esc(h.symbol)}" />${from(h) ? `<small class="cell-note" title="${esc(from(h).title)}">${esc(from(h).text)}</small>` : ''}</td>
      <td class="num">${today(h)}</td>
      <td class="num">${h.valueIls === null ? 'חסר מחיר' : total(h.valueIls)}</td>
      <td class="num">${h.unrealized === null ? '–' : (h.currency === 'USD' ? usd(h.unrealized) : ils(h.unrealized))}</td>
      <td class="num">${pct(h.weight)}</td></tr>`).join('');
    $('holdingsBody').innerHTML = rows || '<tr><td colspan="8" class="note">אין כרגע אחזקות. אחזקות מחושבות אוטומטית מהקניות והמכירות בלוג.</td></tr>';
  }

  function renderTrades(r) {
    const money = (v, cur) => (v === null || v === undefined ? DASH : cur === 'USD' ? usd(v) : ils(v));
    $('tradesBody').innerHTML = r.trades.slice().reverse().map(t => `<tr>
      <td><button type="button" class="link-btn" data-open-trade="${esc(t.id)}" title="ניתוח העסקה"><b dir="ltr">${esc(t.symbol)}</b></button>${named(t.symbol) ? `<small class="cell-note">${named(t.symbol)}</small>` : ''}</td><td>${t.startDate}</td><td>${t.endDate || DASH}</td><td>${t.status === 'closed' ? 'סגורה' : 'פתוחה'}</td>
      <td class="num">${t.days}</td><td class="num">${money(t.net, t.currency)}</td><td class="num">${pct(t.returnPct)}</td><td class="num">${money(t.fees, t.currency)}</td></tr>`).join('')
      || '<tr><td colspan="8" class="note">עדיין אין עסקאות. כל קנייה ומכירה שתרשום כאן הופכת אוטומטית לעסקה, לאחזקה ולתנועת מזומן.</td></tr>';
  }

  const fmt4 = v => Number(Number(v).toFixed(4));
  // A security in Tel Aviv may be kept by its number, which says nothing without its name.
  const named = symbol => { const n = /^\d+$/.test(symbol) && raw().instruments?.[symbol]?.name; return n ? ' ' + esc(n) : ''; };
  function ledgerRows(list) {
    return list.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).map(t => {
      const detail = t.type === 'buy' || t.type === 'sell'
        ? `${esc(t.symbol)}${named(t.symbol)} · ${t.qty} × ${fmt4(t.price)}`
        : t.type === 'fx' ? `${t.from} ${t.amount} · שער ${fmt4(t.rate)}` : `${t.currency} ${Math.abs(t.amount)}${t.symbol ? ' · ' + esc(t.symbol) : ''}`;
      return `<tr><td>${t.date}</td><td>${t.type === 'fee' && t.amount < 0 ? 'החזר' : TYPE_LABEL[t.type] || t.type}</td><td>${detail}${t.note ? ' · ' + esc(t.note) : ''}</td>
        <td><button type="button" class="subtle" data-tx-delete="${t.id}">מחק</button></td></tr>`;
    }).join('');
  }
  // Dollar trades without the rate of their day: one press fills them (a shekel result needs it).
  function renderFill() { const n = analysis.noRate().length; $('fillRates').hidden = !n; $('fillRates').textContent = `מילוי שער דולר (${n})`; }
  function renderLedger(list) {
    $('ledgerBody').innerHTML = ledgerRows(list) || '<tr><td colspan="4" class="note">עדיין אין פעולות.</td></tr>';
  }

  let txOpener = null, planTarget = 0, planned = false, chosen = null;
  // The form's own offers: the price on the trade's date and the dollar rate of that day. Nothing is filled without a press.
  let offerTurn = 0;
  const offer = (id, name, value, text) => { const b = $(id); b.hidden = !(value > 0); b.dataset.value = value || ''; b.dataset.field = name; b.textContent = text; };
  async function offerPrices() {
    const f = $('txForm').elements, turn = ++offerTurn, symbol = E.cleanSymbol(f.symbol.value), market = f.market.value, date = f.date.value, today = E.todayIso();
    offer('txPriceOffer'); offer('txFxOffer');
    if (!['buy', 'sell'].includes(f.type.value) || !E.isDate(date) || date > today) return;
    const dm = d => d.slice(8, 10) + '/' + d.slice(5, 7), back = n => new Date(Date.parse(date + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
    const jobs = [];
    if (symbol && PositionQuote.valid(symbol)) jobs.push((async () => {
      if (date === today) {
        const r = await MarketData.refresh({ instruments: { [symbol]: { market } } }, { quotes: {}, fx: {} }, { symbols: [symbol], fx: false, force: true }), q = r.market.quotes[symbol];
        if (turn === offerTurn && q) offer('txPriceOffer', 'price', Number(q.price.toPrecision(8)), `מחיר השוק ${Number(q.price.toPrecision(8))} · למילוי`);
      } else {
        const bar = (await MarketData.fetchHistory(symbol, market, back(6), date, {})).bars.pop();
        if (turn === offerTurn && bar) offer('txPriceOffer', 'price', Number(bar[4].toPrecision(8)), `סגירה ב־${dm(bar[0])}: ${Number(bar[4].toPrecision(8))} · למילוי`);
      }
    })());
    if (market !== 'TASE') jobs.push((async () => {
      const days = Object.entries(await MarketData.providers.fxHistory(back(7), date, fetch.bind(window))).sort(), last = days.pop();
      if (turn === offerTurn && last) offer('txFxOffer', 'fxRate', last[1], `שער ${dm(last[0])}: ${last[1]} · למילוי`);
    })());
    await Promise.allSettled(jobs);
  }
  // A buy planned in the position calculator: the form opens filled, over the calculator, and is saved
  // only by its own button; only then does the log come up (onPlanned).
  function openBuy(plan) {
    $('txForm').reset();
    const f = $('txForm').elements;
    openTx('buy');
    for (const k of ['symbol', 'market', 'qty', 'price', 'stop', 'fee', 'fxRate', 'note']) f[k].value = plan[k] ?? '';
    planTarget = plan.target;
    planned = true;
    chosen = null;
    $('txTitle').textContent = 'רישום הכניסה בלוג';
    offerPrices();
    (plan.symbol ? f.qty : f.symbol).focus();
  }
  // What the position calculator reads from here.
  function summary() {
    const r = computeNow(), rate = Number(marketOf().fx?.USDILS?.rate);
    return { accountIls: r.totalIls === null ? null : r.totalIls / 100, usdIls: rate > 0 ? rate : null, missingPrices: r.missingPrices || [] };
  }
  // What the ticker field suggests from: the holdings, every known paper, and the log.
  function papers() { const p = portfolio(); return { holdings: computeNow().holdings, instruments: p.instruments, transactions: p.transactions }; }
  // Every paper that was ever in the log, the held ones first.
  function symbols() {
    const held = new Set(computeNow().holdings.map(h => h.symbol)), known = portfolio().instruments;
    return Object.keys(known).map(symbol => ({ symbol, name: known[symbol].name, held: held.has(symbol) })).sort((a, b) => b.held - a.held || (a.symbol < b.symbol ? -1 : 1));
  }
  function instrument(symbol) {
    const known = symbol && portfolio().instruments[symbol];
    return known ? { market: known.market, price: Number(marketOf().quotes[symbol]?.price) || null } : {};
  }
  function openTx(type) {
    planTarget = 0;
    planned = false;
    chosen = null;
    if (type === false) { if (!$('txPanel').hidden) { $('txPanel').hidden = true; txOpener?.focus?.(); } return; }
    txOpener = document.activeElement;
    $('txTitle').textContent = 'פעולה חדשה';
    $('txType').value = type || 'buy';
    $('txForm').elements.date.value = $('txForm').elements.date.value || E.todayIso();
    $('txErrors').textContent = '';
    syncFormFields();
    offerPrices();
    $('txPanel').hidden = false;
    $('txType').focus();
  }
  function syncFormFields() {
    const type = $('txType').value;
    const trade = type === 'buy' || type === 'sell';
    const f = $('txForm').elements;
    $('txTrade').hidden = !trade;
    $('txCash').hidden = trade;
    f.cashSymbol.parentElement.hidden = type !== 'dividend' && type !== 'fee';
    f.rate.parentElement.hidden = type !== 'fx';
  }

  function render() {
    const r = computeNow();
    document.querySelectorAll('[data-shown-sign]').forEach(el => { el.textContent = signOf(shownIn()); });
    document.querySelectorAll('[data-port-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.portTab === view)));
    document.querySelectorAll('[data-port-panel]').forEach(p => { p.hidden = p.dataset.portPanel !== view; });
    $('portfolioTitle').textContent = VIEW_TITLE[view];
    $('portfolioSub').textContent = VIEW_SUB[view];
    renderPeriod();
    if (view === 'log') {
      const cut = PeriodFilter.slice(r, portfolio(), period('log'), E);
      renderLogKpis(cut);
      renderFill();
      document.querySelectorAll('[data-log-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.logMode === logMode)));
      $('logTrades').hidden = logMode !== 'trades';
      $('logActions').hidden = logMode !== 'actions';
      renderTrades(cut);
      renderLedger(cut.transactions);
    } else if (view === 'holdings') {
      renderHoldingsKpis(r);
      renderHoldings(r);
      renderLive();
      renderRisk(r);
    } else if (view === 'performance') renderPerformance(r);
    else if (view === 'cash') renderCash(r);
    else if (view === 'analysis') analysis.renderAnalysis();
    else if (view === 'boards') boards.render();
  }


  // ── Import of files (the user's workbook, or a broker's list of movements): preview first, nothing is saved until the user confirms ──
  let pending = null;   // { files, result, maps, answers, forced } while a preview is open
  const STATUS_TEXT = { new: 'חדש', dup: 'כפול', error: 'שגיאה', conflict: 'התנגשות', skip: 'לא ייובא', need: 'חסר סימול' };
  const HOW = { typed: 'נבחר כאן', file: 'כתוב בקובץ', learned: 'מייבוא קודם', log: 'לפי הלוג שלך', name: 'לפי השם', number: 'מספר הנייר', none: 'צריך להשלים' };
  async function importFiles(list) {
    const files = await Promise.all(list.map(async f => {
      try { return { name: f.name, sheets: (await readFile(await f.arrayBuffer(), f.name)).sheets }; }
      catch (err) { return { name: f.name, error: err.message || 'לא ניתן לקרוא' }; }
    }));
    if (files.every(f => f.error)) { tell('לא ניתן לייבא: ' + files.map(f => f.error).join(' · ')); return; }
    pending = { files, maps: getStore().importMaps || {}, answers: {}, forced: new Set() };
    replan();
    $('importPanel').hidden = false;
    $('importPanel').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // The whole reading is done again after every answer, so a row is never left with a status from before it.
  function replan() {
    const { files, maps, answers, forced, result: was } = pending, off = new Set((was?.sheets || []).filter(s => s.include === false).map(s => s.file + '|' + s.name));
    pending.result = planTrades(portfolio(), files, marketOf(), { maps, answers, forced, learned: raw().securityIds });
    if (off.size) { for (const s of pending.result.sheets) if (off.has(s.file + '|' + s.name)) s.include = false; ExcelImport.revalidate(portfolio(), pending.result); }
    renderImport();
  }
  // Each security of a broker's file with the ticker it was given. What is missing or taken from the name comes first.
  function securitiesForm(list) {
    if (!list.length) return '';
    const rank = { none: 0, name: 1, number: 2 }, rows = list.toSorted((a, b) => (rank[a.how] ?? 3) - (rank[b.how] ?? 3)), open = list.filter(s => !s.symbol).length, shown = $('importSheets').querySelector('.import-names')?.open ?? !!open;
    return `<details class="import-sheet import-names"${shown ? ' open' : ''}><summary><h3>סימולים של ${list.length} ניירות${open ? ` · <b class="is-loss">${open} חסרים</b>` : ''}</h3></summary>
      <p class="sub">הברוקר רושם שמות ולא סימולים. כדאי לעבור על אלה שזוהו לפי השם. נייר בתל אביב נרשם לפי המספר שלו, ומחיר חי יגיע רק אם ייכתב כאן הסימול.</p>
      <div class="table-wrap"><table class="table"><thead><tr><th>סימול</th><th>שם בקובץ</th><th>מאיפה</th><th>פעולות</th></tr></thead><tbody>${rows.map(s => `<tr><td><input dir="ltr" size="9" data-security="${esc(s.key)}" value="${esc(s.symbol)}" aria-label="סימול של ${esc(s.name)}" /></td><td>${esc(s.name)}${s.number ? `<small class="cell-note">${esc(s.number)}</small>` : ''}</td><td>${HOW[s.how]}</td><td>${s.count}</td></tr>`).join('')}</tbody></table></div></details>`;
  }
  function renderImport() {
    if (!pending) return;
    const { result } = pending;
    const html = result.sheets.map((sh, i) => {
      const c = ExcelImport.counts(sh);
      const include = sh.kind ? `<label class="import-include"><input type="checkbox" data-sheet="${i}" ${sh.include === false ? '' : 'checked'} /> לייבא את הגיליון</label>` : '';
      const summary = sh.kind
        ? `${sh.label}${sh.span ? ` (${sh.span.map(d => d.split('-').reverse().join('/')).join(' עד ')})` : ''}: ${c.new || 0} חדשות${c.need ? ` · <b class="is-loss">${c.need} מחכות לסימול</b>` : ''}${c.skip ? ` · ${c.skip} לא ייובאו` : ''} · ${c.dup || 0} כפולות · ${c.error || 0} שגיאות · ${c.conflict || 0} התנגשויות`
        : 'לא זוהה כגיליון נתונים';
      const notes = (sh.notes || []).map(n => `<li>${esc(n)}</li>`).join('');
      // What needs a look comes first; within each kind the order of the file is kept.
      const first = r => (r.status === 'error' || r.status === 'conflict' || r.choice ? 0 : r.status === 'need' ? 1 : r.note ? 2 : r.status === 'new' ? 3 : 4);
      const rows = (sh.kind === 'activity' ? sh.rows.toSorted((a, b) => first(a) - first(b)) : sh.rows || []).slice(0, 60).map(r => `<tr><td>${r.row}</td><td>${esc(STATUS_TEXT[r.status] || r.status)}</td><td>${esc([r.what, r.message, r.note].filter(Boolean).join(' · '))}${r.choice ? ` <label class="check"><input type="checkbox" data-force="${esc(r.choice)}"${pending.forced.has(r.choice) ? ' checked' : ''} /> לייבא בכל זאת</label>` : ''}</td></tr>`).join('');
      const more = (sh.rows || []).length > 60 ? `<p class="note">מוצגות 60 שורות מתוך ${sh.rows.length}.</p>` : '';
      return `<div class="import-sheet"><h3>${esc(sh.kind === 'activity' || !sh.file || sh.file === sh.name ? sh.name : sh.file + ' · ' + sh.name)}</h3><p class="sub">${summary}</p>${include}${notes ? `<ul class="note-list">${notes}</ul>` : ''}
        ${sh.kind ? `<div class="table-wrap"><table class="table"><thead><tr><th>שורה</th><th>מצב</th><th>פרטים</th></tr></thead><tbody>${rows || '<tr><td colspan="3">אין שורות.</td></tr>'}</tbody></table></div>${more}` : ''}</div>`;
    }).join('');
    const bad = result.bad.map(b => `<p class="note">${esc(b.file)}: ${esc(b.message)}</p>`).join('');
    const lacking = result.sheets.some(sh => sh.kind === 'activity' && sh.rows.some(r => r.oversell)) ? '<p class="note">יש מכירות בלי קנייה לפניהן. כנראה שהקנייה הייתה לפני התקופה שבקובץ. ביטול, ובחירה של כל הקבצים יחד כולל התקופה הקודמת, יפתרו את זה.</p>' : '';
    $('importSheets').innerHTML = bad + lacking + mapForm('activity', result.maps) + securitiesForm(result.securities) + html || '<p class="note">לא נמצאו גיליונות.</p>';
    const writable = result.sheets.some(sh => sh.kind && sh.include !== false && (sh.rows || []).some(r => r.status === 'new' && r.record));
    $('importConfirm').disabled = !writable;
    $('importStatus').textContent = writable ? '' : 'אין שורות חדשות לייבוא.';
  }
  function confirmImport() {
    if (!pending) return;
    const { result, files, maps } = pending, brokers = result.sheets.some(sh => sh.kind === 'activity' && sh.include !== false);
    const merged = ExcelImport.merge(portfolio(), result);
    const today = E.todayIso();
    const prices = { ...(raw().prices || {}) };
    for (const [sym, price] of Object.entries(merged.quotes)) prices[sym] = { price, asOf: today };
    const fx = { ...(raw().fx || {}) };
    if (merged.fx) fx.USDILS = { rate: merged.fx, asOf: today };
    save({ ...raw(), transactions: merged.state.transactions, snapshots: merged.state.snapshots, instruments: merged.state.instruments, prices, fx, ...(brokers ? { securityIds: learnedFrom(result, raw().securityIds) } : {}) });
    if (Object.keys(maps).length) { setStore({ ...getStore(), importMaps: maps }); persist(); }
    const c = merged.counts;
    // Each file with what came from it.
    onImport(files.filter(f => !f.error).map(f => {
      const of = result.sheets.filter(sh => sh.file === f.name || (sh.kind === 'activity' && sh.name === f.name)), m = ExcelImport.merge(E.defaults(), { sheets: of, instruments: {} });
      return { kind: 'trades', name: f.name, ...m.counts };
    }).filter(x => x.transactions || x.snapshots || x.prices));
    pending = null;
    $('importPanel').hidden = true;
    $('importSheets').innerHTML = '';
    render();
    $('saveStatus').textContent = `יובאו ${c.transactions} פעולות, ${c.snapshots} שווים ו-${c.prices} מחירים.`;
  }
  function cancelImport() { pending = null; $('importPanel').hidden = true; $('importSheets').innerHTML = ''; }
  function onSheetToggle(e) {
    const { security, force } = e.target.dataset;
    if (pending && security !== undefined) { pending.answers[security] = E.cleanSymbol(e.target.value);
      // The list is drawn again once the focus has moved on, and the focus returns to where it went.
      setTimeout(() => { if (!pending) return; const at = document.activeElement?.dataset?.security; replan(); if (at) $('importSheets').querySelector(`[data-security="${CSS.escape(at)}"]`)?.focus(); });
      return;
    }
    if (pending && force !== undefined) { e.target.checked ? pending.forced.add(force) : pending.forced.delete(force); replan(); return; }
    const i = Number(e.target.dataset.sheet);
    if (!pending || !Number.isInteger(i) || !pending.result.sheets[i]) return;
    pending.result.sheets[i].include = e.target.checked;
    ExcelImport.revalidate(portfolio(), pending.result);
    renderImport();
  }

  // The tab bar tells the app, which keeps the menu and the address in step (see app.js).
  let onTab = v => setView(v), onPlanned = () => {}, onPrices = () => {};
  function bind(opts = {}) {
    if (opts.onTab) onTab = opts.onTab;
    if (opts.onPlanned) onPlanned = opts.onPlanned;
    if (opts.onPrices) onPrices = opts.onPrices;
    const f = $('txForm').elements;
    $('txType').addEventListener('change', () => { syncFormFields(); offerPrices(); });
    for (const el of [f.date, f.market]) el.addEventListener('change', offerPrices);
    $('txForm').addEventListener('click', e => { const b = e.target.closest('.offer'); if (b) { e.preventDefault(); f[b.dataset.field].value = b.dataset.value; f[b.dataset.field].focus(); } });
    const wrong = () => { $('txErrors').textContent = 'לא נמצא סימול כזה. סימול הוא אותיות באנגלית ומספרים.'; };
    attachTicker(f.symbol, { data: papers, bad: wrong, pick: p => { chosen = p; $('txErrors').textContent = ''; const m = p.market || portfolio().instruments[p.symbol]?.market; if (m) f.market.value = m; offerPrices(); } });
    attachTicker(f.cashSymbol, { data: papers, bad: wrong, pick: () => { $('txErrors').textContent = ''; } });
    $('txSave').addEventListener('click', saveTx);
    $('txForm').elements.date.value = E.todayIso();
    syncFormFields();
    $('holdingsBody').addEventListener('change', e => { if (e.target.dataset.price) setPrice(e.target.dataset.price, e.target.value); });
    $('portKpis').addEventListener('change', e => { if (e.target.id === 'usdIls') setFx(e.target.value); });
    $('refreshPrices').addEventListener('click', () => refreshPrices(true));
    $('importConfirm').addEventListener('click', confirmImport);
    $('importCancel').addEventListener('click', cancelImport);
    $('importSheets').addEventListener('change', onSheetToggle);
    bindMaps($('importSheets'), 'activity', () => pending.result.maps, (form, col) => { pending.maps = { ...pending.maps, [form]: col }; replan(); });
    // Opening the screen refreshes what is stale (the layer decides by age, so this is cheap when nothing is due).
    refreshPrices(false);
    $('snapAdd').addEventListener('click', addSnapshot);
    $('perfBody').addEventListener('click', e => { const b = e.target.closest('[data-snap-delete]'); if (b) deleteSnapshot(b.dataset.snapDelete); });
    for (const id of ['ledgerBody', 'cashBody']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-tx-delete]'); if (b) deleteTx(b.dataset.txDelete); });
    $('portTabs').addEventListener('click', e => { const b = e.target.closest('[data-port-tab]'); if (b) onTab(b.dataset.portTab); });
    analysis.bind($('portfolioView'));
    $('periodPick').addEventListener('change', e => (e.target.value === 'dates' ? askDates() : setPeriod(e.target.value)));
    $('fillRates').addEventListener('click', async () => { const text = await analysis.fillRates(); if (text) tell(text); });
    $('portfolioView').addEventListener('click', e => {
      const src = e.target.closest('[data-perf-source]'), one = e.target.closest('[data-open-trade]');
      if (src) { setUi({ perfSource: src.dataset.perfSource }); render(); return; }
      if (one) { analysis.openTrade(one.dataset.openTrade); return; }
      const m = e.target.closest('[data-log-mode]');
      if (m) { logMode = m.dataset.logMode; render(); return; }
      const o = e.target.closest('[data-tx-open]');
      if (o) openTx(o.dataset.txOpen);
    });
    $('txClose').addEventListener('click', () => openTx(false));
    window.addEventListener('hashchange', () => openTx(false));
    document.addEventListener('pointerdown', e => { if (!$('txPanel').hidden && !$('txPanel').contains(e.target) && !e.target.closest('[data-tx-open]')) openTx(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('txPanel').hidden) { e.preventDefault(); openTx(false); } });
  }

  // The whole investments screen as one Excel file, downloaded.
  function exportXlsx() {
    const blob = portfolioXlsx(portfolio(), marketOf());
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'anav-investments-' + E.todayIso() + '.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  let wide = innerWidth;
  window.addEventListener('resize', () => { if (innerWidth === wide || view !== 'performance' || $('portfolioView').hidden) return; wide = innerWidth; render(); });

  return { history, period, ui, openTrade: id => analysis.openTrade(id), tick: () => refreshPrices(false), market: marketOf, papers, compute: computeNow, render, bind, symbols, usdRate, setUsdRate, portfolio, openBuy, summary, instrument, importFiles, exportXlsx, setView, view: () => view };
}

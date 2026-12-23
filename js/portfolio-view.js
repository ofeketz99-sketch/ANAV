// The investments area, in the old site's six screens (ANAV-OLD 98-investments.js): log, holdings, performance, cash,
// trade analysis and boards. The entry form is a dialog, opened from the log and cash screens, as in the old site.
// All numbers come from the engine (portfolio-engine.js). This file only reads the form, shows results and saves.
import { ask, tell } from './ask.js';
import { PortfolioEngine as E } from './portfolio-engine.js';
import { OpenRisk } from './open-risk.js';
import { MarketData } from './market-data.js';
import { ExcelImport } from './excel-import.js';
import { portfolioXlsx } from './portfolio-export.js';
import { signOf } from './money.js';

const $ = id => document.getElementById(id);
const fmtNum = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
const ils = minor => (minor === null || minor === undefined ? '–' : (minor < 0 ? '−' : '') + '₪' + fmtNum.format(Math.abs(Math.round(minor / 100))));
const usd = minor => (minor === null || minor === undefined ? '–' : (minor < 0 ? '−' : '') + '$' + fmt2.format(Math.abs(minor / 100)));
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
  analysis: '', boards: '',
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
export function createPortfolioView({ getStore, setStore, persist, getCurrency = () => 'ILS', onImport = () => {} }) {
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
  function setView(next) {
    if (!PORT_VIEWS.includes(next)) next = 'log';
    view = next;
    render();
  }

  // Live refresh (רענון מחירים): crypto from Coinbase, the dollar from ECB, stocks from the site function. Failures keep the old price.
  const SOURCE_TEXT = { coinbase: 'Coinbase', ecb: 'ECB', twelvedata: 'Twelve Data', yahoo: 'Yahoo', manual: 'ידני' };
  async function refreshPrices() {
    const status = $('priceStatus');
    const state = portfolio();
    const symbols = Object.keys(state.instruments || {});
    if (!symbols.length) { status.textContent = ''; return; }
    status.textContent = 'מרענן מחירים…';
    try {
      const { market, report } = await MarketData.refresh(state, raw().market || { quotes: {}, fx: {}, status: {} }, { symbols, force: true });
      save({ ...raw(), market });
      render();
      const parts = [];
      if (report.updated.length) parts.push(`עודכנו: ${report.updated.join(', ')}`);
      if (report.unsupported.length) parts.push(`ללא ספק מניות (נשארו מחירים ידניים): ${report.unsupported.join(', ')}`);
      if (report.failed.length) parts.push(`נכשלו: ${report.failed.join(', ')}`);
      status.textContent = parts.join(' · ') || 'אין שינוי';
    } catch (err) {
      status.textContent = 'הרענון נכשל: ' + err.message;
    }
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
      state.instruments[tx.symbol] = { ...known, symbol: tx.symbol, market, currency, name: known.name || '', sector: known.sector || '', kind: known.kind || '' };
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
    save({ ...nextState, prices: raw().prices || {}, fx: raw().fx || {} });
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
    save({ ...raw(), prices });
    render();
  }

  function setFx(value) {
    const rate = Number(value);
    const fx = { ...(raw().fx || {}) };
    if (Number.isFinite(rate) && rate > 0) fx.USDILS = { rate, asOf: E.todayIso() }; else delete fx.USDILS;
    save({ ...raw(), fx });
    render();
  }

  // Saves a whole portfolio record: normalized, with the manual prices and rate kept alongside.
  function persistRaw(next) {
    const state = E.normalize(next);
    save({ ...state, prices: next.prices || {}, fx: next.fx || {} });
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
    const p = r.performance;
    const money = total;
    $('perfSummary').textContent = p.rows.length
      ? `תשואה מצטברת (שרשור תשואות יומיות): ${pct(p.twr)} · ${p.rows.length} נקודות`
      : 'אין עדיין נקודות שווי.';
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

  // פילוח תיק: value, cash in each currency, profit not yet realized, and the dollar rate typed in its card (old site).
  function renderHoldingsKpis(r) {
    const unreal = { USD: 0, ILS: 0 };
    let known = true;
    for (const h of r.holdings) { if (h.unrealized === null) known = false; else unreal[h.currency] += h.unrealized; }
    const valueNote = r.totalIls !== null ? 'כולל מזומן' : (r.missingPrices.length ? 'חסר מחיר: ' + r.missingPrices.map(esc).join(', ') : 'חסר שער דולר');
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
    const rows = r.holdings.map(h => `<tr>
      <td>${esc(h.symbol)}</td><td class="num">${fmt2.format(h.qty)}</td><td class="num">${h.avgCost === null ? '–' : (h.currency === 'USD' ? usd(h.avgCost * 100) : ils(h.avgCost * 100))}</td>
      <td class="num"><input class="price-in" data-price="${esc(h.symbol)}" type="number" min="0" step="any" value="${h.price ?? ''}" aria-label="מחיר ${esc(h.symbol)}" /></td>
      <td class="num">${h.valueIls === null ? 'חסר מחיר' : total(h.valueIls)}</td>
      <td class="num">${h.unrealized === null ? '–' : (h.currency === 'USD' ? usd(h.unrealized) : ils(h.unrealized))}</td>
      <td class="num">${pct(h.weight)}</td></tr>`).join('');
    $('holdingsBody').innerHTML = rows || '<tr><td colspan="7" class="note">אין כרגע אחזקות. אחזקות מחושבות אוטומטית מהקניות והמכירות בלוג.</td></tr>';
  }

  function renderTrades(r) {
    const money = (v, cur) => (v === null || v === undefined ? DASH : cur === 'USD' ? usd(v) : ils(v));
    $('tradesBody').innerHTML = r.trades.slice().reverse().map(t => `<tr>
      <td>${esc(t.symbol)}</td><td>${t.startDate}</td><td>${t.endDate || DASH}</td><td>${t.status === 'closed' ? 'סגורה' : 'פתוחה'}</td>
      <td class="num">${t.days}</td><td class="num">${money(t.net, t.currency)}</td><td class="num">${pct(t.returnPct)}</td><td class="num">${money(t.fees, t.currency)}</td></tr>`).join('')
      || '<tr><td colspan="8" class="note">עדיין אין עסקאות. כל קנייה ומכירה שתרשום כאן הופכת אוטומטית לעסקה, לאחזקה ולתנועת מזומן.</td></tr>';
  }

  function ledgerRows(list) {
    return list.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).map(t => {
      const detail = t.type === 'buy' || t.type === 'sell'
        ? `${esc(t.symbol)} · ${t.qty} × ${t.price}`
        : t.type === 'fx' ? `${t.from} ${t.amount} · שער ${t.rate}` : `${t.currency} ${t.amount}${t.symbol ? ' · ' + esc(t.symbol) : ''}`;
      return `<tr><td>${t.date}</td><td>${TYPE_LABEL[t.type] || t.type}</td><td>${detail}${t.note ? ' · ' + esc(t.note) : ''}</td>
        <td><button type="button" class="subtle" data-tx-delete="${t.id}">מחק</button></td></tr>`;
    }).join('');
  }
  function renderLedger() {
    $('ledgerBody').innerHTML = ledgerRows(raw().transactions || []) || '<tr><td colspan="4" class="note">עדיין אין פעולות.</td></tr>';
  }

  let txOpener = null, planTarget = 0, planned = false;
  // A buy planned in the position calculator: the form opens filled, over the calculator, and is saved
  // only by its own button; only then does the log come up (onPlanned).
  function openBuy(plan) {
    $('txForm').reset();
    const f = $('txForm').elements;
    openTx('buy');
    for (const k of ['symbol', 'market', 'qty', 'price', 'stop', 'fee', 'fxRate', 'note']) f[k].value = plan[k] ?? '';
    planTarget = plan.target;
    planned = true;
    $('txTitle').textContent = 'רישום הכניסה בלוג';
    (plan.symbol ? f.qty : f.symbol).focus();
  }
  // What the position calculator reads from here.
  function summary() {
    const r = computeNow(), rate = Number(marketOf().fx?.USDILS?.rate);
    return { accountIls: r.totalIls === null ? null : r.totalIls / 100, usdIls: rate > 0 ? rate : null, missingPrices: r.missingPrices || [] };
  }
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
    if (type === false) { if (!$('txPanel').hidden) { $('txPanel').hidden = true; txOpener?.focus?.(); } return; }
    txOpener = document.activeElement;
    $('txTitle').textContent = 'פעולה חדשה';
    $('txType').value = type || 'buy';
    $('txForm').elements.date.value = $('txForm').elements.date.value || E.todayIso();
    $('txErrors').textContent = '';
    syncFormFields();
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
    if (view === 'log') {
      renderLogKpis(r);
      document.querySelectorAll('[data-log-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.logMode === logMode)));
      $('logTrades').hidden = logMode !== 'trades';
      $('logActions').hidden = logMode !== 'actions';
      renderTrades(r);
      renderLedger();
    } else if (view === 'holdings') {
      renderHoldingsKpis(r);
      renderHoldings(r);
      renderRisk(r);
    } else if (view === 'performance') renderPerformance(r);
    else if (view === 'cash') renderCash(r);
  }


  // ── Excel import (ייבוא מאקסל): preview first, nothing is saved until the user confirms ──
  let pending = null;   // { result } while a preview is open
  const STATUS_TEXT = { new: 'חדש', dup: 'כפול', error: 'שגיאה', conflict: 'התנגשות', skip: 'לא ייובא' };
  async function importFile(file) {
    try {
      const files = await ExcelImport.unzip(await file.arrayBuffer());
      const workbook = ExcelImport.readWorkbook(files);
      pending = { name: file.name, result: ExcelImport.plan(portfolio(), workbook, marketOf()) };
      $('importPanel').hidden = false;
      renderImport();
      $('importPanel').scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (err) {
      tell('לא ניתן לייבא: ' + err.message);
    }
  }
  function renderImport() {
    if (!pending) return;
    const { result } = pending;
    const html = result.sheets.map((sh, i) => {
      const c = ExcelImport.counts(sh);
      const include = sh.kind ? `<label class="import-include"><input type="checkbox" data-sheet="${i}" ${sh.include === false ? '' : 'checked'} /> לייבא את הגיליון</label>` : '';
      const summary = sh.kind
        ? `${sh.label}: ${c.new || 0} חדשות · ${c.dup || 0} כפולות · ${c.error || 0} שגיאות · ${c.conflict || 0} התנגשויות`
        : 'לא זוהה כגיליון נתונים';
      const notes = (sh.notes || []).map(n => `<li>${esc(n)}</li>`).join('');
      const rows = (sh.rows || []).slice(0, 60).map(r => `<tr><td>${r.row}</td><td>${esc(STATUS_TEXT[r.status] || r.status)}</td><td>${esc(r.message || r.note || '')}</td></tr>`).join('');
      const more = (sh.rows || []).length > 60 ? `<p class="note">מוצגות 60 שורות מתוך ${sh.rows.length}.</p>` : '';
      return `<div class="import-sheet"><h3>${esc(sh.name)}</h3><p class="sub">${summary}</p>${include}${notes ? `<ul class="note-list">${notes}</ul>` : ''}
        ${sh.kind ? `<div class="table-wrap"><table class="table"><thead><tr><th>שורה</th><th>מצב</th><th>פרטים</th></tr></thead><tbody>${rows || '<tr><td colspan="3">אין שורות.</td></tr>'}</tbody></table></div>${more}` : ''}</div>`;
    }).join('');
    $('importSheets').innerHTML = html || '<p class="note">לא נמצאו גיליונות.</p>';
    const writable = result.sheets.some(sh => sh.kind && sh.include !== false && (sh.rows || []).some(r => r.status === 'new' && r.record));
    $('importConfirm').disabled = !writable;
    $('importStatus').textContent = writable ? '' : 'אין שורות חדשות לייבוא.';
  }
  function confirmImport() {
    if (!pending) return;
    const { result, name } = pending;
    const merged = ExcelImport.merge(portfolio(), result);
    const today = E.todayIso();
    const prices = { ...(raw().prices || {}) };
    for (const [sym, price] of Object.entries(merged.quotes)) prices[sym] = { price, asOf: today };
    const fx = { ...(raw().fx || {}) };
    if (merged.fx) fx.USDILS = { rate: merged.fx, asOf: today };
    save({ ...raw(), transactions: merged.state.transactions, snapshots: merged.state.snapshots, instruments: merged.state.instruments, prices, fx });
    const c = merged.counts;
    onImport([{ kind: 'trades', name, ...c }]);
    pending = null;
    $('importPanel').hidden = true;
    $('importSheets').innerHTML = '';
    render();
    $('saveStatus').textContent = `יובאו ${c.transactions} פעולות, ${c.snapshots} שווים ו-${c.prices} מחירים מהאקסל.`;
  }
  function cancelImport() { pending = null; $('importPanel').hidden = true; $('importSheets').innerHTML = ''; }
  function onSheetToggle(e) {
    const i = Number(e.target.dataset.sheet);
    if (!pending || !Number.isInteger(i) || !pending.result.sheets[i]) return;
    pending.result.sheets[i].include = e.target.checked;
    ExcelImport.revalidate(portfolio(), pending.result);
    renderImport();
  }

  // The tab bar tells the app, which keeps the menu and the address in step (see app.js).
  let onTab = v => setView(v), onPlanned = () => {};
  function bind(opts = {}) {
    if (opts.onTab) onTab = opts.onTab;
    if (opts.onPlanned) onPlanned = opts.onPlanned;
    $('txType').addEventListener('change', syncFormFields);
    $('txSave').addEventListener('click', saveTx);
    $('txForm').elements.date.value = E.todayIso();
    syncFormFields();
    $('holdingsBody').addEventListener('change', e => { if (e.target.dataset.price) setPrice(e.target.dataset.price, e.target.value); });
    $('portKpis').addEventListener('change', e => { if (e.target.id === 'usdIls') setFx(e.target.value); });
    $('refreshPrices').addEventListener('click', refreshPrices);
    $('importConfirm').addEventListener('click', confirmImport);
    $('importCancel').addEventListener('click', cancelImport);
    $('importSheets').addEventListener('change', onSheetToggle);
    // Opening the screen refreshes what is stale (the layer decides by age, so this is cheap when nothing is due).
    refreshPrices();
    $('snapAdd').addEventListener('click', addSnapshot);
    $('perfBody').addEventListener('click', e => { const b = e.target.closest('[data-snap-delete]'); if (b) deleteSnapshot(b.dataset.snapDelete); });
    for (const id of ['ledgerBody', 'cashBody']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-tx-delete]'); if (b) deleteTx(b.dataset.txDelete); });
    $('portTabs').addEventListener('click', e => { const b = e.target.closest('[data-port-tab]'); if (b) onTab(b.dataset.portTab); });
    $('portfolioView').addEventListener('click', e => {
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

  return { render, bind, symbols, usdRate, setUsdRate, portfolio, openBuy, summary, instrument, importFile, exportXlsx, setView, view: () => view };
}

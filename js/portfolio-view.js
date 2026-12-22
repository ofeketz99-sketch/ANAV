// The investments screen: entry form, holdings, cash, trades, the ledger, manual prices and the dollar rate.
// All numbers come from the engine (portfolio-engine.js). This file only reads the form, shows results and saves.
import { PortfolioEngine as E } from './portfolio-engine.js';
import { OpenRisk } from './open-risk.js';

const $ = id => document.getElementById(id);
const fmtNum = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 });
const ils = minor => (minor === null || minor === undefined ? '–' : (minor < 0 ? '−' : '') + '₪' + fmtNum.format(Math.abs(Math.round(minor / 100))));
const usd = minor => (minor === null || minor === undefined ? '–' : (minor < 0 ? '−' : '') + '$' + fmt2.format(Math.abs(minor / 100)));
const pct = v => (v === null || v === undefined || !Number.isFinite(v) ? '–' : fmt2.format(v) + '%');
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const TYPE_LABEL = { buy: 'קנייה', sell: 'מכירה', deposit: 'הפקדה', withdrawal: 'משיכה', fx: 'המרת מטבע', dividend: 'דיבידנד', fee: 'עמלה / ריבית' };

// The portfolio lives in the app's store under `portfolio`, so it is kept by the same backup file.
export function createPortfolioView({ getStore, setStore, persist }) {
  const portfolio = () => E.normalize(getStore().portfolio || null);
  const raw = () => getStore().portfolio || E.defaults();
  const save = next => { setStore({ ...getStore(), portfolio: next }); persist(); };
  const marketOf = s => ({
    quotes: Object.fromEntries(Object.entries(raw().prices || {}).map(([sym, p]) => [sym, { price: p.price, asOf: p.asOf, source: 'ידני' }])),
    fx: { USDILS: { rate: raw().fx?.USDILS?.rate ?? null } },
  });
  const computeNow = () => E.compute(portfolio(), marketOf(portfolio()), {});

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
      if (type === 'buy' && stop > 0) base.tradePlan = { stop };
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
    const next = { ...raw(), transactions: [...(raw().transactions || []), tx] };
    const nextState = E.normalize(next);
    applyInstrument(nextState, tx);
    // A typed instrument's market and currency are saved with the portfolio, so the engine can read them back.
    save({ ...nextState, prices: raw().prices || {}, fx: raw().fx || {} });
    $('txForm').reset();
    $('txErrors').textContent = '';
    $('txForm').elements.date.value = E.todayIso();
    render();
  }

  function deleteTx(id) {
    if (!confirm('למחוק את התנועה? אי אפשר לבטל את הפעולה הזו.')) return;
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
    const money = v => (v === null || v === undefined ? '–' : ils(v));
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
      ? `סיכון פתוח בסטופים: ₪${fmtNum.format(Math.round(risk.totalIls))}${risk.pct === null ? '' : ' (' + pctOf(risk.pct) + ' מהתיק)'} · ${risk.noStop.length} בלי סטופ`
      : (risk.noStop.length ? 'לאף אחזקה אין סטופ. מלאו סטופ בקנייה כדי לראות סיכון.' : 'אין אחזקות פתוחות.');
    const rows = risk.rows.map(x => `<tr><td>${esc(x.symbol)}</td><td class="num">${x.stop}</td><td class="num">${x.ref}${x.basis === 'cost' ? ' (עלות)' : ''}</td><td class="num">${ils(Math.round(x.lossIls * 100))}</td><td class="num">${pctOf(risk.accountIls ? (100 * x.lossIls) / risk.accountIls : null)}</td></tr>`);
    for (const x of risk.noStop) rows.push(`<tr><td>${esc(x.symbol)}</td><td colspan="4">בלי סטופ</td></tr>`);
    $('riskBody').innerHTML = rows.join('') || '<tr><td colspan="5">–</td></tr>';
  }

  function renderKpis(r) {
    const cells = [
      ['שווי התיק (₪)', r.totalIls === null ? 'חסר מחיר' : ils(r.totalIls)],
      ['מזומן (₪)', r.cashIls === null ? 'חסר שער דולר' : ils(r.cashIls)],
      ['רווח ממומש', ils(r.summary.byCurrency.ILS.net + Math.round(r.summary.byCurrency.USD.net * (r.usdIls || 0)))],
      ['עסקאות סגורות', String(r.summary.closed)],
      ['שיעור הצלחה', pct(r.summary.winRate)],
    ];
    $('portKpis').innerHTML = cells.map(([l, v]) => `<article class="card kpi"><span class="kpi-label">${l}</span><strong class="kpi-value">${v}</strong></article>`).join('');
  }

  function renderHoldings(r) {
    const rows = r.holdings.map(h => `<tr>
      <td>${esc(h.symbol)}</td><td class="num">${fmt2.format(h.qty)}</td><td class="num">${h.avgCost === null ? '–' : (h.currency === 'USD' ? usd(h.avgCost * 100) : ils(h.avgCost * 100))}</td>
      <td class="num"><input class="price-in" data-price="${esc(h.symbol)}" type="number" min="0" step="any" value="${h.price ?? ''}" aria-label="מחיר ${esc(h.symbol)}" /></td>
      <td class="num">${h.valueIls === null ? 'חסר מחיר' : ils(h.valueIls)}</td>
      <td class="num">${h.unrealized === null ? '–' : (h.currency === 'USD' ? usd(h.unrealized) : ils(h.unrealized))}</td>
      <td class="num">${pct(h.weight)}</td></tr>`).join('');
    $('holdingsBody').innerHTML = rows || '<tr><td colspan="7">אין אחזקות פתוחות.</td></tr>';
    $('priceBody').innerHTML = r.holdings.map(h => `<tr><td>${esc(h.symbol)}</td><td><input class="price-in" data-price="${esc(h.symbol)}" type="number" min="0" step="any" value="${h.price ?? ''}" /></td><td>${h.currency}</td></tr>`).join('')
      || '<tr><td colspan="3">אין אחזקות.</td></tr>';
    $('usdIls').value = raw().fx?.USDILS?.rate ?? '';
    $('cashLine').textContent = `מזומן: ${usd(r.cash.USD)} · ${ils(r.cash.ILS)}` + (r.cashIls === null ? ' · לחישוב השקלי נדרש שער דולר.' : '');
  }

  function renderTrades(r) {
    $('tradesBody').innerHTML = r.trades.slice().reverse().map(t => `<tr>
      <td>${esc(t.symbol)}</td><td>${t.startDate}</td><td>${t.status === 'closed' ? 'סגורה' : 'פתוחה'}</td>
      <td class="num">${t.net === null ? '–' : (t.currency === 'USD' ? usd(t.net) : ils(t.net))}</td>
      <td class="num">${t.currency === 'USD' ? usd(t.fees) : ils(t.fees)}</td><td class="num">${t.days}</td></tr>`).join('')
      || '<tr><td colspan="6">אין עסקאות עדיין.</td></tr>';
  }

  function renderLedger() {
    const list = (raw().transactions || []).slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    $('ledgerBody').innerHTML = list.map(t => {
      const detail = t.type === 'buy' || t.type === 'sell'
        ? `${esc(t.symbol)} · ${t.qty} × ${t.price}`
        : t.type === 'fx' ? `${t.from} ${t.amount} · שער ${t.rate}` : `${t.currency} ${t.amount}`;
      return `<tr><td>${t.date}</td><td>${TYPE_LABEL[t.type] || t.type}</td><td>${detail}${t.note ? ' · ' + esc(t.note) : ''}</td>
        <td><button type="button" class="subtle" data-tx-delete="${t.id}">מחק</button></td></tr>`;
    }).join('') || '<tr><td colspan="4">אין תנועות.</td></tr>';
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
    renderKpis(r);
    renderHoldings(r);
    renderTrades(r);
    renderLedger();
    renderPerformance(r);
    renderRisk(r);
  }

  function bind() {
    $('txType').addEventListener('change', syncFormFields);
    $('txSave').addEventListener('click', saveTx);
    $('txForm').elements.date.value = E.todayIso();
    syncFormFields();
    $('priceBody').addEventListener('change', e => { if (e.target.dataset.price) setPrice(e.target.dataset.price, e.target.value); });
    $('holdingsBody').addEventListener('change', e => { if (e.target.dataset.price) setPrice(e.target.dataset.price, e.target.value); });
    $('usdIls').addEventListener('change', e => setFx(e.target.value));
    $('snapAdd').addEventListener('click', addSnapshot);
    $('perfBody').addEventListener('click', e => { const b = e.target.closest('[data-snap-delete]'); if (b) deleteSnapshot(b.dataset.snapDelete); });
    $('ledgerBody').addEventListener('click', e => { const b = e.target.closest('[data-tx-delete]'); if (b) deleteTx(b.dataset.txDelete); });
  }

  return { render, bind, portfolio };
}

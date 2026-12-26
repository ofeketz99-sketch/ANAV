// A broker's list of movements (Meitav Trade's "טבלת תנועות", and others with the same kinds of columns) → transactions.
// One table holds everything: purchases and sales, currency conversions, transfers, dividends, tax and fees. The sums of the
// file are the truth: the listed price is rounded, and in Tel Aviv it is in agorot, so the price is worked out from the sum.
// Every row gets a status before anything is saved, in the shape of ExcelImport.plan. Pure functions, no DOM.
import { PortfolioEngine as E } from './portfolio-engine.js';
import { clean, numberOf, dateReader, currencyOf, findTables } from './columns.js';
import { tickerOfName } from './security-names.js';
import { tidy } from './import-rows.js';

const SYMBOL = /^[A-Z][A-Z0-9]{0,5}([.\-][A-Z0-9]{1,3})?$/;
const cut = v => Math.round(v * 1e8) / 1e8, cents = v => Math.round(v * 100) / 100;
const days = (a, b) => Math.abs(E.dayDiff(a, b));

// ---------- what a row is ----------
const FX_NAME = /(USD|EUR|GBP)\s*[\/.]\s*ILS|ILS\s*[\/.]\s*USD/i;
const TAX_NAME = /מגן מס|מס עתידי|מס לשלם|מס ששולם|זיכוי מס|תשלום מס|החזר מס/;
export function kindOf(action, name, cash) {
  const a = clean(action), n = clean(name);
  if (TAX_NAME.test(n)) return cash ? 'tax' : 'books';
  if (/מס/.test(a) && /משיכת מס|ניכוי מס|מס במקור|מס דיב|חיוב מס|זיכוי מס|החזר מס/.test(a) || /\btax\b|withholding/i.test(a)) return 'tax';
  if (/דיבידנד|dividend/i.test(a) || (/^דיב\//.test(n) && !/קני|מכיר/.test(a))) return 'dividend';
  if (/ריבית|קופון|interest|coupon/i.test(a)) return 'interest';
  if (/עמלה|עמלת|דמי|\bfees?\b|commission/i.test(a) && !/קני|מכיר/.test(a)) return 'fee';
  if (FX_NAME.test(n) || /המרת? מט|המרה|\bforex\b|\bfx\b/i.test(a)) return 'fx';
  if (/קני|רכיש|^b$|\bbuy|\bbought/i.test(a)) return 'buy';
  if (/מכיר|^s$|\bsell|\bsold/i.test(a)) return 'sell';
  if (/הפקד|משיכ|העבר|deposit|withdraw|transfer|wire/i.test(a)) return cash ? 'cash' : 'move';
  if (/הטבה|פיצול|איחוד|split|spin|merger/i.test(a)) return 'move';
  return '';
}

// ---------- which security ----------
/** "Sofi Technologies Inc, 26725283" → its name and the broker's own number. */
export function securityOf(name, number) {
  let text = clean(name), no = clean(number);
  const m = text.match(/^(.*\S)\s*[,|]\s*(\d{3,9})$/);
  if (m) { text = m[1]; no ||= m[2]; }
  return { name: text.replace(/^(דיב|מסח|מס)\s*\/\s*/, '').trim(), number: no };
}
/** A ticker written in the name itself: "MICROSOFT(MSFT)", "ONDS US", "אמאזון AMZN". */
export function tickerIn(name) {
  const m = name.match(/\(([A-Z][A-Z0-9.]{0,5})(?: (?:US|UN|UQ|UW))?\)\s*$/) || name.match(/^([A-Z][A-Z0-9.]{0,5}) (?:US|UN|UQ|UW)$/) || name.match(/^[^A-Za-z]*[\u05d0-\u05ea][^A-Za-z]*\s([A-Z][A-Z0-9.]{0,5})$/) || name.match(/^([A-Z]{2,5})$/);
  return m ? m[1] : '';
}

/** The price for one unit from the sum that was paid, when it agrees with the listed one; the rounding of the listing is allowed for. */
function priceFrom({ qty, listed, total, fee, sell }) {
  const withFee = (total + (sell ? fee : -fee)) / qty, without = total / qty;
  if (listed === null || !(listed > 0)) return { price: withFee, ok: true };
  // The listed price to the last digit: the sum is without the fee, which the file keeps apart.
  if (fee && Math.abs(without - listed) < 1e-6) return { price: without, ok: true, feeApart: true };
  for (const unit of [1, .01]) for (const p of [withFee, without]) {
    const want = listed * unit;
    if (Math.abs(p - want) <= Math.max(.0101 * unit, want * .0005)) return { price: p, ok: true, agorot: unit !== 1, feeApart: p !== withFee };
  }
  return { price: listed, ok: false };
}

/**
 * state: the portfolio; tables: [{ file, sheet, t }] from findTables, in any order.
 * learned: { number or name: ticker } from earlier imports; answers: the same, typed now in the preview.
 * Returns { sheets, instruments, securities }; securities: what each security was taken to be, and how that is known.
 */
export function planActivity(state, tables, { learned = {}, answers = {} } = {}) {
  const have = new Set(state.transactions.map(t => t.importKey).filter(Boolean)), others = state.transactions.filter(t => !t.importKey?.startsWith('act|'));
  const usedOther = new Set(), inFiles = new Set(), securities = new Map(), instruments = {}, sheets = [];
  const read = tables.map(x => ({ ...x, rows: readRows(x.t) }));

  // The securities first: a ticker may be learned from any row.
  for (const { rows } of read) for (const r of rows) {
    if (r.kind !== 'buy' && r.kind !== 'sell') continue;
    const key = r.sec.number || r.sec.name.toUpperCase();
    if (!key) continue;
    r.key = key;
    const s = securities.get(key) || { key, ...r.sec, market: r.currency === 'ILS' ? 'TASE' : 'US', rows: [], own: '' };
    s.rows.push(r); s.own ||= r.symbol; securities.set(key, s);
  }
  const close = (t, r) => t.type === r.kind && Math.abs(t.qty - r.qty) < 1e-6 && days(t.date, r.date) <= 3 && Math.abs(t.price - r.price) <= t.price * .01;
  const byName = new Map(Object.values(state.instruments).filter(i => i.name).map(i => [clean(i.name).toUpperCase(), i.symbol]));
  for (const s of securities.values()) {
    const pick = (symbol, how) => { const c = E.cleanSymbol(symbol); if (c && !s.symbol) { s.symbol = c; s.how = how; } };
    pick(answers[s.key], 'typed');
    if (s.own && SYMBOL.test(E.cleanSymbol(s.own))) pick(s.own, 'file');
    pick(Object.hasOwn(learned, s.key) ? learned[s.key] : '', 'learned');
    if (s.market === 'US') pick(tickerIn(s.name), 'file');
    if (!s.symbol) {
      const names = new Set(s.rows.flatMap(r => (r.price > 0 ? others.filter(t => t.symbol && close(t, r)).map(t => t.symbol) : [])));
      if (names.size === 1) pick([...names][0], 'log');
    }
    pick(byName.get(s.name.toUpperCase()), 'log');
    if (s.market === 'US') pick(tickerOfName(s.name), 'name');
    else pick(s.number || s.own, 'number');
    s.symbol ||= ''; s.how ||= 'none';
    if (s.symbol && !state.instruments[s.symbol]) instruments[s.symbol] = { symbol: s.symbol, market: s.market, currency: E.MARKETS[s.market].currency, name: s.name !== s.symbol ? s.name : '', sector: '', kind: '' };
  }

  for (const { file, sheet, t, rows } of read) {
    const out = { name: file === undefined ? sheet : file, file, kind: 'activity', label: 'תנועות בחשבון', rows: [], notes: [] }, seen = {};
    let agorot = 0, books = 0, noTotal = 0;
    rows.forEach((r, i) => {
      const row = { row: r.n, status: 'new', message: '', what: r.what, raw: { date: r.date, action: r.action, name: r.sec.name, qty: r.qty, price: r.price, cash: r.cash, currency: r.currency } }, stop = (status, message) => { row.status = status; row.message = message; };
      out.rows.push(row);
      if (!r.date) return stop('error', 'תאריך לא מזוהה');
      if (r.date > E.todayIso()) return stop('error', 'תאריך עתידי');
      if (r.kind === 'books') { books++; return stop('skip', 'רישום מס פנימי של הברוקר, בלי תנועת כסף'); }
      if (r.kind === 'move') return stop('error', 'ניירות שעברו או השתנו בלי תשלום. צריך לרשום ידנית אם זה משנה את הכמות');
      if (!r.kind) return stop('error', 'סוג פעולה לא מזוהה: ' + (r.action || 'ריק'));
      if (!['USD', 'ILS'].includes(r.currency)) return stop('error', 'מטבע לא נתמך: ' + (r.currency || 'לא רשום'));
      const tx = { id: E.uid(), type: r.kind, date: r.date, note: '', source: 'broker' };
      if (r.kind === 'buy' || r.kind === 'sell') {
        const s = securities.get(r.key);
        if (!s) return stop('error', 'חסר שם נייר');
        if (!(r.qty > 0) || !(r.price > 0)) return stop('error', 'כמות או מחיר חסרים');
        if (!s.symbol) return stop('need', 'חסר סימול ל־' + s.name);
        // The same symbol in another currency would mix dollars with shekels.
        const known = state.instruments[s.symbol] || instruments[s.symbol];
        if (known && known.currency !== r.currency) return stop('error', s.symbol + ' רשום בתיק במטבע אחר');
        Object.assign(tx, { symbol: s.symbol, qty: cut(r.qty), price: cut(r.price), fee: r.fee ?? state.settings.fees[s.market] });
        if (r.fee === null) row.message = 'עמלה לא רשומה, נלקחה ברירת המחדל';
        if (r.total === null) noTotal++;
        else if (!r.ok) row.note = 'הסכום בקובץ (' + r.total + ') לא מתאים לכמות כפול המחיר. כדאי לבדוק';
        if (r.agorot) agorot++;
      } else if (r.kind === 'fx') {
        if (!(r.amount > 0) || !(r.rate > 0)) return stop('error', 'סכום ההמרה או השער חסרים');
        Object.assign(tx, { from: r.from, amount: r.amount, rate: r.rate });
      } else {
        if (!r.cash) return stop('skip', 'בלי סכום');
        tx.currency = r.currency;
        const ticker = tickerIn(r.sec.name);
        if (r.kind === 'cash') { tx.type = r.cash < 0 ? 'withdrawal' : 'deposit'; tx.amount = Math.abs(r.cash); }
        else if ((r.kind === 'dividend' || r.kind === 'interest') && r.cash > 0) { tx.type = 'dividend'; tx.amount = r.cash; }
        else { tx.type = 'fee'; tx.amount = -r.cash; }     // below zero: tax or a fee that was given back
        tx.note = [{ tax: 'מס', interest: 'ריבית', dividend: '', fee: '', cash: '' }[r.kind], ticker || r.kind === 'cash' ? '' : tidy(r.sec.name)].filter(Boolean).join(' · ');
        if (ticker && r.kind !== 'cash') tx.symbol = ticker;
      }
      // The same row in a file that overlaps this one has the same key, whatever ticker it was given.
      const base = ['act', r.date, r.kind, r.key || r.sec.name, r.qty ?? '', r.cash ?? '', r.kind === 'fx' ? r.amount : '', r.total === null ? r.price ?? '' : ''].join('|');
      seen[base] = (seen[base] || 0) + 1;
      tx.importKey = base + '#' + seen[base];
      row.record = tx; row.order = i;
      if (have.has(tx.importKey)) return stop('dup', 'יובא כבר בעבר');
      if (inFiles.has(tx.importKey)) return stop('dup', 'מופיע גם בקובץ אחר שנבחר');
      inFiles.add(tx.importKey);
      const twin = others.find(o => !usedOther.has(o) && o.type === tx.type && days(o.date, tx.date) <= 3 && (tx.symbol && tx.qty ? o.symbol === tx.symbol && close(o, tx.type === r.kind ? { ...r, price: tx.price } : r)
        : tx.type === 'fx' ? o.from === tx.from && Math.abs(o.amount - tx.amount) <= Math.max(.02, tx.amount * .002) : o.currency === tx.currency && Math.abs(o.amount - tx.amount) < .02));
      if (twin) {
        usedOther.add(twin);
        if (twin.date === tx.date) stop('dup', 'קיימת כבר פעולה כזו בתיק');
        else stop('conflict', 'פעולה דומה רשומה בתיק בתאריך ' + twin.date.slice(2).split('-').reverse().join('/'));
      }
    });
    if (t.col.balance !== undefined) out.notes.push(...checkBalance(rows, out.rows));
    if (agorot) out.notes.push('מחירים באגורות הומרו לשקלים (' + agorot + ' שורות).');
    if (books) out.notes.push(books + ' שורות של רישום מס פנימי לא ייובאו, כי לא עבר בהן כסף.');
    if (noTotal) out.notes.push('ב־' + noTotal + ' שורות אין סכום, ולכן המחיר נלקח כמו שהוא רשום. במניות בתל אביב כדאי לוודא שהוא בשקלים ולא באגורות.');
    const dates = rows.map(r => r.date).filter(Boolean).sort();
    if (dates.length) {
      out.span = [dates[0], dates.at(-1)];
      const lone = others.filter(o => !usedOther.has(o) && o.date >= dates[0] && o.date <= dates.at(-1)).length;
      if (lone) out.notes.push('בתיק כבר רשומות ' + lone + ' פעולות מהתקופה הזו שלא נמצאו בקובץ. אם אלה אותן פעולות שנרשמו אחרת, הן ייספרו פעמיים.');
    }
    sheets.push(out);
  }
  return { sheets, instruments, securities: [...securities.values()].map(({ rows, own, ...s }) => ({ ...s, count: rows.length })) };
}

/** The rows of a table in the order they happened, each with its kind, sums and price. */
function readRows(t) {
  const c = t.col, at = (r, k) => (c[k] === undefined ? null : r.v[c[k]] ?? null), num = (r, k) => numberOf(at(r, k));
  const day = dateReader(t.body.map(r => at(r, 'date')));
  const rows = t.body.map(r => {
    const raw = at(r, 'date'), date = day(raw), nameText = clean(at(r, 'name')) || clean(at(r, 'symbol')), action = clean(at(r, 'action'));
    // A total, a second title or a remark has no date; a row that has a sum and an unreadable date is reported.
    if (!date && (!/\d/.test(clean(raw)) || !nameText)) return null;
    let currency = currencyOf(at(r, 'currency'));
    const ils = num(r, 'ils'), fx = num(r, 'fx'), amount = num(r, 'amount');
    const cash = ils || fx || amount || 0;
    if (ils) currency = 'ILS'; else if (fx && (!currency || currency === 'ILS')) currency = 'USD';
    currency ||= c.fx === undefined && c.ils !== undefined ? 'ILS' : '';
    const signed = num(r, 'qty'), qty = signed === null ? null : Math.abs(signed), listed = num(r, 'price'), feeRaw = num(r, 'fee');
    let kind = kindOf(action, nameText, cash);
    if (c.action === undefined && !kind && qty) kind = signed < 0 || (signed > 0 && cash > 0) ? 'sell' : 'buy';
    const sec = securityOf(nameText, at(r, 'number')), out = { n: r.n, date, action, kind, sec, symbol: clean(at(r, 'symbol')), currency, qty, cash, total: cash ? Math.abs(cash) : null, fee: feeRaw === null ? null : Math.abs(feeRaw), price: listed, ok: true, balance: num(r, 'balance'), ils: ils || 0,
      what: [action, sec.name].filter(Boolean).join(' · ') };
    if ((kind === 'buy' || kind === 'sell') && qty > 0 && out.total !== null) {
      const p = priceFrom({ qty, listed, total: out.total, fee: out.fee || 0, sell: kind === 'sell' });
      Object.assign(out, { price: p.price, ok: p.ok, agorot: p.agorot });
    }
    if (kind === 'fx') Object.assign(out, conversion(out, action, nameText));
    return out;
  }).filter(Boolean);
  const dates = rows.map(r => r.date).filter(Boolean);
  return dates.length > 1 && dates[0] > dates.at(-1) ? rows.reverse() : rows;
}
// Dollars bought or sold for shekels: the quantity is the dollars, the sum is the shekels.
function conversion(r, action, name) {
  if (/EUR|GBP/i.test(name)) return { currency: 'EUR' };
  const sell = /מכיר|sell|sold|^s$/i.test(action) || (!/קני|buy|bought/i.test(action) && (/^S\s/.test(name) || r.ils > 0));
  if (!r.ils || !r.qty) return { amount: 0, rate: 0, currency: 'ILS' };
  const total = Math.abs(r.ils);
  return { from: sell ? 'USD' : 'ILS', amount: sell ? r.qty : total, rate: total / r.qty, currency: 'ILS' };
}
// The file's own running balance checks the reading: from row to row it must move by exactly what was read.
function checkBalance(rows, out) {
  let checked = 0, off = 0, prev = null, first = null;
  rows.forEach((r, i) => {
    if (r.balance === null) return;
    const rec = out[i].record, moved = !rec ? 0 : rec.type === 'fx' ? (rec.from === 'ILS' ? -rec.amount : rec.amount * rec.rate)
      : r.currency !== 'ILS' ? 0 : rec.type === 'buy' ? -(rec.qty * rec.price + rec.fee) : rec.type === 'sell' ? rec.qty * rec.price - rec.fee : rec.type === 'deposit' || rec.type === 'dividend' ? rec.amount : -rec.amount;
    if (prev === null) first = cents(r.balance - r.ils);
    else { checked++; if (Math.abs(r.balance - prev - moved) > .021) { off++; out[i].note ||= 'היתרה בקובץ השתנתה בסכום אחר מזה שנקרא'; } }
    prev = r.balance;
  });
  if (!checked) return [];
  const notes = [off ? 'ב־' + off + ' שורות מתוך ' + checked + ' היתרה השקלית בקובץ לא מתאימה למה שנקרא.' : 'היתרה השקלית בקובץ תואמת למה שנקרא בכל השורות.'];
  if (Math.abs(first) >= .01) notes.push('לפני השורה הראשונה כבר היו בחשבון ₪' + first.toLocaleString('en-US') + '. אם יש קובץ של תקופה קודמת, כדאי לייבא גם אותו.');
  return notes;
}

export const activityTables = (sheets, kept) => sheets.flatMap(s => findTables(s, 'activity', kept).map(t => ({ sheet: s.name, file: s.file, t })));

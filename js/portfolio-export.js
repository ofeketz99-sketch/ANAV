// The investments export to Excel: one sheet for the transactions, trades, holdings, account value and summary.
// Ported from ANAV-OLD scripts/src/98-investments-export.js. Amounts are shekels or dollars (agorot/cents divided by 100); dates are dd/mm/yyyy text.
import { PortfolioEngine as E } from './portfolio-engine.js';
import { workbookParts, zipBytes } from './xlsx.js';

const TYPE_LABEL = { buy: 'קנייה', sell: 'מכירה', deposit: 'הפקדה', withdrawal: 'משיכה', fx: 'המרת מטבע', dividend: 'דיבידנד', fee: 'עמלה / ריבית' };
const money = v => (v === null || v === undefined ? '' : v / 100);
const num = v => (v === null || v === undefined || !Number.isFinite(v) ? '' : v);
const pct = v => (v === null || v === undefined || !Number.isFinite(v) ? '' : v);
const day = iso => (iso && iso.length >= 10 ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');

export function portfolioSheets(state, calc) {
  const sheets = [];
  const txs = E.ordered(state.transactions);
  sheets.push({
    name: 'פעולות',
    rows: [['תאריך', 'פעולה', 'נייר', 'שוק', 'מטבע', 'כמות', 'מחיר', 'עמלה', 'שער דולר', 'השפעה על מזומן ₪', 'השפעה על מזומן $'],
      ...txs.map(t => {
        const tr = t.type === 'buy' || t.type === 'sell';
        const ins = tr ? E.instrumentOf(state, t.symbol) : null;
        const cash = Object.fromEntries(calc.txInfo?.[t.id]?.cash || []);
        return [day(t.date), TYPE_LABEL[t.type] || t.type, t.symbol || '', ins ? E.MARKETS[ins.market].label : '',
          ins ? ins.currency : (t.type === 'fx' ? t.from : t.currency || ''),
          tr ? num(t.qty) : '', tr ? num(t.price) : (t.type === 'fx' ? num(t.rate) : ''), tr ? num(t.fee) : '',
          num(t.fxRate), money(cash.ILS), money(cash.USD)];
      })],
  });
  sheets.push({
    name: 'עסקאות',
    rows: [['נייר', 'מצב', 'פתיחה', 'סגירה', 'ימים', 'קניות', 'מכירות', 'כמות מרבית', 'השקעה', 'תמורה', 'עמלות', 'נטו', 'ברוטו', 'תשואה %', 'מטבע'],
      ...calc.trades.map(t => [t.symbol, t.status === 'open' ? 'פתוחה' : 'סגורה', day(t.startDate), day(t.endDate), num(t.days),
        num(t.buys), num(t.sells), num(t.maxQty), money(t.buyCost), money(t.sellProceeds), money(t.fees), money(t.net), money(t.gross), pct(t.returnPct), t.currency])],
  });
  sheets.push({
    name: 'אחזקות',
    rows: [['נייר', 'שוק', 'מטבע', 'כמות', 'עלות ממוצעת', 'עלות', 'מחיר', 'תאריך מחיר', 'שווי', 'רווח לא ממומש', 'רווח %', 'שווי ₪', 'משקל (כולל מזומן) %'],
      ...calc.holdings.map(h => [h.symbol, E.MARKETS[h.market].label, h.currency, num(h.qty), money(h.avgCost), money(h.cost), num(h.price),
        day(h.priceAsOf), money(h.value), money(h.unrealized), pct(h.unrealizedPct), money(h.valueIls), pct(h.weight)]),
      [], ['מזומן ₪', money(calc.cash.ILS)], ['מזומן $', money(calc.cash.USD)], ['שער דולר', num(calc.usdIls)], ['שווי תיק ₪', money(calc.totalIls)]],
  });
  sheets.push({
    name: 'שווי חשבון',
    rows: [['תאריך', 'שווי', 'הפקדות נטו', 'רווח / הפסד', 'שינוי מהרישום הקודם %'],
      ...calc.performance.rows.map(r => [day(r.date), money(r.value), money(r.netDeposits), money(r.profit), pct(r.daily)])],
  });
  const s = calc.summary;
  const u = s.byCurrency.USD;
  const i = s.byCurrency.ILS;
  sheets.push({
    name: 'סיכום',
    rows: [['מדד', 'ערך', 'הגדרה'],
      ['עסקאות', num(s.trades), 'מהקנייה הראשונה ועד שהכמות חוזרת לאפס'],
      ['סגורות', num(s.closed), ''], ['פתוחות', num(s.open), ''],
      ['אחוז הצלחה %', pct(s.winRate), 'עסקאות סגורות עם נטו חיובי ÷ כל הסגורות'],
      ['ממוצע ימי החזקה', pct(s.avgDaysClosed), 'עסקאות סגורות בלבד'],
      ['נטו $', money(u.net), 'תמורות פחות השקעות, אחרי כל העמלות'],
      ['עמלות $', money(u.fees), ''], ['נפח קניות $', money(u.buyVolume), ''], ['נפח מכירות $', money(u.sellVolume), ''],
      ['נטו ₪', money(i.net), ''], ['עמלות ₪', money(i.fees), ''],
      ['תשואה מצטברת (TWR) %', pct(calc.performance.twr), 'שרשור תשואות יומיות לפי רישומי השווי'],
      ['הופק', day(calc.today), '']],
  });
  return sheets;
}

// The bytes of the .xlsx file, ready for a download link.
export function portfolioXlsx(state, market) {
  const calc = E.compute(state, market, {});
  return new Blob([zipBytes(workbookParts(portfolioSheets(state, calc)))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

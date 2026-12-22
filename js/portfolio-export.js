// The investments export to Excel: one sheet each for the transactions, trades, holdings, account value and summary.
// Ported from ANAV-OLD scripts/src/98-investments-export.js, column for column: real dates and numbers, percents as percents.
// Amounts kept in agorot/cents (cash, cost, value, profit) are written in shekels/dollars; prices, quantities and the
// average cost are already in price units and are written as they are.
import { PortfolioEngine as E } from './portfolio-engine.js';
import { workbookParts, zipBytes } from './xlsx.js';

const TYPE_LABEL = { buy: 'קנייה', sell: 'מכירה', deposit: 'הפקדה', withdrawal: 'משיכה', fx: 'המרת מט״ח', dividend: 'דיבידנד', fee: 'עמלה' };
const D = d => (d ? { d } : '');
const M = v => (v === null || v === undefined ? '' : { n: v / 100 });
const N = v => (v === null || v === undefined ? '' : { n: v });
const P = v => (v === null || v === undefined || !Number.isFinite(v) ? '' : { p: v / 100 });

export function portfolioSheets(pf, c, today = E.todayIso()) {
  const sheets = [];
  sheets.push({
    name: 'פעולות', table: true,
    rows: [['תאריך', 'פעולה', 'נייר', 'שוק', 'מטבע', 'כמות', 'מחיר', 'עמלה', 'שער דולר', 'השפעה על מזומן ₪', 'השפעה על מזומן $', 'רווח ממומש', 'רווח ממומש ₪', 'מזהה עסקה', 'הערה'],
      ...E.ordered(pf.transactions).map(t => {
        const i = c.txInfo[t.id] || {};
        const tr = t.type === 'buy' || t.type === 'sell';
        const ins = tr ? E.instrumentOf(pf, t.symbol) : null;
        const f = Object.fromEntries(i.cash || []);
        return [D(t.date), TYPE_LABEL[t.type], t.symbol || '', ins ? E.MARKETS[ins.market].label : '', ins ? ins.currency : t.type === 'fx' ? t.from : t.currency,
          tr ? N(t.qty) : '', tr ? N(t.price) : t.type === 'fx' ? N(t.rate) : '', tr ? N(t.fee) : '', N(t.fxRate), M(f.ILS), M(f.USD),
          M(i.realized), M(i.realizedIls), i.tradeId || '', t.note];
      })],
  });
  sheets.push({
    name: 'עסקאות', table: true,
    rows: [['נייר', 'מצב', 'פתיחה', 'סגירה', 'ימים', 'קניות', 'מכירות', 'כמות מרבית', 'השקעה', 'תמורה', 'עמלות', 'נטו', 'ברוטו', 'תשואה', 'מטבע'],
      ...c.trades.map(t => [t.symbol, t.status === 'open' ? 'פתוחה' : 'סגורה', D(t.startDate), D(t.endDate), N(t.days), N(t.buys), N(t.sells), N(t.maxQty),
        M(t.buyCost), M(t.sellProceeds), M(t.fees), M(t.net), M(t.gross), P(t.returnPct), t.currency])],
  });
  sheets.push({
    name: 'אחזקות', table: true,
    rows: [['נייר', 'שוק', 'מטבע', 'כמות', 'עלות ממוצעת', 'עלות', 'מחיר', 'תאריך מחיר', 'שווי', 'רווח לא ממומש', 'רווח %', 'שווי ₪', 'משקל (כולל מזומן)'],
      ...c.holdings.map(h => [h.symbol, E.MARKETS[h.market].label, h.currency, N(h.qty), N(h.avgCost), M(h.cost), N(h.price), D(h.priceAsOf),
        M(h.value), M(h.unrealized), P(h.unrealizedPct), M(h.valueIls), P(h.weight)]),
      [], ['מזומן ₪', M(c.cash.ILS)], ['מזומן $', M(c.cash.USD)], ['שער דולר', N(c.usdIls)], ['שווי תיק ₪', M(c.totalIls)]],
  });
  sheets.push({
    name: 'שווי חשבון', table: true,
    rows: [['תאריך', 'שווי', 'הפקדה / משיכה', 'הפקדות נטו', 'רווח / הפסד', 'שינוי מהרישום הקודם'],
      ...c.performance.rows.map(r => [D(r.date), M(r.value), M(r.flow || null), M(r.netDeposits), M(r.profit), P(r.daily)])],
  });
  const s = c.summary, u = s.byCurrency.USD, i = s.byCurrency.ILS;
  sheets.push({
    name: 'סיכום', table: true,
    rows: [['מדד', 'ערך', 'הגדרה'],
      ['עסקאות', N(s.trades), 'מהקנייה הראשונה ועד שהכמות חוזרת לאפס'], ['סגורות', N(s.closed), ''], ['פתוחות', N(s.open), ''], ['ניירות שונים', N(s.symbols), ''],
      ['אחוז הצלחה', P(s.winRate), 'עסקאות סגורות עם נטו חיובי ÷ כל הסגורות'], ['ממוצע ימי החזקה', N(s.avgDaysClosed), 'עסקאות סגורות בלבד'],
      ['נטו $', M(u.net), 'תמורות פחות השקעות, אחרי כל העמלות'], ['עמלות $', M(u.fees), ''], ['נפח קניות $', M(u.buyVolume), ''], ['נפח מכירות $', M(u.sellVolume), ''],
      ['נטו ₪', M(i.net), ''], ['עמלות ₪', M(i.fees), ''], ['תשואה מצטברת (TWR)', P(c.performance.twr), 'שרשור תשואות יומיות לפי רישומי השווי'], ['הופק', D(today), '']],
  });
  return sheets;
}

// The .xlsx file. The market data is the one the investments screen uses, so prices and the dollar rate match it.
export function portfolioXlsx(pf, market) {
  const c = E.compute(pf, market, {});
  return new Blob([zipBytes(workbookParts(portfolioSheets(pf, c)))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

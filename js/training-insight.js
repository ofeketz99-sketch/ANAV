// A deeper look at the decisions of the training: which strategies worked, in which sectors, and whether going with the market
// did better than going against it. Pure. A strategy is a side with one or two of the reasons that were chosen for it.
import { whysOf } from './training.js';
import { sma, closes } from './indicators.js';

export const LEAST = 3, FEW = 10;   // fewer entries than LEAST are not shown, and fewer than FEW are only a direction to look in
const SECTORS = {
  'טכנולוגיה': 'AAPL ADBE AMAT AMD AVGO CRM CRWD CSCO DDOG DELL DOCU ENPH FSLR HPQ IBM INTC LRCX MRVL MSFT MU NET NOW NVDA ON ORCL PANW PLTR QCOM SEDG SHOP SNOW STX TXN WDC ZM',
  'תקשורת ומדיה': 'AMC CMCSA DIS GOOGL META NFLX PINS SNAP T TTD VZ',
  'צריכה מחזורית': 'ABNB AMZN BBY CCL CHWY CMG CROX DECK DPZ EBAY ETSY F GM GME HD KSS LOW LULU LVS M MAR MCD MGM NKE PTON RCL RIVN SBUX TSLA W WYNN YUM',
  'צריכה בסיסית': 'BYND COST GIS KHC KO MO PEP PG PM TGT WMT',
  'בריאות': 'ABBV AMGN BIIB BMY CVS GILD JNJ LLY MRK MRNA PFE TDOC UNH',
  'פיננסים': 'AXP BAC C COIN GS HOOD JPM MA MS PYPL SCHW SOFI V WFC XYZ',
  'תעשייה ותחבורה': 'BA CAT DAL DE FDX GE HON LMT LUV LYFT MMM PLUG RTX UAL UBER UPS',
  'אנרגיה': 'APA COP CVX DVN HAL OXY SLB VLO',
  'חומרי גלם': 'AA CLF DD DOW FCX NEM NUE',
};
const BY = new Map(Object.entries(SECTORS).flatMap(([name, list]) => list.split(' ').map(s => [s, name])));
export const sectorOf = symbol => BY.get(symbol) || 'אחר';

/** The market on a day, from the bars of the S&P 500: 'up' over its 200 day average, 'down' under it, null when it is not known. */
export function marketOn(bars) {
  const v = closes(bars), avg = sma(v, 200), at = new Map(bars.map((b, i) => [b[0], avg[i] === null ? null : v[i] > avg[i] ? 'up' : 'down']));
  return date => at.get(date) ?? null;
}
const entered = r => r.act === 'enter' && !['unfilled', 'void'].includes(r.out.kind);
const measure = (name, list) => ({ name, n: list.length, win: list.length ? list.filter(r => r.out.r > 0).length / list.length : null, avg: list.length ? list.reduce((s, r) => s + r.out.r, 0) / list.length : null, total: list.reduce((s, r) => s + r.out.r, 0) });
function group(list, nameOf) {
  const by = new Map();
  for (const r of list) for (const name of [nameOf(r)].flat()) if (name) by.set(name, [...(by.get(name) || []), r]);
  return by;
}
/** The strategies with enough entries, the best first. Two that hold the very same entries are one: the fuller name stays. */
export function strategies(list) {
  const by = group(list, r => {
    const side = r.side > 0 ? 'לונג' : 'שורט', all = whysOf(r.side).enter, tags = all.filter(t => (r.tags || []).includes(t)), out = tags.map(t => `${side}: ${t}`);
    for (let i = 0; i < tags.length; i++) for (let k = i + 1; k < tags.length; k++) out.push(`${side}: ${tags[i]} + ${tags[k]}`);
    return out;
  });
  const same = new Map();
  for (const [name, l] of by) if (l.length >= LEAST) { const key = l.map(r => r.id).join(), was = same.get(key); if (!was || name.length > was.length) same.set(key, name); }
  return [...same.values()].map(name => measure(name, by.get(name))).sort((a, b) => b.avg - a.avg || b.n - a.n);
}
/** on(date): marketOn, or null while the prices of the index are not here. */
export function insight(rounds, on = null) {
  const list = rounds.filter(entered), all = strategies(list), rows = (names, nameOf) => { const by = group(list, nameOf); return names.map(n => measure(n, by.get(n) || [])); };
  const trend = r => r.why?.signs?.find(([t]) => t.endsWith('ממוצע 200'))?.[1];   // is the paper itself on the side of the plan
  const side = r => { const m = on?.(r.date); return m && ((m === 'up') === (r.side > 0) ? 'עם השוק' : 'נגד השוק'); };
  return {
    n: list.length, worked: all.filter(x => x.avg > 0), failed: all.filter(x => x.avg <= 0).reverse(),
    sectors: [...group(list, r => sectorOf(r.symbol))].map(([n, l]) => measure(n, l)).sort((a, b) => (b.n >= LEAST) - (a.n >= LEAST) || b.avg - a.avg),
    market: on ? rows(['שוק עולה', 'שוק יורד'], r => { const m = on(r.date); return m && (m === 'up' ? 'שוק עולה' : 'שוק יורד'); }) : null,
    against: on ? rows(['עם השוק', 'נגד השוק'], side) : null,
    trend: rows(['עם מגמת המניה', 'נגד מגמת המניה'], r => { const t = trend(r); return t === undefined ? null : t ? 'עם מגמת המניה' : 'נגד מגמת המניה'; }),
  };
}
/** Which of two did better, in words. The words depend on the average result, and on enough entries on both sides. */
export function better([a, b]) {
  if (a.n < LEAST || b.n < LEAST) return `אין עדיין מספיק כניסות להשוואה (צריך לפחות ${LEAST} בכל צד).`;
  const d = a.avg - b.avg, few = Math.min(a.n, b.n) < FEW ? ' מעט כניסות, ולכן זה כיוון לבדיקה בלבד.' : '';
  return (Math.abs(d) < 0.1 ? 'התוצאה הממוצעת כמעט זהה.' : `התוצאה הממוצעת טובה יותר ${d > 0 ? a.name : b.name}.`) + few;
}

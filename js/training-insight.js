// A deeper look at the decisions of the training: which strategies worked, in which sectors, and whether going with the market
// did better than going against it. Pure. A strategy is a side with one or two of the reasons that were chosen for it.
import { whysOf, SIGNALS, signalTag, pointsOf } from './training.js';
import { sma, closes } from './indicators.js';
import { study, entryR, randomR } from './training-plans.js';

export const LEAST = 3, FEW = 10;   // fewer entries than LEAST are not shown, and fewer than FEW are only a direction to look in
const SECTORS = {
  'טכנולוגיה': 'AAPL ACN ADBE ADI ADP ADSK AFRM AI AKAM AMAT AMD ANET APH APP AVGO CDNS CDW CIEN COHR CRM CRWD CSCO CTSH DBX DDOG DELL DOCU ENPH EPAM ESTC FFIV FICO FSLR FTNT GDDY GEN GLW GTLB HPE HPQ HUBS IBM INTC INTU IONQ IT KEYS KLAC LITE LRCX MANH MCHP MDB MPWR MRVL MSFT MSI MSTR MU NET NOW NTAP NVDA OKTA ON ORCL PANW PATH PAYC PAYX PCTY PLTR PTC QCOM RBLX ROP RUN S SEDG SHOP SMCI SNOW SNPS STX SWKS TEAM TER TTWO TWLO TXN TYL U UPST VRSN WDAY WDC ZBRA ZM ZS',
  'תקשורת ומדיה': 'AMC CHTR CMCSA DIS FOXA GOOGL LYV META MTCH NFLX OMC PINS SIRI SNAP T TMUS TTD VZ Z',
  'צריכה מחזורית': 'ABNB AEO AMZN ANF AZO BBWI BBY BKNG BURL CCL CHWY CMG CROX CVNA CZR DASH DECK DHI DKNG DKS DPZ DRI EBAY ETSY EXPE F FIVE GAP GM GME GPC GRMN HAS HD HLT KMX KSS LCID LEN LOW LULU LVS M MAR MCD MGM NCLH NKE ORLY PENN PHM PTON PVH RCL RH RIVN RL ROST SBUX TJX TOL TPR TSCO TSLA TXRH ULTA VFC W WEN WHR WING WSM WYNN YUM',
  'צריכה בסיסית': 'ADM BJ BYND CAG CELH CHD CL CLX COST CPB DG DLTR EL ELF GIS HRL HSY KDP KHC KMB KO KR MDLZ MNST MO PEP PG PM SFM SJM STZ SYY TAP TGT TSN WMT',
  'בריאות': 'A ABBV ABT ALGN ALNY AMGN BAX BDX BIIB BMRN BMY BSX CAH CI CNC COR CRSP CVS DHR DVA DXCM ELV EW GILD HCA HUM IDXX ILMN INCY IQV ISRG JNJ LH LLY MCK MDT MOH MRK MRNA MTD NBIX PFE PODD REGN RMD SYK TDOC THC TMO UHS UNH VEEV VRTX VTRS WAT ZBH ZTS',
  'פיננסים': 'AFL AIG ALL ALLY APO ARES AXP BAC BLK BRK.B BX C CB CFG CME COF COIN FIS FITB GPN GS HBAN HIG HOOD IBKR ICE JPM KEY KKR MA MARA MCO MET MS MSCI MTB NDAQ PGR PNC PRU PYPL RF RIOT SCHW SOFI SPGI STT SYF TFC TROW TRV USB V WAL WFC XYZ ZION',
  'תעשייה ותחבורה': 'AAL ALK AXON BA BE BLDR CARR CAT CHRW CMI CPRT CSX CTAS DAL DE DOV EFX EMR ETN EXPD FAST FDX GD GE GNRC GWW HII HON HWM IR ITW JBHT JCI LDOS LHX LMT LUV LYFT MAS MMM NOC NSC ODFL OTIS PCAR PH PLUG PWR ROK RTX SWK TDG TT TXT UAL UBER UNP UPS URI VRT WM XPO',
  'אנרגיה': 'APA AR BKR BTU COP CVX DVN EOG EQT FANG HAL KMI LNG MPC MUR OKE OVV OXY PBF PSX RIG RRC SLB SM TRGP VLO WMB XOM',
  'חומרי גלם': 'AA ALB APD CF CLF CTVA DD DOW ECL FCX IFF IP LIN LYB MLM MOS NEM NUE PPG RS SHW STLD VMC',
  'תשתיות ונדל״ן': 'AEP AMT CCI CEG D DLR DUK ED EQIX EXC NEE NRG O PCG PLD PSA SO SPG VICI VST WELL WY XEL',
};
const BY = new Map(Object.entries(SECTORS).flatMap(([name, list]) => list.split(' ').map(s => [s, name])));
export const sectorOf = symbol => BY.get(symbol) || 'אחר';

/** The market on a day, from the bars of the S&P 500: 'up' over its 200 day average, 'down' under it, null when it is not known. */
export function marketOn(bars) {
  const v = closes(bars), avg = sma(v, 200), at = new Map(bars.map((b, i) => [b[0], avg[i] === null ? null : v[i] > avg[i] ? 'up' : 'down']));
  return date => at.get(date) ?? null;
}
const entered = r => r.act === 'enter' && !['unfilled', 'void'].includes(r.out.kind);
const measure = (name, list) => ({ name, n: list.length, win: list.length ? list.filter(r => r.out.r > 0).length / list.length : null, avg: list.length ? list.reduce((s, r) => s + r.out.r, 0) / list.length : null, total: list.reduce((s, r) => s + r.out.r, 0), edge: list.length ? list.reduce((s, r) => s + entryR(r) - randomR(r), 0) / list.length : null });
function group(list, nameOf) {
  const by = new Map();
  for (const r of list) for (const name of [nameOf(r)].flat()) if (name) by.set(name, [...(by.get(name) || []), r]);
  return by;
}
/** The reasons and the pairs of them with enough entries, the best against a random entry first. sure: over what the best of dozens gives by chance. Two that hold the very same entries are one: the fuller name stays. */
export function strategies(list) {
  const by = group(list, r => {
    const side = r.side > 0 ? 'לונג' : 'שורט', all = whysOf(r.side).enter, tags = all.filter(t => (r.tags || []).includes(t)), out = tags.map(t => `${side}: ${t}`);
    for (let i = 0; i < tags.length; i++) for (let k = i + 1; k < tags.length; k++) out.push(`${side}: ${tags[i]} + ${tags[k]}`);
    return out;
  });
  const same = new Map();
  for (const [name, l] of by) if (l.length >= LEAST) { const key = l.map(r => r.id).join(), was = same.get(key); if (!was || name.length > was.length) same.set(key, name); }
  return [...same.values()].map(name => { const x = study(by.get(name), true); return { ...measure(name, by.get(name)), avg: x.avg, edge: x.edge, sure: x.state === 'holds' }; }).sort((a, b) => b.edge - a.edge || b.n - a.n);
}
// ── The first stop ──
const range = t => `\u2066${t}%\u2069`;   // a range of numbers reads from left to right also inside Hebrew
export const BANDS = [[3, 'עד 3%'], [5, range('3–5')], [8, range('5–8')], [12, range('8–12')], [Infinity, 'מעל 12%']];
/** How far the first stop stood from the entry, in %. A stop that was moved later does not change it. */
export const stopOf = r => 100 * Math.abs(r.entry - r.stop) / r.entry;
const bandOf = r => { const v = Number(stopOf(r).toFixed(2)); return BANDS.find(([to]) => v <= to)[1]; };
const at = (list, q) => { const v = list.toSorted((a, b) => a - b); return v.length ? v[Math.max(0, Math.ceil(q * v.length) - 1)] : null; };
/** Whether one group did better than the other by more than chance usually gives: enough entries in both, and a gap of
 *  over 2.5 standard errors (more than the usual 2, because the best of several groups is the one that is checked). */
export function sure(a, b) {
  if (a.length < FEW || b.length < FEW) return false;
  const m = l => l.reduce((s, x) => s + x, 0) / l.length, v = l => { const k = m(l); return l.reduce((s, x) => s + (x - k) ** 2, 0) / (l.length - 1) / l.length; };
  return m(a) - m(b) > 2.5 * Math.sqrt(v(a) + v(b));
}
const rs = l => l.map(r => r.out.r);
/** The entries by the distance of the first stop. R is measured against the risk, so a near stop and a far one are compared fairly.
 *  room: the distance that four of five gaining entries never went past on their way. */
export function stopStudy(list) {
  const by = group(list, bandOf), lost = r => r.out.kind === 'stop' && r.out.r <= 0;
  const bands = BANDS.map(([, name]) => { const l = by.get(name) || []; return { ...measure(name, l), hit: l.length ? l.filter(lost).length / l.length : null }; });
  // A band with a gain on enough entries comes before a higher average that rests on a few.
  const top = least => bands.filter(b => b.n >= least).sort((a, b) => b.avg - a.avg)[0] || null, solid = top(FEW), best = solid?.avg > 0 ? solid : top(LEAST), won = list.filter(r => r.out.r > 0 && Number.isFinite(r.out.worst));
  return {
    bands, best, sure: !!best && sure(rs(by.get(best.name)), rs(list.filter(r => bandOf(r) !== best.name))), usual: at(list.map(stopOf), 0.5),
    hit: list.length ? list.filter(lost).length / list.length : null, won: won.length, room: won.length >= LEAST ? at(won.map(r => Math.abs(r.out.worst) * stopOf(r)), 0.8) : null,
  };
}

// ── The indicators ──
// The signs of the day of the decision, as judge() words them; and the reason that says that the user leaned on it.
const SIGNS = [['ממוצע 50', /^המחיר.*ממוצע 50$/], ['ממוצע 20 מול 50', /^ממוצע 20 /], ['ממוצע 200', /^המחיר.*ממוצע 200$/], ['ממוצע 50 מול 200', /^צלב/], ['RSI', /^RSI/], ['MACD', /MACD/], ['Stoch RSI', /^Stoch RSI/]];
/** For each indicator: the entries it supported (yes), those it was against (no), the gap between their averages, and those where
 *  the user chose it as a reason (marked, null when it is not one of the reasons). The most helpful first. */
export function indicators(list) {
  return SIGNS.map(([name, re]) => {
    const said = r => r.why?.signs?.find(([t]) => re.test(t))?.[1], yes = list.filter(r => said(r) === 1 || said(r) === true), no = list.filter(r => said(r) === 0 || said(r) === false);
    const a = measure('בעד', yes), b = measure('נגד', no), ok = a.n >= LEAST && b.n >= LEAST;
    return { name, yes: a, no: b, gap: ok ? a.avg - b.avg : null, sure: ok && sure(rs(yes), rs(no)), marked: SIGNALS.includes(name) ? measure('סומן', list.filter(r => (r.tags || []).includes(signalTag(name, 'enter')))) : null };
  }).sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity) || b.yes.n - a.yes.n);
}
/** The indicator to name as the most helpful: with enough entries on both sides if there is one. */
export const helper = list => list.find(q => q.gap > 0 && Math.min(q.yes.n, q.no.n) >= FEW) || list.find(q => q.gap > 0) || null;
/** on(date): marketOn, or null while the prices of the index are not here. */
export function insight(rounds, on = null) {
  const list = rounds.filter(entered), all = strategies(list), rows = (names, nameOf) => { const by = group(list, nameOf); return names.map(n => measure(n, by.get(n) || [])); };
  const trend = r => r.why?.signs?.find(([t]) => t.endsWith('ממוצע 200'))?.[1];   // is the paper itself on the side of the plan
  const side = r => { const m = on?.(r.date); return m && ((m === 'up') === (r.side > 0) ? 'עם השוק' : 'נגד השוק'); };
  return {
    n: list.length, all: measure('הכול', list), stops: stopStudy(list), signs: indicators(list),
    worked: all.filter(x => x.edge > 0), failed: all.filter(x => x.edge <= 0).reverse(),
    sectors: [...group(list, r => sectorOf(r.symbol))].map(([n, l]) => measure(n, l)).sort((a, b) => (b.n >= LEAST) - (a.n >= LEAST) || b.avg - a.avg),
    sides: rows(['לונג', 'שורט'], r => (r.side > 0 ? 'לונג' : 'שורט')),
    market: on ? rows(['שוק עולה', 'שוק יורד'], r => { const m = on(r.date); return m && (m === 'up' ? 'שוק עולה' : 'שוק יורד'); }) : null,
    against: on ? rows(['עם השוק', 'נגד השוק'], side) : null,
    trend: rows(['עם מגמת המניה', 'נגד מגמת המניה'], r => { const t = trend(r); return t === undefined ? null : t ? 'עם מגמת המניה' : 'נגד מגמת המניה'; }),
  };
}
/** How the user did before with what is chosen now: a line for the choice itself, and one for each of its reasons.
 *  pick: 1 long, -1 short, 0 pass; undefined: a line for each of the three. good: entries that gained, or passes that were right. */
export function past(rounds, pick, tags = []) {
  const line = (name, k, tag) => {
    const list = rounds.filter(r => (k ? entered(r) && r.side === k : r.act === 'pass' && pointsOf(r) !== null) && (!tag || (r.tags || []).includes(tag)));
    return { name, pass: !k, n: list.length, good: list.filter(r => (k ? r.out.r > 0 : pointsOf(r) === 100)).length, avg: k && list.length ? list.reduce((s, r) => s + r.out.r, 0) / list.length : null };
  };
  const all = [['כל הלונגים', 1], ['כל השורטים', -1], ['כל הוויתורים', 0]];
  return pick === undefined ? all.map(([name, k]) => line(name, k)) : [...tags.map(t => line(t, pick, t)), line(all.find(x => x[1] === pick)[0], pick)];
}
/** Which of two did better, in words. An average can be higher only because that side is easier, also for one who enters at random, so what
 *  decides is the gap from a random entry (edge), and the average is said beside it. Only with enough entries on both sides. */
export function better([a, b]) {
  if (a.n < LEAST || b.n < LEAST) return `אין עדיין מספיק כניסות להשוואה (צריך לפחות ${LEAST} בכל צד).`;
  const few = Math.min(a.n, b.n) < FEW ? ' מעט כניסות, ולכן זה כיוון לבדיקה בלבד.' : '', r = v => `\u2066${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}R\u2069`, gap = k => (Math.abs(a[k] - b[k]) < 0.1 ? null : a[k] > b[k] ? a : b);
  const avg = gap('avg'), edge = gap('edge'), beside = x => `${r(x.edge)} לעומת ${r((x === a ? b : a).edge)}`;
  const say = !edge ? (avg ? `הממוצע גבוה יותר ${avg.name}, אבל מול כניסה אקראית כמעט אין הבדל (${beside(avg)}).` : 'התוצאה כמעט זהה, גם בממוצע וגם מול כניסה אקראית.')
    : !avg ? `הממוצע כמעט זהה, אבל מול כניסה אקראית היתרון גדול יותר ${edge.name} (${beside(edge)}).`
      : avg === edge ? `התוצאה טובה יותר ${edge.name}, בממוצע וגם מול כניסה אקראית (${beside(edge)}).` : `הממוצע גבוה יותר ${avg.name}, אבל מול כניסה אקראית היתרון גדול יותר ${edge.name} (${beside(edge)}).`;
  return say + few;
}

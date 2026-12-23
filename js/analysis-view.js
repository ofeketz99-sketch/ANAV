// Two screens of the investments that read daily prices: the analysis of trades (what happened while a paper was held and
// after it was sold), and the value of the portfolio day by day, computed from the log. The numbers come from
// trade-analysis.js and daily-performance.js; this file shows them, and keeps a trade's plan and a paper's details.
import { ask } from './ask.js';
import { openSheet } from './sheet.js';
import { timeChart, tradeChart, full, dayLabel } from './charts.js';
import { PortfolioEngine as E } from './portfolio-engine.js';
import { TradeAnalysis } from './trade-analysis.js';
import { PeriodFilter } from './period.js';
import { DailyPerformance } from './daily-performance.js';
import { MarketData } from './market-data.js';
import { PositionQuote } from './position-quote.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const DASH = '–', P = TradeAnalysis.PATTERNS;
export const KIND_LABEL = { stock: 'מניה', etf: 'קרן סל', crypto: 'קריפטו', bond: 'אג״ח', fund: 'קרן', other: 'אחר' };
const EXIT_LABEL = { target: 'יצאה ביעד', stop: 'יצאה בסטופ', 'below-stop': 'יצאה מתחת לסטופ', 'before-target': 'יצאה לפני היעד', 'above-stop': 'יצאה מעל הסטופ', 'no-levels': 'בלי יעד וסטופ' };
const HOLD_LABEL = { shorter: 'קצרה מהמתוכנן', longer: 'ארוכה מהמתוכנן', 'as-planned': 'לפי התכנון', 'over-plan': 'פתוחה מעבר לתכנון', 'within-plan': 'פתוחה, בתוך התכנון' };
const kpi = (label, value, note = '') => `<article class="card kpi"><span class="kpi-label">${label}</span><strong class="kpi-value">${value}</strong>${note ? `<small class="kpi-note">${note}</small>` : ''}</article>`;
const one = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 1 });
/** A signed percentage in its colour. */
export function change(v) {
  if (!Number.isFinite(v)) return DASH;
  const t = one.format(Math.abs(v));
  return `<bdi dir="ltr" class="${t === '0' ? '' : v > 0 ? 'is-gain' : 'is-loss'}">${t === '0' ? '' : v > 0 ? '+' : '−'}${t}%</bdi>`;
}
const gain = (minor, cur) => (minor === null || minor === undefined ? DASH : `<bdi class="${minor > 0 ? 'is-gain' : minor < 0 ? 'is-loss' : ''}">${full(minor, cur)}</bdi>`);
const none = t => `<section class="card empty-card"><h2>${t[0]}</h2><p class="sub">${t[1]}</p></section>`;

/** ctx: portfolio(), compute(), setPortfolio(next), ui(), setUi(patch), period(view), history, money(minor in shekels), quotes() */
export function createAnalysis(ctx) {
  const { history } = ctx, ui = () => ({ customDays: 63, ...ctx.ui() });
  let pattern = '', open = null;
  const loading = () => (history.status.running ? `<span class="ch-loading">נטענים מחירים ${history.status.done}/${history.status.total}</span>` : '');
  function status(text, missing, act) {
    const s = history.status, name = missing ? 'טעינת המחירים החסרים' : 'המחירים עדכניים';
    return `<div class="hist-line" role="status"><span>${text}</span>${loading()}${s.message ? `<span class="is-loss">${esc(s.message)}</span>` : ''}<button type="button" class="btn-ghost" data-${act}${s.running || !missing ? ' disabled' : ''}>${name}</button></div>`;
  }
  const analyses = list => {
    const byId = Object.fromEntries(ctx.portfolio().transactions.map(t => [t.id, t]));
    return list.map(t => TradeAnalysis.analyze(t, t.txIds.map(id => byId[id]).filter(Boolean), history.bars[t.symbol]?.bars || [], { today: E.todayIso(), customDays: ui().customDays }));
  };

  // ── ניתוח עסקאות ──
  function renderAnalysis() {
    const box = $('analysisBody'), r = ctx.compute();
    if (!r.trades.length) { box.innerHTML = none(['אין עדיין עסקאות לניתוח', 'הניתוח נבנה מהעסקאות בלוג וממחירי העבר של כל נייר.']); return; }
    const per = ctx.period('analysis'), list = analyses(r.trades.filter(t => PeriodFilter.tradeIn(per, t))), sum = TradeAnalysis.summarize(list);
    const want = Object.keys(history.needs()), have = want.filter(s => history.bars[s]?.bars?.length), bad = want.filter(s => history.bars[s]?.error && !history.bars[s].bars?.length), miss = history.missing().papers.length;
    const after = k => (sum.after[k] ? change(sum.after[k].pct) : DASH);
    if (pattern && !sum.counts[pattern]) pattern = '';
    const rows = list.filter(a => !pattern || a.patterns.includes(pattern)).sort((a, b) => ((b.endDate || '9') > (a.endDate || '9') ? 1 : -1));
    box.innerHTML = `<section class="kpis" aria-label="סיכום הניתוח">${kpi('עלייה מרבית בהחזקה', change(sum.avgMfe), 'ממוצע לעסקאות סגורות')}${kpi('ירידה מרבית בהחזקה', change(sum.avgMae), 'ממוצע לעסקאות סגורות')}
        ${kpi('אחרי המכירה', `<span class="kpi-three">${[['d1', 'יום'], ['w1', 'שבוע'], ['m1', 'חודש']].map(([k, l]) => `<span>${after(k)}<small>${l}</small></span>`).join('')}</span>`, 'כמה זז המחיר בממוצע')}${kpi('עסקאות עם מחירים', `${sum.withHistory} מתוך ${sum.closed}`, 'עסקאות סגורות')}</section>
      <section class="card"><div class="card-head"><h2>העסקאות</h2></div>
        ${status(`מחירי עבר: ${have.length} מתוך ${want.length} ניירות${bad.length ? ' · לא נמצאו: ' + bad.map(esc).join(', ') : ''}`, miss, 'hist-load')}
        <div class="inv-chips" role="group" aria-label="דפוסים"><button type="button" class="inv-chip" data-pattern="" aria-pressed="${!pattern}">הכול (${list.length})</button>${Object.entries(P).filter(([k]) => sum.counts[k]).map(([k, p]) => `<button type="button" class="inv-chip" data-pattern="${k}" aria-pressed="${pattern === k}" title="${esc(p.def)}">${p.label} (${sum.counts[k]})</button>`).join('')}</div>
        ${pattern ? `<p class="pattern-def">${esc(P[pattern].def)}</p>` : ''}
        ${rows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>סימול</th><th>תקופה</th><th>ימים</th><th>נטו</th><th>עלייה מרבית</th><th>ירידה מרבית</th><th>אחרי יום</th><th>אחרי שבוע</th><th>אחרי חודש</th><th>תוכנית</th></tr></thead><tbody>${rows.map(a => `<tr class="is-link" data-trade="${esc(a.tradeId)}" tabindex="0" role="button">
          <td><b dir="ltr">${esc(a.symbol)}</b>${a.status === 'open' ? '<small class="cell-note">פתוחה</small>' : ''}</td><td>${dayLabel(a.startDate)} – ${a.endDate ? dayLabel(a.endDate) : 'היום'}</td><td class="num">${a.days}</td><td class="num">${a.status === 'closed' ? gain(a.net, a.currency) : DASH}</td>
          <td class="num">${a.mfe ? change(a.mfe.pct) : DASH}</td><td class="num">${a.mae ? change(a.mae.pct) : DASH}</td>${['d1', 'w1', 'm1'].map(k => `<td class="num">${a.after[k] ? change(a.after[k].pct) : DASH}</td>`).join('')}<td>${a.plan ? EXIT_LABEL[a.adherence.exit] || 'נקבעה' : DASH}</td></tr>`).join('')}</tbody></table></div>` : `<p class="ch-none">אין עסקאות בתקופה הזו.</p>`}
        <details class="explain"><summary>איך זה מחושב</summary><ul><li><b>עלייה וירידה מרבית:</b> המחיר הגבוה והנמוך ביותר בימי ההחזקה, מול מחיר הכניסה הממוצע. בימי הכניסה והיציאה השיא עשוי להיות לפני הקנייה או אחרי המכירה.</li><li><b>אחרי המכירה:</b> מחיר הסגירה 1, 5 ו־21 ימי מסחר אחרי כל מכירה, מול מחיר המכירה, לפי הכמות שנמכרה.</li>${Object.values(P).map(p => `<li><b>${p.label}:</b> ${esc(p.def)}</li>`).join('')}</ul></details></section>`;
    if (open) drawTrade();
  }

  // ── One trade ──
  function openTrade(id) {
    const t = ctx.compute().trades.find(x => x.id === id);
    if (!t) return;
    const sheet = openSheet({ title: t.symbol, wide: true, onClose: () => { open = null; } });
    open = { id, sheet };
    drawTrade(true);
    sheet.body.addEventListener('submit', savePlan);
    sheet.body.addEventListener('change', e => {
      if (!e.target.matches('[data-custom-days]')) return;
      const v = Math.round(Number(e.target.value));
      if (!(v >= 1 && v <= 365)) return;
      ctx.setUi({ customDays: v });
      drawTrade();
      history.load([t.symbol]);
    });
    history.load([t.symbol]);
  }
  function drawTrade(first) {
    const { id, sheet } = open, t = ctx.compute().trades.find(x => x.id === id);
    if (!t) { sheet.close(); return; }
    // What is being typed in the plan is not redrawn; its numbers follow when it is saved.
    const form = sheet.body.querySelector('form'), typed = !first && form && [...form.elements].filter(x => x.name).map(x => [x.name, x.value]), focus = document.activeElement?.name, scroll = sheet.body.scrollTop;
    const a = analyses([t])[0], cur = t.currency, H = history.bars[t.symbol], byId = Object.fromEntries(ctx.portfolio().transactions.map(x => [x.id, x])), p = a.plan || {}, days = ui().customDays;
    sheet.rename(`${t.symbol} · ${t.status === 'open' ? 'עסקה פתוחה' : 'עסקה סגורה'}`, `${dayLabel(t.startDate)} – ${t.endDate ? dayLabel(t.endDate) : 'היום'} · ${t.buys} קניות · ${t.sells} מכירות`);
    const after = k => (a.after[k] ? change(a.after[k].pct) : DASH), chips = [];
    if (a.plan) {
      if (a.adherence.exit) chips.push(EXIT_LABEL[a.adherence.exit]);
      if (a.adherence.targetReached) chips.push('היעד הושג ב־' + dayLabel(a.adherence.targetReached.date)); else if (a.adherence.targetReached === false) chips.push('היעד לא הושג בזמן ההחזקה');
      if (a.adherence.stopTouched) chips.push('המחיר נגע בסטופ ב־' + dayLabel(a.adherence.stopTouched.date));
      if (a.adherence.holding) chips.push('החזקה ' + HOLD_LABEL[a.adherence.holding]);
    }
    const W = Math.max(280, sheet.body.clientWidth - 8), kept = k => (a.hypothetical[k] ? gain(a.hypothetical[k].diff, cur) : DASH);
    const f = (name, label, input, wide) => `<label${wide ? ' class="is-wide"' : ''}>${label}${input}</label>`, val = v => esc(v ?? '');
    sheet.body.innerHTML = `<section class="kpis">${kpi(t.status === 'closed' ? 'תוצאה' : 'מומש עד כה', gain(t.status === 'closed' ? t.net : t.realized, cur), t.status === 'closed' ? `אחרי עמלות${t.returnPct === null ? '' : ' · ' + change(t.returnPct)}` : 'העסקה פתוחה')}${kpi('משך ההחזקה', `${t.days} ימים`, p.horizonDays ? `מתוכנן: ${p.horizonDays} ימים` : '')}${kpi('עלייה מרבית', a.mfe ? change(a.mfe.pct) : DASH, a.mfe ? dayLabel(a.mfe.date) : '')}${kpi('ירידה מרבית', a.mae ? change(a.mae.pct) : DASH, a.mae ? dayLabel(a.mae.date) : '')}</section>
      <div class="sheet-part">${H?.bars?.length ? tradeChart({ bars: TradeAnalysis.scaleBars(H.bars, a.scale.factor), trade: t, txs: t.txIds.map(x => byId[x]).filter(x => x && (x.type === 'buy' || x.type === 'sell')), plan: p, today: E.todayIso(), width: W, sign: cur === 'USD' ? '$' : '₪' }) : `<p class="ch-none">${history.status.running ? 'המחירים נטענים…' : esc(H?.error || history.status.message || 'אין מחירי עבר לנייר הזה.')}</p>`}</div>
      ${t.sells ? `<div class="sheet-part"><h3>מה קרה אחרי המכירה</h3><div class="table-wrap"><table class="table"><thead><tr><th>מכירה</th><th>כמות</th><th>מחיר</th><th>אחרי יום</th><th>אחרי שבוע</th><th>אחרי חודש</th><th><label class="days-in">אחרי <input type="number" min="1" max="365" value="${days}" data-custom-days aria-label="מספר ימים" /> ימים</label></th></tr></thead><tbody>${a.exits.map(e => `<tr><td>${dayLabel(e.date)}</td><td class="num">${one.format(e.qty)}</td><td class="num"><bdi>${full(E.cents(e.price), cur)}</bdi></td>${['d1', 'w1', 'm1', 'custom'].map(k => `<td class="num">${e.after[k] ? change(e.after[k].pct) + `<small class="cell-note"><bdi>${full(E.cents(e.after[k].close), cur)}</bdi></small>` : DASH}</td>`).join('')}</tr>`).join('')}
          ${a.exits.length > 1 ? `<tr><td><b>יחד</b></td><td></td><td></td>${['d1', 'w1', 'm1', 'custom'].map(k => `<td class="num">${after(k)}</td>`).join('')}</tr>` : ''}<tr><td colspan="3">אילו הכמות הייתה נשארת</td>${['d1', 'w1', 'm1', 'custom'].map(k => `<td class="num">${kept(k)}</td>`).join('')}</tr></tbody></table></div><p class="sheet-note">השורה האחרונה היא השוואה בלבד: מכירה במחיר הסגירה של אותו יום, בלי עמלות, דיבידנדים ומס.</p></div>` : ''}
      <form class="sheet-part"><h3>תוכנית המסחר</h3>${chips.length ? `<div class="plan-chips">${chips.map(c => `<span>${esc(c)}</span>`).join('')}</div>` : ''}<div class="fields">
        ${f('target', `יעד (${cur === 'USD' ? '$' : '₪'})`, `<input name="target" type="number" min="0" step="any" inputmode="decimal" value="${val(p.target)}" />`)}${f('stop', `סטופ (${cur === 'USD' ? '$' : '₪'})`, `<input name="stop" type="number" min="0" step="any" inputmode="decimal" value="${val(p.stop)}" />`)}
        ${f('horizonDays', 'החזקה מתוכננת (ימים)', `<input name="horizonDays" type="number" min="1" step="1" inputmode="numeric" value="${val(p.horizonDays)}" />`)}${f('tags', 'תגיות, מופרדות בפסיק', `<input name="tags" type="text" maxlength="200" value="${val((p.tags || []).join(', '))}" placeholder="מומנטום, דוחות" />`)}
        ${f('reason', 'סיבת הכניסה', `<textarea name="reason" rows="2" maxlength="600">${val(p.reason)}</textarea>`)}${f('exitReason', 'סיבת היציאה', `<textarea name="exitReason" rows="2" maxlength="600">${val(p.exitReason)}</textarea>`)}</div>
        <p class="note" role="alert"></p><div class="form-actions"><button type="submit" class="btn-primary">שמירת התוכנית</button></div></form>
      <p class="sheet-note">${H?.source ? `מחירי סגירה יומיים מ־${esc((MarketData.SOURCES[H.source] || { label: H.source }).label)}, נטענו ${esc(PositionQuote.when(H.fetchedAt, Date.now()))}.` : ''}${a.scale?.adjusted ? (a.scale.exact ? ` המחירים הותאמו לפיצול של המניה, פי ${a.scale.factor >= 1 ? one.format(a.scale.factor) : '1/' + Math.round(1 / a.scale.factor)}.` : ` המחיר בלוג רחוק ממחיר השוק באותו יום, ולכן מחירי הגרף הוכפלו ב־${a.scale.factor.toFixed(2)}. כדאי לבדוק את המחיר בלוג.`) : ''}</p>`;
    if (typed) for (const [n, v] of typed) { const el = sheet.body.querySelector('form').elements[n]; if (el) { el.value = v; if (n === focus) el.focus(); } }
    sheet.body.scrollTop = scroll;
  }
  function savePlan(e) {
    e.preventDefault();
    const f = e.target.elements, note = e.target.querySelector('.note'), num = n => (f[n].value === '' ? undefined : Number(f[n].value));
    const raw = { reason: f.reason.value, exitReason: f.exitReason.value, tags: f.tags.value, target: num('target'), stop: num('stop'), horizonDays: num('horizonDays') };
    if (['target', 'stop', 'horizonDays'].some(k => raw[k] !== undefined && !(raw[k] > 0))) { note.textContent = 'יעד, סטופ וימים צריכים להיות מספרים חיוביים.'; return; }
    if (raw.target && raw.stop && raw.stop >= raw.target) { note.textContent = 'הסטופ צריך להיות מתחת ליעד.'; return; }
    const pf = ctx.portfolio(), t = ctx.compute().trades.find(x => x.id === open.id), first = t.txIds.find(id => pf.transactions.find(x => x.id === id)?.type === 'buy'), plan = E.normalizePlan(raw);
    ctx.setPortfolio({ ...pf, transactions: pf.transactions.map(x => { if (x.id !== first) return x; const { tradePlan, ...rest } = x; return plan ? { ...rest, tradePlan: plan } : rest; }) });
    drawTrade(true);
    open.sheet.body.querySelector('form .note').textContent = '';
    open.sheet.body.querySelector('form .btn-primary').textContent = plan ? 'התוכנית נשמרה' : 'התוכנית נמחקה';
  }

  // ── A paper's name, sector and kind: for the breakdowns ──
  function openInstrument(symbol) {
    const pf = ctx.portfolio(), i = E.instrumentOf(pf, symbol), sectors = [...new Set(Object.values(pf.instruments).map(x => x.sector).filter(Boolean))].sort();
    const sheet = openSheet({ title: `פרטי ${symbol}`, sub: 'משמשים לחלוקת התיק לפי סקטור וסוג. לא משנים חישובים.', html: `<form><div class="fields"><label>שם<input name="name" type="text" maxlength="80" value="${esc(i.name)}" /></label>
      <label>סקטור<input name="sector" type="text" maxlength="40" list="sectorList" value="${esc(i.sector)}" placeholder="טכנולוגיה" /></label><datalist id="sectorList">${sectors.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <label>סוג<select name="kind"><option value="">לא מוגדר</option>${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}"${i.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div><div class="form-actions"><button type="submit" class="btn-primary">שמירה</button></div></form>` });
    sheet.body.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      const f = e.target.elements, now = ctx.portfolio();
      ctx.setPortfolio({ ...now, instruments: { ...now.instruments, [symbol]: { ...E.instrumentOf(now, symbol), symbol, name: f.name.value.trim(), sector: f.sector.value.trim(), kind: f.kind.value } } });
      sheet.close();
    });
  }

  // ── The dollar rate of the day, for dollar trades that were written without one ──
  const noRate = () => { const pf = ctx.portfolio(); return pf.transactions.filter(t => (t.type === 'buy' || t.type === 'sell') && !t.fxRate && E.instrumentOf(pf, t.symbol).currency === 'USD'); };
  async function fillRates() {
    const list = noRate(), dates = list.map(t => t.date).sort();
    if (!dates.length) return 'לכל פעולות הדולר כבר יש שער.';
    let rates;
    try { rates = Object.entries(await MarketData.providers.fxHistory(TradeAnalysis.addDays(dates[0], -7), dates.at(-1), fetch.bind(globalThis))).sort().map(([d, r]) => [d, r, r, r, r]); } catch (_) { return 'השערים לא נטענו. אפשר לנסות שוב.'; }
    const of = new Map(list.map(t => [t.id, DailyPerformance.lastOnOrBefore(rates, t.date, DailyPerformance.FX_CARRY_DAYS)?.[4]]).filter(([, r]) => r));
    if (!of.size) return 'לא נמצאו שערים לתאריכים האלה.';
    if (!await ask(`למלא את שער הדולר של יום העסקה ב־${of.size} פעולות שנרשמו בלי שער? השערים מהבנק המרכזי האירופי.`, { yes: 'מילוי השערים' })) return '';
    const pf = ctx.portfolio();
    ctx.setPortfolio({ ...pf, transactions: pf.transactions.map(t => (of.has(t.id) ? { ...t, fxRate: of.get(t.id), fxSource: 'ecb' } : t)) });
    return `מולאו שערים ב־${of.size} פעולות.`;
  }

  // ── ביצועים: computed from the log ──
  function renderComputed(box) {
    const r = history.daily(), per = ctx.period('performance'), miss = history.missing(), names = Object.entries(r.missing).sort((a, b) => b[1] - a[1]).map(([s]) => (s === 'USDILS' ? 'שער דולר' : s));
    if (!ctx.portfolio().transactions.length) { box.innerHTML = none(['אין עדיין פעולות', 'השווי היומי מחושב מהפעולות בלוג וממחירי העבר.']); return; }
    const view = r.rows.filter(x => PeriodFilter.has(per, x.date)), whole = view.filter(x => x.value !== null), last = whole.at(-1), moved = view.filter(x => x.daily !== null).at(-1);
    let twr = null;
    for (const x of per.all ? view.slice(1) : view) if (x.daily !== null) twr = ((twr === null ? 1 : 1 + twr / 100) * (1 + x.daily / 100) - 1) * 100;
    const marks = ctx.compute().performance.rows.filter(x => PeriodFilter.has(per, x.date));
    box.innerHTML = `<section class="kpis" aria-label="סיכום הביצועים">${kpi('שווי מחושב', last ? ctx.money(last.value) : DASH, last ? 'לסגירת ' + dayLabel(last.date) : '')}${kpi('תשואה בתקופה', change(twr), 'בלי הפקדות ומשיכות')}${kpi('השינוי היומי האחרון', change(moved?.daily), moved ? dayLabel(moved.date) : '')}${kpi('ימים מלאים', `${whole.length} מתוך ${view.length}`, view.length > whole.length ? 'יום שחסר בו מחיר לא נספר' : '')}</section>
      <section class="card"><div class="card-head"><h2>שווי התיק יום אחר יום</h2></div>${status(names.length ? `חסר מחיר בחלק מהימים: ${esc(names.slice(0, 6).join(', '))}` : r.days ? 'כל הימים מחושבים' : 'מחירי העבר עוד לא נטענו', miss.papers.length || miss.fx, 'hist-load')}<div class="perf-chart"></div>
      <details class="explain"><summary>איך זה מחושב</summary><ul><li>שווי של יום: כמות כפול מחיר הסגירה, בתוספת המזומן, ומה שבדולרים לפי שער הדולר של אותו יום.</li><li>הפקדות ומשיכות לא נספרות כרווח או כהפסד.</li><li>מחיר חסר מושלם ממחיר קודם עד ${DailyPerformance.CARRY_DAYS} ימים אחורה. מעבר לזה היום לא מחושב.</li></ul></details></section>`;
    const plot = box.querySelector('.perf-chart');
    plot.innerHTML = timeChart({ rows: view, lines: [{ key: 'value', label: 'שווי מחושב', color: 'var(--accent)' }], marks, markLabel: 'רישום ברוקר', width: plot.clientWidth, height: 280, money: ctx.money, more: x => (x.daily === null ? [] : [['שינוי יומי', (x.daily >= 0 ? '+' : '−') + one.format(Math.abs(x.daily)) + '%']]), label: 'שווי התיק לאורך זמן' });
  }

  function bind(root) {
    const openRow = e => { const tr = e.target.closest('[data-trade]'); if (tr) { openTrade(tr.dataset.trade); return true; } return false; };
    root.addEventListener('click', e => {
      if (e.target.closest('button, input, a') === null && openRow(e)) return;
      const p = e.target.closest('[data-pattern]');
      if (p) { pattern = p.dataset.pattern; renderAnalysis(); return; }
      if (e.target.closest('[data-hist-load]')) history.load();
      const i = e.target.closest('[data-instrument]');
      if (i) openInstrument(i.dataset.instrument);
    });
    root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-trade]')) { e.preventDefault(); openRow(e); } });
  }
  return { renderAnalysis, renderComputed, openTrade, openInstrument, fillRates, noRate, bind, redraw: () => { if (open) drawTrade(); } };
}

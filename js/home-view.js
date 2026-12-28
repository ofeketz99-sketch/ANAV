// The home screen, opened from the logo: the investments, the charges and what needs handling, in one look. The figures come
// from home-data.js; every card leads to the screen that holds its details. Everything here is in shekels.
import { fitTo } from './fill.js';
import { HomeData as H } from './home-data.js';
import { PeriodFilter } from './period.js';
import { PortfolioEngine as E } from './portfolio-engine.js';
import { BudgetEngine as B } from './budget-engine.js';
import { MarketData } from './market-data.js';
import { valueStory, valuePlot } from './value-chart.js';
import { drawResult, full, dayLabel } from './charts.js';
import { icon } from './icons.js';
import { arrange, layoutOf, placed } from './home-layout.js';
import { isLite } from './lite.js';
import { leanHome } from './lean.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const SPY_KEY = 'anav.home.v1';
const ils = c => full(Math.round(c / 100) * 100, 'ILS');
const one = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 1 });
const pct = v => `<bdi dir="ltr">${v < 0 ? '−' : '+'}${one.format(Math.abs(v))}%</bdi>`;
const colour = (v, good = 1) => (v * good > 0 ? 'is-gain' : v * good < 0 ? 'is-loss' : '');

/** ctx: portfolio (the investments view), budget (the budget view), backupDue() → text or '', saveBackup(), file() → the state of the file in the folder, fixFile(), spend() and trade() open the windows of a new expense and a new action, indexCame() after the index arrived, ui(), setUi(patch), go(hash) */
export function createHome(ctx) {
  const root = document.getElementById('homeBody'), { portfolio, budget } = ctx;
  let data = null, asked = false, spy = null;
  try { spy = JSON.parse(localStorage.getItem(SPY_KEY) || 'null')?.spy || null; } catch (_) { /* fetched again */ }
  const card = (cls, title, hash, side, body) => `<section class="card home-card ${cls}"><div class="card-head"><h2>${hash ? `<button type="button" class="link-btn" data-go="${hash}">${title} ${icon('chevron-left')}</button>` : title}</h2>${side || ''}</div>${body}</section>`;
  const none = (text, hash, label) => `<div class="home-none"><p class="sub">${text}</p>${hash ? `<button type="button" class="btn-ghost is-strong" data-go="${hash}">${label}</button>` : ''}</div>`;
  const facts = list => `<ul class="home-facts">${list.filter(Boolean).map(x => `<li>${x}</li>`).join('')}</ul>`;

  // What the short site shows, on its home and on its performance (lean.js): always this year.
  function yearOf(calc = portfolio.compute()) {
    const today = E.todayIso(), pf = portfolio.portfolio(), has = pf.transactions.length > 0 || pf.snapshots.length > 0, coming = has && portfolio.pricesComing();
    if (!has) return { inv: null, idx: null, coming };
    const source = H.sourceOf(calc.performance.rows, portfolio.history.daily().rows), inv = H.invest({ calc, daily: source === 'broker' ? { rows: [] } : portfolio.history.daily(), source, key: 'year', today });
    return { inv, idx: indexOf(inv), coming };
  }
  const indexOf = i => (i.twr === null || !i.from || i.from === i.asOf ? null : H.benchmark(spy?.bars, portfolio.history.bars.USDILS?.bars, i.from, i.asOf));
  function renderLean() {
    const calc = portfolio.compute(), { inv, coming } = yearOf(calc), stops = portfolio.stops(calc), month = budget.live.now();
    // The value of today where every price is known, and else the last one that is.
    const value = calc.holdings.length || calc.totalIls ? calc.totalIls : inv?.value ?? null;
    const note = !inv ? 'עדיין אין פעולות.' : value !== null ? '' : coming ? 'המחירים נטענים…' : calc.missingPrices.length ? 'חסר מחיר: ' + calc.missingPrices.map(esc).join(', ') : 'חסר שער דולר.';
    root.innerHTML = leanHome({ value, note, day: portfolio.dayMove(calc), year: inv?.twr ?? null, coming, month, open: calc.holdings.map(h => ({ symbol: h.symbol, stop: stops.get(h.symbol) || '', value: h.valueIls, gain: h.unrealized, cur: h.currency })) }, { ils, cents: (v, cur) => full(Math.round(v / 100) * 100, cur) });
    data = null;
    loadIndex(inv);
  }

  function collect() {
    const today = E.todayIso(), pf = portfolio.portfolio(), calc = portfolio.compute(), has = pf.transactions.length > 0 || pf.snapshots.length > 0, key = H.PERIODS[ctx.ui().period] ? ctx.ui().period : 'year';
    const source = H.sourceOf(calc.performance.rows, portfolio.history.daily().rows), p = H.period(key, today);
    const inv = has ? H.invest({ calc, daily: source === 'broker' ? { rows: [] } : portfolio.history.daily(), source, key, today }) : null;
    const start = p.all ? '' : H.dayBefore(p.from), before = has && start ? E.compute(PeriodFilter.upTo(pf, start), PeriodFilter.marketAt(pf, portfolio.history.bars, start, E), {}) : null;
    const state = budget.state(), market = portfolio.market();
    return { today, key, inv, coming: has && portfolio.pricesComing(), bud: H.budget(state, today), mov: has ? H.movers({ calc, before, state: pf, key, today, E }) : null,
      todo: H.todo({ budget: state, calc: has ? calc : null, mk: { quotes: {}, ...market }, file: ctx.file(), today, now: Date.now(), coming: has && portfolio.pricesComing() }) };
  }
  function investCard({ inv: i, key, coming }) {
    const chips = `<span class="inv-chips" role="group" aria-label="תקופת התשואה">${Object.entries(H.PERIODS).map(([k, l]) => `<button type="button" class="inv-chip" data-period="${k}" aria-pressed="${k === key}">${l}</button>`).join('')}</span>`;
    if (!i) return card('', 'תשואת ההשקעות', '#portfolio/log', '', none('עדיין אין פעולות או רישומי שווי.', '#portfolio/log', 'ליומן הפעולות'));
    const idx = indexOf(i);
    return card('', 'תשואת ההשקעות', '#portfolio/performance', chips, `<p class="home-big">${i.twr === null ? '–' : `<b class="${colour(i.twr)}">${pct(i.twr)}</b>`}${i.profit === null || i.twr === null ? '' : `<span class="${colour(i.profit)}">${i.profit < 0 ? 'הפסד' : 'רווח'} ${ils(Math.abs(i.profit))}</span>`}</p>`
      + facts([(i.value !== null || coming) && `שווי <b>${i.value === null ? '–' : ils(i.value)}</b>`, i.deposits !== null && `הופקד <b>${ils(i.deposits)}</b>`, idx && `<span title="שינוי במחיר SPY בין אותם תאריכים, בלי דיבידנד">S&amp;P 500 ${idx.cur === 'ILS' ? 'בשקלים' : 'בדולרים'} <b>${pct(idx.pct)}</b></span>`])
      + `<p class="sub">${coming ? 'המחירים נטענים…' : i.twr === null ? 'אין בתקופה הזו מספיק ערכים לחישוב.' : `${i.source === 'broker' ? 'לפי רישומי הברוקר' : 'מחושב ממחירי הסגירה'}, נכון ל־${dayLabel(i.asOf)}`}</p>`);
  }
  function budgetCard({ bud: b }) {
    if (!b) return card('', 'חיובים', '#budgets/month', '', none('עדיין לא יובא דף חיוב.', 'import', 'ייבוא דפי חיוב'));
    return card('', 'חיובים, ' + esc(B.monthName(b.key)), '#budgets/month', b.whole ? '' : `<span class="sub">חלקי${b.asOf ? ', נכון ל־' + dayLabel(b.asOf) : ''}</span>`, `<p class="home-big"><b>${ils(b.total)}</b>${b.change === null ? '' : `<span class="${colour(b.change, -1)}">${one.format(Math.abs(b.change))}% ${b.change < 0 ? 'פחות' : 'יותר'} מהממוצע</span>`}</p>`
      + facts([b.base !== null && `${b.whole ? 'ממוצע' : 'ממוצע עד אותו יום'} <b>${ils(b.base)}</b>`, b.forecast && `צפי לסוף החודש <b>${ils(b.forecast)}</b>`, b.capped && (b.left >= 0 ? `עד התקרה נשאר <b>${ils(b.left)}</b>${b.perDay ? `, ${ils(b.perDay)} ליום` : ''}` : `מעל התקרה ב־<b>${ils(-b.left)}</b>`), b.next && `החיוב הבא ב־${dayLabel(b.next.date)} <b>${ils(b.next.sum)}</b>${b.next.final ? '' : ' (לא סופי)'}`, b.luxPct !== null && `מותרות <b>${one.format(b.luxPct)}%</b>`, b.capped && b.streak > 1 && `<b>${b.streak}</b> חודשים ברצף מתחת לתקרה`]));
  }
  function todoCard({ todo }) {
    const due = ctx.backupDue(), list = [...todo.map((t, i) => [t.text, t.action, `data-todo="${i}"`, t.bad]), ...(due ? [[due + '. הנתונים נשמרים רק בדפדפן הזה.', 'הורדת גיבוי', 'data-backup']] : [])];
    return card('is-wide', 'דורש טיפול', '', '', list.length ? `<ul class="home-todo">${list.map(([text, act, attr, bad]) => `<li${bad ? ' class="is-loss"' : ''}><span>${esc(text)}</span><button type="button" class="btn-ghost is-strong" ${attr}>${act}</button></li>`).join('')}</ul>` : '<p class="sub">אין כרגע מה לטפל בו.</p>');
  }
  function changesCard({ bud: b }) {
    if (!b || !b.n || !b.changes.length) return card('', 'מה השתנה בחיובים', '', '', none(b ? 'ההשוואה תופיע כשיהיה עוד חודש מלא.' : 'אין עדיין חיובים.'));
    const from = b.months[0]?.key || b.key;
    return card('', 'מה השתנה בחיובים', '#budgets/months', `<span class="sub">${b.whole ? 'מול הממוצע' : 'מול אותו יום בממוצע'}</span>`, `<div class="table-wrap"><table class="table"><thead><tr><th>קטגוריה</th><th>החודש</th><th>ממוצע</th><th>הפרש</th></tr></thead><tbody>${b.changes.toSorted((x, y) => Math.abs(y.diff) - Math.abs(x.diff)).map(c => `<tr class="is-link" tabindex="0" role="button" data-charges="${esc([c.id || 'ללא קטגוריה', from, b.key].join('|'))}"><td><b>${esc(c.name)}</b></td><td class="num">${ils(c.now)}</td><td class="num">${ils(c.was)}</td><td class="num ${colour(c.diff, -1)}">${c.diff > 0 ? '\u200e+' : ''}${ils(c.diff)}</td></tr>`).join('')}</tbody></table></div>`);
  }
  function moversCard({ mov: m, key, coming }) {
    const max = Math.max(1, ...(m?.list || []).map(x => Math.abs(x.ils)));
    return card('', 'מה הזיז את התיק', '#portfolio/holdings', `<span class="sub">${H.PERIODS[key]}</span>`, !m?.list.length ? none(coming ? 'המחירים נטענים…' : m?.unknown.length ? 'חסרים מחירים לחישוב.' : 'אין עדיין תנועה בתקופה.')
      : `<ul class="home-movers">${m.list.map(x => `<li><b dir="ltr">${esc(x.symbol)}</b><i class="${x.ils < 0 ? 'is-down' : ''}" style="--w:${(Math.abs(x.ils) / max * 100).toFixed(1)}%"></i><span class="num ${colour(x.ils)}">${x.ils > 0 ? '\u200e+' : ''}${ils(x.ils)}</span></li>`).join('')}</ul>${m.unknown.length ? `<p class="sub">לא נכללו, כי חסר מחיר: ${m.unknown.slice(0, 4).map(esc).join(', ')}</p>` : ''}`);
  }
  const bars = (months, list) => ({ xs: months, grain: 'month', kind: 'date', units: ['ILS'], count: months.length, series: list.map(([name, ys]) => ({ name, group: list.length > 1 ? name : '', unit: 'ILS', axis: 0, points: ys.map(y => ({ y, ids: [] })) })) });

  // One chart at a time, chosen by its tab.
  const CHARTS = { value: ['שווי התיק', 'שווי התיק מול מה שהופקד', '#portfolio/performance'], months: ['חודשים', 'חודש אחר חודש', '#budgets/months'], due: ['תשלומים', 'תשלומים שכבר התחייבת להם', '#budgets/fixed'] };
  const chartNow = () => (Object.hasOwn(CHARTS, ctx.ui().chart || '') ? ctx.ui().chart : 'value');
  function chartCard({ bud: b, inv: i }) {
    const k = chartNow(), [, title, hash] = CHARTS[k], plot = `<div data-plot="${k}"></div>`;
    const tabs = `<span class="inv-chips" role="group" aria-label="איזה גרף">${Object.entries(CHARTS).map(([id, [name]]) => `<button type="button" class="inv-chip" data-chart="${id}" aria-pressed="${id === k}">${name}</button>`).join('')}</span>`;
    const body = k === 'value' ? (i?.series.length > 1 ? plot : none(i ? 'אין מספיק ערכים בתקופה שנבחרה.' : 'הגרף יופיע אחרי שיהיו שני ערכים של התיק.'))
      : k === 'months' ? (b ? plot : none('אין עדיין חיובים.')) : b?.due.months.length ? `<p class="sub">סך הכול <b>${ils(b.due.total)}</b></p>${plot}` : none(b ? 'אין תשלומים פתוחים.' : 'אין עדיין חיובים.');
    return card('', title, hash, tabs, body);
  }

  function render() {
    root.classList.toggle('lean', isLite());
    if (isLite()) { renderLean(); return; }
    data = collect();
    const { bud: b, inv: i } = data, held = document.activeElement?.dataset, focus = held?.period ? `[data-period="${held.period}"]` : held?.chart ? `[data-chart="${held.chart}"]` : '';
    const draws = { invest: () => investCard(data), budget: () => budgetCard(data), todo: () => todoCard(data), chart: () => chartCard(data), movers: () => moversCard(data), changes: () => changesCard(data) }, list = placed(layoutOf(ctx.ui()));
    // The short list of what waits shares the row of the two cards before it, where the window is wide enough (app.css).
    const at = list.findIndex(c => c.id === 'todo'), three = at > 1 && !list[at - 1].wide && !list[at - 2].wide ? [at - 2, at - 1, at] : [];
    root.innerHTML = list.map(({ id, wide }, i) => draws[id]().replace(/home-card( is-wide)? ?/, 'home-card ' + (wide ? 'is-wide ' : '') + (three.includes(i) ? 'is-third ' : ''))).join('')
      || '<section class="card empty-card is-wide"><h2>כל הכרטיסים מוסתרים</h2><button type="button" class="btn-primary" data-arrange>סידור המסך</button></section>';
    draw();
    if (focus) root.querySelector(focus)?.focus({ preventScroll: true });
    loadIndex(i);
  }
  function draw() {
    if (innerWidth <= 1050) { plots(220); return; }
    // A first drawing, and then the height that ends the page with the window.
    plots(230);
    const tall = fitTo([...root.children].reduce((a, x) => (!a || x.offsetTop + x.offsetHeight > a.offsetTop + a.offsetHeight ? x : a), null), 230, 140, 420);
    if (tall !== 230) plots(tall);
  }
  function plots(tall) {
    const { bud: b, inv: i } = data;
    for (const el of root.querySelectorAll('[data-plot]')) {
      const width = el.clientWidth;
      if (el.dataset.plot === 'value') { const rows = i.series.map((r, k, all) => ({ ...r, net: r.dep, flow: k && r.dep !== null && all[k - 1].dep !== null ? r.dep - all[k - 1].dep : 0 })); el.innerHTML = valueStory(rows, ils) + valuePlot({ rows, show: { flows: true, cash: true }, width, height: tall, money: ils }); }
      else if (el.dataset.plot === 'due') el.innerHTML = drawResult(bars(b.due.months.map(m => m.key), [['תשלומים', b.due.months.map(m => m.sum)]]), { type: 'bar' }, width, tall);
      else el.innerHTML = drawResult(bars(b.months.map(m => m.key), [['צורך', b.months.map(m => m.need)], ['מותרות', b.months.map(m => m.lux)], ...(b.months.some(m => m.other > 0) ? [['אחר', b.months.map(m => m.other)]] : [])]), { type: 'stacked' }, width, tall);
    }
  }
  // The index the return is compared with. Without it the comparison is simply not shown.
  async function loadIndex(i) {
    if (asked || !i?.from) return;
    const today = E.todayIso(), pf = portfolio.portfolio(), from = H.dayBefore([...pf.transactions, ...pf.snapshots].map(x => x.date).sort()[0]);
    if (MarketData.covers(spy, from, today, today, Date.now())) return;
    asked = true;
    try {
      const r = await MarketData.fetchHistory('SPY', 'US', from, today, {});
      if (!r.bars.length) return;
      spy = { bars: r.bars.map(x => [x[0], 0, 0, 0, x[4]]), from, to: today, fetchedAt: new Date().toISOString() };
      localStorage.setItem(SPY_KEY, JSON.stringify({ period: ctx.ui().period || 'year', spy }));
      if (!document.getElementById('homeView').hidden) render(); else ctx.indexCame?.();
    } catch (_) { /* not shown */ }
  }
  function press(e) {
    const t = e.target.closest('[data-act], [data-period], [data-chart], [data-arrange], [data-todo], [data-go], [data-charges], [data-backup]');
    if (!t) return;
    const d = t.dataset;
    if (d.act) { if (d.act === 'position') ctx.go('#position'); else ctx[d.act](); }
    else if (d.period) { ctx.setUi({ period: d.period }); render(); }
    else if (d.chart) { ctx.setUi({ chart: d.chart }); render(); }
    else if (d.arrange !== undefined) openArrange();
    else if (d.backup !== undefined) { ctx.saveBackup(); render(); }
    else if (d.charges) budget.charges(...d.charges.split('|'));
    else if (d.go === 'import') ctx.importCharges();
    else if (d.go) ctx.go(d.go);
    else {
      const g = data.todo[Number(d.todo)].go;
      if (g.act === 'import') ctx.importCharges();
      else if (g.act === 'file') ctx.fixFile();
      else if (g.act === 'quick') budget.waiting();
      else ctx.go(`#${g.area === 'budget' ? 'budgets' : 'portfolio'}/${g.view}`);
    }
  }
  const openArrange = () => arrange({ get: () => ctx.ui(), set: patch => { ctx.setUi(patch); render(); } });
  document.getElementById('homeArrange').addEventListener('click', openArrange);
  root.addEventListener('click', press);
  root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-charges]')) { e.preventDefault(); press(e); } });
  let timer = 0;
  let wide = innerWidth;   // on a phone the keyboard and the browser's bar change the height alone, which is no reason to draw
  addEventListener('resize', () => { if (innerWidth === wide && document.documentElement.classList.contains('phone')) return; wide = innerWidth; clearTimeout(timer); timer = setTimeout(() => { if (data && !document.getElementById('homeView').hidden) draw(); }, 150); });
  return { render, year: () => { const y = yearOf(); loadIndex(y.inv); return y; } };
}

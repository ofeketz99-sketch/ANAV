// The growth of a trading account (צמיחת תיק): how many trades to a goal, or where a number of trades leads. The numbers come
// from growth-math.js; this draws them. Its state is one part of the site's file, in the old site's shape:
// { version, p, mc, favs: [{ name, p }], … } (what else is in it is kept as it is).
import { fitTo } from './fill.js';
import { GrowthMath as G } from './growth-math.js';
import { createSliderField } from './slider-field.js';
import { icon } from './icons.js';
import { ask } from './ask.js';
import { signOf } from './money.js';
import { bindPop } from './pop.js';
import { periodEnds, calm, curve } from './time-axis.js';
import { fixedUnit } from './position-view.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let sign = '$'; // of the screen's currency, read at each full drawing
const usd = v => (v < 0 ? '-' : '') + sign + nf2.format(Math.abs(v));
const short = v => {
  const a = Math.abs(v), s = (v < 0 ? '-' : '') + sign;
  for (const [n, letter] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (a >= n) return s + +(a / n).toFixed(1) + letter;
  return s + Math.round(a);
};
const pc = v => nf1.format(v) + '%', cnt = v => nf0.format(v), ltr = s => `<bdi dir="ltr">${s}</bdi>`;
const span = (i, p) => {
  const m = i / p.perMonth;
  return m < 1 ? 'פחות מחודש' : m < 24 ? `כ־${ltr(nf1.format(m))} חודשים` : `כ־${ltr(nf1.format(m / 12))} שנים`;
};

// Key → name, unit, the slider's reach (typing goes up to the limits of growth-math.js).
const FIELDS = {
  start: ['תיק התחלתי', '$', { lo: 1000, hi: 1000000, step: 1, log: true, sig: 3 }, 100, 1e9],
  target: ['יעד', '$', { lo: 1000, hi: 10000000, step: 1, log: true, sig: 3 }, 100, 1e10],
  trades: ['מספר עסקאות', 'עסקאות', { lo: 1, hi: 500, step: 1 }, 1, 5000],
  gain: ['רווח בעסקה מנצחת', '%', { lo: 0.5, hi: 100, step: 0.1, log: true }, 0.1, 500],
  stop: ['ירידת מחיר עד הסטופ', '%', { lo: 0.5, hi: 50, step: 0.1, log: true }, 0.1, 100],
  size: ['גודל פוזיציה', '%', { lo: 1, hi: 100, step: 1, fine: 0.1 }, 0.1, 100],
  risk: ['סיכון מרבי לתיק בעסקה', '%', { lo: 0.1, hi: 10, step: 0.05, log: true }, 0.01, 100],
  win: ['אחוז הצלחה', '%', { lo: 10, hi: 100, step: 1, fine: 0.1 }, 1, 100],
  fee: ['עמלה לכל צד', '$', { lo: 0, hi: 50, step: 0.5 }, 0, 1e6],
  slip: ['החלקה לכל צד', '%', { lo: 0, hi: 2, step: 0.05 }, 0, 10],
  taxRate: ['שיעור המס', '%', { lo: 0, hi: 60, step: 1, fine: 0.1 }, 0, 60],
  monthly: ['הפקדה חודשית', '$', { lo: -5000, hi: 5000, step: 100 }, -1e8, 1e8],
  perMonth: ['עסקאות בחודש', 'עסקאות', { lo: 1, hi: 100, step: 1 }, 1, 500],
  passive: ['תשואה פסיבית בשנה', '%', { lo: -10, hi: 20, step: 0.5 }, -20, 50],
};
// What is not needed at every look is a closed line that says it in short, and opens a small window over the page.
// Under the inputs, what seldom changes; under the chart, the details. Key → icon, name, the window's width.
const SETS = { risk: ['check', 'אחוז הצלחה'], costs: ['circle-dollar-sign', 'עמלות ומס'], flow: ['history', 'הפקדות וזמן'] };
const DETAILS = {
  quality: ['arrow-up-down', 'איכות העסקה', 320], streak: ['circle-alert', 'רצף הפסדים בפתיחה', 420],
  sim: ['dices', 'סימולציית מונטה קרלו', 400], table: ['file-spreadsheet', 'עסקה אחר עסקה', 980],
};
const MULTS = [2, 3, 5];

export function createGrowthView({ root, getState, setState, getCurrency = () => 'USD', getRange = () => null, setRange = () => {}, getAccount = () => null }) {
  let st = null, source, shape = '', sliders = new Map(), showRows = 240, tableSeries = 0, lastChart = null, lastPlan = null, frame = 0, box = 0;
  const pops = {};   // key → its window (pop.js)
  const $ = s => root.querySelector(s);

  // Read what is stored (a file may bring anything), only when it was changed from outside.
  function load() {
    const v = getState();
    if (st && v === source) return;
    source = v;
    const o = v && typeof v === 'object' ? v : {};
    st = {
      ...o, p: G.clean(o.p), mc: !!o.mc,
      favs: (Array.isArray(o.favs) ? o.favs : []).filter(f => f && typeof f.name === 'string' && f.p).slice(0, 12).map(f => ({ name: f.name.slice(0, 40), p: G.clean(f.p) })),
    };
  }
  const save = () => { source = { version: G.VERSION, ...st }; setState(source); };
  const setP = patch => { st.p = G.clean({ ...st.p, ...patch }); save(); };

  // ── The inputs ──
  const seg = (k, opts, label) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([v, text, title]) =>
    `<button type="button" data-set="${k}" data-val="${v}" aria-pressed="${String(st.p[k]) === String(v)}"${title ? ` title="${title}"` : ''}>${text}</button>`).join('')}</div>`;
  const row = (label, inner) => `<div class="growth-row"><span>${label}</span>${inner}</div>`;
  const slot = k => `<div data-slot="${k}"></div>`;
  const unitOf = k => (k === 'fee' && st.p.feeType === 'pct' ? '%' : FIELDS[k][1] === '$' ? sign : FIELDS[k][1]);
  const inputShape = () => ['mode', 'sizeBy', 'feeType', 'taxMode'].map(k => st.p[k]).join();
  const line = (id, [ico, title]) => `<button type="button" class="acct" id="gr-line-${id}" aria-haspopup="dialog" aria-controls="gr-pop-${id}" aria-expanded="false"><i>${icon(ico)}</i><span><b>${title}</b><small data-sum="${id}"></small></span><i class="chev">${icon('chevron-down')}</i></button><div class="acct-pop" id="gr-pop-${id}" popover="manual" role="dialog" aria-label="${title}"></div>`;
  // Only what changed is written, so a press or a typed value inside a window is not lost.
  const put = (el, html) => { if (el && el.drawn !== html) { el.drawn = html; el.innerHTML = html; } };
  function drawInputs() {
    shape = inputShape();
    const x = st.p, sliderBox = body => `<div class="sliders is-position has-words">${body}</div>`;
    $('#growthInputs').innerHTML = sliderBox(`${seg('mode', [['solve', 'עסקאות עד היעד'], ['fixed', 'לאן מגיעים']], 'מה לחשב')}
      ${slot('start')}${slot('target')}${x.mode === 'fixed' ? slot('trades') : ''}${slot('gain')}${slot('stop')}${slot(x.sizeBy === 'size' ? 'size' : 'risk')}`);
    $('#gr-pop-risk').innerHTML = sliderBox(slot('win')) + '<p class="growth-note">ב־100% כל עסקה מרוויחה. מתחת לזה כל עסקה שווה לממוצע שלה: הצלחה × רווח, פחות כישלון × סטופ.</p>';
    $('#gr-pop-costs').innerHTML = sliderBox(`${row('עמלה', seg('feeType', [['usd', sign + ' קבוע'], ['pct', '% מהפוזיציה']], 'סוג עמלה'))}${slot('fee')}${slot('slip')}
      ${row('מס רווחי הון', seg('taxMode', [['off', 'ללא'], ['trade', 'בכל עסקה', 'מנוכה מכל רווח, והפסד מקוזז מול הרווחים הבאים'], ['end', 'בסוף', 'משולם פעם אחת על כל הרווח, בסוף']], 'מס רווחי הון'))}${x.taxMode !== 'off' ? slot('taxRate') : ''}`);
    $('#gr-pop-flow').innerHTML = sliderBox(slot('monthly') + slot('perMonth') + slot('passive')) + '<p class="growth-note">הפקדה בסכום שלילי היא משיכה.</p>';
    sliders = new Map();
    for (const el of root.querySelectorAll('[data-slot]')) {
      const k = el.dataset.slot, [label, , scale, min, max] = FIELDS[k];
      const s = createSliderField({ id: 'gr-' + k, label, unit: unitOf(k), min, max, scale, value: st.p[k], def: G.DEF[k], range: getRange(k), unitBtn: unitBtnOf(k) }, { change: (v, how) => change(k, v, how), range: r => setRange(k, r) });
      sliders.set(k, s);
      el.replaceWith(s.el);
      // A shortcut to a value, beside it.
      const quick = { start: `<button type="button" class="unit-btn quick-btn" data-act="account" title="שווי התיק מאזור ההשקעות" aria-label="שווי התיק מאזור ההשקעות">${icon('briefcase')}</button>`, target: '<button type="button" class="unit-btn quick-btn" data-act="mult" dir="ltr"></button>' }[k];
      if (quick) s.el.querySelector('.slider-value').insertAdjacentHTML('beforebegin', quick);
    }
    for (const k in SETS) pops[k]?.place();
    syncInputs();
  }
  // The size is set as a part of the account or by the most to lose: the square at the end of its row moves to the other.
  function unitBtnOf(k) {
    if (k !== 'size' && k !== 'risk') return fixedUnit(unitOf(k));
    const say = k === 'size' ? 'גודל העסקה לפי אחוז מהתיק. לחיצה עוברת לסיכון מרבי' : 'גודל העסקה לפי סיכון מרבי. לחיצה עוברת לאחוז מהתיק';
    return `<button type="button" class="unit-btn" data-set="sizeBy" data-val="${k === 'size' ? 'risk' : 'size'}" title="${say}" aria-label="${say}">%${icon('chevrons-up-down')}</button>`;
  }
  const nextMult = () => MULTS.find(m => m > st.p.target / st.p.start + 0.005) || MULTS[0];
  function change(k, v, how) {
    const x = st.p, patch = { [k]: v };
    // A goal that is a round multiple of the start stays one when the start changes.
    const mult = k === 'start' && MULTS.find(m => Math.abs(x.target - x.start * m) < 0.005);
    if (mult) patch.target = Math.min(1e10, v * mult);
    setP(patch);
    for (const [id, s] of sliders) if (s.value !== st.p[id]) s.set(st.p[id], { smooth: how === 'type' || how === 'jump' || how === 'default' || id !== k });
    syncInputs();
    soon();
  }
  function syncInputs() {
    const x = st.p, s = G.sizing(x);
    const mult = $('[data-act="mult"]'), say = `היעד הוא פי ${+(x.target / x.start).toFixed(1)} מההתחלה. לחיצה קובעת פי ${nextMult()}`;
    mult.textContent = '×' + +(x.target / x.start).toFixed(x.target / x.start < 10 ? 1 : 0); mult.title = say; mult.setAttribute('aria-label', say);
    // The other side of the size: what it comes to in money, or the position that the risk allows.
    sliders.get('stop')?.setHint(`\u2067הפסד של ${pc(s.risk)} מהתיק\u2069`);   // the drop is of the price; this is what it costs the account
    sliders.get('size')?.setHint(usd(x.start * s.size / 100));
    sliders.get('risk')?.setHint(`${pc(s.size)} · ${usd(x.start * s.size / 100)}`);
    const costs = [x.fee > 0 ? 'עמלה ' + ltr(x.feeType === 'usd' ? usd(x.fee) : pc(x.fee)) : '', x.slip > 0 ? 'החלקה ' + ltr(pc(x.slip)) : '', x.taxMode !== 'off' ? 'מס ' + ltr(pc(x.taxRate)) : ''].filter(Boolean).join(' · ');
    $('[data-sum="risk"]').innerHTML = ltr(pc(x.win));
    $('[data-sum="costs"]').innerHTML = costs || 'ללא';
    $('[data-sum="flow"]').innerHTML = `${x.monthly ? ltr(short(x.monthly)) + ' בחודש' : 'בלי הפקדות'} · ${cnt(x.perMonth)} עסקאות בחודש`;
    $('#growthLimit').textContent = x.sizeBy === 'risk' && s.capped ? 'הפוזיציה נעצרה ב־100% מהתיק, בלי מינוף.' : '';
  }

  // ── The chart: a line for each way, on one axis of trades (or time) ──
  function niceStep(range, n) { const raw = range / Math.max(1, n), mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag; }
  function chartSvg(P, mc, pas, W) {
    const x = st.p, H = P.H, narrow = W < 520, height = narrow ? 250 : innerWidth < 1200 ? 320 : plotTall, L = narrow ? 46 : 60, R = narrow ? 14 : 112, T = 16, B = 46;
    const w = Math.max(180, W - L - R), h = height - T - B;
    let max = x.target;
    for (const s of P.list) for (const r of s.path.rows) max = Math.max(max, r.close);
    if (pas) max = Math.max(max, ...pas);
    if (mc) max = Math.max(max, Math.min(Math.max(...mc.p90), max * 1.6)); // a wide band is cut at the top, not the lines
    const step = niceStep(max, 5), top = Math.ceil(max * 1.04 / step) * step;
    const X = i => L + i / Math.max(1, H) * w, Y = v => T + h - v / top * h;
    let g = '';
    for (let v = 0; v <= top + 1e-9; v += step) g += `<line class="grid" x1="${L}" x2="${L + w}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${L - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${short(v)}</text>`;
    const ticks = [], count = narrow ? 4 : 7;
    if (x.axis === 'time') {
      const months = H / x.perMonth, unit = months >= 24 ? 12 : 1, every = Math.max(1, niceStep(months / unit, count));
      for (let k = 0; k * every <= months / unit + 1e-9; k++) ticks.push([k * every * unit * x.perMonth, `${unit === 12 ? 'שנה' : 'חודש'} ${cnt(k * every)}`]);
    } else { const every = Math.max(1, Math.round(niceStep(H, count))); for (let i = 0; i <= H; i += every) ticks.push([i, cnt(i)]); }
    // Trades are also a time: under each number, when that is.
    const when = i => { const m = i / x.perMonth, long = H / x.perMonth >= 24; return i ? `${long ? 'שנה' : 'חודש'} ${+(long ? m / 12 : m).toFixed(1)}` : 'היום'; };
    if (x.axis !== 'time') for (const t of ticks) { g += `<text class="when" direction="rtl" x="${X(t[0]).toFixed(1)}" y="${T + h + 37}" text-anchor="middle">${when(t[0])}</text>`; if (t[0]) t[1] += ' עסקאות'; }
    // Money that comes in once a month would draw a stair: with it, the lines pass through the end of each month.
    const spots = n => (x.monthly ? periodEnds(n, x.perMonth) : Array.from({ length: n + 1 }, (_, i) => i));
    for (const [i, text] of ticks) g += `<text x="${X(i).toFixed(1)}" y="${T + h + 20}" direction="rtl" text-anchor="middle">${text}</text>`;
    if (mc) {
      // Its edges are the counts of a few hundred paths, and tremble: they are drawn calm. The exact ones are in the details.
      const n = Math.min(H, mc.H), ids = periodEnds(n, Math.max(1, x.monthly ? x.perMonth : Math.round(n / 40))), edge = list => { const all = ids.map(i => list[i]); return calm(all, Math.max(1, Math.round(all.length / 14))).map((v, k) => [X(ids[k]), Y(v)]); };
      const upper = edge(mc.p90), lower = edge(mc.p10).reverse(), back = curve(lower.map(([a, b]) => [-a, b])).replace(/(^M|[C ])(-?[\d.]+) (-?[\d.]+)/g, (_, c, a, b) => `${c === 'M' ? 'L' : c}${-a} ${b}`);
      g += `<clipPath id="growthClip"><rect x="${L}" y="${T}" width="${w}" height="${h}"/></clipPath><g clip-path="url(#growthClip)"><path class="band" d="${curve(upper)}${back}Z"/><path class="median" d="${curve(edge(mc.p50))}"/></g>`;
    }
    if (pas) g += `<path class="passive" d="${curve(spots(pas.length - 1).map(i => [X(i), Y(pas[i])]))}"/>`;
    g += `<line class="goal" x1="${L}" x2="${L + w}" y1="${Y(x.target).toFixed(1)}" y2="${Y(x.target).toFixed(1)}"/><text class="name" direction="rtl" text-anchor="end" x="${L + 6}" y="${(Y(x.target) - 6).toFixed(1)}">יעד \u2066${short(x.target)}\u2069</text>`;
    const ends = [];
    P.list.forEach((s, k) => {
      const pts = [[0, x.start], ...s.path.rows.map(r => [r.i, r.close])], [i, v] = pts.at(-1), d = curve(spots(pts.length - 1).map(k => [X(pts[k][0]), Y(pts[k][1])]));
      if (!k) g += `<path class="area" d="${d}L${X(i).toFixed(1)} ${Y(0).toFixed(1)}L${L} ${Y(0).toFixed(1)}Z"/>`;
      g += `<path class="line s${k}" d="${d}"/><circle class="end s${k}" cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="4.5"/>`;
      if (i === H) ends.push({ y: Y(v), label: s.label });
    });
    // Names at the right edge for the lines that get there; the legend above names them all.
    ends.sort((a, b) => a.y - b.y).forEach((e, i) => { if (i) e.y = Math.max(e.y, ends[i - 1].y + 16); });
    if (!narrow) for (const e of ends) g += `<text class="name" direction="rtl" text-anchor="end" x="${L + w + 12}" y="${(e.y + 4).toFixed(1)}">${esc(e.label)}</text>`;
    g += `<line class="cross" y1="${T}" y2="${T + h}" visibility="hidden"/>`;
    lastChart = { P, mc, pas, X, L, w, H, at: H };
    const say = P.list.map(s => `${s.label}: ${s.path.reached !== null ? s.path.reached + ' עסקאות ליעד' : 'לא מגיע ליעד'}`).join('. ');
    return `<svg class="growth-svg" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" tabindex="0" role="img" aria-label="${esc('צמיחת התיק. ' + say + '. חיצים מראים ערכים.')}" direction="ltr">${g}</svg>`;
  }
  function showTip(i) {
    const c = lastChart, svg = $('.growth-svg'), tip = $('.growth-tip'), x = st.p;
    if (!c || !svg) return;
    c.at = i = Math.min(c.H, Math.max(0, i));
    const cross = svg.querySelector('.cross');
    cross.setAttribute('x1', c.X(i)); cross.setAttribute('x2', c.X(i)); cross.setAttribute('visibility', 'visible');
    const line = (cls, label, v) => `<span><i class="${cls}"></i>${esc(label)}<strong>${ltr(v)}</strong></span>`;
    let h = `<b>עסקה ${cnt(i)}, ${span(i, x)}</b>`;
    c.P.list.forEach((s, k) => { const v = i ? s.path.rows[i - 1]?.close : x.start; if (v != null) h += line('s' + k, s.label, usd(v)); });
    if (c.pas) h += line('passive', 'פסיבי', usd(c.pas[i]));
    if (c.mc && i <= c.mc.H) h += line('band', 'טווח הסימולציה', short(c.mc.p10[i]) + ' – ' + short(c.mc.p90[i]));
    tip.innerHTML = h; tip.hidden = false;
    const width = tip.parentElement.clientWidth, px = c.X(i) * svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    tip.style.left = Math.round(Math.max(4, Math.min(width - tip.offsetWidth - 4, px + (px > width / 2 ? -tip.offsetWidth - 14 : 14)))) + 'px';
  }
  function hideTip() { const t = $('.growth-tip'); if (t) { t.hidden = true; $('.growth-svg .cross')?.setAttribute('visibility', 'hidden'); } }

  // ── The results ──
  const kpi = (label, value, note, tone = '') => `<article class="card kpi"><span class="kpi-label">${label}</span><strong class="kpi-value${tone ? ' is-' + tone : ''}">${value}</strong><small class="kpi-note">${note}</small></article>`;
  function cards(P) {
    const x = st.p, Q = G.quality(x), s = G.sizing(x), solve = x.mode === 'solve', main = P.list[0].path;
    const comp = G.run(x, 'compound'), fix = G.run(x, 'fixed'), a = comp.reached, b = fix.reached, end = solve ? comp : main;
    const first = comp.rows[0], eff = first ? (first.close - first.open - first.dep) / first.open * 100 : Q.perAccount, spent = end.costs + end.taxes;
    return (solve
      ? kpi('עסקאות עד היעד', a === null ? 'לא מגיע' : cnt(a), a === null ? 'הרווח הצפוי לעסקה לא מכסה את הסיכון והעלויות' : `${span(a, x)}. בפוזיציה קבועה: ${b === null ? 'לא מגיע' : cnt(b)}`, a === null ? 'loss' : '')
      : kpi(`יתרה אחרי ${cnt(x.trades)} עסקאות`, ltr(usd(main.net)), `${span(x.trades, x)}${P.list[1] ? `. ${esc(P.list[1].label)}: ${ltr(usd(P.list[1].path.net))}` : ''}`, main.net >= x.target ? 'gain' : ''))
      + kpi('תשואה לתיק בכל עסקה', ltr(pc(eff)), `${ltr(pc(Q.perPos))} מהפוזיציה × ${ltr(pc(s.size))} מהתיק`, eff > 0 ? '' : 'loss')
      + kpi('הפסד אם הסטופ נפגע', ltr(usd(x.start * s.risk / 100)), `${ltr(pc(s.risk))} מהתיק`)
      + (solve ? kpi('יתרה ביעד', a === null ? '–' : ltr(usd(comp.net)), a === null ? 'היעד לא מושג' : 'אחרי מס ועלויות') : kpi('רווח נטו', ltr(usd(main.net - main.paidIn)), 'מעל הכסף שהושקע'))
      + kpi('עמלות ומס בדרך', spent > 0 ? ltr(usd(spent)) : '–', spent > 0 ? `עמלות ${ltr(usd(end.costs))}, מס ${ltr(usd(end.taxes))}` : 'לא הוגדרו עמלות או מס');
  }
  let plotTall = 300;
  // Drawn, and again when the chart can take a height that ends the screen with the window.
  function drawResults() {
    drawAll();
    for (let n = 0; n < 3; n++) {
      const out = $('#growthOut'), tall = innerWidth < 1200 ? plotTall : fitTo(out?.lastElementChild, plotTall, 230, 600);
      if (Math.abs(tall - plotTall) <= 2) return;
      plotTall = tall; drawAll();
    }
  }
  function drawAll() {
    const out = $('#growthOut');
    if (!out) return;
    const x = st.p, Q = G.quality(x), s = G.sizing(x), P = lastPlan = G.plan(x);
    const W = Math.round($('.growth-plot')?.clientWidth || Math.min(900, out.clientWidth - 40) || 760);
    const pas = x.showPassive ? G.passive(x, P.H) : null, mc = st.mc && x.win < 100 ? G.monteCarlo(x, 'compound', P.H) : null;
    box = W;
    const values = x.compare === 'gain' || x.compare === 'size'
      ? `<div class="growth-vals">${(x.compare === 'gain' ? x.gains : x.sizes).map((v, i) => `<label><input type="text" inputmode="decimal" dir="ltr" data-cmp="${x.compare === 'gain' ? 'gains' : 'sizes'}" data-i="${i}" value="${v}" aria-label="ערך השוואה ${i + 1}, באחוזים">%</label>`).join('')}</div>`
      : x.compare === 'profile' ? `<p class="growth-note">${G.PROFILES.map(pr => `${pr[0]}: פוזיציה ${ltr(pc(pr[1]))}, סטופ ${ltr(pc(pr[2]))}`).join(' · ')} · שלך: ${ltr(pc(s.size))}, ${ltr(pc(x.stop))}</p>` : '';
    const key = (cls, label) => `<span><i class="${cls}"></i>${esc(label)}</span>`;
    const legend = P.list.map((z, k) => key('s' + k, z.label)).join('') + (pas ? key('passive', `פסיבי, ${pc(x.passive)} בשנה`) : '') + (mc ? key('band', 'טווח הסימולציה') + key('median', 'חציון הסימולציה') : '');
    const streaks = [3, 5, 8].map(k => G.streak(x, k));
    const dl = items => `<dl class="growth-dl">${items.map(([k, v, tone]) => `<div><dt>${k}</dt><dd${tone ? ` class="is-${tone}"` : ''}>${v}</dd></div>`).join('')}</dl>`;
    const sim = x.win >= 100 ? `<p class="growth-note">כשכל עסקה מנצחת אין פיזור. צריך אחוז הצלחה מתחת ל־100% כדי לראות תרחישים אקראיים.</p><button type="button" class="btn-ghost is-strong" data-act="set-win">קביעת אחוז הצלחה</button>`
      : !mc ? `<p class="growth-note">${cnt(x.runs)} מסלולים אקראיים עם אותו אחוז הצלחה ואותו יחס סיכוי לסיכון. מראה את הטווח שבו נמצאים 80% מהמסלולים.</p><button type="button" class="btn-ghost is-strong" data-act="mc-on">${icon('dices')} הרצת הסימולציה</button>`
        : `${dl([[`מגיעים ליעד תוך ${cnt(mc.H)} עסקאות`, ltr(pc(mc.reach))], ['חציון עסקאות ליעד', mc.medianTrades == null ? '–' : cnt(Math.round(mc.medianTrades))],
          ['יתרה בסוף, אחוזון 10', ltr(usd(mc.p10[mc.H]))], ['יתרה בסוף, חציון', ltr(usd(mc.p50[mc.H]))], ['יתרה בסוף, אחוזון 90', ltr(usd(mc.p90[mc.H]))],
          ['ירידה מהשיא, חציון', ltr('-' + pc(mc.medianDD)), 'loss'], ...(mc.ruin > 0 ? [['מסלולים שבהם התיק נמחק', ltr(pc(mc.ruin)), 'loss']] : [])])}
          <div class="growth-tools">${seg('runs', [[100, '100'], [300, '300'], [500, '500']], 'מספר מסלולים')}<button type="button" class="btn-ghost" data-act="mc-new">${icon('refresh-ccw')} הגרלה חדשה</button><button type="button" class="btn-ghost" data-act="mc-off">הסתרה</button></div>`;
    tableSeries = Math.min(tableSeries, P.list.length - 1);
    const ts = P.list[tableSeries];
    $('#growthKpis').innerHTML = cards(P);
    $('#growthChart').innerHTML = `<div class="growth-legend">${legend}</div><div class="growth-plot">${chartSvg(P, mc, pas, W)}<div class="growth-tip" hidden></div></div>`;
    put($('#gr-pop-view'), `${row('השוואה', seg('compare', [['method', 'דריבית מול קבועה'], ['gain', 'תשואה לעסקה'], ['size', 'גודל פוזיציה'], ['profile', 'שמרני מול אגרסיבי']], 'השוואה'))}${values}
      ${row('ציר אופקי', seg('axis', [['trades', 'עסקאות'], ['time', 'זמן']], 'ציר אופקי'))}
      ${row('קו של השקעה פסיבית', `<button type="button" class="inv-chip" data-act="passive" aria-pressed="${x.showPassive}">${x.showPassive ? 'מוצג' : 'מוסתר'}</button>`)}`);
    const five = streaks[1];
    const said = {
      quality: `${ltr('1:' + nf1.format(Q.rr))} · תוחלת ${ltr(pc(Q.perPos))}`, streak: `${five.k} הפסדים: ${ltr('-' + pc(five.drop))}`,
      sim: x.win >= 100 ? 'דורשת אחוז הצלחה' : !mc ? 'עוד לא הורצה' : `${ltr(pc(mc.reach))} מגיעים ליעד`, table: `${cnt(ts.path.rows.length)} עסקאות`,
    };
    for (const k in said) $(`[data-sum="${k}"]`).innerHTML = said[k];
    put($('#gr-pop-quality'), dl([['יחס סיכון לסיכוי', ltr('1:' + nf1.format(Q.rr))], ['אחוז הצלחה', ltr(pc(x.win))], ['אחוז הצלחה לאיזון', ltr(pc(Q.breakeven))], ['תוחלת, מהפוזיציה', ltr(pc(Q.perPos)), Q.perPos > 0 ? 'gain' : 'loss'], ['תוחלת, ביחידות סיכון', ltr(nf1.format(Q.expR) + 'R'), Q.expR > 0 ? 'gain' : 'loss']]));
    put($('#gr-pop-streak'), `<table class="table"><thead><tr><th scope="col">הפסדים</th><th scope="col">התיק</th><th scope="col">ירידה</th><th scope="col">עסקאות לחזור</th></tr></thead><tbody>${streaks.map(z => `<tr><td>${z.k}</td><td>${ltr(usd(z.balance))}</td><td class="is-loss">${ltr('-' + pc(z.drop))}</td><td>${z.back === null ? 'לא חוזר' : cnt(z.back)}</td></tr>`).join('')}</tbody></table><p class="growth-note">כל הפסד הוא הסטופ המלא והעלויות.</p>`);
    put($('#gr-pop-sim'), sim);
    if (pops.table.isOpen()) drawTable();
    for (const k in pops) pops[k].place();
  }
  const COLS = ['עסקה', 'יתרת פתיחה', 'פוזיציה', 'רווח צפוי', 'עמלות', 'מס', 'הפקדה', 'יתרת סגירה', 'מצטבר'];
  const cellsOf = r => [usd(r.open), usd(r.pos), usd(r.gross), usd(r.cost), usd(r.tax), r.dep ? usd(r.dep) : '–', usd(r.close), pc(r.cum)];
  /** Every deal of every path, for the export of the page: the chart as numbers. */
  const tables = () => (lastPlan?.list || []).map(z => ({ name: z.label, head: COLS, rows: z.path.rows.map(r => [cnt(r.i), ...cellsOf(r)]) }));
  // Up to thousands of rows, so it is drawn only while its window is open.
  function drawTable() {
    const P = lastPlan, ts = P.list[tableSeries], rows = ts.path.rows, at = $('.growth-table')?.scrollTop || 0;
    put($('#gr-pop-table'), `<div class="growth-tools">
        ${P.list.length > 1 ? `<select data-act="table-series" aria-label="מסלול בטבלה">${P.list.map((z, i) => `<option value="${i}"${i === tableSeries ? ' selected' : ''}>${esc(z.label)}</option>`).join('')}</select>` : ''}
        <button type="button" class="icon-btn sq" data-act="csv" title="הורדה כקובץ CSV" aria-label="הורדה כקובץ CSV">${icon('download')}</button></div>
      <div class="table-wrap growth-table"><table class="table"><thead><tr>${COLS.map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${
      rows.slice(0, showRows).map(r => `<tr${ts.path.reached === r.i ? ' class="is-hit"' : ''}><td>${cnt(r.i)}</td>${cellsOf(r).map(v => `<td class="num">${ltr(v)}</td>`).join('')}</tr>`).join('')
    }</tbody></table></div>${rows.length > showRows ? `<button type="button" class="btn-ghost" data-act="more">הצגת כל ${cnt(rows.length)} העסקאות</button>` : ''}`);
    $('.growth-table').scrollTop = at;
  }
  function drawSaved() {
    $('#growthSaved').innerHTML = `<div class="card-head"><h2>תרחישים שמורים${st.favs.length ? '' : ' <small class="sub">עוד אין</small>'}</h2><button type="button" class="btn-ghost is-strong" data-act="fav-add">${icon('bookmark')} שמירת התרחיש</button></div>` + (st.favs.length
      ? `<ul class="growth-favs">${st.favs.map((f, i) => `<li><button type="button" class="subtle" data-act="fav-load" data-i="${i}">${esc(f.name)}</button><button type="button" class="icon-btn" data-act="fav-del" data-i="${i}" aria-label="מחיקת ${esc(f.name)}" title="מחיקה">${icon('trash-2')}</button></li>`).join('')}</ul>`
      : '');
  }
  // One drawing a frame while a slider is dragged.
  const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(drawResults); };

  function render() {
    load();
    sign = signOf(getCurrency());
    if (!$('#growthOut')) {
      root.innerHTML = `<div class="page-head"><p class="eyebrow">מחשבון</p><h1 id="growthTitle">צמיחת תיק</h1><p class="sub">כמה עסקאות עד היעד, ואיך גודל הפוזיציה והסיכון משנים את הדרך.</p></div>
        <div class="kpis" id="growthKpis" aria-label="תוצאות"></div>
        <div class="growth-grid"><div class="growth-side"><section class="card"><div class="data-head"><h2>נתונים</h2><div class="data-tools" role="group" aria-label="פעולות על הנתונים">
            ${[['share', 'link', 'העתקת קישור לשיתוף'], ['copy', 'copy', 'העתקת סיכום'], ['reset', 'eraser', 'איפוס לברירות המחדל']].map(([act, ico, say]) => `<button type="button" class="icon-btn sq" data-act="${act}" title="${say}" aria-label="${say}">${icon(ico)}</button>`).join('')}</div></div>
          <div id="growthInputs"></div><p class="note" id="growthLimit" role="status"></p>
          ${Object.entries(SETS).map(([k, v]) => line(k, v)).join('')}
          <p class="note" id="growthStatus" role="status"></p></section><section class="card" id="growthSaved"></section></div>
        <div class="growth-results" id="growthOut"><section class="card growth-chart"><div class="data-head"><h2>הדרך ליעד</h2><div class="data-tools"><button type="button" class="icon-btn sq" id="gr-line-view" title="מה להציג בגרף" aria-label="מה להציג בגרף" aria-haspopup="dialog" aria-controls="gr-pop-view" aria-expanded="false">${icon('sliders-horizontal')}</button></div></div>
            <div class="acct-pop" id="gr-pop-view" popover="manual" role="dialog" aria-label="מה להציג בגרף"></div><div id="growthChart"></div></section>
          <div class="growth-folds">${Object.entries(DETAILS).map(([k, v]) => line(k, v)).join('')}</div>
          <p class="growth-note">כל עסקה כאן שווה לממוצע שלה, והסימולציה מגרילה זכיות והפסדים. לא כולל פערי מחירים, מינוף ושינויי שער. אינו ייעוץ השקעות.</p></div></div>`;
      for (const [k, wide] of [...Object.keys(SETS).map(k => [k, 0]), ['view', 560], ...Object.entries(DETAILS).map(([k, v]) => [k, v[2]])]) pops[k] = bindPop($('#gr-line-' + k), $('#gr-pop-' + k), { wide, opening: k === 'table' ? () => { showRows = 240; drawTable(); } : undefined });
      new ResizeObserver(() => { const w = $('.growth-plot')?.clientWidth; if (w && Math.abs(w - box) > 1) soon(); }).observe($('#growthOut'));
    }
    drawInputs(); drawSaved(); drawResults();
    // The first drawing guesses the chart's width. Correct it now, not in the middle of a page transition.
    const w = $('.growth-plot').clientWidth;
    if (w && w !== box) drawResults();
  }

  // ── Events ──
  let statusTimer = 0;
  function status(text) { $('#growthStatus').textContent = text; clearTimeout(statusTimer); statusTimer = setTimeout(() => { $('#growthStatus').textContent = ''; }, 5000); }
  const copy = (text, ok) => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => status(ok), () => status('הדפדפן לא איפשר להעתיק.'));
  function refocus(selector) { root.querySelector(selector)?.focus({ preventScroll: true }); }
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !st) return;
    const x = st.p, { set, val, act, i } = b.dataset;
    if (set) {
      const v = typeof G.DEF[set] === 'number' ? Number(val) : val, s = G.sizing(x);
      // Another way to size starts from the size as it is now.
      setP(set === 'sizeBy' && v !== x.sizeBy ? { sizeBy: v, size: s.size, risk: s.risk } : { [set]: v });
      if (inputShape() !== shape) drawInputs();
      drawResults();
      refocus(set === 'sizeBy' ? '[data-set="sizeBy"]' : `[data-set="${set}"][data-val="${val}"]`);
      return;
    }
    const redraw = () => { save(); drawResults(); refocus(`[data-act="${act}"]`); };
    switch (act) {
      case 'mult': setP({ target: x.start * nextMult() }); sliders.get('target').set(st.p.target, { smooth: true }); syncInputs(); drawResults(); break;
      case 'account': {
        const v = getAccount();
        if (!(v > 0)) { status('שווי התיק לא ידוע: חסרים אחזקות, מחירים או שער מטבע.'); break; }
        change('start', Math.min(FIELDS.start[4], Math.max(FIELDS.start[3], Math.round(v))), 'type');
        status('התיק ההתחלתי עודכן מההשקעות.');
        break;
      }
      case 'mc-on': st.mc = true; save(); drawResults(); refocus('[data-act="mc-off"]'); break;
      case 'mc-off': st.mc = false; save(); drawResults(); refocus('[data-act="mc-on"]'); break;
      case 'mc-new': setP({ seed: 1 + Math.floor(Math.random() * 2147483645) }); redraw(); break;
      case 'set-win': pops.sim.close(); pops.risk.open(); refocus('#range-gr-win'); break;
      case 'passive': setP({ showPassive: !x.showPassive }); redraw(); break;
      case 'more': showRows = Infinity; drawTable(); break;
      case 'csv': {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([G.csv(lastPlan.list[tableSeries].path, x)], { type: 'text/csv;charset=utf-8' }));
        a.download = 'anav-growth-' + new Date().toISOString().slice(0, 10) + '.csv';
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        break;
      }
      case 'share': copy(location.origin + location.pathname + '?' + G.encode(x), 'הקישור הועתק. מי שיפתח אותו יראה את אותם מספרים.'); break;
      case 'copy': copy(summary(), 'הסיכום הועתק.'); break;
      case 'reset': ask('להחזיר את כל הערכים כאן לברירת המחדל? התרחישים השמורים יישארו.', { yes: 'איפוס' }).then(yes => { if (yes) { st.p = G.clean({}); save(); drawInputs(); drawResults(); } }); break;
      case 'fav-add': { const name = favName(x); st.favs = [{ name, p: G.clean(x) }, ...st.favs.filter(f => f.name !== name)].slice(0, 12); save(); drawSaved(); status('נשמר: ' + name); break; }
      case 'fav-load': st.p = G.clean(st.favs[i].p); save(); drawInputs(); drawResults(); status('נטען: ' + st.favs[i].name); break;
      case 'fav-del': { const [f] = st.favs.splice(i, 1); save(); drawSaved(); status('נמחק: ' + f.name); break; }
    }
  });
  root.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.act === 'table-series') { tableSeries = Number(t.value); showRows = 240; drawResults(); $('.growth-table').scrollTop = 0; refocus('[data-act="table-series"]'); }
    if (t.dataset.cmp) {
      const v = Number(t.value.replace(/[,%\s]/g, '')), list = st.p[t.dataset.cmp].slice();
      if (t.value.trim() && Number.isFinite(v)) { list[t.dataset.i] = v; setP({ [t.dataset.cmp]: list }); }
      soon();
    }
  });
  root.addEventListener('pointermove', e => {
    const svg = e.target.closest('.growth-svg');
    if (!svg || !lastChart) { hideTip(); return; }
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * svg.viewBox.baseVal.width / r.width;
    showTip(Math.round((px - lastChart.L) / lastChart.w * lastChart.H));
  });
  root.addEventListener('pointerleave', hideTip);
  root.addEventListener('focusout', hideTip);
  root.addEventListener('keydown', e => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (dir && e.target.matches('.growth-svg')) { e.preventDefault(); showTip(lastChart.at + dir * Math.max(1, Math.round(lastChart.H / 50))); }
  });

  const favName = x => `${pc(x.gain)} · פוזיציה ${pc(G.sizing(x).size)} · סטופ ${pc(x.stop)}${x.win < 100 ? ` · ${pc(x.win)} הצלחה` : ''}`.slice(0, 40);
  function summary() {
    const x = st.p, s = G.sizing(x), trades = r => (r.reached === null ? 'לא מגיע ליעד' : r.reached + ' עסקאות'), fixed = { horizon: x.trades };
    return ['A.NAV · צמיחת תיק', `מ־${usd(x.start)} ל־${usd(x.target)}`,
      `רווח בעסקה מנצחת ${pc(x.gain)} · פוזיציה ${pc(s.size)} · סטופ ${pc(x.stop)} · סיכון בסטופ ${pc(s.risk)} (${usd(x.start * s.risk / 100)})`,
      ...(x.win < 100 ? [`אחוז הצלחה ${pc(x.win)}`] : []),
      x.mode === 'solve' ? `ריבית דריבית: ${trades(G.run(x, 'compound'))} · פוזיציה קבועה: ${trades(G.run(x, 'fixed'))}`
        : `אחרי ${x.trades} עסקאות: ${usd(G.run(x, 'compound', fixed).net)} בריבית דריבית, ${usd(G.run(x, 'fixed', fixed).net)} בפוזיציה קבועה`,
      ...(x.fee || x.slip || x.taxMode !== 'off' ? [`כולל עמלות${x.taxMode !== 'off' ? ` ומס ${pc(x.taxRate)}${x.taxMode === 'end' ? ' בסוף' : ' בכל עסקה'}` : ''}`] : [])].join('\n');
  }
  function fromLink(search) {
    const got = G.decode(String(search || '').replace(/^\?/, ''));
    if (!got) return false;
    load(); st.p = got; save();
    return true;
  }
  return { render, fromLink, tables };
}

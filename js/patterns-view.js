// The screen of the pattern test: five small charts and one answer for all of them, then what followed on each. The rules are in patterns.js.
// Unlike the other test, what happened is shown after every answer: a look is learnt only when it is still before the eyes.
import * as P from './patterns.js';
import { frame, rangeOf, shiftDay } from './training.js';
import { DRAWN, PAPERS } from './training-papers.js';
import { sma } from './indicators.js';
import { dayLabel } from './charts.js';
import { icon } from './icons.js';
import { ask } from './ask.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const FIRST = 10, MORE = 3, KEPT = 16, AHEAD = 60;   // companies loaded for the first question, for each one after it, and kept at once; days drawn after the purchase
const pc = ({ n, right }) => Math.round(100 * right / n) + '%', word = won => (won ? 'הרוויחו' : 'הפסידו');

// ── A chart ──
/** A chart of a purchase as a drawing. Until it is open nothing in it depends on what followed: the scale is of the days before and of the plan. */
export function patternChart(f, trade, open, { w = 480, h = 305 } = {}) {
  const { plan, out } = trade, first = f.at - P.VIEW + 1, step = w / (P.VIEW + AHEAD), before = f.bars.slice(first, f.at + 1), lo = Math.min(plan.stop, ...before.map(b => b[3])), hi = Math.max(plan.target, ...before.map(b => b[2])), pad = (hi - lo) * 0.05;
  const x = i => (i - first + 0.5) * step, y = v => h * (1 - (v - lo + pad) / (hi - lo + 2 * pad)), n = v => v.toFixed(1), from = x(f.at) + step / 2, wide = Math.max(1, step * 0.68);
  const candles = (a, b) => ['up', 'down'].map(k => { let wick = '', body = ''; for (let i = a; i <= b; i++) { const [, o, t, l, c] = f.bars[i]; if ((c >= o) !== (k === 'up')) continue; const top = y(Math.max(o, c)); wick += `M${n(x(i))} ${n(y(t))}V${n(y(l))}`; body += `M${n(x(i) - wide / 2)} ${n(top)}h${n(wide)}v${n(Math.max(1, y(Math.min(o, c)) - top))}h${n(-wide)}z`; } return `<path class="tc-wick is-${k}" d="${wick}"/><path class="tc-body is-${k}" d="${body}"/>`; }).join('');
  const last = open ? f.at + 1 + out.at : f.at, closes = f.bars.slice(0, last + 1).map(b => b[4]), line = (len, cls, a, b) => { const v = sma(closes, len); let d = ''; for (let i = a; i <= b; i++) if (v[i] !== null) d += `${d ? 'L' : 'M'}${n(x(i))} ${n(y(v[i]))}`; return `<path class="pt-avg ${cls}" d="${d}"/>`; };
  const zone = (a, b, cls) => `<rect class="tc-zone ${cls}" x="${n(from)}" y="${n(Math.min(y(a), y(b)))}" width="${n(w - from)}" height="${n(Math.abs(y(a) - y(b)))}"/>`;
  const after = open ? `<g class="pt-after">${candles(f.at + 1, last)}${line(200, 'is-long', f.at, last)}${line(50, '', f.at, last)}</g><circle class="pt-end" cx="${n(x(last))}" cy="${n(Math.max(6, Math.min(h - 6, y(out.exit))))}" r="5"/>` : '';
  return `<svg class="tc pt-chart${open ? ` is-open ${trade.won ? 'is-won' : 'is-lost'}` : ''}" viewBox="0 0 ${w} ${h}" direction="ltr" aria-hidden="true">${zone(plan.target, plan.entry, 'is-target')}${zone(plan.entry, plan.stop, 'is-stop')}<line class="tc-now" x1="${n(from)}" x2="${n(from)}" y1="0" y2="${h}"/>${candles(first, f.at)}${line(200, 'is-long', first, f.at)}${line(50, '', first, f.at)}${after}</svg>`;
}

/** get(): the saved part · keep(): it was changed · bars(symbol, from, to) · today() · draw(): the page is drawn again · shown(): is this screen the one in sight. */
export function createPatterns({ root, get, keep, bars, today, draw, shown }) {
  const pool = new Map(), prices = new Map();   // the days to choose from, and the prices themselves, of the companies that were loaded
  let state = 'idle', frames = null, open = false, looking = null, serial = 0, fresh = null, since = 0;   // looking: { test, at } a question of a finished test, or { test } its summary

  // ── Prices ──
  async function company() {
    const free = DRAWN.filter(p => !prices.has(p.symbol)), p = free[Math.floor(Math.random() * free.length)], end = shiftDay(today(), -1);
    if (!p) return;
    prices.set(p.symbol, null);   // asked for, so that it is not asked for twice
    try {
      const l = await bars(p.symbol, `${Math.max(2003, p.since + 1)}-01-01`, end), days = P.scan(p.symbol, l);
      if (!days.length) return;
      prices.set(p.symbol, l);
      pool.set(p.symbol, days);
    } catch (e) { prices.delete(p.symbol); throw e; }
  }
  async function load(n) {
    const got = await Promise.allSettled(Array.from({ length: n }, company));
    while (pool.size > KEPT) { const old = pool.keys().next().value; pool.delete(old); prices.delete(old); }
    return got.find(x => x.status === 'rejected')?.reason;
  }
  const make = () => P.pickFive(pool, { used: P.usedOf(get()), check: c => P.holds(prices.get(c.symbol), c) });
  /** The charts of a question. Those of an old one are asked for again. */
  const framesOf = q => Promise.all(q.five.map(async k => {
    const [symbol, date] = k.split(' '), { from, to } = rangeOf(date), end = shiftDay(today(), -1), f = frame(prices.get(symbol) || await bars(symbol, from, to < end ? to : end), date);
    if (!f) throw new Error('empty');
    return { symbol, date, f, trade: P.tradeOf(f) };
  }));
  // Companies for the questions to come are loaded while this one is being looked at.
  const more = () => { fresh ||= load(pool.size < P.FIVE ? FIRST : MORE).finally(() => { fresh = null; }); return fresh; };

  // ── The test ──
  async function question() {
    const me = ++serial, t = get().open;
    if (!t) return;
    state = 'load'; open = false; frames = null; draw();
    let failed = null;
    try {
      if (!t.now) {
        for (let n = 0; n < 4 && !t.now; n++) {
          if (pool.size < P.FIVE + 1) failed = await more();
          const q = make();
          t.now = q && { won: q.won, kind: q.kind, five: q.five, like: q.like };
          if (!t.now && pool.size > P.FIVE) failed = await load(MORE);
        }
        if (me !== serial) return;
        if (!t.now) throw failed || new Error('empty');
        keep();
      }
      const l = await framesOf(t.now);
      if (me !== serial) return;
      frames = l; state = 'ask';
      more();
    } catch (e) { if (me !== serial) return; state = 'error'; failed = e; }
    fault = state === 'error' ? failed?.rateLimit ? 'מקור המחירים עמוס כרגע.' : 'המחירים לא נטענו.' : '';
    draw();
  }
  let fault = '';
  function say(won) {
    const t = get().open;
    if (state !== 'ask' || !t?.now) return;
    t.list.push({ ...t.now, said: won });
    t.now = null;
    keep();
    state = 'told'; open = true; since = performance.now();
    draw();
    root.querySelector('[data-pt="next"]')?.focus({ preventScroll: true });
    if (matchMedia('(max-width: 760px)').matches) root.querySelector('.pt-panel').scrollIntoView({ block: 'start' });
  }
  function finish() {
    const p = get(), { now, ...t } = p.open;
    serial++;
    p.open = null; state = 'idle'; frames = null; open = false;
    if (t.list.length) { p.tests = [...p.tests, t]; looking = { test: t.id }; }
    keep(); draw(); scrollTo({ top: 0 });
  }
  const next = () => { const t = get().open; if (t.list.length >= t.size) finish(); else question().then(() => scrollTo({ top: 0 })); };
  async function show(id, at) {
    const me = ++serial, q = get().tests.find(t => t.id === id)?.list[at];
    if (!q) return;
    looking = { test: id, at }; state = 'load'; frames = null; draw(); scrollTo({ top: 0 });
    try { const l = await framesOf(q); if (me !== serial) return; frames = l; open = true; state = 'told'; since = 0; } catch (_) { if (me !== serial) return; state = 'error'; fault = 'המחירים של השאלה הזאת לא נטענו.'; }
    draw();
  }

  // ── The page ──
  const nameOf = s => PAPERS.find(p => p.symbol === s)?.name || s;
  const cards = () => frames.map((x, i) => `<figure class="card pt-card"><figcaption>${open ? `<b dir="ltr">${esc(x.symbol)}</b><span>${esc(nameOf(x.symbol))}</span><small>${dayLabel(x.date)}</small>` : `<b>גרף ${i + 1}</b>`}</figcaption><div dir="ltr" role="img" aria-label="גרף ${i + 1}, ${P.VIEW} ימי מסחר לפני הקנייה${open ? `. ${x.trade.won ? 'הגיע ליעד' : 'הגיע לסטופ'} אחרי ${x.trade.out.at + 1} ימים` : ''}">${patternChart(x.f, x.trade, open)}</div>${open ? `<p>${x.trade.won ? 'הגיע ליעד' : 'הגיע לסטופ'} ${x.trade.out.at ? `אחרי ${x.trade.out.at + 1} ימי מסחר` : 'ביום הקנייה'}</p>` : '<p aria-hidden="true">&nbsp;</p>'}</figure>`).join('');
  const askPanel = () => `<section class="card pt-panel"><h2>מה קרה לחמש העסקאות?</h2><p class="sub">בכולן קנייה ביום שאחרי הנר האחרון, עם אותו יחס: הסיכוי כפול מהסיכון. כולן נגמרו אותו דבר.</p>
      <div class="pt-answers"><button type="button" class="btn-ghost is-strong is-gain" data-pt="won" aria-keyshortcuts="1">${icon('arrow-up-right')} הרוויחו</button><button type="button" class="btn-ghost is-strong is-loss" data-pt="lost" aria-keyshortcuts="2">${icon('arrow-down-right')} הפסידו</button></div>
      <ul class="tr-legend"><li><i class="pt-key"></i>ממוצע 50</li><li><i class="pt-key is-long"></i>ממוצע 200</li><li><i class="is-good"></i>עד היעד</li><li><i class="is-low"></i>עד הסטופ</li></ul></section>`;
  function toldPanel(q, button) {
    const ok = q.said === q.won, [n, gained] = q.like, [name, what] = P.KINDS[q.kind];
    return `<section class="card pt-panel"><h2 class="${ok ? 'is-gain' : 'is-loss'}">${icon(ok ? 'check' : 'x')} ${ok ? 'נכון' : 'לא נכון'}. הן ${word(q.won)}</h2><dl class="tr-facts"><div><dt>התבנית</dt><dd>${name}<small>${what}</small></dd></div>
      ${n >= 10 ? `<div><dt>גרפים דומים אחרים</dt><dd>${Math.round(100 * gained / n)}% הרוויחו<small>${gained} מתוך ${n}. מתחת ל־33% קנייה כזאת מפסידה כסף לאורך זמן</small></dd></div>` : ''}</dl><div class="form-actions">${button}</div></section>`;
  }
  const board = panel => `<div class="pt-grid">${cards()}${panel}</div>`;
  const wait = '<section class="card empty-card tr-wait"><h2>מחפש חמישה גרפים דומים…</h2><p class="sub">מתוך אלפי ימים אמיתיים של חברות שונות.</p></section>';
  const error = back => `<section class="card empty-card"><h2>${esc(fault)}</h2><div class="form-actions"><button type="button" class="btn-primary" data-pt="retry">ניסיון נוסף</button>${back}</div></section>`;
  const facts = r => { const one = (name, x) => `<div><dt>${name}</dt><dd>${x.n ? pc(x) : '–'}<small>${x.right} מתוך ${x.n}</small></dd></div>`; return `<dl class="tr-facts is-wide pt-rates">${one('זיהית נכון', r)}${one('כשהן הרוויחו', r.gained)}${one('כשהן הפסידו', r.lost)}</dl>`; };
  const say1 = r => (r.n < P.SOME ? `ניחוש נותן 50%. צריך לפחות ${P.SOME} תשובות כדי לדעת אם זה יותר מניחוש.` : P.beyond(r) ? 'יותר טוב מניחוש, שנותן 50%.' : 'ניחוש נותן 50%, וההפרש ממנו עדיין יכול להיות מקרה.');
  const kinds = r => `<div class="table-wrap"><table class="table"><thead><tr><th>תבנית</th><th>שאלות</th><th>זיהית נכון</th></tr></thead><tbody>${r.kinds.map(k => `<tr${k.n < 10 ? ' class="pt-few"' : ''}><td>${P.KINDS[k.kind][0]}</td><td>${k.n}</td><td>${pc(k)}</td></tr>`).join('')}</tbody></table></div>`;
  const starts = () => `<div class="form-actions tr-sizes">${P.SIZES.map(n => `<button type="button" class="${n === 10 ? 'btn-primary' : 'btn-ghost is-strong'}" data-pt-size="${n}">${n} שאלות</button>`).join('')}</div>`;
  function summary(t) {
    const r = P.rightOf(t.list);
    return `<div class="tr-top"><h2>סיכום בחינת התבניות <small>${dayLabel(new Date(t.at).toLocaleDateString('sv'))}</small></h2><button type="button" class="btn-ghost" data-pt="home">לכל הבחינות</button></div>
      <section class="card"><h2>${r.right} מתוך ${r.n} נכונות</h2>${facts(r)}<p class="sub">${say1(r)}</p></section>
      <section class="card"><h2>השאלות</h2><div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>תבנית</th><th>ענית</th><th>קרה</th><th></th></tr></thead><tbody>${t.list.map((q, i) => `<tr class="is-link" tabindex="0" role="button" data-pt-at="${i}"><td>${i + 1}</td><td>${P.KINDS[q.kind][0]}</td><td>${word(q.said)}</td><td>${word(q.won)}</td><td class="${q.said === q.won ? 'is-gain' : 'is-loss'}">${q.said === q.won ? 'נכון' : 'לא נכון'}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  function home() {
    const { tests } = get(), r = P.rightOf(tests.flatMap(t => t.list));
    return `<section class="card empty-card"><h2>זיהוי תבניות</h2><p class="sub">בכל שאלה חמישה גרפים דומים של חברות שונות, שבכולם אותה קנייה נגמרה אותו דבר. מחליטים אם הן הרוויחו או הפסידו, ומיד רואים מה קרה.</p>${starts()}</section>
      ${r.n ? `<section class="card"><h2>כמה טוב אני מזהה</h2><div class="tr-halves"><div>${facts(r)}<p class="sub">${say1(r)}</p></div><div>${kinds(r)}<p class="sub">שורה דהויה: פחות מ־10 שאלות.</p></div></div></section>
      <section class="card"><h2>בחינות התבניות שלי</h2><div class="table-wrap tr-tall"><table class="table"><thead><tr><th>תאריך</th><th>שאלות</th><th>נכונות</th></tr></thead><tbody>${tests.toReversed().map(t => { const x = P.rightOf(t.list); return `<tr class="is-link" tabindex="0" role="button" data-pt-test="${esc(t.id)}"><td>${dayLabel(new Date(t.at).toLocaleDateString('sv'))}</td><td>${x.n}${x.n < t.size ? ` מתוך ${t.size}` : ''}</td><td><b>${x.right}</b> (${pc(x)})</td></tr>`; }).join('')}</tbody></table></div></section>` : ''}`;
  }
  function page() {
    const p = get(), t = p.open;
    if (t) {
      if (state === 'idle') { queueMicrotask(question); state = 'load'; }
      const at = t.list.length + (open ? 0 : 1), last = t.list.length >= t.size;
      return `<section class="card tr-progress"><b>שאלה ${Math.min(at, t.size)} מתוך ${t.size}</b><span class="q-bar"><i style="--w:${100 * t.list.length / t.size}%"></i></span>${t.list.length ? `<span>${P.rightOf(t.list).right} נכונות</span>` : ''}<button type="button" class="btn-ghost" data-pt="stop">סיום הבחינה עכשיו</button></section>
        ${state === 'load' ? wait : state === 'error' ? error('') : board(open ? toldPanel(t.list.at(-1), `<button type="button" class="btn-primary" data-pt="next">${last ? 'לסיכום הבחינה' : 'השאלה הבאה'}</button>`) : askPanel())}`;
    }
    const one = looking && p.tests.find(x => x.id === looking.test), back = '<button type="button" class="btn-ghost is-strong" data-pt="back">חזרה לסיכום הבחינה</button>';
    if (!one) return home();
    if (looking.at === undefined) return summary(one);
    return state === 'load' ? wait : state === 'error' ? error(back) : board(toldPanel(one.list[looking.at], back + (looking.at < one.list.length - 1 ? '<button type="button" class="btn-primary" data-pt="after">השאלה הבאה</button>' : '')));
  }

  // ── Presses ──
  const act = {
    won: () => say(true), lost: () => say(false), next, home: () => { looking = null; draw(); scrollTo({ top: 0 }); },
    back: () => { serial++; looking = { test: looking.test }; state = 'idle'; frames = null; open = false; draw(); scrollTo({ top: 0 }); }, after: () => show(looking.test, looking.at + 1),
    retry: () => { if (get().open) question(); else show(looking.test, looking.at); },
    stop: async () => {
      const n = get().open.list.length;
      if (await ask(n ? `לסיים עכשיו? הסיכום יהיה לפי ${n === 1 ? 'תשובה אחת' : `${n} תשובות`}.` : 'לבטל את הבחינה? עוד לא ענית על אף שאלה.', { yes: n ? 'סיום' : 'ביטול הבחינה' }) && get().open) finish();
    },
  };
  function press(e) {
    const b = e.target.closest?.('[data-pt], [data-pt-size], [data-pt-test], [data-pt-at]');
    if (!b || !root.contains(b)) return;
    const d = b.dataset;
    if (d.pt === 'next' && performance.now() - since < 200) return;   // a second press of the answer is not the next question
    if (d.pt) act[d.pt]();
    else if (d.ptSize) { looking = null; state = 'idle'; get().open = { id: 'p' + Date.now().toString(36), at: new Date().toISOString(), size: Number(d.ptSize), list: [], now: null }; keep(); question(); scrollTo({ top: 0 }); }
    else if (d.ptTest) { looking = { test: d.ptTest }; draw(); scrollTo({ top: 0 }); }
    else show(looking.test, Number(d.ptAt));
  }
  root.addEventListener('click', press);
  root.addEventListener('keydown', e => { if (['Enter', ' '].includes(e.key) && e.target.matches('tr[data-pt-test], tr[data-pt-at]')) { e.preventDefault(); press(e); } });
  document.addEventListener('keydown', e => {   // 1 gained, 2 lost, and the space bar goes on
    if (!['1', '2', ' '].includes(e.key) || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !shown() || !get().open || !root.getClientRects().length) return;
    if (e.target.closest?.('input, textarea, select, button, [contenteditable], [role="dialog"], dialog') && e.key === ' ' || document.querySelector('dialog[open]')) return;
    if (state === 'ask' && e.key !== ' ') { e.preventDefault(); say(e.key === '1'); }
    else if (state === 'told' && e.key === ' ' && performance.now() - since > 200) { e.preventDefault(); next(); }
  });
  return { page, leaveLook: () => { looking = null; }, reset: () => { serial++; state = 'idle'; frames = null; open = false; looking = null; } };
}

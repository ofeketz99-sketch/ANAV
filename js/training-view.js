// The training screen: practice, tests, statistics and a journal, kept apart from each other. The rules are in training.js and
// the chart in trade-chart.js; here are the page, the prices' loading and the replay. The company and the dates are shown only once a
// round is over, and in a test only once the whole test is.
import { dayLabel } from './charts.js';
import * as T from './training.js';
import { PAPERS } from './training-papers.js';
import * as M from './training-manage.js';
import { daysShown, layout, INDICATORS, tradeChart, computeAll, dragTo, holdTo, edgeOf, stretch, priceAt } from './trade-chart.js';
import { MarketData } from './market-data.js';
import { icon } from './icons.js';
import { morph } from './morph.js';
import { ask } from './ask.js';
import { openMenu } from './more-menu.js';
import { openMemory } from './training-memory.js';
import { insight, better, helper, past, marketOn, LEAST, FEW } from './training-insight.js';
import { motionOff } from './motion.js';
import { plansFor, goodIdea, STATES } from './training-plans.js';
import { plansPage, pressPlan, studies, SIDES } from './training-plans-view.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const ltr = t => `<bdi dir="ltr">${t}</bdi>`;
const signed = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
const R = v => ltr(signed(v, 2) + 'R'), tone = v => (v > 0 ? 'is-gain' : v < 0 ? 'is-loss' : '');
const ltrText = t => '\u2066' + t + '\u2069';   // the same inside a drawing, where there are no tags
const day = dayLabel, today = () => new Date().toLocaleDateString('sv');
const ENDS = { target: 'היעד הושג', stop: 'הסטופ נפגע', time: 'זמן ההחזקה נגמר', data: 'המחירים בגרף נגמרו', left: 'יצאת לפני היעד והסטופ', unfilled: 'המחיר לא הגיע לכניסה, והפקודה בוטלה', void: 'הפתיחה הייתה מעבר לסטופ או ליעד, ולכן לא נכנסת' };
const STOPS = { time: 'הגיע סוף הזמן שתכננת. אפשר לצאת, או להמשיך בלי הגבלת זמן', target: 'המחיר הגיע ליעד', near: 'המחיר קרוב ליעד', drop: 'המחיר התרחק מהשיא ב־1R או יותר', average: 'המחיר חצה את ממוצע 50 נגד הפוזיציה', self: 'עצרת כדי להחליט', every: 'עצירה לפי הקצב שקבעת' };
const KINDS = [['', 'בחינה רגילה', 'קובעים כניסה, סטופ ויעד, והיעד הוא מכירה אוטומטית. התוצאות נראות תוך כדי, והסיבות והציון רק בסוף.'], ['1', 'בחינה עם ניהול פוזיציה', 'אחרי הכניסה הימים מתקדמים, ובנקודות חשובות מחליטים: להחזיק, למכור חלק או הכול, לקנות עוד, להזיז סטופ ויעד, ולהמשיך גם אחרי סוף הזמן.']];
const TRAIL_SAYS = { r1: 'מרחק של 1R מהמחיר הטוב ביותר מאז הכניסה', r2: 'מרחק של 2R מהמחיר הטוב ביותר מאז הכניסה', atr: 'מרחק של שלוש תנודות יומיות ממוצעות מהמחיר הטוב ביותר', ma: 'ממוצע המחירים של 20 הימים האחרונים' };

/** get() the saved part, set(part), onTab(view): a tab was pressed. */
export function createTraining({ get, set, onTab }) {
  const $ = id => document.getElementById(id), root = $('trainingBody'), tabs = $('trainTabs');
  let s = T.readTraining(get()), view = 'practice', cur = {}, statsOf = 'practice', logOf = 'all', deepOf = 'test', logMax = 60, testShown = null, good = null, timer = 0, hold = null, chart = null, serial = 0;
  const save = () => set(s);
  // A finished test that is being looked at stands before the one that is still open.
  const now = () => (view === 'log' || view === 'test' && (testShown || cur.review?.from === 'test') ? cur.review : cur[view]);
  const rangeOf = d => { const { from, to } = T.rangeOf(d), t = today(); return { from, to: to < t ? to : t }; };
  const frames = new Map();   // charts already loaded, so that going from one trade to the next does not wait
  function frameOf(r) {
    if (!frames.has(r.id)) {
      const { from, to } = rangeOf(r.date), p = bars(r.symbol, from, to).then(l => { const f = T.frame(l, r.date); if (!f) throw new Error('empty'); return f; });
      p.catch(() => frames.delete(r.id));
      frames.set(r.id, p);
      if (frames.size > 40) frames.delete(frames.keys().next().value);
    }
    return frames.get(r.id);
  }

  // ── Prices ──
  async function bars(symbol, from, to) {
    const r = await MarketData.fetchHistory(symbol, 'US', from, to, {});
    return r.bars;
  }
  async function find(open) {
    if (open) {
      const { from, to } = rangeOf(open.date), f = T.frame(await bars(open.symbol, from, to), open.date);
      if (f) return { ...open, f };
    }
    const recent = [...s.rounds.slice(-25).map(r => r.symbol), s.open?.symbol, s.test?.open?.symbol];
    for (let n = 0; n < 8; n++) {
      const d = T.draw(PAPERS, today(), recent), list = await bars(d.paper.symbol, d.from, d.to), at = T.pickDay(list), f = at < 0 ? null : T.frame(list, list[at][0]);
      if (f) return { symbol: d.paper.symbol, date: list[at][0], f };
      recent.push(d.paper.symbol);
    }
    throw new Error('empty');
  }
  // The next chart is asked for while this one is being looked at.
  let next = null, ready = false;   // ready: it is already here, so no loading screen flashes between two charts
  const ahead = () => { if (next) return; ready = false; const n = next = find(null).then(x => { if (next === n) ready = true; return x; }, () => null); };
  const take = async () => { const n = next; next = null; ready = false; return (n && await n) || find(null); };
  let index = null;
  let spyOn = null, spyFailed = false;   // the market of each day, for the deeper analysis
  const market = () => (index ||= bars('SPY', '2003-01-01', today()).then(l => (l.length ? (spyOn = marketOn(l)) && new Map(l.slice(1).map((b, i) => [b[0], (b[4] / l[i][4] - 1) * 100])) : null)).catch(() => { index = null; return null; }));
  async function reports(symbol, f) {
    const cik = PAPERS.find(p => p.symbol === symbol)?.cik;
    if (!cik) return null;
    try {
      const r = await fetch(`/api/market?events=${cik}&start=${f.bars[f.at][0]}&end=${T.shiftDay(f.bars.at(-1)[0], 7)}`);
      return r.ok ? (await r.json()).events || null : null;
    } catch (_) { return null; }
  }
  // Why it went as it did: worked out once, and kept with the round.
  const asked = new Set();
  // Decisions whose reasons were never worked out, as when the page was closed in the middle, are completed here.
  async function settle(list) {
    for (const r of list.filter(x => !x.why && !asked.has(x.id))) { asked.add(r.id); try { await explain(r.id, await frameOf(r)); } catch (_) { /* asked again on the next visit */ } }
  }
  async function explain(id, f) {
    const r = s.rounds.find(x => x.id === id);
    if (!r) return;
    asked.add(id);
    const [spy, events] = await Promise.all([market(), reports(r.symbol, f)]), live = s.rounds.find(x => x.id === id);
    if (!live) return;
    live.why = T.judge(f, live, spy, events);
    if (!events) live.why.partial = true;
    save();
    if (now()?.round?.id === id && now().phase === 'done') side();
    else if ((view === 'test' && testShown || view === 'stats') && !now()) render();
  }

  // ── A round ──
  async function load(mode, open) {
    const me = ++serial, c = cur[mode] = { mode, phase: 'load', tags: [], note: '', shown: 0 };
    if (open || !ready) render();
    try {
      const got = open ? await find(open) : await take();
      if (me !== serial && cur[mode] !== c) return;
      Object.assign(c, got, { phase: 'plan' });
      c.plan = { ...T.firstPlan(c.f), hold: holds(c).includes(s.prefs.hold) ? s.prefs.hold : T.AFTER };
      const pos = (mode === 'practice' || s.test?.managed) && got.pos;
      if (pos) resume(c, pos);
      const kept = { symbol: got.symbol, date: got.date, ...(pos ? { pos } : {}) };
      if (mode === 'test') { if (!s.test) return; s.test.open = kept; } else s.open = kept;   // leaving the page does not bring another chart
      save();
      ahead();
    } catch (e) { c.phase = 'error'; c.error = e.message === 'empty' ? 'לא נמצא גרף מתאים הפעם.' : e.rateLimit ? 'מקור המחירים עמוס כרגע.' : 'המחירים לא נטענו.'; }
    if (now() === c) render();
  }
  const days = c => c.f.bars.slice(c.f.at + 1);
  const holds = c => T.HOLDS.filter(n => n <= days(c).length), limit = c => Math.min(T.holdOf(c.plan), days(c).length);   // the days this position may be held
  const record = (c, act, out) => {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), r = c.round = { id, at: new Date().toISOString(), symbol: c.symbol, date: c.date, act, ...c.plan, ...(act === 'pass' ? { auto: true } : {}), tags: c.tags, note: c.note.trim().slice(0, 1000), ...(c.idea && act === 'enter' ? { idea: c.idea } : {}), out, why: null, ...(c.mode === 'test' ? { test: s.test.id, size: s.test.size, } : {}), ...(c.acts ? { managed: true, acts: c.acts } : {}) };
    s.rounds = [...s.rounds, r];
    return r;
  };
  function decide(act) {
    const c = now(), bad = T.planError(c.plan), msg = $('trainMsg');
    if (!canDo(c, act)) return;
    if (bad && act !== 'pass') { msg.textContent = bad; return; }
    c.act = act;
    c.idea = act === 'enter' ? ideaNow(c) : null;
    if (act === 'pass') c.plan = { ...T.passPlan(c.f), hold: c.plan.hold };
    if (act === 'enter' && (c.mode === 'test' ? s.test.managed : s.prefs.handle)) {
      resume(c, { ...c.plan, tags: c.tags, note: c.note, acts: [], shown: 0, idea: c.idea });
      keep(c);
      side();
      draw();
      toChart();
      run(true);
      return;
    }
    const out = T.play(c.plan, days(c)), { id } = record(c, act, out);
    if (c.mode === 'test') {
      s.test.open = null;
      const done = s.rounds.filter(x => x.test === s.test.id).length >= s.test.size;
      explain(id, c.f);
      if (done) return finish();
      save();
      load('test');
      return;
    }
    s.open = null;
    save();
    explain(id, c.f);
    c.phase = 'replay';
    c.until = act === 'enter' ? out.at + 1 : limit(c);
    side();
    draw();
    toChart();
    run(true);
  }
  // ── A managed position: the days go by, and stop where there is something to decide ──
  const playing = c => c?.phase === 'replay' || c?.phase === 'manage' && !c.asking;
  const held = c => c.sim && (c.sim.over ? c.sim.out : { start: c.sim.start, fill: c.sim.fill, at: Infinity, exit: null });
  const isOpen = c => { const o = held(c); return o.start >= 0 && c.shown > o.start; };
  const last = c => c.f.bars[c.f.at + c.shown][4];
  /** A position goes on from where it was, also after the page was closed. */
  function resume(c, p) {
    const { shown, acts, tags, note, idea, ...plan } = p;
    Object.assign(c, { phase: 'manage', act: 'enter', plan, acts, tags, note, idea, shown: Math.min(shown, days(c).length), asking: null });
    onward(c);
    if (c.shown && c.shown >= c.until && held(c).start >= 0) ask1(c, whyNow(c));
  }
  // The event of this day, or the pace that the user chose.
  const whyNow = c => (!c.sim.over && c.shown > c.sim.at ? c.sim.alerts : ['every']);
  function onward(c) {
    // A day that has gone by is not gone back to, also when what stops the days was changed after it.
    c.sim = M.manage(c.plan, c.f, c.acts, false, (i, l) => (i < c.shown - 1 ? [] : s.prefs.events ? l : l.filter(k => M.ALWAYS.includes(k))));
    Object.assign(c, M.nextStop(c.sim, c.acts, c.shown, s.prefs.every, c.since), { trail: M.trailOf(c.acts), trade: null });
    c.moves = c.sim.moves;
    c.live = M.levels(c.plan, c.acts);
    follow(c);
  }
  // A stop that follows the price moves by itself while the days go by.
  const follow = c => { c.live.stop = M.stopAt(c.plan, c.moves, c.shown); };
  // A target that was reached is behind: the next one is marked by itself, and can be moved like any other.
  function ask1(c, why) {
    follow(c);
    Object.assign(c, { asking: why, trade: null, trail: M.trailOf(c.acts), loose: false, base: { ...c.live } });
    c.next = why.includes('target') || (c.live.target - last(c)) * c.plan.side <= 0;
    if (c.next) c.live.target = M.nextTarget(c.plan, c.live.target, last(c));
    c.was = { ...c.live };
  }
  /** What is held now; with also: as it would be after the trade that is chosen. */
  const bookOf = (c, also) => M.book(c.plan, c.f, [...c.acts.filter(a => a.i < c.shown), ...(also && c.trade ? [{ i: c.shown - 1, ...c.trade }] : [])], held(c).fill);
  function keep(c) {   // where the position stands is kept, so that leaving the page does not lose it or give another try
    if (c?.phase !== 'manage' || c.mode === 'test' && !s.test) return;
    (c.mode === 'test' ? s.test : s).open = { symbol: c.symbol, date: c.date, pos: { ...c.plan, tags: c.tags, note: c.note, acts: c.acts, shown: c.shown, ...(c.idea ? { idea: c.idea } : {}) } };
    save();
  }
  // One above the other, as on a phone, the buttons of a decision are brought into sight.
  // A stop does not: the main button is held at the bottom of the screen, and a stop every few days would move the page each time.
  const toAsk = () => { const grid = root.querySelector('.tr-grid'); if (grid && !beside(grid) && !now()?.asking) $('trainSide').scrollIntoView({ block: 'nearest' }); };
  function reached(c) {
    if (c.sim.over && c.shown > c.sim.out.at) {
      const { id } = record(c, 'enter', c.sim.out);
      follow(c);
      c.phase = c.mode === 'test' ? 'ended' : 'done';
      (c.mode === 'test' ? s.test : s).open = null;
      save();
      explain(id, c.f);
    } else ask1(c, whyNow(c));
    run(false);
    keep(c);
    draw();
    side();
    toAsk();
  }
  function pause() {
    const c = now();
    if (c.acts.at(-1)?.i === c.shown - 1) step(c);   // a day is decided on once
    if (!playing(c)) return;
    if (isOpen(c)) ask1(c, ['self']);
    run(false);
    keep(c);
    draw();
    side();
    toAsk();
  }
  function manage() {
    const c = now(), what = c.trade?.part === 1 && c.trade.do === 'sell' ? 'close' : c.trade?.do || 'hold', bad = what === 'close' ? '' : M.moveError(c.live, c.was, last(c), c.loose);
    if (!c.asking) return;
    if (bad) { $('trainMsg').textContent = bad; return; }
    const moved = what === 'close' ? [] : ['stop', 'target'].filter(k => c.live[k] !== c.base[k]);
    c.acts = [...c.acts, { i: c.shown - 1, do: what, ...(['sell', 'buy'].includes(what) ? { part: c.trade.part } : {}), why: c.asking[0], ...(what !== 'close' && c.trail !== M.trailOf(c.acts) ? { trail: c.trail } : {}), ...Object.fromEntries(moved.map(k => [k, c.live[k]])) }];
    c.asking = null;
    onward(c);
    if (c.shown >= c.until) { reached(c); return; }
    keep(c);
    side();
    draw();
    run(true);
  }
  const complete = () => !!s.test && answered() >= s.test.size;
  function finish() {
    testShown = s.test.id;
    s.test = null;
    cur.test = null;
    save();
    render();
    scrollTo({ top: 0 });
  }
  function run(on) {
    const c = now(), was = !!timer;
    clearInterval(timer);
    timer = 0;
    if (on && playing(c)) timer = setInterval(() => step(c), s.prefs.pace * 1000);
    else if (was) keep(c);
    const b = $('trainPlay');
    if (b) b.innerHTML = playText();
    if (c?.phase === 'manage') manageNow(c);
  }
  const playText = (open = false) => icon(timer ? 'pause' : 'play') + (timer ? open ? ' עצירה והחלטה' : ' עצירה' : ' המשך');
  function step(c) {
    if (now() !== c || !playing(c)) { run(false); return; }
    c.shown = Math.min(c.until, c.shown + 1);
    if (c.phase === 'manage') follow(c);
    if (c.shown >= c.until) { if (c.phase === 'manage') reached(c); else end(c); } else { draw(); live(c); if (c.phase === 'manage') manageNow(c); }
  }
  function end(c) {
    c.phase = 'done';
    run(false);
    draw();
    side();
  }
  function leaveNow() {
    const c = now(), r = c.round;
    if (c.shown < 1) return;
    r.out = T.play(c.plan, days(c), c.shown - 1);
    c.until = c.shown;
    save();
    explain(r.id, c.f);
    end(c);
  }
  // The time ran out before the target and the stop: the same position is held on, and goes on playing from the same day.
  const canHold = c => c.mode === 'practice' && !c.acts && c.act === 'enter' && c.round.out.kind === 'time' && days(c).length > limit(c);
  function holdOn() {
    const c = now(), r = c.round;
    if (!canHold(c)) return;
    c.plan.hold = r.hold = Math.min(days(c).length, limit(c) + T.AFTER);
    r.out = T.play(c.plan, days(c));
    r.why = null;
    c.until = r.out.at + 1;
    c.phase = 'replay';
    save();
    explain(r.id, c.f);
    side();
    draw();
    run(true);
  }
  // list: the ids to go through with the next and previous buttons, in the order they were shown.
  async function review(id, from, list) {
    const r = s.rounds.find(x => x.id === id);
    if (!r) return;
    run(false);
    const c = cur.review = { mode: 'review', from, list, part: cur.review?.part, phase: 'load', round: r, symbol: r.symbol, date: r.date, plan: { side: r.side, entry: r.entry, stop: r.stop, target: r.target, hold: T.holdOf(r) }, act: r.act, tags: r.tags, note: r.note, acts: r.acts };
    const wait = setTimeout(() => { if (cur.review === c) render(); }, frames.has(id) ? 150 : 0);
    scrollTo({ top: 0 });
    try {
      const f = await frameOf(r);
      c.f = f;
      if (r.managed && r.act === 'enter') c.moves = M.manage(c.plan, f, c.acts || [], false, () => []).moves;
      c.until = r.act === 'enter' ? r.out.at + 1 : limit(c);
      Object.assign(c, { phase: 'done', shown: Math.max(T.AFTER, c.until) });
      if (!r.why || r.why.partial) explain(id, f);
    } catch (_) { c.phase = 'error'; c.error = 'המחירים של הגרף הזה לא נטענו.'; }
    clearTimeout(wait);
    if (cur.review !== c) return;
    if (now() === c) render();
    for (const k of [1, -1]) { const x = s.rounds.find(y => y.id === c.list[c.list.indexOf(id) + k]); if (x) frameOf(x).catch(() => {}); }
  }
  async function move(k) {
    const c = cur.review, i = c.list.indexOf(c.round.id) + k, key = document.activeElement?.dataset?.do;
    if (!c.list[i]) return;
    await review(c.list[i], c.from, c.list);
    const b = key && root.querySelector(`[data-do="${key}"]:not(:disabled)`);
    if (b) b.focus({ preventScroll: true });
  }
  const mark = r => ({ 100: 'is-good', 50: 'is-mid', 0: 'is-low' }[T.pointsOf(r)] || ''), markSign = r => ({ 100: icon('check'), 50: '½', 0: icon('x') }[T.pointsOf(r)] || '–');
  const word = r => {
    const v = T.pointsOf(r), won = r.managed ? r.out.clean : r.out.r > 0;
    if (v === null) return r.act === 'pass' && !T.verdictOf(r) ? 'בבדיקה' : 'לא נספר';
    if (r.act === 'pass') return v === 100 ? 'ויתור נכון' : 'ויתור זהיר על מהלך טוב, חצי ניקוד';
    if (v === 100) return 'כניסה זהירה שהצליחה';
    if (!v) return won ? 'כניסה מסוכנת שהצליחה רק בגלל יום חריג' : 'כניסה מסוכנת שלא הצליחה';
    return (!won ? 'כניסה זהירה שלא הצליחה' : r.why?.luck ? 'כניסה זהירה שהצליחה רק בגלל יום חריג' : 'כניסה מסוכנת שהצליחה') + ', חצי ניקוד';
  };
  const RISKS = { signs: 'רוב הסימנים בגרף היו נגד', ratio: 'הסיכוי היה קטן מהסיכון', wide: 'הסטופ הורחק' };
  function reviewBar(c) {
    const i = c.list.indexOf(c.round.id), n = c.list.length, by = new Map(s.rounds.map(r => [r.id, r]));
    return `<nav class="card tr-progress tr-nav" aria-label="מעבר בין עסקאות"><button type="button" class="btn-ghost is-strong" data-do="back">${icon('chevron-left', 'is-back')} ${c.from === 'test' ? 'חזרה לסיכום הבחינה' : 'חזרה לרשימה'}</button><b>עסקה ${i + 1} מתוך ${n}</b>
      ${n > 1 && n <= 20 ? `<div class="tr-dots">${c.list.map((id, k) => { const r = by.get(id); return r ? `<button type="button" class="${mark(r)}" data-round="${esc(id)}" aria-label="עסקה ${k + 1}, ${esc(r.symbol)}, ${word(r)}" title="${esc(r.symbol)}, ${word(r)}"${k === i ? ' aria-current="true"' : ''}>${k + 1}</button>` : ''; }).join('')}</div>` : '<span class="tr-gap"></span>'}
      <span class="tr-moves"><button type="button" class="btn-ghost" data-do="before"${i ? '' : ' disabled'}>${icon('chevron-left', 'is-back')} הקודמת</button><button type="button" class="btn-ghost is-strong" data-do="after"${i < n - 1 ? '' : ' disabled'}>הבאה ${icon('chevron-left')}</button></span></nav>`;
  }

  // ── The chart ──
  const small = () => root.clientWidth < 640;
  // The chart and the plan stand side by side, and together fill what is left of the window: nothing of a round is below its edge.
  const beside = grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length > 1;
  function fit() {
    const grid = root.querySelector('.tr-grid');
    if (!grid || !grid.clientWidth) return false;
    let top = 0;
    for (let el = grid; el; el = el.offsetParent) top += el.offsetTop;   // its place on the page, also while the screen is still moving in
    grid.style.setProperty('--fit', Math.round(Math.max(440, Math.min(980, innerHeight - top - 18))) + 'px');
    return beside(grid);
  }
  const toBoard = () => { const grid = root.querySelector('.tr-grid'); if (grid && !beside(grid)) grid.scrollIntoView({ block: 'start' }); else scrollTo({ top: 0 }); };
  // Beside the chart the panel is already in sight, so a decision does not scroll the page at all.
  const toChart = () => { const grid = root.querySelector('.tr-grid'); if (grid && !beside(grid)) grid.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  let sums = {};   // the indicators change with the days shown, not with the plan, so a drag does not compute them again
  function sumsOf(c, seen) {
    const show = s.prefs.show.join();
    if (sums.f !== c.f || sums.n !== seen.length || sums.show !== show) sums = { f: c.f, n: seen.length, show, data: computeAll(seen, s.prefs.show) };
    return sums.data;
  }
  // While a position is played the chart moves like a camera: it slides after the new day and opens its scale little by little, and the
  // scale changes only when the price or a line comes near its edge, or when most of it is empty.
  const cam = { of: null, frame: 0, last: 0 };
  function aim(c, o) {
    const moves = c.phase !== 'plan' && !motionOff() && cam.of === c && cam.slots === o.slots, [lo, hi] = layout({ ...o, hold: null }).range, pad = (hi - lo) * 0.075, was = cam.of === c && c.phase !== 'plan' && c.phase !== 'done' ? cam.goal : null;
    const keep = was && was[0] <= lo + pad && was[1] >= hi - pad && was[1] - was[0] <= (hi - lo) * 1.3;
    cam.goal = keep ? was : [lo, hi];
    cam.to = o.first;
    if (!moves) Object.assign(cam, { of: c, slots: o.slots, first: o.first, range: hold || cam.goal });
    if (hold) cam.range = hold;
    const size = cam.goal[1] - cam.goal[0], there = Math.abs(cam.first - cam.to) < 0.02 && cam.range.every((v, i) => Math.abs(v - cam.goal[i]) < size / 2000);
    if (there) Object.assign(cam, { first: cam.to, last: 0, ...(hold ? {} : { range: cam.goal }) });
    else if (!cam.frame && moves && !hold) cam.frame = requestAnimationFrame(glide1);
    const first = Math.floor(cam.first + 1e-6);
    return { ...o, first, off: Math.max(0, cam.first - first), hold: cam.range };
  }
  function glide1(t) {
    const k = 1 - Math.exp(-Math.min(50, cam.last ? t - cam.last : 16) / 90);
    cam.frame = 0;
    cam.last = t;
    if (now() !== cam.of || !$('trainChart') || !root.getClientRects().length) { cam.of = null; return; }
    cam.first += (cam.to - cam.first) * k;
    if (!hold) cam.range = cam.range.map((v, i) => v + (cam.goal[i] - v) * k);
    draw(true);
  }
  let mouse = null;   // where the pointer stands over the chart, so that its cross stays there while the days go by
  function draw(gliding = false) {
    const c = now(), box = $('trainChart');
    if (!c?.f || !box || !box.clientWidth) return;
    const own = lines(c);
    if (!problem(c)) good = { of: c, plan: { ...own } };
    // While a price is half typed, the chart keeps the last plan that made sense.
    const { f } = c, plan = good?.of === c ? good.plan : T.firstPlan(f, c.plan.side), over = c.phase === 'done', run1 = c.act === 'enter' && c.acts && c.phase !== 'plan', planning = c.phase === 'plan', busy = c.phase !== 'plan' && !over;
    let n = s.prefs.days || (small() ? 60 : 120), future = small() ? 26 : Math.min(120, T.holdOf(c.plan));
    // A long position that is over is seen whole, from its entry on, with fewer days before it.
    if (over && c.shown + 3 - future > n - 10) { future = c.shown + 3; n = Math.min(n, 40); }
    const { first, room } = daysShown({ at: f.at, n, future, shown: c.shown, holding: c.phase === 'manage' || c.phase === 'ended' }), seen = f.bars.slice(0, f.at + 1 + c.shown), out = c.round?.out || held(c), filled = out && out.start >= 0 && c.shown > out.start;
    const closed = filled && c.shown > out.at, count = s.prefs.show.filter(k => ['rsi', 'stoch', 'macd'].includes(k)).length;
    // One above the other, as on a phone, the chart takes one screen; while it plays, the buttons under it are on that screen too.
    const still = (grab || settling || gliding) && chart, height = still ? chart.L.height : fit() ? Math.max(200, box.clientHeight) : Math.max((busy ? 200 : 230) + count * 44, Math.min(480 + count * 60, innerHeight - (c.phase === 'manage' ? 560 : busy ? 430 : 230)));
    const past = (c.acts || []).filter(a => a.i < c.shown), book = run1 && filled && !closed && bookOf(c, true), at1 = v => ltrText(signed(book.at(v), 1) + 'R');
    const heldNow = run1 && filled ? { open: !closed, now: closed ? f.at + 1 + out.at : seen.length - 1, path: M.path(c.plan, f, past, out, (c.moves || []).filter(m => m.i < c.shown)),
      ...(book ? { text: { target: `יעד · ${at1(plan.target)}`, stop: `סטופ · ${at1(plan.stop)}`, entry: past.some(a => a.do === 'buy') || c.trade?.do === 'buy' ? 'כניסה ממוצעת' : `כניסה, ${c.plan.side > 0 ? 'לונג' : 'שורט'}` }, short: { target: at1(plan.target), stop: at1(plan.stop) } } : {}) } : null;
    // Before long or short is chosen there is no position, so none is drawn.
    chart = tradeChart(aim(c, {
      roomy: c.phase === 'manage' || c.phase === 'ended',
      bars: seen, first, slots: n + future, width: Math.floor(box.clientWidth), height, plan: planning && !c.pick ? null : book ? { ...plan, entry: book.avg } : plan, held: heldNow, show: s.prefs.show, data: sumsOf(c, seen), edit: c.asking ? ['target', 'stop'] : planning && !!c.pick, risk: Math.abs(c.plan.entry - c.plan.stop), acts: past.filter(told).map(a => ({ i: f.at + 1 + a.i, kind: a.do === 'buy' ? 'buy' : a.do === 'hold' ? 'move' : 'sell' })), hold, cut: f.at, dates: over,
      from: f.at + 1 + (filled ? out.start : 0), to: closed ? f.at + 1 + out.at : f.at + Math.max(limit(c), c.phase === 'manage' ? c.shown + room : 0),
      exit: closed && out.exit !== null ? { start: f.at + 1 + out.start, fill: out.fill, at: f.at + 1 + out.at, price: out.exit, good: out.r > 0 } : null,
      mark: over && c.round.why?.jump ? [{ i: f.at + 1 + c.round.why.jump.i }] : [],
      label: `גרף נרות יומי, המחיר האחרון ${seen.at(-1)[4].toFixed(1)}`,
    }));
    box.innerHTML = chart.svg;
    if (!still) box.style.height = beside(root.querySelector('.tr-grid')) ? '' : height + 'px';
    if (mouse && !grab) cross(c); else if (!gliding) read(null);
  }
  function read(i) {
    const c = now(), el = $('trainRead'), seen = c.f.bars.slice(0, c.f.at + 1 + c.shown), k = i === null ? seen.length - 1 : Math.min(seen.length - 1, Math.max(0, i)), [d, o, h, l, x] = seen[k], ch = k ? (x / seen[k - 1][4] - 1) * 100 : 0;
    const names = INDICATORS.filter(q => q[3] && s.prefs.show.includes(q[0])).map(([key, name, col, , cls = '']) => { const v = chart.data[key][k]; return `<span style="--c:${col}"><i class="${cls}"></i>${ltr(name)} ${v === null ? '–' : v.toFixed(1)}</span>`; }).join('');
    el.innerHTML = `<b>${c.phase === 'done' ? day(d) : k === c.f.at ? 'יום ההחלטה' : k > c.f.at ? `יום ${k - c.f.at} אחרי` : `${c.f.at - k} ימים לפני`}</b><span dir="ltr">O ${o.toFixed(2)} H ${h.toFixed(2)} L ${l.toFixed(2)} C ${x.toFixed(2)} <b class="${tone(ch)}">${signed(ch)}%</b></span>${names}`;
  }
  const lines = c => (c.phase === 'manage' ? c.live : c.plan), free = c => c?.phase === 'plan' && !!c.pick || c?.phase === 'manage' && !!c.asking;   // the lines on the chart, and whether they can be moved now
  const problem = c => (c.phase === 'manage' ? c.asking ? M.moveError(c.live, c.was, last(c), c.loose) : '' : c.phase === 'ended' ? '' : T.planError(c.plan));
  const slide = (c, line, price) => (c.asking ? holdTo(c.live, c.was, line, price, last(c), hold, c.loose) : dragTo(c.plan, line, price, hold));
  const at = e => { const r = $('trainChart').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // A drag is one movement, however far: the line stays under the pointer, and near the edge of the chart the scale opens by itself for
  // as long as it is held there. On release the scale settles gently around the plan. All of it is drawn once a frame.
  let grab = null, settling = 0;
  root.addEventListener('pointerdown', e => {
    const c = now();
    if (grab || !e.target.closest?.('[data-line]') || !free(c)) return;
    e.preventDefault();
    if (problem(c) && good?.of === c) Object.assign(lines(c), good.plan);
    const own = lines(c);
    cancelAnimationFrame(settling);
    settling = 0;
    // Where the lines are close to each other, the nearest one is taken.
    const y = at(e)[1], L = chart.L, line = ['target', 'stop', ...(c.asking ? [] : ['entry'])].sort((a, b) => Math.abs(L.y(own[a]) - y) - Math.abs(L.y(own[b]) - y))[0];
    grab = { of: c, line, y, off: L.y(own[line]) - y, pointer: e.pointerId, moved: false, last: 0 };
    hold = L.range;
    $('trainChart').setPointerCapture(e.pointerId);
    $('trainChart').classList.add('is-pulling');
    grab.frame = requestAnimationFrame(pull);
  });
  function pull(t) {
    const g = grab, c = now();
    if (!g) return;
    if (c !== g.of || !free(c) || !$('trainChart')) { grab = null; hold = null; return; }
    const seconds = g.last ? Math.min(0.05, (t - g.last) / 1000) : 0, y = g.y + g.off, own = lines(c), was = own[g.line], range = hold;
    g.last = t;
    if (g.moved) {
      const edge = edgeOf(y, chart.L);
      // The scale opens only for a line that is free to go on that way.
      if (edge && slide(c, g.line, priceAt(y, chart.L))[1]) hold = stretch(hold, edge, seconds);
      own[g.line] = slide(c, g.line, priceAt(y, { ...chart.L, price: v => priceIn(hold, v) }))[0];
      if (own[g.line] !== was || hold !== range) { draw(); numbers(); }
    }
    g.frame = requestAnimationFrame(pull);
  }
  const priceIn = ([lo, hi], y) => { const [a, b] = chart.L.range; return lo + (hi - lo) * (chart.L.price(y) - a) / (b - a); };
  function ease(c, from) {
    hold = null;
    if (c.phase === 'manage') { cam.goal = null; draw(); return; }
    draw();
    const to = chart.L.range;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || from.every((v, i) => Math.abs(v - to[i]) < 0.01)) return;
    let start = 0;
    const go = t => {
      start ||= t;
      const k = Math.min(1, (t - start) / 260), e = 1 - (1 - k) ** 3, over = k === 1 || now() !== c || !free(c);
      hold = over ? null : from.map((v, i) => v + (to[i] - v) * e);
      settling = over ? 0 : requestAnimationFrame(go);
      draw();
    };
    hold = from;
    settling = requestAnimationFrame(go);
    draw();
  }
  root.addEventListener('pointermove', e => {
    const box = $('trainChart'), c = now();
    if (!box || !c?.f || !box.contains(e.target)) return;
    const [x, y] = at(e);
    if (grab) { if (e.pointerId === grab.pointer) { grab.moved ||= Math.abs(y - grab.y) > 1; if (grab.moved) grab.y = y; } return; }
    mouse = [x, y];
    cross(c);
  });
  function cross(c) {
    const [x, y] = mouse, el = $('trainChart').querySelector('.tc-cross'), L = chart.L, i = Math.round(x / L.step - 0.5 + L.off) + L.first, inside = x < L.plotW && i <= c.f.at + c.shown, [v, h] = el.children;
    el.toggleAttribute('hidden', x >= L.plotW);
    v.setAttribute('x1', L.x(i)); v.setAttribute('x2', L.x(i)); h.setAttribute('y1', y); h.setAttribute('y2', y);
    read(inside ? i : null);
  }
  const drop = e => {
    if (!grab || e.pointerId !== grab.pointer) return;
    cancelAnimationFrame(grab.frame);
    pull(performance.now());   // the last place of the pointer, also when it was let go between two frames
    if (!grab) return;
    cancelAnimationFrame(grab.frame);
    const c = grab.of;
    grab = null;
    $('trainChart')?.classList.remove('is-pulling');
    ease(c, hold);
  };
  root.addEventListener('pointerup', drop);
  root.addEventListener('pointercancel', drop);
  root.addEventListener('pointerout', e => { if (e.target.closest?.('#trainChart') && !$('trainChart').contains(e.relatedTarget)) mouse = null; if (!grab && e.target.closest?.('#trainChart') && !$('trainChart').contains(e.relatedTarget)) { $('trainChart').querySelector('.tc-cross')?.setAttribute('hidden', ''); if (now()?.f) read(null); } });

  // ── The side: the plan, the replay, the result ──
  // A held position has one panel, while the days go by and when they stop: the same things in the same places, and only what can be
  // pressed changes. So nothing jumps between one stop and the next.
  function manageNow(c) {
    const box = $('trainSide'), main = $('trainMain');
    if (!main) return;
    const asks = !!c.asking, open = isOpen(c), bad = asks ? problem(c) : '', put = (el, html) => { if (el.dataset.now !== html) { el.dataset.now = html; el.innerHTML = html; } };
    const away = asks && (c.live.stop - c.was.stop) * c.plan.side < -0.005, moved = asks && (c.trail !== M.trailOf(c.acts) || ['stop', 'target'].some(k => c.live[k] !== c.was[k]));
    if (away) c.trail = 0;   // a stop that follows would come right back
    for (const k of ['stop', 'target']) { const el = $('train-' + k); if (document.activeElement !== el || !asks) el.value = c.live[k]; el.disabled = !asks; }
    $('trainMsg').textContent = bad;
    box.classList.toggle('is-running', !asks);
    put($('trainWhy'), asks ? c.asking.map(k => STOPS[k]).join('. ') : open ? 'הפוזיציה מוחזקת' : 'מחכים לכניסה');
    $('trainWhy').classList.toggle('is-why', asks);
    put($('trainLock'), asks ? lockText(c, away) : `${icon('lock')} ${c.trail ? `הסטופ נגרר, ${ltr(M.TRAILS[c.trail])}` : 'הסטופ נעול: רק מתקרב למחיר.'}`);
    const had = open ? bookOf(c) : null;
    for (const b of box.querySelectorAll('[data-trail]')) { b.disabled = !asks; b.setAttribute('aria-pressed', String(b.dataset.trail === String(c.trail))); }
    for (const b of box.querySelectorAll('[data-trade]')) {
      const [what, part] = b.dataset.trade.split(':'), most = what === 'buy' && !!had && !M.canBuy(had, Number(part));
      b.disabled = !asks || most;
      b.title = most ? `אפשר להחזיק עד פי ${M.MOST_HELD} מהגודל הראשון` : '';
      b.setAttribute('aria-pressed', String(b.dataset.trade === (c.trade ? `${c.trade.do}:${c.trade.part}` : '')));
    }
    box.querySelector('.tr-by [data-do="skip"]').disabled = asks;
    box.querySelector('.tr-by [data-do="step"]').disabled = asks && (!!c.trade || moved);
    if (asks) { main.dataset.act = 'go'; delete main.dataset.do; } else { main.dataset.do = 'play'; delete main.dataset.act; }
    put(main, asks ? (c.trade ? tradeText(c) : moved ? 'להמשיך עם הקווים החדשים' : 'להמשיך להחזיק') : playText(open));
    const b = open ? bookOf(c, true) : null, out = b && b.qty < 1e-9, size = !b ? '–' : c.trade ? `${sizeText(had.qty)} ← ${sizeText(b.qty)}` : sizeText(b.qty), cell = (name, v, cls = '') => `<span>${name} <b class="${cls}">${v}</b></span>`, end = k => (b ? [R(b.at(c.live[k])), tone(b.at(c.live[k]))] : ['–']);
    put($('trainAfter'), bad ? '' : out ? cell('תוצאה סופית', R(b.banked), tone(b.banked)) : cell('מוחזק', size) + cell('מחיר כניסה ממוצע', b ? ltr(b.avg.toFixed(1)) : '–') + cell('תוצאה בסטופ', ...end('stop')) + cell('תוצאה ביעד', ...end('target')));
    const left = c.beat === null ? 0 : c.beat - c.shown, days1 = left === 1 ? 'נר אחד' : `${left} נרות`;
    put($('trainNext'), asks ? c.next ? 'היעד הבא כבר מסומן, ואפשר להזיז אותו.' : 'מכירה וקנייה בסגירת היום, באחוזים ממה שמוחזק.' : !open ? 'הימים רצים עד שהמחיר מגיע לכניסה.'
      : left > 0 ? `העצירה הבאה: בעוד ${days1}${s.prefs.events ? ', או קודם באירוע' : ', או קודם ביעד'}.` : s.prefs.events ? 'העצירה הבאה: באירוע הקרוב.' : 'העצירה הבאה: ביעד או בסוף הזמן.');
  }
  const KEYS = '<p class="sub tr-keys"><kbd>רווח</kbd> עצירה והמשך <kbd>→</kbd> נר אחד</p>';
  const chooser = (key, name, list, on) => `<div class="seg tr-hold" role="group" aria-label="${name}"><span>${name}</span>${list.map(([v, t]) => `<button type="button" data-${key}="${v}" aria-pressed="${v === on}">${t}</button>`).join('')}</div>`;
  const paceRow = () => chooser('pace', 'שניות לנר', T.PACES.map(v => [v, ltr(v)]), s.prefs.pace);
  const paces = () => `<div class="tr-pace">${paceRow()}${chooser('every', 'נרות לעצירה', T.BEATS.map(v => [v, v || 'בלי']), s.prefs.every)}${chooser('events', 'עצירה באירוע', [['1', 'כן'], ['', 'לא']], s.prefs.events ? '1' : '')}
    <p class="sub">אירוע: קרוב ליעד, ירידה של ${ltr('1R')} מהשיא או חציית ממוצע 50. ביעד ובסוף הזמן עוצרים תמיד.</p></div>`;
  /** The pace, or what stops the days, was changed: it counts from this day on, also while they go by. */
  function paced(key, value) {
    const c = now();
    s.prefs[key] = value;
    save();
    for (const b of root.querySelectorAll(`[data-${key}]`)) b.setAttribute('aria-pressed', String(b.dataset[key] === String(key === 'events' ? value ? '1' : '' : value)));
    if (key !== 'pace' && c?.phase === 'manage') { c.since = c.shown; if (!c.asking) { onward(c); manageNow(c); } }
    if (timer) run(true);
  }
  function numbers() {
    const c = now(), plan = lines(c), bad = problem(c);
    for (const k of ['entry', 'stop', 'target']) { const el = $('train-' + k); if (el && document.activeElement !== el) el.value = plan[k]; }
    $('trainMsg').textContent = bad;
    if (c.phase === 'manage') { manageNow(c); return; }
    const off = v => ltr(signed((v / plan.entry - 1) * 100) + '%');
    $('trainRatio').innerHTML = bad ? '' : `<span>סיכון <b class="is-loss">${off(plan.stop)}</b></span><span>סיכוי <b class="is-gain">${off(plan.target)}</b></span><span>יחס <b>${ltr(T.ratioOf(plan).toFixed(1) + 'R')}</b></span>`;
    $('trainOrder').textContent = bad ? '' : Math.abs(plan.entry - 100) < 0.005 ? `${plan.side > 0 ? 'קנייה' : 'מכירה בשורט'} במחיר השוק, בפתיחה של היום הבא.` : 'פקודה שמחכה למחיר, עד 10 ימי מסחר.';
  }
  const chips = (list, on, attr) => list.map(t => `<button type="button" class="inv-chip" data-${attr}="${esc(t)}" aria-pressed="${on.includes(t)}">${esc(t)}</button>`).join('');
  // The indicators are one reason that opens to three: a small list beside it, that stays open while they are chosen.
  const SIGNS = 'אינדיקטורים', signText = (tags, act) => { const n = T.SIGNALS.filter(x => tags.includes(T.signalTag(x, act))); return n.length === 1 ? ltr(n[0]) : SIGNS + (n.length ? ` <small>${n.length}</small>` : ''); };
  function reasons(list, tags, act) {
    const own = T.SIGNALS.map(x => T.signalTag(x, act)), plain = list.filter(t => !own.includes(t)), all = plain.map(t => chips([t], tags, 'tag'));
    all.splice(3, 0, `<button type="button" class="inv-chip tr-signs" data-signs="${act}" aria-haspopup="menu" aria-expanded="false" aria-pressed="${own.some(t => tags.includes(t))}" title="${SIGNS}: ${T.SIGNALS.join(', ')}"><span>${signText(tags, act)}</span>${icon('chevron-down')}</button>`);
    return all.join('');
  }
  function pickSigns(button) {
    const c = now(), act = button.dataset.signs, on = x => c.tags.includes(T.signalTag(x, act));
    openMenu(button, `<small>${act === 'enter' ? 'אינדיקטורים בעד הכניסה' : 'אינדיקטורים נגד הכניסה'}</small>${T.SIGNALS.map(x => `<button type="button" role="menuitemcheckbox" aria-checked="${on(x)}" data-pick="${x}">${icon('check')} ${ltr(x)}</button>`).join('')}`, (x, row) => {
      const tag = T.signalTag(x, act);
      c.tags = on(x) ? c.tags.filter(t => t !== tag) : [...c.tags, tag];
      row.setAttribute('aria-checked', String(on(x)));
      button.setAttribute('aria-pressed', String(T.SIGNALS.some(on)));
      button.querySelector('span').innerHTML = signText(c.tags, act);
      steps();
      split();
    }, { stay: true });
  }
  const field = (k, name) => `<label class="tr-num is-${k}">${name}<input id="train-${k}" data-num="${k}" type="number" step="0.1" min="0.1" inputmode="decimal" dir="ltr" value="${lines(now())[k]}" /></label>`;
  // On a phone a summary that is too tall is shown a part at a time, by these buttons; beside the chart each part scrolls in its place.
  const parts = names => `<div class="seg tr-parts" role="group" aria-label="מה להציג">${names.map((t, i) => `<button type="button" data-part="${i}">${t}</button>`).join('')}</div>`;
  function split() {
    const c = now(), box = $('trainSide');
    if (!box?.querySelector('.tr-parts')) { box?.classList.remove('is-split'); return; }
    box.classList.remove('is-split');
    if (!fit() && box.offsetHeight > innerHeight - 76) box.classList.add('is-split');
    box.dataset.show = c.part ||= '0';
    for (const b of box.querySelectorAll('[data-part]')) {
      b.setAttribute('aria-pressed', String(b.dataset.part === c.part));
    }
  }
  // Beside the chart, the main button has one fixed place in every stage: under a head and a middle of fixed heights (.tr-head, .tr-mid),
  // where what is decided on stands, and above all the rest (.tr-low). On a phone the parts simply follow each other.
  // A round is decided one step at a time: what to do (c.pick: 1 long, -1 short, 0 pass), one list of reasons for just that, and then
  // the plan, for an entry, with the button that does it. A step appears in its turn, and once it is there it stays (c.step).
  // The strategy of an entry (c.way): its id, '' for none, undefined while it was not said. In practice it is the one that is in focus; in a test it is
  // chosen each time, so an entry waits for it. c.met: the rules that were there. c.sure: how sure the user is, 1 to 3.
  const ways = c => (c.pick ? plansFor(s.plans, c.pick) : []), wayOf = c => ways(c).find(p => p.id === c.way);
  const wayFirst = c => (c.mode === 'practice' && ways(c).some(p => p.id === s.prefs.focus) ? s.prefs.focus : c.mode === 'practice' ? '' : undefined);
  const ideaNow = c => { const p = wayOf(c); return p ? goodIdea({ id: p.id, v: p.v, ok: p.rules.every((_, i) => c.met?.includes(i)), sure: c.sure }) : null; };
  const canDo = (c, act) => (act === 'pass' ? c.pick === 0 : !!c.pick && (!ways(c).length || c.way !== undefined)) && !!(c.tags.length || c.note.trim() || act === 'enter' && wayOf(c));
  function wayRow(c) {
    const list = ways(c), p = wayOf(c);
    if (!list.length) return s.plans.length ? '' : `<p class="sub">רוצה לדעת איזו שיטה עובדת? <button type="button" class="link-btn" data-tab="plans">הגדרת אסטרטגיה</button></p>`;
    return `<select id="trainWay" aria-label="אסטרטגיה">${c.way === undefined ? '<option value="?" selected>בחירת אסטרטגיה…</option>' : ''}${list.map(q => `<option value="${esc(q.id)}"${q === p ? ' selected' : ''}>${esc(q.name)}</option>`).join('')}<option value=""${c.way === '' ? ' selected' : ''}>בלי אסטרטגיה</option></select>
      ${p ? `<div class="tr-met" role="group" aria-label="מה מתקיים בגרף">${p.rules.map((t, i) => `<label><input type="checkbox" data-met="${i}"${c.met?.includes(i) ? ' checked' : ''} /><span>${esc(t)}</span></label>`).join('')}</div>${chooser('sure', 'כמה בטוח?', [[1, 'קצת'], [2, 'בינוני'], [3, 'מאוד']], c.sure)}` : ''}`;
  }
  // Another strategy: only the list of the reasons is drawn again, and what was chosen before stays.
  function pickWay(c, id) {
    Object.assign(c, { way: id, met: [], sure: undefined });
    const box = $('trainSide').querySelector('.tr-mid'), t = document.createElement('template');
    t.innerHTML = planSide(c);
    box.replaceChildren(...t.content.querySelector('.tr-mid').childNodes);
    steps();
    split();
    $('trainWay').focus({ preventScroll: true });
  }
  const reachedStep = (c, id) => (id === 'why' ? c.step >= 2 : c.step >= 3 && (id === 'go' || !!c.pick));
  function planSide(c) {
    const act = c.pick === 0 ? 'pass' : 'enter', why = act === 'pass' ? T.PASSES : T.whysOf(c.plan.side).enter, ask = act === 'pass' ? 'למה לוותר?' : c.plan.side > 0 ? 'למה לונג?' : 'למה שורט?';
    const step = id => `data-step="${id}" data-fold${reachedStep(c, id) ? '' : ' hidden'}`;
    return `<div class="tr-head tr-step"><h3><i>1</i>לונג, שורט או ויתור?</h3><div class="seg tr-side" role="group" aria-label="מה עושים עם הגרף"><button type="button" data-side="1" aria-pressed="${c.pick === 1}">${icon('arrow-up-right')} לונג</button><button type="button" data-side="-1" aria-pressed="${c.pick === -1}">${icon('arrow-down-right')} שורט</button><button type="button" data-side="0" aria-pressed="${c.pick === 0}">${icon('x')} ויתור</button></div></div>
      <div class="tr-scroll tr-mid">${c.pick === undefined ? '<p class="sub tr-first">אחרי הבחירה יופיעו כאן הסיבות.</p>' : ''}<div class="tr-step" ${step('why')}><h3><i>2</i>${ask} <span class="sub">${act === 'enter' && ways(c).length ? 'איזו אסטרטגיה?' : 'לפחות סיבה אחת, או במילים שלך'}</span></h3>${act === 'enter' ? wayRow(c) : ''}${act === 'enter' && wayOf(c) ? '<p class="sub tr-more">סיבות נוספות, לא חובה</p>' : ''}
      <div class="inv-chips" role="group" aria-label="${ask}">${reasons(why, c.tags, act)}</div>
      <label class="tr-words"><span>הסבר במילים שלך</span><textarea id="trainNote" rows="2" maxlength="1000" placeholder="מה ראית בגרף, ומה יגיד לך שטעית?">${esc(c.note)}</textarea></label></div></div>
      <div class="form-actions tr-go${reachedStep(c, 'go') ? '' : ' is-early'}"><button type="button" class="btn-primary" data-do="commit">ביצוע</button></div><p class="note" id="trainMsg" role="alert"></p>
      <div class="tr-scroll tr-low"><div class="tr-step" ${step('plan')}><h3><i>3</i>התוכנית</h3><div class="tr-nums">${field('entry', 'כניסה')}${field('stop', 'סטופ')}${field('target', 'יעד')}</div>
      <div class="seg tr-hold" role="group" aria-label="זמן החזקה מרבי, בימי מסחר"><span>החזקה עד</span>${T.HOLDS.map(n => `<button type="button" data-hold="${n}" aria-pressed="${n === c.plan.hold}"${holds(c).includes(n) ? '' : ' disabled'}>${n} יום</button>`).join('')}</div>
      ${c.mode === 'practice' ? `<div class="seg tr-hold" role="group" aria-label="מה קורה אחרי הכניסה" data-each><span>אחרי הכניסה</span>${[['', 'יעד קבוע'], ['1', 'ניהול שלי']].map(([k, t]) => `<button type="button" data-handle="${k}" aria-pressed="${!!k === s.prefs.handle}">${t}</button>`).join('')}</div>` : ''}
      <p class="tr-ratio" id="trainRatio"></p><p class="sub" id="trainOrder"></p></div>${pastBox(c)}</div>`;
  }
  // How the same choice and the same reasons went before. The open test is left out, so that nothing of it is told before its end,
  // and so is the round that is on the screen.
  function pastRows(c) {
    const pick = c.phase === 'plan' ? c.pick : c.act === 'pass' ? 0 : c.plan.side, list = past(s.rounds.filter(r => r.id !== c.round?.id && (!r.test || r.test !== s.test?.id)), pick, c.tags || []);
    if (!list.some(x => x.n)) return '<p class="sub">אחרי כמה החלטות יופיע כאן איך הצליחו אצלך אותה בחירה ואותן סיבות.</p>';
    return `<ul>${list.map(x => `<li><span>${esc(x.name)}</span>${x.n ? `<span class="tr-track"><i style="--w:${Math.round(100 * x.good / x.n)}%"></i></span><b class="${x.pass ? '' : tone(x.avg)}">${x.pass ? ltr(Math.round(100 * x.good / x.n) + '%') : R(x.avg)}</b><small>${x.good} מתוך ${x.n} ${x.pass ? 'היו נכונים' : 'הרוויחו'}${x.n < FEW ? ', עדיין מעט' : ''}</small>` : '<small>עוד לא היה</small>'}</li>`).join('')}</ul>`;
  }
  // The entries of the open test so far. Only what they brought: the papers and the reasons are told when it ends.
  const usd = v => ltr((v > 0 ? '+' : v < 0 ? '−' : '') + '$' + Math.abs(v).toFixed(2));
  function tallyRows() {
    const list = s.rounds.filter(r => r.test === s.test.id).map((r, i) => ({ r, n: i + 1, y: T.yieldOf(r) })), made = list.filter(x => x.y), sum = k => made.reduce((a, x) => a + x.y[k], 0);
    if (!list.length) return '<p class="sub">אחרי ההחלטה הראשונה יופיעו כאן העסקאות של הבחינה.</p>';
    const cells = y => `<td class="${tone(y.usd)}">${usd(y.usd)}</td><td class="${tone(y.pct)}">${ltr(signed(y.pct) + '%')}</td><td class="${tone(y.r)}">${R(y.r)}</td>`;
    return `<table class="tr-tally"><thead><tr><th>גרף</th><th>החלטה</th><th>דולר</th><th>אחוז</th><th>R</th></tr></thead><tbody>${made.length ? `<tr class="is-sum"><td colspan="2">סך הכול</td>${cells({ usd: sum('usd'), pct: sum('pct'), r: sum('r') })}</tr>` : ''}${list.reverse().map(({ r, n, y }) => `<tr><td>${n}</td><td>${r.act === 'pass' ? 'ויתור' : r.side > 0 ? 'לונג' : 'שורט'}</td>${y ? cells(y) : `<td colspan="3" class="sub">${r.act === 'pass' ? 'בלי עסקה' : 'לא נכנסת'}</td>`}</tr>`).join('')}</tbody></table><p class="sub">לפי ${ltr('$' + T.STAKE)} בכל כניסה.</p>`;
  }
  const tallied = c => c.mode === 'test' && !!s.test && s.prefs.tally;
  const pastBody = c => (tallied(c) ? tallyRows() : pastRows(c));
  const pastBox = c => `<section class="tr-past">${c.mode === 'test' ? `<div class="seg" role="group" aria-label="מה להציג">${[['1', 'הבחינה עד עכשיו'], ['', 'ההיסטוריה שלי']].map(([k, t]) => `<button type="button" data-tally="${k}" aria-pressed="${!!k === s.prefs.tally}">${t}</button>`).join('')}</div>` : '<h3>איך זה הלך לך עד היום</h3>'}<div id="trainPast">${pastBody(c)}</div></section>`;
  function steps() {
    const c = now(), box = $('trainSide'), go = box?.querySelector('.tr-go');
    if (!go) return;
    const was = c.step, ready = canDo(c, c.pick ? 'enter' : 'pass');
    c.step = Math.max(c.step || 1, c.pick === undefined ? 1 : ready ? 3 : 2);
    for (const el of box.querySelectorAll('[data-step]')) el.hidden = !reachedStep(c, el.dataset.step);
    go.classList.toggle('is-early', !reachedStep(c, 'go'));
    go.querySelector('button').disabled = !ready;
    $('trainPast').innerHTML = pastBody(c);
    // One above the other, as on a phone, what has just appeared is brought into sight, once it is fully open.
    if (was && c.step > was && !beside(root.querySelector('.tr-grid')) && document.activeElement?.id !== 'trainNote') Promise.allSettled(box.getAnimations({ subtree: true }).map(a => a.finished)).then(() => (c.step === 3 ? go : box.querySelector('[data-step="why"]')).scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }
  function live(c) {
    const el = $('trainLive');
    if (!el) return;
    const out = c.round?.out || held(c), open = out.start >= 0 && c.shown > out.start, price = last(c), fill = out.fill ?? c.plan.entry, b = open && c.act === 'enter' && c.acts ? bookOf(c) : null, gain = p => (p - fill) * c.plan.side / Math.abs(c.plan.entry - c.plan.stop);
    const v = !open ? 0 : b ? b.at(price) : gain(price);
    el.innerHTML = `<span class="sub">יום ${c.shown}${c.shown > limit(c) ? ', אחרי הזמן שתכננת' : ` מתוך ${limit(c)}`}${b && Math.abs(b.qty - 1) > 1e-9 ? ` · מוחזק ${sizeText(b.qty)}` : ''}</span>${c.act === 'enter' ? `<strong class="${open ? tone(v) : ''}">${open ? R(v) : 'מחכה לכניסה'}</strong>` : `<strong class="${tone(price - 100)}">${ltr(signed(price - 100) + '%')}</strong>`}`;
    const x = $('trainLeave');
    if (x) x.disabled = !open;
  }
  function replaySide(c) {
    return `<div class="tr-head"><h2>${c.act === 'enter' ? 'מה קורה עם הפוזיציה' : 'מה קורה בלי הפוזיציה'}</h2><div class="tr-live" id="trainLive" aria-live="off"></div></div><div class="tr-scroll tr-mid">${recap(c)}</div>
      <div class="tr-play"><button type="button" class="btn-primary" id="trainPlay" data-do="play"></button><button type="button" class="btn-ghost" data-do="step" aria-keyshortcuts="ArrowRight">נר אחד</button><button type="button" class="btn-ghost" data-do="skip">${icon('skip-forward')} לסוף</button></div>
      <div class="tr-scroll tr-low"><div class="tr-pace">${paceRow()}${KEYS}</div>
      ${c.act === 'enter' && c.mode === 'practice' && !c.acts ? '<div class="form-actions"><button type="button" class="btn-ghost is-strong" id="trainLeave" data-do="leave">יציאה בסגירה של היום הזה</button></div>' : ''}${pastBox(c)}</div>`;
  }
  // The words of a trade follow the side: what closes a long is a sale, and what closes a short is a purchase that covers it.
  const pctText = v => ltr(Math.round(v * 100) + '%'), sizeText = q => pctText(q);
  function tradeText(c) {
    const { do: what, part } = c.trade, long = c.plan.side > 0, p = `\u2066${part * 100}%\u2069`;
    if (what === 'buy') return long ? `לקנות עוד ${p} ולהמשיך` : `להגדיל את השורט ב־${p} ולהמשיך`;
    return part === 1 ? (long ? 'למכור הכול ולצאת' : 'לכסות הכול ולצאת') : `${long ? 'למכור' : 'לכסות'} ${p} ולהמשיך`;
  }
  function trades(c) {
    const long = c.plan.side > 0, row = (what, name) => `<div class="seg tr-hold tr-trade is-${what}" role="group" aria-label="${name}, חלק ממה שמוחזק עכשיו"><span>${name}</span>${M.PARTS.map(p => `<button type="button" data-trade="${what}:${p}" aria-pressed="false">${pctText(p)}</button>`).join('')}</div>`;
    return row('sell', long ? 'מכירה' : 'כיסוי') + row('buy', long ? 'קנייה' : 'הגדלה');
  }
  // The stop that is moved away: not forbidden, but never by accident. It is opened on purpose, its price is said before, and it is counted after.
  const lockText = (c, away) => (c.loose && away ? `<b class="is-loss">הרחקת סטופ.</b> ההפסד האפשרי גדל, וזה יירשם בסיכום.`
    : c.trail && !c.loose && !(c.live.stop - c.was.stop) && c.trail !== M.trailOf(c.acts) ? 'הסטופ הנגרר יתחיל לזוז כשהמחיר יתקדם מספיק.'
    : c.loose ? 'הסטופ פתוח. אפשר להרחיק אותו בגרף או במספרים.' : `${icon('lock')} הסטופ נעול: רק מתקרב למחיר. <button type="button" class="link-btn" data-loose>פתיחה להרחקה</button>`);
  const trails = () => `<div class="seg tr-hold tr-trail" role="group" aria-label="סטופ נגרר: מתקדם עם המחיר בסוף כל יום, ולא חוזר"><span>סטופ נגרר</span><button type="button" data-trail="0" aria-pressed="false">בלי</button>${Object.entries(M.TRAILS).map(([k, t]) => `<button type="button" data-trail="${k}" aria-pressed="false" title="${TRAIL_SAYS[k]}">${ltr(t)}</button>`).join('')}</div>`;
  function pickTrail(c, kind) {
    c.trail = kind;
    const to = kind ? M.trailAt(kind, c.plan, c.f, c.shown - 1, held(c)) : null;
    c.live.stop = to !== null && (to - c.was.stop) * c.plan.side > 0 ? to : c.was.stop;
    numbers();
    draw();
  }
  // What was marked before the entry stays in sight while the position is open.
  const whyLine = c => (c.act === 'enter' && c.tags.length ? `<p class="sub tr-whys">נכנסת בגלל: ${c.tags.map(t => `<b>${esc(t)}</b>`).join(', ')}</p>` : '');
  // What was decided stays in sight while the days go by, in the place where it was chosen.
  function recap(c) {
    const p = c.plan, enter = c.act === 'enter', why = [(c.tags || []).map(esc).join(' · '), esc(c.note?.trim() || '')].filter(Boolean);
    return `<dl class="tr-facts tr-recap">${fact('ההחלטה', enter ? (p.side > 0 ? 'לונג' : 'שורט') : 'ויתור')}${why.length ? fact('הסיבות', ...why) : ''}${enter ? fact('התוכנית', `כניסה ${ltr(p.entry.toFixed(1))}`, `סטופ ${ltr(p.stop.toFixed(1))} · יעד ${ltr(p.target.toFixed(1))}`) : ''}</dl>`;
  }
  function manageSide(c) {
    return `<div class="tr-head"><h2 id="trainWhy"></h2><div class="tr-live" id="trainLive" aria-live="off"></div></div>
      <div class="tr-scroll tr-mid"><div class="tr-nums is-two">${field('stop', 'סטופ')}${field('target', 'יעד')}</div><p class="tr-lock" id="trainLock"></p>${trails()}${trades(c)}</div>
      <div class="form-actions is-ask"><button type="button" class="btn-primary" id="trainMain"></button></div><p class="note" id="trainMsg" role="alert"></p>
      <div class="tr-scroll tr-low"><p class="sub tr-next" id="trainNext"></p><div class="tr-by"><button type="button" class="btn-ghost" data-do="step" aria-keyshortcuts="ArrowRight">נר אחד</button><button type="button" class="btn-ghost" data-do="skip">${icon('skip-forward')} לעצירה הבאה</button></div>${KEYS}
      <p class="tr-ratio is-after" id="trainAfter"></p>${paces()}${whyLine(c)}${pastBox(c)}</div>`;
  }
  function endedSide(c) {
    const o = c.round.out, out = none(c.round);
    return `<div class="tr-head"><h2>הפוזיציה הסתיימה</h2><p class="tr-result">${out ? 'לא נכנסת' : `<span class="${tone(o.r)}">${R(o.r)}</span>`}</p></div>
      <div class="tr-scroll tr-mid"><dl class="tr-facts">${fact('איך נגמר', endText(c.round))}${out ? '' : fact('הרווח הגדול בדרך', R(o.peak ?? o.best))}</dl><p class="sub">שם המניה, מה קרה אחר כך והציון יופיעו בסיכום.</p></div>
      <div class="form-actions"><button type="button" class="btn-primary" data-do="go">${complete() ? 'לסיכום הבחינה' : 'הגרף הבא'}</button></div>
      <div class="tr-scroll tr-low">${recap(c)}${pastBox(c)}</div>`;
  }
  // ── What a finished trade shows: what was done, whether it could be known, and short facts ──
  const fact = (name, value, more = '', cls = '') => `<div><dt>${name}</dt><dd class="${cls}">${value}${more ? `<small>${more}</small>` : ''}</dd></div>`;
  const none = r => M.AFTER_ENTRY.includes(r.out.kind);
  const endText = r => (r.managed && r.act === 'enter' && r.out.kind === 'left' ? 'יצאת מהפוזיציה' : ENDS[r.out.kind]) + (none(r) ? '' : `, ביום ${r.out.at + 1}`);
  // The furthest the price went the plan's way, over all the days that followed: [%, day].
  const reach = c => { const p = c.plan, l = days(c).slice(0, limit(c)).map((b, i) => [p.side > 0 ? b[2] - 100 : 100 - b[3], i]).sort((a, b) => b[0] - a[0])[0]; return [Math.max(0, l[0]), l[1] + 1]; };
  const told = a => a.trail !== undefined || a.do !== 'hold' || a.stop !== undefined || a.target !== undefined;   // a decision to change nothing is not listed
  const actName = (c, a) => (a.do === 'buy' ? (c.plan.side > 0 ? 'קנייה של עוד' : 'הגדלת השורט ב־') : c.plan.side > 0 ? 'מכירה של' : 'כיסוי של') + (a.do === 'buy' && c.plan.side < 0 ? '' : ' ') + pctText(a.do === 'half' ? 0.5 : a.part);
  const actText = (c, a) => [['half', 'sell', 'buy'].includes(a.do) ? `${actName(c, a)} ב־${ltr(c.f.bars[c.f.at + 1 + a.i][4].toFixed(1))}` : a.do === 'close' ? `יציאה ב־${ltr(c.f.bars[c.f.at + 1 + a.i][4].toFixed(1))}` : '', a.stop === undefined ? '' : `סטופ ל־${ltr(a.stop.toFixed(1))}`, a.target === undefined ? '' : `יעד ל־${ltr(a.target.toFixed(1))}`, a.trail === undefined ? '' : a.trail ? `סטופ נגרר, ${ltr(M.TRAILS[a.trail])}` : 'הפסקת הסטופ הנגרר'].filter(Boolean).join(' · ');
  const wideText = v => (Math.abs(v) < 0.005 ? 'לא שינה את התוצאה' : v < 0 ? `עלה לך ${R(v)}` : `הוסיף ${R(v)}, הפעם`);
  /** Did the chart support the plan on the day of the decision? [answer, why], or null when there is nothing to ask. The answer is
   *  only what the signs said: they hardly tell what comes next, so it is never whether the result could be known. */
  function backed(r) {
    const w = r.why, n = w.signs.filter(x => x[1]).length, all = w.signs.length, to = r.side > 0 ? 'לונג' : 'שורט', clear = T.clearly(w.signs), luck = w.luck || T.verdictOf(r) === 'luck';
    if (r.act === 'pass' && !luck && !['missed', 'unclear'].includes(T.verdictOf(r))) return null;
    if (none(r) && r.act === 'enter') return null;
    const said = n ? `${clear ? '' : 'רק '}${n} מתוך ${all} סימנים בגרף תמכו ב${to}` : `אף סימן בגרף לא תמך ב${to}`;
    return [clear ? 'כן' : n >= 2 ? 'חלקית' : 'לא', said + (w.luck ? '. התוצאה נקבעה ביום חריג' : '')];
  }
  function facts(c) {
    const r = c.round, o = r.out, w = r.why, passed = r.act === 'pass', out = [], ask1 = w && backed(r), j = w?.jump, open = !passed && !none(r);
    if (!w) out.push(fact('הגרף תמך במהלך?', 'בבדיקה…'));
    else if (ask1) out.push(fact('הגרף תמך במהלך?', ...ask1));
    if (passed) {
      if (r.auto) out.push(fact('נבדק מול', r.side > 0 ? 'לונג' : 'שורט', 'הכיוון שיותר סימנים בגרף תמכו בו'));
      out.push(fact('אם הייתה כניסה', none(r) ? 'המחיר לא הגיע לכניסה' : R(o.r), none(r) ? '' : endText(r), none(r) ? '' : tone(o.r)));
      const [most, on] = reach(c);
      out.push(fact(`${r.side > 0 ? 'העלייה' : 'הירידה'} הגדולה`, ltr(most.toFixed(1) + '%'), `ביום ${on} מתוך ${limit(c)}`));
    } else {
      out.push(fact('איך נגמר', endText(r)));
      if (open) out.push(fact('בדרך', `${R(o.peak ?? o.best)} בשיא, ${R(o.low ?? o.worst)} בשפל`));
      if (open && r.managed) {
        out.push(fact('הכניסה', o.clean === null ? 'לא הוכרעה' : o.clean ? 'טובה' : 'לא טובה', o.clean === null ? `המחיר לא הגיע ל־${ltr('+1R')} וגם לא לסטופ המקורי` : o.clean ? `המחיר הגיע ל־${ltr('+1R')} לפני הסטופ` : `המחיר הגיע לסטופ לפני ${ltr('+1R')}`, o.clean === null ? '' : tone(o.clean ? 1 : -1)));
        out.push(fact('הניהול', `${R(o.r - o.held)} מול החזקה עד הסוף`, `החזקה עד סוף הזמן שתכננת: ${R(o.held)}. מכירה ביעד: ${R(o.fixed)}`, tone(o.r - o.held)));
        if (o.wide) out.push(fact(o.wide.n === 1 ? 'הרחקת את הסטופ' : `הרחקת את הסטופ ${o.wide.n} פעמים`, wideText(o.r - o.wide.r), `בלי ההרחקה: ${R(o.wide.r)}`, tone(o.r - o.wide.r)));
      }
    }
    if (j) out.push(fact('יום חריג', `${ltr(signed(j.move) + '%')} ב־${day(j.date)}`, esc(w.text) + (w.filed ? ` (${day(w.filed)})` : '')));
    if (w && w.market !== null) out.push(fact('השוק, S&amp;P 500', ltr(signed(w.market) + '%')));
    const way = r.idea && s.plans.find(p => p.id === r.idea.id);
    if (way) out.push(fact('אסטרטגיה', esc(way.name), r.idea.ok ? 'כל הכללים סומנו' : 'לא כל הכללים סומנו'));
    const points = T.pointsOf(r);
    out.push(points === null ? fact('בציון', word(r)) : fact('בציון', `${points} מתוך 100`, [word(r).replace(', חצי ניקוד', ''), ...T.risksOf(r).map(k => RISKS[k])].join('. ')));
    return `<dl class="tr-facts">${out.join('')}</dl>`;
  }
  function signsText(r) {
    const w = r.why, v = T.verdictOf(r), to = r.side > 0 ? 'לונג' : 'שורט';
    if (!w) return '';
    const list = (ok, title) => { const l = w.signs.filter(x => !!x[1] === ok); return l.length ? `<h3>${title}</h3><ul class="tr-signs">${l.map(([t]) => `<li class="${ok ? 'is-gain' : 'is-loss'}">${icon(ok ? 'check' : 'x')}<span>${esc(t)}</span></li>`).join('')}</ul>` : ''; };
    return list(true, r.act === 'pass' && ['missed', 'unclear'].includes(v) ? `מה פספסת: סימנים בעד ${to}` : `סימנים בעד ${to}`) + list(false, `סימנים נגד ${to}`);
  }
  function doneSide(c) {
    const r = c.round, o = r.out, v = T.verdictOf(r), name = PAPERS.find(p => p.symbol === r.symbol)?.name || r.symbol, passed = r.act === 'pass', to = r.side > 0 ? 'לונג' : 'שורט', acts = (r.acts || []).filter(told);
    const head = passed ? (v ? T.VERDICTS[v] : '') : none(r) ? '' : `<span class="${tone(o.r)}">${R(o.r)}</span>`;
    return `<div class="tr-head"><p class="tr-paper"><b dir="ltr">${esc(r.symbol)}</b><span>${ltr(esc(name))}</span><span class="sub">יום ההחלטה ${day(r.date)}</span></p>
      <div class="tr-verdict"><span class="tr-did">${passed ? 'ויתרת, לא נכנסת' : none(r) ? 'רצית להיכנס, ולא נכנסת' : `נכנסת ל${to}`}</span>${head ? `<p class="tr-result${passed ? ` is-${v || 'wait'}` : ''}">${head}</p>` : ''}</div></div>
      <div class="tr-scroll tr-mid">${parts(['מה קרה', 'סימנים ולקח'])}<div data-in="0">${facts(c)}</div></div>
      <div class="form-actions is-ask">${c.mode === 'practice' ? '<button type="button" class="btn-primary" data-do="next">הגרף הבא</button>' : c.list.at(-1) !== r.id ? '<button type="button" class="btn-primary" data-do="after">העסקה הבאה</button>' : `<button type="button" class="btn-primary" data-do="back">${c.from === 'test' ? 'חזרה לסיכום הבחינה' : 'חזרה לרשימה'}</button>`}${c.shown < limit(c) ? '<button type="button" class="btn-ghost" data-do="rest">מה קרה אחר כך</button>' : ''}<button type="button" class="btn-ghost" data-do="again">${icon('rotate-ccw')} ריפליי</button></div>
      <div class="tr-scroll tr-low">${canHold(c) ? `<button type="button" class="btn-ghost is-strong tr-on" data-do="hold">להמשיך להחזיק עוד ${Math.min(T.AFTER, days(c).length - limit(c))} ימי מסחר</button>` : ''}
      ${acts.length ? `<div data-in="0"><h3>מה החלטת בדרך</h3><ol class="tr-acts">${acts.map((a, i) => `<li><b>${i + 1}</b><span>יום ${a.i + 1}: ${actText(c, a)}</span></li>`).join('')}</ol></div>` : ''}
      <div data-in="1">${signsText(r)}${passed && r.why ? `<details class="tr-mine"><summary>לשנות את הסיווג</summary><div class="inv-chips" role="group" aria-label="סיווג הוויתור">${Object.entries(T.VERDICTS).map(([k, t]) => `<button type="button" class="inv-chip" data-mine="${k}" aria-pressed="${k === v}">${t}</button>`).join('')}</div></details>` : ''}${r.tags?.length || r.note ? `<h3>מה כתבת לפני</h3>${r.tags?.length ? `<p>${r.tags.map(esc).join(' · ')}</p>` : ''}${r.note ? `<p class="tr-note">${esc(r.note)}</p>` : ''}` : ''}
      <label>מה למדתי<textarea id="trainLesson" rows="2" maxlength="1000">${esc(r.lesson || '')}</textarea></label></div></div>`;
  }
  function side() {
    const c = now(), box = $('trainSide');
    if (!box || !c) return;
    const old = $('trainLesson'), typing = old && document.activeElement === old && c.phase === 'done' ? [old.selectionStart, old.selectionEnd] : null;   // the reasons may arrive while the lesson is being written
    const stage = c.phase + (c.asking ? '?' : ''), turned = shownAs.of === c && shownAs.stage !== stage;
    shownAs = { of: c, stage, at: turned ? performance.now() : shownAs.of === c ? shownAs.at : 0 };
    if (c.phase === 'manage' && managed === c && $('trainMain')) {
      $('trainHint').hidden = true;
      manageNow(c);
      live(c);
      return;
    }
    managed = c.phase === 'manage' ? c : null;
    box.classList.remove('is-running');
    box.innerHTML = c.phase === 'plan' ? planSide(c) : c.phase === 'replay' ? replaySide(c) : c.phase === 'manage' ? manageSide(c) : c.phase === 'ended' ? endedSide(c) : doneSide(c);
    $('trainHint').hidden = c.phase !== 'plan' || !c.pick;
    if (free(c) || c.phase === 'plan') numbers();
    if (c.phase === 'plan') steps();
    split();
    if (typing) { $('trainLesson').focus({ preventScroll: true }); $('trainLesson').setSelectionRange(...typing); }
    if (c.phase === 'replay' || c.phase === 'manage') live(c);
    if (playing(c)) run(!!timer);
    if (turned) soften(box);
  }
  // From one stage of a round to the next the main button stays still, and only the words around it come in.
  let shownAs = {}, managed = null;
  function soften(box) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const el of box.querySelectorAll(':scope > :is(.tr-head, .tr-scroll) > *, :scope > :is(.seg, .sub, .tr-facts), :scope > :is(.tr-play, .form-actions) > :not(.btn-primary)')) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  }
  // The buttons of two stages share a place: a press meant for the one that has just gone does not count for the one that came.
  const tooSoon = b => b.matches('#trainSide .btn-primary') && performance.now() - shownAs.at < 450;
  function board(c, top = c.mode === 'review' ? reviewBar(c) : '') {
    if (c.phase === 'load') return `${top}<section class="card empty-card tr-wait"><h2>טוען גרף…</h2><p class="sub">מחירים יומיים אמיתיים.</p></section>`;
    if (c.phase === 'error') return `${top}<section class="card empty-card"><h2>${esc(c.error)}</h2><button type="button" class="btn-primary" data-do="retry">ניסיון נוסף</button></section>`;
    const n = s.prefs.days || (small() ? 60 : 120);
    return `${top}<div class="tr-grid"><section class="card tr-board"><div class="tr-tools"><div class="inv-chips" role="group" aria-label="אינדיקטורים">${INDICATORS.map(([k, name, col, , cls = '']) => `<button type="button" class="inv-chip" data-show="${k}" aria-pressed="${s.prefs.show.includes(k)}" style="--c:${col}"><i class="tr-key ${cls}"></i>${ltr(name)}</button>`).join('')}</div></div>
      <div class="tr-line"><div class="tr-read" id="trainRead"></div><div class="seg tr-days" role="group" aria-label="כמה ימים לראות"><span>ימים</span>${[60, 120, 200].map(d => `<button type="button" data-days="${d}" aria-pressed="${d === n}">${d}</button>`).join('')}</div></div><div id="trainChart" dir="ltr"></div>
      <p class="sub tr-foot">נרות יומיים אמיתיים. המחיר מנורמל: הסגירה ביום ההחלטה היא 100.<span id="trainHint"> גוררים את הקווים על הגרף, או מקלידים מספרים.</span></p></section>
      <section class="card tr-panel" id="trainSide"></section></div>`;
  }

  // Practice may be given to one strategy: it is chosen here once, and stays chosen from chart to chart.
  function focusBar() {
    const list = s.plans.filter(p => !p.old);
    if (!list.length) return '';
    const x = studies(s).find(q => q.plan.id === s.prefs.focus && !q.plan.old);
    return `<section class="card tr-progress tr-focus"><label><b>מתאמנים על</b> <select id="trainFocus"><option value="">הכול</option>${list.map(p => `<option value="${esc(p.id)}"${p === x?.plan ? ' selected' : ''}>${esc(p.name)}, ${SIDES[p.side]}</option>`).join('')}</select></label><span class="sub">${x ? `${x.practice.n === 1 ? 'כניסה אחת' : `${x.practice.n} כניסות`} באימון${x.practice.n ? `, ${R(x.practice.avg)} בממוצע` : ''}. מה שקובע הוא הבחינות.` : 'אפשר לבחור אסטרטגיה אחת ולתרגל רק אותה.'}</span></section>`;
  }

  // ── A test ──
  const answered = () => s.rounds.filter(r => r.test === s.test?.id).length;
  const scoreText = st => (st.score === null ? '–' : st.score);
  function testList(list) {
    return list.length ? `<section class="card"><h2>הבחינות שלי</h2><div class="table-wrap"><table class="table"><thead><tr><th>תאריך</th><th>סוג</th><th>גרפים</th><th>ציון</th><th>סך הכול</th></tr></thead><tbody>${list.map(t => `<tr class="is-link" tabindex="0" role="button" data-test="${esc(t.id)}"><td>${day(new Date(t.at).toLocaleDateString('sv'))}</td><td>${t.managed ? 'עם ניהול' : 'רגילה'}</td><td>${t.rounds.length}${t.rounds.length < t.size ? ` מתוך ${t.size}` : ''}</td><td><b>${scoreText(t.stats)}</b></td><td class="${tone(t.stats.total)}">${R(t.stats.total)}</td></tr>`).join('')}</tbody></table></div></section>` : '';
  }
  // Going through the questions of a finished test, all of them or only those that did not get all the points.
  const wrongOf = list => list.filter(r => T.pointsOf(r) !== null && T.pointsOf(r) < 100);
  function walk(wrong) {
    const all = T.testsOf(s).find(t => t.id === testShown)?.rounds || [], list = (wrong ? wrongOf(all) : all).map(r => r.id);
    if (list.length) review(list[0], 'test', list);
  }
  function walkCard(list) {
    const bad = wrongOf(list).length;
    return `<section class="card tr-walk"><div><h2>מעבר על השאלות</h2><p class="sub">גרף אחרי גרף: מה החלטת, מה קרה ולמה.</p></div><div class="form-actions"><button type="button" class="btn-primary" data-do="walk">${list.length === 1 ? 'לשאלה' : `לכל ${list.length} השאלות`} ${icon('chevron-left')}</button>${bad && bad < list.length ? `<button type="button" class="btn-ghost is-strong" data-do="wrong">${bad === 1 ? 'רק אחת לשיפור' : `רק ${bad} לשיפור`}</button>` : ''}<button type="button" class="btn-ghost is-strong" data-do="${s.test ? 'tests' : 'fresh'}">${s.test ? 'המשך הבחינה הפתוחה' : `${icon('plus')} בחינה חדשה`}</button></div></section>`;
  }
  // An open test is never replaced by a new one: it is gone back to.
  const sizes = (main = true) => `<div class="form-actions tr-sizes">${[5, 10, 20].map(n => `<button type="button" class="${main && n === 10 ? 'btn-primary' : 'btn-ghost is-strong'}" data-size="${n}">${n} גרפים</button>`).join('')}</div>`;
  const kinds = () => `<div class="tr-kinds" data-each role="group" aria-label="סוג הבחינה">${KINDS.map(([k, name, text]) => `<button type="button" data-kind="${k}" aria-pressed="${!!k === s.prefs.managed}"><b>${name}</b><span>${text}</span></button>`).join('')}</div>`;
  const nextTest = () => (s.test ? `<section class="card tr-walk"><div><h2>יש בחינה פתוחה</h2><p class="sub">ענית על ${answered()} מתוך ${s.test.size} גרפים.</p></div><div class="form-actions"><button type="button" class="btn-ghost is-strong" data-do="tests">המשך הבחינה</button></div></section>`
    : `<section class="card tr-walk" id="trainNew"><div><h2>בחינה חדשה</h2><p class="sub">איזו בחינה, וכמה גרפים?</p></div>${kinds()}${sizes(false)}</section>`);
  function testPage() {
    if (cur.review?.from === 'test') return board(cur.review);
    if (s.test && !testShown) return board(cur.test, `<section class="card tr-progress"><b>גרף ${Math.min(s.test.size, answered() + (cur.test?.phase === 'ended' ? 0 : 1))} מתוך ${s.test.size}</b><span class="q-bar"><i style="--w:${100 * answered() / s.test.size}%"></i></span><button type="button" class="btn-ghost" data-do="stop">סיום הבחינה עכשיו</button></section>`);
    const list = T.testsOf(s), one = list.find(t => t.id === testShown);
    if (one) return `${cards(one.stats)}${walkCard(one.rounds)}${manageCard(one.rounds)}<div class="q-cols">${results(one.rounds)}${split2(one.rounds)}</div>${found(one.rounds)}<div class="q-cols">${curve(one.stats.curve)}${passCard(one.stats)}</div>${rows(one.rounds, 'הגרפים בבחינה', one.rounds.length, true)}${nextTest()}${s.test ? '' : '<div class="form-actions"><button type="button" class="btn-ghost" data-do="tests">לכל הבחינות</button></div>'}`;
    return `<section class="card empty-card"><h2>בחינה חדשה</h2><p class="sub">מקבלים גרפים אחד אחרי השני ומחליטים בכל אחד, עם סיבה. בסוף מופיעים הציון, שמות המניות ומה קרה בכל גרף. אפשר לצאת ולהמשיך אחר כך.</p>
      ${kinds()}${sizes()}</section>${testList(list)}`;
  }

  // ── Statistics and the journal ──
  const kpi = (name, value, note, cls = '') => `<article class="card kpi"><span class="kpi-label">${name}</span><strong class="kpi-value ${cls}">${value}</strong><span class="kpi-note">${note}</span></article>`;
  function cards(st) {
    return `<section class="kpis">${kpi('הציון', st.score === null ? '–' : `<bdi dir="ltr">${st.score}<small class="tr-of">/100</small></bdi>`, !st.decided ? 'אין עדיין החלטות לספירה' : st.made.parts.length ? `החלטות ${Math.round(st.made.care)}, תוצאות ${Math.round(st.made.results)}` : 'אין כניסות, ולכן הציון מודד זהירות בלבד')}
      ${kpi('סך הכול', st.entered ? R(st.total) : '–', `${st.entered} כניסות, ${st.passed} ויתורים`, tone(st.total))}
      ${kpi('ממוצע לכניסה', st.avg === null ? '–' : R(st.avg), st.avgWin === null || st.avgLoss === null ? 'R הוא הסכום שבסיכון' : `רווח ממוצע ${R(st.avgWin)}, הפסד ${R(st.avgLoss)}`, tone(st.avg))}
      ${kpi('כניסות ברווח', st.winRate === null ? '–' : Math.round(st.winRate * 100) + '%', st.badLuck ? `${st.badLuck} הפסדים בגלל יום חריג` : 'מתוך הכניסות')}</section>`;
  }
  // The entry and the management are judged apart: a good entry can be managed badly, and the other way round.
  function manageCard(list) {
    const m = M.manageStats(list), sure = m.good + m.bad;
    if (!m.n) return '';
    return `<section class="card"><h2>כניסה מול ניהול</h2><dl class="tr-facts is-wide">${fact('הכניסות', sure ? `${m.good} מתוך ${sure} טובות` : 'אף אחת לא הוכרעה', `המחיר הגיע ל־${ltr('+1R')} לפני הסטופ`)}
      ${fact('רווח שנשמר', m.kept === null ? '–' : Math.round(m.kept * 100) + '%', m.up ? `מהשיא של כל פוזיציה, ב־${m.up} פוזיציות שהגיעו ל־${ltr('+1R')}` : `אף פוזיציה לא הגיעה ל־${ltr('+1R')}`)}
      ${fact('מול החזקה עד הסוף', R(m.held), 'מה שההחלטות בדרך הוסיפו, בממוצע לפוזיציה', tone(m.held))}${fact('מול מכירה ביעד', R(m.fixed), 'אותה כניסה עם יעד קשיח, בממוצע לפוזיציה', tone(m.fixed))}
      ${m.wide ? fact('הרחקת סטופ', R(m.cost), `סך הכול, ב${m.wide === 1 ? 'פוזיציה אחת' : `־${m.wide} פוזיציות`} שבהן הסטופ הורחק`, tone(m.cost)) : ''}</dl></section>`;
  }
  function passCard(st) {
    if (!st.passed) return '';
    const p = st.pass, max = Math.max(1, ...Object.values(p));
    return `<section class="card"><h2>כשוויתרת</h2><ul class="tr-pass">${[['right', 'is-good'], ['small', ''], ['luck', ''], ['unclear', ''], ['missed', 'is-mid']].map(([k, c]) => `<li><span>${T.VERDICTS[k]}</span><span class="q-bar ${c}"><i style="--w:${100 * p[k] / max}%"></i></span><b>${p[k]}</b></li>`).join('')}</ul>
      <p class="sub">ויתור נכון שווה 100. מהלך שפספסת שווה 50, כי לא הפסדת בו כסף. מהלך שלא היה אפשר לדעת, מהלך שקשה לזהות ומהלך קטן לא נכנסים לציון.</p></section>`;
  }
  // Every decision of a test as a bar, up for a gain and down for a loss: full when it was entered, an outline when it was passed.
  function results(list) {
    const idle = r => ['unfilled', 'void'].includes(r.out.kind), v = list.map(r => (idle(r) ? 0 : r.out.r)), hi = Math.max(0, ...v), lo = Math.min(0, ...v), all = hi - lo || 1;
    return `<section class="card"><h2>כל ההחלטות, אחת אחת</h2><div class="tr-bars" dir="ltr" style="--up:${(100 * hi / all).toFixed(2)}%">${list.map((r, i) => {
      const passed = r.act === 'pass', say = `${i + 1}. ${r.symbol}: ${passed ? 'ויתור' : r.side > 0 ? 'לונג' : 'שורט'}, ${idle(r) ? 'המחיר לא הגיע לכניסה' : (passed ? 'התוכנית הייתה מביאה ' : '') + R(v[i]).replace(/<[^>]+>/g, '')}. ${word(r)}`;
      return `<button type="button" data-round="${esc(r.id)}" aria-label="${esc(say)}" title="${esc(say)}"><span class="tr-bar ${v[i] < 0 ? 'is-down' : 'is-up'}${passed ? ' is-pass' : ''}${v[i] ? '' : ' is-nil'}" style="--h:${(100 * Math.abs(v[i]) / all).toFixed(2)}%"><i></i><small dir="ltr">${idle(r) ? '–' : signed(v[i])}</small></span><b class="${mark(r)}">${markSign(r)}</b><em>${i + 1}</em></button>`;
    }).join('')}</div><ul class="tr-legend"><li><i></i>כניסה, ב־R</li><li><i class="is-pass"></i>ויתור: מה שהתוכנית הייתה מביאה</li><li>${icon('check')}ניקוד מלא</li><li><b>½</b>חצי ניקוד</li><li>${icon('x')}בלי ניקוד</li><li>– לא נספר</li></ul></section>`;
  }
  // What the score is made of: the decisions, the results with their three measures, and how much each of the two weighs.
  function madeOf(m) {
    if (!m) return '';
    const row = (name, note, v, cls = '') => `<li class="${cls}"><span>${name}<small>${note}</small></span><span class="tr-track" dir="ltr"><i style="--w:${v.toFixed(1)}%"></i></span><b>${Math.round(v)}</b></li>`, w = Math.round(m.weight * 100);
    const say = { avg: p => ['ממוצע לכניסה', `${R(p.value)}. אפס הוא 50 נקודות`], rate: p => ['כניסות ברווח', `${Math.round(p.value * 100)}%${p.need === null ? '' : `. כדי לכסות את ההפסדים צריך ${Math.round(p.need * 100)}%`}`], drop: p => ['הירידה הגדולה', p.value ? `${R(-p.value)} מהשיא, מול הרווחים` : 'לא הייתה ירידה מהשיא'] };
    return `<ul class="tr-made">${row('ההחלטות', `${100 - w}% מהציון`, m.care)}${m.parts.length ? row('התוצאות', `${w}% מהציון`, m.results) + m.parts.map(p => row(...say[p.key](p), p.points, 'is-sub')).join('') : ''}</ul>
      <p class="sub">${m.parts.length ? 'ככל שיש יותר כניסות, התוצאות שוקלות יותר, עד חצי מהציון. תוצאות טובות מכניסות מסוכנות או מיום חריג לא מעלות אותו.' : 'אין כניסות, ולכן הציון מודד זהירות בלבד.'}</p>`;
  }
  function split2(list) {
    const line = (name, act, words) => {
      const l = list.filter(r => r.act === act), n = [100, 50, 0, null].map(k => l.filter(r => T.pointsOf(r) === k).length);
      return `<div class="tr-stack"><h3>${name} <span class="sub">${l.length}</span></h3>${l.length ? `<div class="tr-parts2">${n.map((x, i) => (x ? `<i class="${['is-good', 'is-mid', 'is-low', ''][i]}" style="flex-grow:${x}"></i>` : '')).join('')}</div><ul class="tr-legend">${n.map((x, i) => (x ? `<li><i class="${['is-good', 'is-mid', 'is-low', 'is-nil'][i]}"></i>${words[i]} <b>(${x})</b></li>` : '')).join('')}</ul>` : '<p class="sub">לא היו.</p>'}</div>`;
    };
    return `<section class="card"><h2>ממה מורכב הציון</h2>${madeOf(T.scoreOf(list))}<h3 class="tr-made-head">הניקוד של ההחלטות</h3>${line('כניסות', 'enter', ['זהירות שהצליחו: 100', 'חצי ניקוד: 50', 'מסוכנות בלי הצלחה: 0', 'לא נספרו'])}${line('ויתורים', 'pass', ['נכונים: 100', 'על מהלך טוב: 50', '', 'לא נספרו'])}<p class="sub">כניסה זהירה: לפחות חצי מהסימנים בגרף בעד, הסיכוי לא קטן מהסיכון, והסטופ לא הורחק. ויתור הוא תמיד זהיר.</p></section>`;
  }
  function found(list) {
    const all = T.conclusions(list), wait = list.some(r => !r.why), few = list.length < 20;
    const bar = (q, [name, v, n], max) => {
      const w = 100 * Math.abs(v) / max;
      return `<li><span>${esc(name)}${n === null ? '' : ` <small>(${n})</small>`}</span><span class="tr-track${q.unit === 'R' ? ' is-two' : ''}" dir="ltr"><i class="${q.unit === 'R' ? (v < 0 ? 'is-low' : 'is-good') : ''}" style="--w:${(q.unit === 'R' ? w / 2 : w).toFixed(1)}%"></i></span><b>${q.unit === '%' ? Math.round(v) + '%' : q.unit === 'R' ? R(v) : Math.round(v)}</b></li>`;
    };
    return `<section class="card"><h2>מסקנות</h2>${all.length ? `<div class="tr-found">${all.map(q => { const max = '%p'.includes(q.unit) ? 100 : Math.max(0.01, ...q.bars.map(b => Math.abs(b[1]))); return `<article class="is-${q.tone}"><h3>${icon({ good: 'check', bad: 'circle-alert', info: 'info' }[q.tone])}<span>${esc(q.title)}</span></h3><ul>${q.bars.map(b => bar(q, b, max)).join('')}</ul><p class="sub">${esc(q.text)}</p></article>`; }).join('')}</div>` : ''}
      <p class="sub">${wait ? 'חלק מהגרפים עוד נבדקים, והמסקנות יתעדכנו.' : !all.length ? 'אין מספיק החלטות מכל סוג כדי להשוות ביניהן.' : few ? `מבוסס על ${list.length} החלטות בלבד, ולכן זה כיוון לבדיקה ולא כלל.` : `מבוסס על ${list.length} החלטות.`}</p></section>`;
  }
  function curve(list) {
    if (list.length < 2) return '';
    const v = [0, ...list], lo = Math.min(...v), hi = Math.max(...v), y = x => 6 + 128 * (1 - (x - lo) / (hi - lo || 1)), pts = v.map((x, i) => `${(i / (v.length - 1) * 100).toFixed(2)} ${y(x).toFixed(1)}`);
    return `<section class="card"><div class="card-head"><h2>R מצטבר, עסקה אחרי עסקה</h2><b class="${tone(list.at(-1))}">${R(list.at(-1))}</b></div><svg class="tr-curve" viewBox="0 0 100 140" preserveAspectRatio="none" role="img" aria-label="R מצטבר לאורך ${list.length} עסקאות"><line x1="0" x2="100" y1="${y(0)}" y2="${y(0)}"/><polyline points="${pts.join(' ')}"/></svg><div class="tr-scale" dir="ltr" aria-hidden="true"><span>0</span>${list.length > 3 ? `<span>${Math.round(list.length / 2)}</span>` : ''}<span dir="rtl">${list.length} עסקאות</span></div></section>`;
  }
  const pct = v => ltr(`${v.toFixed(1)}%`), entries = n => (n === 1 ? 'כניסה אחת' : `${n} כניסות`), early = ok => (ok ? '' : ' עדיין יכול להיות מקרה.');
  // The answers first: each box says one thing, with what it rests on.
  function deepTiles(x) {
    const stop = x.stops.best, sign = helper(x.signs), plan = studies(s).find(q => !q.plan.old && ['holds', 'hint'].includes(q.test.state));
    return `<section class="kpis">${kpi('ממוצע לכניסה', R(x.all.avg), `${entries(x.n)}, ${Math.round(x.all.win * 100)}% ברווח`, tone(x.all.avg))}
      ${kpi('הסטופ הראשוני הטוב ביותר', stop ? esc(stop.name) : '–', stop ? `${R(stop.avg)} בממוצע, ${entries(stop.n)}.${early(x.stops.sure)}` : `צריך ${LEAST} כניסות באותו טווח`)}
      ${kpi('האינדיקטור שעזר הכי הרבה', sign ? ltr(sign.name) : '–', sign ? `${R(sign.gap)} יותר כשתמך בכניסה.${early(sign.sure)}` : 'אף אחד עוד לא הראה יתרון')}
      ${kpi('האסטרטגיה החזקה', plan ? esc(plan.plan.name) : '–', plan ? `${STATES[plan.test.state]}. ${R(plan.test.edge)} מעל כניסה אקראית` : 'אף אחת עוד לא הוכיחה יתרון בבחינות')}</section>`;
  }
  function stopCard(q, avgCell, most) {
    const v = q.bands.map(b => b.avg ?? 0), hi = Math.max(0, ...v), lo = Math.min(0, ...v), all = hi - lo || 1;
    const say = b => (b.n ? `${b.name}: ${signed(b.avg, 2)}R בממוצע, ${entries(b.n)}` : `${b.name}: אין כניסות`);
    return `<p class="sub">${q.best ? `${q.best.avg > 0 ? 'התוצאה הטובה ביותר הייתה' : 'ההפסד הקטן ביותר היה'} בסטופ של ${esc(q.best.name)} מהכניסה${q.bands.some(b => b.n >= LEAST && b.avg > q.best.avg) ? `, מבין הטווחים עם ${FEW} כניסות לפחות` : ''}.${q.sure ? '' : ' ההפרש מהשאר עדיין יכול להיות מקרה.'}` : `צריך לפחות ${LEAST} כניסות באותו טווח כדי להשוות.`}</p>
      <div class="tr-bars is-still" dir="ltr" role="img" aria-label="${esc('תוצאה ממוצעת לפי מרחק הסטופ. ' + q.bands.map(say).join('. '))}" style="--up:${(100 * hi / all).toFixed(2)}%">${q.bands.map((b, i) => `<div class="${b.n < FEW ? 'is-few' : ''}" title="${esc(say(b))}"><span class="tr-bar ${v[i] < 0 ? 'is-down' : 'is-up'}${v[i] ? '' : ' is-nil'}" style="--h:${(100 * Math.abs(v[i]) / all).toFixed(2)}%"><i></i><small>${b.n ? signed(v[i], 2) : '–'}</small></span><em dir="rtl">${esc(b.name)}</em></div>`).join('')}</div>
      <dl class="tr-facts is-wide">${fact('הסטופ הרגיל שלך', pct(q.usual), 'חצי מהכניסות קרובות יותר וחצי רחוקות יותר')}${fact('נעצרו בהפסד', Math.round(q.hit * 100) + '%', 'מכל הכניסות')}${fact('המרווח שהמנצחות צריכות', q.room === null ? '–' : pct(q.room), q.room === null ? `צריך ${LEAST} כניסות ברווח` : `4 מכל 5 כניסות ברווח לא הלכו נגדך יותר מזה (${q.won})`)}</dl>
      <div class="table-wrap"><table class="table"><thead><tr><th>מרחק הסטופ</th><th>כניסות</th><th>ברווח</th><th>נעצרו בהפסד</th><th>ממוצע</th></tr></thead><tbody>${q.bands.filter(b => b.n).map(b => `<tr${b.n < FEW ? ' class="is-few"' : ''}><td>${esc(b.name)}</td><td>${b.n}</td><td>${Math.round(b.win * 100)}%</td><td>${Math.round(b.hit * 100)}%</td>${avgCell(b.avg, most(v))}</tr>`).join('')}</tbody></table></div>`;
  }
  // Two dots for an indicator: the average when it supported the entry, and when it was against it. The line between them is what it gave.
  function signCard(list, avgCell, most) {
    const seen = list.filter(q => q.yes.n + q.no.n), avgs = seen.flatMap(q => [q.yes.avg, q.no.avg]).filter(v => v !== null), best = helper(seen);
    if (!seen.length) return '<p class="sub">הגרפים עוד נבדקים. האינדיקטורים יופיעו כשהבדיקה תסתיים.</p>';
    const lo = Math.min(0, ...avgs), hi = Math.max(0, ...avgs), x = v => (3 + 94 * (v - lo) / (hi - lo || 1)).toFixed(1), few = q => Math.min(q.yes.n, q.no.n) < FEW;
    const say = q => `${q.name}: ${[q.yes, q.no].map(m => `${m.name} ${m.n ? signed(m.avg, 2) + 'R' : 'אין'} (${m.n})`).join(', ')}`;
    return `<p class="sub">${best ? `${ltr(best.name)} עזר הכי הרבה${seen.some(q => q.gap > best.gap) ? `, מבין אלה עם ${FEW} כניסות לפחות בכל צד` : ''}: כשתמך בכניסה התוצאה הממוצעת הייתה גבוהה ב־${ltr(best.gap.toFixed(2) + 'R')}.${best.sure ? '' : ' ההפרש עדיין יכול להיות מקרה.'}` : 'עוד אין אינדיקטור שהתוצאה טובה יותר כשהוא תומך בכניסה.'}</p>
      <ul class="tr-pairs">${seen.map(q => `<li class="${few(q) ? 'is-few' : ''}" title="${esc(say(q))}"><span>${ltr(q.name)}</span><span class="tr-pair" dir="ltr" role="img" aria-label="${esc(say(q))}" style="--zero:${x(0)}%">${q.yes.n && q.no.n ? `<i class="is-line" style="left:${Math.min(x(q.yes.avg), x(q.no.avg))}%;width:${Math.abs(x(q.yes.avg) - x(q.no.avg)).toFixed(1)}%"></i>` : ''}${q.no.n ? `<i class="is-no" style="left:${x(q.no.avg)}%"></i>` : ''}${q.yes.n ? `<i class="is-yes" style="left:${x(q.yes.avg)}%"></i>` : ''}</span><b>${q.gap === null ? '–' : R(q.gap)}</b></li>`).join('')}</ul>
      <ul class="tr-legend"><li><i class="is-yes"></i>תמך בכניסה</li><li><i class="is-no"></i>היה נגד הכניסה</li><li>הקו האנכי: אפס. המספר: ההפרש</li></ul>
      <div class="table-wrap"><table class="table"><thead><tr><th>אינדיקטור</th><th>כשתמך</th><th>כשהיה נגד</th><th>כשסימנת אותו כסיבה</th></tr></thead><tbody>${seen.map(q => `<tr${few(q) ? ' class="is-few"' : ''}><td>${ltr(q.name)}</td>${[q.yes, q.no, q.marked].map(m => (m?.n ? avgCell(m.avg, most([...avgs, ...seen.map(z => z.marked?.avg)])).replace('</td>', `<small class="sub">${entries(m.n)}</small></td>`) : `<td>${m ? '–' : '<small class="sub">לא ברשימת הסיבות</small>'}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  // The deeper analysis takes everything that is kept, practice and finished tests together: it needs as many entries as there are.
  function deepPage() {
    const tests = T.testsOf(s).flatMap(t => t.rounds), list = deepOf === 'test' ? tests : [...T.practiceOf(s), ...tests];
    if (!spyOn && !spyFailed) market().then(() => { spyFailed = !spyOn; if (view === 'stats' && statsOf === 'deep' && !cur.review) render(); });
    const x = insight(list, spyOn);
    if (!x.n) return `<section class="card empty-card"><h2>עוד אין כניסות לנתח</h2><p class="sub">${deepOf === 'test' ? 'הניתוח נבנה מהבחינות הגמורות. אפשר לראות למעלה גם את האימונים.' : 'הניתוח נבנה מהאימונים ומהבחינות הגמורות.'}</p><button type="button" class="btn-primary" data-tab="test">לבחינה</button></section>`;
    const avgCell = (v, max) => `<td class="tr-avg ${tone(v)}">${v === null ? '–' : `${R(v)}<span class="tr-track is-two" dir="ltr" aria-hidden="true"><i class="${v < 0 ? 'is-low' : 'is-good'}" style="--w:${(50 * Math.abs(v) / max).toFixed(1)}%"></i></span>`}</td>`;
    const most = l => Math.max(0.01, ...l.map(v => Math.abs(v ?? 0)));
    const table = (head, rows) => `<div class="table-wrap"><table class="table"><thead><tr><th>${head}</th><th>כניסות</th><th>ברווח</th><th>ממוצע</th><th>סך הכול</th></tr></thead><tbody>${rows.map(r => `<tr${r.n < FEW ? ' class="is-few"' : ''}><td>${esc(r.name)}</td><td>${r.n}</td><td>${r.win === null ? '–' : Math.round(r.win * 100) + '%'}</td>${avgCell(r.avg, most(rows.map(q => q.avg)))}<td class="${tone(r.total)}">${r.n ? R(r.total) : '–'}</td></tr>`).join('')}</tbody></table></div>`;
    const card = (title, body) => `<section class="card"><h2>${title}</h2>${body}</section>`, none = t => `<p class="sub">${t}</p>`, wait = none(spyFailed ? 'מחירי S&P 500 לא נטענו, ולכן אי אפשר לדעת מה היה מצב השוק.' : 'טוען את מחירי S&P 500…');
    return `${deepTiles(x)}<div class="q-cols tr-deep">${card('הסטופ הראשוני', stopCard(x.stops, avgCell, most))}${card('האינדיקטורים', signCard(x.signs, avgCell, most))}${card('סיבות שהלכו טוב', x.worked.length ? none(hunch(x)) + reasonsTable(x.worked) : none(`אין עדיין סיבה עם ${LEAST} כניסות לפחות שהלכה טוב יותר מכניסה אקראית.`))}${card('סיבות שהלכו פחות טוב', x.failed.length ? reasonsTable(x.failed) : none(`אין עדיין סיבה עם ${LEAST} כניסות לפחות שהלכה פחות טוב מכניסה אקראית.`))}
      ${card('מצב השוק', x.market ? none(better(x.market.map(r => ({ ...r, name: r.name.replace('שוק ', 'בשוק ') })))) + table('S&P 500 ביום ההחלטה', x.market) : wait)}${card('עם השוק או נגדו (Contrarian)', x.against ? none(better(x.against.map(r => ({ ...r, name: 'כשנכנסת ' + r.name })))) + table('הכיוון של הכניסה', x.against) : wait)}
      ${card('עם מגמת המניה או נגדה', none(better(x.trend.map(r => ({ ...r, name: 'כשנכנסת ' + r.name })))) + table('המניה עצמה', x.trend))}${card('לפי סקטור', table('סקטור', x.sectors))}</div>
      <section class="card"><p class="sub">כל שורה היא כיוון עם סיבה אחת או שתיים שסימנת, ולכן כניסה אחת יכולה להופיע בכמה שורות. כניסה אקראית: אותו כיוון, סטופ, יעד וזמן, ביום אקראי. שוק עולה: S&P 500 מעל ממוצע 200 הימים שלו. נגד השוק: לונג בשוק יורד או שורט בשוק עולה. פס ליד ממוצע: ימינה מהקו רווח, שמאלה הפסד. שורה דהויה מבוססת על פחות מ־${FEW} כניסות, והיא כיוון לבדיקה ולא מסקנה.</p></section>`;
  }
  // The leaders of many groups are partly luck, and it is said where they are shown.
  const hunch = x => { const n = x.worked.length + x.failed.length, ok = x.worked.filter(q => q.sure).length; return `המובילות מתוך ${n} סיבות וצירופים, מול כניסה אקראית. ${ok ? `רק ${ok === 1 ? 'אחת, שמסומנת ב־✓, עברה' : `${ok}, שמסומנות ב־✓, עברו`} את מה שמזל נותן.` : 'אף אחת עוד לא עברה את מה שמזל נותן, ולכן אלה רעיונות לאסטרטגיה ולא הוכחה.'}`; };
  const reasonsTable = l => `<div class="table-wrap"><table class="table"><thead><tr><th>כיוון וסיבות</th><th>כניסות</th><th>ממוצע</th><th>מול אקראי</th></tr></thead><tbody>${l.slice(0, 10).map(r => `<tr${r.sure ? '' : ' class="is-few"'}><td>${r.sure ? '✓ ' : ''}${esc(r.name)}</td><td>${r.n}</td><td>${R(r.avg)}</td><td class="${tone(r.edge)}">${R(r.edge)}</td></tr>`).join('')}</tbody></table></div>`;
  const memory = () => `<button type="button" class="btn-ghost" data-do="memory">${icon('sliders-horizontal')} ניהול הזיכרון</button>`;
  function statsPage() {
    const tests = T.testsOf(s), list = statsOf === 'practice' ? T.practiceOf(s) : tests.flatMap(t => t.rounds), st = T.stats(list);
    const pick = `<div class="tr-pick"><div class="seg" role="group" aria-label="של מה">${[['practice', 'אימונים'], ['test', 'בחינות'], ['deep', 'ניתוח מתקדם']].map(([k, t]) => `<button type="button" data-stats="${k}" aria-pressed="${k === statsOf}">${t}</button>`).join('')}</div>${memory()}</div>`;
    if (statsOf === 'deep') return `${pick}<div class="tr-pick"><div class="seg" role="group" aria-label="מאיפה הנתונים">${[['test', 'רק בחינות'], ['all', 'גם אימונים']].map(([k, t]) => `<button type="button" data-deep="${k}" aria-pressed="${k === deepOf}">${t}</button>`).join('')}</div></div>${deepPage()}`;
    if (!st.n) return `${pick}<section class="card empty-card"><h2>${statsOf === 'practice' ? 'עוד אין אימונים' : 'עוד אין בחינות גמורות'}</h2><p class="sub">הנתונים מופיעים אחרי הגרף הראשון.</p><button type="button" class="btn-primary" data-tab="${statsOf}">${statsOf === 'practice' ? 'לאימון' : 'לבחינה'}</button></section>`;
    return `${pick}${cards(st)}${manageCard(list)}${found(list)}<div class="q-cols">${split2(list)}${curve(st.curve)}${passCard(st)}${st.tags.length ? `<section class="card"><h2>לפי סיבת הכניסה</h2><div class="table-wrap"><table class="table"><thead><tr><th>סיבה</th><th>כניסות</th><th>ברווח</th><th>ממוצע</th></tr></thead><tbody>${st.tags.map(t => `<tr><td>${esc(t.tag)}</td><td>${t.n}</td><td>${Math.round(t.win * 100)}%</td><td class="${tone(t.avg)}">${R(t.avg)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      ${st.entered ? `<section class="card"><h2>לונג מול שורט</h2><div class="table-wrap"><table class="table"><thead><tr><th>כיוון</th><th>כניסות</th><th>ממוצע</th></tr></thead><tbody>${st.sides.map(x => `<tr><td>${x.side > 0 ? 'לונג' : 'שורט'}</td><td>${x.n}</td><td class="${tone(x.avg)}">${x.avg === null ? '–' : R(x.avg)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}</div>${statsOf === 'test' ? testList(tests) : ''}`;
  }
  function rows(list, title, max = list.length, numbered = false) {
    return `<section class="card"><h2>${title}</h2><div class="table-wrap"><table class="table"><thead><tr><th>${numbered ? '#' : 'מתי'}</th><th>מניה</th><th>החלטה</th><th>תוצאה</th><th>סיבות</th></tr></thead><tbody>${list.slice(0, max).map((r, i) => {
      const v = T.verdictOf(r), none = ['unfilled', 'void'].includes(r.out.kind);
      return `<tr class="is-link" tabindex="0" role="button" data-round="${esc(r.id)}"><td>${numbered ? i + 1 : day(new Date(r.at).toLocaleDateString('sv')) + (r.test ? ' <small class="sub">בחינה</small>' : '')}</td><td><b dir="ltr">${esc(r.symbol)}</b> <small class="sub">${day(r.date)}</small></td><td>${r.act === 'enter' ? (r.side > 0 ? 'לונג' : 'שורט') : 'ויתור'}</td><td>${r.act === 'pass' ? (v ? T.VERDICTS[v] : 'בבדיקה') : none ? 'לא נכנסת' : `<b class="${tone(r.out.r)}">${R(r.out.r)}</b>`}</td><td class="tr-why">${esc([...(r.idea ? [s.plans.find(p => p.id === r.idea.id)?.name].filter(Boolean) : []), ...(r.tags || []), r.note, r.lesson && 'למדתי: ' + r.lesson].filter(Boolean).join(' · ').slice(0, 140))}</td></tr>`;
    }).join('')}</tbody></table></div>${list.length > max ? '<button type="button" class="btn-ghost" data-do="more">עוד שורות</button>' : ''}</section>`;
  }
  const logList = () => [...T.practiceOf(s), ...T.testsOf(s).flatMap(t => t.rounds)].filter(r => logOf === 'all' || !!r.test === (logOf === 'test')).sort((a, b) => (a.at < b.at ? 1 : -1));
  function logPage() {
    if (cur.review?.from === 'log') return board(cur.review);
    const list = logList(), pick = `<div class="tr-pick"><div class="seg" role="group" aria-label="מה להציג">${[['all', 'הכול'], ['practice', 'אימונים'], ['test', 'בחינות']].map(([k, t]) => `<button type="button" data-log="${k}" aria-pressed="${k === logOf}">${t}</button>`).join('')}</div>${memory()}</div>`;
    return pick + (list.length ? rows(list, 'כל ההחלטות', logMax) : '<section class="card empty-card"><h2>היומן ריק</h2><p class="sub">כל החלטה נרשמת כאן, עם הסיבות ועם מה שקרה.</p></section>');
  }

  function render() {
    for (const b of tabs.querySelectorAll('[data-train]')) b.setAttribute('aria-selected', String(b.dataset.train === view));
    root.innerHTML = view === 'practice' ? board(cur.practice, focusBar()) : view === 'test' ? testPage() : view === 'plans' ? plansPage(s) : view === 'stats' ? statsPage() : logPage();
    root.closest('section').classList.toggle('is-board', !!root.querySelector('.tr-grid, .tr-wait'));
    if (now()?.f) { fit(); side(); draw(); }
    if (!now()) settle(view === 'test' ? T.testsOf(s).find(t => t.id === testShown)?.rounds || [] : view === 'stats' ? s.rounds.filter(r => (statsOf === 'test') === !!r.test && r.test !== (s.test?.id ?? 0)).slice(-60) : []);
  }
  function setView(v) {
    run(false);
    if (v !== view) cur.review = null;
    view = v;
    if (v === 'test' && complete() && cur.test?.phase !== 'ended') { finish(); return; }   // the page was closed on the last answer
    if (v === 'practice' && !cur.practice) { load('practice', s.open); return; }
    if (v === 'test' && s.test && !cur.test && !testShown) { load('test', s.test.open); return; }
    render();
  }

  // ── Presses ──
  // What is chosen and not yet done: a trade, or lines that were moved.
  const chosen = c => !!c.trade || c.trail !== M.trailOf(c.acts) || ['stop', 'target'].some(k => c.live[k] !== c.was[k]);
  /** One day on. At a stop it holds the position as it is and goes on by a day; what is chosen there is only done by its own button. */
  function one() {
    const c = now();
    if (c.phase === 'manage' && c.asking) { if (chosen(c)) return; manage(); if (c.asking || c.phase !== 'manage') return; }
    if (!playing(c)) return;
    run(false);
    step(c);
    keep(c);
  }
  const act = {
    commit: () => decide(now().pick ? 'enter' : 'pass'), next: async () => { await load('practice'); toBoard(); },
    play: () => { if (timer && now().phase === 'manage') pause(); else run(!timer); }, step: one, go: () => { if (complete()) finish(); else load('test').then(toBoard); }, leave: leaveNow,
    hold: holdOn, walk: () => walk(false), wrong: () => walk(true), fresh: () => { $('trainNew').scrollIntoView({ block: 'center', behavior: motionOff() ? 'instant' : 'smooth' }); $('trainNew').querySelector('button').focus({ preventScroll: true }); },
    skip: () => { const c = now(); c.shown = c.until; if (c.phase === 'manage') reached(c); else end(c); },
    rest: () => { const c = now(); c.shown = limit(c); draw(); side(); },
    again: () => { const c = now(); c.phase = 'replay'; c.shown = 0; side(); draw(); run(true); },
    back: () => { cur.review = null; render(); }, tests: () => { testShown = null; cur.review = null; setView('test'); scrollTo({ top: 0 }); }, before: () => move(-1), after: () => move(1), more: () => { logMax += 100; render(); },
    retry: () => { const c = now(); if (c.mode === 'review') review(c.round.id, c.from, c.list); else load(c.mode, c.mode === 'test' ? s.test?.open : s.open); },
    stop: async () => {
      const n = answered();
      if (!await ask(n ? `לסיים עכשיו? הציון יחושב לפי ${n} מתוך ${s.test.size} גרפים.${now()?.phase === 'manage' ? ' הפוזיציה הפתוחה לא תיספר.' : ''}` : 'לבטל את הבחינה? עוד לא ענית על אף גרף.', { yes: n ? 'סיום' : 'ביטול הבחינה' })) return;
      if (s.test) finish();
    },
    memory: () => openMemory({ state: () => s, keep: rounds => { s.rounds = rounds; if (testShown && !T.testsOf(s).some(t => t.id === testShown)) testShown = null; save(); render(); } }),
  };
  function pick(c, k) {
    if (c.pick === k) return;
    c.tags = k && c.pick ? T.turnTags(c.tags, c.pick, k) : [];   // the reasons of an entry are not those of a pass
    c.pick = k;
    if (!ways(c).some(p => p.id === c.way)) Object.assign(c, { way: wayFirst(c), met: [], sure: undefined });
    if (!k && T.planError(c.plan)) c.plan = { ...T.firstPlan(c.f, c.plan.side), hold: c.plan.hold };
    if (k && k !== c.plan.side) {
      const p = c.plan, risk = Math.abs(p.entry - p.stop), gain = Math.abs(p.target - p.entry);
      c.plan = { side: k, hold: p.hold, entry: p.entry, stop: Number((p.entry - k * risk).toFixed(2)), target: Number((p.entry + k * gain).toFixed(2)) };
      if (T.planError(c.plan)) c.plan = { ...T.firstPlan(c.f, k), hold: p.hold };
    }
    // Drawn over what is there, so that only what is new comes in.
    morph($('trainSide'), planSide(c));
    $('trainHint').hidden = !k;
    numbers();
    steps();
    split();
    draw();
    root.querySelector(`[data-side="${k}"]`).focus({ preventScroll: true });
  }
  function press(e) {
    const b = e.target.closest('[data-do], [data-act], [data-loose], [data-trail], [data-handle], [data-tally], [data-trade], [data-kind], [data-part], [data-tag], [data-signs], [data-side], [data-hold], [data-show], [data-days], [data-pace], [data-every], [data-events], [data-sure], [data-deep], [data-mine], [data-size], [data-stats], [data-log], [data-tab], [data-round], [data-test]');
    const way = e.target.closest('[data-plan-new], [data-plan-like], [data-plan-edit], [data-plan-focus], [data-plan-back], [data-plan-drop]');
    if (way && root.contains(way)) { pressPlan(way, () => s, change => { Object.assign(s, change); save(); if (view === 'plans') render(); }); return; }
    if (!b || !root.contains(b)) return;
    if (tooSoon(b)) return;
    const d = b.dataset, c = now();
    if (d.do) act[d.do]();
    else if (d.act) manage();
    else if (d.loose !== undefined) { c.loose = true; numbers(); $('train-stop').focus({ preventScroll: true }); }
    else if (d.trail) pickTrail(c, d.trail === '0' ? 0 : d.trail);
    else if (d.handle !== undefined) { s.prefs.handle = !!d.handle; for (const x of root.querySelectorAll('[data-handle]')) x.setAttribute('aria-pressed', String(x === b)); save(); }
    else if (d.tally !== undefined) { s.prefs.tally = !!d.tally; for (const x of root.querySelectorAll('[data-tally]')) x.setAttribute('aria-pressed', String(x === b)); $('trainPast').innerHTML = pastBody(c); save(); }
    else if (d.trade) { const [what, part] = d.trade.split(':'), same = c.trade?.do === what && c.trade.part === Number(part); c.trade = same ? null : { do: what, part: Number(part) }; numbers(); draw(); }
    else if (d.kind !== undefined) { s.prefs.managed = !!d.kind; for (const x of root.querySelectorAll('[data-kind]')) x.setAttribute('aria-pressed', String(x === b)); save(); }
    else if (d.part) { c.part = d.part; split(); }
    else if (d.tag) { c.tags = c.tags.includes(d.tag) ? c.tags.filter(t => t !== d.tag) : [...c.tags, d.tag]; b.setAttribute('aria-pressed', String(c.tags.includes(d.tag))); steps(); split(); }
    else if (d.signs) pickSigns(b);
    else if (d.side) pick(c, Number(d.side));
    else if (d.hold) { c.plan.hold = s.prefs.hold = Number(d.hold); for (const x of root.querySelectorAll('[data-hold]')) x.setAttribute('aria-pressed', String(x === b)); save(); draw(); }
    else if (d.show) { s.prefs.show = s.prefs.show.includes(d.show) ? s.prefs.show.filter(k => k !== d.show) : [...s.prefs.show, d.show]; b.setAttribute('aria-pressed', String(s.prefs.show.includes(d.show))); save(); draw(); }
    else if (d.days) { s.prefs.days = Number(d.days); for (const x of root.querySelectorAll('[data-days]')) x.setAttribute('aria-pressed', String(x === b)); save(); draw(); }
    else if (d.sure) { c.sure = c.sure === Number(d.sure) ? undefined : Number(d.sure); for (const x of root.querySelectorAll('[data-sure]')) x.setAttribute('aria-pressed', String(Number(x.dataset.sure) === c.sure)); }
    else if (d.deep) { deepOf = d.deep; render(); }
    else if (d.pace) paced('pace', Number(d.pace)); else if (d.every) paced('every', Number(d.every)); else if (d.events !== undefined) paced('events', !!d.events);
    else if (d.mine) { c.round.mine = d.mine; save(); side(); root.querySelector(`[data-mine="${d.mine}"]`)?.focus({ preventScroll: true }); }
    else if (d.size) { testShown = null; s.test = { id: 't' + Date.now().toString(36), size: Number(d.size), at: new Date().toISOString(), ...(s.prefs.managed ? { managed: true } : {}), open: null }; save(); load('test'); scrollTo({ top: 0 }); }
    else if (d.stats) { statsOf = d.stats; render(); } else if (d.log) { logOf = d.log; logMax = 60; render(); }
    else if (d.tab) onTab(d.tab);
    else if (d.round) review(d.round, view, c?.mode === 'review' ? c.list : (view === 'test' ? T.testsOf(s).find(t => t.id === testShown).rounds : logList()).map(r => r.id));
    else if (d.test) { testShown = d.test; cur.review = null; if (view === 'test') render(); else onTab('test'); scrollTo({ top: 0 }); }
  }
  root.addEventListener('click', press);
  root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[role="button"]')) { e.preventDefault(); press(e); } });
  root.addEventListener('input', e => {
    const c = now(), t = e.target;
    if (t.dataset.num) { lines(c)[t.dataset.num] = t.value === '' ? NaN : Number(t.value); numbers(); if (!problem(c)) draw(); }
    else if (t.id === 'trainNote') { c.note = t.value; steps(); }
    else if (t.id === 'trainLesson') c.round.lesson = t.value.slice(0, 1000);
  });
  // While a position is played: the space bar stops and goes on, and the right arrow goes on by one day. A button that was reached with the
  // keyboard keeps its own space bar; one that was only pressed with the mouse does not. A key that is held down never passes a stop.
  let pressed = null;
  root.addEventListener('pointerdown', e => { pressed = e.target.closest?.('button') || null; });
  document.addEventListener('keydown', e => {
    const c = now(), on = document.activeElement, space = e.key === ' ';
    if (!space && e.key !== 'ArrowRight' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !['manage', 'replay'].includes(c?.phase) || !root.getClientRects().length) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable], [role="tablist"], [role="menu"], [role="dialog"], dialog') || document.querySelector('dialog[open]')) return;
    const main = $('trainMain') || $('trainPlay');
    if (space && on?.matches?.('button, a, summary, [role="button"]') && on !== pressed && on !== main) return;
    e.preventDefault();
    if (e.repeat && (space || c.asking) || tooSoon(main)) return;
    if (!space) one(); else if (!c.asking || !c.trade) main.click();
  });
  // The left arrow goes on and the right one goes back, as the buttons stand on the page.
  document.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || now()?.mode !== 'review' || !root.getClientRects().length) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable], [role="tablist"], [role="dialog"], dialog') || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    move(e.key === 'ArrowLeft' ? 1 : -1);
  });
  root.addEventListener('change', e => {
    const c = now(), t = e.target;
    if (t.id === 'trainWay' && t.value !== '?') pickWay(c, t.value);
    else if (t.id === 'trainFocus') { s.prefs.focus = t.value; save(); const top = root.querySelector('.tr-focus'); if (top) top.outerHTML = focusBar(); if (c?.phase === 'plan' && c.pick) pickWay(c, wayFirst(c)); }
    else if (t.dataset.met) { const i = Number(t.dataset.met); c.met = t.checked ? [...(c.met || []), i] : c.met.filter(x => x !== i); }
  });
  root.addEventListener('change', e => { if (e.target.id === 'trainLesson') { now().round.lesson = e.target.value.trim().slice(0, 1000); save(); } });
  tabs.addEventListener('click', e => { const b = e.target.closest('[data-train]'); if (!b) return; if (b.dataset.train === view) { cur.review = null; testShown = null; } onTab(b.dataset.train); });
  let wait = 0;
  addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { if (now()?.f) { fit(); split(); draw(); } }, 120); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) run(false); });
  return { setView, leave: () => run(false), reset: () => { run(false); s = T.readTraining(get()); cur = {}; testShown = null; next = null; frames.clear(); asked.clear(); } };
}

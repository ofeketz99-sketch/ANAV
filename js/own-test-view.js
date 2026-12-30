// The screen of the test on the user's own positions: one chart as it was on the day of the entry, one answer, and then what happened, what
// the chart said, and a place to write what was learnt, which is kept with the entry itself. The rules are in own-test.js.
import * as O from './own-test.js';
import { rightOf, SOME } from './patterns.js';
import { patternChart } from './pattern-chart.js';
import { PAPERS } from './training-papers.js';
import { dayLabel } from './charts.js';
import { icon } from './icons.js';
import { ask } from './ask.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const R = v => `<bdi dir="ltr">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}R</bdi>`, tone = v => (v > 0 ? 'is-gain' : 'is-loss'), pc = v => Math.round(100 * v) + '%', word = won => (won ? 'הרווחת' : 'הפסדת');

/** get(): the saved part · keep(): it was changed · rounds(): the decisions of the finished tests · frameOf(round): its prices · planName(round) · endText(round) · draw(), shown(). */
export function createOwn({ root, get, keep, rounds, frameOf, planName, endText, draw, shown }) {
  let state = 'idle', f = null, looking = null, serial = 0, since = 0, now = null;   // now: the entry on the screen · looking: { test, at } of a finished test, or { test } its summary
  const find = id => rounds().find(r => r.id === id), small = () => root.clientWidth < 640;

  async function show(r) {
    const me = ++serial;
    now = r; f = null; state = 'load'; draw();
    try { const x = await frameOf(r); if (me !== serial) return; f = x; state = looking ? 'told' : 'ask'; } catch (_) { if (me !== serial) return; state = 'error'; }
    draw();
  }
  function question() {
    const t = get().open;
    while (t.ids.length && !find(t.ids[0])) t.ids.shift();   // it was deleted in the meantime
    if (!t.ids.length) return finish();
    const next = find(t.ids[1]);
    if (next) frameOf(next).catch(() => {});
    return show(find(t.ids[0]));
  }
  function say(won) {
    const t = get().open;
    if (state !== 'ask' || !t) return;
    t.list.push({ id: now.id, said: won, won: now.out.r > 0 });
    t.ids = t.ids.filter(id => id !== now.id);
    keep();
    state = 'told'; since = performance.now();
    draw();
    root.querySelector('[data-own="next"]')?.focus({ preventScroll: true });
    if (matchMedia('(max-width: 760px)').matches) root.querySelector('.pt-panel').scrollIntoView({ block: 'start' });
  }
  function finish() {
    const o = get(), { ids, ...t } = o.open;
    serial++;
    o.open = null; state = 'idle'; now = null; looking = null;
    if (t.list.length) { o.tests = [...o.tests, t]; looking = { test: t.id }; }
    keep(); draw(); scrollTo({ top: 0 });
  }
  function start(size) {
    const ids = O.chooseOwn(rounds(), get(), size);
    looking = null;
    get().open = { id: 'o' + Date.now().toString(36), at: new Date().toISOString(), list: [], ids };
    keep(); question(); scrollTo({ top: 0 });
  }
  function look(at) { const q = get().tests.find(t => t.id === looking.test)?.list[at], r = q && find(q.id); if (r) { looking = { test: looking.test, at }; show(r); scrollTo({ top: 0 }); } }

  // ── The page ──
  const fact = (name, value, more = '', cls = '') => `<div><dt>${name}</dt><dd class="${cls}">${value}${more ? `<small>${more}</small>` : ''}</dd></div>`;
  const wayText = r => (r.side > 0 ? 'לונג' : 'שורט');
  function before(r) {
    const ratio = Math.abs(r.target - r.entry) / Math.abs(r.entry - r.stop), plan = planName(r);
    return fact('הכניסה', wayText(r), `סיכוי של \u2066${ratio.toFixed(1)}\u2069 על כל 1 בסיכון`) + (plan ? fact('אסטרטגיה', esc(plan)) : '') + (r.note?.trim() ? fact('מה כתבת אז', esc(r.note.trim())) : '');
  }
  function askPanel(r) {
    return `<section class="card pt-panel"><h2>זו פוזיציה שלקחת. מה יצא ממנה?</h2><dl class="tr-facts">${before(r)}</dl>
      <div class="pt-answers"><button type="button" class="btn-ghost is-strong is-gain" data-own="won" aria-keyshortcuts="1">${icon('arrow-up-right')} הרווחתי</button><button type="button" class="btn-ghost is-strong is-loss" data-own="lost" aria-keyshortcuts="2">${icon('arrow-down-right')} הפסדתי</button></div></section>`;
  }
  function toldPanel(r, q, buttons) {
    const ok = q.said === q.won, o = r.out, best = o.peak ?? o.best, signs = r.why?.signs || [], side = want => signs.filter(x => !!x[1] === want).map(x => esc(x[0])).join(' · ');
    return `<section class="card pt-panel"><h2><span class="${ok ? 'is-gain' : 'is-loss'}">${icon(ok ? 'check' : 'x')} ${ok ? 'נכון' : 'לא נכון'}.</span> ${word(q.won)} <span class="${tone(o.r)}">${R(o.r)}</span></h2>
      <dl class="tr-facts">${fact('איך נגמר', endText(r), Number.isFinite(best) && best > 0 ? `הרווח הגבוה בדרך: ${R(best)}` : '')}${side(true) ? fact('תמך בכניסה', `<small>${side(true)}</small>`) : ''}${side(false) ? fact('היה נגד', `<small>${side(false)}</small>`) : ''}${before(r)}</dl>
      <label class="pt-lesson">מה למדתי<textarea id="ownLesson" rows="2" maxlength="1000">${esc(r.lesson || '')}</textarea></label><div class="form-actions">${buttons}</div></section>`;
  }
  function board(r, panel) {
    const open = state === 'told', name = PAPERS.find(p => p.symbol === r.symbol)?.name || r.symbol;
    return `<div class="pt-one"><figure class="card pt-card"><figcaption>${open ? `<b dir="ltr">${esc(r.symbol)}</b><span>${esc(name)}</span><small>${dayLabel(r.date)}</small>` : '<b>הגרף ביום הכניסה</b>'}</figcaption><div dir="ltr" role="img" aria-label="הגרף ביום הכניסה${open ? `, ומה שקרה אחריה: ${word(r.out.r > 0)}` : ''}">${patternChart(f, { plan: r, out: r.out, won: r.out.r > 0 }, open, { ...(small() ? { w: 380, h: 250 } : { w: 940, h: 500 }), grow: true })}</div>
      <ul class="tr-legend"><li><i class="pt-key"></i>ממוצע 50</li><li><i class="pt-key is-long"></i>ממוצע 200</li><li><i class="is-good"></i>עד היעד</li><li><i class="is-low"></i>עד הסטופ</li></ul></figure>${panel}</div>`;
  }
  const wait = '<section class="card empty-card tr-wait"><h2>טוען את הפוזיציה…</h2></section>';
  const rates = list => { const r = rightOf(list), one = (name, x) => fact(name, x.n ? pc(x.right / x.n) : '–', `${x.right} מתוך ${x.n}`); return `<dl class="tr-facts is-wide pt-rates">${one('זיהית נכון', r)}${one('ברווחים שלך', r.gained)}${one('בהפסדים שלך', r.lost)}</dl>
    <p class="sub">תשובה קבועה הייתה נותנת ${pc(O.steady(list))}.${r.n < SOME ? ` צריך לפחות ${SOME} תשובות כדי לדעת אם זה יותר מניחוש.` : ''}</p>`; };
  /** The card on the first page of the patterns tab. */
  function card() {
    const n = O.ownable(rounds()).length, sizes = [...O.OWN_SIZES.filter(x => x < n), ...(n && n <= 20 ? [n] : n ? [20] : [])].filter((x, i, l) => l.indexOf(x) === i).slice(0, 3);
    return `<section class="card empty-card"><h2>הפוזיציות שלי</h2>${n ? `<p class="sub">פוזיציות שלקחת בבחינות חוזרות בלי השם ובלי הסוף. נזכרים אם הרווחת או הפסדת, ורואים מה קרה ומה הגרף אמר. קודם מה שעוד לא נשאלת עליו, ואחריו מה שטעית בו.</p>
      <div class="form-actions tr-sizes" style="grid-template-columns: repeat(${sizes.length}, minmax(0, 116px))">${sizes.map((x, i) => `<button type="button" class="${i === Math.min(1, sizes.length - 1) ? 'btn-primary' : 'btn-ghost is-strong'}" data-own-size="${x}">${x === 1 ? 'פוזיציה אחת' : `${x} פוזיציות`}</button>`).join('')}</div>` : '<p class="sub">המבחן ייפתח אחרי שתהיה כניסה בבחינה גמורה.</p>'}</section>`;
  }
  /** How well the own positions were recognised over all the tests, or '' before the first one. */
  function past() {
    const { tests } = get(), last = tests.at(-1);
    return last ? `<section class="card"><div class="card-head"><h2>כמה טוב אני מזהה את הפוזיציות שלי</h2><button type="button" class="btn-ghost" data-own-test="${esc(last.id)}">לבחינה האחרונה, ${dayLabel(new Date(last.at).toLocaleDateString('sv'))}</button></div>${rates(tests.flatMap(t => t.list))}</section>` : '';
  }
  function summary(t) {
    return `<div class="tr-top"><h2>סיכום: הפוזיציות שלי <small>${dayLabel(new Date(t.at).toLocaleDateString('sv'))}</small></h2><button type="button" class="btn-ghost" data-own="home">לכל הבחינות</button></div>
      <section class="card"><h2>${rightOf(t.list).right} מתוך ${t.list.length} נכונות</h2>${rates(t.list)}</section>
      <section class="card"><h2>הפוזיציות</h2><div class="table-wrap"><table class="table"><thead><tr><th>#</th><th>מניה</th><th>ענית</th><th>קרה</th><th></th></tr></thead><tbody>${t.list.map((q, i) => { const r = find(q.id), ok = q.said === q.won; return `<tr${r ? ` class="is-link" tabindex="0" role="button" data-own-at="${i}"` : ''}><td>${i + 1}</td><td>${r ? `<b dir="ltr">${esc(r.symbol)}</b>` : 'נמחקה'}</td><td>${word(q.said)}</td><td>${r ? `<b class="${tone(r.out.r)}">${R(r.out.r)}</b>` : word(q.won)}</td><td class="${ok ? 'is-gain' : 'is-loss'}">${ok ? 'נכון' : 'לא נכון'}</td></tr>`; }).join('')}</tbody></table></div></section>`;
  }
  /** The page of this test, or '' when it is not the one that goes on. */
  function page() {
    const t = get().open;
    if (t) {
      if (state === 'idle') { queueMicrotask(question); state = 'load'; }
      const done = t.list.length, all = done + t.ids.length;
      return `<section class="card tr-progress"><b>פוזיציה ${Math.min(all, done + (state === 'told' ? 0 : 1))} מתוך ${all}</b><span class="q-bar"><i style="--w:${100 * done / (all || 1)}%"></i></span>${done ? `<span>${rightOf(t.list).right} נכונות</span>` : ''}<button type="button" class="btn-ghost" data-own="stop">סיום הבחינה עכשיו</button></section>
        ${state === 'load' ? wait : state === 'error' ? '<section class="card empty-card"><h2>המחירים של הפוזיציה הזאת לא נטענו.</h2><div class="form-actions"><button type="button" class="btn-primary" data-own="retry">ניסיון נוסף</button><button type="button" class="btn-ghost is-strong" data-own="skip">דילוג</button></div></section>'
          : board(now, state === 'told' ? toldPanel(now, t.list.at(-1), `<button type="button" class="btn-primary" data-own="next">${t.ids.length ? 'הפוזיציה הבאה' : 'לסיכום הבחינה'}</button>`) : askPanel(now))}`;
    }
    const one = looking && get().tests.find(x => x.id === looking.test), back = '<button type="button" class="btn-ghost is-strong" data-own="back">חזרה לסיכום הבחינה</button>';
    if (!one) return '';
    if (looking.at === undefined) return summary(one);
    return state === 'load' ? wait : state === 'error' ? `<section class="card empty-card"><h2>המחירים של הפוזיציה הזאת לא נטענו.</h2><div class="form-actions">${back}</div></section>` : board(now, toldPanel(now, one.list[looking.at], back));
  }

  // ── Presses ──
  const act = {
    won: () => say(true), lost: () => say(false), next: () => { if (get().open.ids.length) { question(); scrollTo({ top: 0 }); } else finish(); }, retry: () => show(now),
    skip: () => { const t = get().open; t.ids = t.ids.filter(id => id !== now.id); keep(); question(); },
    home: () => { looking = null; draw(); scrollTo({ top: 0 }); }, back: () => { serial++; looking = { test: looking.test }; draw(); scrollTo({ top: 0 }); },
    stop: async () => {
      const n = get().open.list.length;
      if (await ask(n ? `לסיים עכשיו? הסיכום יהיה לפי ${n === 1 ? 'תשובה אחת' : `${n} תשובות`}.` : 'לבטל את הבחינה? עוד לא ענית על אף פוזיציה.', { yes: n ? 'סיום' : 'ביטול הבחינה' }) && get().open) finish();
    },
  };
  function press(e) {
    const b = e.target.closest?.('[data-own], [data-own-size], [data-own-test], [data-own-at]');
    if (!b || !root.contains(b)) return;
    const d = b.dataset;
    if (d.own === 'next' && performance.now() - since < 200) return;   // a second press of the answer is not the next question
    if (d.own) act[d.own]();
    else if (d.ownSize) start(Number(d.ownSize));
    else if (d.ownTest) { looking = { test: d.ownTest }; draw(); scrollTo({ top: 0 }); }
    else look(Number(d.ownAt));
  }
  root.addEventListener('click', press);
  root.addEventListener('keydown', e => { if (['Enter', ' '].includes(e.key) && e.target.matches('tr[data-own-at]')) { e.preventDefault(); press(e); } });
  root.addEventListener('input', e => { if (e.target.id === 'ownLesson' && now) now.lesson = e.target.value.slice(0, 1000); });
  root.addEventListener('change', e => { if (e.target.id === 'ownLesson' && now) { now.lesson = e.target.value.trim().slice(0, 1000); keep(); } });
  document.addEventListener('keydown', e => {   // 1 gained, 2 lost, and the space bar goes on
    if (!['1', '2', ' '].includes(e.key) || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !shown() || !get().open || !root.getClientRects().length) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable], [role="dialog"], dialog') || e.key === ' ' && e.target.closest?.('button') || document.querySelector('dialog[open]')) return;
    if (state === 'ask' && e.key !== ' ') { e.preventDefault(); say(e.key === '1'); }
    else if (state === 'told' && e.key === ' ' && performance.now() - since > 200) { e.preventDefault(); act.next(); }
  });
  return { page, card, past, leaveLook: () => { looking = null; }, reset: () => { serial++; state = 'idle'; f = null; now = null; looking = null; } };
}

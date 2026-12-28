// Writing an expense down when it happens: the panel of the top bar with its ring, and the month as it goes in "החודש". All
// numbers come from quick-expense.js; saving and undo are those of the budget screen (budget-view.js).
import { BudgetEngine as B } from './budget-engine.js';
import * as Q from './quick-expense.js';
import { icon } from './icons.js';
import { openSheet } from './sheet.js';
import { dayLabel } from './charts.js';
import { isLite } from './lite.js';
import { leanMonth } from './lean.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt() + ';');
const PAYS = [2, 3, 4, 5, 6, 8, 10, 12, 18, 24, 36];
const TONES = { bills: '--c1', living: '--c2', spending: '--c3' };
const many = (n, one, more) => (n === 1 ? one : n + ' ' + more);
const dayBefore = d => new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);

/**
 * state() the budget's state · save(next) · plan() { bills, living, spending } in agorot · money, money2: agorot as text, rounded or
 * exact · today() · added(entry) after one was written · show(month) opens it in "החודש" · refresh() draws the open screen again.
 */
export function createQuick({ state, save, plan, money, money2, today, added = () => {}, show, refresh }) {
  let f = null, S = null, learned = null, fresh = '', timer = 0;
  const panel = () => $('quickPanel');
  const nameOf = c => B.catalog(S || state()).name(c) || 'ללא קטגוריה';

  // ---------- the panel ----------
  function opened() {
    S = state(); learned = B.learnedOf(S);
    f = { amount: '', date: today(), cat: '', sub: '', note: '', pay: 'card', of: 1, all: false, own: false, often: Q.frequent(S) };
    // On a phone the keyboard leaves half a screen, so the categories are folded into one list there.
    const phone = document.documentElement.classList.contains('phone');
    $('quickBody').innerHTML = `<form id="quickForm" autocomplete="off">
      <label class="quick-sum"><span>₪</span><input id="quickAmount" inputmode="decimal" enterkeyhint="done" placeholder="0" aria-label="סכום בשקלים" /></label>
      ${phone ? `<select id="quickCat" aria-label="קטגוריה">${catOptions()}</select>` : '<div class="inv-chips" id="quickCats" role="group" aria-label="קטגוריה"></div>'}
      <div class="quick-line"><button type="button" class="inv-chip" data-day="0">היום</button><button type="button" class="inv-chip" data-day="1">אתמול</button><label class="quick-date"><span id="quickDay" aria-hidden="true"></span><input id="quickDate" type="date" max="${today()}" required aria-label="תאריך" /></label></div>
      <div class="quick-line"><input id="quickNote" type="text" maxlength="60" list="quickPlaces" placeholder="איפה? לא חובה" aria-label="איפה" /><select id="quickPay" aria-label="איך שולם"><option value="1">אשראי</option><option value="cash">מזומן או ביט</option>${PAYS.map(n => `<option value="${n}">אשראי, ${n} תשלומים</option>`).join('')}</select></div>
      <datalist id="quickPlaces">${Q.places(S).map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
      <p class="quick-say" id="quickSay" role="status"></p>
      <button type="submit" class="btn-primary" id="quickSave">שמירה</button></form>
      <button type="button" class="link-btn quick-more" id="quickShow">למעקב של ${esc(B.monthName(today().slice(0, 7)))}</button>`;
    draw();
    $('quickAmount').focus({ preventScroll: true });
  }
  function catOptions() {
    const C = B.catalog(S), opt = c => `<option value="${esc(c)}">${esc(C.name(c))}</option>`, rest = C.list.map(c => c.id).filter(c => !f.often.includes(c));
    return `<option value="">בחירת קטגוריה</option>${f.often.length ? `<optgroup label="הנפוצות שלך">${f.often.map(opt).join('')}</optgroup>` : ''}${rest.length ? `<optgroup label="${f.often.length ? 'כל השאר' : 'קטגוריות'}">${rest.map(opt).join('')}</optgroup>` : ''}`;
  }
  // What follows the fields; the fields themselves are never drawn again, so nothing typed is lost.
  function draw() {
    if ($('quickCat')) $('quickCat').value = f.cat; else drawChips();
    for (const b of panel().querySelectorAll('[data-day]')) b.setAttribute('aria-pressed', String(f.date === (b.dataset.day === '1' ? dayBefore(today()) : today())));
    if ($('quickDate').value !== f.date) $('quickDate').value = f.date;
    $('quickDay').textContent = dayLabel(f.date);
    const cents = Q.centsOf(f.amount), ready = cents > 0 && !!f.cat && B.isDate(f.date);
    $('quickSave').disabled = !ready;
    $('quickSay').innerHTML = !cents ? 'סכום, קטגוריה ושמירה. התאריך הוא היום אם לא משנים.' : !f.cat ? 'נשאר לבחור קטגוריה.' : after(cents);
  }
  function drawChips() {
    const C = B.catalog(S), short = !f.all && (!f.cat || f.often.includes(f.cat)), list = short ? f.often : C.list.map(c => c.id), cats = $('quickCats');
    const key = list.join('|');
    if (cats.dataset.key !== key) { cats.dataset.key = key; cats.innerHTML = list.map(c => `<button type="button" class="inv-chip" data-cat="${esc(c)}">${esc(C.name(c))}</button>`).join('') + (short && C.list.length > list.length ? '<button type="button" class="inv-chip" data-all>עוד…</button>' : ''); }
    for (const b of cats.querySelectorAll('[data-cat]')) b.setAttribute('aria-pressed', String(b.dataset.cat === f.cat));
  }
  function choose(cat) { const g = Q.guess(S, f.note, 0, learned); f.cat = cat; f.sub = g?.cat === cat ? g.sub : ''; f.own = !!cat; draw(); }
  function after(cents) {
    const part = Q.partOf(S, f.cat), k = f.date.slice(0, 7), more = f.of > 1 ? ` החודש נספר תשלום אחד, ${money2(Math.round(cents / f.of))}.` : '';
    if (part === Q.OUT) return `${esc(nameOf(f.cat))} לא נספרת מול התקציב.${more}`;
    const t = Q.monthOf(Q.add(S, entry(cents)), k, plan(), today()), p = t.parts.find(x => x.id === part);
    if (!p.budget) return `אחרי זה ${t.left < 0 ? `<b class="is-loss">${money(-t.left)} מעל תקציב החודש</b>` : `יישארו <b>${money(t.left)}</b> לחודש`}.${more}`;
    return (p.left < 0 ? `אחרי זה <b class="is-loss">${money(-p.left)} מעל התקציב</b> של ${p.name}.` : `אחרי זה יישארו <b>${money(p.left)}</b> ל${p.name}.`) + more;
  }
  const entry = cents => ({ id: Q.newId(), date: f.date, cents, cat: f.cat, sub: f.sub, note: f.note.trim(), pay: f.pay, of: f.of, at: Date.now() });
  function onClick(e) {
    const b = e.target.closest('button');
    if (!b || !f) return;
    if (b.dataset.cat) choose(b.dataset.cat);
    else if (b.hasAttribute('data-all')) { f.all = true; draw(); $('quickCats').querySelectorAll('button')[f.often.length]?.focus(); }
    else if (b.dataset.day) { f.date = b.dataset.day === '1' ? dayBefore(today()) : today(); draw(); }
    else if (b.id === 'quickShow') { close(); show(today().slice(0, 7)); }
  }
  function onInput(e) {
    if (!f) return;
    const { id, value } = e.target;
    if (id === 'quickCat') { choose(value); return; }
    if (id === 'quickAmount') f.amount = value;
    if (id === 'quickDate' && B.isDate(value)) f.date = value;
    if (id === 'quickPay') { f.pay = value === 'cash' ? 'cash' : 'card'; f.of = Number(value) || 1; }
    if (id === 'quickNote') f.note = value;
    if (!f.own && ['quickNote', 'quickAmount'].includes(id)) { const g = Q.guess(S, f.note, Q.centsOf(f.amount), learned); f.cat = g?.cat || ''; f.sub = g?.sub || ''; }
    draw();
  }
  function onSubmit(e) {
    e.preventDefault();
    const cents = f && Q.centsOf(f.amount);
    if (!cents || !f.cat || !B.isDate(f.date)) return;
    const x = entry(cents), next = Q.settle(Q.add(state(), x)).state;   // its statement may already be here
    save(next);
    fresh = x.id;
    added(x);
    close();
    refresh(x);
    toast(`נשמר: ${money2(cents)}, ${esc(nameOf(x.cat))}.`, () => { save(Q.remove(state(), x.id)); refresh(); });
  }
  const close = () => { f = null; if (!panel().hidden) $('quickClose').click(); };
  function bind() {
    panel().addEventListener('click', onClick);
    panel().addEventListener('input', onInput);
    panel().addEventListener('submit', onSubmit);
    $('budLive').addEventListener('click', onLive);
    sync();
  }

  // ---------- what was done, with a way back ----------
  function toast(text, back) {
    let el = $('quickToast');
    if (!el) { el = document.createElement('div'); el.id = 'quickToast'; el.className = 'quick-toast'; el.setAttribute('role', 'status'); document.body.append(el); }
    el.innerHTML = `<span>${text}</span><button type="button" class="link-btn">ביטול</button>`;
    el.classList.add('is-on');
    const off = () => { clearTimeout(timer); el.classList.remove('is-on'); el.innerHTML = ''; };
    el.querySelector('button').addEventListener('click', () => { off(); back(); });
    clearTimeout(timer);
    timer = setTimeout(off, 7000);
  }

  // ---------- the ring around the icon ----------
  function sync() {
    const b = $('quickToggle'), t = Q.monthOf(state(), today().slice(0, 7), plan(), today()), used = t.budget ? (t.spent + t.due) / t.budget : 0;
    b.style.setProperty('--part', Math.min(100, used * 100).toFixed(1) + '%');
    const says = `הוצאה חדשה. ${t.left < 0 ? money(-t.left) + ' מעל תקציב החודש' : 'נשארו החודש ' + money(t.left)}`;
    b.title = says; b.setAttribute('aria-label', says);
  }

  // ---------- the month in "החודש" ----------
  const now = () => Q.monthOf(state(), today().slice(0, 7), plan(), today());
  const bar = (x, t) => {
    const top = Math.max(x.budget, x.spent + x.due, 1), w = v => (Math.max(0, v) / top * 100).toFixed(2) + '%', over = x.budget ? Math.max(0, x.spent - x.budget) : 0;
    return `<div class="quick-bar" style="--tone:var(${TONES[x.id] || '--accent'})"><i style="width:${w(x.spent - over)}"></i>${over ? `<i class="is-over" style="width:${w(over)}"></i>` : ''}<i class="is-due" style="width:${w(x.due)}"></i>${t.live && x.budget ? `<b style="inset-inline-start:${(t.pace * x.budget / top * 100).toFixed(2)}%"></b>` : ''}</div>`;
  };
  const standing = x => (!x.budget ? ['', 'לא הוגדר תקציב לחלק הזה'] : x.left < 0 ? ['is-loss', `${money(-x.left)} מעל התקציב`] : x.fast ? ['is-warn', `נשארו ${money(x.left)}, הקצב מהיר`] : ['is-gain', `נשארו ${money(x.left)}`]);
  /** Has the month anything to follow: it is the present one, or something was written in it. */
  const has = (s, k) => k === today().slice(0, 7) || Q.monthOf(s, k, plan(), today()).items.some(x => x.kind === 'mine') || s.quick.some(e => e.date.slice(0, 7) === k);
  function render(k) {
    S = state();
    const box = $('budLive');
    // The short site has the present month alone, in three parts.
    if (isLite()) {
      const t = now();
      box.hidden = false;
      box.innerHTML = leanMonth(t, t.items.filter(x => x.kind === 'mine'), { money, nameOf, line, many: (n, a, f) => (n === 1 ? a : f(n)) });
      fresh = '';
      return;
    }
    box.hidden = !has(S, k);
    if (box.hidden) { box.innerHTML = ''; return; }
    const t = Q.monthOf(S, k, plan(), today()), name = esc(B.monthName(k)), own = t.items.filter(x => x.kind !== 'row'), r = Q.review(S, k), fact = (a, b, tip = '') => `<div${tip ? ` title="${tip}"` : ''}><dt>${a}</dt><dd>${b}</dd></div>`;
    box.innerHTML = `<section class="card quick-lead"><div class="quick-top"><div><small>${t.left < 0 ? 'מעל התקציב של ' : t.closed ? 'נשאר בסוף ' : 'נשאר ל'}${name}</small><strong class="${t.left < 0 ? 'is-loss' : ''}">${money(Math.abs(t.left))}</strong></div>
        <dl>${t.daysLeft ? fact(`אפשר ליום, ${many(t.daysLeft, 'יום אחד', 'ימים')}`, money(t.perDay)) : ''}${fact('הוצאת', money(t.spent))}${t.due ? fact('עוד צפוי לרדת לבד', money(t.due), 'הוראות קבע, חיובים שחוזרים ותשלומים, לפי דפי החיוב הקודמים') : ''}${fact('התקציב', `<a href="#budget" title="למחשבון תכנון התקציב">${money(t.budget)}</a>`)}</dl></div>
      ${bar(t, t)}<p class="quick-key">${t.live ? `<span>מלא: הוצאת</span>${t.due ? '<span>פסים: צפוי לרדת לבד</span>' : ''}<span>קו: היום בחודש</span>` : `<span>${t.closed ? 'לפי דפי החיוב, ועוד מה שרשמת ולא מופיע בהם' : 'לא כל דפי החיוב של החודש נקלטו'}</span>`}${t.out ? `<span>מחוץ לתקציב: ${money(t.out)}</span>` : ''}${t.none ? `<span>ללא קטגוריה: ${money(t.none)}, נספר בסך הכול</span>` : ''}</p></section>
      <section class="card"><div class="card-head"><h2>מול תכנון התקציב</h2><button type="button" class="link-btn" data-parts>מה נספר בכל חלק</button></div>${t.parts.map(p => { const [tone, says] = standing(p); return `<div class="quick-part"><div><b>${p.name}</b><span class="num"><b>${money(p.spent)}</b> מתוך ${money(p.budget)}</span></div>${bar(p, t)}<div><small>${p.cats.map(([c, v]) => esc(nameOf(c)) + ' ' + money(v)).join(' · ') || 'עוד אין הוצאות'}</small><small class="${tone}">${says}</small></div></div>`; }).join('')}</section>
      <section class="card"><div class="card-head"><h2>מה רשמת</h2>${r.sure.length ? `<span class="sub">${many(r.sure.length, 'הוצאה אחת כבר בדף החיוב', 'כבר בדף החיוב')}</span>` : '<button type="button" class="btn-ghost is-strong" data-new>' + icon('plus') + ' הוצאה</button>'}</div>${own.length ? `<ul class="quick-list">${own.map(line).join('')}</ul>` : `<p class="sub">${r.sure.length ? 'כל מה שרשמת מופיע בדף החיוב.' : 'עוד לא נרשמו הוצאות. האייקון בסרגל העליון פותח את הרישום מכל מסך.'}</p>`}</section>
      ${S.months[k] && s0(k) ? against(r, t) : ''}`;
    fresh = '';
  }
  const s0 = k => S.quick.some(e => e.date.slice(0, 7) === k);
  const about = x => [x.name ? nameOf(x.cat) : '', x.kind === 'auto' ? 'ירד לבד, לפי דף קודם' : x.cash ? 'מזומן או ביט' : '', x.inst ? `תשלום ${x.inst.n} מתוך ${x.inst.of}` : ''].filter(Boolean).map(esc).join(' · ');
  const line = x => `<li class="${x.kind === 'auto' ? 'is-auto' : ''}${x.id && x.id === fresh ? ' is-new' : ''}"><small class="num">${dayLabel(x.date)}</small><div>${esc(x.name || nameOf(x.cat))}<small>${about(x)}</small></div><b class="num">${money2(x.v)}</b>${x.kind === 'mine' ? `<button type="button" class="icon-btn" data-drop="${esc(x.id)}" aria-label="מחיקת ${esc(x.name || nameOf(x.cat))}, ${money2(x.v)}">${icon('trash-2')}</button>` : '<span></span>'}</li>`;
  // The list beside the month's statements: what was counted once, what needs an answer, and what is only on one side.
  function against(r, t) {
    const sum = list => list.reduce((a, e) => a + Q.shareOf(e), 0), one = (name, date, cat, v) => `<li><small class="num">${dayLabel(date)}</small><div>${esc(name || nameOf(cat))}<small>${esc(nameOf(cat))}</small></div><b class="num">${money2(v)}</b><span></span></li>`;
    const fold = (title, list) => (list.length ? `<details class="explain"><summary>${title}</summary><ul class="quick-list">${list.join('')}</ul></details>` : '');
    const side = [...r.waiting, ...r.ask.map(x => x.e)];
    return `<section class="card is-row"><div class="card-head"><h2>דף החיוב מול מה שרשמת</h2></div>
      <div class="quick-sums"><div><small>דפי החיוב</small><b>${money(r.file)}</b></div><span>+</span><div><small>מזומן וביט</small><b>${money(sum(r.cash))}</b></div><span>+</span><div><small>${t.closed ? 'לא הגיע בדף' : 'עוד לא הגיע בדף'}</small><b>${money(sum(side))}</b></div></div>
      <p class="sub">${r.sure.length ? `${many(r.sure.length, 'הוצאה אחת מופיעה', 'הוצאות מופיעות')} גם אצלך וגם בדף, ${money(sum(r.sure.map(x => x.e)))}. הספירה היא פעם אחת, לפי הדף, עם הקטגוריה שנתת.` : 'אין עדיין הוצאה שמופיעה גם אצלך וגם בדף.'}</p>
      ${r.ask.length ? `<h3>הסכום קרוב אבל לא זהה, למשל בגלל טיפ. זו אותה הוצאה?</h3>${r.ask.map(({ e, r: x }) => `<div class="quick-ask"><div>${esc(e.note || nameOf(e.cat))} <b class="num">${money2(Q.shareOf(e))}</b><small>רשמת, ${dayLabel(e.date)}</small></div><div><bdi>${esc(x.name)}</bdi> <b class="num">${money2(x.cents)}</b><small>בדף, ${dayLabel(x.date)}</small></div><div class="inv-chips"><button type="button" class="btn-ghost is-strong" data-same="${esc(e.id)}" data-row="${esc(x.id)}">אותה הוצאה</button><button type="button" class="btn-ghost" data-two="${esc(e.id)}" data-row="${esc(x.id)}">שתיים שונות</button></div></div>`).join('')}` : ''}
      ${fold(`רק אצלך: ${many(r.waiting.length, 'הוצאה אחת', 'הוצאות')}. הבדיקה תחזור בדף הבא`, r.waiting.map(e => one(e.note, e.date, e.cat, Q.shareOf(e))))}
      ${fold(`רק בדף: ${many(r.extra.length, 'חיוב אחד שלא רשמת', 'חיובים שלא רשמת')}`, r.extra.map(x => one(x.name, x.date, x.cat, B.mine(x))))}
      ${fold(`הותאמו: ${r.sure.length}`, r.sure.map(({ e, r: x }) => one(`${e.note || nameOf(e.cat)} = ${x.name}`, x.date, x.cat, x.cents)))}</section>`;
  }
  function onLive(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const { drop, same, two, row } = b.dataset;
    if (drop) {
      const x = state().quick.find(q => q.id === drop);
      if (!x) return;
      save(Q.remove(state(), drop)); refresh();
      toast('ההוצאה נמחקה.', () => { save(Q.add(state(), x)); refresh(); });
    } else if (same || two) { save(Q.decide(state(), same || two, row, !!same)); refresh(); }
    else if (b.hasAttribute('data-new')) $('quickToggle').click();
    else if (b.hasAttribute('data-parts')) partsSheet();
  }
  // Which part of the budget each category counts in.
  function partsSheet() {
    const s = state(), opts = [...Q.PARTS, [Q.OUT, 'לא נספר']];
    const sheet = openSheet({ title: 'מה נספר בכל חלק', sub: 'כל קטגוריה שלך נספרת מול חלק אחד במחשבון תכנון התקציב. דיור וחיסכון לא נכללים במעקב.',
      html: `<ul class="quick-parts">${B.catalog(s).list.map(c => { const now = Q.partOf(s, c.id); return `<li><label><span>${esc(c.name)}</span><select data-part="${esc(c.id)}">${opts.map(([v, t]) => `<option value="${v}"${v === now ? ' selected' : ''}>${t}</option>`).join('')}</select></label></li>`; }).join('')}</ul>` });
    sheet.body.addEventListener('change', e => { const el = e.target.closest('[data-part]'); if (el) { save(Q.setPart(state(), el.dataset.part, el.value)); refresh(); } });
  }
  return { bind, opened, sync, render, toast, now, has: k => has(state(), k) };
}

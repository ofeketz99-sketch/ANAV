// Quick classification: the charges that wait, one at a time. Large buttons for the categories (the most used first, 1–9 on
// the keyboard), Enter approves a suggestion, ← skips, → goes back, Esc closes. A choice is learned for the shop as in the
// table, so other charges of that shop that still waited are classified too and are passed over. From the old site (98-budget.js).
import { BudgetEngine as B } from './budget-engine.js';
import { openSheet } from './sheet.js';
import { dayLabel } from './charts.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const many = n => (n === 1 ? 'חיוב אחד' : n + ' חיובים');
export const waits = r => !!r && r.share !== 0 && !r.ok;
const find = (s, id) => { for (const [k, m] of Object.entries(s.months)) { const r = m.rows.find(x => x.id === id); if (r) return { r, month: k }; } return null; };

/** ctx: state(), save(next), patch(id, f) (one charge's own fields), money(cents), cardName(state, card), closed(text) */
export function openQuick(ids, ctx) {
  const q = { at: 0, sub: false, done: 0, spread: 0 }, steps = []; // where each saved change was made, for an undo
  const mark = () => steps.push({ at: q.at, done: q.done, spread: q.spread });
  const row = i => find(ctx.state(), ids[i])?.r;
  const said = () => `סווגו ${many(q.done)}.${q.spread ? ` עודכנו גם ${many(q.spread)} של אותם בתי עסק.` : ''}`;
  const sheet = openSheet({ title: 'סיווג מהיר', html: '<div class="quick" tabindex="-1" aria-live="polite"></div>', onClose: () => ctx.closed(q.done ? said() : '') });
  const box = sheet.body.firstElementChild;

  // Forward: the next charge that still waits. Back: the one before, as it is now.
  function move(step) {
    q.sub = false;
    if (step < 0) q.at = Math.max(0, q.at - 1);
    else do q.at++; while (q.at < ids.length && !waits(row(q.at)));
    draw();
  }
  function label(patch) {
    const was = waits(row(q.at)), res = B.setLabel(ctx.state(), ids[q.at], patch);
    if (!res.row) return;
    mark();
    ctx.save(res.state);
    if ('cat' in patch) { if (was) q.done++; q.spread += res.changed || 0; }
  }
  function draw() {
    const s = ctx.state();
    while (q.at < ids.length && !find(s, ids[q.at])) q.at++;
    if (q.at >= ids.length) {
      sheet.rename('סיווג מהיר');
      box.innerHTML = `<div class="quick-end"><strong>${q.done ? said() : 'אין עוד חיובים שמחכים.'}</strong><button type="button" class="btn-primary" data-q="close">סיום</button></div>`;
      box.querySelector('button').focus();
      return;
    }
    const { r, month } = find(s, ids[q.at]), C = B.catalog(s), c = C.get(r.cat), open = waits(r), left = ids.slice(q.at).filter(id => waits(find(s, id)?.r)).length;
    sheet.rename('סיווג מהיר', `${q.at + 1} מתוך ${ids.length}, נשארו ${left}`);
    const label = r.cat ? esc(C.name(r.cat)) + (r.sub ? ' / ' + esc(C.subName(r.cat, r.sub)) : '') : '';
    const more = [dayLabel(r.date), B.monthName(month), ctx.cardName(s, r.card), r.inst ? `תשלום ${r.inst.n} מתוך ${r.inst.of}` : '', r.origCur && r.origCur !== '₪' && r.orig !== null ? `${r.orig} ${r.origCur}` : '', r.standing ? 'הוראת קבע' : '', r.share === 0.5 ? 'חצי מהסכום' : ''].filter(Boolean).map(x => `<bdi>${esc(x)}</bdi>`).join(' · ');
    const choice = (attr, id, name, i, on) => `<button type="button" class="quick-cat" ${attr}="${esc(id)}" aria-pressed="${on}">${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}${esc(name)}</button>`;
    const used = {};
    for (const m of Object.values(s.months)) for (const x of m.rows) if (x.cat) used[x.cat] = (used[x.cat] || 0) + 1;
    const pick = q.sub && c?.subs.length
      ? `<h3>תת קטגוריה ב${esc(c.name)}</h3><div class="quick-grid">${c.subs.map((x, i) => choice('data-q-sub', x.id, x.name, i, r.sub === x.id)).join('')}<button type="button" class="quick-cat" data-q="next">בלי תת קטגוריה</button></div>`
      : `${open && r.cat ? `<div class="quick-offer"><span>הצעה: <b>${label}</b></span><button type="button" class="btn-primary" data-q="ok">אישור</button></div>` : ''}
        <h3>${open && r.cat ? 'או קטגוריה אחרת' : 'קטגוריה'}</h3><div class="quick-grid">${C.list.slice().sort((a, b) => (used[b.id] || 0) - (used[a.id] || 0)).map((x, i) => choice('data-q-cat', x.id, x.name, i, r.cat === x.id && !open)).join('')}</div>`;
    box.innerHTML = `<div class="quick-charge"><p><b><bdi dir="auto">${esc(r.name)}</bdi></b><strong class="num">${ctx.money(r.share === 0 ? r.cents : B.mine(r))}</strong></p><p class="sub">${more}</p>${open ? '' : `<p class="sub">${r.share === 0 ? 'לא נכלל בסיכום' : `מסווג: <b>${label}</b>`}</p>`}</div>${pick}
      <div class="form-actions"><button type="button" class="btn-ghost" data-q="back"${q.at ? '' : ' disabled'}>הקודם</button><button type="button" class="btn-ghost" data-q="half" aria-pressed="${r.share === 0.5}">רק חצי שלי</button><button type="button" class="btn-ghost" data-q="off" aria-pressed="${r.share === 0}">לא לכלול</button><button type="button" class="btn-ghost" data-q="next">דילוג</button></div>`;
    // Without a suggestion no button is focused, so another Enter does not choose a category by mistake.
    (box.querySelector('[data-q="ok"]') || box).focus({ preventScroll: true });
  }

  box.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset, id = ids[q.at];
    if (d.q === 'close') sheet.close();
    else if (d.q === 'next') move(1);
    else if (d.q === 'back') move(-1);
    else if (d.q === 'ok') { mark(); ctx.patch(id, x => ({ ...x, ok: true })); q.done++; move(1); }
    else if (d.q === 'half') { mark(); ctx.patch(id, x => ({ ...x, share: x.share === 0.5 ? 1 : 0.5 })); draw(); }
    else if (d.q === 'off') { const was = waits(row(q.at)); mark(); ctx.patch(id, x => ({ ...x, share: x.share === 0 ? 1 : 0 })); if (was) move(1); else draw(); }
    else if (d.qCat) { label({ cat: d.qCat, sub: '' }); if (B.catalog(ctx.state()).get(d.qCat)?.subs.length) { q.sub = true; draw(); } else move(1); }
    else if (d.qSub) { label({ sub: d.qSub }); move(1); }
  });
  sheet.el.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || q.at >= ids.length) return;
    const press = b => { e.preventDefault(); if (b && !e.repeat) b.click(); };
    if (/^[1-9]$/.test(e.key)) press(box.querySelectorAll('[data-q-cat], [data-q-sub]')[e.key - 1]);
    else if (e.key === 'Enter' && e.repeat) e.preventDefault();
    else if (e.key === 'ArrowLeft') press(box.querySelector('[data-q="next"]'));
    else if (e.key === 'ArrowRight') press(box.querySelector('[data-q="back"]:not(:disabled)'));
  });
  draw();
  // An undo while the window is open: back to the charge whose change was taken back.
  return { undone: () => { if (sheet.el.open) { Object.assign(q, steps.pop(), { sub: false }); draw(); } } };
}

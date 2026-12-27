// The memory of the training: what is kept of the practice and the tests, and choosing what to delete of it. A test is one line,
// because without a part of its decisions its score would say something else. A deletion can be taken back while the window is open.
import { dateLabel } from './charts.js';
import * as T from './training.js';
import { openSheet } from './sheet.js';
import { ask } from './ask.js';
import { icon } from './icons.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const day = dateLabel;
const OLD = 90 * 864e5;

/** One line for each thing that can be deleted: { key, test, at, ids }. The newest first. */
export function memoryOf(s) {
  const tests = T.testsOf(s).map(t => ({ key: 't:' + t.id, test: t, at: t.at, ids: t.rounds.map(r => r.id) }));
  return [...T.practiceOf(s).map(r => ({ key: 'r:' + r.id, round: r, at: r.at, ids: [r.id] })), ...tests].sort((a, b) => (a.at < b.at ? 1 : -1));
}
export const without = (rounds, lines) => { const gone = new Set(lines.flatMap(l => l.ids)); return rounds.filter(r => !gone.has(r.id)); };

/** state(): the training as it is · keep(rounds): saves it and draws the page again. */
export function openMemory({ state, keep }) {
  const picked = new Set();
  let before = null;
  const sheet = openSheet({ title: 'ניהול הזיכרון', html: '<div class="tr-memory"></div>', wide: true }), box = sheet.body.firstChild;
  const PICKS = { all: ['הכול', () => true], practice: ['אימונים', l => !l.test], test: ['בחינות', l => !!l.test], old: ['ישנים משלושה חודשים', l => Date.now() - Date.parse(l.at) > OLD], none: ['ביטול הבחירה', () => false] };
  function line(l) {
    const r = l.round, idle = r && ['unfilled', 'void'].includes(r.out.kind);
    const what = l.test ? `<b>בחינה</b><small>${l.ids.length} החלטות</small>` : `<b><bdi>${esc(r.symbol)}</bdi></b><small>${r.act === 'pass' ? 'ויתור' : `${r.side > 0 ? 'לונג' : 'שורט'}, ${idle ? 'לא נכנסת' : `<bdi dir="ltr">${r.out.r > 0 ? '+' : r.out.r < 0 ? '−' : ''}${Math.abs(r.out.r).toFixed(2)}R</bdi>`}`}</small>`;
    return `<li><label><input type="checkbox" value="${esc(l.key)}"${picked.has(l.key) ? ' checked' : ''} /><span class="tr-mem-what">${what}</span><small>${day(l.at)}</small></label></li>`;
  }
  function draw() {
    const s = state(), all = memoryOf(s), top = box.querySelector('ul')?.scrollTop || 0;
    for (const k of picked) if (!all.some(l => l.key === k)) picked.delete(k);
    const tests = all.filter(l => l.test).length, practice = all.length - tests;
    box.innerHTML = `<p class="sub">שמורים: ${practice ? `${practice === 1 ? 'אימון קודם אחד' : practice + ' אימונים קודמים'}, ` : ''}${tests === 1 ? 'בחינה אחת' : tests + ' בחינות'}. נשמרות עד 1,000 החלטות, ואחריהן הישנות ביותר יוצאות. הסטטיסטיקה והניתוח נבנים ממה ששמור כאן.${s.test ? ' הבחינה הפתוחה לא מופיעה ברשימה.' : ''}</p>
      ${all.length ? `<div class="inv-chips" role="group" aria-label="בחירה מהירה">${Object.entries(PICKS).filter(([k]) => practice || k !== 'practice' && k !== 'test').map(([k, [name]]) => `<button type="button" class="inv-chip" data-choose="${k}">${name}</button>`).join('')}</div><ul>${all.map(line).join('')}</ul>` : '<p>אין בחינות שמורות.</p>'}
      <div class="form-actions"><button type="button" class="btn-primary is-danger" data-mem="drop">${icon('trash-2')} <span></span></button><button type="button" class="btn-ghost" data-mem="back"${before ? '' : ' hidden'}>החזרת מה שנמחק</button></div>`;
    const list = box.querySelector('ul'); if (list) list.scrollTop = top;
    count();
  }
  function count() { const b = box.querySelector('[data-mem="drop"]'); b.disabled = !picked.size; b.querySelector('span').textContent = picked.size ? `מחיקת ${picked.size === 1 ? 'פריט אחד' : picked.size + ' פריטים'}` : 'מחיקה'; }
  box.addEventListener('change', e => { if (e.target.type !== 'checkbox') return; if (e.target.checked) picked.add(e.target.value); else picked.delete(e.target.value); count(); });
  box.addEventListener('click', async e => {
    const choose = e.target.closest('[data-choose]')?.dataset.choose, what = e.target.closest('[data-mem]')?.dataset.mem;
    if (choose) { picked.clear(); for (const l of memoryOf(state())) if (PICKS[choose][1](l)) picked.add(l.key); draw(); box.querySelector(`[data-choose="${choose}"]`).focus({ preventScroll: true }); }
    else if (what === 'back') { const now = state().rounds, ids = new Set(now.map(r => r.id)); keep([...before.filter(r => !ids.has(r.id)), ...now].sort((a, b) => (a.at < b.at ? -1 : 1))); before = null; draw(); }
    else if (what === 'drop') {
      const lines = memoryOf(state()).filter(l => picked.has(l.key));
      if (!await ask(`למחוק ${lines.length === 1 ? 'פריט אחד' : lines.length + ' פריטים'} מהזיכרון? גם הסטטיסטיקה שלהם תימחק. אפשר להחזיר כל עוד החלון פתוח.`, { yes: 'מחיקה', danger: true })) return;
      before = state().rounds; keep(without(before, lines)); picked.clear(); draw();
    }
  });
  draw();
}

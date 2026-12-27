// The screen of the strategies: what each one is, what the tests say about it, and the form it is written in. The counting is in training-plans.js.
import * as P from './training-plans.js';
import * as T from './training.js';
import { openSheet } from './sheet.js';
import { ask } from './ask.js';
import { icon } from './icons.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const R = v => (v === null ? '–' : `<bdi dir="ltr">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}R</bdi>`), tone = v => (v > 0.005 ? 'is-gain' : v < -0.005 ? 'is-loss' : '');
export const SIDES = { 1: 'לונג', '-1': 'שורט', 0: 'לונג ושורט' };
const entries = n => (n === 1 ? 'כניסה אחת' : `${n} כניסות`);
/** What is said beside the state of a strategy, and what it still needs. */
const says = x => ({
  early: `עוד ${entries(P.EARLY - x.n)} בבחינות עד לסימן ראשון.`, open: x.n < P.ENOUGH ? `אפשר לקבוע רק מ־${P.ENOUGH} כניסות.` : 'היתרון עוד לא גדול מספיק כדי לשלול מזל.',
  hint: x.n < P.ENOUGH ? `טובה מכניסה אקראית, אבל אפשר לקבוע רק מ־${P.ENOUGH} כניסות.` : 'טובה מכניסה אקראית, אבל זה עוד יכול להיות מזל.',
  holds: 'טובה מכניסה אקראית, ובמידה שמזל כמעט לא נותן.', weak: 'לא טובה יותר מכניסה אקראית.',
}[x.state]);

export const studies = s => { const tests = T.testsOf(s).flatMap(t => t.rounds), practice = T.practiceOf(s); return P.ranked(s.plans.map(p => P.planStudy(p, tests, practice))); };
function card({ plan, test: x, practice, kept, broke, sure }, used) {
  const row = (name, value, more = '', cls = '') => `<div><dt>${name}</dt><dd class="${cls}">${value}${more ? `<small>${more}</small>` : ''}</dd></div>`;
  const pair = (name, list) => (list.every(([, q]) => q.n >= 3) ? row(name, list.map(([t, q]) => `${t} ${R(q.edge)}`).join(' · '), `היתרון על כניסה אקראית. ${list.map(([, q]) => entries(q.n)).join(', ')}`) : '');
  return `<section class="card tr-plan is-${x.state}${plan.old ? ' is-old' : ''}"><div class="card-head"><h2>${esc(plan.name)} <small class="sub">${SIDES[plan.side]}${plan.v > 1 ? `, גרסה ${plan.v}` : ''}</small></h2><b class="tr-state">${P.STATES[x.state]}</b></div>
    <div class="tr-toward"><span class="q-bar"><i style="--w:${Math.min(100, 100 * x.n / P.ENOUGH)}%"></i></span><small>${x.n} מתוך ${P.ENOUGH}</small></div><p class="sub">${says(x)}</p>
    <dl class="tr-facts">${x.n ? row('בבחינות', R(x.avg), 'בממוצע לכניסה', tone(x.avg)) + row('כניסה אקראית', R(x.random), 'אותו כיוון, סטופ, יעד וזמן') + row('היתרון', R(x.edge), '', x.n >= P.EARLY ? tone(x.edge) : '') : ''}
      ${x.manage === null ? '' : row('הניהול שלך', R(x.manage), 'מה שהוסיף לכל כניסה, מול מכירה ביעד', tone(x.manage))}${pair('כללים', [['התקיימו', kept], ['לא כולם', broke]])}${pair('ביטחון', [['נמוך', sure[0]], ['גבוה', sure[2]]])}
      ${practice.n ? row('באימונים קודמים', R(practice.avg), `${entries(practice.n)}. לא נספר בקביעה`) : ''}</dl>
    ${plan.rules.length ? `<ol class="tr-rules">${plan.rules.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '<p class="sub">עוד לא נכתבו כללים.</p>'}
    <div class="form-actions">${plan.old ? `<button type="button" class="btn-ghost" data-plan-back="${esc(plan.id)}">החזרה לשימוש</button>` : `<button type="button" class="btn-ghost" data-plan-edit="${esc(plan.id)}">${icon('pencil')} עריכה</button><button type="button" class="btn-ghost" data-plan-drop="${esc(plan.id)}">${used ? 'הוצאה משימוש' : `${icon('trash-2')} מחיקה`}</button>`}</div></section>`;
}
const examples = s => { const left = P.EXAMPLES.filter(e => !s.plans.some(p => p.name === e.name)); return left.length ? `<div class="inv-chips" role="group" aria-label="דוגמאות להתחלה">${left.map(e => `<button type="button" class="inv-chip" data-plan-like="${esc(e.name)}">${icon('plus')} ${esc(e.name)}, ${SIDES[e.side]}</button>`).join('')}</div>` : ''; };
export function plansPage(s) {
  const used = new Set(s.rounds.map(r => r.idea?.id)), all = studies(s), live = all.filter(x => !x.plan.old), old = all.filter(x => x.plan.old), add = '<button type="button" class="btn-primary" data-plan-new>אסטרטגיה חדשה</button>';
  if (!all.length) return `<section class="card empty-card"><h2>מה עובד אצלך?</h2><p class="sub">כותבים אסטרטגיה ואת הכללים שלה. בבחינה נכנסים לפיה בלחיצה אחת, והבחינות קובעות מה עובד.</p><div class="form-actions">${add}</div><p class="sub">אפשר להתחיל מדוגמה ולשנות אותה:</p>${examples(s)}</section>`;
  return `<section class="card tr-walk"><div><h2>מה עובד אצלך</h2><p class="sub">רק בחינות גמורות קובעות. כל אסטרטגיה נמדדת מול כניסה ביום אקראי.</p></div><div class="form-actions">${add}</div>${examples(s)}</section>
    <div class="q-cols tr-plans">${live.map(x => card(x, used.has(x.plan.id))).join('')}</div>${old.length ? `<details class="card"><summary>לא בשימוש (${old.length})</summary><div class="q-cols tr-plans">${old.map(x => card(x)).join('')}</div></details>` : ''}
    <section class="card"><p class="sub">מוקדם לדעת: פחות מ־${P.EARLY} כניסות. כיוון מבטיח: גם מזל נותן את זה לפעמים. מחזיק מעמד: מ־${P.ENOUGH} כניסות, ורק בערך אחת מ־100 אסטרטגיות אקראיות מגיעה לזה. הנתונים הם מחברות שנסחרות היום, בלי עמלות, ותוצאה באימון לא מבטיחה תוצאה בשוק.</p></section>`;
}

/** The form of a strategy. from: one that is there, or an example. done(plan): what to keep. */
export function planForm(from, done, used = false) {
  const pick = (value, title, note) => `<label class="qz-pick"><input type="radio" name="count" value="${value}" /><span><b>${title}</b><small>${note}</small></span></label>`;
  const fresh = !from?.id, sheet = openSheet({ title: fresh ? 'אסטרטגיה חדשה' : 'עריכת אסטרטגיה', firm: true, html: `<form class="tr-plan-form"><label>שם<input name="name" maxlength="40" required value="${esc(from?.name || '')}" placeholder="למשל: פריצה" /></label>
    <label>כיוון<select name="side">${[1, -1, 0].map(k => `<option value="${k}"${(from?.side ?? 1) === k ? ' selected' : ''}>${SIDES[k]}</option>`).join('')}</select></label>
    <label>מתי נכנסים? כלל אחד בכל שורה, עד ${P.MOST_RULES}<textarea name="rules" rows="6" placeholder="כלל שאפשר לענות עליו כן או לא">${esc((from?.rules || []).join('\n'))}</textarea></label>
    ${used ? `<fieldset class="tr-same" hidden><legend>הכללים השתנו. מה עם הספירה?</legend>${pick('same', 'ממשיכים את הספירה', 'אותה אסטרטגיה: ניסוח ברור יותר, או תוספת שלא משנה מתי נכנסים.')}${pick('new', 'מתחילים ספירה חדשה', 'נכנסים עכשיו במקרים אחרים. הכניסות הקודמות נשארות ביומן.')}</fieldset><p class="sub tr-turned" hidden>כיוון אחר הוא אסטרטגיה אחרת, ולכן הספירה תתחיל מחדש. הכניסות הקודמות נשארות ביומן.</p>` : ''}<p class="note" role="alert"></p><div class="form-actions"><button type="submit" class="btn-primary">שמירה</button></div></form>` });
  const form = sheet.body.firstChild, read = () => ({ name: form.elements.name.value, side: Number(form.elements.side.value), rules: form.elements.rules.value.split('\n') });
  // What becomes of the count is asked only when the rules are not what they were.
  if (used) form.addEventListener('input', () => { const c = P.changeOf(from, read()); form.querySelector('.tr-same').hidden = c !== 'rules'; form.querySelector('.tr-turned').hidden = c !== 'side'; });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const next = read(), count = used ? form.elements.count.value : '';
    const plan = fresh ? P.goodPlans([{ id: 'p' + Date.now().toString(36), ...next }])[0] : P.edited(from, { ...next, same: count === 'same' });
    if (!plan || !plan.rules.length) { form.querySelector('.note').textContent = plan ? 'צריך לפחות כלל אחד.' : 'צריך שם.'; return; }
    if (used && !count && P.changeOf(from, next) === 'rules') { form.querySelector('.note').textContent = 'צריך לבחור אם להמשיך את הספירה.'; return; }
    done(plan);
    sheet.close();
  });
}
/** What a press on the screen does. state(): the training · keep(change): saves it and draws again. */
export function pressPlan(b, state, keep) {
  const d = b.dataset, s = state(), find = id => s.plans.find(p => p.id === id), put = plan => keep({ plans: s.plans.some(p => p.id === plan.id) ? state().plans.map(p => (p.id === plan.id ? plan : p)) : [...state().plans, plan] });
  if (d.planNew !== undefined) planForm(null, put);
  else if (d.planLike) planForm(P.EXAMPLES.find(e => e.name === d.planLike), put);
  else if (d.planEdit) { const p = find(d.planEdit); planForm(p, put, P.roundsOf(p, s.rounds).length > 0); }
  else if (d.planBack) { const { old, ...p } = find(d.planBack); put(p); }
  else if (d.planDrop) {
    const p = find(d.planDrop);
    if (s.rounds.some(r => r.idea?.id === p.id)) keep({ plans: s.plans.map(q => (q === p ? { ...p, old: true } : q)) });
    else ask(`למחוק את "${p.name}"?`, { yes: 'מחיקה', danger: true }).then(yes => { if (yes) keep({ plans: state().plans.filter(q => q.id !== p.id) }); });
  }
}

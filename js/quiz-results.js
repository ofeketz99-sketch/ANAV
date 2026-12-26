// What the questionnaire says at its end, as HTML. The numbers come from quiz-score.js; nothing is decided here.
import { ALL, optOf } from './quiz-data.js';
import { icon } from './icons.js';
import { evaluate, look, say, points } from './quiz-score.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export const tone = s => (s === null || s === undefined ? '' : s >= 75 ? 'is-good' : s >= 55 ? 'is-mid' : 'is-low');
export const dayOf = d => (d ? new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' }) : '');
const NOT_ADVICE = 'תמונת מצב להכוונה, לא ייעוץ פיננסי.';

export function ring(score, label) {
  const C = 2 * Math.PI * 52;
  return `<svg viewBox="0 0 120 120" class="${tone(score)}" role="img" aria-label="${esc(label)}: ${score} מתוך 100"><circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="52" stroke-dasharray="${(C * score / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/><text x="60" y="69" text-anchor="middle">${score}</text></svg>`;
}
const actions = '<div class="form-actions"><button type="button" class="btn-ghost is-strong" data-q="quiz">עריכת התשובות</button><button type="button" class="btn-ghost" data-q="list">כל השאלונים</button></div>';
function knowledge(x) {
  const { a } = look(x.answers), list = ALL.filter(q => q.quiz), right = q => points(q, a[q.id]) === 1;
  return `<section class="card"><details class="explain"><summary>בדיקת ידע: ${list.filter(right).length} מתוך ${list.length}</summary><ul class="q-know">${list.map(q => { const v = a[q.id], ok = right(q); return `<li><span>${esc(q.text)}</span><b class="${v === undefined ? '' : ok ? 'is-gain' : 'is-loss'}">${esc(q.opts.find(o => o[2])[1])}</b><small>${v === undefined ? 'לא נענתה' : ok ? 'ענית נכון' : v === 'idk' ? 'ענית "לא יודע"' : `ענית: ${esc(optOf(q, v)[1])}`}</small></li>`; }).join('')}</ul></details></section>`;
}

function missing(need) {
  const n = need?.count || 1;
  return `<section class="card empty-card"><h2 tabindex="-1">עוד אין ציון</h2><p class="sub">${n === 1 ? 'חסרה לפחות תשובה אחת' : `חסרות לפחות ${n} תשובות`}. הציון מופיע כשעונים על רוב השאלות, ועל כל השאלות שקובעות אם יש סיכון חמור.</p><div class="form-actions"><button type="button" class="btn-primary" data-q="${need ? 'missing' : 'quiz'}"${need ? ` data-to="${need.next}"` : ''}>לשאלה הבאה שחסרה</button><button type="button" class="btn-ghost" data-q="list">כל השאלונים</button></div></section>`;
}
const limited = r => (r.limit ? `<p class="qz-limit">${icon('circle-alert')}<span>הציון הוגבל ל־${r.score} בגלל: ${r.limit.why.map(esc).join(', ')}. בלי ההגבלה הוא היה ${r.raw}.</span></p>` : '');
export function results(x) {
  const r = evaluate(x);
  if (r.score === null) return missing(r.need);
  return `<section class="card q-hero">${ring(r.score, 'ציון ההתנהלות')}<div><h2 tabindex="-1">${esc(r.band)}</h2><p>${esc(r.summary)}</p>${limited(r)}<p class="sub">${NOT_ADVICE}</p>${actions}</div></section>
    <section class="card"><h2>כל הנושאים</h2><ul class="q-rows">${[...r.topics].sort((p, q) => q.score - p.score).map(t => `<li><span>${esc(t.name)}</span><span class="q-bar ${tone(t.score)}"><i style="--w:${t.score}%"></i></span><b>${t.score}</b></li>`).join('')}</ul></section>${knowledge(x)}`;
}
/** The questionnaire of the first version: its scores as they were, and a way to a new one. */
export function firstMethod(x) {
  const n = Object.keys(x.answers).length;
  return `<section class="card empty-card"><h2 tabindex="-1"><bdi>${esc(x.name)}</bdi></h2><p class="sub">השאלון חושב בשיטה קודמת. הציונים שלו נשארים כמו שהיו, ואי אפשר להשוות אותם לציונים של היום.</p>
    ${x.history.length ? `<ul class="qz-old">${[...x.history].reverse().map(h => `<li><b>${h.score}</b><small>${esc(dayOf(h.date))}</small></li>`).join('')}</ul>` : ''}
    <div class="form-actions">${n ? '<button type="button" class="btn-primary" data-q="carry">שאלון חדש מהתשובות האלה</button>' : ''}<button type="button" class="btn-ghost" data-q="list">כל השאלונים</button></div>${n ? '<p class="sub">עוברות רק תשובות לשאלות שלא השתנו.</p>' : ''}</section>`;
}

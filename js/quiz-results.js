// What the questionnaire says at its end, as HTML. The numbers come from quiz-score.js; nothing is decided here.
import { ALL, optOf } from './quiz-data.js';
import { icon } from './icons.js';
import { look, say, points } from './quiz-score.js';
import { mirror } from './quiz-mirror.js';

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
// ── The three results ──────────────────────────────────────────
/** Why the second score is not the first, or why there is only one. */
function whySecond(r) {
  const { why, noInvest, score, limited } = r.second, said = why.map(w => `${esc(w.name)} (${w.found.map(esc).join(', ')})`).join('; ');
  const calm = noInvest ? ' אין לך השקעות, וזה מוסבר בתקופת הלימודים ולא הוריד נקודות.' : '';
  if (!why.length) return calm.trim();
  if (score === r.score) return `נלקחו בחשבון הנסיבות: ${said}. הציון לא השתנה${limited ? ', כי ההגבלה חלה גם עליו' : ''}.${calm}`;
  return `ההבדל בין הציונים בא מהנסיבות: ${said}. השאלות האלה קיבלו משקל קטן יותר.${calm}`;
}
function mirrorCard(r) {
  const { self, weak, facts, unknown } = r.aware, line = (name, b, small) => `<li><span>${name}</span><b>${b}</b>${small ? `<small>${small}</small>` : ''}</li>`;
  const rows = [
    self ? line('דירוג עצמי', self.say, `נתת לעצמך ${self.rated} מתוך 10, ויצא ${self.score} מתוך 100`) : line('דירוג עצמי', 'לא נענה', 'השאלה הראשונה בשאלון'),
    weak ? line('הנושא החלש לדעתך', esc(weak.said), weak.same ? 'זה גם הנושא שיצא הכי נמוך' : `הנושא שיצא הכי נמוך: ${esc(weak.low)}`) : '',
    facts ? line('הערכה מול נתונים', `${facts.close} מתוך ${facts.n}`, 'השאלות שבהן ההערכה הראשונה שלך הייתה קרובה לנתונים באתר') : '',
  ];
  return `<section class="card"><h2>מודעות עצמית</h2><ul class="qz-aware">${rows.join('')}</ul>${unknown.length ? `<h3>כדאי לברר</h3><p class="sub">השאלות שענית עליהן "לא יודע":</p><ul class="qz-ask">${unknown.map(q => `<li><button type="button" class="qz-link" data-q="missing" data-to="${q.id}">${esc(say(q, r.keys))}</button></li>`).join('')}</ul>` : ''}</section>`;
}
function gapsCard(list) {
  if (!list.length) return '';
  const li = g => `<li>${esc(g.text)}</li>`;
  return `<section class="card"><h2>הפערים שעלו</h2><ul class="qz-gaps">${list.slice(0, 5).map(li).join('')}</ul>${list.length > 5 ? `<details class="explain"><summary>${list.length === 6 ? 'עוד פער אחד' : `עוד ${list.length - 5} פערים`}</summary><ul class="qz-gaps">${list.slice(5).map(li).join('')}</ul></details>` : ''}</section>`;
}
const topicRows = (list, value, width = t => t.score, color = t => tone(t.score)) => `<ul class="q-rows">${list.map(t => `<li><span>${esc(t.name)}</span><span class="q-bar ${color(t)}"><i style="--w:${width(t)}%"></i></span><b>${value(t)}</b></li>`).join('')}</ul>`;
function lostCard(r) {
  const lost = r.topics.filter(t => Math.round(t.lost) >= 1).sort((p, q) => q.lost - p.lost), top = lost[0]?.lost;
  return `<section class="card"><h2>איפה הלכו הנקודות</h2>${lost.length ? `<p class="sub">כמה נקודות ירדו מהציון בכל נושא${r.limit ? ', לפני ההגבלה' : ''}.</p>${topicRows(lost.slice(0, 6), t => `<bdi dir="ltr">−${Math.round(t.lost)}</bdi>`, t => Math.round(100 * t.lost / top), () => '')}` : '<p class="sub">כמעט לא ירדו נקודות.</p>'}</section>`;
}
const HOW = `<details class="explain"><summary>איך חושב הציון</summary><ul><li>כל תשובה נותנת נקודות, ושאלות חשובות משפיעות יותר. שאלה שלא מתאימה לך לא נספרת.</li><li>סיכון חמור, כמו פיגור בתשלום חוב, מגביל את הציון גם כששאר התשובות טובות.</li><li>בציון ביחס לנסיבות, שאלות שהנסיבות משפיעות עליהן נספרות פחות. הגבלה של סיכון חמור נשארת.</li></ul></details>`;

export function results(x) {
  const r = { ...mirror(x), keys: look(x.answers).keys };
  if (r.score === null) return missing(r.need);
  const two = r.second.score !== r.score, note = whySecond(r), strong = r.topics.filter(t => t.score >= 75).sort((p, q) => q.score - p.score).slice(0, 5);
  return `<section class="card q-hero"><div class="qz-rings"><figure>${ring(r.score, 'התנהלות')}<figcaption>התנהלות</figcaption></figure>${two ? `<figure>${ring(r.second.score, 'התנהלות ביחס לנסיבות')}<figcaption>ביחס לנסיבות</figcaption></figure>` : ''}</div>
      <div><small class="sub"><bdi>${esc(x.name)}</bdi> · ${dayOf(x.done || x.updated)}</small><h2 tabindex="-1">${esc(r.band)}</h2><p>${esc(r.summary)}</p>${limited(r)}${note ? `<p>${note}</p>` : ''}<p class="sub">${NOT_ADVICE}</p>${actions}${HOW}</div></section>
    <div class="q-cols qz-cols">${gapsCard(r.gaps)}${mirrorCard(r)}${lostCard(r)}<section class="card"><h2>הנושאים החזקים</h2>${strong.length ? topicRows(strong, t => t.score) : '<p class="sub">אין נושא עם 75 נקודות ומעלה.</p>'}<details class="explain"><summary>כל הנושאים</summary>${topicRows([...r.topics].sort((p, q) => q.score - p.score), t => t.score)}</details></section></div>${knowledge(x)}`;
}
/** The questionnaire of the first version: its scores as they were, and a way to a new one. */
export function firstMethod(x) {
  const n = Object.keys(x.answers).length;
  return `<section class="card empty-card"><h2 tabindex="-1"><bdi>${esc(x.name)}</bdi></h2><p class="sub">השאלון חושב בשיטה קודמת. הציונים שלו נשארים כמו שהיו, ואי אפשר להשוות אותם לציונים של היום.</p>
    ${x.history.length ? `<ul class="qz-old">${[...x.history].reverse().map(h => `<li><b>${h.score}</b><small>${esc(dayOf(h.date))}</small></li>`).join('')}</ul>` : ''}
    <div class="form-actions">${n ? '<button type="button" class="btn-primary" data-q="carry">שאלון חדש מהתשובות האלה</button>' : ''}<button type="button" class="btn-ghost" data-q="list">כל השאלונים</button></div>${n ? '<p class="sub">עוברות רק תשובות לשאלות שלא השתנו.</p>' : ''}</section>`;
}

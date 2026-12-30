// The cards of the big gains and the big losses: a gallery of small charts, what they had in common, and how they went. The counting and
// the drawing of a chart are in training-extremes.js.
import { extremesOf, thumb, LATER } from './training-extremes.js';
import { LEAST, FEW } from './training-insight.js';
import { yieldOf } from './training.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const iso = t => `\u2066${t}\u2069`, signed = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d), R = v => iso(signed(v, 2) + 'R'), pc = v => Math.round(100 * v) + '%';
const days = v => (v === 1 ? 'יום אחד' : `${Number.isInteger(v) ? v : v.toFixed(1)} ימים`), SAYS = {
  1: { title: 'הרווחים הגדולים', none: 'עוד אין כניסות שהסתיימו ברווח.', group: 'רווח של 2R ומעלה', name: 'רווחים גדולים', one: 'הרווחים הגדולים' },
  '-1': { title: 'ההפסדים הגדולים', none: 'עוד אין כניסות שהסתיימו בהפסד.', group: `הפסד מלא, ${iso('−0.9R')} או יותר`, name: 'הפסדים מלאים', one: 'ההפסדים המלאים' },
};

/** drawn: Map of the charts that were already drawn, by round. on, plans: as in extremesOf. */
export function extremesCard(rounds, way, { on, plans, drawn }) {
  const x = extremesOf(rounds, way, { on, plans }), say = SAYS[way], card = body => `<section class="card tr-big" data-big="${way > 0 ? 'gains' : 'losses'}" tabindex="-1"><h2>${say.title}</h2>${body}</section>`;
  if (!x.list.length) return card(`<p class="sub">${say.none}</p>`);
  const gallery = `<div class="tr-gallery">${x.list.map(r => {
    const y = yieldOf(r), n = r.out.at - (r.out.start ?? 0) + 1, plan = plans.find(p => p.id === r.idea?.id)?.name, text = `${r.symbol}, ${r.side > 0 ? 'לונג' : 'שורט'}, ${R(r.out.r)}, ${days(n)}${plan ? ', ' + plan : ''}`;
    return `<button type="button" class="tr-thumb" data-round="${esc(r.id)}" aria-label="${esc(text)}. לפתיחת העסקה" title="${esc(text)}"><span><b dir="ltr">${esc(r.symbol)}</b><small>${r.side > 0 ? 'לונג' : 'שורט'}</small><b class="${way > 0 ? 'is-gain' : 'is-loss'}">${R(r.out.r)}</b></span><span class="tr-draw" data-thumb="${esc(r.id)}" dir="ltr">${drawn.get(r.id) || ''}</span><span><small>${days(n)}</small><small dir="ltr">${signed(y.pct, 1)}%</small></span></button>`;
  }).join('')}</div><ul class="tr-legend tr-thumb-key"><li><i class="is-entry"></i>מחיר הכניסה</li><li><i class="is-stop"></i>הסטופ הראשון</li><li><i class="is-dot"></i>כניסה</li><li><i class="is-dot is-full"></i>יציאה</li><li>הכניסה באותו מקום בכל הגרפים</li></ul>`;
  const n = x.group.length, m = x.rest.length, few = Math.min(n, m) < FEW, who = `${n} ${say.name} (${say.group}) מול ${m} הכניסות האחרות.`;
  const wait = x.wait ? ` ${x.wait === 1 ? 'כניסה אחת עוד לא נמדדה' : `${x.wait} כניסות עוד לא נמדדו`} לפי המחירים.` : '';
  const row = t => `<li class="${t.sure ? 'is-sure' : ''}" title="${esc(`${t.name}: ${pc(t.a)} מתוך ${t.n}, לעומת ${pc(t.b)} מתוך ${t.m} בשאר`)}"><span>${esc(t.name)}${t.sure ? ' <small>הבדל ברור</small>' : ''}</span><span class="tr-two"><i style="--w:${pc(t.a)}"></i><i style="--w:${pc(t.b)}"></i></span><b>${pc(t.a)}</b><small>${pc(t.b)}</small></li>`;
  const trait = n < LEAST || m < LEAST ? `<p class="sub">כדי להשוות צריך לפחות ${LEAST} ${say.name} (${say.group}) ו־${LEAST} כניסות אחרות. יש ${n} ו־${m}.</p>`
    : `<p class="sub">${who}${wait}</p>${x.differ.length ? `<ul class="tr-traits">${x.differ.map(row).join('')}</ul><ul class="tr-legend"><li><i class="is-mine"></i>${say.one}</li><li><i></i>שאר הכניסות</li></ul>` : '<p>לא נמצא מאפיין שמבדיל אותם משאר הכניסות.</p>'}
      ${x.common.length ? `<p class="sub">משותף לרובם, אבל נפוץ כמעט באותה מידה גם בשאר, ולכן לא מסביר אותם: ${x.common.map(t => `${esc(t.name)} (${pc(t.a)})`).join(' · ')}.</p>` : ''}
      <p class="sub">${few ? `פחות מ־${FEW} כניסות באחד הצדדים, ולכן זה כיוון לבדיקה ולא מסקנה.` : x.differ.length && !x.differ.some(t => t.sure) ? 'אף הבדל עוד לא גדול מספיק כדי לשלול מקרה.' : 'הבדל שלא מסומן כברור עדיין יכול להיות מקרה.'}</p>`;
  const w = x.way, o = x.others, beside = (v, f) => (v === null || !m ? '' : `בשאר הכניסות: ${f(v)}`), fact = (name, v, note) => `<div><dt>${name}</dt><dd>${v ?? '–'}${note ? `<small>${note}</small>` : ''}</dd></div>`, val = (v, f) => (v === null ? null : f(v));
  const facts = way > 0 ? [
    fact(`עד ${iso('+1R')}`, val(w.up, days), beside(o.up, days)), fact('ירידה לפני כן', val(w.dip, R), beside(o.dip, R)),
    fact('זמן החזקה', val(w.held, days), beside(o.held, days)), fact('נשמר מהשיא', val(w.kept, pc), beside(o.kept, pc)),
  ] : [
    fact('זמן עד היציאה', val(w.held, days), beside(o.held, days)), fact('הרווח הגבוה בדרך', val(w.best, R), beside(o.best, R)),
    fact(`היו ב־${iso('+1R')} לפני ההפסד`, val(w.first, v => `${v} מתוך ${w.n}`), 'רווח שהפך להפסד מלא'), fact(`הגיעו ל־${iso('+1R')} אחרי היציאה`, val(w.back, v => `${v} מתוך ${w.known}`), `תוך ${LATER} ימי מסחר. הכיוון היה נכון, והסטופ או העיתוי לא`),
  ];
  return card(`${gallery}<div class="tr-halves"><div><h3>מה היה משותף להם</h3>${trait}</div><div><h3>איך הם התנהגו</h3>${n ? `<dl class="tr-facts is-wide">${facts.join('')}</dl><p class="sub">${n === 1 ? 'לפי כניסה אחת' : `חציון של ${n} כניסות`}: ${say.group}. ימים הם ימי מסחר.</p>` : `<p class="sub">עוד אין ${say.name} (${say.group}).</p>`}</div></div>`);
}
/** Draws the charts that are missing, one after the other. frameOf(round) → its prices; find(id) → the round. */
export async function drawThumbs(root, { find, frameOf, drawn }) {
  const put = (id, html) => { for (const b of root.querySelectorAll(`[data-thumb="${CSS.escape(id)}"]`)) b.innerHTML = html; };
  for (const id of [...root.querySelectorAll('[data-thumb]')].filter(b => !b.innerHTML).map(b => b.dataset.thumb)) {
    const r = find(id);
    if (!r || !root.querySelector(`[data-thumb="${CSS.escape(id)}"]`)) continue;
    if (!drawn.has(id)) try { drawn.set(id, thumb(r, await frameOf(r))); } catch (_) { put(id, '<small>המחירים לא נטענו</small>'); continue; }
    put(id, drawn.get(id));
  }
}

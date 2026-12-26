// What a finished questionnaire shows beside its score: the score with the circumstances taken into account, how well the person
// knows themselves, and the gaps between two things they said, or between what they said and the data of the site. Pure.
// The numbers were set with the user. Nothing here judges or says what to do: a gap is two facts side by side.
import { BY, optOf, keysOf, TOPIC } from './quiz-data.js';
import { look, counted, mean, points, evaluate, limitOf, chosen } from './quiz-score.js';

// ── Circumstances ──────────────────────────────────────────────
// A circumstance takes a part (out of 10) off the weight of a question, when its finding is there. A finding: the words, the
// questions it touches, and is(x) or, without one, any answer to them that is under LOW. A relief of 0 is written on purpose: the
// circumstance was considered, and does not make this lighter.
const LOW = 0.7;
const F = (name, qs, is = null) => ({ name, qs, is });
const over = ['q34', 'mCause', 'mHow'];
const FIND = {
  once: F('מינוס חד־פעמי', over, x => x.a.q34 === 'once'), few: F('מינוס מדי פעם', over, x => x.a.q34 === 'few'), often: F('מינוס שחוזר', over, x => x.keys.has('often')), minus: F('מינוס', over, x => x.keys.has('minus')),
  fund: F('קרן חירום קטנה', ['q64', 'q65']), saving: F('חיסכון חודשי נמוך', ['q68', 'q69', 'q70']), pay: F('הכנסה נמוכה או משתנה', ['q14', 'q16']), swing: F('הכנסה משתנה', ['q14']), fell: F('ירידה בהכנסה', ['q14', 'q16']),
  folks: F('עזרה מההורים', ['mHow'], x => x.keys.has('folks')), over: F('הוצאות מעל ההכנסה', ['q33']), drawn: F('משיכה מהחסכונות', ['q66']), track: F('אין מעקב', ['q29', 'q30', 'q31']), revolve: F('אשראי מתגלגל', ['q42']),
  terms: F('היכרות עם מונחי הפנסיה', ['q79', 'q80']), pension: F('כמעט אין פנסיה', ['q82']), will: F('אין צוואה', ['q91']), tenure: F('ותק קצר', ['q13']), tax: F('אין הפרשה למיסים', ['q87']), life: F('אין ביטוח חיים', ['q84']), horizon: F('טווח השקעה קצר', ['q72']),
};
export const CASES = [
  ['student', 'סטודנט', x => x.keys.has('student'), [['pay', 8], ['folks', 8], ['saving', 7], ['fund', 5], ['once', 4], ['few', 3], ['often', 1], ['track', 0], ['revolve', 0]]],
  ['young', 'גיל עד 24', x => x.keys.has('young'), [['terms', 8], ['pension', 9], ['will', 10], ['tenure', 9]]],
  ['help', 'עזרה קבועה מההורים', x => x.keys.has('help'), [['fund', 4], ['over', 2]]],
  ['newself', 'עצמאי בתחילת הדרך', x => x.keys.has('self') && x.keys.has('fresh'), [['swing', 7], ['tax', 0]]],
  ['small', 'הורה לילדים קטנים', x => x.keys.has('small'), [['saving', 4], ['life', 0]]],
  ['between', 'תקופה בין עבודות', x => x.keys.has('between'), [['drawn', 8], ['minus', 4]]],
  ['retired', 'פנסיונר', x => x.keys.has('retired'), [['saving', 10], ['horizon', 8]]],
  ['hurt', 'פציעה או מחלה', x => x.keys.has('hurt'), [['drawn', 8], ['minus', 7], ['fell', 6]]],
];
/** Several circumstances on one question: together, up to 0.7, and never less than the strongest of them alone. */
export const together = list => Math.max(0, ...list, Math.min(0.7, 1 - list.reduce((n, r) => n * (1 - r), 1)));

/** The reliefs of the answers: ease (question → the part of its weight that is taken off) and why (each circumstance that acted). */
export function reliefs(seen) {
  const s = new Map(counted(seen).map(r => [r.q.id, r.s])), by = new Map(), why = [];
  for (const [id, name, holds, rows] of CASES) {
    if (!holds(seen)) continue;
    const mine = new Map(), found = [];
    for (const [key, r] of rows) {
      const f = FIND[key], ids = f.qs.filter(q => s.has(q) && s.get(q) < (f.is ? 1 : LOW));   // a full answer has nothing to be relieved of
      if (!r || !ids.length || (f.is && !f.is(seen))) continue;
      found.push(f.name);
      for (const q of ids) mine.set(q, Math.max(mine.get(q) || 0, r / 10));
    }
    if (found.length) why.push({ id, name, found });
    for (const [q, r] of mine) by.set(q, [...(by.get(q) || []), r]);
  }
  return { ease: Object.fromEntries([...by].map(([q, list]) => [q, together(list)])), why, noInvest: seen.keys.has('student') && seen.keys.has('noinv') };
}
/** The second result: { score, why, noInvest, limited }. Never under the first one, and under the same limits. */
export function eased(item, first = evaluate(item)) {
  const seen = look(item.answers), r = reliefs(seen), mark = mean(counted(seen), id => r.ease[id] || 0), limit = limitOf(seen).to;
  const raw = Math.max(first.raw, mark === null ? 0 : Math.round(mark)), score = Math.min(raw, limit);
  return { score, why: r.why, noInvest: r.noInvest, limited: raw > limit };
}

// ── The estimates against the data of the site ─────────────────
const SCALE = { q16: ['up', 'both', 'flat', 'spend'], q73: ['p0', 'p1', 'p2', 'p3'] };
/** How many steps apart two answers are, or null when there is no order between them. */
export function apart(id, x, y) {
  const scale = SCALE[id] || BY[id].opts.filter(o => !keysOf(o).includes('idk')).map(o => o[0]), i = scale.indexOf(x), j = scale.indexOf(y);
  return i < 0 || j < 0 ? null : Math.abs(i - j);
}
/** Only what was answered before the data was shown: [{ id, first, opt, say, far }]. */
export const estimates = item => Object.entries(item.seen || {}).filter(([id, s]) => BY[id] && s.value?.opt && item.first?.[id] !== undefined)
  .map(([id, s]) => ({ id, first: item.first[id], opt: s.value.opt, say: s.value.say, far: apart(id, item.first[id], s.value.opt) })).filter(e => e.far !== null);

// ── Knowing oneself ────────────────────────────────────────────
export function awareness(item, second, topics) {
  const { a, asked } = look(item.answers), est = estimates(item), diff = a.self === undefined ? null : a.self * 10 - second;
  const low = topics.length ? [...topics].sort((p, q) => p.score - q.score)[0] : null;
  return {
    self: diff === null ? null : { rated: a.self, score: second, diff, say: Math.abs(diff) <= 15 ? 'מכיר את עצמך' : diff > 0 ? 'מקל על עצמך' : 'מקשה על עצמך' },
    weak: a.weak === undefined || !low ? null : { said: TOPIC[a.weak].name, low: low.name, same: a.weak === low.id || topics.some(t => t.id === a.weak && t.score === low.score) },
    facts: est.length ? { close: est.filter(e => e.far <= 1).length, n: est.length } : null,
    unknown: asked.filter(q => !q.quiz && chosen(q, a[q.id]).some(o => keysOf(o).includes('idk'))),
  };
}

// ── The gaps ───────────────────────────────────────────────────
const label = (id, a) => chosen(BY[id], a[id]).map(o => o[1]).join(', ');
const BAR = { u2: 2, u5: 5, u10: 10 };
/** The gaps, the most important first: [{ id, rank, text }]. One is there only when both of its sides are known. */
export function gaps(item, second, topics) {
  const { a, keys } = look(item.answers), out = [], add = (id, rank, on, text) => { if (on) out.push({ id, rank, text: text() }); };
  const has = k => keys.has(k), score = id => topics.find(t => t.id === id)?.score ?? null, diff = a.self === undefined ? 0 : a.self * 10 - second;
  const right = Object.values(BY).filter(q => q.quiz), known = right.filter(q => a[q.id] !== undefined).length === right.length ? right.filter(q => points(q, a[q.id]) === 1).length : null;
  const flow = score('cash') === null || score('saving') === null ? null : (score('cash') + score('saving')) / 2, fact = id => item.seen?.[id]?.value;
  add('selfHigh', 10, diff > 15, () => `נתת לעצמך ${a.self} מתוך 10 באחריות עם כסף. מהתשובות יצא ${second} מתוך 100.`);
  const far = estimates(item).filter(e => e.far >= 2);
  for (const e of far) add('far:' + e.id, 10, true, () => `בשאלה "${BY[e.id].text}" ענית קודם: ${optOf(BY[e.id], e.first)[1]}. בנתונים שלך: ${e.say}.`);
  add('dear', 10, has('inv') && has('dear'), () => 'יש לך כסף בהשקעות. יש לך גם הלוואה בריבית של יותר מ־10%.');
  const life = a.q84 === 'no' && (has('deps') || has('kids')), work = a.q83 === 'no';
  add('cover', 10, (has('deps') || has('kids')) && (life || work), () => `${has('deps') ? 'יש מי שתלוי בהכנסה שלך' : 'יש לך ילדים'}. אין לך ${[life && 'ביטוח חיים שמספיק להם', work && 'כיסוי לאובדן כושר עבודה'].filter(Boolean).join(', ואין ')}.`);
  add('surprised', 9, has('tracks') && has('surprised'), () => `כתבת שאתה עוקב ${a.q29 === 'week' ? 'כל שבוע' : 'כל חודש'}. את המינוס האחרון גילית רק ${a.mWhen === 'bank' ? 'כשהבנק פנה אליך' : 'כשראית את היתרה'}.`);
  add('thin', 8, has('inv') && has('thin'), () => `יש לך כסף בהשקעות. אם ההכנסה תיפסק, יש לך מחיה ל${a.q64 === 'm0' ? 'פחות מחודש' : 'חודש או חודשיים'}.`);
  add('selfLow', 8, diff < -15, () => `נתת לעצמך ${a.self} מתוך 10 באחריות עם כסף. מהתשובות יצא ${second} מתוך 100.`);
  add('knows', 8, score('know') >= 70 && flow !== null && flow <= 50, () => `בידע הפיננסי יצא לך ${score('know')}. בתזרים יצא ${score('cash')}, ובחיסכון ${score('saving')}.`);
  add('sure', 8, known !== null && a.sureK - known >= 3, () => `הערכת שענית נכון על ${a.sureK} משאלות הידע. נכונות היו ${known}.`);
  add('bar', 8, BAR[a.q45] && fact('q45')?.pct > BAR[a.q45], () => `אתה מגדיר מעל ${BAR[a.q45]} אחוז כמוגזם. ב${fact('q45').month} הייתה קנייה אחת של ${fact('q45').pct} אחוז.`);
  add('locked', 7, has('minus') && (a.mOwn !== undefined && has('folks') ? a.mOwn === 'invested' : has('inv') || has('cushion')), () => (has('folks') && a.mOwn === 'invested' ? 'היה לך ממה לכסות לבד, וההורים עזרו. יש כסף, אבל הוא לא נזיל.' : `היית במינוס בשנה האחרונה. ${has('cushion') ? `יש לך כסף ל־${label('q64', a).replace(/^(\d+) חודשים ומעלה/, '$1 חודשי מחיה ומעלה').replace(/חודשים$/, 'חודשי מחיה')}` : 'יש לך גם כסף בהשקעות'}.`));
  const causes = chosen(BY.mCause, has('minus') ? a.mCause : undefined);
  add('again', 7, has('often') && causes.length && causes.every(o => keysOf(o).includes('excuse')), () => `למינוס האחרון בחרת את הסיבה: ${label('mCause', a)}. בשנה האחרונה היית במינוס ${label('q34', a)}${a.q34 === 'some' ? ' פעמים' : ''}.`);
  add('spread', 6, has('inv') && ['p0', 'p1'].includes(a.q73) && ['p2', 'p3'].includes(fact('q73')?.opt) && !far.some(e => e.id === 'q73'), () => `כתבת שההשקעה הגדולה ביותר היא ${label('q73', a)} מהתיק. בנתונים שלך: ${fact('q73').say}.`);
  add('goals', 6, has('goals') && has('saveslittle'), () => `יש לך מטרות פיננסיות. ${a.q68 === 'no' ? 'כרגע אתה לא חוסך באופן שוטף' : 'החיסכון שלך הוא עד 5% מההכנסה'}.`);
  return out.sort((p, q) => q.rank - p.rank);
}

/** Everything the results show, or { score: null, need }. */
export function mirror(item) {
  const r = evaluate(item);
  if (r.score === null) return r;
  const second = eased(item, r), topics = r.topics;
  return { ...r, second, aware: awareness(item, second.score, topics), gaps: gaps(item, second.score, topics) };
}

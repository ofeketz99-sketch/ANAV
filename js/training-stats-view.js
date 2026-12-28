// The part of the statistics that goes over time: the numbers on top, the charts entry after entry, the results by size, the months
// and the strategies. The counting is in training-progress.js, and the drawing in charts.js.
import * as G from './training-progress.js';
import { STATES, study } from './training-plans.js';
import { STAKE, TOPS, ENOUGH, careOf, scoreOf, yieldSum, extremes, withoutTop, heldDays } from './training.js';
import { sure } from './training-insight.js';
import { runChart, countChart, tradesChart, COLORS, xLabel, dayLabel } from './charts.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const tone = v => (v > 0.005 ? 'is-gain' : v < -0.005 ? 'is-loss' : ''), pc = v => (v === null ? '–' : Math.round(100 * v) + '%');
const plain = (v, unit) => (v === null || v === undefined ? '–' : `\u2066${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(unit === 'pct' ? 1 : 2)}${unit === 'pct' ? '%' : 'R'}\u2069`);
// The sign stays on the line of its sum, and a large sum has no cents.
const usd = v => { const a = Math.abs(v), cents = a < 100 ? 2 : 0; return `\u2066${v > 0 ? '+' : v < 0 ? '−' : ''}\u2060$${a.toLocaleString('en-US', { minimumFractionDigits: cents, maximumFractionDigits: cents })}\u2069`; };
const card = (title, body, cls = '') => `<section class="card ${cls}"><h2>${title}</h2>${body}</section>`, sub = t => `<p class="sub">${t}</p>`;
const table = (heads, rows) => `<div class="table-wrap"><table class="table"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => (Array.isArray(c) ? `<td class="${c[1]}">${c[0]}</td>` : `<td>${c}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`;
const colorOf = (plans, plan) => COLORS[plans.indexOf(plan)];   // a strategy keeps its colour whatever is filtered
const SHOWN = 5;
// The average holds the managing, and the comparison with chance does not: the two must not be read as one sum.
export const VERSUS = '"הכניסה מול אקראי" בודק את הכניסה לבדה, כאילו נמכרה ביעד הראשון, בלי מה שהניהול הוסיף או הוריד.';
function versusSays(list) {
  const x = study(list), own = yieldSum(list), managed = own.r / own.n - x.avg;
  return `${VERSUS} הכניסות לבדן: ${plain(x.avg)}. כניסה אקראית: ${plain(x.random)}. היתרון: ${plain(x.edge)}.${Math.abs(managed) < 0.005 ? '' : ` הניהול ${managed > 0 ? 'הוסיף' : 'הוריד'} ${plain(Math.abs(managed)).replace('+', '')} לעסקה, וביחד: ${plain(own.r / own.n)}.`}`;
}

/** The score of the entries and that of the passes, side by side: together the passes, which are many, hide the entries. */
function scoreCard(list, kpi) {
  const { enter, pass } = careOf(list), all = scoreOf(list), one = (name, { v }) => `<span><small>${name}</small> ${v === null ? '–' : Math.round(v)}</span>`;
  return kpi('ציון ההחלטות, מתוך 100', `<span class="tr-twin">${one('כניסות', enter)} ${one('ויתורים', pass)}</span>`, `${enter.n} כניסות ו־${pass.n} ויתורים שקיבלו ניקוד. הציון הכולל, עם התוצאות: ${all ? all.score : '–'}`);
}
const START = p => (p.n >= 2 * G.SURE ? ` הקו מתחיל בכניסה ה־${G.SURE}.` : '');
export function numbers(list, unit, kpi) {
  // The average is always in percent here, with R under it. What the unit changes is the charts and the tables.
  const p = G.progress(list, unit), y = G.progress(list, 'pct'), made = yieldSum(list), { best, worst } = extremes(list), rest = withoutTop(list), held = heldDays(list);
  const pct = v => plain(v, 'pct'), days = v => (v === null ? '–' : v < 10 ? v.toFixed(1) : String(Math.round(v))), trades = made.n === 1 ? 'עסקה אחת' : `${made.n} עסקאות`, share = best && made.usd >= best.y.usd ? Math.round(100 * best.y.usd / made.usd) : null;
  return `<section class="kpis">${kpi('אחוז הצלחה', pc(p.win), `${trades}, ${p.won} ברווח${p.need === null ? '' : `. כדי לא להפסיד צריך ${pc(p.need)}`}`, p.need === null ? '' : p.win > p.need ? 'is-gain' : 'is-loss')}
    ${kpi('תשואה ממוצעת לעסקה', pct(y.avg), `${plain(made.n ? made.r / made.n : null)}. ${y.range ? `הטווח הסביר: ${pct(y.range[0])} עד ${pct(y.range[1])}` : `טווח סביר יופיע מ־${G.SURE} עסקאות`}`, tone(y.avg))}
    ${kpi(made.usd < 0 ? 'הפסד כולל בכסף' : 'רווח כולל בכסף', made.n ? usd(made.usd) : '–', `${trades}, \u2066$${STAKE}\u2069 בכל כניסה. ביחד ${plain(made.r)}`, tone(made.usd))}
    ${kpi('פקטור רווח', p.factor === null ? '–' : p.factor.toFixed(2), p.factor === null ? 'עוד לא היו הפסדים' : 'סך הרווחים חלקי סך ההפסדים. מעל 1 זה רווח')}</section>
  <section class="kpis">${kpi('הרווח הגדול בעסקה', best ? usd(best.y.usd) : '–', `${best ? `\u2066${esc(best.r.symbol)}\u2069${share === null ? '' : `, ${share}% מהרווח הכולל`}. ` : ''}${worst ? `ההפסד הגדול: ${usd(worst.y.usd)}` : 'עוד לא היו הפסדים'}`, best ? 'is-gain' : '')}
    ${kpi(`${rest && rest.usd < 0 ? 'הפסד' : 'רווח'} בלי ${TOPS} הטובות`, rest ? usd(rest.usd) : '–', rest ? `${pct(rest.pct)} בממוצע לעסקה. בודק אם הרווח תלוי במזל` : `יופיע מ־${ENOUGH} עסקאות`, rest ? tone(rest.usd) : '')}
    ${kpi('זמן החזקה ממוצע', held.all === null ? '–' : `${days(held.all)} ימים`, held.all === null ? 'עוד לא נמדד' : `ימי מסחר. ברווח ${days(held.won)}, בהפסד ${days(held.lost)}`)}
    ${scoreCard(list, kpi)}</section>`;
}
function latelySays(p, unit) {
  if (!p.lately) return `מ־${G.LATELY + G.SURE} כניסות תופיע כאן השוואה בין ${G.LATELY} האחרונות לקודמות.`;
  const { now, before } = p.lately, m = l => l.reduce((a, b) => a + b, 0) / l.length, a = m(now), b = m(before), real = sure(now, before) || sure(before, now);
  return `${G.LATELY} הכניסות האחרונות: ${plain(a, unit)} בממוצע. לפניהן: ${plain(b, unit)}. ${real ? `${a > b ? 'השיפור' : 'הירידה'} גדול${a > b ? '' : 'ה'} ממה שמזל נותן בדרך כלל.` : 'ההפרש עדיין יכול להיות מקרה.'}`;
}
const plot = (key, title, note) => card(title, `${sub(note)}<div class="tr-plot" data-plot="${key}"></div>`);
/** The charts and tables over time. They are empty boxes until drawPlots() knows how wide each is. */
export function overTimeCards(list, unit) {
  const p = G.progress(list, unit), say = v => plain(v, unit), every = Math.max(5, Math.ceil(p.n / 12)), rows = p.points.map((q, i) => [i + 1, q]).filter(([n]) => n % every === 0 || n === p.n).reverse();
  if (p.n < 2) return { trades: card('לאורך זמן', sub('הגרפים מתחילים מהכניסה השנייה.')) };
  return { lately: sub(latelySays(p, unit)), trades: plot('trades', 'העסקאות לפי הסדר', 'למעלה: התשואה המצטברת. למטה: כל עסקה, מהראשונה לאחרונה.<span class="tr-screen"> לחיצה על עסקה פותחת אותה.</span>'),
    avg: plot('avg', 'תשואה ממוצעת מצטברת', 'הרצועה היא הטווח הסביר של הממוצע שלך, והיא מצטמצמת עם כל כניסה.' + START(p)),
    win: plot('win', 'אחוז הצלחה', 'מעל הקו המקווקו הרווחים מכסים את ההפסדים.' + START(p)), size: plot('size', 'גודל התוצאות', 'כמה כניסות הסתיימו בכל גודל.'),
    rows: `<details class="card tr-screen"><summary>הנתונים בטבלה</summary>${table(['אחרי כניסה', 'תשואה מצטברת', 'ממוצע', 'הצלחה', `${G.LATELY} האחרונות`], rows.map(([n, q]) => [n, [say(q.sum), tone(q.sum)], [say(q.avg), tone(q.avg)], pc(q.win), pc(q.lately)]))}</details>`,
    months: card('לפי חודש', table(['חודש', 'כניסות', 'הצלחה', 'ממוצע', 'סך הכול', 'הכניסה מול אקראי'], G.months(list, unit).map(m => [xLabel(m.month, 'month'), m.n, pc(m.win), [say(m.avg), tone(m.avg)], [say(m.sum), tone(m.sum)], [plain(m.edge, 'R'), tone(m.edge)]])) + sub(versusSays(list))) };
}
const followed = (plans, list) => plans.map(p => G.overTime(p, list)).filter(x => x.n).toSorted((a, b) => b.n - a.n);
export function strategiesCard(plans, list) {
  const all = followed(plans, list), { none, before } = G.outside(plans, list), cells = x => [x.n, pc(x.win), [plain(x.sum), tone(x.sum)], [plain(x.study.edge), tone(x.study.edge)], plain(x.first), plain(x.second)];
  if (!all.length) return card('אסטרטגיות לאורך זמן', `${sub(plans.length ? 'עוד אין כניסות עם אסטרטגיה בנתונים האלה.' : 'כשתגדיר אסטרטגיות ותבחר אחת בכל כניסה, תראה כאן אילו מהן ממשיכות לעבוד.')}<button type="button" class="btn-ghost is-strong" data-tab="plans">לאסטרטגיות</button>`);
  return card('אסטרטגיות לאורך זמן', `${sub('כל אסטרטגיה מהכניסה הראשונה שלה. אסטרטגיה שעובדת טובה מכניסה אקראית גם בחצי הראשון וגם בחצי השני.')}<div class="tr-plot" data-plot="plans"></div>
    ${table(['אסטרטגיה', 'כניסות', 'הצלחה', 'סך הכול', 'הכניסה מול אקראי', 'חצי ראשון', 'חצי שני', 'עבדה', 'מצב'], all.toSorted((a, b) => b.study.edge - a.study.edge).map(x => [esc(x.plan.name), ...cells(x), G.LASTS[x.lasts], STATES[x.study.state]]).concat([['בלי אסטרטגיה', none], ['אסטרטגיה, לפני שהכללים שונו', before]].filter(([, x]) => x.n).map(([name, x]) => [name, ...cells(x), '–', '–'])))}`);
}
/** Draws every box by its own width. */
export function drawPlots(root, { list, plans, unit }) {
  const boxes = [...root.querySelectorAll('[data-plot]')];
  if (!boxes.length) return;
  const p = G.progress(list, unit), q = p.points, say = v => plain(v, unit), of = (k, zero) => [...(zero ? [0] : []), ...q.map(x => x[k])], head = i => (q[i - 1] ? `כניסה ${i}, ${q[i - 1].r.symbol}, ${dayLabel(new Date(q[i - 1].r.at).toLocaleDateString('sv'))}` : 'ההתחלה');
  const mine = { name: 'התוצאה שלך', color: COLORS[0] }, chance = { name: 'כניסה אקראית', dash: true };
  const last20 = { name: `${G.LATELY} הכניסות האחרונות`, color: COLORS[1] }, share = v => (Number.isFinite(v) ? Math.round(v) + '%' : '–');
  // The first entries make an average of one, two or three results, which jumps to the edge of the chart and says nothing. With enough entries the lines begin at the tenth.
  const warm = v => (p.n >= 2 * G.SURE ? v.map((x, i) => (i < G.SURE - 1 ? null : x)) : v);
  const draw = {
    trades: w => tradesChart({ width: w, unit, say, label: 'העסקאות לפי הסדר: תשואה מצטברת והתוצאה של כל עסקה',
      lines: [{ name: 'תשואה מצטברת', color: COLORS[0], values: of('sum') }, ...(p.managed ? [{ name: 'אותן כניסות, מכירה ביעד', color: COLORS[1], values: of('fixed') }] : []), { ...chance, values: of('random') }],
      trades: q.map(({ r, v }, i) => { const day = new Date(r.at).toLocaleDateString('sv'), plan = plans.find(x => x.id === r.idea?.id); return { id: r.id, v, day, head: `עסקה ${i + 1}, ${r.symbol}, ${dayLabel(day)}`, rows: [['התוצאה', say(v)], ['כיוון', r.side > 0 ? 'לונג' : 'שורט'], plan && ['אסטרטגיה', plan.name], Number.isFinite(r.out.at) && Number.isFinite(r.out.start) && ['הוחזקה', `${r.out.at - r.out.start + 1} ימי מסחר`]] }; }) }),
    avg: w => runChart({ from: 1, width: w, unit, say, head, label: 'תשואה ממוצעת מצטברת', zero: true, skip: 4, band: { lo: of('lo'), hi: of('hi') }, more: i => (q[i - 1].lo === null ? [] : [['הטווח הסביר', `${say(q[i - 1].lo)} עד ${say(q[i - 1].hi)}`]]), lines: [{ ...mine, values: warm(of('avg')) }, { ...chance, values: warm(of('randomAvg')) }] }),
    win: w => runChart({ from: 1, width: w, unit: 'pct', say: share, head, label: 'אחוז הצלחה לאורך הכניסות', bounds: [0, 100], lines: [{ name: 'מההתחלה', color: COLORS[0], values: warm(of('win').map(x => 100 * x)) }, ...(p.n > G.LATELY ? [{ ...last20, values: of('lately').map(x => (x === null ? null : 100 * x)) }] : []), ...(p.need === null ? [] : [{ name: 'נדרש כדי לא להפסיד', dash: true, values: q.map(() => 100 * p.need) }])] }),
    size: w => countChart({ width: w, foot: 38, bars: G.spread(list).map(b => ({ name: b.name, n: b.n, color: b.gain ? 'var(--gain-fill)' : 'var(--loss-fill)' })), label: 'גודל התוצאות', total: p.n }),
    plans: w => {
      const all = followed(plans, list).filter(x => colorOf(plans, x.plan)), top = all.slice(0, SHOWN), most = Math.max(...top.map(x => x.n));
      if (most < 2) return sub('הגרף מתחיל מהכניסה השנייה.');
      return runChart({ from: 0, width: w, unit: 'R', say: v => plain(v), head: i => (i ? `אחרי ${i === 1 ? 'כניסה אחת' : i + ' כניסות'}` : 'ההתחלה'), label: 'תשואה מצטברת של כל אסטרטגיה', lines: top.map(x => ({ name: x.plan.name, color: colorOf(plans, x.plan), values: Array.from({ length: most + 1 }, (_, i) => (i === 0 ? 0 : x.points[i - 1]?.sum ?? null)) })) }) + (all.length > SHOWN ? sub(`בגרף: ${SHOWN} האסטרטגיות עם הכי הרבה כניסות. בטבלה: כולן.`) : '');
    },
  };
  for (const b of boxes) if (b.clientWidth) b.innerHTML = draw[b.dataset.plot](b.clientWidth);
}

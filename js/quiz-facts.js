// What the site already knows about some of the questions of the financial questionnaire: income, card charges and the portfolio.
// Pure, and only reads. It is shown beside an answer after it was given, and never fills one in. Not enough months, a category
// that is not clear, or a price that is missing: there is no fact, and never a 0 in its place.
import { BudgetEngine as B } from './budget-engine.js';
import * as N from './income.js';

export const LEAST = 3, YEAR = 12, LONG = 24;
/** The upper ends of the first four answers, as they are written in the questions. */
export const ENDS = { q22: [10, 15, 20, 25], q24: [5, 8, 12, 15], q25: [8, 12, 15, 20], q26: [15, 20, 30, 40], q41: [0, 5, 10, 20] };
const NAMES = { q22: /^(רכב|תחבורה|נסיעות|דלק)/, q24: /ביטוח/, q25: /^(חשבונות|חשמל|מים|ארנונה|תקשורת)/, q26: /סופר|אוכל|מכולת|מזון/ };
const BROAD = /^(VOO|SPY|IVV|SPLG|VTI|ITOT|SCHB|VT|ACWI|URTH|VEA|IEFA|EFA|VXUS|CSPX|VUAA|VUSA|SXR8|SPYL|VWRA|VWCE|IWDA|SWDA)(\.|$)/i, BROAD_NAME = /S&P ?500|MSCI (WORLD|ACWI)|ALL.?WORLD|TOTAL (STOCK|WORLD)|ת.?א.?125/i, TILTED = /SHORT|LEVER|ULTRA|INVERSE|[23]X|חסר|ממונ|פי [23]|SECTOR|GROWTH|VALUE/i;

const total = list => list.reduce((a, b) => a + b, 0), mean = list => total(list) / list.length;
export const percent = v => (v > 0 && v < 1 ? 'פחות מאחוז אחד' : Math.round(v) === 1 ? 'אחוז אחד' : `${Math.round(v)} אחוז`);
const step = (ends, v) => ['p0', 'p1', 'p2', 'p3', 'p4'][ends.filter(e => v > e).length];

/** Months that ended and whose statements all came, up to the one before `today`. */
export function fullMonths(budget, today) {
  const cov = B.coverage(budget, today);
  return cov.months.filter(k => k < today.slice(0, 7) && cov.cards.some(c => c.cells[k]?.state === 'final') && cov.cards.every(c => ['final', 'before'].includes(c.cells[k]?.state)));
}

/** { budget, incomes, holdings } → { question: { opt, say, card, months } }. q45 has no opt: { pct, month, say }. */
export function factsOf({ budget: rawBudget, incomes: rawIncomes, holdings = [] }, today) {
  const out = {}, budget = B.normalize(rawBudget || null), income = N.normalize(rawIncomes), now = today.slice(0, 7);
  const sumOf = k => N.monthOf(income, k).total, known = N.monthsOf(income).filter(k => k < now && sumOf(k) > 0).slice(-36), year = known.filter(k => k >= N.shift(now, -YEAR));

  if (year.length >= LEAST) {
    const sums = year.map(sumOf), avg = mean(sums), off = Math.sqrt(mean(sums.map(v => (v - avg) ** 2))) / avg * 100;
    out.q14 = { opt: off <= 5 ? 'same' : off <= 20 ? 'little' : 'much', say: `ההכנסה זזה בממוצע ב־${percent(off)} מחודש לחודש`, months: year.length };
    const by = income.sources.map(s => total(year.map(k => income.months[k][s.id] || 0))).filter(v => v > 0), top = Math.max(...by) / total(by) * 100;
    out.q15 = { opt: by.length === 1 ? 'one' : top > 80 ? 'm80' : top >= 50 ? 'm50' : 'even', say: by.length === 1 ? 'מקור הכנסה אחד' : `${by.length} מקורות, והעיקרי הוא ${percent(top)}`, months: year.length };
  }

  // What needs both sides: the income of a month, and all of its card statements.
  const full = new Set(fullMonths(budget, today)), both = known.filter(k => full.has(k)), last = both.filter(k => k >= N.shift(now, -YEAR));
  const rows = k => (budget.months[k]?.rows || []).filter(r => r.share !== 0), spent = k => total(rows(k).map(B.mine));
  if (last.length >= LEAST) {
    const came = total(last.map(sumOf)), all = last.flatMap(rows), C = B.catalog(budget), size = list => total(list.map(r => Math.abs(B.mine(r)))), more = { card: true, months: last.length };
    // A category is known only when nearly everything has one.
    if (size(all.filter(r => !r.cat)) <= 0.1 * size(all)) for (const [id, name] of Object.entries(NAMES)) {
      const v = total(all.filter(r => name.test(C.name(r.cat)) || name.test(C.subName(r.cat, r.sub))).map(B.mine));
      if (v > 0) out[id] = { opt: step(ENDS[id], 100 * v / came), say: percent(100 * v / came), ...more };
    }
    const past = last.filter(k => spent(k) > sumOf(k)).length;
    out.q33 = { opt: !past ? 'none' : past <= 2 && past / last.length <= 0.2 ? 'two' : past / last.length <= 0.5 ? 'third' : 'most', say: past ? `ב־${past} מתוך ${last.length} חודשים החיובים עברו את ההכנסה` : `באף חודש מתוך ${last.length} החיובים לא עברו את ההכנסה`, ...more };
    const open = total(B.installments(rows(last.at(-1))).filter(x => x.left > 0).map(x => B.mine(x.row))), part = 100 * open / (came / last.length);
    out.q41 = { opt: step(ENDS.q41, part), say: open ? percent(part) : 'אין תשלומים פתוחים', ...more };
    const big = last.flatMap(k => rows(k).filter(r => r.need === 'מותרות' && B.mine(r) > 0).map(r => ({ part: B.mine(r) / sumOf(k), k }))).sort((a, b) => b.part - a.part || (a.k < b.k ? 1 : -1)).map(x => ({ ...x, pct: Math.round(100 * x.part) }))[0];
    if (big?.pct) out.q45 = { pct: big.pct, month: B.monthName(big.k).split(' ')[0], say: `ב${B.monthName(big.k).split(' ')[0]} הייתה קנייה אחת של ${percent(big.pct)} מההכנסה של אותו חודש`, ...more };
  }
  if (both.length >= LONG) {
    const half = Math.floor(both.length / 2), grew = f => 100 * (mean(both.slice(-half).map(f)) / mean(both.slice(0, half).map(f)) - 1), up = grew(sumOf), out2 = grew(spent), word = v => (Math.abs(v) < 1 ? 'כמעט לא השתנו' : `${v > 0 ? 'עלו' : 'ירדו'} ב־${percent(Math.abs(v))}`);
    if (Number.isFinite(up) && Number.isFinite(out2)) out.q16 = { opt: out2 > up + 2 ? 'spend' : up <= 2 ? 'flat' : out2 < up - 2 ? 'up' : 'both', say: `ההכנסות ${word(up)}, והחיובים ${word(out2)}`, card: true, months: both.length };
  }

  // The largest holding. A fund that is not known as a broad one is neither spread nor concentrated here: nothing is said.
  const top = holdings.length && holdings.every(h => Number.isFinite(h.weight)) ? [...holdings].sort((a, b) => b.weight - a.weight)[0] : null;
  if (top) {
    const say = `ההשקעה הגדולה היא ${percent(top.weight)} מהתיק`, broad = !['stock', 'crypto'].includes(top.kind) && !TILTED.test(top.name || '') && (BROAD.test(top.symbol) || BROAD_NAME.test(top.name || ''));
    if (broad) out.q73 = { opt: 'index', say: 'ההשקעה הגדולה היא קרן מדד רחבה' };
    else if (top.kind === 'stock' || top.kind === 'crypto' || top.market === 'CRYPTO') out.q73 = { opt: ['p0', 'p1', 'p2', 'p3'][[10, 25, 50].filter(e => top.weight > e).length], say };
  }
  return out;
}
/** The mean monthly income of the last months, in agorot, or null. For the sums beside the answers of q45. */
export function incomeNow(rawIncomes, today) { const a = N.average(N.normalize(rawIncomes), today.slice(0, 7), 3); return a && a.cents > 0 ? a.cents : null; }

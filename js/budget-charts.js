// The budget's charts: the charges as typed records for chart-data.js, and the board that is ready before anything is
// changed. Pure, no page. Amounts are the user's own part of each charge, in hundredths of the currency shown.
import { BudgetEngine as B } from './budget-engine.js';

const NOCAT = 'ללא קטגוריה', DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DOM = Array.from({ length: 31 }, (_, i) => String(i + 1));
/** The periods to choose from. */
export const budgetRanges = months => [['all', 'כל החודשים'], ...[3, 6, 12].filter(n => months.length > n).map(n => ['m' + n, n + ' החודשים האחרונים']), ...[...new Set(months.map(k => k.slice(0, 4)))].reverse().map(y => ['y' + y, y])];
const within = (months, range) => { const n = /^m(\d+)$/.exec(range || ''), y = /^y(\d{4})$/.exec(range || ''); return n ? months.slice(-n[1]) : y ? months.filter(k => k.startsWith(y[1])) : months; };

/** The months a choice covers, in words: from which to which, and how many there really are. */
export function periodText(months, range = 'all') {
  const l = within(months, range);
  return !l.length ? 'אין חודשים בתקופה' : l.length === 1 ? B.monthName(l[0]) : `${B.monthName(l[0])} עד ${B.monthName(l.at(-1))} · ${l.length} חודשים`;
}

const TONES = [1, 2, 3, 4, 5, 6, 8, 9];   // without the seventh: a grey, as what has no colour of its own
/** The colour of each category, the same in every chart, month and card. s: the whole budget. The first to appear chooses first (in the
 * same month, the larger), so a new month never changes the colour of what is already there. After eight, the rest are grey. */
export function catTones(s) {
  const C = B.catalog(s), order = [], out = { [NOCAT]: 0, 'כל השאר': 0 };
  for (const k of Object.keys(s.months).sort()) {
    const sums = new Map();
    for (const r of s.months[k].rows) if (r.cat && r.share !== 0 && C.name(r.cat)) sums.set(r.cat, (sums.get(r.cat) || 0) + B.mine(r));
    order.push(...[...sums].filter(([id]) => !order.includes(id)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id]) => id));
  }
  order.forEach((id, i) => { out[C.name(id)] = TONES[i] ?? 0; });
  return out;
}

/** s: the budget (already of one card, if one is chosen). shown: { cur, rate }. range: a key of budgetRanges. last: the newest
 * month of the comparison between months. tones: the colours of the categories (catTones). whole: every card is counted, so the user's ceiling for a month applies. */
export function budgetDatasets(s, { shown = { cur: 'ILS', rate: 1 }, range = 'all', last = '', whole = true, tones = null } = {}) {
  const C = B.catalog(s), all = Object.keys(s.months).sort(), months = within(all, range), unit = shown.cur, in_ = v => v / shown.rate;
  const near = (last && months.includes(last) ? months.slice(0, months.indexOf(last) + 1) : months).slice(-3);
  const cardName = Object.fromEntries(B.cardList(s).map(c => [c.card, s.cardNames?.[c.card] || (c.issuer ? c.issuer + ' ' : '') + c.card]));
  const money = label => ({ label, type: 'num', unit, plain: true });
  const rows = [], shops = new Map(), cats = new Map();
  for (const k of months) for (const r of s.months[k].rows) {
    if (r.share === 0) continue;
    // An instalment keeps the date it was bought on, long before: it belongs to the month, not to a day of it.
    const date = r.date?.slice(0, 7) === k ? r.date : null, cents = B.mine(r), cat = (r.cat && C.name(r.cat)) || NOCAT;
    rows.push({ id: 'c' + rows.length, label: r.name, date, month: k + '-01', name: r.name, amount: in_(cents), cat, sub: (r.sub && C.subName(r.cat, r.sub)) || 'בלי תת קטגוריה', card: cardName[r.card] || r.card || '–',
      need: r.need || 'לא סומן', type: r.type || 'לא סומן', standing: r.standing ? 'הוראת קבע' : 'רכישה', weekday: date ? DAYS[new Date(date + 'T00:00:00Z').getUTCDay()] : null, dom: date ? String(+date.slice(8)) : null,
      recent: near.includes(k) ? B.monthName(k) : null, ...Object.fromEntries((s.dims || []).map(d => ['tag:' + d.id, d.values.find(v => v.id === r.tags?.[d.id])?.name || 'ללא'])) });
    const key = B.shop(r.name), shop = shops.get(key) || { id: 's' + shops.size, name: r.name, label: r.name, cat, n: 0, total: 0 };
    shop.n++; shop.total += in_(cents); shop.cat = cat; shops.set(key, shop);
    const id = r.cat || '', c = cats.get(id) || { id, name: cat, by: {} };
    c.by[k] = (c.by[k] || 0) + cents; cats.set(id, c);
  }
  for (const x of shops.values()) x.avg = x.total / x.n;
  const catRows = [];
  for (const c of cats.values()) for (const k of months) {
    const target = s.targets?.[c.id] > 0 ? s.targets[c.id] : null, v = c.by[k] || 0;
    catRows.push({ id: 'k' + catRows.length, label: c.name, month: k + '-01', cat: c.name, total: in_(v), target: target === null ? null : in_(target), diff: target === null ? null : in_(v - target), goal: target === null ? 'בלי יעד' : 'עם יעד' });
  }
  return {
    charges: { label: 'חיובים', key: 'charges', rows, limits: whole && B.ceiling(s.settings) ? [{ x: 'month', grain: 'month', field: 'amount', label: 'התקרה שהגדרת לחודש', value: in_(s.settings.high * 100) }] : [], fields: {
      date: { label: 'תאריך הקנייה', type: 'date' }, name: { label: 'בית עסק', type: 'cat' }, amount: money('סכום'), cat: { label: 'קטגוריה', type: 'cat', tones }, sub: { label: 'תת קטגוריה', type: 'cat' }, card: { label: 'כרטיס', type: 'cat' }, need: { label: 'צורך או מותרות', type: 'cat' }, type: { label: 'שוטף או חד״פ', type: 'cat' },
      month: { label: 'חודש', type: 'date', grain: 'month' }, standing: { label: 'הוראת קבע או רכישה', type: 'cat' }, weekday: { label: 'יום בשבוע', type: 'cat', order: DAYS, only: true }, dom: { label: 'יום בחודש', type: 'cat', order: DOM, only: true },
      recent: { label: 'שלושת החודשים האחרונים', type: 'cat', order: near.map(k => B.monthName(k)).reverse(), only: true }, ...Object.fromEntries((s.dims || []).map(d => ['tag:' + d.id, { label: d.name, type: 'cat' }])) } },
    shops: { label: 'בתי עסק', key: 'shops', rows: [...shops.values()], fields: { name: { label: 'בית עסק', type: 'cat' }, cat: { label: 'קטגוריה', type: 'cat', tones }, n: { label: 'מספר חיובים', type: 'num', unit: 'count', plain: true }, avg: money('ממוצע לחיוב'), total: money('סך הכול') } },
    cats: { label: 'קטגוריות לפי חודש', key: 'cats', rows: catRows, fields: { month: { label: 'חודש', type: 'date', grain: 'month' }, cat: { label: 'קטגוריה', type: 'cat', tones }, total: money('הוצאה בחודש'), target: money('יעד לחודש'), diff: { label: 'מעל היעד', type: 'num', unit, plain: true }, goal: { label: 'יעד', type: 'cat' } } },
  };
}

const sum = [{ field: 'amount', agg: 'sum' }], byMonth = { dataset: 'charges', x: 'month', grain: 'month', metrics: sum };
/** Charts that also stand at the top of other screens of the budget. */
export const PACE = { title: 'הקצב מול החודשים הקודמים', dataset: 'charges', x: 'dom', group: 'recent', metrics: [{ field: 'amount', agg: 'cum' }], type: 'line' };
export const SPLIT = { title: 'חלוקה לפי קטגוריה', dataset: 'charges', x: 'cat', metrics: sum, type: 'donut' };
export const STACK = { title: 'הוצאה לפי חודש וקטגוריה', ...byMonth, group: 'cat', type: 'stacked', refs: true };

/** The board as it is before the user changes anything. goals: some category has a target. */
export function budgetBoard(goals = false) {
  let n = 0; // fixed ids, as in the investments' ready board
  const w = (cfg, size = 'm') => ({ id: 'ready-' + (++n), size, cfg });
  return { id: 'b-budget', name: 'גרפים', range: 'all', widgets: [
    w({ title: 'הוצאה לפי חודש', ...byMonth, type: 'bar', refs: true }), w(SPLIT), w(PACE),
    w(STACK, 'l'),
    w({ title: 'צורך מול מותרות', ...byMonth, group: 'need', type: 'line' }), w({ title: 'הוצאה לפי יום בשבוע', dataset: 'charges', x: 'weekday', metrics: sum, type: 'bar' }), w({ title: 'הוצאה לפי שבוע', dataset: 'charges', x: 'date', grain: 'week', metrics: sum, type: 'area' }),
    w({ title: 'כל חיוב לפי תאריך וסכום', dataset: 'charges', x: 'date', metrics: sum, type: 'scatter' }, 'l'),
    w({ title: 'בתי עסק: כמה פעמים וכמה בכל פעם', dataset: 'shops', metrics: [{ field: 'n', agg: 'sum' }, { field: 'avg', agg: 'avg' }], type: 'scatter' }), w({ title: 'בתי העסק הגדולים', dataset: 'shops', x: 'name', metrics: [{ field: 'total', agg: 'sum' }], type: 'bar' }),
    ...(goals ? [w({ title: 'ממוצע לחודש מול היעד', dataset: 'cats', x: 'cat', metrics: [{ field: 'total', agg: 'avg' }, { field: 'target', agg: 'avg' }], filters: [{ field: 'goal', value: 'עם יעד' }], type: 'bar' }, 'l')] : []),
    w({ title: 'קטגוריה מול חודש', ...byMonth, group: 'cat', type: 'heatmap' }, 'l'),
  ] };
}

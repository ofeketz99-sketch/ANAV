// The budget in Excel, as in the old site (98-budget.js): a summary sheet, and a sheet of charges for each month. Always in
// shekels, as they were charged. Charges that are not counted are left out.
import { BudgetEngine as B } from './budget-engine.js';
import { monthsOf, monthOf, nameOf } from './income.js';
import { workbookParts, zipBytes } from './xlsx.js';

const N = cents => ({ n: cents / 100 });
export function budgetSheets(s, incomes = null) {
  const keys = Object.keys(s.months).sort(), C = B.catalog(s), counted = k => s.months[k].rows.filter(r => r.share !== 0), cards = B.cardList(s);
  const cardName = card => { const x = cards.find(c => c.card === card); return s.cardNames?.[card] || (x?.issuer ? x.issuer + ' ' : '') + card; };
  const tag = (d, r) => d.values.find(v => v.id === r.tags?.[d.id])?.name || '';
  const note = r => [r.inst ? `תשלום ${r.inst.n} מתוך ${r.inst.of}` : '', r.origCur && r.origCur !== '₪' && r.orig !== null ? `${r.orig} ${r.origCur}` : '', r.share === 0.5 ? `חצי מתוך ${(r.cents / 100).toFixed(2)}` : ''].filter(Boolean).join(', ');
  const S = keys.map(k => B.summary(s.months[k].rows, s.settings)), line = (name, f) => [name, ...S.map(f)];
  const split = (name, list, of) => { // one more part of the summary: the same months, by another division
    const by = keys.map(k => { const o = {}; for (const r of counted(k)) { const v = of(r); o[v] = (o[v] || 0) + B.mine(r); } return o; });
    return [[], [name], ...list.map(([id, l]) => [l, ...by.map(o => (o[id] ? N(o[id]) : ''))])];
  };
  // The incomes, a column for each source; a month or a source that was not written stays empty.
  const paid = incomes ? monthsOf(incomes) : [], income = paid.length ? [{ name: 'הכנסות', table: true, rows: [['חודש', ...incomes.sources.map(x => nameOf(incomes, x)), 'סה״כ הכנסה'], ...paid.map(k => [B.monthName(k), ...incomes.sources.map(x => (x.id in incomes.months[k] ? N(incomes.months[k][x.id]) : '')), N(monthOf(incomes, k).total)])] }] : [];
  return [
    { name: 'סיכום', table: true, rows: [['מדד', ...keys.map(B.monthName)], line('סה״כ חיובים', t => N(t.total)), line('מותרות', t => N(t.need['מותרות'] || 0)), line('חד״פ', t => N(t.type['חדפ'] || 0)), line('שוטף', t => N(t.type['שוטף'] || 0)),
      line('הוצאות קטנות', t => N(t.small)), line('הוצאות קטנות, מתוך החיובים', t => (t.smallPct === null ? '' : { p: t.smallPct / 100 })),
      ...split('קטגוריה', [...C.list.map(c => [c.id, c.name]), ['', 'ללא קטגוריה']], r => (C.get(r.cat) ? r.cat : '')),
      ...s.dims.flatMap(d => split(d.name, [...d.values.map(v => [v.id, v.name]), ['', 'בלי ' + d.name]], r => (tag(d, r) ? r.tags[d.id] : ''))),
      ...(cards.length > 1 ? split('כרטיס', cards.map(c => [c.card, cardName(c.card)]), r => r.card) : [])] },
    ...income,
    ...keys.map(k => ({ name: B.monthName(k), table: true, rows: [['תאריך', 'בית עסק', 'סכום בשקלים', 'שוטף או חד״פ', 'צורך או מותרות', 'קטגוריה', 'תת קטגוריה', 'הערה', 'כרטיס', ...s.dims.map(d => d.name)],
      ...counted(k).sort((a, b) => B.mine(b) - B.mine(a)).map(r => [{ d: r.date }, r.name, N(B.mine(r)), r.type, r.need, r.cat ? C.name(r.cat) : '', r.sub ? C.subName(r.cat, r.sub) : '', note(r), cardName(r.card), ...s.dims.map(d => tag(d, r))])] })),
  ];
}
export const budgetXlsx = (s, incomes) => new Blob([zipBytes(workbookParts(budgetSheets(s, incomes)))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

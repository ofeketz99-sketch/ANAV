// Locks (ANAV-OLD 32-goal-solving.js), in its own saved keys: goalPlans (the goal is locked, and which value is solved
// for it), goalPinned (values held still) and goalManuals (what each value was before it was solved). No DOM.
import { futureValue } from './finance.js';
import { clamp } from './slider-scale.js';

export const GOAL_CALCS = ['savings', 'index'];
export const SOLVE_CHOICES = [['monthly', 'הפקדה חודשית'], ['years', 'משך הזמן'], ['initial', 'סכום התחלתי'], ['rate', 'תשואה שנתית']];
const SOLVABLE = SOLVE_CHOICES.map(([id]) => id);

export function planOf(store, tab) {
  const p = store.goalPlans?.[tab];
  return { locked: GOAL_CALCS.includes(tab) && p?.locked === true, solve: SOLVABLE.includes(p?.solve) ? p.solve : 'monthly' };
}
export function pinnedOf(store, tab) {
  const p = store.goalPinned?.[tab];
  return GOAL_CALCS.includes(tab) && Array.isArray(p) ? p.filter(id => id !== 'goal') : [];
}
// This site's first goal lock had its own key (goalLocks); it becomes the old site's plan.
export function adoptGoalLocks(store) {
  if (!store.goalLocks) return store;
  const { goalLocks, ...out } = store;
  out.goalPlans = { ...out.goalPlans };
  for (const tab of GOAL_CALCS) if (goalLocks[tab]) out.goalPlans[tab] = { solve: 'monthly', ...out.goalPlans[tab], locked: true };
  return out;
}

export function yearLabel(years) {
  const n = Math.round(years * 12), y = Math.floor(n / 12), m = n % 12;
  return [y && (y === 1 ? 'שנה אחת' : y + ' שנים'), m && (m === 1 ? 'חודש אחד' : m + ' חודשים')].filter(Boolean).join(m === 1 ? ' ו' : ' ו־') || '0 חודשים';
}

/**
 * The value that makes the savings reach the goal, by the same futureValue as the chart (planned deposits and fees included).
 * Returns { field, value, reached, message }; field is '' when every value is pinned.
 */
export function solveGoal({ fields, values, solve, pinned = [], events = [], fee = 0, sign = '₪' }) {
  const amount = v => sign + Math.round(v).toLocaleString('he-IL');
  const goal = values.goal;
  const valueAt = patch => { const s = { ...values, ...patch }; return futureValue(s, s.rate, fee, events).value; };
  const field = pinned.includes(solve) ? SOLVABLE.find(id => !pinned.includes(id)) || '' : solve;
  if (!field) {
    const gap = goal - valueAt({}), reached = gap <= 0.51;
    return { field, value: null, reached, message: reached ? 'כל הערכים נעולים והיעד מושג.' : `כל הערכים נעולים. חסרים ${amount(gap)} ליעד: שחררו לפחות מנעול אחד.` };
  }
  const [, , min, max] = fields.find(f => f[0] === field);
  let value = values[field], note = '';
  if (field === 'monthly' || field === 'initial') {
    const base = valueAt({ [field]: 0 }), slope = valueAt({ [field]: 1 }) - base;
    if (slope <= 1e-8) { value = min; note = 'שינוי מתוכנן מחליף את ההפקדה כבר מהחודש הראשון, ולכן היא לא משפיעה על היעד.'; }
    else {
      const needed = (goal - base) / slope;
      value = clamp(Math.ceil(Math.max(0, needed) * 100 - 1e-7) / 100, min, max);
      if (needed > max + 0.001) note = 'נדרש סכום מעל המקסימום.';
      else if (needed < min - 0.001) note = 'היעד מושג כבר בערך המינימלי.';
    }
  } else if (field === 'years') {
    const months = futureValue({ ...values, years: max }, values.rate, fee, events).monthlySeries;
    const first = months.findIndex((v, i) => i >= Math.round(min * 12) && v + 0.5 >= goal);
    value = first < 0 ? max : Math.max(min, first / 12);
    if (first < 0) note = `לא ניתן להגיע ליעד גם ב־${max} שנה.`;
  } else {
    if (valueAt({ rate: min }) >= goal - 0.5) { value = min; note = 'היעד מושג גם בתשואה המינימלית.'; }
    else if (valueAt({ rate: max }) < goal - 0.5) { value = max; note = 'נדרשת תשואה מעל המקסימום.'; }
    else {
      let lo = min, hi = max;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (valueAt({ rate: mid }) >= goal) hi = mid; else lo = mid; }
      value = clamp(Math.ceil(hi * 100 - 1e-9) / 100, min, max);
    }
  }
  value = Number(value.toFixed(10));
  const gap = goal - valueAt({ [field]: value }), reached = gap <= 0.51;
  const shown = field === 'years' ? yearLabel(value) : field === 'rate' ? value + '%' : amount(value) + (field === 'monthly' ? ' בחודש' : ' בהתחלה');
  return { field, value, reached, message: reached ? note || `היעד מושג עם ${shown}.` : `לא מגיעים ליעד, חסרים ${amount(gap)}. ${note}`.trim() };
}

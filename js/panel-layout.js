// The cards of a screen in the order the user chose, and those that were put away. Only the place on the page changes (CSS order
// and a class), so whatever draws a card does not know about it. Kept in store.layouts: { screen: { order, off } }.
import { arrangeWindow, layoutOf, picture } from './home-layout.js';

/** screen → [its box, its name, the cards: id of the element, name, what its sketch shows, 'half' for one that shares a row with a half beside it on a wide screen]. */
export const SCREENS = {
  'portfolio/log': ['logCard', 'יומן פעולות', [['logKpis', 'סיכום', 'kpis'], ['logCard', 'עסקאות, פעולות וכסף', 'table']]],
  'portfolio/holdings': ['holdCard', 'תמונת מצב נוכחית', [['portKpis', 'סיכום התיק', 'kpis'], ['holdCard', 'אחזקות', 'table', 'half'], ['planCard', 'תוכנית מול ביצוע', 'bars', 'half'], ['riskCard', 'סיכון פתוח', 'table']]],
  'budgets/month': ['budMonthTable', 'החודש', [['budSummary', 'סיכום החודש', 'kpis'], ['budGoals', 'יעדים לחודש', 'bars'], ['budMonthCharts', 'גרפים', 'bars'], ['budMonthTable', 'החיובים', 'table']]],
  'budgets/months': ['budMonthsCard', 'מגמות', [['budFindings', 'מסקנות', 'list', 'half'], ['budMonthsCharts', 'גרף החודשים', 'bars', 'half'], ['budMonthsCard', 'קטגוריות לפי חודש', 'table'], ['budCmp', 'השוואה בין חודשים', 'table', 'half'], ['budShops', 'בתי העסק הגדולים', 'table', 'half'], ['budSizes', 'לפי גודל חיוב', 'table', 'half'], ['budDays', 'לפי יום בשבוע', 'table', 'half']]],
  'budgets/fixed': ['budStandingCard', 'התחייבויות', [['budStandingCard', 'הוראות קבע ומינויים', 'table'], ['budRepeatsCard', 'חוזרים כל חודש', 'table'], ['budInstCard', 'תשלומים', 'table']]],
};
const idsOf = key => SCREENS[key][2].map(c => c[0]);
/** The cards that take a whole row: those that are not a half, and a half with no half after it to share the row. */
export function wholeRows(key, { order, off }) {
  const on = order.filter(id => !off.includes(id)), half = id => SCREENS[key][2].find(c => c[0] === id)[3] === 'half', whole = new Set();
  for (let i = 0; i < on.length; i++) { if (half(on[i]) && on[i + 1] && half(on[i + 1])) i++; else whole.add(on[i]); }
  return whole;
}

export function applyLayouts(saved) {
  for (const key of Object.keys(SCREENS)) {
    const { order, off } = layoutOf(saved?.[key], idsOf(key)), whole = wholeRows(key, { order, off });
    document.getElementById(idsOf(key)[0]).parentElement.classList.toggle('is-usual', !off.length && order.join() === idsOf(key).join());
    order.forEach((id, i) => { const el = document.getElementById(id); el.style.order = i + 1; el.classList.toggle('is-put-away', off.includes(id)); el.classList.toggle('is-whole', whole.has(id)); });
  }
}
/** get() → store.layouts, set(next) keeps and applies it. */
export function arrangeScreen(key, { get, set }) {
  const [, title, cards] = SCREENS[key], of = id => cards.find(c => c[0] === id), ids = idsOf(key);
  arrangeWindow({
    title: 'סידור המסך: ' + title, read: () => layoutOf(get()?.[key], ids), name: id => of(id)[1], sketch: id => picture(of(id)[2]), original: { order: ids, off: [] },
    place: now => { const whole = wholeRows(key, now); return now.order.filter(id => !now.off.includes(id)).map(id => ({ id, cls: whole.has(id) ? 'is-wide' : '' })); },
    keep: now => set({ ...get(), [key]: now }),
  });
}

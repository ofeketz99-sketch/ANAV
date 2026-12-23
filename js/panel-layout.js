// The cards of a screen in the order the user chose, and those that were put away. Only the place on the page changes (CSS order
// and a class), so whatever draws a card does not know about it. Kept in store.layouts: { screen: { order, off } }.
import { arrangeWindow, layoutOf, picture } from './home-layout.js';

/** screen → [its box, its name, the cards: id of the element, name, what its sketch shows, 'half' for one that shares a row on a wide screen]. */
export const SCREENS = {
  'portfolio/log': ['logCard', 'יומן פעולות', [['logKpis', 'סיכום', 'kpis'], ['logCard', 'עסקאות, פעולות וכסף', 'table']]],
  'portfolio/holdings': ['holdCard', 'תמונת מצב נוכחית', [['portKpis', 'סיכום התיק', 'kpis'], ['holdCard', 'אחזקות', 'table', 'half'], ['riskCard', 'סיכון פתוח', 'table', 'half']]],
  'budgets/month': ['budMonthTable', 'החודש', [['budSummary', 'סיכום החודש', 'kpis'], ['budGoals', 'יעדים לחודש', 'bars'], ['budMonthCharts', 'גרפים', 'bars'], ['budMonthTable', 'החיובים', 'table']]],
  'budgets/months': ['budMonthsCard', 'מגמות', [['budFindings', 'מסקנות', 'list'], ['budMonthsCharts', 'גרף החודשים', 'bars'], ['budMonthsCard', 'קטגוריות לפי חודש', 'table'], ['budCmp', 'השוואה בין חודשים', 'table'], ['budShops', 'בתי העסק הגדולים', 'table'], ['budSizes', 'לפי גודל חיוב', 'table', 'half'], ['budDays', 'לפי יום בשבוע', 'table', 'half']]],
  'budgets/fixed': ['budStandingCard', 'התחייבויות', [['budStandingCard', 'הוראות קבע ומינויים', 'table'], ['budRepeatsCard', 'חוזרים כל חודש', 'table'], ['budInstCard', 'תשלומים', 'table']]],
};
const idsOf = key => SCREENS[key][2].map(c => c[0]);

export function applyLayouts(saved) {
  for (const key of Object.keys(SCREENS)) {
    const { order, off } = layoutOf(saved?.[key], idsOf(key)), halves = SCREENS[key][2].filter(c => c[3] === 'half' && !off.includes(c[0]));
    order.forEach((id, i) => { const el = document.getElementById(id); el.style.order = i + 1; el.classList.toggle('is-put-away', off.includes(id)); });
    // One that is left without its neighbour takes the row.
    document.getElementById(SCREENS[key][0]).parentElement.toggleAttribute('data-lone', halves.length === 1);
  }
}
/** get() → store.layouts, set(next) keeps and applies it. */
export function arrangeScreen(key, { get, set }) {
  const [, title, cards] = SCREENS[key], of = id => cards.find(c => c[0] === id), ids = idsOf(key);
  arrangeWindow({
    title: 'סידור המסך: ' + title, read: () => layoutOf(get()?.[key], ids), name: id => of(id)[1], sketch: id => picture(of(id)[2]), original: { order: ids, off: [] },
    place: now => { const on = now.order.filter(id => !now.off.includes(id)), half = on.filter(id => of(id)[3]).length === 2; return on.map(id => ({ id, cls: half && of(id)[3] ? '' : 'is-wide' })); },
    keep: now => set({ ...get(), [key]: now }),
  });
}

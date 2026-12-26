// The site on a phone: a bar of five areas at the bottom, under the thumb, in place of the menu; the name of the area and the search
// at the top; and two short lists, the calculators and "more". The screens themselves are the same ones. Looks: "On a phone" in app.css.
import { icon } from './icons.js';

const $ = id => document.getElementById(id);
const HOME_OF = { home: '#home', invest: '#portfolio', spend: '#budgets', calc: '#calcs', more: '#more' };
const NAMES = { home: 'בית', portfolio: 'השקעות', budgets: 'הוצאות' };
/** The area of the bar that a screen is in. view: the name of the open view; list: which list, when it is one. */
export const areaOf = (view, list = '') => ({ home: 'home', portfolio: 'invest', budgets: 'spend', calc: 'calc', growth: 'calc', list })[view] || 'more';
/** Where the arrow at the top goes back to: from a calculator to their list, from the other screens to "more". */
export const backOf = view => ({ calc: '#calcs', growth: '#calcs', quiz: '#more', training: '#more', calendar: '#more' })[view] || '';
/** The name at the top: of the area where tabs name the screen, else of the screen. */
export const nameOf = view => NAMES[view] || '';

/** go(hash) opens a screen; calcs(): [{ hash, title, icon }]; more(): [{ title, icon, hash or run, due }]; add(): the window of a new action. */
export function createPhone({ go, calcs, more, add, canBack = () => false, stepBack = () => false }) {
  const nav = $('phoneNav'), body = $('listBody'), fab = $('phoneAdd'), back = $('phoneBack');
  let items = [], backTo = '';
  nav.addEventListener('click', e => {
    const b = e.target.closest('[data-go-area]');
    if (!b) return;
    const to = HOME_OF[b.dataset.goArea];
    // A press on the area that is open goes up to its start; the list of an area is its start.
    if (b.hasAttribute('aria-current') && to !== HOME_OF.calc && to !== HOME_OF.more) scrollTo({ top: 0, behavior: 'smooth' });
    else go(to);
  });
  body.addEventListener('click', e => {
    const b = e.target.closest('[data-at]'), it = b && items[b.dataset.at];
    if (it) it.hash ? go(it.hash) : it.run();
  });
  back.addEventListener('click', () => (stepBack() ? 0 : go(backTo)));
  fab.addEventListener('click', add);
  return {
    /** Draws one of the two lists. */
    list(kind) {
      items = kind === 'calcs' ? calcs() : more();
      $('listTitle').textContent = kind === 'calcs' ? 'מחשבונים' : 'עוד';
      body.innerHTML = items.map((it, i) => `<button type="button" class="phone-row" data-at="${i}"><i class="ico">${icon(it.icon)}</i><span>${it.title}</span>${it.due ? '<em>כדאי לגבות</em>' : ''}<i class="go">${icon('chevron-left')}</i></button>`).join('');
    },
    /** The bar, the arrow and the round button follow the open screen. */
    sync(view, sub) {
      const now = areaOf(view, sub === 'calcs' ? 'calc' : 'more'), all = [...nav.querySelectorAll('[data-go-area]')];
      all.forEach(b => (b.dataset.goArea === now ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
      nav.style.setProperty('--at', all.findIndex(b => b.dataset.goArea === now));
      backTo = backOf(view);
      // The way back is always at the top, as the phone's own buttons may be out of sight (full-screen.js); only the home has none.
      back.hidden = view === 'home' || !(backTo || canBack());
      fab.hidden = !(view === 'portfolio' && ['log', 'holdings'].includes(sub));
      // The chosen tab is brought into sight, along its own row only.
      const tab = document.querySelector('.main > :not([hidden]) .area-tabs [aria-selected="true"]'), row = tab?.parentElement;
      if (row && row.scrollWidth > row.clientWidth) {
        const a = tab.getBoundingClientRect(), b = row.getBoundingClientRect();
        row.scrollBy({ left: a.left + a.width / 2 - b.left - b.width / 2, behavior: 'smooth' });
      }
    },
  };
}

// The site on a phone: a bar of areas at the bottom, under the thumb, in place of the menu. The short site has four and a menu behind the
// three dots at the top; the full one has five, and two short lists, the calculators and "more". The screens themselves are the same ones. Looks: "On a phone" in app.css.
import { icon } from './icons.js';
import { isLite } from './lite.js';

const $ = id => document.getElementById(id);
const HOME_OF = { home: '#home', invest: '#portfolio', position: '#position', spend: '#budgets', calc: '#calcs', more: '#more' };
const LEAN_HOME = { ...HOME_OF, invest: '#portfolio/holdings', spend: '#budgets/month' };
/** The areas of the bar, by their order in it. */
export const barOf = lite => (lite ? ['home', 'invest', 'position', 'spend'] : ['home', 'invest', 'spend', 'calc', 'more']);
const NAMES = { home: 'בית', portfolio: 'השקעות', budgets: 'הוצאות' };
/** The area of the bar that a screen is in. view: the name of the open view ("position" is a view of its own in the short site); list: which list, when it is one. */
export const areaOf = (view, list = '') => ({ home: 'home', portfolio: 'invest', budgets: 'spend', position: 'position', calc: 'calc', growth: 'calc', list })[view] || 'more';
/** Where the arrow at the top goes back to: from a calculator to their list, from the other screens to "more". */
export const backOf = (view, lite = false) => { const to = { calc: '#calcs', growth: '#calcs', quiz: '#more', training: '#more', calendar: '#more' }[view] || ''; return lite && to ? '#more' : to; };
/** The name at the top: of the area where tabs name the screen, else of the screen. */
export const nameOf = view => NAMES[view] || '';

/** go(hash) opens a screen; calcs(): [{ hash, title, icon }]; more(): [{ title, icon, hash or run, due }]; add(): the window of a new action; spend(): of a new expense. */
export function createPhone({ go, calcs, more, add, spend, canBack = () => false, stepBack = () => false }) {
  const nav = $('phoneNav'), body = $('listBody'), fab = $('phoneAdd'), back = $('phoneBack');
  let items = [], backTo = '', adds = add;
  nav.addEventListener('click', e => {
    const b = e.target.closest('[data-go-area]');
    if (!b) return;
    const to = (isLite() ? LEAN_HOME : HOME_OF)[b.dataset.goArea];
    // A press on the area that is open goes up to its start; the list of an area is its start.
    if (b.hasAttribute('aria-current') && to !== HOME_OF.calc && to !== HOME_OF.more) scrollTo({ top: 0, behavior: 'smooth' });
    else go(to);
  });
  body.addEventListener('click', e => {
    const b = e.target.closest('[data-at]'), it = b && items[b.dataset.at];
    if (it) it.hash ? go(it.hash) : it.run();
  });
  back.addEventListener('click', () => (stepBack() ? 0 : go(backTo)));
  fab.addEventListener('click', () => adds());
  return {
    /** Draws one of the two lists. */
    list(kind) {
      items = kind === 'calcs' ? calcs() : more();
      $('listTitle').textContent = kind === 'calcs' ? 'מחשבונים' : isLite() ? 'תפריט' : 'עוד';
      body.innerHTML = items.map((it, i) => `<button type="button" class="phone-row" data-at="${i}"><i class="ico">${icon(it.icon)}</i><span>${it.title}</span>${it.due ? '<em>כדאי לגבות</em>' : ''}<i class="go">${icon('chevron-left')}</i></button>`).join('')
        + (isLite() && kind === 'more' ? '<p class="sub lean-gone">רק במחשב, או אחרי לחיצה על "כל הכלים": תכנון תיק, הכנסות, כל החיובים, שאר המחשבונים, אימון, פנקס ומחשבון כיס.</p>' : '');
    },
    /** The bar, the arrow and the round button follow the open screen. */
    sync(view, sub) {
      const lite = isLite(), now = areaOf(view, sub === 'calcs' ? 'calc' : 'more'), names = barOf(lite), all = [...nav.querySelectorAll('[data-go-area]')];
      all.forEach(b => { b.hidden = !names.includes(b.dataset.goArea); });
      nav.style.setProperty('--n', names.length);
      all.forEach(b => (b.dataset.goArea === now ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
      nav.style.setProperty('--at', Math.max(0, names.indexOf(now)));
      nav.toggleAttribute('data-none', !names.includes(now));   // the menu and what opens from it are in no area of the short bar
      backTo = backOf(view, lite);
      // The way back is always at the top, as the phone's own buttons may be out of sight (full-screen.js); only the home has none.
      back.hidden = view === 'home' || !(backTo || canBack());
      const month = lite && view === 'budgets' && sub === 'month';
      fab.hidden = !month && !(view === 'portfolio' && ['log', 'holdings'].includes(sub));
      if (!fab.hidden) { adds = month ? spend : add; fab.querySelector('span').textContent = month ? 'הוצאה' : 'פעולה'; }
      // The chosen tab is brought into sight, along its own row only.
      const tab = document.querySelector('.main > :not([hidden]) .area-tabs [aria-selected="true"]'), row = tab?.parentElement;
      if (row && row.scrollWidth > row.clientWidth) {
        const a = tab.getBoundingClientRect(), b = row.getBoundingClientRect();
        row.scrollBy({ left: a.left + a.width / 2 - b.left - b.width / 2, behavior: 'smooth' });
      }
    },
  };
}

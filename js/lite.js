// On a phone the site is a tool for on the go: what answers a question or writes something down in half a minute. The screens and
// the parts for a longer study are left out (data-desk in index.html, the ".lite" rules in app.css, and lean.js for what is drawn in their place), and nothing is
// locked: the search still opens every screen, a link to one shows it, and the button "all the tools" brings the full site back. Kept for this device only, not in the backup.
const KEY = 'anav.fullSite';
const phone = globalThis.matchMedia?.('(max-width: 640px), (pointer: coarse) and (max-height: 480px)');
let full = false;
try { full = localStorage.getItem(KEY) === '1'; } catch (_) { /* no storage: the short one */ }

/** A phone, with the short site or the full one: the bar at the bottom (phone.js) serves both. */
export const onPhone = () => !!phone?.matches;
export const isLite = () => !!phone?.matches && !full;
/** The short site has six screens and a menu. An address of any other screen, kept from the computer or from before, opens the nearest one. */
export function leanOf(hash) {
  const [head, sub] = String(hash || '').replace(/^#/, '').split('/');
  if (head === 'portfolio') return '#portfolio/' + ({ log: 'log', cash: 'log', analysis: 'log', performance: 'performance', boards: 'performance' }[sub] || 'holdings');
  if (head === 'budgets') return '#budgets/month';
  if (['home', 'calendar', 'more', 'position'].includes(head)) return '#' + head;
  return ['calcs', 'mortgage', 'savings', 'index', 'loan', 'budget', 'growth'].includes(head) ? '#position' : '#home';
}

/** button: moves between the two · changed(): the page is to be drawn again */
export function initLite(button, changed) {
  const apply = () => {
    document.documentElement.classList.toggle('lite', isLite());
    document.documentElement.classList.toggle('phone', onPhone());
    button.hidden = !phone?.matches;
    button.querySelector('span').textContent = full ? 'תצוגה קצרה לטלפון' : 'כל הכלים';
    button.setAttribute('aria-pressed', String(full));
  };
  apply();
  phone?.addEventListener('change', () => { apply(); changed(); });
  const flip = () => {
    full = !full;
    try { if (full) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (_) { /* until the page closes */ }
    apply(); changed();
  };
  button.addEventListener('click', flip);
  return { flip, isFull: () => full };
}

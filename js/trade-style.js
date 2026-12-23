// What kind of trade it is: a swing, a long investment, or a name of the user's own. Kept in the trade's plan (its first buy)
// as the name itself, so a new kind needs no list of its own: it is offered from the moment one trade has it.
import { openSheet } from './sheet.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export const STYLES = ['סווינג', 'השקעה לטווח ארוך', 'מסחר יומי'], NO_STYLE = 'לא הוגדר';
const NEW = '__new';
/** The kinds to choose from: the ready ones, then those the trades already have. */
export const stylesOf = trades => [...STYLES, ...new Set(trades.map(t => t.plan?.style).filter(s => s && !STYLES.includes(s)))];
export const styleOptions = (trades, now = '', none = NO_STYLE) => `<option value="">${none}</option>${[...new Set([...stylesOf(trades), ...(now ? [now] : [])])].map(s => `<option value="${esc(s)}"${s === now ? ' selected' : ''}>${esc(s)}</option>`).join('')}<option value="${NEW}">סוג אחר…</option>`;

/** After a choice in a select made of styleOptions: done(name) right away, or once a new name was written. Cancelled: back to `was`. */
export function chosenStyle(select, was, done) {
  if (select.value !== NEW) { done(select.value); return; }
  select.value = was;
  const sheet = openSheet({ title: 'סוג עסקה חדש', html: '<form><label>שם הסוג<input name="name" type="text" maxlength="30" required placeholder="למשל: דיבידנדים" /></label><div class="form-actions"><button type="submit" class="btn-primary">שמירה</button></div></form>' });
  sheet.body.querySelector('input').focus();
  sheet.body.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim();
    if (!name) return;
    if (![...select.options].some(o => o.value === name)) select.add(new Option(name, name), select.options[select.options.length - 1]);
    select.value = name;
    sheet.close();
    done(name);
  });
}

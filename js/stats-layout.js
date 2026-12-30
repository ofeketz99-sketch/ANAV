// The cards of the statistics in the order the user chose, and those that were put away (training.prefs.layout: { order, off }).
// Kept apart from the page, so the window that arranges it (home-layout.js) shows the rows exactly as they will be.
import { arrangeWindow, layoutOf, picture } from './home-layout.js';

export const CHAPTERS = [['time', 'לאורך זמן'], ['big', 'העסקאות הגדולות'], ['works', 'מה עובד'], ['hold', 'סטופ, אינדיקטורים וניהול'], ['market', 'תנאי השוק'], ['score', 'ההחלטות והציון']];
/** [id, name, its chapter, what its sketch shows, 'half' for one that shares a row with the halves beside it], in the order before anyone changes it. */
export const CARDS = [
  ['found', 'מסקנות', '', 'table'], ['kpis', 'המספרים הראשיים', '', 'kpis'],
  ['trades', 'העסקאות לפי הסדר', 'time', 'line'], ['avg', 'תשואה ממוצעת מצטברת', 'time', 'line', 'half'], ['win', 'אחוז הצלחה', 'time', 'line', 'half'], ['size', 'גודל התוצאות', 'time', 'bars', 'half'], ['rows', 'הנתונים בטבלה', 'time', 'table'], ['months', 'לפי חודש', 'time', 'table'],
  ['gains', 'הרווחים הגדולים', 'big', 'line'], ['losses', 'ההפסדים הגדולים', 'big', 'line'],
  ['plans', 'אסטרטגיות לאורך זמן', 'works', 'line'],
  ['manage', 'כניסה מול ניהול', 'hold', 'kpis'], ['trail', 'סטופ נגרר', 'hold', 'table'], ['stops', 'הסטופ הראשוני', 'hold', 'bars'], ['signs', 'האינדיקטורים', 'hold', 'dots'],
  ['sides', 'לונג מול שורט', 'market', 'table', 'half'], ['trend', 'עם מגמת המניה או נגדה', 'market', 'table', 'half'], ['state', 'מצב השוק', 'market', 'table', 'half'], ['against', 'עם השוק או נגדו', 'market', 'table', 'half'], ['sectors', 'לפי סקטור', 'market', 'bars'],
  ['score', 'הציון, הניקוד והוויתורים', 'score', 'bars'], ['tests', 'הבחינות שלי', 'score', 'table'],
];
export const IDS = CARDS.map(c => c[0]);
const OF = Object.fromEntries(CARDS.map(c => [c[0], c]));
const DEEP = new Set(['gains', 'losses', 'stops', 'signs', 'sides', 'trend', 'state', 'against', 'sectors']);
export const statsLayout = saved => layoutOf(saved, IDS);

/**
 * The rows of the page: [{ ids, title }]. title: the chapter that begins at this row; a chapter whose cards were parted has its title again.
 * Halves that follow each other in one chapter share rows of two, with one row of three when they are odd; a half alone takes the whole row.
 * has(id): whether the card has anything to show now.
 */
export function rowsOf({ order, off }, has = () => true) {
  const list = order.filter(id => !off.includes(id) && has(id)), out = [];
  let chapter = '';
  for (let i = 0; i < list.length;) {
    const [, , mine, , half] = OF[list[i]];
    let n = 1;
    if (half) { while (list[i + n] && OF[list[i + n]][4] && OF[list[i + n]][2] === mine) n++; if (n > 3) n = n % 2 ? 3 : 2; }
    out.push({ ids: list.slice(i, i + n), title: mine && mine !== chapter ? mine : '' });
    chapter = mine || chapter;   // the conclusions and the numbers belong to no chapter, so they do not end one
    i += n;
  }
  return out;
}
/** The page itself. html: { id: card }. lead: { chapter: a line under its title }, foot: { chapter: a card after its last one }. */
export function statsPageOf(now, html, { lead = {}, foot = {} } = {}) {
  const rows = rowsOf(now, id => !!html[id]), seen = new Set(), chapter = r => OF[r.ids[0]][2], last = Object.fromEntries(rows.map((r, i) => [chapter(r), i]));
  return rows.map((r, i) => {
    const first = r.title && !seen.has(r.title), body = r.ids.map(id => html[id]).join(''), cls = [r.ids.length > 1 && 'q-cols', r.ids.length === 3 && 'tr-three', DEEP.has(r.ids[0]) && 'tr-deep'].filter(Boolean).join(' ');
    seen.add(r.title);
    return (r.title ? `<h2 class="tr-chapter"${first ? ` id="stat-${r.title}" tabindex="-1"` : ''}>${CHAPTERS.find(c => c[0] === r.title)[1]}</h2>${first ? lead[r.title] || '' : ''}` : '')
      + (cls ? `<div class="${cls}">${body}</div>` : body) + (last[chapter(r)] === i ? foot[chapter(r)] || '' : '');
  }).join('');
}
/** The chapters that are on the page, in the order they begin. */
export const chaptersOn = (now, has) => [...new Set(rowsOf(now, has).map(r => r.title).filter(Boolean))].map(k => CHAPTERS.find(c => c[0] === k));

/** get() → the saved choice, set(next) keeps and draws it, has(id) as above. */
export function arrangeStats({ get, set, has, onClose }) {
  const width = { 1: 'is-wide', 2: '', 3: 'is-s' };
  arrangeWindow({
    title: 'סידור הסטטיסטיקה', sub: 'גוררים כרטיס למקום אחר, או מסתירים אותו. השינוי מיידי, וגם הייצוא ל־PDF יוצא בסידור הזה.', kind: 'is-board', onClose,
    read: () => statsLayout(get()), name: id => OF[id][1], sketch: id => picture(OF[id][3]), keep: set, original: { order: IDS, off: [] },
    place: now => rowsOf(now, has).flatMap(r => r.ids.map(id => ({ id, cls: width[r.ids.length] }))),
  });
}

// How the rows of an import are told to the user: in groups by what will happen to them, each row with its date, security,
// quantity and sum. The preview shows the groups closed and opens what needs an answer. Pure functions, no DOM.
import { PortfolioEngine as E } from './portfolio-engine.js';

export const TYPE_LABEL = { buy: 'קנייה', sell: 'מכירה', deposit: 'הפקדה', withdrawal: 'משיכה', fx: 'המרת מט״ח', dividend: 'דיבידנד', fee: 'עמלה או מס' };
export const STATUS_LABEL = { new: 'חדשות', dup: 'כבר קיימות', error: 'לא נקראו', conflict: 'דומות לפעולה שבתיק', skip: 'לא מיובאות', need: 'מחכות לסימול' };
const ORDER = ['conflict', 'error', 'need', 'new', 'skip', 'dup'];

/** Text that a program saved with its brackets the wrong way round: "החזר (ב)" that was written "החזר )ב(". */
export function tidy(text) {
  let s = String(text ?? '').replace(/\s+/g, ' ').trim();
  const at = s.search(/[()]/);
  if (at >= 0 && s[at] === ')') s = s.replace(/[()]/g, ch => (ch === '(' ? ')' : '('));
  return s.replace(/\s*:{2,}\s*[()]?\s*/g, ': ').trim();
}

/** One row as cells: { line, type, date, action, name, qty, price, sum, cur, note }. What is not known stays null or ''. */
export function rowView(row) {
  const r = row.record || {}, raw = row.raw || {}, x = row.excel || {}, type = r.type;
  const cur = r.currency || (type === 'fx' ? r.from : '') || raw.currency || (row.market ? E.MARKETS[row.market]?.currency : '') || '';
  const out = { line: row.row, type: type || '', date: r.date || raw.date || '', action: TYPE_LABEL[type] || tidy(raw.action || x.type || ''), name: r.symbol || tidy(raw.name || x.symbol || ''), qty: r.qty ?? raw.qty ?? x.qty ?? null, price: r.price ?? raw.price ?? x.price ?? null, sum: null, cur, note: [row.message, row.note].filter(Boolean).join(' · ') };
  if (type === 'buy' || type === 'sell') out.sum = r.qty * r.price + (type === 'buy' ? r.fee : -r.fee);
  else if (type === 'fx') Object.assign(out, { name: r.from === 'ILS' ? 'קניית דולרים' : 'מכירת דולרים', qty: null, price: r.rate, sum: r.amount });
  else if (type) Object.assign(out, { qty: null, price: null, sum: type === 'fee' || type === 'withdrawal' ? -r.amount : r.amount });
  else if (r.fx) Object.assign(out, { action: 'שער', name: 'דולר', price: r.rate, cur: 'ILS' });
  else if (r.value !== undefined) Object.assign(out, { action: 'שווי חשבון', sum: r.value });
  else if (r.symbol) out.action = 'מחיר';
  else { const sum = raw.cash || x.amount || x.value; out.sum = typeof sum === 'number' ? sum : null; }
  return out;
}

/**
 * The rows of one sheet in groups: { key, status, title, rows, kinds }. What needs a look comes first. Rows that are left out
 * are told apart by the reason, so one line says why ninety of them are not coming in.
 */
export function groupRows(rows) {
  const by = new Map();
  for (const row of rows) {
    const why = row.status === 'skip' || row.status === 'error' ? String(row.message || '').replace(/\s*\(.*$/, '') : '';
    const key = row.status + '|' + why;
    if (!by.has(key)) by.set(key, { key, status: row.status, title: why || STATUS_LABEL[row.status] || row.status, rows: [] });
    by.get(key).rows.push(row);
  }
  const place = s => (ORDER.indexOf(s) + 1 || 99);
  return [...by.values()].sort((a, b) => place(a.status) - place(b.status) || b.rows.length - a.rows.length).map(g => {
    const kinds = {};
    for (const r of g.rows) { const k = TYPE_LABEL[r.record?.type]; if (k) kinds[k] = (kinds[k] || 0) + 1; }
    // A row with a remark is worth a look, so it is above the others.
    return { ...g, rows: g.rows.toSorted((a, b) => !!b.note - !!a.note), kinds: Object.entries(kinds).sort((a, b) => b[1] - a[1]) };
  });
}

// Everything that can be imported to the investments, from any number of files at once: the user's own workbook
// (excel-import.js) and a broker's list of movements (broker-activity.js). Pure functions, no DOM.
import { ExcelImport } from './excel-import.js';
import { activityTables, planActivity } from './broker-activity.js';
import { findTables } from './columns.js';

/**
 * files: [{ name, sheets }] or [{ name, error }]. maps: columns chosen by hand, by form. learned / answers: tickers by security.
 * Returns ExcelImport.plan's result with the broker's sheets in it, and also: maps (tables whose columns the user has to
 * choose), securities, and bad (files that could not be read).
 */
export function planTrades(state, files, market, { maps = {}, learned = {}, answers = {}, forced = new Set() } = {}) {
  const sheets = files.flatMap(f => (f.sheets || []).map(s => ({ ...s, file: f.name })));
  const result = ExcelImport.plan(state, { sheets }, market);
  Object.assign(result, { maps: [], securities: [], bad: files.filter(f => f.error).map(f => ({ file: f.name, message: f.error })) });
  const own = [], ready = [], lost = [];
  result.sheets.forEach((r, i) => {
    r.file = sheets[i].file;
    if (r.kind) { own.push(r); return; }
    const tables = activityTables([sheets[i]], maps);
    const open = tables.filter(x => x.t.missing.length || x.t.unsure);
    ready.push(...tables.filter(x => !open.includes(x)));
    // One question for each form, however many tables have it.
    if (isCard(sheets[i], tables)) lost.push({ ...r, notes: ['נראה כמו דף חיוב של כרטיס אשראי. מייבאים אותו במסך "הוצאות וחיובים".'] });
    else for (const x of open) { if (!result.maps.some(m => m.t.form === x.t.form)) result.maps.push(x); }
    if (!tables.length && !isCard(sheets[i], tables)) lost.push(r);
  });
  const act = planActivity(state, ready, { learned, answers });
  // A sheet with nothing in it says nothing worth showing when the file had another that was read.
  const read = new Set([...own, ...act.sheets.map((s, i) => ({ file: ready[i].file }))].map(s => s.file));
  result.sheets = [...own, ...act.sheets, ...lost.filter(s => !read.has(s.file))];
  result.securities = act.securities;
  result.instruments = { ...act.instruments, ...result.instruments };
  const seen = new Set();
  for (const sh of result.sheets) for (const row of sh.rows) {
    if (sh.kind === 'activity' && row.status === 'conflict') { row.choice = row.record.importKey; if (forced.has(row.choice)) row.status = 'new'; }
    const key = row.record?.importKey;
    if (!key || row.status !== 'new') continue;
    if (seen.has(key)) { row.status = 'dup'; row.message = 'מופיע גם בקובץ אחר שנבחר'; }
    seen.add(key);
  }
  ExcelImport.revalidate(state, result);
  return result;
}
function isCard(sheet, tables) {
  const card = findTables(sheet, 'card');
  return tables.every(x => x.t.col.qty === undefined) && card.some(t => !t.missing.length && !t.unsure && (t.col.charge !== undefined && t.col.orig !== undefined || t.heads.some(h => /בית.?ה?עסק/.test(h))));
}
/** The tickers to remember for the next file: every security that was given one, by the broker's number or its name. */
export const learnedFrom = (result, learned = {}) => ({ ...learned, ...Object.fromEntries(result.securities.filter(s => s.symbol).map(s => [s.key, s.symbol])) });

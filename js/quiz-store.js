// The saved questionnaires (store.quiz): reading them safely, bringing over the one of the first version, and the actions on the
// list. Pure: no DOM and no storage. { version: 2, items: [{ id, name, owner, created, updated, done, method, pos, answers, first,
// seen, result }] }. An item of method 1 also has `history`, the scores it had, which are shown and never made again.
import { METHOD } from './quiz-data.js';

export const VERSION = 2, MOST = 50, NAME = 60;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const text = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const date = v => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);

// ── The first version ──────────────────────────────────────────
// It kept the place of the answer in the list. These are the ids of the places as they were then; the list never changes.
// oldN: an answer that is not there any more.
const V1 = {
  q1: '24 34 44 54 64 65', q2: 'single couple married divorced widowed', q3: '0 1 2 3', q3b: '5 12 18 19', q4: '0 1 2 3', q5: 'no yes', q6: 'center jerusalem north south sharon judea',
  q7: 'no yes', q8: 'no some small large', q9: 'joint mixed no', q10: 'week month trouble rare', q11: 'never once more', q12: 'employed self old2 old3', q13: 'y0 y1 y3 y7',
  q14: 'same little much none', q15: 'one m80 m50 even', q16: 'up both spend flat', q17: 'rent mortgage own parents', q18: 'p0 p1 p2 p3 p4 idk', q19: 'all part no', q20: 'no one more',
  q21: 'no yes', q22: 'p0 p1 p2 p3 p4 idk', q23: 'cash parents loan lease', q24: 'p0 p1 p2 p3 p4 idk', q25: 'p0 p1 p2 p3 p4 idk', q26: 'p0 p1 p2 p3 p4 idk', q27: 'half year old never',
  q28: 'half year old never', q29: 'week month some no', q30: 'yes about no', q31: 'yes some rare no', q32: 'always mostly some rare', q33: 'none two third most', q34: 'never old1 old2 always',
  q35: 'yes about no old3', q36: 'no yes', q37: 'never some yes', q38: '0 1 2 3 5', q39: 'all part no', q40: 'never big often always', q41: 'p0 p1 p2 p3 p4 idk',
  q42: 'no yes', q43: 'yes about no', q44: 'n0 n2 n5 n11', q45: 'u2 u5 u10 over none', q46: 'none p10 p25 more', q47: 'none half most na', q48: 'now day week weeks',
  q49: 'rare some often', q50: 'no once more', q51: 'no rare p2 more', q52: 'none mortgage old2 consumer mixed', q53: 'no planned bought cover', q54: 'r5 r10 more idk', q55: 'p0 old1 old2 old3 p4 idk',
  q56: 'h y1 y3 more idk', q57: 'no yes', q58: 'no old1', q59: 'yes about no', q60: 'year old no', q61: 'no family yes', q62: 'no back part lost',
  q63: 'yes part no none', q64: 'm0 m1 m3 m6', q65: 'easy hurts credit others', q66: 'no planned event month', q67: 'yes part no none', q68: 'no p5 p10 p20 more', q69: 'auto hand rest no',
  q70: 'account bank fund spread none', q71: 'none index stocks funds property crypto bonds', q72: 'y0 y1 y3 y10', q73: 'p0 p1 p2 p3 index', q74: 'yes about no', q75: 'held old1 part old3 na', q76: 'no old1',
  q77: 'never once more', q78: 'yes some no', q79: 'well about no', q80: 'fits unsure idk', q81: 'no yes', q82: 'both one no', q83: 'yes idk no',
  q84: 'yes unsure no', q85: 'year old no', q86: 'yes no how', q87: 'apart same no', q88: 'yes mind no', q89: 'yes about no', q90: 'yes part no',
  q91: 'both part no', q92: 'yes some no', q93: 'up down same idk', q94: 'none compound simple idk', q95: 'stock index same idk', q96: 'close invest same idk',
};
// Questions whose words or answers are not what they were: their answers stay in the old item and are not taken to a new one.
export const CHANGED = ['q12', 'q34', 'q35', 'q52', 'q55', 'q56', 'q58', 'q75', 'q76'];

function fromFirst(raw) {
  const answers = {};
  for (const [id, v] of Object.entries(isObj(raw.answers) ? raw.answers : {})) {
    const ids = own(V1, id)?.split(' ');
    if (!ids) continue;
    if (Array.isArray(v)) { const list = [...new Set(v.map(i => ids[i]).filter(Boolean))]; if (list.length) answers[id] = list; }
    else if (Number.isInteger(v) && ids[v]) answers[id] = ids[v];
  }
  const history = (Array.isArray(raw.history) ? raw.history : []).filter(h => date(h?.date) && Number.isFinite(h.score)).map(h => ({ date: h.date, score: h.score }));
  if (!Object.keys(answers).length && !history.length) return [];
  const last = history.at(-1), done = date(raw.done);
  // The same old data gives the same item on every computer, so two of them do not become two items.
  return [{ id: 'v1', name: 'שאלון קודם', owner: 'me', created: history[0]?.date || done, updated: last?.date || done, done, method: 1, pos: 0, answers, first: {}, seen: {}, result: last ? { score: last.score } : null, history }];
}

// ── Reading ────────────────────────────────────────────────────
const isFirst = v => isObj(v) && !Array.isArray(v.items) && isObj(v.answers);
/** Is this a questionnaire at all, of any version (backup.js). */
export const isQuiz = v => isObj(v) && (Array.isArray(v.items) || isObj(v.answers));
/** For a file: the first version is brought over, everything else is left as it is. */
export const upgrade = v => (isFirst(v) ? { version: VERSION, items: fromFirst(v) } : v);

const simple = v => (typeof v === 'string' && v.length <= 40) || (Number.isInteger(v) && v >= 0 && v <= 1000);
function readAnswers(raw) {
  const out = {};
  // An id that is not known here may come from a newer page on another computer: it is kept, and the score passes over it.
  for (const [id, v] of Object.entries(isObj(raw) ? raw : {})) if (simple(v)) out[id] = v; else if (Array.isArray(v) && v.length && v.every(simple)) out[id] = v;
  return out;
}
function readItem(x) {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id) return null;
  const me = x.owner !== 'other', method = x.method === 1 ? 1 : METHOD;
  return { id: x.id, name: text(x.name, NAME) || 'שאלון', owner: me ? 'me' : 'other', created: date(x.created), updated: date(x.updated), done: date(x.done), method, pos: Math.max(0, Math.trunc(Number(x.pos)) || 0), answers: readAnswers(x.answers),
    // What is known here about the owner of the site never stands in a questionnaire of someone else.
    first: me ? readAnswers(x.first) : {}, seen: me && isObj(x.seen) ? Object.fromEntries(Object.entries(x.seen).filter(([, s]) => isObj(s) && isObj(s.value))) : {}, result: isObj(x.result) ? x.result : null,
    ...(method === 1 ? { history: (Array.isArray(x.history) ? x.history : []).filter(h => date(h?.date) && Number.isFinite(h.score)) } : {}) };
}
/** Reads anything without failing. What a newer version of the site saved is marked `newer`, and must not be written over. */
export function read(raw) {
  if (isObj(raw) && Number(raw.version) > VERSION) return { version: VERSION, items: [], newer: true };
  const v = upgrade(raw), ids = new Set();
  return { version: VERSION, items: (Array.isArray(v?.items) ? v.items : []).map(readItem).filter(x => x && !ids.has(x.id) && ids.add(x.id)) };
}

// ── The list ───────────────────────────────────────────────────
export const find = (st, id) => st.items.find(x => x.id === id) || null;
export const isFull = st => st.items.length >= MOST;
export const cleanName = v => text(v, NAME);
export const defaultName = now => `השאלון שלי, ${now.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })}`;
const newId = () => 'z' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const copy = v => JSON.parse(JSON.stringify(v));
/** The answers a new questionnaire may start from. */
export const carried = item => copy(item.method === 1 ? Object.fromEntries(Object.entries(item.answers).filter(([id]) => !CHANGED.includes(id))) : item.answers);
/** Adds one. Returns { st, id }, or { error }: the list is never cut to make room. */
export function add(st, { name, owner = 'me', answers = {}, first = {}, seen = {} }, now = new Date()) {
  const called = cleanName(name), at = now.toISOString();
  if (!called) return { error: 'צריך לכתוב שם' };
  if (isFull(st)) return { error: `יש כבר ${MOST} שאלונים, וזה הגבול. כדי להוסיף, מוחקים קודם אחד.` };
  const item = { id: newId(), name: called, owner: owner === 'other' ? 'other' : 'me', created: at, updated: at, done: null, method: METHOD, pos: 0, answers, first, seen, result: null };
  return { st: { ...st, items: [...st.items, item] }, id: item.id };
}
export const put = (st, item) => ({ ...st, items: st.items.map(x => (x.id === item.id ? item : x)) });
export const remove = (st, id) => ({ ...st, items: st.items.filter(x => x.id !== id) });
export function rename(st, id, name) { const called = cleanName(name), item = find(st, id); return called && item ? { st: put(st, { ...item, name: called }) } : { error: 'צריך לכתוב שם' }; }
/** A copy is a draft of its own: it is not one more point on the line until it is finished. */
export function duplicate(st, id, now) { const x = find(st, id); return x ? add(st, { name: cleanName(x.name).slice(0, NAME - 7) + ' (עותק)', owner: x.owner, answers: copy(x.answers), first: copy(x.first), seen: copy(x.seen) }, now) : { error: 'השאלון לא נמצא' }; }
/** The newest first. */
export const sorted = st => [...st.items].sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));

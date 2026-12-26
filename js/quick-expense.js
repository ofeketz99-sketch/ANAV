// Expenses written down when they happen (state.quick of the budget), before any statement: what was spent so far this month beside
// the budget of the calculator, what is still to come by itself, and which of them the card's statement brings again, so that
// nothing is counted twice. Pure functions on the budget's state, no DOM.
import { BudgetEngine as B } from './budget-engine.js';

export const PARTS = [['bills', 'חשבונות'], ['living', 'מחיה ותחבורה'], ['spending', 'בזבוזים']];
export const OUT = 'out';
const NEAR_DAYS = 3, NEAR_SUM = .15;

const dayNo = d => Date.parse(d + 'T00:00:00Z') / 864e5;
const apart = (a, b) => Math.abs(dayNo(a) - dayNo(b));
const between = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
export const daysIn = k => new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0).getDate();
/** What one month carries of an expense: all of it, or one of its instalments. */
export const shareOf = e => Math.round(e.cents / (e.of || 1));

/** The sum as it was typed, in agorot; 0 when it is not a sum. */
export function centsOf(text) {
  const t = String(text ?? '').trim().replace(/[₪\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const v = /^\d*\.?\d*$/.test(t) ? Math.round(parseFloat(t) * 100) : NaN;
  return v > 0 && v < 1e9 ? v : 0;
}

// ---------- the parts of the budget ----------
/** The part of the budget calculator each category counts in: the user's choice, else a first guess. */
export function partOf(state, cat) {
  if (!cat) return '';
  const own = state.quickParts?.[cat], c = B.catalog(state).get(cat);
  if (own) return own;
  if (!c || c.once) return OUT;
  if (c.id === 'שירותים') return 'bills';
  return c.need === 'מותרות' ? 'spending' : c.need === 'אחר' ? OUT : 'living';
}
export const setPart = (state, cat, part) => ({ ...state, quickParts: { ...state.quickParts, [cat]: part } });

// ---------- writing one down ----------
export const newId = () => 'q-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const add = (state, e) => ({ ...state, quick: [...(state.quick || []), e] });
export const remove = (state, id) => ({ ...state, quick: (state.quick || []).filter(e => e.id !== id) });

/** The category of a place by its name: as this shop was labelled before, also when only a part of its name was typed. */
export function guess(state, note, cents = 0, learned = B.learnedOf(state)) {
  const k = B.shop(note || '');
  if (k.length < 2) return null;
  const C = learned.cats, fit = v => { const c = v && C.get(v.cat); return c ? { cat: c.id, sub: C.sub(c, v.sub)?.id || '' } : null; };
  const mine = [...(state.quick || [])].reverse().find(e => e.cat && B.shop(e.note) === k);
  if (mine) return fit(mine);
  const r = B.suggest({ name: note, cents: cents || 10000, date: '', inst: null }, learned);
  if (r.cat && ['learned', 'word'].includes(r.how)) return fit(r);
  const near = k.length > 2 && Object.keys(learned.shops).filter(s => s.startsWith(k) || (' ' + s).includes(' ' + k)).sort((a, b) => a.length - b.length)[0];
  return fit(near ? learned.shops[near] : null) || (r.cat ? fit(r) : null);
}
/** The categories by how much they are used, in the last months and in what was written down. */
export function frequent(state, n = 6) {
  const count = {}, up = (c, v) => { if (c) count[c] = (count[c] || 0) + v; };
  for (const k of Object.keys(state.months).sort().slice(-3)) for (const r of state.months[k].rows) if (r.cents > 0 && !r.standing) up(r.cat, 1);
  for (const e of (state.quick || []).slice(-60)) up(e.cat, 2);
  const list = B.catalog(state).list.filter(c => partOf(state, c.id) !== OUT).map((c, i) => [c.id, count[c.id] || 0, i]);
  return list.sort((a, b) => b[1] - a[1] || a[2] - b[2]).slice(0, n).map(x => x[0]);
}
/** Names of places to offer while typing: those written down, then those that come most in the statements. */
export function places(state, n = 60) {
  const by = new Map(), up = (name, v) => { const k = B.shop(name); if (k) { const x = by.get(k) || { name, v: 0 }; x.v += v; by.set(k, x); } };
  for (const e of state.quick || []) if (e.note) up(e.note, 5);
  for (const k of Object.keys(state.months).sort().slice(-6)) for (const r of state.months[k].rows) if (r.cents > 0 && !isManual(r)) up(r.name, 1);
  return [...by.values()].sort((a, b) => b.v - a.v).slice(0, n).map(x => x.name);
}

// ---------- the same expense in the statement ----------
const isManual = r => r.id.endsWith('|manual');
// 0: the same sum; up to 1: near it; null: another one. Instalments round differently in their first payment.
function sumGap(e, r) {
  const own = shareOf(e), of = r.inst?.of || 1, gap = Math.abs(r.cents - own);
  if (e.of > 1) return r.inst?.n === 1 && of === e.of ? (gap <= Math.max(100, own * .01) ? 0 : gap / own) : null;
  if (of > 1) return r.inst.n === 1 && Math.abs(r.cents * of - e.cents) <= Math.max(100, e.cents * .01) ? 0 : null;   // paid in parts, and not written so
  return gap / own;
}
/**
 * Which charge each expense paid by card turned out to be. One charge takes one expense at most. sure: the same sum up to three days
 * apart; ask: a near sum of the same category or place (a tip, a deposit), which only the user can tell. Both: [{ e, r, month }].
 */
export function match(state) {
  const quick = (state.quick || []).filter(e => e.pay !== 'cash'), sure = [], ask = [], used = new Set(), left = new Set(quick);
  if (!quick.length) return { sure, ask, of: new Map() };
  const from = B.shift(quick.reduce((a, e) => (e.date < a ? e.date : a), quick[0].date).slice(0, 7), -1), all = [], byId = new Map();
  for (const [month, m] of Object.entries(state.months)) if (month >= from) for (const r of m.rows) if (r.cents > 0 && !isManual(r)) { const x = { r, month }; all.push(x); byId.set(r.id, x); }
  for (const e of quick) { const x = e.row && byId.get(e.row); if (x && !used.has(e.row)) { used.add(e.row); left.delete(e); sure.push({ e, ...x }); } }
  const pairs = [];
  for (const e of left) for (const x of all) {
    if (used.has(x.r.id) || e.not?.includes(x.r.id)) continue;
    const days = apart(e.date, x.r.date), gap = days <= NEAR_DAYS ? sumGap(e, x.r) : null;
    if (gap === null || gap > NEAR_SUM) continue;
    const a = B.shop(e.note), b = B.shop(x.r.name), place = a.length > 1 && (b.includes(a) || a.includes(b));
    if (gap === 0 || place || !x.r.cat || !e.cat || x.r.cat === e.cat) pairs.push({ e, ...x, gap, far: days - (place ? 1.5 : 0) - (e.cat && e.cat === x.r.cat ? .5 : 0) });
  }
  const take = (list, out) => { for (const { e, r, month } of list) if (left.has(e) && !used.has(r.id)) { left.delete(e); used.add(r.id); out.push({ e, r, month }); } };
  take(pairs.filter(p => p.gap === 0).sort((a, b) => a.far - b.far), sure);
  take(pairs.filter(p => p.gap > 0).sort((a, b) => a.gap * 10 + a.far - b.gap * 10 - b.far), ask);
  return { sure, ask, of: new Map(sure.map(x => [x.e.id, x])) };
}
// The charge is the one that counts from now on, with the category the user gave when it was spent.
function tie(state, list) {
  if (!list.length) return state;
  const C = B.catalog(state), byRow = new Map(list.map(x => [x.r.id, x.e])), byId = new Map(list.map(x => [x.e.id, x.r.id])), months = { ...state.months };
  for (const k of new Set(list.map(x => x.month))) months[k] = { ...months[k], rows: months[k].rows.map(r => {
    const e = byRow.get(r.id), c = e && C.get(e.cat);
    if (!c || r.how === 'mine') return r;
    return { ...r, cat: c.id, sub: e.sub || (r.cat === c.id ? r.sub : ''), need: c.need, how: 'mine', ok: true };
  }) };
  return { ...state, months, quick: state.quick.map(e => (byId.has(e.id) ? { ...e, row: byId.get(e.id) } : e)) };
}
/** After a statement was read: what is surely the same is tied for good. n: how many were tied now; ask: how many wait for an answer. */
export function settle(state) {
  const m = match(state), fresh = m.sure.filter(x => x.e.row !== x.r.id);
  return { state: tie(state, fresh), n: fresh.length, ask: m.ask.length };
}
/** The user's answer about a near sum: the same expense, or two different ones. */
export function decide(state, id, rowId, same) {
  const x = match(state).ask.find(a => a.e.id === id && a.r.id === rowId);
  if (!x) return state;
  return same ? tie(state, [x]) : { ...state, quick: state.quick.map(e => (e.id === id ? { ...e, not: [...(e.not || []), rowId] } : e)) };
}

// ---------- what is still to come by itself ----------
// Standing orders, charges that repeat every month, and instalments of earlier statements, which the month's own do not show yet.
function expected(state, k, taken) {
  const before = Object.fromEntries(Object.entries(state.months).filter(([m]) => m < k && m >= B.shift(k, -6))), last = Object.keys(before).sort().at(-1);
  if (!last || last < B.shift(k, -2)) return [];
  const m = state.months[k], rows = m?.rows || [], here = new Set(rows.map(r => B.shop(r.name)));
  const final = c => m?.cards?.[c] && m.cards[c].final !== false, out = [], end = daysIn(k);
  const put = (r, cents, more) => { if (!final(r.card)) out.push({ name: r.name, cents, cat: r.cat, date: `${k}-${String(Math.min(end, Number(r.date.slice(8)))).padStart(2, '0')}`, ...more }); };
  const seen = new Set();
  for (const f of [...B.recurring(before, last, B.catalog(state)).filter(f => f.last.standing && f.months > 1), ...B.repeats(before, last)]) {
    const s = B.shop(f.name);
    if (f.last.month !== last || here.has(s) || seen.has(s) || isManual(f.last)) continue;
    seen.add(s);
    put(f.last, B.mine(f.last), {});
  }
  const latest = {};
  for (const p of Object.keys(before).sort()) for (const c of Object.keys(before[p].cards || {})) latest[c] = p;
  for (const [c, p] of Object.entries(latest)) for (const r of before[p].rows) {
    const n = r.inst && r.card === c && r.share !== 0 ? r.inst.n + between(p, k) : 0;
    if (n && n <= r.inst.of && !rows.some(x => x.inst?.of === r.inst.of && x.inst.n === n && B.shop(x.name) === B.shop(r.name))) put(r, B.mine(r), { inst: { n, of: r.inst.of } });
  }
  // One that was already written down by hand is not expected again.
  const free = [...taken];
  return out.filter(x => {
    const s = B.shop(x.name), at = free.findIndex(e => { const n = B.shop(e.note), near = Math.abs(shareOf(e) - x.cents) <= x.cents * NEAR_SUM; return near && ((n.length > 1 && (s.includes(n) || n.includes(s))) || (e.cat && e.cat === x.cat && apart(e.date, x.date) <= NEAR_DAYS)); });
    if (at < 0) return true;
    free.splice(at, 1);
    return false;
  });
}

// ---------- the month ----------
/**
 * One month beside the budget. plan: { bills, living, spending } in agorot; today: YYYY-MM-DD.
 * items: everything that counts, the newest first · due: what is still to come by itself · closed: every card's statement is final.
 * Sums are in agorot. fast: what the user decides on goes faster than the days of the month.
 */
export function monthOf(state, k, plan, today) {
  const now = today.slice(0, 7), days = daysIn(k), m = state.months[k], cov = B.coverage(state, today);
  const closed = !!m && k <= now && cov.cards.filter(c => c.cells[k]?.state !== 'before').every(c => c.cells[k]?.state === 'final');
  const at = k < now ? days : k > now ? 0 : Number(today.slice(8)), links = match(state), items = [], open = [];
  const mineOf = new Map(links.sure.map(x => [x.r.id, x.e]));
  for (const r of m?.rows || []) if (r.share !== 0) items.push({ kind: 'row', id: r.id, date: r.date, name: r.name, cat: r.cat, v: B.mine(r), fixed: !!r.standing || (r.inst?.n > 1), written: mineOf.has(r.id), card: r.card });
  for (const e of state.quick || []) {
    if (links.of.has(e.id)) continue;
    const n = between(e.date.slice(0, 7), k);
    if (n < 0 || n >= e.of) continue;
    if (!n) open.push(e);
    items.push({ kind: 'mine', id: e.id, date: n ? k + '-01' : e.date, name: e.note, cat: e.cat, v: shareOf(e), cash: e.pay === 'cash', fixed: n > 0, inst: e.of > 1 ? { n: n + 1, of: e.of } : null, at: e.at });
  }
  const wait = closed ? [] : expected(state, k, open), here = k + '-' + String(at).padStart(2, '0'), due = wait.filter(x => k > now || x.date > here);
  for (const x of wait) if (!due.includes(x)) items.push({ kind: 'auto', id: '', date: x.date, name: x.name, cat: x.cat, v: x.cents, fixed: true, inst: x.inst || null });
  items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.at || 0) - (a.at || 0)));

  const pace = at / days, sum = (list, f) => list.reduce((t, x) => t + f(x), 0), where = new Map();
  const part = c => { if (!where.has(c)) where.set(c, partOf(state, c)); return where.get(c); };
  const measure = (budget, list, later) => {
    const spent = sum(list, x => x.v), coming = sum(later, x => x.cents), set = sum(list, x => (x.fixed ? x.v : 0)), free = budget - set - coming;
    return { budget, spent, due: coming, left: budget - spent - coming, fast: k === now && !closed && budget > 0 && spent - set > Math.max(0, free) * Math.min(1, pace + .05) };
  };
  const parts = PARTS.map(([id, name]) => {
    const list = items.filter(x => part(x.cat) === id), cats = {};
    for (const x of list) cats[x.cat] = (cats[x.cat] || 0) + x.v;
    return { id, name, ...measure(plan[id] || 0, list, due.filter(x => part(x.cat) === id)), cats: Object.entries(cats).filter(c => c[1]).sort((a, b) => b[1] - a[1]) };
  });
  const counts = items.filter(x => part(x.cat) !== OUT), all = measure(sum(parts, p => p.budget), counts, due.filter(x => part(x.cat) !== OUT)), daysLeft = k === now ? days - at + 1 : k > now ? days : 0;
  return { month: k, closed, live: k === now && !closed, pace, days, daysLeft, perDay: daysLeft ? Math.max(0, all.left) / daysLeft : 0, ...all, parts, items, dueList: due,
    none: sum(items.filter(x => !x.cat), x => x.v), out: sum(items.filter(x => part(x.cat) === OUT), x => x.v) };
}
/** What a month's statements and the user's own list say of each other. Sums in agorot. */
export function review(state, k) {
  const m = match(state), of = x => x.e.date.slice(0, 7) === k, rows = (state.months[k]?.rows || []).filter(r => r.share !== 0), tied = new Set([...m.sure, ...m.ask].map(x => x.r.id));
  const asked = new Set(m.ask.map(x => x.e.id)), mine = (state.quick || []).filter(e => e.date.slice(0, 7) === k);
  return { sure: m.sure.filter(of), ask: m.ask.filter(of), file: rows.reduce((t, r) => t + B.mine(r), 0), cash: mine.filter(e => e.pay === 'cash'),
    waiting: mine.filter(e => e.pay !== 'cash' && !m.of.has(e.id) && !asked.has(e.id)), extra: rows.filter(r => r.cents > 0 && !r.standing && !(r.inst?.n > 1) && !tied.has(r.id)) };
}

// ---------- from a phone to the computer ----------
// A device that cannot keep the work file open sends what was written on it as a small file, which the computer takes in.
const FORMAT = 'anav-quick';
export const isPhoneFile = name => /^ANAV-phone-.*\.txt$/i.test(name);
export const phoneFileName = now => `ANAV-phone-${now.toLocaleDateString('sv')}-${now.toTimeString().slice(0, 8).replace(/:/g, '')}.txt`;
export const packText = (list, now = new Date()) => JSON.stringify({ format: FORMAT, version: 1, exportedAt: now.toISOString(), expenses: list.map(({ row, not, ...e }) => e) }, null, 1);
/** The expenses of such a file, or null when it is another file. */
export function unpack(text) {
  let d = null;
  try { d = JSON.parse(text); } catch (_) { return null; }
  return d?.format === FORMAT && Array.isArray(d.expenses) ? d.expenses : null;
}
/** Adds what is not here yet; the same file read twice adds nothing. */
export function take(state, list) {
  const have = new Set((state.quick || []).map(e => e.id)), fresh = B.normalize({ ...state, quick: list }).quick.filter(e => !have.has(e.id));
  return { state: fresh.length ? { ...state, quick: [...(state.quick || []), ...fresh] } : state, n: fresh.length };
}

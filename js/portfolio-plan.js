// The plan of the portfolio: which share goes to each sector, and which papers are in it. Pure (no DOM, no storage).
// Only what the user intends is kept. What is really held is always counted from the log: every function here that compares gets the
// result of PortfolioEngine.compute(). Money in agorot, except a target typed in shekels; every weight is a percent of the
// whole portfolio with its cash. What is not known stays null, never 0.
import { PortfolioEngine as E } from './portfolio-engine.js';
import { suggestIcon, SECTOR_ICONS, NO_ICON } from './sector-icons.js';

export const VERSION = 1, CASH = 'cash', COLOURS = 9;
export const STATES = { watch: 'במעקב', setup: 'מחכה לסטאפ' }, HELD = 'מוחזקת';
export const TEMPLATE = ['חשמל ותשתיות', 'שבבים וקישוריות', 'תוכנה ודאטה', 'פינטק', 'ביטחון רחפנים וחלל', 'בריאות', 'חומרים', 'קריפטו'];
const TOLERANCE = 2;

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v), list = v => (Array.isArray(v) ? v : []);
const text = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, n) : '');
const number = (v, max) => { const x = typeof v === 'string' && !v.trim() ? NaN : typeof v === 'string' || typeof v === 'number' ? Number(v) : NaN; return Number.isFinite(x) && x >= 0 && x <= max ? x : null; };
export const percent = v => number(v, 100);
const round2 = v => Math.round(v * 100) / 100;
export const newId = p => E.uid(p);

// ── What is kept ──
export const targetOf = t => { const by = t?.by === 'ils' ? 'ils' : 'pct', value = number(t?.value, by === 'ils' ? 1e12 : 100); return value === null ? null : { by, value }; };
function sectorOf(s, cash) {
  const name = text(s?.name, 40) || (cash ? 'מזומן' : 'סקטור בלי שם'), colour = Math.round(number(s?.color, COLOURS) || 0);
  return { id: cash ? CASH : text(s?.id, 40), name, icon: Object.hasOwn(SECTOR_ICONS, s?.icon) ? s.icon : cash ? 'banknote' : suggestIcon(name) || NO_ICON, ownIcon: s?.ownIcon === true, color: colour || (cash ? 7 : 1), target: targetOf(s?.target), locked: s?.locked === true, note: text(s?.note, 600) };
}
function planOf(raw) {
  const sectors = [], papers = [], caps = [], seen = new Set();
  for (const s of list(raw.sectors)) {
    if (!isObj(s)) continue;
    const one = sectorOf(s, s.id === CASH);
    if (!one.id || seen.has(one.id)) one.id = newId('s');
    if (s.id === CASH && seen.has(CASH)) continue;
    seen.add(one.id); sectors.push(one);
  }
  if (!seen.has(CASH)) sectors.push(sectorOf({}, true));
  const symbols = new Set();
  for (const p of list(raw.papers)) {
    const symbol = E.cleanSymbol(p?.symbol);
    if (!symbol || symbols.has(symbol)) continue;   // a paper is in one sector only
    symbols.add(symbol);
    papers.push({ symbol, sectorId: p.sectorId !== CASH && sectors.some(s => s.id === p.sectorId) ? p.sectorId : null, name: text(p.name, 80), market: E.MARKETS[p.market] ? p.market : '', entry: percent(p.entry), target: percent(p.target), cap: percent(p.cap), state: STATES[p.state] ? p.state : 'watch', note: text(p.note, 600) });
  }
  for (const c of list(raw.caps)) if (isObj(c)) caps.push({ id: text(c.id, 40) || newId('c'), name: text(c.name, 40) || 'תקרה משותפת', limit: percent(c.limit), sectorIds: [...new Set(list(c.sectorIds))].filter(id => sectors.some(s => s.id === id)) });
  const d = raw.defaults, count = Math.round(number(d?.count, 1000) || 0);
  return { id: text(raw.id, 40) || newId('p'), name: text(raw.name, 40) || 'תוכנית', defaults: { entry: percent(d?.entry), cap: percent(d?.cap), count: count || null }, tolerance: percent(raw.tolerance) ?? TOLERANCE, caps, sectors, papers };
}
/** Saved by a later version of the site: shown as such, and never written over. */
export const isNewer = raw => isObj(raw) && Number(raw.version) > VERSION;
/** Anything that was saved, as a valid state. What cannot be read is left out, never guessed. */
export function normalize(raw) {
  const plans = [], ids = new Set();
  if (isObj(raw) && !isNewer(raw)) for (const p of list(raw.plans)) { if (!isObj(p)) continue; const plan = planOf(p); if (ids.has(plan.id)) plan.id = newId('p'); ids.add(plan.id); plans.push(plan); }
  return { version: VERSION, activeId: plans.find(p => p.id === raw?.activeId)?.id ?? plans[0]?.id ?? null, plans };
}
export const activePlan = state => state.plans.find(p => p.id === state.activeId) || null;

// ── Plans ──
export const emptyPlan = (name = 'התוכנית שלי') => planOf({ name });
export function templatePlan(name) {
  let plan = emptyPlan(name);
  for (const n of TEMPLATE) plan = addSector(plan, n).plan;
  return plan;
}
/** From what is held: the sectors written on the papers, with today's weights as targets when all of them are known. */
export function planFromHoldings(calc, name) {
  let plan = emptyPlan(name);
  for (const h of calc.holdings) {
    const sector = h.sector.trim() || (h.market === 'CRYPTO' ? 'קריפטו' : '');
    let at = sector && plan.sectors.find(s => s.id !== CASH && s.name === sector.slice(0, 40))?.id;
    if (sector && !at) { const made = addSector(plan, sector); plan = made.plan; at = made.id; }
    plan = assign(plan, h, at || null);
  }
  const now = compare(plan, calc);
  if (now.total !== null) plan = { ...plan, sectors: plan.sectors.map(s => { const w = now.sectors.find(x => x.id === s.id).weight; return { ...s, target: w >= 0 ? targetOf({ by: 'pct', value: round2(Math.min(100, w)) }) : null }; }) };
  return plan;
}
export const addPlan = (state, plan) => ({ ...state, plans: [...state.plans, plan], activeId: state.activeId ?? plan.id });
export const changePlan = (state, id, change) => ({ ...state, plans: state.plans.map(p => (p.id === id ? planOf(change(p)) : p)) });
export const copyPlan = (state, id) => { const p = state.plans.find(x => x.id === id), copy = planOf({ ...p, id: newId('p'), name: `${p.name.slice(0, 33)} (עותק)` }); return { state: { ...state, plans: [...state.plans, copy] }, id: copy.id }; };
export function removePlan(state, id) {
  const plans = state.plans.filter(p => p.id !== id);
  return { ...state, plans, activeId: state.activeId === id ? plans[0]?.id ?? null : state.activeId };
}

// ── Sectors ──
/** The colour that is used least, the first of them in the order of the charts. */
export function nextColour(sectors) {
  const used = Array.from({ length: COLOURS }, (_, i) => sectors.filter(s => s.color === i + 1).length);
  return used.indexOf(Math.min(...used)) + 1;
}
export function addSector(plan, name = 'סקטור חדש') {
  const made = sectorOf({ id: newId('s'), name, color: nextColour(plan.sectors) }), at = plan.sectors.findIndex(s => s.id === CASH), sectors = [...plan.sectors];
  // Before the cash, when the cash is still at the end.
  sectors.splice(at === sectors.length - 1 ? at : sectors.length, 0, made);
  return { plan: { ...plan, sectors }, id: made.id };
}
export function patchSector(plan, id, patch) {
  return { ...plan, sectors: plan.sectors.map(s => {
    if (s.id !== id) return s;
    const next = { ...s, ...patch, id };
    if (patch.icon) next.ownIcon = true;
    else if (patch.name !== undefined && !s.ownIcon && id !== CASH) next.icon = suggestIcon(patch.name) || s.icon;
    return sectorOf(next, id === CASH);
  }) };
}
/** A copy has everything but the papers: a paper is in one sector only. */
export function copySector(plan, id) {
  const at = plan.sectors.findIndex(s => s.id === id), s = plan.sectors[at];
  if (!s || id === CASH) return { plan, id };
  const made = { ...s, id: newId('s'), name: `${s.name.slice(0, 33)} (עותק)` }, sectors = [...plan.sectors];
  sectors.splice(at + 1, 0, made);
  return { plan: { ...plan, sectors }, id: made.id };
}
/** to: the sector its papers move to, or null to leave them without one. Their sizes and notes stay with them. */
export function removeSector(plan, id, to = null) {
  if (id === CASH) return plan;
  const goes = to !== id && to !== CASH && plan.sectors.some(s => s.id === to) ? to : null;
  return { ...plan, sectors: plan.sectors.filter(s => s.id !== id), papers: plan.papers.map(p => (p.sectorId === id ? { ...p, sectorId: goes } : p)), caps: plan.caps.map(c => ({ ...c, sectorIds: c.sectorIds.filter(x => x !== id) })) };
}
export function moveSector(plan, id, to) {
  const from = plan.sectors.findIndex(s => s.id === id), at = Math.max(0, Math.min(plan.sectors.length - 1, to));
  if (from < 0 || from === at) return plan;
  const sectors = plan.sectors.filter(s => s.id !== id);
  sectors.splice(at, 0, plan.sectors[from]);
  return { ...plan, sectors };
}

// ── Papers ──
/** Puts a paper in a sector (null: in none), a new one or one that is already in the plan. */
export function assign(plan, paper, sectorId) {
  const symbol = E.cleanSymbol(paper.symbol), was = plan.papers.find(p => p.symbol === symbol), to = sectorId !== CASH && plan.sectors.some(s => s.id === sectorId) ? sectorId : null;
  if (!symbol || was?.sectorId === to) return plan;
  // At the end of the sector it came to.
  return { ...plan, papers: [...plan.papers.filter(p => p !== was), was ? { ...was, sectorId: to } : { symbol, sectorId: to, name: text(paper.name, 80), market: E.MARKETS[paper.market] ? paper.market : '', entry: null, target: null, cap: null, state: 'watch', note: '' }] };
}
export const patchPaper = (plan, symbol, patch) => ({ ...plan, papers: plan.papers.map(p => (p.symbol === symbol ? { ...p, ...patch, symbol } : p)) });
export const removePaper = (plan, symbol) => ({ ...plan, papers: plan.papers.filter(p => p.symbol !== symbol) });
export function sectorOfPaper(plan, symbol) {
  const id = plan?.papers.find(p => p.symbol === symbol)?.sectorId;
  return (id && plan.sectors.find(s => s.id === id)) || null;
}

// ── Targets ──
/** The total that weights are counted from, or null with what is missing for it. */
export function basis(calc) {
  const prices = calc.holdings.filter(h => h.price === null).map(h => h.symbol), rate = calc.usdIls === null;
  return { total: calc.totalIls !== null && calc.totalIls > 0 ? calc.totalIls : null, prices, rate, empty: calc.totalIls !== null && calc.totalIls <= 0 };
}
export const targetPct = (t, total) => (!t ? null : t.by === 'pct' ? t.value : total ? t.value * 1e4 / total : null);
export const targetIls = (t, total) => (!t ? null : t.by === 'ils' ? Math.round(t.value * 100) : total ? Math.round(t.value * total / 100) : null);
/** What was given out, in percent. null when a target in shekels cannot be told as a percent. Over 100 is allowed, and left is then below zero. */
export function allocation(plan, total) {
  let sum = 0;
  for (const { target } of plan.sectors) { if (!target) continue; const p = targetPct(target, total); if (p === null) return { sum: null, left: null }; sum += p; }
  sum = round2(sum);
  return { sum, left: round2(100 - sum) };
}
/** Gives what is left to the sectors that are not locked, by their present proportions, or evenly when all of them are zero.
 *  Each target stays in the unit it was typed in. Returns the plan itself when there is nothing to give, or nobody to give it to. */
export function distribute(plan, total) {
  const { left } = allocation(plan, total), open = plan.sectors.filter(s => !s.locked);
  if (!(left > 0) || !open.length) return plan;
  const size = open.map(s => targetPct(s.target, total) || 0), sum = size.reduce((a, b) => a + b, 0);
  // In hundredths of a percent; those that are lost by rounding go to the largest remainders, so the sum is exact.
  const units = Math.round(left * 100), raw = size.map(v => units * (sum ? v / sum : 1 / open.length)), give = raw.map(Math.floor);
  raw.map((v, i) => [v - give[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, units - give.reduce((a, b) => a + b, 0)).forEach(([, i]) => { give[i]++; });
  return { ...plan, sectors: plan.sectors.map(s => {
    const i = open.indexOf(s);
    if (i < 0 || !give[i]) return s;
    return { ...s, target: s.target?.by === 'ils' ? { by: 'ils', value: Math.round(s.target.value + give[i] / 1e4 * total / 100) } : { by: 'pct', value: round2(size[i] + give[i] / 100) } };
  }) };
}

// ── The plan beside what is held ──
const EPS = 1e-6;
/** none: no target · unknown: something is missing · ok: inside the tolerance · short / over */
function statusOf(weight, target, tolerance) {
  if (target === null) return 'none';
  if (weight === null) return 'unknown';
  const gap = target - weight;
  return Math.abs(gap) <= tolerance + EPS ? 'ok' : gap > 0 ? 'short' : 'over';
}
/** value: null when a price in it is missing, and then known is what the others come to. */
function valueOf(holdings) {
  const missing = holdings.filter(h => h.valueIls === null).map(h => h.symbol), known = holdings.reduce((s, h) => s + (h.valueIls ?? 0), 0);
  return { value: missing.length ? null : known, known, missing };
}
export function compare(plan, calc) {
  const base = basis(calc), { total } = base, held = new Map(calc.holdings.map(h => [h.symbol, h])), share = v => (v === null || !total ? null : v / total * 100);
  const paperOf = (p, h) => {
    const value = h ? h.valueIls : 0, weight = share(value), cap = p?.cap ?? plan.defaults.cap;
    return { symbol: p?.symbol || h.symbol, name: h?.name || p?.name || '', market: h?.market || p?.market || '', planned: !!p, held: !!h, state: h ? 'held' : p.state, value, weight, note: p?.note || '',
      entry: p?.entry ?? plan.defaults.entry, target: p?.target ?? null, cap, own: { entry: p?.entry ?? null, target: p?.target ?? null, cap: p?.cap ?? null },
      status: statusOf(weight, p?.target ?? null, plan.tolerance), overCap: weight !== null && cap !== null && weight > cap + EPS };
  };
  const sectors = plan.sectors.map(s => {
    const cash = s.id === CASH, papers = cash ? [] : plan.papers.filter(p => p.sectorId === s.id).map(p => paperOf(p, held.get(p.symbol)));
    const money = cash ? { value: calc.cashIls ?? (calc.cash.USD ? null : calc.cash.ILS), known: calc.cash.ILS, missing: [] } : valueOf(papers.filter(p => p.held).map(p => held.get(p.symbol)));
    const weight = share(money.value), pct = targetPct(s.target, total), ils = targetIls(s.target, total), planned = round2(papers.reduce((sum, p) => sum + (p.target ?? 0), 0));
    return { ...s, cash, papers, ...money, weight, targetPct: pct, targetIls: ils, gapPct: pct === null || weight === null ? null : pct - weight, gapIls: ils === null || money.value === null ? null : ils - money.value,
      status: !s.target ? 'none' : pct === null ? 'unknown' : statusOf(weight, pct, plan.tolerance), papersPct: planned, papersOver: pct !== null && planned > pct + EPS, negative: cash && (calc.cash.ILS < 0 || calc.cash.USD < 0) };
  });
  // Held and in no sector, or written in the plan and left without one.
  const known = new Map(plan.papers.map(p => [p.symbol, p])), loose = [...calc.holdings.filter(h => !known.get(h.symbol)?.sectorId).map(h => paperOf(known.get(h.symbol), h)), ...plan.papers.filter(p => !p.sectorId && !held.has(p.symbol)).map(p => paperOf(p))];
  const rest = valueOf(loose.filter(p => p.held).map(p => held.get(p.symbol)));
  const caps = plan.caps.map(c => {
    const of = sectors.filter(s => c.sectorIds.includes(s.id)), all = k => (of.some(s => s[k] === null && (k === 'weight' || s.target)) ? null : of.reduce((sum, s) => sum + (s[k] ?? 0), 0)), weight = all('weight'), target = all('targetPct');
    return { ...c, weight, target, over: c.limit !== null && weight !== null && weight > c.limit + EPS, targetOver: c.limit !== null && target !== null && target > c.limit + EPS };
  });
  const count = calc.holdings.length, max = plan.defaults.count;
  return { ...base, sectors, loose: { papers: loose, held: loose.filter(p => p.held).length, ...rest, weight: share(rest.value) }, caps, count, countOver: max !== null && count > max, ...allocation(plan, total) };
}
/** What a buy that is being typed would do. Warns only: nothing here stops it. The fee leaves the portfolio, and the rest moves from cash to the paper. */
export function afterBuy(plan, calc, { symbol, market, qty, price, fee = 0 }) {
  symbol = E.cleanSymbol(symbol);
  if (!symbol || !(qty > 0) || !(price > 0)) return null;
  const now = compare(plan, calc), at = sectorOfPaper(plan, symbol), sector = at && now.sectors.find(s => s.id === at.id), rate = E.MARKETS[market]?.currency === 'ILS' ? 1 : calc.usdIls;
  if (now.total === null || rate === null) return { sector, missing: { prices: now.prices, rate: now.rate, empty: now.empty } };
  const add = E.cents(qty * price) * rate, total = now.total - E.cents(fee) * rate, share = v => v / total * 100, h = calc.holdings.find(x => x.symbol === symbol), p = plan.papers.find(x => x.symbol === symbol);
  const paper = share((h?.valueIls ?? 0) + add), cap = p?.cap ?? plan.defaults.cap, count = now.count + (h ? 0 : 1), out = { sector, missing: null, paper, cap, capLeft: cap === null ? null : cap - paper, count, countOver: plan.defaults.count !== null && count > plan.defaults.count };
  if (!sector) return out;
  const weight = share(sector.value + add), target = targetPct(sector.target, total);
  return { ...out, weight, target, targetLeft: target === null ? null : target - weight,
    caps: now.caps.filter(c => c.limit !== null && c.sectorIds.includes(sector.id)).map(c => ({ name: c.name, limit: c.limit, weight: c.weight + share(add) })).filter(c => c.weight > c.limit + EPS) };
}
/** For the position calculator: how much more of a paper of the plan may be bought until its cap. null when it is not in the plan, or has no cap. */
export function capRoom(plan, calc, symbol) {
  const p = plan?.papers.find(x => x.symbol === E.cleanSymbol(symbol)), cap = p ? p.cap ?? plan.defaults.cap : null;
  if (cap === null) return null;
  const { total, prices, rate } = basis(calc), held = calc.holdings.find(h => h.symbol === p.symbol)?.valueIls ?? 0;
  if (total === null) return { cap, room: null, held: null, prices, rate };
  const most = Math.round(total * cap / 100);
  return { cap, held, most, room: Math.max(0, most - held) };
}

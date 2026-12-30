// The strategies of the user: what each one is, and whether it works. A strategy is written down before it is used, one is chosen for
// an entry, and it is measured against entries on random days. Only tests decide; practice is counted beside them. Pure.

// ── A random entry ──
// What an entry on a random day brought, in R, by the side, the days it may be held, the distance of the stop (%) and the target in R.
// Measured on 27.12.2026: 30 random days of each of the 475 companies that are drawn (training-papers.js), in the years each may be drawn, with play() and no choice at all.
const HOLDS = [60, 120, 250], STOPS = [2, 4, 7, 12, 20], GOALS = [1, 2, 3, 5];
const RANDOM = {
  1: [
    [[-0.01, 0.05, 0.08, 0.15], [0.05, 0.1, 0.13, 0.18], [0.09, 0.14, 0.17, 0.2], [0.11, 0.15, 0.17, 0.18], [0.11, 0.13, 0.14, 0.14]],
    [[-0.01, 0.05, 0.08, 0.15], [0.05, 0.1, 0.15, 0.23], [0.1, 0.18, 0.22, 0.27], [0.14, 0.2, 0.23, 0.26], [0.16, 0.19, 0.21, 0.22]],
    [[-0.01, 0.05, 0.08, 0.15], [0.05, 0.1, 0.16, 0.26], [0.1, 0.19, 0.27, 0.37], [0.15, 0.25, 0.32, 0.43], [0.2, 0.29, 0.36, 0.41]],
  ],
  '-1': [
    [[-0.05, -0.07, -0.11, -0.17], [-0.06, -0.12, -0.17, -0.23], [-0.09, -0.15, -0.18, -0.21], [-0.11, -0.16, -0.17, -0.18], [-0.11, -0.13, -0.14, -0.14]],
    [[-0.05, -0.07, -0.11, -0.17], [-0.06, -0.13, -0.18, -0.27], [-0.1, -0.17, -0.23, -0.28], [-0.14, -0.22, -0.24, -0.28], [-0.16, -0.2, -0.22, -0.23]],
    [[-0.05, -0.07, -0.11, -0.17], [-0.06, -0.13, -0.18, -0.28], [-0.1, -0.18, -0.26, -0.33], [-0.15, -0.26, -0.31, -0.38], [-0.2, -0.27, -0.32, -0.34]],
  ],
};
// Between two measured places the value lies between theirs; past the last one it stays as it is there.
function place(list, v) {
  const x = Math.max(list[0], Math.min(list.at(-1), v)), i = Math.max(1, list.findIndex(q => q >= x));
  return [i, (x - list[i - 1]) / (list[i] - list[i - 1])];
}
/** What a random entry with the same side, stop, target and time brings on average. */
export function randomR(r) {
  const risk = Math.abs(r.entry - r.stop), [i, a] = place(STOPS, 100 * risk / r.entry), [j, b] = place(GOALS, Math.abs(r.target - r.entry) / risk);
  const t = RANDOM[r.side > 0 ? 1 : -1][Math.max(0, HOLDS.findLastIndex(h => (r.hold || 60) >= h))], mix = k => t[k][j - 1] * (1 - b) + t[k][j] * b;
  return mix(i - 1) * (1 - a) + mix(i) * a;
}
export const entered = r => r.act === 'enter' && !['unfilled', 'void'].includes(r.out.kind);
/** The entry by itself: a managed position counts as if it was sold at its first target, so that managing it does not help or hurt the strategy. */
export const entryR = r => (r.managed && Number.isFinite(r.out.fixed) ? r.out.fixed : r.out.r);

// ── Does it work ──
export const EARLY = 20, ENOUGH = 60;        // entries before anything is said, and before a strategy can be proven
// How far over chance, in standard errors. Checked with random entries that were looked at after each one, up to 200: about 1 in 100 passed
// PROVEN, and with an advantage of half an R 4 of 5 passed it within 100 entries.
const PROVEN = 2.8, HINT = 1.5, MANY = 3.5;  // MANY: when the best of dozens of groups is the one that is looked at
export const STATES = { early: 'מוקדם לדעת', open: 'עוד לא ברור', hint: 'כיוון מבטיח', holds: 'מחזיק מעמד', weak: 'לא עובד עד עכשיו' };
const mean = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
/** A set of entries against random ones like them: { n, avg, random, edge, state, manage }. manage: what the user's own managing added to an entry. */
export function study(rounds, many = false) {
  const l = rounds.filter(entered), d = l.map(r => entryR(r) - randomR(r)), n = l.length, edge = mean(d), own = l.filter(r => r.managed && Number.isFinite(r.out.fixed));
  const sd = n > 1 ? Math.sqrt(d.reduce((s, x) => s + (x - edge) ** 2, 0) / (n - 1)) : 0, t = sd ? edge / (sd / Math.sqrt(n)) : 0;
  const state = n < EARLY ? 'early' : n >= ENOUGH && t >= (many ? MANY : PROVEN) ? 'holds' : t >= HINT ? 'hint' : t <= -HINT || n >= 2 * ENOUGH && t < 0.5 ? 'weak' : 'open';
  return { n, avg: mean(l.map(entryR)), random: mean(l.map(randomR)), edge, state, manage: mean(own.map(r => r.out.r - r.out.fixed)) };
}

// ── The strategies ──
export const MOST_RULES = 6;
// To begin with: each opens in the form, to be worded by the user before it is kept.
export const EXAMPLES = [
  { name: 'פריצה', side: 1, rules: ['סגירה מעל השיא של 20 הימים האחרונים', 'המחיר מעל ממוצע 200', 'הסטופ מתחת לאזור הפריצה'] },
  { name: 'תיקון במגמה', side: 1, rules: ['ממוצע 50 מעל ממוצע 200', 'המחיר ירד לאזור ממוצע 50', 'נר עלייה אחרי הירידה'] },
  { name: 'היפוך מתמיכה', side: 1, rules: ['המחיר באזור שכבר עצר ירידה בעבר', 'RSI מתחת ל־35', 'נר היפוך כלפי מעלה'] },
  { name: 'שבירה', side: -1, rules: ['סגירה מתחת לשפל של 20 הימים האחרונים', 'המחיר מתחת לממוצע 200', 'הסטופ מעל אזור השבירה'] },
];
const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const cleanRules = l => (Array.isArray(l) ? l : []).map(x => text(x, 90)).filter(Boolean).slice(0, MOST_RULES);
/** The saved strategies: [{ id, name, side: 1 long, -1 short, 0 both, rules, v, old }]. v goes up when the rules change; old: put away. */
export const goodPlans = l => (Array.isArray(l) ? l : []).filter(p => p && typeof p.id === 'string' && text(p.name, 40) && [1, -1, 0].includes(p.side))
  .map(p => ({ id: p.id, name: text(p.name, 40), side: p.side, rules: cleanRules(p.rules), v: Number.isInteger(p.v) && p.v > 0 ? p.v : 1, ...(p.old ? { old: true } : {}) }));
/** What is kept with an entry: { id, v, ok: were all the rules there, miss: the words of those that were not (kept since 30.12.2026), sure: 1 to 3 }, or null. */
export const goodIdea = i => (i && typeof i.id === 'string' && i.id && Number.isInteger(i.v) ? { id: i.id, v: i.v, ok: i.ok === true, ...(cleanRules(i.miss).length ? { miss: cleanRules(i.miss) } : {}), ...([1, 2, 3].includes(i.sure) ? { sure: i.sure } : {}) } : null);
export const plansFor = (plans, side) => plans.filter(p => !p.old && (!p.side || p.side === side));
/** The entries of a strategy by its rules of today; those of its earlier rules stay in the log and are not counted. */
export const roundsOf = (plan, rounds) => rounds.filter(r => entered(r) && r.idea?.id === plan.id && r.idea.v === plan.v);
/** A strategy with its result: { plan, test, practice, kept, broke, sure }. tests, practice: rounds. kept, broke: the entries of tests in which all the rules were there, and the others. */
export function planStudy(plan, tests, practice) {
  const l = roundsOf(plan, tests);
  return { plan, test: study(l), practice: study(roundsOf(plan, practice)), kept: study(l.filter(r => r.idea.ok)), broke: study(l.filter(r => !r.idea.ok)), sure: [1, 2, 3].map(k => study(l.filter(r => r.idea.sure === k))) };
}
const RANK = ['holds', 'hint', 'open', 'early', 'weak'];
export const ranked = list => list.toSorted((a, b) => RANK.indexOf(a.test.state) - RANK.indexOf(b.test.state) || (b.test.edge ?? -Infinity) - (a.test.edge ?? -Infinity));
/** What an edit changed: 'side', 'rules' or '' (neither, a name at most). */
export const changeOf = (plan, { side, rules }) => (side !== plan.side ? 'side' : cleanRules(rules).join('\n') !== plan.rules.join('\n') ? 'rules' : '');
/** A strategy after it was edited. Another side is another strategy, and its count begins again; so are other rules, unless the user says it is the same one (same). */
export const edited = (plan, { name, side, rules, same = false }) => { const n = goodPlans([{ ...plan, name, side, rules }])[0], c = changeOf(plan, { side, rules }); return n && { ...n, v: c === 'side' || c === 'rules' && !same ? plan.v + 1 : plan.v }; };

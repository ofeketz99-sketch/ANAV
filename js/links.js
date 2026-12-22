// Links between screens: a field of a calculator that takes its value from another screen, and follows it.
// store.links = { calculator: { field: 'screen.value' } }. Pure functions, no DOM; app.js reads the values.
export const LINKABLE = {
  mortgage: ['price', 'equity', 'extra'], savings: ['initial', 'monthly', 'goal'], index: ['goal', 'initial', 'monthly'],
  budget: ['income', 'housing', 'bills', 'living', 'spending', 'savings'], loan: ['principal', 'extra'], position: ['account'],
};
// What each calculator can give: id → name, and how to read it from its values and its result (null: no result now).
export const GIVES = {
  mortgage: { payment: ['החזר חודשי', (v, r) => r?.kpis[0][1]], principal: ['סכום ההלוואה', (v, r) => r?.kpis[1][1]], equity: ['הון עצמי', v => v.equity], price: ['מחיר הדירה', v => v.price] },
  savings: { value: ['שווי בסוף התקופה', (v, r) => r?.kpis[0][1]], monthly: ['הפקדה חודשית', v => v.monthly], goal: ['יעד החיסכון', v => v.goal] },
  index: { value: ['שווי תיק משוער', (v, r) => r?.kpis[0][1]], real: ['שווי בכסף של היום', (v, r) => r?.kpis[3][1]], monthly: ['השקעה חודשית', v => v.monthly] },
  loan: { payment: ['החזר חודשי', (v, r) => r?.kpis[0][1]], principal: ['סכום ההלוואה', v => v.principal] },
  budget: { left: ['יתרה פנויה בחודש', v => Math.max(0, v.income - v.housing - v.bills - v.living - v.spending - v.savings)], savings: ['הפרשה חודשית לחיסכון', v => v.savings], income: ['הכנסה נטו', v => v.income] },
  position: { value: ['שווי הפוזיציה', (v, r) => r?.kpis[1][1]] },
};
export const screenOf = source => String(source).split('.')[0];

// Links as stored, without anything this version does not know.
export function linksOf(store, key) {
  const saved = store.links?.[key];
  if (!saved || typeof saved !== 'object') return {};
  return Object.fromEntries(Object.entries(saved).filter(([field, source]) => {
    if (!LINKABLE[key]?.includes(field) || typeof source !== 'string') return false;
    const [screen, id] = source.split('.');
    return screen === 'portfolio' || screen === 'budgets' || !!GIVES[screen]?.[id];
  }));
}
// Whether `key` takes a value, directly or through others, from `from`.
export function dependsOn(store, key, from, seen = new Set()) {
  if (key === from) return true;
  if (seen.has(key)) return false;
  seen.add(key);
  return Object.values(linksOf(store, key)).some(s => dependsOn(store, screenOf(s), from, seen));
}
// A screen may feed `key` only if it does not itself lean on `key`: otherwise the two would chase each other.
export const canFeed = (store, screen, key) => !dependsOn(store, screen, key);
// Who takes a value from this screen: [[calculator, field], …].
export const takersOf = (store, screen) => Object.keys(LINKABLE).flatMap(k => Object.entries(linksOf(store, k)).filter(([, s]) => screenOf(s) === screen).map(([f]) => [k, f]));


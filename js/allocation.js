// Monthly savings split into named goals. The goals add up to the savings figure of the budget, never more than the limit.
// The expenses of the budget are split by the same rules, into items (`word` is what one is called).
// Pure: no storage, no DOM. Ported from ANAV-OLD scripts/src/98-allocation-planner.js (rules unchanged, plain functions).
export const MAX_GOALS = 24;

const cents = v => Math.round(Math.max(0, Number(v) || 0) * 100);
const clean = (v, limit) => Math.min(limit, cents(v) / 100);

// Stored goals: at most MAX_GOALS, names cut to 60 characters, and the total held to the limit (later goals get what is left).
// Version 2 keeps an amount per goal. An older file (version 1) kept shares (pct) of one total: that total, or the budget's
// savings when it was linked to the budget, is split by the shares, the last goal taking the rounding, as the old site does.
export function normalize(raw, limit, budgetSavings = 0, word = 'יעד') {
  const rows = raw && Array.isArray(raw.items) ? raw.items.slice(0, MAX_GOALS) : [];
  let amounts;
  if (raw?.version === 2) amounts = rows.map(x => cents(clean(x?.amount, limit)));
  else {
    const weights = rows.map(x => Math.max(0, Number(x?.pct) || 0));
    const sum = weights.reduce((a, b) => a + b, 0);
    const whole = cents(clean(raw?.linkedToBudget ? budgetSavings : raw?.amount, limit));
    let rest = whole;
    amounts = rows.map((_, i) => {
      const c = i === rows.length - 1 ? rest : Math.min(rest, Math.round(whole * (sum ? weights[i] / sum : 1 / rows.length)));
      rest -= c;
      return c;
    });
  }
  let left = cents(limit);
  const items = rows.map((x, i) => {
    const want = Math.min(left, amounts[i]);
    left -= want;
    return { id: i + 1, name: typeof x?.name === 'string' ? x.name.slice(0, 60) : `${word} ${i + 1}`, amount: want / 100 };
  });
  return { version: 2, items };
}

export const total = items => items.reduce((sum, x) => sum + cents(x.amount), 0) / 100;

// What is still free for one goal: the limit, less the other goals.
export const remaining = (items, id, limit) => {
  const others = items.filter(x => x.id !== id).reduce((s, x) => s + cents(x.amount), 0);
  return Math.max(0, cents(limit) - others) / 100;
};

// Changes one goal's name or amount. An amount is held to what is free for that goal.
export function update(items, id, patch, limit) {
  return items.map(x => {
    if (x.id !== id) return x;
    const next = { ...x };
    if ('name' in patch) next.name = String(patch.name ?? '').slice(0, 60);
    if ('amount' in patch) next.amount = Math.min(remaining(items, id, limit), clean(patch.amount, limit));
    return next;
  });
}

export function add(items, word = 'יעד') {
  if (items.length >= MAX_GOALS) return { error: 'יש יותר מדי יעדים' };
  const id = items.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  return { items: [...items, { id, name: `${word} ${items.length + 1}`, amount: 0 }] };
}

export const remove = (items, id) => items.filter(x => x.id !== id);

// The goals shown as shares of the total (the bar), in the order of the list.
export function shares(items) {
  const sum = total(items);
  return items.map(x => ({ id: x.id, name: x.name, amount: x.amount, share: sum ? (100 * x.amount) / sum : 0 }));
}

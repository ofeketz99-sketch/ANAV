// Currencies: their signs, and moving an amount from one to another. Rates are shekels for one unit ({ USD: 3.6, … }).
// Pure functions, no DOM. An unknown rate gives null, never a guess.
export const CURRENCIES = { ILS: ['₪', 'שקל'], USD: ['$', 'דולר'], EUR: ['€', 'אירו'], GBP: ['£', 'ליש״ט'] };
export const signOf = cur => (CURRENCIES[cur] || CURRENCIES.ILS)[0];
const rateOf = (cur, rates) => (cur === 'ILS' ? 1 : Number(rates?.[cur]) > 0 ? Number(rates[cur]) : null);
export function convert(v, from, to, rates) {
  if (!Number.isFinite(v)) return null;
  if (from === to) return v;
  const a = rateOf(from, rates), b = rateOf(to, rates);
  return a === null || b === null ? null : v * a / b;
}

// Which currencies each screen can be in. The calculators and the growth screen hold typed numbers: the currency is what
// they are in, and nothing is converted. The investments and the budget hold real data: it is shown converted.
// Shekels and dollars only, everywhere (the user's choice, 26.12.2026). The first is the one a screen starts with.
const BOTH = ['ILS', 'USD'];
export const SHEET_MONEY = {
  mortgage: BOTH, savings: BOTH, index: BOTH, loan: BOTH, budget: BOTH, position: BOTH, growth: ['USD', 'ILS'],
  holdings: BOTH, budgets: BOTH,
};
export function currencyOf(settings, sheet) {
  const list = SHEET_MONEY[sheet] || ['ILS'], chosen = settings?.currency?.[sheet];
  return list.includes(chosen) ? chosen : list[0];
}

// Today's rates from the European Central Bank (the source the investments already use for the dollar).
export async function fetchRates(fetchFn = fetch) {
  const res = await fetchFn('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=ILS,USD,GBP');
  if (!res.ok) throw new Error('השרת לא ענה');
  const { rates, date } = await res.json();
  if (![rates?.ILS, rates?.USD, rates?.GBP].every(v => v > 0)) throw new Error('תשובה לא תקינה');
  const r = v => Number(v.toFixed(4));
  return { EUR: r(rates.ILS), USD: r(rates.ILS / rates.USD), GBP: r(rates.ILS / rates.GBP), date };
}

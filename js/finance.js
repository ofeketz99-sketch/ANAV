// Core financial math, ported unchanged from ANAV-OLD scripts/src/30-financial-math.js.
// Same formulas, same inputs, same outputs. Pure functions, no DOM.

export const LIMITS = { first: 0.75, upgrade: 0.70, invest: 0.50 };

// Monthly payment of a loan: principal, annual rate in percent, number of months.
export function annuity(principal, annualRate, n) {
  if (principal <= 0) return 0;
  const r = annualRate / 1200;
  return r === 0 ? principal / n : principal * r / (1 - Math.pow(1 + r, -n));
}

// Loan schedule: base payment, the payment with an extra amount, total interest, months to pay off,
// balance per year (series) and balance per month (monthlySeries).
export function schedule(principal, annualRate, years, extra) {
  const maxMonths = Math.round(years * 12);
  const base = annuity(principal, annualRate, maxMonths);
  const payment = base + extra;
  const r = annualRate / 1200;
  let balance = principal, totalInterest = 0, months = 0;
  const series = [principal], monthlySeries = [principal];
  while (balance > 0.00001 && months < maxMonths + 1) {
    const interest = balance * r;
    totalInterest += interest;
    balance = Math.max(0, balance + interest - payment);
    months++;
    monthlySeries.push(balance);
    if (months % 12 === 0 || balance === 0) series.push(balance);
    if (payment <= interest) break;
  }
  if (series[series.length - 1] !== 0 && balance < 1) series.push(0);
  return { base, payment, interest: totalInterest, months, series, monthlySeries };
}

// Future value of savings: s = { initial, monthly, years, inflation }, events = [{ month, type: 'monthly'|'once', amount }].
export function futureValue(s, annual, fee = 0, events = [], goal = null) {
  const mrate = Math.pow((1 + annual / 100) * (1 - fee / 100), 1 / 12) - 1;
  const byMonth = new Map();
  for (const event of events) {
    if (event.month > Math.round(s.years * 12)) continue;
    if (!byMonth.has(event.month)) byMonth.set(event.month, []);
    byMonth.get(event.month).push(event);
  }
  let balance = s.initial, contributed = s.initial, monthly = s.monthly;
  const totalMonths = Math.round(s.years * 12);
  let inflationBasis = s.initial * Math.pow(1 + (Number(s.inflation) || 0) / 100, totalMonths / 12);
  let reachedMonth = goal !== null && balance >= goal ? 0 : null;
  const series = [balance], monthlySeries = [balance], contributionSeries = [contributed];
  for (let i = 1; i <= totalMonths; i++) {
    const changes = byMonth.get(i) || [];
    for (const e of changes) if (e.type === 'monthly') monthly = e.amount;
    const extra = changes.filter(e => e.type === 'once').reduce((sum, e) => sum + e.amount, 0);
    balance = balance * (1 + mrate) + monthly + extra;
    contributed += monthly + extra;
    if (Number.isFinite(s.inflation)) inflationBasis += (monthly + extra) * Math.pow(1 + s.inflation / 100, (totalMonths - i) / 12);
    monthlySeries.push(balance); contributionSeries.push(contributed);
    if (reachedMonth === null && goal !== null && balance >= goal) reachedMonth = i;
    if (i % 12 === 0) series.push(balance);
  }
  return { value: balance, series, monthlySeries, contributionSeries, contributed, reachedMonth, inflationBasis };
}

// Goal lock: the monthly deposit that reaches the goal, from the same formula as futureValue.
// initial·(1+m)^n + monthly·((1+m)^n − 1)/m = goal, with m the monthly rate after fees.
export function solveMonthly(s, annual, fee = 0) {
  const n = Math.round(s.years * 12);
  const m = Math.pow((1 + annual / 100) * (1 - fee / 100), 1 / 12) - 1;
  const grown = Math.pow(1 + m, n);
  const needed = s.goal - s.initial * grown;
  const monthly = Math.abs(m) < 1e-12 ? needed / n : (needed * m) / (grown - 1);
  return Math.max(0, Math.ceil(monthly)); // rounded up, so the goal is reached, not missed by a few shekels
}

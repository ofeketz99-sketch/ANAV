// The calculators: their fields (name, label, min, max, step, default, unit) and what each one computes.
// Values and defaults come from ANAV-OLD scripts/src/05-config.js. The maths is in finance.js.
import { schedule, futureValue } from './finance.js';
import { positionMarkets, positionModeFields } from './position.js';
import { computePosition } from './position-view.js';
import { signOf } from './money.js';
import { yearLabel } from './goal-lock.js';

export const loanTermYears = s => (Number.isFinite(s?.months) ? s.months / 12 : (Number.isFinite(s?.years) ? s.years : 5));

// The parts of the budget that can be split, by their field, as the chart and the table call them.
export const BUDGET_PARTS = { housing: 'דיור', bills: 'חשבונות', living: 'מחיה ותחבורה', spending: 'בזבוזים', savings: 'חיסכון' };
export const YEARLY_PART = 'הוצאות שנתיות';

export const CALCS = {
  mortgage: {
    title: 'מחשבון משכנתא', subtitle: 'החזר משכנתא, ריבית וטבלת סילוקין.', chart: 'יתרת המשכנתא לאורך השנים', example: '25 שנה',
    fields: [
      ['price', 'מחיר הדירה', 0, 50000000, 10000, 2400000, '₪'],
      ['equity', 'הון עצמי', 0, 50000000, 10000, 600000, '₪'],
      ['rate', 'ריבית שנתית', 0, 20, 0.05, 4.8, '%'],
      ['years', 'תקופה', 1, 40, 1, 30, 'שנים'],
      ['extra', 'תשלום נוסף בחודש', 0, 20000, 100, 0, '₪'],
    ],
    compute(s) {
      const principal = Math.max(0, s.price - s.equity);
      if (principal <= 0 || s.years <= 0) return null;
      const r = schedule(principal, s.rate, s.years, s.extra);
      const total = principal + r.interest;
      return {
        kpis: [['החזר חודשי', r.payment], ['סכום הלוואה', principal], ['ריבית כוללת', r.interest], ['סה״כ לתשלום', total]],
        series: r.monthlySeries, seriesMax: principal,
        table: yearly(r.monthlySeries, (start, end) => ['קרן ששולמה בשנה', start - end]),
      };
    },
  },
  savings: {
    title: 'מחשבון חיסכון', subtitle: 'צבירה חודשית לאורך זמן, לפני מס.', chart: 'צמיחת החיסכון לאורך השנים', example: 'הפקדה גדולה יותר',
    fields: [
      ['initial', 'סכום התחלתי', 0, 500000, 5000, 20000, '₪'],
      ['monthly', 'הפקדה חודשית', 0, 15000, 250, 2000, '₪'],
      ['years', 'תקופה', 1, 80, 1, 15, 'שנים'],
      ['rate', 'תשואה שנתית', 0, 12, 0.25, 3.5, '%'],
      ['goal', 'יעד החיסכון', 1000, 50000000, 25000, 500000, '₪'],
    ],
    compute(s, events = []) {
      if (s.years <= 0) return null;
      const r = futureValue({ initial: s.initial, monthly: s.monthly, years: s.years }, s.rate, 0, events, s.goal);
      return {
        kpis: [['שווי בסוף התקופה', r.value], ['סך הפקדות', r.contributed], ['רווח', r.value - r.contributed],
          ['זמן עד היעד', r.reachedMonth === null ? 'לא מגיע' : yearLabel(r.reachedMonth / 12)]],
        series: r.monthlySeries, seriesMax: Math.max(...r.monthlySeries, 1),
        deposits: r.contributionSeries, goal: s.goal,
        table: yearlyGains(r.monthlySeries, r.contributionSeries),
      };
    },
  },
  index: {
    title: 'מחשבון השקעה ב־S&P 500', subtitle: 'סימולציה של השקעה לטווח ארוך.', chart: 'שווי ההשקעה לאורך השנים', example: 'תשואה נמוכה',
    fields: [
      ['goal', 'יעד התיק', 1000, 1000000, 25000, 500000, '₪'],
      ['initial', 'השקעה התחלתית', 0, 500000, 5000, 30000, '₪'],
      ['monthly', 'השקעה חודשית', 0, 15000, 250, 1500, '₪'],
      ['years', 'משך ההשקעה', 1, 80, 1, 20, 'שנים'],
      ['rate', 'תשואה שנתית נומינלית', -5, 15, 0.5, 7, '%'],
      ['fees', 'דמי ניהול שנתיים', 0, 2, 0.05, 0.2, '%'],
      ['inflation', 'אינפלציה שנתית', 0, 6, 0.25, 2.5, '%'],
    ],
    compute(s, events = []) {
      if (s.years <= 0) return null;
      const r = futureValue({ initial: s.initial, monthly: s.monthly, years: s.years, inflation: s.inflation }, s.rate, s.fees, events, s.goal);
      const gain = r.value - r.contributed;
      const real = r.value / Math.pow(1 + s.inflation / 100, s.years);
      return {
        kpis: [['שווי תיק משוער', r.value], ['סך ההפקדות', r.contributed], ['רווח / הפסד נומינלי', gain],
          ['שווי בכסף של היום', real], ['זמן עד היעד', r.reachedMonth === null ? 'לא מגיע' : yearLabel(r.reachedMonth / 12)]],
        series: r.monthlySeries, seriesMax: Math.max(...r.monthlySeries, 1),
        deposits: r.contributionSeries, goal: s.goal,
        table: yearlyGains(r.monthlySeries, r.contributionSeries),
      };
    },
  },
  budget: {
    title: 'תכנון תקציב', subtitle: 'מה באמת נשאר בסוף כל חודש?', example: 'אחרי מעבר דירה',
    fields: [
      ['income', 'הכנסה נטו של משק הבית', 2000, 50000, 500, 18000, '₪'],
      ['housing', 'שכירות / משכנתא', 0, 20000, 100, 6100, '₪'],
      ['bills', 'חשבונות והוצאות בית', 0, 10000, 100, 1400, '₪'],
      ['living', 'מחיה, קניות ותחבורה', 0, 20000, 250, 5500, '₪'],
      ['spending', 'בזבוזים', 0, 15000, 100, 0, '₪'],
      ['savings', 'הפרשה חודשית לחיסכון', 0, 15000, 250, 2000, '₪'],
    ],
    // yearly: expenses that come once a year (insurance, a holiday). A twelfth of them counts in each month.
    compute(s, yearly = []) {
      if (s.income <= 0) return null;
      const spread = yearly.reduce((sum, x) => sum + (Number(x.amount) || 0), 0) / 12;
      const categories = [...['housing', 'bills', 'living', 'spending'].map(id => [BUDGET_PARTS[id], s[id]]), ...(spread > 0 ? [[YEARLY_PART, spread]] : []), [BUDGET_PARTS.savings, s.savings]];
      const committed = categories.reduce((sum, [, v]) => sum + v, 0);
      const left = s.income - committed;
      return {
        kpis: [[left < 0 ? 'חריגה חודשית' : 'יתרה פנויה בחודש', Math.abs(left)], ['הוצאות והפקדות', committed],
          ['ניצול הכנסה', Math.round((100 * committed) / s.income) + '%']],
        series: null,
        tableHead: ['קטגוריה', 'סכום חודשי (₪)'],
        table: categories.map(([label, v], i) => [i + 1, v, label, v]),
      };
    },
  },
  loan: {
    title: 'מחשבון הלוואה', subtitle: 'חישוב החזר וריבית לפי שפיצר.', chart: 'יתרת ההלוואה לאורך השנים', example: '48 חודשים',
    fields: [
      ['principal', 'סכום ההלוואה', 5000, 500000, 5000, 85000, '₪'],
      ['rate', 'ריבית שנתית', 0, 20, 0.25, 7.25, '%'],
      ['months', 'תקופה', 1, 180, 1, 60, 'חודשים'],
      ['extra', 'תשלום נוסף בחודש', 0, 5000, 100, 0, '₪'],
    ],
    compute(s) {
      const years = loanTermYears(s);
      const r = schedule(s.principal, s.rate, years, s.extra);
      const base = schedule(s.principal, s.rate, years, 0);
      return {
        kpis: [['החזר חודשי', r.payment], ['ריבית כוללת', r.interest], ['משך ההחזר', yearLabel(r.months / 12)],
          ['חיסכון בריבית', Math.max(0, base.interest - r.interest)]],
        series: r.monthlySeries, seriesMax: s.principal,
        table: yearly(r.monthlySeries, (start, end) => ['קרן ששולמה בשנה', start - end]),
      };
    },
  },
  // Units '$' are prices in the paper's own currency (unitOf). The risk, the stop, the target and the cap can each be set
  // in more than one way; `shows` tells which field of each is on screen.
  position: {
    title: 'מחשבון כניסה לפוזיציה', subtitle: 'כמה יחידות לקנות, לפי הסכום שמוכנים להפסיד. הכמות מעוגלת כלפי מטה, בלי מס ופער מחירים.',
    fields: [
      ['account', 'גודל תיק', 100, 100000000, 1000, 100000, '₪'],
      ['risk', 'סיכון לעסקה', 0.1, 50, 0.1, 1, '%'],
      ['riskAmt', 'סכום בסיכון', 1, 10000000, 10, 1000, '₪'],
      ['entry', 'מחיר כניסה', 0.0001, 1000000, 0.01, 100, '$'],
      ['stop', 'מרחק לסטופ', 0.01, 99, 0.1, 5, '%'],
      ['stopPrice', 'מחיר סטופ', 0.0001, 1000000, 0.01, 95, '$'],
      ['stopAtr', 'סטופ לפי ATR', 0.1, 50, 0.1, 2, 'ATR'],
      ['atr', 'תנודה יומית ממוצעת (ATR)', 0, 1000000, 0.01, 0, '$'],   // the market's own number: kept with the plan, never on screen
      ['rr', 'יחס רווח לסיכון', 0.01, 1000, 0.5, 2, 'R'],
      ['tpPct', 'תשואה ביעד', 0.01, 1000, 0.1, 10, '%'],
      ['tpPrice', 'מחיר יעד', 0.0001, 1000000, 0.01, 110, '$'],
      ['maxPos', 'תקרת פוזיציה', 1, 100, 1, 25, '%'],
      ['maxPosAmt', 'תקרה בסכום', 10, 100000000, 100, 25000, '₪'],
      ['fee', 'עמלה לכל צד', 0, 1000, 0.5, 7.5, '$'],
      ['fx', 'שער דולר', 1, 10, 0.01, 3.6, '₪'],
    ],
    extras: { market: 'US', fractional: false, target: 'rr', riskBy: 'pct', stopBy: 'pct', capBy: 'pct', symbol: '', live: false, fxLive: false, parts: '' },
    shows: (s, id, cur = 'ILS') => id !== 'atr' && (positionModeFields(s)[id] ?? true) && (id !== 'fx' || (positionMarkets[s.market]?.cur ?? 'USD') !== cur),
    unitOf: (s, unit) => (unit === '$' ? positionMarkets[s.market]?.sign || '$' : unit),
    compute: (s, events, cur) => computePosition(s, cur),
  },
};

// A field's unit, in the calculator's own currency. The dollar rate is always in shekels.
export const unitIn = (c, values, f, cur = 'ILS') => (f[6] === '₪' && f[0] !== 'fx' ? signOf(cur) : c.unitOf?.(values, f[6]) ?? f[6]);

// One row per year from a monthly series: the value at year end, and the row text from the callback.
export function yearly(monthly, rowOf) {
  const rows = [];
  for (let y = 1; (y - 1) * 12 < monthly.length - 1; y++) {
    const start = monthly[(y - 1) * 12];
    const end = monthly[Math.min(y * 12, monthly.length - 1)];
    const [label, value] = rowOf(start, end);
    rows.push([y, end, label, Math.max(0, value)]);
  }
  return rows;
}
// The same for a plan that is saved into: what was earned in the year (less than zero after a loss), and what was put in.
export const yearlyGains = (monthly, deposits) => yearly(monthly, () => ['רווח בשנה', 0]).map(([y, end, label]) => {
  const a = (y - 1) * 12, b = Math.min(y * 12, monthly.length - 1), paid = deposits[b] - deposits[a];
  return [y, end, label, end - monthly[a] - paid, paid];
});

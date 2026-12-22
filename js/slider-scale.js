// Where a slider's thumb stands for a value, and back. Pure functions, no DOM.
// A slider may cover less than its field: typing reaches the field's whole range, and the thumb then waits at the end
// (as in ANAV-OLD, sliderScales in 05-config.js). `log`: every step multiplies, so small and large sums both have room.
export const STEPS = 1000;

// The slider's ends and steps, where they differ from the field's own range. The mortgage ones are the old site's.
const SLIDERS = {
  mortgage: {
    price: { lo: 800000, hi: 5000000, step: 50000 }, equity: { lo: 0, hi: 5000000, step: 25000 },
    rate: { lo: 1, hi: 10, step: 0.1 }, years: { lo: 5, hi: 30, step: 1 }, extra: { lo: 0, hi: 5000, step: 100 },
  },
  position: {
    account: { log: true }, risk: { log: true, step: 0.05 }, riskAmt: { log: true }, stop: { log: true, step: 0.05 }, tpPct: { log: true }, maxPosAmt: { log: true },
    entry: { lo: 0.1, hi: 3000, log: true, sig: 3 }, stopPrice: { lo: 0.1, hi: 3000, log: true, sig: 3 }, tpPrice: { lo: 0.1, hi: 3000, log: true, sig: 3 },
  },
  savings: { goal: { lo: 10000, hi: 10000000, step: 1000, log: true } },
};
export function scaleOf(calc, field) {
  const [id, , min, max, step] = field;
  return { lo: min, hi: max, step, ...SLIDERS[calc]?.[id] };
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const tidy = v => Number(v.toFixed(10));

export function toPos({ lo, hi, log }, v) {
  if (!(hi > lo)) return 0;
  const at = log ? Math.log(Math.max(v, lo) / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo);
  return STEPS * clamp(at, 0, 1);
}
// Round values only: multiples of the step, or two significant digits (`sig`) on a log slider.
export function fromPos({ lo, hi, step, log, sig = 2 }, pos) {
  const at = clamp(pos / STEPS, 0, 1);
  if (at === 0 || at === 1) return at ? hi : lo;
  const v = log ? lo * (hi / lo) ** at : lo + (hi - lo) * at;
  const grain = log ? Math.max(step, 10 ** (Math.floor(Math.log10(v)) - sig + 1)) : step;
  return clamp(tidy(Math.round(v / grain) * grain), lo, hi);
}
// One arrow press: the next round value in that direction (from 6.33 up by 0.25: 6.5).
export function nudge({ step }, v, direction, min, max) {
  const units = v / step, near = Math.round(units);
  const next = Math.abs(units - near) < 1e-7 ? near + direction : direction > 0 ? Math.ceil(units) : Math.floor(units);
  return clamp(tidy(next * step), min, max);
}

// Typed text to a number: separators, spaces, units and a typographic minus are accepted. NaN when there is none.
export function parseTyped(raw) {
  const t = String(raw ?? '').replace(/[,\s\u00a0\u200e\u200f₪$€£%]/g, '').replace(/[−–]/g, '-');
  return t === '' ? NaN : Number(t);
}

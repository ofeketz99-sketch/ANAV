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
    account: { lo: 10000, hi: 1000000, log: true, step: 1, sig: 3 }, risk: { log: true, step: 0.05 }, riskAmt: { lo: 10, hi: 500000, log: true, step: 1, sig: 3 }, fee: { hi: 30, step: 0.1 }, stop: { lo: 0.1, hi: 50, log: true, step: 0.05 }, rr: { lo: 0.5, hi: 10 }, tpPct: { lo: 0.1, log: true }, maxPosAmt: { lo: 100, hi: 1000000, log: true, step: 1, sig: 3 },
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
const grainAt = (v, step, sig) => Math.max(step, 10 ** (Math.floor(Math.log10(v) + 1e-9) - sig + 1));
// Round values only: multiples of the step, or two significant digits (`sig`) on a log slider.
export function fromPos({ lo, hi, step, log, sig = 2, rough }, pos) {
  const at = clamp(pos / STEPS, 0, 1);
  if (!rough && (at === 0 || at === 1)) return at ? hi : lo;
  const v = log ? lo * (hi / lo) ** at : lo + (hi - lo) * at;
  const grain = log ? grainAt(v, step, sig) : step;
  const round = tidy(Math.round(v / grain) * grain);
  return rough ? round : clamp(round, lo, hi);
}
// One arrow press: the next round value in that direction (from 6.33 up by 0.25: 6.5). Where a log slider names its digits
// (`sig`), the press grows with the value: 3,000 → 3,010 and 100,000 → 101,000.
export function nudge({ step, log, sig }, v, direction, min, max) {
  if (log && sig && v > 0) step = grainAt(v, step, sig);
  const units = v / step, near = Math.round(units);
  const next = Math.abs(units - near) < 1e-7 ? near + direction : direction > 0 ? Math.ceil(units) : Math.floor(units);
  return clamp(tidy(next * step), min, max);
}

// Typed text to a number: separators, spaces, units and a typographic minus are accepted. NaN when there is none.
export function parseTyped(raw) {
  const t = String(raw ?? '').replace(/[,\s\u00a0\u200e\u200f₪$€£%]/g, '').replace(/[−–]/g, '-');
  return t === '' ? NaN : Number(t);
}

// ── A range that follows the value, so nobody has to work at the very end of a slider ──
// One round digit, up or down: 205 → 300 or 200.
const roundUp = v => { if (v < 0) return -roundDown(-v); if (!v) return 0; const k = 10 ** Math.floor(Math.log10(v)); return tidy(Math.ceil(v / k - 1e-9) * k); };
const roundDown = v => { if (v < 0) return -roundUp(-v); if (!v) return 0; const k = 10 ** Math.floor(Math.log10(v)); return tidy(Math.floor(v / k + 1e-9) * k); };
// Dragged past an end (pos under 0 or over STEPS): that end moves along, up to the field's own limits. `rough`: an end that
// is not round yet, until fitScale.
export function stretch(scale, pos, min, max) {
  const { lo, hi, log, rough } = scale, at = pos / STEPS;
  if (at >= 0 && at <= 1) return scale;
  const v = clamp(log ? lo * (hi / lo) ** at : lo + (hi - lo) * at, min, max);
  if (at > 1) return v > hi ? { ...scale, hi: v, rough: { ...rough, hi: true } } : scale;
  return v < lo && (!log || v > 0) ? { ...scale, lo: v, rough: { ...rough, lo: true } } : scale;
}
// The range once the slider rests. Near an end, or outside: a new one around the value (on a log slider, from a tenth of it
// to ten times it). `keep`: a range the user set, which only grows. The same object comes back when nothing changes.
export function fitScale(scale, v, min, max, keep = false) {
  const { rough, ...s } = scale, { lo, hi, log, step } = s, at = toPos(s, v) / STEPS, inside = v >= lo && v <= hi;
  let a = rough?.lo ? Math.max(min, roundDown(lo)) : lo, b = rough?.hi ? Math.min(max, roundUp(hi)) : hi;
  if (!inside || (!keep && (at < 0.1 || at > 0.9))) {
    if (keep) { a = v < lo ? Math.max(min, roundDown(v)) : a; b = v > hi ? Math.min(max, roundUp(v)) : b; }
    else if (log) { if (v > 0) { a = Math.max(min, roundDown(v / 10)); b = Math.min(max, roundUp(v * 10)); } }
    else if (at > 0.5) b = Math.min(max, v > 0 ? Math.max(roundUp(v * 1.6), step * 10) : Math.max(hi, v));
    else if (v > 0 && lo >= 0) {
      if (lo > min) a = Math.max(min, roundDown(v / 2));
      b = Math.min(b, max, Math.max(roundUp(v * 2.5), a + step * 10));
    } else if (v < lo) a = Math.max(min, roundDown(v * 1.6));
  }
  return !rough && a === lo && b === hi ? scale : b > a ? { ...s, lo: a, hi: b } : s;
}

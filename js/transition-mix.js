// The user's own rotation of page transitions: how often each one comes up. Pure, no page. Shares are percents that
// always add up to 100, so what is written beside a transition is its real chance.
const clean = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/** The same chance for every kind in `on`. */
export const evenMix = (kinds, on = kinds) => Object.fromEntries(kinds.map(k => [k, on.includes(k) ? 100 / on.length : 0]));

/** A saved rotation as it can be used: known kinds only, adding up to 100. Nothing usable: all of them (`usual`) alike. */
export function readMix(raw, kinds, usual = kinds) {
  const w = kinds.map(k => clean(raw?.[k])), sum = w.reduce((a, b) => a + b, 0);
  return sum > 0 ? Object.fromEntries(kinds.map((k, i) => [k, w[i] / sum * 100])) : evenMix(kinds, usual);
}

/** One kind gets `pct`, and the others share what is left in the proportions they had. A kind left alone is always 100.
 * At 100 the others keep a trace too small to come up, so moving back down brings back their proportions. */
export function setShare(mix, kind, pct) {
  const want = Math.min(100 - 1e-6, Math.max(0, Number(pct) || 0)), others = Object.keys(mix).filter(k => k !== kind), sum = others.reduce((a, k) => a + mix[k], 0);
  if (!sum) return { ...mix, [kind]: 100 };
  return Object.fromEntries(Object.keys(mix).map(k => [k, k === kind ? want : mix[k] / sum * (100 - want)]));
}
/** Into the rotation with an equal part, or out of it. */
export const toggleKind = (mix, kind, on) => setShare(mix, kind, on ? 100 / (Object.keys(mix).filter(k => k !== kind && mix[k] > 0).length + 1) : 0);

/** Whole percents to show, that still add up to 100. */
export function shownShares(mix) {
  const keys = Object.keys(mix), out = Object.fromEntries(keys.map(k => [k, Math.floor(mix[k] + 1e-9)]));
  let left = 100 - keys.reduce((a, k) => a + out[k], 0);
  for (const k of [...keys].sort((a, b) => (mix[b] % 1) - (mix[a] % 1))) { if (left <= 0) break; if (mix[k] > 0) { out[k]++; left--; } }
  return out;
}

/** The kind that comes up for a random number from 0 up to 1. The same one may come twice in a row: 80% means 80%. */
export function pickKind(mix, r) {
  const keys = Object.keys(mix).filter(k => mix[k] > 0);
  let at = r * keys.reduce((a, k) => a + mix[k], 0);
  for (const k of keys) { at -= mix[k]; if (at < 0) return k; }
  return keys.at(-1);
}

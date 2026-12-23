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

// ── A big box never turns, flies or changes its size much ──
/** From this part of the screen (what is seen of the box) a box is big, and so is the page it is on. */
export const BIG = 0.3;
// What suits a page with a big box. Morph joins them only when the big boxes hardly change (`steady`).
const CALM = ['sequence', 'fade', 'none'];
export function isBig(r, screen) {
  const w = Math.min(r.right, screen.width) - Math.max(r.left, 0), h = Math.min(r.bottom, screen.height) - Math.max(r.top, 0);
  return w > 0 && h > 0 && w * h > BIG * screen.width * screen.height;
}
/** Whether one box can become the other without stretching or crossing the screen. */
export function steady(a, b, screen) {
  const near = (p, q) => Math.max(p, q) / Math.min(p, q) <= 1.3, mid = (r, from, size) => r[from] + r[size] / 2;
  return near(a.width, b.width) && near(a.height, b.height)
    && Math.abs(mid(a, 'left', 'width') - mid(b, 'left', 'width')) <= screen.width * 0.15 && Math.abs(mid(a, 'top', 'height') - mid(b, 'top', 'height')) <= screen.height * 0.15;
}
/** The kinds that suit a change of pages. `pairs`: [old box, new box], where a box with no partner has null beside it. */
export function suitable(kinds, pairs, screen) {
  const big = pairs.filter(p => p.some(r => r && isBig(r, screen)));
  if (!big.length) return kinds;
  const morph = big.every(([a, b]) => a && b && steady(a, b, screen));
  return kinds.filter(k => CALM.includes(k) || (k === 'morph' && morph));
}
/** The kind of the user's rotation for this change: the same proportions among those that suit it, or a fade. */
export function pickSuitable(mix, fit, r) {
  const m = Object.fromEntries(Object.entries(mix).filter(([k]) => fit.includes(k)));
  return pickKind(m, r) ?? 'fade';
}

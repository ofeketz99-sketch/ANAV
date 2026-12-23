// Indicators of a price chart, each as a list as long as the prices, with null where there are not enough days yet.
// Bars are [date, open, high, low, close], oldest first. No page and no storage here.
export const closes = bars => bars.map(b => b[4]);

export function sma(v, n) {
  let sum = 0;
  return v.map((x, i) => { sum += x - (i >= n ? v[i - n] : 0); return i >= n - 1 ? sum / n : null; });
}
// Starts from the simple average of the first n values, as trading charts do. Leading nulls are skipped.
export function ema(v, n) {
  const first = v.findIndex(x => x !== null), k = 2 / (n + 1), out = Array(v.length).fill(null);
  if (first < 0 || v.length - first < n) return out;
  let e = 0;
  for (let i = first; i < first + n; i++) e += v[i] / n;
  out[first + n - 1] = e;
  for (let i = first + n; i < v.length; i++) out[i] = e += (v[i] - e) * k;
  return out;
}
// Wilder's smoothing: the average of the first n, then each new value takes 1/n.
export function rsi(v, n = 14) {
  const out = Array(v.length).fill(null);
  let up = 0, down = 0;
  for (let i = 1; i < v.length; i++) {
    const d = v[i] - v[i - 1], u = Math.max(0, d), w = Math.max(0, -d);
    if (i <= n) { up += u / n; down += w / n; } else { up += (u - up) / n; down += (w - down) / n; }
    if (i >= n) out[i] = up + down === 0 ? 50 : 100 * up / (up + down);
  }
  return out;
}
const smooth = (v, n) => v.map((_, i) => { const w = v.slice(Math.max(0, i - n + 1), i + 1); return w.length < n || w.includes(null) ? null : w.reduce((a, b) => a + b, 0) / n; });
/** Where the RSI stands inside its own range of the last n days: { k, d }, 0 to 100. */
export function stochRsi(v, n = 14, k = 3, d = 3) {
  const r = rsi(v, n), raw = r.map((x, i) => {
    const w = r.slice(Math.max(0, i - n + 1), i + 1);
    if (w.length < n || w.includes(null)) return null;
    const lo = Math.min(...w), hi = Math.max(...w);
    return hi === lo ? 50 : 100 * (x - lo) / (hi - lo);
  });
  const K = smooth(raw, k);
  return { k: K, d: smooth(K, d) };
}
export function macd(v, fast = 12, slow = 26, signal = 9) {
  const a = ema(v, fast), b = ema(v, slow), line = a.map((x, i) => (x === null || b[i] === null ? null : x - b[i])), sig = ema(line, signal);
  return { line, signal: sig, hist: line.map((x, i) => (x === null || sig[i] === null ? null : x - sig[i])) };
}
/** The usual daily range (Wilder), in price. */
export function atr(bars, n = 14) {
  const out = Array(bars.length).fill(null);
  let a = 0;
  for (let i = 1; i < bars.length; i++) {
    const [, , h, l] = bars[i], p = bars[i - 1][4], tr = Math.max(h, p) - Math.min(l, p);
    if (i <= n) a += tr / n; else a += (tr - a) / n;
    if (i >= n) out[i] = a;
  }
  return out;
}

// What every chart over time shares: the marks under it, and a line without corners. Pure.
/** Marks for a span of months from now: [[month, label]], at most `most` of them. Years once there are two or more. */
export function timeMarks(months, most = 8) {
  const unit = months >= 24 ? 12 : 1, n = months / unit, every = (unit === 12 ? [1, 2, 5, 10, 20, 50] : [1, 2, 3, 6, 12]).find(s => n / s + 1 <= most) ?? Math.ceil(n / Math.max(1, most - 1));
  const out = [];
  for (let k = 0; k <= n + 1e-9; k += every) out.push([k * unit, k ? `${unit === 12 ? 'שנה' : 'חודש'} ${k}` : 'היום']);
  return out;
}
/** Every how many values a line that jumps once a period is drawn: at the end of each period, and at its own two ends.
 * The values there are the real ones; only the steps between them are not drawn. */
export function periodEnds(last, per) {
  if (last <= per * 2) return Array.from({ length: last + 1 }, (_, i) => i);
  const out = [];
  for (let i = 0; i < last; i += per) out.push(i);
  if (out.length > 2 && last - out.at(-1) < per * 0.6) out.pop();   // a short rest would end the line with a corner
  return [...out, last];
}
/** The average of the values around each one: for the edges of a simulation, which tremble. Its two ends stay. */
export function calm(list, reach) {
  return list.map((v, i) => { const r = Math.min(reach, i, list.length - 1 - i); let sum = 0; for (let k = i - r; k <= i + r; k++) sum += list[k]; return sum / (2 * r + 1); });
}
/** An SVG path through all the points [x, y], curved, that never goes past them (monotone cubic). x only grows. */
export function curve(points) {
  const f = v => v.toFixed(1), n = points.length, p = points;
  if (n < 3) return p.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('');
  const d = p.slice(1).map(([x, y], i) => (y - p[i][1]) / Math.max(1e-9, x - p[i][0]));
  const m = p.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])));
  let out = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 1; i < n; i++) { const [x0, y0] = p[i - 1], [x1, y1] = p[i], h = (x1 - x0) / 3; out += `C${f(x0 + h)} ${f(y0 + m[i - 1] * h)} ${f(x1 - h)} ${f(y1 - m[i] * h)} ${f(x1)} ${f(y1)}`; }
  return out;
}

// The pocket calculator's maths: evaluates a plain arithmetic expression (+ − × ÷, brackets, decimals).
// No eval: a small recursive-descent parser, so only numbers and the four operators are ever read.

export function evaluate(expr) {
  const src = String(expr).replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!src) throw new Error('empty');
  if (!/^[0-9+\-*/().]+$/.test(src)) throw new Error('bad characters');
  let i = 0;
  const peek = () => src[i];
  function number() {
    const m = /^\d+(\.\d*)?|^\.\d+/.exec(src.slice(i));
    if (!m) throw new Error('expected number');
    i += m[0].length;
    return parseFloat(m[0]);
  }
  function factor() {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '+') { i++; return factor(); }
    if (peek() === '(') {
      i++;
      const v = sum();
      if (peek() !== ')') throw new Error('missing )');
      i++;
      return v;
    }
    return number();
  }
  function term() {
    let v = factor();
    while (peek() === '*' || peek() === '/') {
      const op = src[i++];
      const r = factor();
      if (op === '/' && r === 0) throw new Error('division by zero');
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function sum() {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = src[i++];
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const out = sum();
  if (i !== src.length) throw new Error('unexpected input');
  if (!Number.isFinite(out)) throw new Error('not finite');
  return out;
}

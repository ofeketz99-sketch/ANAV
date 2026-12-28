// The rendered backdrops: abstract scenes drawn by the graphics card (WebGL), in the site's main colour.
// They move so that it is seen, but evenly: no pulsing, no jumps and nothing that follows the pointer, so that the eye does not
// leave the numbers for them. How fast is a choice (MOVES in backdrop.js). To stay light they are drawn about 24 times a second, below full resolution where the scene
// is soft anyway, not at all in a hidden tab or during a page transition, and with less detail on a slow computer.

import { rgbOf } from './look.js';

/** Per scene: its shader, the resolution it needs (1: every pixel) and how strongly it shows (1: in full). The strengths are the
    highest at which grey text straight on the page (#475569) keeps a contrast of 4.5, in every main colour. */
const HEAD = `precision highp float;
uniform vec2 R; uniform vec3 A, C, H; uniform float P, T, D; uniform vec3 G;
// The page behind the scene. In the dark look a scene is painted light and turned over at its end.
#define BG (D > .5 ? vec3(.976, .984, 1.) : G)
const vec3 W = vec3(1.);
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec3 cool() { return mix(A, C, .6); }   // the main colour's neighbours on both sides of the circle
vec3 warm() { return mix(A, H, .55); }
`;
const TAIL = `
void main() {
  vec3 c = mix(BG, clamp(scene((2. * gl_FragCoord.xy - R) / R.y), 0., 1.), P);
  // The dark look: light and dark change places, each colour keeps its hue, and it all lies over the dark page (--bg-canvas).
  if (D > .5) c = clamp(G + (c + 1. - max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) * vec3(.80, .80, .74), 0., 1.);
  // A grain finer than one step of colour: without it soft slopes show as bands.
  gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.) - 1.) / 255., 1.);
}`;
export const GL_SCENES = {
  // Satin: the slope of slow folds, lit from the side.
  silk: { scale: 0.5, power: 0.77, code: `
float h(vec2 p) {
  float w = sin(p.x*.9 + 1.3*sin(p.y*.7 + .6 + T*.031) + T*.023) + .6*sin(p.y*1.1 - p.x*.5 + 2. - T*.027);
  float u = (p.x*.62 + p.y)*2.3 + 1.15*w + T*.03;
  return .42*sin(u) + .17*sin(u*1.9 + 1.4*sin(p.x*.8 - T*.02) + 1.) + .055*sin(u*4.1 + 2.*w);
}
vec3 scene(vec2 q) {
  vec2 p = q*1.15 + 3.; float e = .004, c = h(p);
  vec3 n = normalize(vec3(c - h(p + vec2(e, 0)), c - h(p + vec2(0, e)), e*2.1)), l = normalize(vec3(-.55, .6, .6));
  float d = clamp(dot(n, l)*.5 + .5, 0., 1.);
  vec3 o = mix(mix(A, W, .34), mix(mix(cool(), warm(), smoothstep(-1.6, 1.6, q.x)), W, .62), smoothstep(.1, .62, d));
  o = mix(o, W, smoothstep(.55, 1., d)*.9);
  return o + .24*pow(max(dot(reflect(-l, n), vec3(0, 0, 1)), 0.), 22.);
}` },
  // Glass drops that melt into each other. Their places come from outside (blobs), so a pixel does no work for them.
  glass: { scale: 0.62, power: 0.57, blobs: true, code: `
uniform vec4 B[8];
const vec3 L = vec3(-.46, .66, .59);
float smin(float a, float b, float k) { float h = clamp(.5 + .5*(b - a)/k, 0., 1.); return mix(b, a, h) - k*h*(1. - h); }
float map(vec3 p) { float d = 9.; for (int i = 0; i < 8; i++) d = smin(d, length(p - B[i].xyz) - B[i].w, .32); return d; }
vec3 nor(vec3 p) { vec2 e = vec2(.002, 0); return normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx))); }
vec3 env(vec3 d) {
  vec3 c = mix(mix(A, W, .42), W, smoothstep(.1, .85, d.y*.5 + .5));
  c = mix(c, mix(cool(), W, .4), smoothstep(.2, 1., -d.x)*.7); c = mix(c, mix(warm(), W, .4), smoothstep(.2, 1., d.x)*.6);
  return c + 1.1*smoothstep(.80, .93, dot(d, normalize(vec3(-.5, .75, .55)))) + .5*smoothstep(.90, .97, dot(d, normalize(vec3(.75, .25, .5))));
}
vec3 look(vec3 p, vec3 rd) {
  vec3 n = nor(p); float f = pow(1. - max(dot(n, -rd), 0.), 3.);
  vec3 a = env(refract(rd, n, .80)*vec3(1, -1, 1)), b = env(refract(rd, n, .74)*vec3(1, -1, 1));
  vec3 g = mix(vec3(a.r, mix(a.g, b.g, .5), b.b), mix(mix(cool(), warm(), smoothstep(-1.5, 1.5, p.x)), W, .45), .38);
  return mix(g, env(reflect(rd, n)), .12 + .6*f) - .13*smoothstep(.45, .95, f)*(1. - A);
}
vec3 scene(vec2 q) {
  vec3 ro = vec3(q*.84, 6.), rd = normalize(vec3(q*.09, -1.)), near = ro; float t = 5.2, low = 9., px = 3./R.y; bool hit = false;
  for (int i = 0; i < 44; i++) { vec3 p = ro + rd*t; float d = map(p); if (d < low) { low = d; near = p; } if (d < .002) { hit = true; break; } t += d*.92; if (p.z < -1.3) break; }
  if (hit) return look(near, rd);
  vec3 p = ro + rd*((ro.z + 1.35)/-rd.z), c = mix(BG, mix(A, W, .80), smoothstep(-1.2, 1.3, .3*q.x - q.y)*.8);
  float s = 1., k = .15; for (int i = 0; i < 12; i++) { float h = map(p + L*k); s = min(s, 3.5*h/k); k += clamp(h, .12, .4); if (s < .01 || k > 3.4) break; }
  c *= mix(mix(A, W, .74), W, mix(.45, 1., smoothstep(0., 1., clamp(s, 0., 1.))));
  return low < px ? mix(c, look(near, rd), 1. - low/px) : c;   // the edge of a drop is as smooth as a pixel allows
}` },
  // Cut paper in layers, each with its shadow on the one below.
  paper: { scale: 0.8, power: 0.45, code: `
float f(vec2 p) { return noise(p*.85 + 4. + T*vec2(.0065, -.0045))*.68 + noise(p*1.7 + 11. - T*vec2(.006, .008))*.26 + noise(p*3.1)*.06; }
vec3 scene(vec2 q) {
  vec2 p = q*1.05, o = vec2(-.035, .05); float n = f(p), e = .004;
  float w = max(length(vec2(f(p + vec2(e, 0)) - n, f(p + vec2(0, e)) - n))/e*1.5/R.y, .0002);
  float a = f(p + o*.4), b = f(p + o), d = f(p + o*1.6); vec3 c = mix(A, W, .52);
  for (int i = 0; i < 8; i++) { float k = float(i), v = .24 + k*.068;
    float s = (smoothstep(v - .035, v + .045, a) + smoothstep(v - .035, v + .045, b) + smoothstep(v - .035, v + .045, d))/3.;
    c *= mix(W, mix(A, W, .58), s*.6);
    c = mix(c, mix(mix(mix(cool(), warm(), k/7.), W, .55), vec3(.99, .99, 1.), k/7.) + .10*smoothstep(v + .010, v, n), smoothstep(v - w, v + w, n)); }
  return c;
}` },
  // Ink spreading in water: soft colours folded into each other.
  ink: { scale: 0.6, power: 0.43, code: `
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a*noise(p); p = mat2(1.6, 1.2, -1.2, 1.6)*p; a *= .5; } return s; }
vec3 scene(vec2 q) {
  vec2 p = q*.62 + 2., a = vec2(fbm(p + T*vec2(.004, .002)), fbm(p + vec2(5.2, 1.3) - T*vec2(.002, .004)));
  vec2 b = vec2(fbm(p + 2.6*a + vec2(1.7, 9.2) + T*.005), fbm(p + 2.6*a + vec2(8.3, 2.8) - T*.004)); float v = fbm(p + 2.6*b);
  vec3 c = mix(BG, mix(cool(), W, .42), smoothstep(.28, .75, v)); c = mix(c, mix(warm(), W, .38), smoothstep(.40, .80, b.x)*.8);
  c = mix(c, mix(A, W, .22), smoothstep(.52, .84, a.y*v*2.)*.55);
  return mix(c, W, (1. - smoothstep(0., .022, abs(v - .5)))*.5);
}` },
  // The net of light on the floor of a pool.
  caustic: { scale: 0.6, power: 0.55, code: `
vec3 scene(vec2 q) {
  vec2 p = mod(q*2.1 + vec2(9., 4.), 6.2832) - 250., i = p; float c = 1., t = 11.3 + T*.028;
  for (int n = 0; n < 5; n++) { float s = t*(1. - 3.5/float(n + 1)); i = p + vec2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x));
    c += 1./length(vec2(p.x/(sin(i.x + s)/.005), p.y/(cos(i.y + s)/.005))); }
  float v = clamp(pow(abs(1.17 - pow(c/5., 1.4)), 8.), 0., 1.);
  return mix(mix(mix(cool(), W, .42), mix(A, W, .50), smoothstep(-1., 1., .35*q.x - q.y)), W, v);
}` },
};

// Where each drop rests (x, y in halves of the height, before the window's shape) and its size: at the corners and the foot of
// the page, where the boxes leave room. Each wanders round its place on its own slow path.
const DROPS = [[-1.25, -.58, .42], [-.76, -.74, .3], [-1.5, -.02, .22], [1.2, .6, .4], [.72, .74, .25], [1.46, .16, .19], [.3, -.74, .28], [.76, -.6, .17]];
const blobsAt = (t, wide) => new Float32Array(DROPS.flatMap(([x, y, r], i) => [x * wide + .13 * Math.sin(t * .05 + i * 1.7) + .05 * Math.sin(t * .031 + i), y + .11 * Math.cos(t * .043 + i * 2.3) + .04 * Math.sin(t * .067 + i * 3.1), (i % 3 - 1) * .1, r * (1 + .06 * Math.sin(t * .037 + i * 2.1))]));

/** A drawer over a canvas: draw(kind, time, colour, power), or null when the browser has no WebGL. */
export function createPainter(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  if (!gl) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const made = {};
  function program(kind) {
    if (made[kind]) return made[kind];
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0, 1); }'], [gl.FRAGMENT_SHADER, HEAD + GL_SCENES[kind].code + TAIL]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${kind}: ${gl.getShaderInfoLog(s)}`);
    }
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    return (made[kind] = { p, at: Object.fromEntries(['R', 'A', 'C', 'H', 'P', 'T', 'D', 'G', 'B'].map(n => [n, gl.getUniformLocation(p, n)])) });
  }
  return {
    draw(kind, time, colour, power = GL_SCENES[kind].power) {
      const { p, at } = program(kind), { width: w, height: h } = canvas;
      gl.viewport(0, 0, w, h); gl.useProgram(p);
      gl.uniform2f(at.R, w, h); gl.uniform3fv(at.A, colour.slice(0, 3)); gl.uniform1f(at.D, colour[3]); gl.uniform3fv(at.C, colour.slice(4, 7)); gl.uniform3fv(at.H, colour.slice(7, 10)); gl.uniform3fv(at.G, colour.slice(10, 13)); gl.uniform1f(at.P, power); gl.uniform1f(at.T, time);
      if (GL_SCENES[kind].blobs) gl.uniform4fv(at.B, blobsAt(time, w / h / 1.78));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    free() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
/** The site's main colour now, as three parts from 0 to 1, 1 in the dark look, and its neighbours: the cooler one and the warmer one. */
export function colourNow() {
  const hex = getComputedStyle(document.documentElement).getPropertyValue('--accent-own').trim(), dark = Number(document.documentElement.dataset.theme === 'dark');
  const own = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#4338ca', near = (c, turn) => rgbOf(`oklch(from ${own} .68 ${c} calc(h + ${turn}))`).map(v => v / 255);
  return [...rgbOf(own).map(v => v / 255), dark, ...near(.16, -32), ...near(.2, 38), ...rgbOf(getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas')).map(v => v / 255)];
}

const FRAME = 1000 / 24, START = 40; // ms between pictures; the moment every scene starts from, and stays at when it is still
/** A living scene that fills `box`. still(): whether nothing may move now. pace(): how fast time passes. onFail: this browser cannot draw it. */
export function playScene(box, kind, { still, pace = () => 1, onFail }) {
  const canvas = document.createElement('canvas');
  box.append(canvas);
  let painter = null, colour = colourNow(), time = START, last = 0, drawn = 0, frame = 0, detail = 1, slow = 0, seen = 0, stopped = false;
  const fail = () => { if (!stopped) { stop(); onFail(); } };
  try { painter = createPainter(canvas); } catch (_) { /* told below */ }
  function draw() {
    try { painter.draw(kind, time, colour); } catch (e) { console.warn(e); fail(); }
  }
  function fit() {
    const k = Math.min(devicePixelRatio || 1, 2) * GL_SCENES[kind].scale * detail, w = Math.min(2600, Math.round(box.clientWidth * k)), h = Math.round(w * box.clientHeight / box.clientWidth);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    draw();
  }
  function tick(now) {
    frame = 0;
    if (stopped || still()) return;
    const gap = now - last;
    last = now;
    // A computer that cannot keep up gets less detail, and in the end a picture that stands still.
    if (gap < 250 && ++seen > 60) {
      slow = slow * .95 + gap * .05;
      if (slow > 34) { seen = 0; slow = 0; if (detail < .5) return; detail *= .7; fit(); }
    }
    if (now - drawn >= FRAME - 4 && !document.querySelector('body > .motion-layer')) { time += Math.min(.1, (now - drawn) / 1000) * pace(); drawn = now; draw(); }
    if (!stopped) frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (!frame && !stopped && !still()) { last = drawn = performance.now(); frame = requestAnimationFrame(tick); } };
  const size = new ResizeObserver(fit), look = new MutationObserver(() => { const c = colourNow(); if (c.join() !== colour.join()) { colour = c; draw(); } });
  function stop() { stopped = true; cancelAnimationFrame(frame); size.disconnect(); look.disconnect(); painter?.free(); canvas.remove(); }
  if (!painter) { queueMicrotask(fail); return { wake, stop }; }
  canvas.addEventListener('webglcontextlost', () => { if (!stopped) fail(); });
  size.observe(box);
  look.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme'] });
  wake();
  return { wake, stop };
}

/** One picture of a scene that fills `box`, for a phone: it is drawn once, copied to a plain canvas, and the graphics card is let go of.
    It is drawn again only when the colours change. */
export function stillScene(box, kind, { onFail }) {
  const canvas = document.createElement('canvas');
  let colour = '', stopped = false, asked = 0;
  function draw() {
    const now = colourNow();
    if (stopped || now.join() === colour) return;
    colour = now.join();
    const from = document.createElement('canvas'), wide = box.clientWidth || 400, w = Math.round(Math.min(wide, 900)), h = Math.round(w * (box.clientHeight || 850) / wide);
    let painter = null;
    try {
      from.width = canvas.width = w; from.height = canvas.height = h;
      painter = createPainter(from);
      if (!painter) throw new Error('no WebGL');
      painter.draw(kind, START, now);
      canvas.getContext('2d').drawImage(from, 0, 0);
    } catch (e) { console.info(e.message); stop(); onFail(); } finally { painter?.free(); }
  }
  // After the page itself: the opening does not wait for it.
  const soon = () => { clearTimeout(asked); asked = setTimeout(() => (globalThis.requestIdleCallback ? requestIdleCallback(draw, { timeout: 1500 }) : draw()), 350); };
  const look = new MutationObserver(soon);
  function stop() { stopped = true; clearTimeout(asked); look.disconnect(); canvas.remove(); }
  box.append(canvas);
  look.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme'] });
  soon();
  return { wake() {}, stop };
}

/** Small still pictures of the scenes, one after another so that the page never waits: list of [canvas, kind]. */
export async function drawSmall(list) {
  const from = document.createElement('canvas');
  let painter = null;
  try { painter = createPainter(from); } catch (_) { /* no pictures */ }
  if (!painter) return;
  const colour = colourNow();
  for (const [to, kind] of list) {
    await new Promise(r => setTimeout(r, 30));
    from.width = to.width = 320; from.height = to.height = 170;
    try { painter.draw(kind, START, colour, .95); to.getContext('2d').drawImage(from, 0, 0); } catch (e) { console.warn(e); }
  }
  painter.free();
}

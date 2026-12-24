// How the site looks: the main colour, the colours of gain and loss. Everything violet in the styles is one colour and its
// shades (tokens.css), so a choice here sets one variable. The pure parts are tested in tests/settings.test.mjs.
export const ACCENTS = { indigo: ['אינדיגו', '#4338ca'], blue: ['כחול', '#1d4ed8'], teal: ['טורקיז', '#0f766e'], green: ['ירוק', '#15803d'], amber: ['ענבר', '#b45309'], rose: ['ורוד', '#be185d'], purple: ['סגול', '#7e22ce'], slate: ['גרפיט', '#334155'] };
export const TONES = { classic: ['ירוק ואדום', '#047857', '#be123c'], blue: ['כחול וכתום', '#1d4ed8', '#c2410c'], teal: ['טורקיז וסגול', '#0f766e', '#a21caf'] };

const isHex = v => /^#[0-9a-f]{6}$/i.test(v || '');
const parts = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export function contrastOnWhite(hex) {
  const [r, g, b] = parts(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}
// A colour too light to read on white, or under white letters, is darkened just enough.
export function readable(hex) {
  let out = hex;
  for (let k = 1; contrastOnWhite(out) < 4.5 && k > 0; k -= 0.02) out = '#' + parts(hex).map(v => Math.round(v * k).toString(16).padStart(2, '0')).join('');
  return out;
}
export const accentOf = settings => (isHex(settings?.accent) ? settings.accent : ACCENTS[settings?.accent]?.[1] || ACCENTS.indigo[1]);

export const THEMES = { light: 'בהיר', dark: 'כהה', auto: 'לפי המכשיר' };
export const THEME_KEY = 'anav.theme';   // on its own, so that index.html can read it before anything is drawn
export const DARK_SHEET = '#151b2a';     // --surface of the dark look (tokens.css)
const light = hex => { const [r, g, b] = parts(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = light(a) + 0.05, y = light(b) + 0.05; return Math.max(x, y) / Math.min(x, y); };
// The same hue, light enough to be read on the dark sheet, and to carry dark letters.
export function onDark(hex) {
  const [r, g, b] = parts(hex).map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let l = (max + min) / 2;
  const s = d ? Math.min(0.92, d / (1 - Math.abs(2 * l - 1))) : 0, h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const make = () => '#' + [0, 8, 4].map(n => { const k = (n + h * 2) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
  let out = make();
  while (contrast(out, DARK_SHEET) < 6 && l < 1) { l = Math.min(1, l + 0.01); out = make(); }
  return out;
}
/** Any CSS colour as [r, g, b] from 0 to 255: what is drawn outside the page (a picture, the graphics card) knows no variables. */
export function rgbOf(css) {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  c.fillStyle = css; c.fillRect(0, 0, 1, 1);
  return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
}
const device = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
export const isDark = (settings, dark = !!device?.matches) => settings?.theme === 'dark' || (settings?.theme === 'auto' && dark);

let now = {};
function paint(settings, dark, root) {
  const accent = readable(accentOf(settings)), tone = TONES[settings?.tones] || TONES.classic, shade = dark ? onDark : v => v;
  if (dark !== (root.getAttribute('data-theme') === 'dark')) {
    // All at once: with the usual small fades each part would turn dark at a speed of its own.
    root.setAttribute('data-theming', '');
    setTimeout(() => root.removeAttribute('data-theming'), 80);
  }
  if (dark) root.setAttribute('data-theme', 'dark'); else root.removeAttribute('data-theme');
  root.style.setProperty('--accent', shade(accent));
  root.style.setProperty('--accent-own', accent);   // the backdrop is drawn from the colour itself
  root.toggleAttribute('data-tones', tone !== TONES.classic);
  root.style.setProperty('--gain', shade(tone[1]));
  root.style.setProperty('--loss', shade(tone[2]));
}
export function applyLook(settings, root = document.documentElement) {
  now = settings || {};
  paint(now, isDark(now), root);
  try { if (now.theme) localStorage.setItem(THEME_KEY, now.theme); else localStorage.removeItem(THEME_KEY); } catch (_) { /* no storage */ }
}
/** Runs make() while the page has the light look, and gives the page its own look back before anything is painted. */
export function inLight(make) {
  const root = document.documentElement, dark = isDark(now);
  if (dark) paint(now, false, root);
  try { return make(); } finally { if (dark) paint(now, true, root); }
}
device?.addEventListener('change', () => { if (now.theme === 'auto') applyLook(now); });
// Paper is white.
globalThis.addEventListener?.('beforeprint', () => { if (isDark(now)) paint(now, false, document.documentElement); });
globalThis.addEventListener?.('afterprint', () => { if (isDark(now)) paint(now, true, document.documentElement); });

// A saved order of an area's screens: known ones in that order, then any the order does not know.
export function ordered(keys, saved) {
  const first = (Array.isArray(saved) ? saved : []).filter((k, i, all) => keys.includes(k) && all.indexOf(k) === i);
  return [...first, ...keys.filter(k => !first.includes(k))];
}

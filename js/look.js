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

export function applyLook(settings, root = document.documentElement) {
  const accent = readable(accentOf(settings)), plain = accent === ACCENTS.indigo[1];
  root.toggleAttribute('data-accent', !plain);
  if (plain) root.style.removeProperty('--accent'); else root.style.setProperty('--accent', accent);
  const tone = TONES[settings?.tones];
  root.toggleAttribute('data-tones', !!tone && settings.tones !== 'classic');
  root.style.setProperty('--gain', (tone || TONES.classic)[1]);
  root.style.setProperty('--loss', (tone || TONES.classic)[2]);
}

// A saved order of an area's screens: known ones in that order, then any the order does not know.
export function ordered(keys, saved) {
  const first = (Array.isArray(saved) ? saved : []).filter((k, i, all) => keys.includes(k) && all.indexOf(k) === i);
  return [...first, ...keys.filter(k => !first.includes(k))];
}

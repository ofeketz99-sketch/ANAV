// The moving averages on the chart of the position calculator: which are shown, and how each looks. Chosen by the user
// (settings.averages): shown or hidden beside the chart, the look in the settings. Drawn from CSS variables that look.js sets.
import { sma } from './indicators.js';

export const AVERAGES = { 50: { color: '#166534', width: 1.5, line: 'solid' }, 200: { color: '#7f1d3a', width: 2, line: 'solid' } };
export const WIDTHS = { 1: 'דק', 1.5: 'רגיל', 2: 'עבה', 3: 'מודגש' };
export const LINES = { solid: 'רציף', dash: 'מקווקו', dot: 'נקודות' };

/** Every average as it is set now: { 50: { on, color, width, line }, 200: … }. Anything unknown falls back to the original. */
export function averagesOf(settings) {
  return Object.fromEntries(Object.entries(AVERAGES).map(([n, own]) => {
    const s = settings?.averages?.[n] || {};
    return [n, { on: s.on !== false, color: /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : own.color, width: WIDTHS[s.width] ? Number(s.width) : own.width, line: Object.hasOwn(LINES, s.line || '') ? s.line : own.line }];
  }));
}
/** The settings after a change to one average. A change of undefined takes that part back to the original. */
export const withAverage = (settings, n, patch) => ({ averages: { ...settings?.averages, [n]: { ...settings?.averages?.[n], ...patch } } });

// A wider line needs wider gaps to be seen as broken.
export const dashOf = ({ line, width }) => ({ dash: `${4 + width * 2} ${3 + width * 1.5}`, dot: `${width} ${3 + width * 2}` }[line] || 'none');

/** The averages of the last `count` days, from all the days there are: { 50: [number or null, …], 200: … }. */
export const averagesFor = (bars, count) => Object.fromEntries(Object.keys(AVERAGES).map(n => [n, count ? sma(bars.map(b => b[4]), Number(n)).slice(-count) : []]));

// The keyboard: moving inside a list of buttons with the arrows, from one screen to the next, and the short list of all the keys.
// A screen that uses a key for something of its own (a slider, a chart, the questionnaire) handles it first, and nothing is done here.
import { openSheet } from './sheet.js';

const BARS = '.seg, .area-tabs, .notes-mode, .inv-chips, .top-actions, .tr-kinds, .swatches, #backdropPick', PICKS = '.seg, .area-tabs, .notes-mode';
const LINES = '.tree', ROWS = 'tbody';
const TYPING = 'input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, select, [contenteditable]';

/** What a key means in a list that is read from right to left: 1 next, -1 before, 'first', 'last', or 0 for nothing. */
export function stepOf(key, { rows = false, ltr = false } = {}) {
  if (key === 'Home') return 'first';
  if (key === 'End') return 'last';
  if (rows) return { ArrowDown: 1, ArrowUp: -1 }[key] || 0;
  return ({ ArrowLeft: 1, ArrowRight: -1 }[key] || 0) * (ltr ? -1 : 1);
}
/** The place after a step; in a bar of buttons the end leads to the beginning. */
export function placeOf(step, at, count, round = false) {
  if (step === 'first') return 0;
  if (step === 'last') return count - 1;
  return round ? (at + step + count) % count : Math.max(0, Math.min(count - 1, at + step));
}

const KEYS = [
  ['בין מסכים', [['Alt + →', 'אחורה, למסך שהיה פתוח קודם'], ['Alt + ←', 'קדימה'], ['Alt + ↑ ↓', 'המסך הקודם או הבא בתפריט'], ['Ctrl + K', 'חיפוש מסך, תרחיש, סימול או פעולה'], ['/', 'חיפוש, כשלא מקלידים בשדה']]],
  ['בתוך המסך', [['Tab', 'לכפתור או לשדה הבא'], ['← →', 'בין לשוניות, בוררים וכפתורים באותה שורה'], ['↑ ↓', 'בין שורות בתפריט ובטבלה'], ['Enter', 'פתיחה או בחירה'], ['Ctrl + Z', 'ביטול הפעולה האחרונה'], ['Esc', 'סגירת חלון']]],
];
export function showKeys() {
  openSheet({ title: 'קיצורי מקלדת', html: KEYS.map(([title, list]) => `<h3>${title}</h3><dl class="keys-list">${list.map(([k, what]) => `<div><dt><kbd>${k}</kbd></dt><dd>${what}</dd></div>`).join('')}</dl>`).join('') }).el.classList.add('is-small');
}

/** search(): opens the search · menu: the tree of the screens · back, forward: the two buttons of trail.js. */
export function initKeys({ search, menu, back, forward }) {
  const shown = list => list.filter(b => !b.disabled && b.getClientRects().length);
  function near(step) {
    const all = [...menu.querySelectorAll('a.tree-item')].filter(a => !a.closest('[hidden]')), at = all.findIndex(a => a.getAttribute('aria-current') === 'page');
    const to = all[at < 0 ? (step > 0 ? 0 : all.length - 1) : at + step];
    to?.click();
    to?.scrollIntoView({ block: 'nearest' });
  }
  // A bar that is drawn again after a choice gets the focus back on the chosen button.
  function hold(button, bar) {
    if (button.isConnected && button === document.activeElement) return;
    const label = bar.getAttribute('aria-label'), again = bar.isConnected ? bar : [...document.querySelectorAll(PICKS)].find(b => label && b.getAttribute('aria-label') === label && b.getClientRects().length);
    if (document.activeElement === document.body || !document.activeElement) again?.querySelector('[aria-pressed="true"], [aria-selected="true"]')?.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey) return;
    const at = e.target, open = document.querySelector('dialog[open], [popover]:popover-open');
    if (e.altKey) {
      // The arrows as the two buttons show them: in a page read from the right, back is to the right.
      const go = { ArrowRight: back, ArrowLeft: forward }[e.key], step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (go && !go.disabled && !e.shiftKey && !open) { e.preventDefault(); go.click(); }
      if (step && !e.shiftKey && !open && !at.matches?.('select')) { e.preventDefault(); near(step); }
      return;
    }
    if (at.matches?.(TYPING)) return;
    // By the key's place, so that it is the same one in Hebrew.
    if (e.code === 'Slash' && !open) { e.preventDefault(); if (e.shiftKey) showKeys(); else search(); return; }
    if (e.shiftKey || !at.closest || at.matches('input')) return;
    const bar = at.closest(BARS), lines = !bar && at.closest(LINES), row = !bar && !lines && at.closest('tr'), box = bar || lines || (row && at.closest(ROWS));
    if (!box) return;
    const step = stepOf(e.key, { rows: !bar, ltr: getComputedStyle(box).direction === 'ltr' });
    if (!step) return;
    const list = shown([...box.querySelectorAll(bar ? 'button' : lines ? 'summary, a.tree-item, button.tree-item' : 'tr[tabindex]')]), from = list.indexOf(row && !row.matches('[tabindex]') ? null : row || at.closest('button, summary, a'));
    if (from < 0 || list.length < 2) return;
    e.preventDefault();
    const to = list[placeOf(step, from, list.length, !!bar)];
    to.focus({ preventScroll: !!bar });
    if (bar?.matches(PICKS) && to.matches('[aria-pressed="false"], [aria-selected="false"]')) { to.click(); requestAnimationFrame(() => hold(to, bar)); }
  });
}

// ── A switch of two: a press anywhere on it moves to the other side. With data-each, each side is pressed by itself ──
const TWO = '.seg, .notes-mode, .area-tabs, .tr-kinds', ON = '[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"]';
/** The side that is not chosen, when `bar` is a choice between exactly two; else null. */
export function otherSide(buttons) {
  const on = buttons.filter(b => b.on);
  return buttons.length === 2 && on.length === 1 ? buttons.find(b => !b.on) : null;
}
export function initSwitches() {
  document.addEventListener('click', e => {
    const bar = e.isTrusted && e.target.closest?.(TWO);
    if (!bar || bar.matches('[data-each]')) return;
    const button = e.target.closest('button');
    if (button && !button.matches(ON)) return;
    const other = otherSide([...bar.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => ({ b, on: b.matches(ON) })))?.b;
    if (!other || other.disabled) return;
    e.preventDefault(); e.stopPropagation();
    if (button === document.activeElement) other.focus({ preventScroll: true });
    other.click();
  }, true);
}

// A field that knows papers: while a symbol or a company name is typed, it suggests what is in the portfolio and the log
// first, and then every paper the site can price (market-data.js, search). Choosing gives { symbol, market, name, kind }.
import { MarketData } from './market-data.js';
import { PositionQuote as Q } from './position-quote.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export const MARKET_LABEL = { US: 'ארה״ב', TASE: 'ת״א', CRYPTO: 'קריפטו' };
const KIND_LABEL = { etf: 'קרן סל', fund: 'קרן' };
const WAIT = 220;
let count = 0;

/** The list to show: known papers first, then the found ones that are not among them. */
export function mergePapers(known, found, limit = 8) {
  const out = known.map(x => ({ symbol: x.symbol, market: x.market, name: x.name, held: x.held > 0, known: true }));
  for (const f of found) {
    const same = out.find(x => x.symbol === f.symbol && (!x.market || x.market === f.market));
    if (same) { same.name ||= f.name; same.kind = f.kind; same.exchange = f.exchange; } else out.push({ ...f });
  }
  return out.slice(0, limit);
}
/** What was typed, as a paper: the exact symbol from the list, else the text itself when it can be a symbol. */
export function paperOf(text, items) {
  const symbol = Q.clean(text);
  if (!symbol) return { symbol: '' };
  return items.find(x => x.symbol === symbol) || (Q.valid(symbol) ? { symbol, market: MarketData.CRYPTO.test(symbol) ? 'CRYPTO' : null } : null);
}

/** input: the text field · data: () => { holdings, instruments, transactions } · pick(paper) · bad(text): not a symbol. */
export function attachTicker(input, { data, pick, bad = () => {} }) {
  const id = 'tickers' + (++count), list = document.createElement('ul');
  list.className = 'ticker-list'; list.id = id; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'ניירות מתאימים');
  if ('popover' in list) list.popover = 'manual'; else list.hidden = true;
  input.after(list);
  for (const [k, v] of Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': id, 'aria-expanded': 'false', autocomplete: 'off', spellcheck: 'false', dir: 'ltr' })) input.setAttribute(k, v);
  let items = [], at = 0, timer = 0, asked = 0, taken = Q.clean(input.value), state = '';

  const isOpen = () => (list.popover ? list.matches(':popover-open') : !list.hidden);
  function place() {
    const r = input.getBoundingClientRect(), wide = Math.min(Math.max(r.width, 300), innerWidth - 16);
    const rtl = getComputedStyle(input.parentElement).direction === 'rtl', left = rtl ? r.right - wide : r.left;
    Object.assign(list.style, { width: wide + 'px', left: Math.max(8, Math.min(left, innerWidth - wide - 8)) + 'px', top: r.bottom + 5 + 'px', maxHeight: Math.max(150, innerHeight - r.bottom - 18) + 'px' });
  }
  function show(on) {
    if (on) place();
    if (on !== isOpen()) { if (list.popover) list[on ? 'showPopover' : 'hidePopover'](); else list.hidden = !on; }
    input.setAttribute('aria-expanded', String(on));
    if (!on) input.removeAttribute('aria-activedescendant');
  }
  function draw() {
    at = Math.min(at, Math.max(0, items.length - 1));
    list.innerHTML = items.map((x, i) => `<li role="option" id="${id}-${i}" data-i="${i}" aria-selected="${i === at}"><b dir="ltr">${esc(x.symbol)}</b><span>${esc(x.name || '')}</span><small>${esc([x.held ? 'בתיק' : x.known ? 'ביומן' : KIND_LABEL[x.kind], x.exchange || MARKET_LABEL[x.market]].filter(Boolean).join(' · '))}</small></li>`).join('')
      + (state ? `<li class="ticker-state" role="presentation">${esc(state)}</li>` : '');
    show(items.length > 0 || !!state);
    if (items.length) input.setAttribute('aria-activedescendant', `${id}-${at}`);
  }
  function suggest() {
    clearTimeout(timer);
    const text = input.value.trim(), known = Q.suggest(text, data(), text ? 4 : 6), turn = ++asked;
    items = mergePapers(known, []);
    state = '';
    at = 0;
    if (!text) { draw(); return; }
    if (/[^\x20-\x7e]/.test(text)) { state = items.length ? '' : 'חיפוש ניירות חדשים עובד באנגלית: סימול או שם חברה'; draw(); return; }
    if (!items.length) state = 'מחפש…';
    draw();
    timer = setTimeout(async () => {
      let found = [], failed = false;
      try { found = await MarketData.search(text); } catch (_) { failed = true; }
      if (turn !== asked || document.activeElement !== input) return;
      items = mergePapers(known, found);
      state = items.length ? '' : failed ? 'החיפוש לא זמין כרגע. אפשר להקליד סימול מלא' : 'לא נמצא נייר כזה';
      draw();
    }, WAIT);
  }
  function take(paper) {
    asked++; clearTimeout(timer); show(false);
    if (!paper) { bad(input.value); return; }
    input.value = taken = paper.symbol;
    pick(paper);
  }
  input.addEventListener('input', suggest);
  input.addEventListener('focus', () => { if (!Q.clean(input.value)) suggest(); });
  input.addEventListener('keydown', e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); if (!isOpen()) suggest(); else if (items.length) { at = (at + step + items.length) % items.length; draw(); list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); } }
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); take(isOpen() && items.length ? items[at] : paperOf(input.value, items)); }
    if (e.key === 'Escape' && isOpen()) { e.preventDefault(); e.stopPropagation(); asked++; clearTimeout(timer); show(false); }
    if (e.key === 'Tab') show(false);
  });
  // Leaving the field takes what was typed, unless the field itself was drawn again.
  input.addEventListener('blur', () => setTimeout(() => {
    if (!input.isConnected || document.activeElement === input) return;
    show(false);
    if (Q.clean(input.value) !== taken) take(paperOf(input.value, items));
  }, 120));
  list.addEventListener('pointerdown', e => { e.preventDefault(); const li = e.target.closest('[data-i]'); if (li) take(items[Number(li.dataset.i)]); });
  addEventListener('scroll', e => { if (input.isConnected && isOpen() && e.target !== list) show(false); }, { passive: true, capture: true });
  return { set(symbol) { taken = Q.clean(symbol); } };
}

// The export of the screen that is open, as it is seen: to Excel, from what stands on the page (the values, the cards, the tables and
// the charts), and to PDF, by the browser's own print window on a page as wide as the screen. Nothing is computed again here, so a
// new screen is exported without a word about it. The export of all the data is in export-files.js.

// ── A text of the page as a cell of a sheet ──
const clean = t => String(t ?? '').replace(/[\u200e\u200f\u061c\u2066-\u2069\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim();
const NUMBER = /^([+−-]?)([₪$€£]?)([+−-]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?([₪$€£%]?)$/;
/** { v: a cell of xlsx.js, sign: the currency it was written with }. What is not wholly a number or a date stays as it is written. */
export function cellOf(text) {
  const t = clean(text), d = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})$/.exec(t), m = NUMBER.exec(t);
  if (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(t)) return { v: { d: t }, sign: '' };
  if (d && +d[1] >= 1 && +d[1] <= 31 && +d[2] >= 1 && +d[2] <= 12) return { v: { d: `${d[3].length === 2 ? '20' + d[3] : d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` }, sign: '' };
  // A long number with a zero in front is a code, as of a card or an account.
  if (!m || /^0\d/.test(m[4]) || m[1] && m[3] || m[2] && m[6]) return { v: t, sign: '' };
  const x = Number(m[4].replaceAll(',', '') + (m[5] || '')) * (/[−-]/.test(m[1] + m[3]) ? -1 : 1);
  if (m[6] === '%') return { v: { p: Number((x / 100).toFixed(8)) }, sign: '' };
  return { v: m[5] ? { n: x } : x, sign: m[2] || m[6] };
}
/** A sheet from texts. The currency of a column goes to its title; a column with several keeps them beside the numbers. Empty columns are left out. */
export function tableRows(head, rows) {
  const wide = Math.max(head.length, ...rows.map(r => r.length)), cols = [];
  for (let c = 0; c < wide; c++) {
    const title = clean(head[c]), cells = rows.map(r => cellOf(r[c])), signs = [...new Set(cells.filter(x => typeof x.v !== 'string').map(x => x.sign))], mixed = signs.filter(Boolean).length && signs.length > 1;
    if (!title && cells.every(x => x.v === '')) continue;
    cols.push([signs[0] && !mixed && !title.includes(signs[0]) ? `${title} (${signs[0]})`.trim() : title, ...cells.map((x, i) => (mixed && x.sign ? clean(rows[i][c]) : x.v))]);
  }
  return [head, ...rows].map((_, r) => cols.map(col => col[r]));
}
/** The marks of a chart as a table: a row for each place on it, a column for each measure. marks: [[head, [[name, value]…]]…] */
export function markRows(marks) {
  const names = [], rows = new Map();
  marks.forEach(([head, list], i) => {
    // Two marks of one place that measure the same thing, as in a scatter, are two rows.
    const at = rows.has(head) && list.some(([n]) => rows.get(head)[n] !== undefined) ? `${head}\n${i}` : head, row = rows.get(at) || { '': head };
    for (const [n, v] of list) { if (!names.includes(n)) names.push(n); row[n] = v; }
    rows.set(at, row);
  });
  return tableRows(['', ...names], [...rows.values()].map(r => [r[''], ...names.map(n => r[n] ?? '')]));
}

// ── The page ──
const seen = el => el.checkVisibility({ visibilityProperty: true });
const SKIP = '[aria-hidden="true"], svg, script, style, option, .slider-row, .area-tabs, [role="tablist"], [data-fill-skip]';
/** The words of an element, with what was chosen or typed in it. */
function wordsOf(el) {
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) out += n.data;
    else if (n.nodeType !== 1 || n.matches('svg, script, style, datalist') || !seen(n)) continue;
    else if (n.matches('br')) out += ' ';
    else if (n.matches('.icon-btn, button[aria-label]') && clean(n.textContent).length < 2) continue;   // a tool of the row, as ½ or ✕
    else if (n.matches('select')) out += ' ' + (n.selectedOptions[0]?.textContent || '');
    else if (n.matches('input, textarea')) out += ['checkbox', 'radio', 'range', 'file', 'button'].includes(n.type) ? '' : ' ' + n.value;
    else out += (getComputedStyle(n).display.startsWith('inline') ? '' : ' ') + wordsOf(n) + (getComputedStyle(n).display.startsWith('inline') ? '' : ' ');
  }
  return out;
}
const titleOf = (el, name) => { for (let e = el.parentElement; e && !e.matches('main'); e = e.parentElement) { const h = [...e.querySelectorAll('h2, h3')].find(x => seen(x) && !(x.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING)); if (h) return clean(wordsOf(h)); if (e.matches('.card')) break; } return name; };
const pair = (name, text, note = '') => { const { v, sign } = cellOf(text); return [clean(name), v, sign, clean(note)]; };

/** Lists shown a part at a time are opened to their end first. */
export function openAll(view) {
  const more = () => [...view.querySelectorAll('#budAllMore, #incMore, [data-do="more"]')].find(b => seen(b) && /^עוד/.test(b.textContent.trim()));
  for (let n = 0, b; n < 400 && (b = more()); n++) b.click();
}
/** A cell of a table: its words, or what its data-cell says, with | between two columns (its title has the same in data-cols). */
const cellsOf = c => [...(c.dataset.cell ?? c.dataset.cols ?? wordsOf(c)).split(c.dataset.cell || c.dataset.cols ? '|' : /$^/), ...Array(Math.max(0, c.colSpan - 1)).fill('')];
/** The rows of a table on the page. Where a number has small words beside it, as the source of a price, they get a column of their own. */
function readTable(t) {
  const heads = [...(t.tHead?.rows || [])], body = [...t.rows].filter(r => !heads.includes(r) && seen(r)), notes = new Map();
  const rows = body.map((r, y) => [...r.cells].flatMap(cellsOf).map((text, x) => {
    const c = r.cells[x], small = r.cells.length === heads.at(-1)?.cells.length && !c?.dataset.cell && c?.querySelector('small'), note = small ? clean(wordsOf(small)) : '', main = note ? clean(clean(text).replace(note, '')) : text;
    if (!note || typeof cellOf(main).v === 'string') return text;
    notes.set(x, (notes.get(x) || new Map()).set(y, note));
    return main;
  }));
  const head = heads.length ? [...heads.at(-1).cells].flatMap(cellsOf) : (rows[0] || []).map(() => '');
  for (const x of [...notes.keys()].sort((a, b) => b - a)) { head.splice(x + 1, 0, clean(head[x]) + ', פירוט'); rows.forEach((r, y) => r.splice(x + 1, 0, notes.get(x).get(y) || '')); }
  return { head, rows };
}
/** The sheets of a screen: the first has its values, its cards and its words, and every table and chart has one of its own. */
export function pageSheets(view, name) {
  const first = [[name], [{ d: new Date().toLocaleDateString('sv') }]], sheets = [], part = (title, rows) => { if (rows.length) first.push([], [title], ...rows); };
  const fields = [...view.querySelectorAll('.slider-row')].filter(seen).map(r => { const range = r.querySelector('input[type="range"]'), own = r.querySelector('select'); return pair(r.querySelector('label')?.textContent || range?.getAttribute('aria-label'), range?.getAttribute('aria-valuetext') || range?.value || own?.selectedOptions[0]?.textContent || ''); });
  part('נתונים', fields.filter(r => r[0]));
  const kpis = [...view.querySelectorAll('.kpi')].filter(k => seen(k) && k.querySelector('.kpi-label'));
  part('תוצאות', kpis.map(k => pair(k.querySelector('.kpi-label').textContent, wordsOf(k.querySelector('.kpi-value') || k), k.querySelector('.kpi-note')?.textContent)));
  for (const t of view.querySelectorAll('table')) {
    if (!seen(t)) continue;
    const { head, rows } = readTable(t);
    if (rows.length) sheets.push({ name: titleOf(t, name), table: true, rows: tableRows(head, rows) });
  }
  for (const c of view.querySelectorAll('svg')) {
    const marks = seen(c) ? [...c.querySelectorAll('[data-tip]')].map(m => JSON.parse(m.dataset.tip)) : [];
    if (marks.length) sheets.push({ name: titleOf(c, name), table: true, rows: markRows(marks) });
  }
  // Everything else that is written on the page, a line for a line.
  const lines = new Map(), walk = document.createTreeWalker(view, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, n => {
    if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
    return n.matches(`${SKIP}, table, .page-head, button, select, input, textarea, .note:empty`) || n.matches('.kpi') && kpis.includes(n) || !seen(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
  });
  while (walk.nextNode()) {
    let line = walk.currentNode.parentElement;
    while (line !== view && getComputedStyle(line).display.startsWith('inline')) line = line.parentElement;
    const row = line.closest('.kpi, li, dl > div, .cal-days, .cal-month, .cal-count') || line;
    if (!lines.has(row)) lines.set(row, new Map());
    const cells = lines.get(row);
    cells.set(line, (cells.get(line) || '') + walk.currentNode.data);
  }
  // A heading whose card is only a table or a chart has nothing under it here, and is left out.
  const text = [...lines].map(([row, cells]) => ({ head: row.matches('h2, h3'), cells: [...cells.values()].map(t => cellOf(t).v).filter(v => v !== '') })).filter(l => l.cells.length).filter((l, i, all) => !l.head || all[i + 1] && !all[i + 1].head);
  if (text.length) first.push([], ...text.flatMap((l, i) => (l.head && i ? [[], l.cells] : [l.cells])));
  return [{ name: 'הדף', rows: first }, ...sheets.filter(s => s.rows.length > 1)];
}

/** The rules of the screen's width stay in force on paper as they are now, so that the file has the layout of the screen. Returns the way back. */
function freezeLayout() {
  const was = [], walk = rules => {
    for (const r of rules) {
      if (r.media && /width|height/.test(r.media.mediaText) && !/print/.test(r.media.mediaText)) { was.push([r.media, r.media.mediaText]); r.media.mediaText = matchMedia(r.media.mediaText).matches ? 'all' : 'not all'; }
      if (r.cssRules && !(r instanceof CSSStyleRule)) walk(r.cssRules);
    }
  };
  for (const s of document.styleSheets) { try { walk(s.cssRules); } catch { /* a sheet of another site is closed to reading */ } }
  return () => { for (const [m, text] of was) m.mediaText = text; };
}
const WIDE = 900;   // a narrower window, as a phone, is printed on a plain page
/** The top bar is not on paper, so the name of the page and the day are put there. */
const headOf = title => { const el = document.createElement('header'); el.className = 'print-head'; el.innerHTML = '<h1></h1><p class="sub"></p>'; el.firstChild.textContent = title; el.lastChild.textContent = new Date().toLocaleDateString('he-IL'); return el; };
/** Opens the print window, where the page is saved as a PDF. The page of the file is as wide as the screen's, so nothing on it moves. */
export function printPage(name, title) {
  const head = headOf(title), css = document.createElement('style'), was = document.title, w = Math.round(document.getElementById('main').offsetWidth) + 56;
  css.textContent = innerWidth < WIDE ? '@page { size: A4; margin: 10mm; }' : `@page { size: ${w}px ${Math.round(w / 1.414)}px; margin: 24px 28px; }`;
  head.classList.toggle('is-plain', innerWidth < WIDE);
  document.head.append(css);
  document.getElementById('main').prepend(head);
  const thaw = innerWidth < WIDE ? () => {} : freezeLayout();
  document.title = name;   // the name the file gets
  addEventListener('afterprint', () => { css.remove(); head.remove(); thaw(); document.title = was; }, { once: true });
  window.print();
}

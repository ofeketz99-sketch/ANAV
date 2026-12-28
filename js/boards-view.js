// Boards: the user's own charts over the trades, the actions, the holdings and the value of the portfolio. A chart is a saved
// choice of data, axis, measure and type (chart-data.js), so it follows the data by itself. The boards of the old site
// (anav.dashboards.v1) have the same form and open here as they are.
import { ask } from './ask.js';
import { openSheet } from './sheet.js';
import { icon } from './icons.js';
import { ChartData as C } from './chart-data.js';
import { arrangeWindow, picture } from './home-layout.js';
import { drawResult, full, exportSvg, COLORS, COLOR_NAMES, dayLabel, xLabel } from './charts.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const OLD_RANGE = { '1m': 'r30', '3m': 'r91', '6m': 'r182', '1y': 'r365' };

// What was put in less what was taken out, what was gained or lost on it, and how the money stands now, in cash and in papers.
// The first two together are the last two together, so a withdrawal is seen as one and not as a loss.
const MONEY = { title: 'הפקדות, תשואה, מזומן והשקעות', dataset: 'daily', x: 'date', grain: 'week', metrics: ['net', 'profit', 'cash', 'invested'].map(field => ({ field, agg: 'last' })), type: 'line' };
/** The chart this one took the place of: the value beside the deposits, where every withdrawal looked like a loss. */
const isValueChart = c => c.dataset === 'daily' && c.type === 'line' && c.metrics.some(m => m.field === 'value') && c.metrics.some(m => m.field === 'net' || m.field === 'flow');
/** The chart of the profit alone, which stood here in version 2. */
const isProfitChart = c => c.dataset === 'daily' && c.type === 'line' && c.metrics.length === 1 && c.metrics[0].field === 'profit';
export function defaultBoard() {
  let n = 0; // fixed ids: until a change is saved, the ready board is built again on every read
  const w = (title, cfg, size = 'm') => ({ id: 'ready-' + (++n), size, cfg: { title, ...cfg } }), closed = [{ field: 'status', value: 'סגורה' }];
  return { id: 'b-default', name: 'סקירה', range: 'all', widgets: [
    w('שווי האחזקות', { dataset: 'holdings', metrics: [{ field: 'valueIls', agg: 'sum' }], type: 'kpi' }, 's'),
    w('נטו בעסקאות סגורות', { dataset: 'trades', metrics: [{ field: 'netUSD', agg: 'sum' }], type: 'kpi' }, 's'),
    w('תשואה ממוצעת לעסקה', { dataset: 'trades', metrics: [{ field: 'returnPct', agg: 'avg' }], filters: closed, type: 'kpi' }, 's'),
    w(MONEY.title, MONEY, 'l'),
    w('רווח נטו לפי חודש', { dataset: 'trades', x: 'endDate', grain: 'month', metrics: [{ field: 'netUSD', agg: 'sum' }], type: 'bar' }),
    w('חלוקת התיק לפי סקטור', { dataset: 'holdings', x: 'sector', metrics: [{ field: 'valueIls', agg: 'sum' }], type: 'donut' }),
    w('הפקדות ומשיכות לפי חודש', { dataset: 'actions', x: 'date', grain: 'month', metrics: [{ field: 'depositsILS', agg: 'sum' }], type: 'bar' }),
    w('עמלות מצטברות', { dataset: 'actions', x: 'date', grain: 'month', metrics: [{ field: 'feeUSD', agg: 'cum' }], type: 'line' }),
    w('ימי החזקה מול תשואה', { dataset: 'trades', metrics: [{ field: 'days', agg: 'avg' }, { field: 'returnPct', agg: 'avg' }], filters: closed, type: 'scatter' }),
    w('תוצאות לפי נייר', { dataset: 'trades', x: 'symbol', metrics: [{ field: 'netUSD', agg: 'sum' }], type: 'bar' }),
  ] };
}
/** Saved boards as they can be used: what is not a board or a chart is left out. No usable board: the ready one.
 * Boards saved before version 3 get the chart of the money in place of the one of the value and the deposits, once. */
export function readBoards(raw, ready = defaultBoard) {
  const boards = (Array.isArray(raw?.boards) ? raw.boards : []).filter(b => isObj(b) && typeof b.id === 'string' && Array.isArray(b.widgets))
    .map(b => ({ ...b, name: String(b.name || 'לוח').slice(0, 40), range: OLD_RANGE[b.range] || b.range || 'all', widgets: b.widgets.filter(w => isObj(w) && isObj(w.cfg) && Array.isArray(w.cfg.metrics)).map((w, i) => ({ ...w, id: String(w.id || 'w' + i), size: ['s', 'm', 'l'].includes(w.size) ? w.size : 'm' })) }));
  if (!(raw?.version >= 3)) for (const b of boards) for (const w of b.widgets) if (raw?.version === 2 ? isProfitChart(w.cfg) : isValueChart(w.cfg)) w.cfg = { ...MONEY, grain: w.cfg.grain || MONEY.grain };
  if (!boards.length) boards.push(ready());
  for (const b of boards) b.off = (Array.isArray(b.off) ? b.off : []).filter(id => b.widgets.some(w => w.id === id));
  return { version: 3, active: boards.some(b => b.id === raw?.active) ? raw.active : boards[0].id, boards };
}
/** How many of the board's six columns each chart takes, in the order it has, so that no row is left with a hole: the small and
 * the half charts between two full ones are shared out over as few rows as hold them, and each row is stretched to its end.
 * perRow: how many half charts stand side by side. Returns [{ span, row }]. */
export function packBoard(sizes, perRow = 2) {
  const out = [], runs = [];
  let row = 0;
  sizes.forEach((s, i) => { if (s === 'l') runs.push([i]); else if (runs.length && sizes[runs.at(-1)[0]] !== 'l') runs.at(-1).push(i); else runs.push([i]); });
  for (const run of runs) {
    if (sizes[run[0]] === 'l') { out[run[0]] = { span: 6, row: row++ }; continue; }
    const need = i => (sizes[i] === 's' ? 2 : 6 / perRow), rows = [[]];
    let used = 0;
    for (const i of run) { if (used + need(i) > 6) { rows.push([]); used = 0; } rows.at(-1).push(i); used += need(i); }
    // The last row is not left thin: it takes from the one before it while that evens them out.
    if (rows.length > 1) while (rows.at(-2).length - rows.at(-1).length > 1) rows.at(-1).unshift(rows.at(-2).pop());
    for (const r of rows) { const free = 6 % r.length; r.forEach((i, k) => { out[i] = { span: Math.floor(6 / r.length) + (k < free ? 1 : 0), row }; }); row++; }
  }
  return out;
}
const NTH = ['', 'מדד שני', 'מדד שלישי', 'מדד רביעי'];
/** The name of a chart that was given none. */
export function autoTitle(cfg, D) {
  const d = D[cfg.dataset], m = cfg.metrics[0];
  if (cfg.metrics.length > 1) {
    const names = [...new Set(cfg.metrics.map(x => (x.agg === 'count' ? 'מספר ' + d.label : d.fields[x.field].label)))];
    return (names.length < 3 ? names.join(' מול ') : `${names[0]} ועוד ${names.length - 1} מדדים`) + (cfg.x ? ' לפי ' + d.fields[cfg.x].label : '');
  }
  const what = m.agg === 'count' ? 'מספר ' + d.label : C.AGGS[m.agg] === d.fields[m.field].label ? C.AGGS[m.agg] : `${C.AGGS[m.agg]} ${d.fields[m.field].label}`;
  return what + (cfg.x ? ' לפי ' + d.fields[cfg.x].label : '');
}

/** ctx: get() the saved boards, set(boards), datasets(range), period(key) → {all, from, to}, hasData(), open: { dataset: record => … }.
 * For the budget also: root (the id of its box), ready() its first board, first (what a new chart starts from), ranges() the periods
 * to choose from inside the bar, and span(key) that period in words. */
export function createBoards(ctx) {
  const root = document.getElementById(ctx.root || 'boardsBody');
  let win = null, D = null;   // win: the window that arranges the board, while it is open
  const all = () => readBoards(ctx.get(), ctx.ready), first = ctx.first || { dataset: 'trades', x: 'endDate', grain: 'month', metrics: [{ field: 'netUSD', agg: 'sum' }], type: 'bar' };
  const now = s => s.boards.find(b => b.id === s.active);
  const range = b => { if (ctx.ranges) return {}; const p = ctx.period(b.range); return p.all ? {} : { from: p.from, to: p.to }; };
  // Changes one board and saves. The change gets the board and all of them.
  function edit(change) { const s = all(); change(now(s), s); ctx.set(s); render(); win?.redraw(); }

  function render() {
    const s = all(), b = now(s);
    D = ctx.datasets(b.range);
    if (!ctx.hasData()) { root.innerHTML = '<section class="card empty-card"><h2>אין עדיין נתונים לגרפים</h2><p class="sub">הגרפים נבנים מהפעולות, מהאחזקות ומהביצועים, ויתמלאו לבד אחרי הרישום הראשון.</p></section>'; return; }
    const tool = (act, name, ic) => `<button type="button" class="icon-btn" data-bd="${act}" title="${name}" aria-label="${name}">${icon(ic)}</button>`, shown = b.widgets.filter(w => !b.off.includes(w.id));
    root.innerHTML = `<div class="board-bar">${s.boards.length > 1 ? `<select data-bd-pick aria-label="לוח">${s.boards.map(x => `<option value="${esc(x.id)}"${x === b ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : `<h2>${esc(b.name)}</h2>`}
        ${ctx.ranges ? `<label class="period">תקופה<select data-bd-range>${ctx.ranges().map(([k, l]) => `<option value="${k}"${k === b.range ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}${ctx.span ? `<span class="span-text">${esc(ctx.span(b.range))}</span>` : ''}
        <span class="board-tools"><button type="button" class="btn-ghost" data-bd="mode">${icon('grip-vertical')} סידור המסך</button><button type="button" class="btn-primary" data-bd="add">${icon('plus')} גרף חדש</button></span></div>
      ${shown.length ? `<div class="board">${shown.map(w => `<section class="card widget is-${w.size}" data-w="${esc(w.id)}"><header><h2>${esc(w.cfg.title || 'גרף')}</h2><span class="widget-tools">${tool('edit', 'עריכת הגרף', 'pencil')}${tool('save', 'הורדה כתמונה', 'download')}</span></header><div class="widget-body"></div></section>`).join('')}</div>` : '<section class="card empty-card"><h2>הלוח ריק</h2><p class="sub">אפשר להוסיף גרף ראשון בכפתור "גרף חדש".</p></section>'}`;
    draw(b);
  }
  // Each chart is drawn at the real width of its card, so its text keeps its size, and as tall as its row.
  function draw(b = now(all())) {
    const list = b.widgets.map(w => ({ w, el: root.querySelector(`[data-w="${CSS.escape(w.id)}"] .widget-body`) })).filter(x => x.el);
    const place = packBoard(list.map(x => x.w.size), innerWidth >= 1700 ? 3 : 2);
    list.forEach((x, i) => { x.el.parentElement.style.setProperty('--span', place[i].span); x.row = place[i].row; x.r = C.compute(x.w.cfg, D, range(b)); });
    fillRows(list);
  }
  const OWN = ['heatmap', 'table', 'kpi']; // as tall as what is in them
  function fillRows(list) {
    const base = Math.round(Math.max(230, Math.min(330, innerHeight * .27))), put = (x, h) => { x.el.innerHTML = drawResult(x.r, x.w.cfg, x.el.clientWidth, h); };
    for (const x of list) { x.own = OWN.includes(x.w.cfg.type); put(x, base); }
    // The words above and under a drawing take from its height, so that all the cards of a row end together.
    for (const x of list) { x.tall = x.el.scrollHeight; x.svg = x.own ? 0 : x.el.querySelector(':scope > .ch-svg')?.clientHeight || 0; }
    for (const x of list) {
      if (!x.svg || x.el.querySelectorAll(':scope > .ch-svg').length > 1) continue;
      const mates = innerWidth > 760 ? list.filter(y => y.row === x.row) : [x], h = Math.max(base, Math.min(520, Math.max(...mates.filter(y => y.own || !y.svg).map(y => y.tall), 0))) + 24 - (x.tall - x.svg);
      if (Math.abs(h - x.svg) > 1) put(x, h);
    }
  }

  // ── The records behind a mark ──
  function records(cfg, list, from = D) {
    const d = from[cfg.dataset], open = ctx.open?.[cfg.dataset], set = new Set(list), rows = d.rows.filter(r => set.has(String(r.id))), cols = Object.entries(d.fields).filter(([, f]) => !f.old).slice(0, 8).filter(([k]) => rows.some(r => r[k] !== null && r[k] !== undefined));
    const cell = (r, [k, f]) => (r[k] === null || r[k] === undefined ? '–' : f.type === 'num' ? `<bdi>${full(r[k], f.unit)}</bdi>` : f.type === 'date' ? (f.grain ? xLabel(r[k].slice(0, 7), f.grain) : dayLabel(r[k])) : esc(r[k]));
    const sheet = openSheet({ title: cfg.title || 'הרשומות', sub: rows.length === 1 ? 'רשומה אחת' : rows.length + ' רשומות' + (open ? '. ' + open.says : ''), wide: true,
      html: `<div class="table-wrap"><table class="table"><thead><tr>${cols.map(([, f]) => `<th>${esc(f.label)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 500).map(r => `<tr${open ? ` class="is-link" tabindex="0" role="button" data-record="${esc(r.id)}"` : ''}>${cols.map(c => `<td${c[1].type === 'num' ? ' class="num"' : ''}>${cell(r, c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${rows.length > 500 ? `<p class="sheet-note">מוצגות 500 מתוך ${rows.length}.</p>` : ''}` });
    const go = e => { const tr = open && e.target.closest('[data-record]'); if (tr) { sheet.close(); open.go(rows.find(r => String(r.id) === tr.dataset.record)); } };
    sheet.body.addEventListener('click', go);
    sheet.body.addEventListener('keydown', e => { if (e.key === 'Enter') go(e); });
  }

  // ── Building a chart: the preview follows every choice ──
  function build(w) {
    let draft = w ? JSON.parse(JSON.stringify({ ...w.cfg, size: w.size })) : { title: '', group: '', filters: [], legend: true, labels: false, refs: false, color: 0, size: 'm', ...JSON.parse(JSON.stringify(first)) };
    draft.filters ||= [];
    const sheet = openSheet({ title: w ? 'עריכת גרף' : 'גרף חדש', wide: true }), body = sheet.body;
    body.classList.add('builder');
    const opt = (v, l, sel) => `<option value="${esc(v)}"${String(sel ?? '') === String(v) ? ' selected' : ''}>${esc(l)}</option>`;
    const nums = d => Object.entries(d.fields).filter(([, f]) => f.type === 'num'), cats = d => Object.entries(d.fields).filter(([, f]) => f.type === 'cat' && !f.old);
    // Whatever the change left without meaning is put right before anything is drawn.
    function tidy() {
      if (!D[draft.dataset]) draft.dataset = first.dataset;
      const d = D[draft.dataset];
      // A field that is not offered any more: the sector of the plan is now simply the sector.
      const now = k => (d.fields[k]?.old ? 'sector' : k);
      draft.x = now(draft.x); draft.group = now(draft.group); draft.filters = draft.filters.map(f => ({ ...f, field: now(f.field) }));
      if (draft.x && !d.fields[draft.x]) draft.x = '';
      if (d.fields[draft.x]?.grain === 'month' && ['day', 'week'].includes(draft.grain)) draft.grain = 'month';
      if (draft.group && (!d.fields[draft.group] || draft.group === draft.x)) draft.group = '';
      draft.metrics = draft.metrics.filter(m => m.agg === 'count' || d.fields[m.field]);
      if (!draft.metrics.length) draft.metrics = [{ field: nums(d)[0][0], agg: C.aggsFor(nums(d)[0][1])[0] }];
      for (const m of draft.metrics) if (m.agg !== 'count' && !C.aggsFor(d.fields[m.field]).includes(m.agg)) m.agg = C.aggsFor(d.fields[m.field])[0];
      const chk = C.check({ ...draft, type: null }, D);
      if (!chk.types.includes(draft.type)) draft.type = C.suggest(draft, D);
      return chk;
    }
    function drawBuilder() {
      const chk = tidy(), d = D[draft.dataset], xf = draft.x && d.fields[draft.x], ff = draft.filters[0]?.field || '';
      const values = ff ? [...new Set(d.rows.flatMap(r => (ff === 'tag' && r.tags?.length ? r.tags : [r[ff]])).filter(v => v !== null && v !== undefined))].sort((a, b) => a.localeCompare(b, 'he')) : [];
      const focus = document.activeElement?.dataset?.ch, at = document.activeElement?.dataset?.i;
      body.innerHTML = `<div class="builder-form"><div class="fields">
          <label class="is-wide">נתונים<select data-ch="dataset">${Object.entries(D).map(([k, v]) => opt(k, `${v.label} (${v.rows.length})`, draft.dataset)).join('')}</select></label>
          ${draft.metrics.map((m, i) => `<div class="metric is-wide"><label>${i ? NTH[i] : 'מה למדוד'}<select data-ch="field" data-i="${i}">${opt('__count', 'מספר רשומות', m.agg === 'count' ? '__count' : m.field)}${nums(d).map(([k, f]) => opt(k, f.label, m.agg === 'count' ? '' : m.field)).join('')}</select></label>${m.agg === 'count' ? '' : `<label>חישוב<select data-ch="agg" data-i="${i}">${C.aggsFor(d.fields[m.field]).map(a => opt(a, C.AGGS[a], m.agg)).join('')}</select></label>`}${draft.metrics.length > 1 ? `<button type="button" class="icon-btn" data-ch="less" data-i="${i}" title="הסרת המדד" aria-label="הסרת המדד ${i + 1}">${icon('x')}</button>` : ''}</div>`).join('')}
          ${draft.metrics.length < C.MAX_METRICS ? `<button type="button" class="btn-ghost is-wide" data-ch="more">+ מדד נוסף (${draft.metrics.length} מתוך ${C.MAX_METRICS})</button>` : ''}
          <label>לפי<select data-ch="x">${opt('', 'בלי ציר (מספר אחד, או פיזור של שני מדדים)', draft.x)}${Object.entries(d.fields).filter(([, f]) => f.type !== 'num' && !f.old).map(([k, f]) => opt(k, f.label, draft.x)).join('')}</select></label>
          ${xf?.type === 'date' ? `<label>כל<select data-ch="grain">${Object.entries(C.GRAINS).filter(([k]) => !xf.grain || !['day', 'week'].includes(k)).map(([k, l]) => opt(k, l, draft.grain)).join('')}</select></label>` : ''}
          <label>פיצול לקבוצות<select data-ch="group">${opt('', 'ללא', draft.group)}${cats(d).filter(([k]) => k !== draft.x).map(([k, f]) => opt(k, f.label, draft.group)).join('')}</select></label>
          <label>סינון<select data-ch="filter">${opt('', 'ללא', ff)}${cats(d).map(([k, f]) => opt(k, f.label, ff)).join('')}</select></label>
          ${ff ? `<label>רק<select data-ch="value">${opt('', 'הכול', draft.filters[0].value)}${values.map(v => opt(v, v, draft.filters[0].value)).join('')}</select></label>` : ''}</div>
        <div class="type-pick"><span id="typeName">סוג הגרף</span><div class="inv-chips" role="group" aria-labelledby="typeName">${Object.entries(C.TYPES).map(([k, l]) => `<button type="button" class="inv-chip" data-type="${k}" aria-pressed="${draft.type === k}"${chk.types.includes(k) ? '' : ` disabled title="${esc(chk.why[k] || '')}"`}>${l}</button>`).join('')}</div></div>
        <div class="fields"><label class="is-wide">כותרת<input type="text" data-ch="title" maxlength="60" value="${esc(draft.title || '')}" placeholder="${esc(chk.errors.length ? '' : autoTitle(draft, D))}" /></label>
          <label>גודל<select data-ch="size">${opt('s', 'קטן', draft.size)}${opt('m', 'חצי שורה', draft.size)}${opt('l', 'שורה מלאה', draft.size)}</select></label><label>צבע<select data-ch="color">${COLOR_NAMES.map((n, i) => opt(i, n, (draft.color || 0) % COLORS.length)).join('')}</select></label>
          <label class="check"><input type="checkbox" data-ch="legend"${draft.legend !== false ? ' checked' : ''} /> מקרא</label><label class="check"><input type="checkbox" data-ch="labels"${draft.labels ? ' checked' : ''} /> ערכים על הגרף</label><label class="check"><input type="checkbox" data-ch="refs"${draft.refs ? ' checked' : ''} /> קו ממוצע${d.limits?.length ? ' ותקרה' : ''}</label></div></div>
        <div class="builder-view"><h3>${esc(draft.title || (chk.errors.length ? 'תצוגה מקדימה' : autoTitle(draft, D)))}</h3><div class="preview"></div><p class="note" role="alert">${esc(chk.errors[0] || '')}</p><div class="form-actions"><button type="button" class="btn-primary" data-ch="done"${chk.errors.length ? ' disabled' : ''}>${w ? 'שמירת הגרף' : 'הוספה ללוח'}</button></div></div>`;
      const box = body.querySelector('.preview');
      box.innerHTML = drawResult(C.compute(draft, D, range(now(all()))), draft, box.clientWidth, innerWidth > 760 ? 380 : undefined);
      if (focus) body.querySelector(`[data-ch="${focus}"]${at !== undefined ? `[data-i="${at}"]` : ''}`)?.focus({ preventScroll: true });
    }
    const metricOf = f => ({ field: f[0], agg: C.aggsFor(f[1])[0] });
    body.addEventListener('change', e => {
      const el = e.target, k = el.dataset.ch, i = Number(el.dataset.i), d = D[draft.dataset];
      if (!k) return;
      if (k === 'dataset') { const next = D[el.value]; Object.assign(draft, { dataset: el.value, x: Object.entries(next.fields).find(([, f]) => f.type === 'date')?.[0] || cats(next)[0]?.[0] || '', group: '', filters: [], metrics: [metricOf(nums(next)[0])] }); }
      else if (k === 'field') draft.metrics[i] = el.value === '__count' ? { agg: 'count' } : metricOf([el.value, d.fields[el.value]]);
      else if (k === 'agg') draft.metrics[i].agg = el.value;
      else if (k === 'filter') draft.filters = el.value ? [{ field: el.value, value: '' }] : [];
      else if (k === 'value') draft.filters[0].value = el.value;
      else if (k === 'color') draft.color = Number(el.value);
      else if (k === 'legend' || k === 'labels' || k === 'refs') draft[k] = el.checked;
      else draft[k] = el.value;
      drawBuilder();
    });
    body.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.type) { draft.type = b.dataset.type; drawBuilder(); return; }
      const k = b.dataset.ch;
      if (k === 'more') {
        // The next one that is not in the chart yet, and of the same unit when there is one: those share a scale.
        const list = nums(D[draft.dataset]), left = list.filter(([n]) => !draft.metrics.some(m => m.field === n)), unit = D[draft.dataset].fields[draft.metrics[0].field]?.unit;
        draft.metrics.push(metricOf(left.find(([, f]) => f.unit === unit) || left[0] || list[0])); drawBuilder();
      }
      if (k === 'less') { draft.metrics.splice(Number(b.dataset.i), 1); drawBuilder(); }
      if (k === 'done') {
        const { size, ...cfg } = draft;
        cfg.title = (cfg.title || '').trim() || autoTitle(cfg, D);
        sheet.close();
        edit(board => { const had = w && board.widgets.find(x => x.id === w.id); if (had) Object.assign(had, { cfg, size }); else board.widgets.push({ id: uid('w'), size, cfg }); });
        if (!w) root.querySelector('.widget:last-child')?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    });
    drawBuilder();
  }
  // ── The board as a sketch: order, size, what is shown, and the boards themselves ──
  const SIZE = { s: ['is-s', 'קטן'], m: ['', 'חצי שורה'], l: ['is-wide', 'שורה מלאה'] }, SHAPE = { line: 'line', area: 'line', kpi: 'kpi', table: 'table', heatmap: 'table', scatter: 'dots', donut: 'ring' };
  function openArrange() {
    const at = id => now(all()).widgets.find(w => w.id === id), nameOf = w => w?.cfg.title || 'גרף';
    const mini = (act, id, name, ic) => `<button type="button" class="icon-btn mini" data-act="${act}" data-of="${esc(id)}" title="${name}" aria-label="${name}: ${esc(nameOf(at(id)))}">${icon(ic)}</button>`;
    win = arrangeWindow({
      title: 'סידור המסך', sub: 'גוררים גרף למקום אחר, משנים גודל או מסתירים. השינוי מיידי.', kind: 'is-board', onClose: () => { win = null; },
      read: () => { const b = now(all()); return { order: b.widgets.map(w => w.id), off: b.off }; },
      place: s => s.order.filter(id => !s.off.includes(id)).map(id => ({ id, cls: SIZE[at(id).size][0] })),
      name: id => nameOf(at(id)), sketch: id => picture(SHAPE[at(id).cfg.type] || 'bars'),
      keep: s => edit(b => { b.widgets.sort((x, y) => s.order.indexOf(x.id) - s.order.indexOf(y.id)); b.off = s.off; }),
      tools: id => `<div class="hl-tools"><button type="button" class="hl-size" data-act="size" data-of="${esc(id)}" title="שינוי גודל">${SIZE[at(id).size][1]}</button>${mini('edit', id, 'עריכת הגרף', 'pencil')}${mini('copy', id, 'שכפול', 'copy')}</div>`,
      trayTools: id => mini('remove', id, 'מחיקה מהלוח', 'trash-2'),
      more: () => `<button type="button" class="btn-ghost" data-act="add">${icon('plus')} גרף חדש</button><button type="button" class="btn-ghost" data-act="rename">שינוי שם</button><button type="button" class="btn-ghost" data-act="new">לוח חדש</button>${all().boards.length > 1 ? '<button type="button" class="btn-ghost" data-act="drop">מחיקת הלוח</button>' : ''}`,
      act: doAct,
    });
  }
  // A name, asked for in a small window.
  function askName(title, value, done) {
    const sheet = openSheet({ title, html: `<form><label>שם הלוח<input name="name" type="text" maxlength="40" value="${esc(value)}" required /></label><div class="form-actions"><button type="submit" class="btn-primary">שמירה</button></div></form>` });
    sheet.body.querySelector('input').select();
    sheet.body.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const name = e.target.elements.name.value.trim(); if (!name) return; sheet.close(); done(name); });
  }
  // A picture of the chart, twice its size so it stays sharp.
  function savePicture(w) {
    const els = [...root.querySelectorAll(`[data-w="${CSS.escape(w.id)}"] svg.ch-svg`)], el = els[0];
    if (!el) { ask('לגרף הזה אין תמונה להורדה: הוא מספר או טבלה.', { yes: 'הבנתי', no: '' }); return; }
    const stamp = new Date().toISOString().slice(0, 10), lines = [...el.parentElement.querySelectorAll('.is-refs li')].map(x => x.textContent), pic = exportSvg(els, [w.cfg.title || '', ...lines].join(' · '), stamp), url = URL.createObjectURL(new Blob([pic.text], { type: 'image/svg+xml' })), img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = pic.width * 2; c.height = pic.height * 2;
      x.scale(2, 2); x.drawImage(img, 0, 0, pic.width, pic.height);
      URL.revokeObjectURL(url);
      c.toBlob(blob => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(w.cfg.title || 'chart').replace(/[\\/:*?"<>|]+/g, '-')} ${stamp}.png`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }, 'image/png');
    };
    img.src = url;
  }

  root.addEventListener('click', e => {
    const id = e.target.closest('[data-w]')?.dataset.w, act = e.target.closest('[data-bd]')?.dataset.bd;
    if (act) { doAct(act, id); return; }
    const hit = e.target.closest('[data-ids]'), w = hit && now(all()).widgets.find(x => x.id === id);
    if (w) records(w.cfg, hit.dataset.ids.split(','));
  });
  async function doAct(act, id) {
    const s = all(), b = now(s), w = b.widgets.find(x => x.id === id), i = b.widgets.indexOf(w);
    if (act === 'mode') openArrange();
    else if (act === 'add') build();
    else if (act === 'edit') build(w);
    else if (act === 'size') edit(x => { x.widgets[i].size = { s: 'm', m: 'l', l: 's' }[w.size]; });
    else if (act === 'copy') edit(x => { x.widgets.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(w)), id: uid('w') }); });
    else if (act === 'save') savePicture(w);
    else if (act === 'remove') { if (await ask(`למחוק את "${w.cfg.title || 'הגרף'}" מהלוח?`, { yes: 'מחיקה', danger: true })) edit(x => { x.widgets = x.widgets.filter(y => y.id !== id); x.off = x.off.filter(k => k !== id); }); }
    else if (act === 'new') askName('לוח חדש', `לוח ${s.boards.length + 1}`, name => edit((_, set) => { const nb = { id: uid('b'), name, range: 'all', widgets: [], off: [] }; set.boards.push(nb); set.active = nb.id; }));
    else if (act === 'rename') askName('שינוי שם', b.name, name => edit(x => { x.name = name; }));
    else if (act === 'drop') { if (await ask(`למחוק את הלוח "${b.name}" ואת הגרפים שבו?`, { yes: 'מחיקה', danger: true })) edit((x, set) => { set.boards = set.boards.filter(y => y.id !== x.id); set.active = set.boards[0].id; }); }
  }
  root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ch-hit')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
  root.addEventListener('change', e => { if (e.target.matches('[data-bd-range]')) edit(b => { b.range = e.target.value; }); if (e.target.matches('[data-bd-pick]')) edit((_, s) => { s.active = e.target.value; }); });
  let wide = 0, timer = 0;
  new ResizeObserver(([x]) => { const w = Math.round(x.contentRect.width); if (!w || Math.abs(w - wide) < 8) return; wide = w; clearTimeout(timer); timer = setTimeout(() => { if (D && root.querySelector('.board')) draw(); }, 120); }).observe(root);
  return { render, records, arrange: openArrange, range: () => now(all()).range, setRange: key => edit(b => { b.range = key; }) };
}

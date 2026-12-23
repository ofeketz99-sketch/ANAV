// Boards: the user's own charts over the trades, the actions, the holdings and the value of the portfolio. A chart is a saved
// choice of data, axis, measure and type (chart-data.js), so it follows the data by itself. The boards of the old site
// (anav.dashboards.v1) have the same form and open here as they are.
import { ask } from './ask.js';
import { openSheet } from './sheet.js';
import { icon } from './icons.js';
import { ChartData as C } from './chart-data.js';
import { drawResult, full, exportSvg, COLORS, COLOR_NAMES, dayLabel } from './charts.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const OLD_RANGE = { '1m': 'r30', '3m': 'r91', '6m': 'r182', '1y': 'r365' };

export function defaultBoard() {
  let n = 0; // fixed ids: until a change is saved, the ready board is built again on every read
  const w = (title, cfg, size = 'm') => ({ id: 'ready-' + (++n), size, cfg: { title, ...cfg } }), closed = [{ field: 'status', value: 'סגורה' }];
  return { id: 'b-default', name: 'סקירה', range: 'all', widgets: [
    w('שווי האחזקות', { dataset: 'holdings', metrics: [{ field: 'valueIls', agg: 'sum' }], type: 'kpi' }, 's'),
    w('נטו בעסקאות סגורות', { dataset: 'trades', metrics: [{ field: 'netUSD', agg: 'sum' }], type: 'kpi' }, 's'),
    w('תשואה ממוצעת לעסקה', { dataset: 'trades', metrics: [{ field: 'returnPct', agg: 'avg' }], filters: closed, type: 'kpi' }, 's'),
    w('שווי התיק לאורך זמן', { dataset: 'daily', x: 'date', grain: 'week', metrics: [{ field: 'value', agg: 'last' }], type: 'area' }, 'l'),
    w('רווח נטו לפי חודש', { dataset: 'trades', x: 'endDate', grain: 'month', metrics: [{ field: 'netUSD', agg: 'sum' }], type: 'bar' }),
    w('חלוקת התיק לפי סקטור', { dataset: 'holdings', x: 'sector', metrics: [{ field: 'valueIls', agg: 'sum' }], type: 'donut' }),
    w('הפקדות ומשיכות לפי חודש', { dataset: 'actions', x: 'date', grain: 'month', metrics: [{ field: 'depositsILS', agg: 'sum' }], type: 'bar' }),
    w('עמלות מצטברות', { dataset: 'actions', x: 'date', grain: 'month', metrics: [{ field: 'feeUSD', agg: 'cum' }], type: 'line' }),
    w('ימי החזקה מול תשואה', { dataset: 'trades', metrics: [{ field: 'days', agg: 'avg' }, { field: 'returnPct', agg: 'avg' }], filters: closed, type: 'scatter' }),
    w('תוצאות לפי נייר', { dataset: 'trades', x: 'symbol', metrics: [{ field: 'netUSD', agg: 'sum' }], type: 'bar' }),
  ] };
}
/** Saved boards as they can be used: what is not a board or a chart is left out. No usable board: the ready one. */
export function readBoards(raw) {
  const boards = (Array.isArray(raw?.boards) ? raw.boards : []).filter(b => isObj(b) && typeof b.id === 'string' && Array.isArray(b.widgets))
    .map(b => ({ ...b, name: String(b.name || 'לוח').slice(0, 40), range: OLD_RANGE[b.range] || b.range || 'all', widgets: b.widgets.filter(w => isObj(w) && isObj(w.cfg) && Array.isArray(w.cfg.metrics)).map((w, i) => ({ ...w, id: String(w.id || 'w' + i), size: ['s', 'm', 'l'].includes(w.size) ? w.size : 'm' })) }));
  if (!boards.length) boards.push(defaultBoard());
  return { version: 1, active: boards.some(b => b.id === raw?.active) ? raw.active : boards[0].id, boards };
}
/** The name of a chart that was given none. */
export function autoTitle(cfg, D) {
  const d = D[cfg.dataset], m = cfg.metrics[0], what = m.agg === 'count' ? 'מספר ' + d.label : `${C.AGGS[m.agg]} ${d.fields[m.field].label}`;
  return what + (cfg.x ? ' לפי ' + d.fields[cfg.x].label : '');
}

/** ctx: get() the saved boards, set(boards), datasets(), period(key) → {all, from, to}, openTrade(id), hasData() */
export function createBoards(ctx) {
  const root = document.getElementById('boardsBody');
  let editing = false, D = null;
  const all = () => readBoards(ctx.get());
  const now = s => s.boards.find(b => b.id === s.active);
  const range = b => { const p = ctx.period(b.range); return p.all ? {} : { from: p.from, to: p.to }; };
  // Changes one board and saves. The change gets the board and all of them.
  function edit(change) { const s = all(); change(now(s), s); ctx.set(s); render(); }

  function render() {
    D = ctx.datasets();
    const s = all(), b = now(s);
    if (!ctx.hasData()) { root.innerHTML = '<section class="card empty-card"><h2>אין עדיין נתונים לגרפים</h2><p class="sub">הגרפים נבנים מהפעולות, מהאחזקות ומהביצועים, ויתמלאו לבד אחרי הרישום הראשון.</p></section>'; return; }
    const tool = (act, name, ic, off = false) => `<button type="button" class="icon-btn" data-bd="${act}" title="${name}" aria-label="${name}"${off ? ' disabled' : ''}>${ic.length > 2 ? icon(ic) : ic}</button>`;
    root.innerHTML = `<div class="board-bar">${s.boards.length > 1 ? `<select data-bd-pick aria-label="לוח">${s.boards.map(x => `<option value="${esc(x.id)}"${x === b ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : `<h2>${esc(b.name)}</h2>`}
        <span class="board-tools">${editing ? `<button type="button" class="btn-ghost" data-bd="rename">שינוי שם</button><button type="button" class="btn-ghost" data-bd="new">לוח חדש</button>${s.boards.length > 1 ? '<button type="button" class="btn-ghost" data-bd="drop">מחיקת הלוח</button>' : ''}` : ''}<button type="button" class="btn-ghost" data-bd="mode" aria-pressed="${editing}">${icon(editing ? 'check' : 'pencil')} ${editing ? 'סיום' : 'עריכת הלוח'}</button><button type="button" class="btn-primary" data-bd="add">${icon('plus')} גרף חדש</button></span></div>
      ${b.widgets.length ? `<div class="board">${b.widgets.map((w, i) => `<section class="card widget is-${w.size}" data-w="${esc(w.id)}"><header><h2>${esc(w.cfg.title || 'גרף')}</h2>${editing ? `<span class="widget-tools">${tool('back', 'הזזה אחורה', 'chevron-up', !i)}${tool('forth', 'הזזה קדימה', 'chevron-down', i === b.widgets.length - 1)}${tool('size', 'שינוי גודל', 'arrow-left-right')}${tool('edit', 'עריכת הגרף', 'pencil')}${tool('copy', 'שכפול', 'copy')}${tool('save', 'הורדה כתמונה', 'download')}${tool('remove', 'הסרה מהלוח', 'trash-2')}</span>` : ''}</header><div class="widget-body"></div></section>`).join('')}</div>` : '<section class="card empty-card"><h2>הלוח ריק</h2><p class="sub">אפשר להוסיף גרף ראשון בכפתור "גרף חדש".</p></section>'}`;
    draw(b);
  }
  // Each chart is drawn at the real width of its card, so its text keeps its size.
  function draw(b = now(all())) {
    for (const w of b.widgets) {
      const el = root.querySelector(`[data-w="${CSS.escape(w.id)}"] .widget-body`);
      if (el) el.innerHTML = drawResult(C.compute(w.cfg, D, range(b)), w.cfg, el.clientWidth);
    }
  }

  // ── The records behind a mark ──
  function records(cfg, list) {
    const d = D[cfg.dataset], set = new Set(list), rows = d.rows.filter(r => set.has(String(r.id))), cols = Object.entries(d.fields).slice(0, 8).filter(([k]) => rows.some(r => r[k] !== null && r[k] !== undefined));
    const cell = (r, [k, f]) => (r[k] === null || r[k] === undefined ? '–' : f.type === 'num' ? `<bdi>${full(r[k], f.unit)}</bdi>` : f.type === 'date' ? dayLabel(r[k]) : esc(r[k]));
    const trades = cfg.dataset === 'trades';
    const sheet = openSheet({ title: cfg.title || 'הרשומות', sub: rows.length === 1 ? 'רשומה אחת' : rows.length + ' רשומות' + (trades ? '. לחיצה על עסקה פותחת את הניתוח שלה.' : ''), wide: true,
      html: `<div class="table-wrap"><table class="table"><thead><tr>${cols.map(([, f]) => `<th>${esc(f.label)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 500).map(r => `<tr${trades ? ` class="is-link" tabindex="0" role="button" data-trade="${esc(r.id)}"` : ''}>${cols.map(c => `<td${c[1].type === 'num' ? ' class="num"' : ''}>${cell(r, c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${rows.length > 500 ? `<p class="sheet-note">מוצגות 500 מתוך ${rows.length}.</p>` : ''}` });
    const go = e => { const tr = e.target.closest('[data-trade]'); if (tr) { sheet.close(); ctx.openTrade(tr.dataset.trade); } };
    sheet.body.addEventListener('click', go);
    sheet.body.addEventListener('keydown', e => { if (e.key === 'Enter') go(e); });
  }

  // ── Building a chart: the preview follows every choice ──
  function build(w) {
    let draft = w ? JSON.parse(JSON.stringify({ ...w.cfg, size: w.size })) : { title: '', dataset: 'trades', x: 'endDate', grain: 'month', group: '', metrics: [{ field: 'netUSD', agg: 'sum' }], type: 'bar', filters: [], legend: true, labels: false, color: 0, size: 'm' };
    draft.filters ||= [];
    const sheet = openSheet({ title: w ? 'עריכת גרף' : 'גרף חדש', wide: true }), body = sheet.body;
    body.classList.add('builder');
    const opt = (v, l, sel) => `<option value="${esc(v)}"${String(sel ?? '') === String(v) ? ' selected' : ''}>${esc(l)}</option>`;
    const nums = d => Object.entries(d.fields).filter(([, f]) => f.type === 'num'), cats = d => Object.entries(d.fields).filter(([, f]) => f.type === 'cat');
    // Whatever the change left without meaning is put right before anything is drawn.
    function tidy() {
      if (!D[draft.dataset]) draft.dataset = 'trades';
      const d = D[draft.dataset];
      if (draft.x && !d.fields[draft.x]) draft.x = '';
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
      const values = ff ? [...new Set(d.rows.flatMap(r => (ff === 'tag' && r.tags?.length ? r.tags : [r[ff]])).filter(v => v !== null && v !== undefined))].sort() : [];
      const focus = document.activeElement?.dataset?.ch, at = document.activeElement?.dataset?.i;
      body.innerHTML = `<div class="builder-form"><div class="fields">
          <label class="is-wide">נתונים<select data-ch="dataset">${Object.entries(D).map(([k, v]) => opt(k, `${v.label} (${v.rows.length})`, draft.dataset)).join('')}</select></label>
          ${draft.metrics.map((m, i) => `<div class="metric is-wide"><label>${i ? 'מדד שני' : 'מה למדוד'}<select data-ch="field" data-i="${i}">${opt('__count', 'מספר רשומות', m.agg === 'count' ? '__count' : m.field)}${nums(d).map(([k, f]) => opt(k, f.label, m.agg === 'count' ? '' : m.field)).join('')}</select></label>${m.agg === 'count' ? '' : `<label>חישוב<select data-ch="agg" data-i="${i}">${C.aggsFor(d.fields[m.field]).map(a => opt(a, C.AGGS[a], m.agg)).join('')}</select></label>`}${i ? `<button type="button" class="icon-btn" data-ch="less" aria-label="הסרת המדד השני">${icon('x')}</button>` : ''}</div>`).join('')}
          ${draft.metrics.length < 2 ? '<button type="button" class="btn-ghost is-wide" data-ch="more">+ מדד שני</button>' : ''}
          <label>לפי<select data-ch="x">${opt('', 'בלי ציר (מספר אחד או פיזור)', draft.x)}${Object.entries(d.fields).filter(([, f]) => f.type !== 'num').map(([k, f]) => opt(k, f.label, draft.x)).join('')}</select></label>
          ${xf?.type === 'date' ? `<label>כל<select data-ch="grain">${Object.entries(C.GRAINS).map(([k, l]) => opt(k, l, draft.grain)).join('')}</select></label>` : ''}
          <label>פיצול לקבוצות<select data-ch="group">${opt('', 'ללא', draft.group)}${cats(d).filter(([k]) => k !== draft.x).map(([k, f]) => opt(k, f.label, draft.group)).join('')}</select></label>
          <label>סינון<select data-ch="filter">${opt('', 'ללא', ff)}${cats(d).map(([k, f]) => opt(k, f.label, ff)).join('')}</select></label>
          ${ff ? `<label>רק<select data-ch="value">${opt('', 'הכול', draft.filters[0].value)}${values.map(v => opt(v, v, draft.filters[0].value)).join('')}</select></label>` : ''}</div>
        <div class="type-pick"><span id="typeName">סוג הגרף</span><div class="inv-chips" role="group" aria-labelledby="typeName">${Object.entries(C.TYPES).map(([k, l]) => `<button type="button" class="inv-chip" data-type="${k}" aria-pressed="${draft.type === k}"${chk.types.includes(k) ? '' : ` disabled title="${esc(chk.why[k] || '')}"`}>${l}</button>`).join('')}</div></div>
        <div class="fields"><label class="is-wide">כותרת<input type="text" data-ch="title" maxlength="60" value="${esc(draft.title || '')}" placeholder="${esc(chk.errors.length ? '' : autoTitle(draft, D))}" /></label>
          <label>גודל<select data-ch="size">${opt('s', 'קטן', draft.size)}${opt('m', 'חצי שורה', draft.size)}${opt('l', 'שורה מלאה', draft.size)}</select></label><label>צבע<select data-ch="color">${COLOR_NAMES.map((n, i) => opt(i, n, (draft.color || 0) % COLORS.length)).join('')}</select></label>
          <label class="check"><input type="checkbox" data-ch="legend"${draft.legend !== false ? ' checked' : ''} /> מקרא</label><label class="check"><input type="checkbox" data-ch="labels"${draft.labels ? ' checked' : ''} /> ערכים על הגרף</label></div></div>
        <div class="builder-view"><h3>${esc(draft.title || (chk.errors.length ? 'תצוגה מקדימה' : autoTitle(draft, D)))}</h3><div class="preview"></div><p class="note" role="alert">${esc(chk.errors[0] || '')}</p><div class="form-actions"><button type="button" class="btn-primary" data-ch="done"${chk.errors.length ? ' disabled' : ''}>${w ? 'שמירת הגרף' : 'הוספה ללוח'}</button></div></div>`;
      const box = body.querySelector('.preview');
      box.innerHTML = drawResult(C.compute(draft, D, range(now(all()))), draft, box.clientWidth);
      if (focus) body.querySelector(`[data-ch="${focus}"]${at !== undefined ? `[data-i="${at}"]` : ''}`)?.focus();
    }
    const first = f => ({ field: f[0], agg: C.aggsFor(f[1])[0] });
    body.addEventListener('change', e => {
      const el = e.target, k = el.dataset.ch, i = Number(el.dataset.i), d = D[draft.dataset];
      if (!k) return;
      if (k === 'dataset') { const next = D[el.value]; Object.assign(draft, { dataset: el.value, x: Object.entries(next.fields).find(([, f]) => f.type === 'date')?.[0] || cats(next)[0]?.[0] || '', group: '', filters: [], metrics: [first(nums(next)[0])] }); }
      else if (k === 'field') draft.metrics[i] = el.value === '__count' ? { agg: 'count' } : first([el.value, d.fields[el.value]]);
      else if (k === 'agg') draft.metrics[i].agg = el.value;
      else if (k === 'filter') draft.filters = el.value ? [{ field: el.value, value: '' }] : [];
      else if (k === 'value') draft.filters[0].value = el.value;
      else if (k === 'color') draft.color = Number(el.value);
      else if (k === 'legend' || k === 'labels') draft[k] = el.checked;
      else draft[k] = el.value;
      drawBuilder();
    });
    body.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.type) { draft.type = b.dataset.type; drawBuilder(); return; }
      const k = b.dataset.ch;
      if (k === 'more') { const list = nums(D[draft.dataset]), next = list.find(([n]) => n !== draft.metrics[0].field) || list[0]; draft.metrics.push(first(next)); drawBuilder(); }
      if (k === 'less') { draft.metrics.pop(); drawBuilder(); }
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
  // A name, asked for in a small window.
  function askName(title, value, done) {
    const sheet = openSheet({ title, html: `<form><label>שם הלוח<input name="name" type="text" maxlength="40" value="${esc(value)}" required /></label><div class="form-actions"><button type="submit" class="btn-primary">שמירה</button></div></form>` });
    sheet.body.querySelector('input').select();
    sheet.body.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const name = e.target.elements.name.value.trim(); if (!name) return; sheet.close(); done(name); });
  }
  // A picture of the chart, twice its size so it stays sharp.
  function savePicture(w) {
    const el = root.querySelector(`[data-w="${CSS.escape(w.id)}"] svg.ch-svg`);
    if (!el) { ask('לגרף הזה אין תמונה להורדה: הוא מספר או טבלה.', { yes: 'הבנתי', no: '' }); return; }
    const stamp = new Date().toISOString().slice(0, 10), pic = exportSvg(el, w.cfg.title || '', stamp), url = URL.createObjectURL(new Blob([pic.text], { type: 'image/svg+xml' })), img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'), x = c.getContext('2d');
      c.width = pic.width * 2; c.height = pic.height * 2;
      x.scale(2, 2); x.drawImage(img, 0, 0, pic.width, pic.height);
      URL.revokeObjectURL(url);
      c.toBlob(blob => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(w.cfg.title || 'chart').replace(/[\\/:*?"<>|]+/g, '-')} ${stamp}.png`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }, 'image/png');
    };
    img.src = url;
  }

  root.addEventListener('click', async e => {
    const id = e.target.closest('[data-w]')?.dataset.w, act = e.target.closest('[data-bd]')?.dataset.bd, s = all(), b = now(s), w = b.widgets.find(x => x.id === id), i = b.widgets.indexOf(w);
    if (!act) { const hit = e.target.closest('[data-ids]'); if (hit && w) records(w.cfg, hit.dataset.ids.split(',')); return; }
    const move = to => edit(x => { const [it] = x.widgets.splice(i, 1); x.widgets.splice(to, 0, it); });
    if (act === 'mode') { editing = !editing; render(); }
    else if (act === 'add') build();
    else if (act === 'edit') build(w);
    else if (act === 'back') move(i - 1);
    else if (act === 'forth') move(i + 1);
    else if (act === 'size') edit(x => { x.widgets[i].size = { s: 'm', m: 'l', l: 's' }[w.size]; });
    else if (act === 'copy') edit(x => { x.widgets.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(w)), id: uid('w') }); });
    else if (act === 'save') savePicture(w);
    else if (act === 'remove') { if (await ask(`להסיר את "${w.cfg.title || 'הגרף'}" מהלוח?`, { yes: 'הסרה', danger: true })) edit(x => { x.widgets = x.widgets.filter(y => y.id !== id); }); }
    else if (act === 'new') askName('לוח חדש', `לוח ${s.boards.length + 1}`, name => edit((_, set) => { const nb = { id: uid('b'), name, range: 'all', widgets: [] }; set.boards.push(nb); set.active = nb.id; }));
    else if (act === 'rename') askName('שינוי שם', b.name, name => edit(x => { x.name = name; }));
    else if (act === 'drop') { if (await ask(`למחוק את הלוח "${b.name}" ואת הגרפים שבו?`, { yes: 'מחיקה', danger: true })) edit((x, set) => { set.boards = set.boards.filter(y => y.id !== x.id); set.active = set.boards[0].id; }); }
    if (['back', 'forth', 'size'].includes(act)) root.querySelector(`[data-w="${CSS.escape(id)}"] [data-bd="${act}"]:not(:disabled)`)?.focus();
  });
  root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ch-hit')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
  root.addEventListener('change', e => { if (e.target.matches('[data-bd-pick]')) edit((_, s) => { s.active = e.target.value; }); });
  let wide = 0, timer = 0;
  new ResizeObserver(([x]) => { const w = Math.round(x.contentRect.width); if (!w || Math.abs(w - wide) < 8) return; wide = w; clearTimeout(timer); timer = setTimeout(() => { if (D && root.querySelector('.board')) draw(); }, 120); }).observe(root);
  return { render, range: () => now(all()).range, setRange: key => edit(b => { b.range = key; }) };
}

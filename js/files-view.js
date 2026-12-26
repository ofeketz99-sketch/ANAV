// The "files" window, the one place for them: import, export, what each file brought in, deleting it, and the backup. What a file
// is, and what goes with it, comes from imports.js.
import { dateLabel } from './charts.js';
import { openSheet } from './sheet.js';
import { fold, count, fileName, redraw } from './import-window.js';
import { importList, groupFiles, removeFiles } from './imports.js';
import { ask } from './ask.js';
import { icon } from './icons.js';
import { BudgetEngine } from './budget-engine.js';
import { PortfolioEngine as E } from './portfolio-engine.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const many = (n, one, more) => (n === 1 ? one : n.toLocaleString('he-IL') + ' ' + more);
const day = dateLabel;
const charges = n => many(n, 'חיוב אחד', 'חיובים'), actions = n => many(n, 'פעולה אחת', 'פעולות');
const TABS = [['charges', 'דפי חיוב'], ['trades', 'השקעות'], ['backup', 'גיבוי']];
const FEW = 8;   // up to this many statements there is nothing to search or to divide in another way
const BY = [['card', 'לפי כרטיס'], ['year', 'לפי שנה'], ['when', 'לפי מועד הייבוא']];

/** How many files there are of each kind, and what is in the data from them: for the window's tabs. */
export function fileCounts(store) {
  const L = importList(store), live = [...L.charges.filter(x => x.state === 'live'), ...L.before];
  return { charges: live.length, chargeRows: live.reduce((n, x) => n + x.n, 0), trades: L.trades.length + (L.tradesBefore ? 1 : 0), actions: (store?.portfolio?.transactions || []).filter(t => t.source === 'excel' || t.source === 'broker').length };
}

/**
 * apply({ budget, portfolio, imports }): saves the parts as they are now · pick(): opens the choice of files · take(files): imports files
 * that were dropped · exportAll(), exportFiles(keys) · backup: { state() → { when, auto: { on, bad, act, text } | null }, save, restore, auto, stop }.
 * Returns { open(tab), isOpen(), refresh(), status(), say(text, tab) }.
 */
export function createFiles({ getStore, apply, pick, take, exportAll, exportFiles, backup }) {
  let win = null, foot = null, tab = 'charges', by = '', query = '', said = '', back = null;
  const picked = new Set();

  function open(first) {
    if (first) tab = first;
    if (win) { draw(); return; }
    picked.clear(); said = ''; back = null; query = '';
    win = openSheet({ title: 'קבצים וגיבוי', wide: true, onClose: () => { win = foot = back = null; } });
    win.el.classList.add('files-window');
    const bar = document.createElement('div');
    bar.className = 'files-bar';
    win.body.before(bar);
    foot = document.createElement('footer');
    foot.className = 'sheet-foot';
    win.el.append(foot);
    win.el.addEventListener('click', onClick);
    win.el.addEventListener('change', e => {
      const k = e.target.dataset.pick;
      if (k !== undefined) { e.target.checked ? picked.add(k) : picked.delete(k); drawFoot(); }
      if (e.target.dataset.by !== undefined) { by = e.target.value; drawList(); }
    });
    for (const t of ['dragover', 'dragleave', 'drop']) win.el.addEventListener(t, e => { e.preventDefault(); win.el.classList.toggle('is-over', t === 'dragover'); if (t === 'drop') take([...e.dataTransfer.files]); });
    win.el.addEventListener('input', e => { if (e.target.dataset.find !== undefined) { query = e.target.value.trim(); drawList(); } });
    // The first draw starts from the default grouping: by card, or by year when there is only one.
    const L = importList(getStore());
    by ||= new Set([...L.charges, ...L.before].map(x => x.card)).size > 1 ? 'card' : 'year';
    draw();
  }

  const line = (x, title, detail, choose = true) => `<li>${choose ? `<input type="checkbox" data-pick="${esc(x.key)}"${picked.has(x.key) ? ' checked' : ''} aria-label="בחירה: ${esc(title.replace(/<[^>]*>/g, ''))}" />` : ''}<div>${title}<small>${detail}</small></div><button type="button" class="icon-btn mini" data-remove="${esc(x.key)}" aria-label="מחיקה" title="מחיקה">${icon('trash-2')}</button></li>`;
  const list = items => `<ul class="file-rows">${items.join('')}</ul>`;
  const cardName = c => { const name = getStore().budget?.cardNames?.[c]; return (name ? esc(name) + ' · ' : '') + 'כרטיס ' + esc(c); };
  const when = k => (k ? 'יובאו ב' + BudgetEngine.monthName(k) : 'לפני שהרשימה נשמרה');
  const empty = text => `<div class="files-empty"><p>${text}</p><p>גוררים קבצים לכאן, או לוחצים על ייבוא.</p></div>`;

  function chargesPage(L) {
    const all = [...L.charges, ...L.before], has = x => !query || [x.name, x.card, BudgetEngine.monthName(x.month), x.month].join(' ').toLowerCase().includes(query.toLowerCase());
    if (!all.length) return empty('עוד לא יובאו דפי חיוב.');
    const live = all.filter(x => x.state === 'live' && has(x)), old = all.filter(x => x.state !== 'live' && has(x));
    const row = x => line(x, `<b>${esc(BudgetEngine.monthName(x.month))}</b>${by === 'card' ? '' : ' · ' + cardName(x.card)}`, `${charges(x.n)} · ${x.name ? fileName(x.name) + ' · יובא ' + day(x.at) : 'שם הקובץ לא נשמר'}`);
    const groups = groupFiles(live, by), title = { card: cardName, year: k => k, when }[by];
    return groups.map(g => fold(by + g.key, `${title(g.key)} ${count(g.files.length)}<small>${charges(g.n)}</small>`, list(g.files.map(row)), { open: groups.length === 1 && g.files.length < 8 || !!query })).join('')
      + (live.length || old.length ? '' : '<p class="sub">לא נמצא קובץ כזה.</p>')
      + (old.length ? fold('old', `כבר לא בשימוש ${count(old.length)}<small>הוחלפו בקובץ חדש יותר, או שהנתונים שלהם נמחקו</small>`, `<button type="button" class="btn-ghost" data-clear-old>${icon('trash-2')} ניקוי מהרשימה</button>${list(old.map(x => line(x, `<b>${esc(BudgetEngine.monthName(x.month))}</b> · ${cardName(x.card)}`, `${x.state === 'replaced' ? 'הוחלף' : 'לא בנתונים'} · ${fileName(x.name)} · יובא ${day(x.at)}`)))}`) : '');
  }
  function tradesPage(L) {
    if (!L.trades.length && !L.tradesBefore) return empty('עוד לא יובאו קבצים של השקעות.');
    const got = x => [x.transactions && actions(x.transactions), x.snapshots && many(x.snapshots, 'שווי אחד', 'שווים'), x.prices && many(x.prices, 'מחיר אחד', 'מחירים')].filter(Boolean).join(' · ') || 'לא נוסף דבר חדש';
    const still = x => (x.left === null ? '' : x.state === 'gone' ? ' · כבר לא בנתונים' : x.left < x.ids.length + (x.snapIds || []).length ? ` · נשארו ${x.left.toLocaleString('he-IL')}` : '');
    return list([...L.trades.map(x => line(x, fileName(x.name), `${got(x)}${still(x)} · יובא ${day(x.at)}`)),
      ...(L.tradesBefore ? [line({ key: 'before-trades' }, '<b>פעולות מקובץ לא ידוע</b>', `${actions(L.tradesBefore)} · יובאו לפני שהרשימה נשמרה`)] : [])]);
  }
  function backupPage(L) {
    const { when, auto, hand } = backup.state(), b = (act, text, cls = 'btn-ghost is-strong') => `<button type="button" class="${cls}" data-backup="${act}">${text}</button>`;
    const row = (title, text, buttons, bad = false) => `<li><div><b>${title}</b><small${bad ? ' class="is-loss"' : ''}>${esc(text)}</small></div>${buttons}</li>`;
    return `<ul class="file-rows backup-rows">${hand ? row('קובץ העבודה', (hand.opened ? `פתוח כאן הקובץ מ־${hand.opened}. ` : '') + 'בוחרים את ANAV.anav מהענן, והוא מחליף את מה שמוצג במכשיר הזה.', b('open', 'פתיחה')) + row('הוצאות שנרשמו במכשיר הזה', hand.unsent ? `${hand.unsent === 1 ? 'הוצאה אחת עוד לא נשלחה' : hand.unsent + ' הוצאות עוד לא נשלחו'} למחשב. שומרים את הקובץ בתיקייה של ANAV.anav.` : 'הכול נשלח.', hand.unsent ? b('send', 'שליחה') : '') : ''}${auto ? row('שמירה אוטומטית', auto.text, (auto.act ? b('auto', auto.act) : '') + (auto.on ? b('stop', 'הפסקה', 'link-btn') : ''), auto.bad) : ''}
      ${row('גיבוי של כל האתר', when, b('save', 'הורדה'))}${row('שחזור מגיבוי', 'מחליף את מה שיש באתר, אחרי אישור.', b('restore', 'בחירת קובץ'))}</ul>`
      + (L.restores.length ? fold('restores', `גיבויים ששוחזרו ${count(L.restores.length)}`, list(L.restores.map(x => line(x, fileName(x.name), 'שוחזר ב־' + day(x.at), false)))) : '');
  }

  function draw() {
    if (!win) return;
    const n = fileCounts(getStore()), L = importList(getStore()), known = new Set([...L.charges, ...L.before, ...L.trades, ...L.restores].map(x => x.key).concat('before-trades'));
    for (const k of picked) if (!known.has(k)) picked.delete(k);
    const bar = win.el.querySelector('.files-bar'), many = tab === 'charges' && L.charges.length + L.before.length > FEW;
    if (!many) query = '';
    bar.innerHTML = `<div class="seg" role="group" aria-label="סוג הקבצים">${TABS.map(([k, t]) => `<button type="button" data-files-tab="${k}" aria-pressed="${k === tab}">${t}${k === 'backup' ? '' : ' ' + count(n[k])}</button>`).join('')}</div>
      <div class="files-do"><button type="button" class="btn-ghost is-strong" data-files-export>${icon('upload')} ייצוא</button><button type="button" class="btn-primary" data-files-import>${icon('download')} ייבוא</button></div>
      ${many ? `<div class="files-tools"><select data-by aria-label="חלוקה לקבוצות">${BY.map(([k, t]) => `<option value="${k}"${k === by ? ' selected' : ''}>${t}</option>`).join('')}</select><input type="text" data-find placeholder="חיפוש חודש, כרטיס או קובץ" aria-label="חיפוש בקבצים" value="${esc(query)}" /></div>` : ''}`;
    drawList(L);
    drawFoot(n);
  }
  function drawList(L = importList(getStore())) { redraw(win.body, { charges: chargesPage, trades: tradesPage, backup: backupPage }[tab](L)); }
  function drawFoot(n = fileCounts(getStore())) {
    const sum = { charges: `${many(n.charges, 'דף חיוב אחד', 'דפי חיוב')} · ${charges(n.chargeRows)}`, trades: `${many(n.trades, 'קובץ אחד', 'קבצים')} · ${actions(n.actions)}` }[tab] || '';
    foot.innerHTML = picked.size
      ? `<p class="foot-say">נבחרו ${picked.size.toLocaleString('he-IL')}</p><button type="button" class="btn-ghost" data-unpick>ניקוי הבחירה</button><button type="button" class="btn-ghost is-strong" data-export-picked>${icon('upload')} ייצוא</button><button type="button" class="btn-primary is-danger" data-remove-picked>${icon('trash-2')} מחיקה</button>`
      : `<p class="foot-say" role="status">${esc(said || (n[tab] ? sum : ''))}</p>${back ? `<button type="button" class="btn-ghost is-strong" data-back>${icon('undo-2')} ביטול המחיקה</button>` : ''}`;
  }

  // Sales that would be left without a purchase before them.
  const lonely = pf => (pf ? E.compute(E.normalize(pf), {}, {}).issues.length : 0);
  async function remove(keys) {
    const store = getStore(), next = removeFiles(store, keys), { files, charges: ch, actions: ac } = next.gone;
    const loose = importList(store).trades.filter(x => keys.includes(x.key) && !x.ids && x.transactions).length, sales = next.portfolio === store.portfolio ? 0 : lonely(next.portfolio) - lonely(store.portfolio);
    const lost = [ch && charges(ch), ac && actions(ac)].filter(Boolean).join(' ו־');
    const text = [`למחוק ${files > 1 ? files.toLocaleString('he-IL') + ' קבצים' : (lost ? 'את הקובץ' : 'את הקובץ מהרשימה')}?`,
      lost ? `יימחקו מהאתר גם ${lost}, עם כל מה שרשמת בהם (${[ch && 'סיווגים', ac && 'הערות וסטופים'].filter(Boolean).join(', ')}).` : 'הנתונים באתר לא ישתנו.',
      sales > 0 ? `${many(sales, 'מכירה אחת תישאר', 'מכירות יישארו')} בלי קנייה לפניהן.` : '',
      loose ? 'הפעולות של קובץ שיובא בגרסה קודמת נשארות ביומן, ויופיעו כאן כ"קובץ לא ידוע".' : '', 'אפשר לבטל את המחיקה כל עוד החלון פתוח.'].filter(Boolean).join(' ');
    if (!await ask(text, { yes: 'מחיקה', danger: true }) || !win) return;
    back = { budget: store.budget, portfolio: store.portfolio, imports: store.imports };
    apply(next);
    keys.forEach(k => picked.delete(k));
    said = `${files > 1 ? files.toLocaleString('he-IL') + ' קבצים נמחקו' : 'הקובץ נמחק'}${lost ? ', עם ' + lost : ''}.`;
    draw();
  }

  function onClick(e) {
    const at = s => e.target.closest(s), b = at('button');
    if (!b) return;
    const d = b.dataset;
    if (d.filesTab) { tab = d.filesTab; picked.clear(); if (!back) said = ''; draw(); win.el.querySelector(`[data-files-tab="${tab}"]`).focus(); }
    else if (d.filesImport !== undefined) pick();
    else if (d.filesExport !== undefined) exportAll();
    else if (d.exportPicked !== undefined) exportFiles([...picked]);
    else if (d.backup) backup[d.backup]();
    else if (d.remove !== undefined) remove([d.remove]);
    else if (d.removePicked !== undefined) remove([...picked]);
    else if (d.clearOld !== undefined) remove(importList(getStore()).charges.filter(x => x.state !== 'live').map(x => x.key));
    else if (d.unpick !== undefined) { picked.clear(); draw(); }
    else if (d.back !== undefined) { apply(back); back = null; said = 'המחיקה בוטלה.'; draw(); }
  }

  return {
    open, isOpen: () => !!win, refresh: () => { if (win) draw(); },
    status: () => { if (win && tab === 'backup') draw(); },
    // kind: what was imported. After that the last deletion can no longer be taken back: it would take the new file with it.
    say(text, kind) { if (!win) return; if (kind) { back = null; tab = kind; } said = text; draw(); },
  };
}

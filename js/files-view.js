// The "files" window: everything that was brought into the site, in short groups that open, with a count, an import button and
// a delete button that asks first. What each file is, and what goes with it, comes from imports.js.
import { openSheet } from './sheet.js';
import { fold, count, fileName, redraw } from './import-window.js';
import { importList, groupFiles, removeFiles } from './imports.js';
import { ask } from './ask.js';
import { icon } from './icons.js';
import { BudgetEngine } from './budget-engine.js';
import { PortfolioEngine as E } from './portfolio-engine.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const many = (n, one, more) => (n === 1 ? one : n.toLocaleString('he-IL') + ' ' + more);
const day = at => new Date(at).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });
const charges = n => many(n, 'חיוב אחד', 'חיובים'), actions = n => many(n, 'פעולה אחת', 'פעולות');
const TABS = [['charges', 'דפי חיוב'], ['trades', 'השקעות'], ['restores', 'גיבויים']];
const BY = [['card', 'לפי כרטיס'], ['year', 'לפי שנה'], ['when', 'לפי מועד הייבוא']];

/** How many files there are of each kind, and what is in the data from them: for the window's tabs and for the settings. */
export function fileCounts(store) {
  const L = importList(store), live = [...L.charges.filter(x => x.state === 'live'), ...L.before];
  return { charges: live.length, chargeRows: live.reduce((n, x) => n + x.n, 0), trades: L.trades.length + (L.tradesBefore ? 1 : 0), actions: (store?.portfolio?.transactions || []).filter(t => t.source === 'excel' || t.source === 'broker').length, restores: L.restores.length };
}

/**
 * apply({ budget, portfolio, imports }): saves the parts as they are now · importCharges(), importTrades(): open the choice of files.
 * Returns { open(tab), isOpen(), refresh(), say(text) }.
 */
export function createFiles({ getStore, apply, importCharges, importTrades }) {
  let win = null, foot = null, tab = 'charges', by = '', query = '', said = '', back = null;
  const picked = new Set();

  function open(first) {
    if (first) tab = first;
    if (win) { draw(); return; }
    picked.clear(); said = ''; back = null; query = '';
    win = openSheet({ title: 'קבצים', sub: 'מה נקלט באתר ומאיזה קובץ. הקבצים עצמם לא נשמרים.', wide: true, onClose: () => { win = foot = back = null; } });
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
    win.el.addEventListener('input', e => { if (e.target.dataset.find !== undefined) { query = e.target.value.trim(); drawList(); } });
    // The first draw starts from the default grouping: by card, or by year when there is only one.
    const L = importList(getStore());
    by ||= new Set([...L.charges, ...L.before].map(x => x.card)).size > 1 ? 'card' : 'year';
    draw();
  }

  const line = (x, title, detail) => `<li><input type="checkbox" data-pick="${esc(x.key)}"${picked.has(x.key) ? ' checked' : ''} aria-label="בחירה: ${esc(title.replace(/<[^>]*>/g, ''))}" /><div>${title}<small>${detail}</small></div><button type="button" class="icon-btn mini" data-remove="${esc(x.key)}" aria-label="מחיקה" title="מחיקה">${icon('trash-2')}</button></li>`;
  const list = items => `<ul class="file-rows">${items.join('')}</ul>`;
  const cardName = c => { const name = getStore().budget?.cardNames?.[c]; return (name ? esc(name) + ' · ' : '') + 'כרטיס ' + esc(c); };
  const when = k => (k ? 'יובאו ב' + BudgetEngine.monthName(k) : 'לפני שהרשימה נשמרה');
  const empty = (text, button) => `<div class="files-empty"><p>${text}</p>${button}</div>`;
  const importButton = (kind, text) => `<button type="button" class="btn-primary" data-files-import="${kind}">${icon('upload')} ${text}</button>`;

  function chargesPage(L) {
    const all = [...L.charges, ...L.before], has = x => !query || [x.name, x.card, BudgetEngine.monthName(x.month), x.month].join(' ').toLowerCase().includes(query.toLowerCase());
    if (!all.length) return empty('עוד לא יובאו דפי חיוב.', importButton('charges', 'ייבוא דפי חיוב'));
    const live = all.filter(x => x.state === 'live' && has(x)), old = all.filter(x => x.state !== 'live' && has(x));
    const row = x => line(x, `<b>${esc(BudgetEngine.monthName(x.month))}</b>${by === 'card' ? '' : ' · ' + cardName(x.card)}`, `${charges(x.n)} · ${x.name ? fileName(x.name) + ' · יובא ' + day(x.at) : 'שם הקובץ לא נשמר'}`);
    const groups = groupFiles(live, by), title = { card: cardName, year: k => k, when }[by];
    return groups.map(g => fold(by + g.key, `${title(g.key)} ${count(g.files.length)}<small>${charges(g.n)}</small>`, list(g.files.map(row)), { open: groups.length === 1 && g.files.length < 8 || !!query })).join('')
      + (live.length || old.length ? '' : '<p class="sub">לא נמצא קובץ כזה.</p>')
      + (old.length ? fold('old', `כבר לא בשימוש ${count(old.length)}<small>הוחלפו בקובץ חדש יותר, או שהנתונים שלהם נמחקו</small>`, `<button type="button" class="btn-ghost" data-clear-old>${icon('trash-2')} ניקוי מהרשימה</button>${list(old.map(x => line(x, `<b>${esc(BudgetEngine.monthName(x.month))}</b> · ${cardName(x.card)}`, `${x.state === 'replaced' ? 'הוחלף' : 'לא בנתונים'} · ${fileName(x.name)} · יובא ${day(x.at)}`)))}`) : '');
  }
  function tradesPage(L) {
    if (!L.trades.length && !L.tradesBefore) return empty('עוד לא יובאו קבצים ליומן הפעולות.', importButton('trades', 'ייבוא להשקעות'));
    const got = x => [x.transactions && actions(x.transactions), x.snapshots && many(x.snapshots, 'שווי אחד', 'שווים'), x.prices && many(x.prices, 'מחיר אחד', 'מחירים')].filter(Boolean).join(' · ') || 'לא נוסף דבר חדש';
    const still = x => (x.left === null ? '' : x.state === 'gone' ? ' · כבר לא בנתונים' : x.left < x.ids.length + (x.snapIds || []).length ? ` · נשארו ${x.left.toLocaleString('he-IL')}` : '');
    return list([...L.trades.map(x => line(x, fileName(x.name), `${got(x)}${still(x)} · יובא ${day(x.at)}`)),
      ...(L.tradesBefore ? [line({ key: 'before-trades' }, '<b>פעולות מקובץ לא ידוע</b>', `${actions(L.tradesBefore)} · יובאו לפני שהרשימה נשמרה`)] : [])]);
  }
  const restoresPage = L => (L.restores.length ? `<p class="sub">מחיקה כאן מסירה את השורה מהרשימה בלבד. הנתונים ששוחזרו נשארים.</p>${list(L.restores.map(x => line(x, fileName(x.name), 'שוחזר ב־' + day(x.at))))}` : empty('עוד לא שוחזר גיבוי.', ''));

  function draw() {
    if (!win) return;
    const n = fileCounts(getStore()), L = importList(getStore()), known = new Set([...L.charges, ...L.before, ...L.trades, ...L.restores].map(x => x.key).concat('before-trades'));
    for (const k of picked) if (!known.has(k)) picked.delete(k);
    const bar = win.el.querySelector('.files-bar'), any = tab === 'charges' ? L.charges.length + L.before.length : 0;
    bar.innerHTML = `<div class="seg" role="group" aria-label="סוג הקבצים">${TABS.map(([k, t]) => `<button type="button" data-files-tab="${k}" aria-pressed="${k === tab}">${t} ${count(n[k])}</button>`).join('')}</div>
      ${tab === 'restores' || !(tab === 'charges' ? any : n.trades) ? '' : importButton(tab, 'ייבוא')}
      ${any ? `<div class="files-tools"><select data-by aria-label="חלוקה לקבוצות">${BY.map(([k, t]) => `<option value="${k}"${k === by ? ' selected' : ''}>${t}</option>`).join('')}</select><input type="text" data-find placeholder="חיפוש חודש, כרטיס או קובץ" aria-label="חיפוש בקבצים" value="${esc(query)}" />
        <button type="button" class="icon-btn mini" data-folds="open" title="פתיחת הכול" aria-label="פתיחת כל הקבוצות">${icon('chevrons-up-down')}</button><button type="button" class="icon-btn mini" data-folds="close" title="סגירת הכול" aria-label="סגירת כל הקבוצות">${icon('chevrons-down-up')}</button></div>` : ''}`;
    drawList(L);
    drawFoot(n);
  }
  function drawList(L = importList(getStore())) { redraw(win.body, { charges: chargesPage, trades: tradesPage, restores: restoresPage }[tab](L)); }
  function drawFoot(n = fileCounts(getStore())) {
    const sum = { charges: `${many(n.charges, 'דף חיוב אחד', 'דפי חיוב')} · ${charges(n.chargeRows)}`, trades: `${many(n.trades, 'קובץ אחד', 'קבצים')} · ${actions(n.actions)}`, restores: many(n.restores, 'שחזור אחד', 'שחזורים') }[tab];
    foot.innerHTML = picked.size
      ? `<p class="foot-say">נבחרו ${picked.size.toLocaleString('he-IL')}</p><button type="button" class="btn-ghost" data-unpick>ניקוי הבחירה</button><button type="button" class="btn-primary is-danger" data-remove-picked>${icon('trash-2')} מחיקה</button>`
      : `<p class="foot-say" role="status">${esc(said || (n[tab] ? sum : ''))}</p>${back ? `<button type="button" class="btn-ghost" data-back>${icon('undo-2')} ביטול המחיקה</button>` : ''}`;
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
    else if (d.filesImport) (d.filesImport === 'charges' ? importCharges : importTrades)();
    else if (d.folds) win.body.querySelectorAll('[data-fold-key]').forEach(x => { x.open = d.folds === 'open'; });
    else if (d.remove !== undefined) remove([d.remove]);
    else if (d.removePicked !== undefined) remove([...picked]);
    else if (d.clearOld !== undefined) remove(importList(getStore()).charges.filter(x => x.state !== 'live').map(x => x.key));
    else if (d.unpick !== undefined) { picked.clear(); draw(); }
    else if (d.back !== undefined) { apply(back); back = null; said = 'המחיקה בוטלה.'; draw(); }
  }

  return {
    open, isOpen: () => !!win, refresh: () => { if (win) draw(); },
    // After an import the last deletion can no longer be taken back: it would take the new file with it.
    say(text) { if (!win) return; back = null; said = text; draw(); },
  };
}

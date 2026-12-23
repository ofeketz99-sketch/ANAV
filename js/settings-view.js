// The settings panel's pages: the look, the currency of each screen, and the order of the screens inside each area.
// It draws the choices and reports them; app.js keeps them (store.settings, so a backup carries them) and applies them.
import { ACCENTS, TONES, accentOf } from './look.js';
import { CURRENCIES, SHEET_MONEY, currencyOf, fetchRates } from './money.js';
import { TILTS } from './motion.js';
import { icon } from './icons.js';
import { importList } from './imports.js';
import { BudgetEngine } from './budget-engine.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const options = (pairs, chosen) => pairs.map(([v, text]) => `<option value="${v}"${v === chosen ? ' selected' : ''}>${text}</option>`).join('');
const curOptions = (list, chosen) => options(list.map(c => [c, `${CURRENCIES[c][0]} ${CURRENCIES[c][1]}`]), chosen);

/**
 * areas: () => [{ id, title, items: [{ key, title }] }] in their order now · rates: () => ({ USD, EUR, GBP })
 * on: { look(patch), money(patch), order(area, keys), rate(cur, value, source?, date?), start(value), importCharges(), importTrades() }
 * getStore: () => the whole saved state, for the list of files
 */
export function createSettings({ get, getStore, areas, rates, on }) {
  const TABS = { files: drawFiles, look: drawLook, money: drawMoney, order: drawOrder, data: drawStart };
  const open = tab => {
    document.querySelectorAll('[data-settings]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.settings === tab)));
    document.querySelectorAll('[data-settings-page]').forEach(p => { p.hidden = p.dataset.settingsPage !== tab; });
    TABS[tab]();
  };
  $('settingsTabs').addEventListener('click', e => { const b = e.target.closest('[data-settings]'); if (b) open(b.dataset.settings); });
  const now = () => document.querySelector('[data-settings][aria-pressed="true"]').dataset.settings;

  function drawStart() {
    $('startPick').innerHTML = `<option value="">המסך האחרון שהיה פתוח</option><option value="#home"${get().start === '#home' ? ' selected' : ''}>בית</option>` + areas().map(a =>
      `<optgroup label="${a.title}">${options(a.items.map(i => [i.hash, i.title]), get().start)}</optgroup>`).join('');
  }
  $('startPick').addEventListener('change', e => on.start(e.target.value));

  // ── Files that were brought in ──
  const day = at => new Date(at).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const many = (n, one, more) => (n === 1 ? one : n.toLocaleString('he-IL') + ' ' + more);
  function drawFiles() {
    const L = importList(getStore()), none = text => `<p class="note">${text}</p>`;
    const file = (x, detail, state = '') => `<li${state ? ' class="is-old"' : ''}>${icon(x.kind === 'restore' ? 'upload' : 'file-spreadsheet')}<div><bdi>${esc(x.name)}</bdi><small>${detail}</small><small>${day(x.at)}${state ? ' · ' + state : ''}</small></div></li>`;
    const list = items => (items.length ? `<ul class="files-list">${items.join('')}</ul>` : '');
    const where = x => `${esc(BudgetEngine.monthName(x.month))} · כרטיס ${esc(x.card)} · ${many(x.n || 0, 'חיוב אחד', 'חיובים')}`;
    const got = x => [x.transactions && many(x.transactions, 'פעולה אחת', 'פעולות'), x.snapshots && many(x.snapshots, 'שווי אחד', 'שווים'), x.prices && many(x.prices, 'מחיר אחד', 'מחירים')].filter(Boolean).join(' · ') || 'לא נוסף דבר חדש';
    $('filesPage').innerHTML = `<div class="files-head"><h3>דפי חיוב</h3><button type="button" class="btn-ghost" data-files="charges">ייבוא</button></div>
      ${list(L.charges.map(x => file(x, where(x), { replaced: 'הוחלף בקובץ חדש יותר', gone: 'כבר לא בנתונים' }[x.state])))}
      ${L.before.length ? `<details class="files-before"><summary>${many(L.before.length, 'דף חיוב אחד', 'דפי חיוב')} מלפני שהרשימה נשמרה</summary><ul>${L.before.map(x => `<li>${where(x)}</li>`).join('')}</ul></details>` : L.charges.length ? '' : none('עוד לא יובאו דפי חיוב.')}
      <div class="files-head"><h3>לוג השקעות</h3><button type="button" class="btn-ghost" data-files="trades">ייבוא</button></div>
      ${list(L.trades.map(x => file(x, got(x))))}
      ${L.tradesBefore ? none(`${many(L.tradesBefore, 'פעולה אחת', 'פעולות')} מאקסל שיובא לפני שהרשימה נשמרה.`) : L.trades.length ? '' : none('עוד לא יובאו קבצים ללוג.')}
      ${L.restores.length ? `<div class="files-head"><h3>גיבויים ששוחזרו</h3></div>${list(L.restores.map(x => file(x, 'שחזור מגיבוי')))}` : ''}
      <p class="note">נשמרים כאן שם הקובץ ומה נקלט ממנו. הקובץ עצמו לא נשמר באתר.</p>`;
  }
  $('filesPage').addEventListener('click', e => { const b = e.target.closest('[data-files]'); if (b) (b.dataset.files === 'charges' ? on.importCharges : on.importTrades)(); });

  // ── Look ──
  function drawLook() {
    const s = get(), accent = accentOf(s), preset = Object.values(ACCENTS).some(([, hex]) => hex === accent);
    $('accentPick').innerHTML = Object.entries(ACCENTS).map(([k, [name, hex]]) =>
      `<button type="button" data-accent-pick="${k}" style="--swatch:${hex}" title="${name}" aria-label="${name}" aria-pressed="${hex === accent}">${icon('check')}</button>`).join('')
      + `<label class="swatch-own${preset ? '' : ' is-on'}" title="צבע אישי" style="--swatch:${accent}"><input type="color" value="${accent}" aria-label="צבע אישי" />${icon('pencil')}</label>`;
    $('tonesPick').innerHTML = options(Object.entries(TONES).map(([k, [name]]) => [k, name]), s.tones || 'classic');
    $('tiltPick').innerHTML = options(Object.entries(TILTS), s.tilt || 'all');
  }
  $('accentPick').addEventListener('click', e => {
    const b = e.target.closest('[data-accent-pick]');
    if (!b) return;
    on.look({ accent: b.dataset.accentPick });
    drawLook();
    $('accentPick').querySelector(`[data-accent-pick="${b.dataset.accentPick}"]`).focus();
  });
  $('accentPick').addEventListener('input', e => { if (e.target.type === 'color') on.look({ accent: e.target.value }); });
  $('accentPick').addEventListener('change', e => { if (e.target.type === 'color') drawLook(); });
  $('tonesPick').addEventListener('change', e => on.look({ tones: e.target.value }));
  $('tiltPick').addEventListener('change', e => on.look({ tilt: e.target.value }));
  $('lookReset').addEventListener('click', () => { on.look({ accent: undefined, tones: undefined, tilt: undefined }); drawLook(); });

  // ── Currency ──
  function drawMoney(note = '') {
    const s = get(), r = rates(), row = (id, title) => `<div class="set-row"><label for="cur-${id}">${title}</label><select id="cur-${id}" data-cur-sheet="${id}">${curOptions(SHEET_MONEY[id], currencyOf(s, id))}</select></div>`;
    const calcs = areas()[0].items;
    $('moneyPage').innerHTML = `<h3>מחשבונים</h3><p class="note">המטבע שבו מוקלדים המספרים. החלפה לא ממירה אותם.</p>${calcs.map(i => row(i.key, i.title)).join('')}
      <h3>השקעות ותקציב</h3><p class="note">הנתונים נשארים כמו שנרשמו, והתצוגה מומרת לפי השער הנוכחי.</p>${row('holdings', 'פילוח תיק')}${row('performance', 'ביצועים')}${row('budgets', 'ניהול תקציב')}
      <h3>שערים, בשקלים</h3><p class="note">השער של הדולר משותף עם אזור ההשקעות, ורענון המחירים שם מחליף אותו.</p><div class="rates">${['USD', 'EUR', 'GBP'].map(c => `<label>${CURRENCIES[c].join(' ')}<input type="number" min="0" step="0.0001" inputmode="decimal" dir="ltr" data-rate="${c}" value="${r[c] ?? ''}" placeholder="אין שער" /></label>`).join('')}</div>
      <button type="button" class="btn-ghost" id="ratesFetch">${icon('refresh-ccw')} עדכון מהבנק המרכזי האירופי</button><p class="note" id="ratesNote" role="status"></p>`;
    say(note);
  }
  function say(note) {
    const s = get(), r = rates(), lacking = ['holdings', 'performance', 'budgets'].map(k => currencyOf(s, k)).find(c => c !== 'ILS' && !r[c]);
    $('ratesNote').textContent = note || (lacking ? `חסר שער ל${CURRENCIES[lacking][1]}, ולכן הסכומים עדיין מוצגים בשקלים.` : s.ratesDate ? 'השערים עודכנו לפי ' + s.ratesDate.split('-').reverse().join('.') : '');
  }
  $('moneyPage').addEventListener('change', e => {
    const { curSheet, rate } = e.target.dataset;
    if (curSheet) { on.money({ currency: { ...get().currency, [curSheet]: e.target.value } }); say(''); }
    if (rate) { const v = Number(e.target.value); if (v > 0) on.rate({ [rate]: v }); else e.target.value = rates()[rate] ?? ''; say(''); }
  });
  $('moneyPage').addEventListener('click', async e => {
    const b = e.target.closest('#ratesFetch');
    if (!b) return;
    b.disabled = true;
    say('מעדכן…');
    try { const { date, ...r } = await fetchRates(); on.rate(r, 'ecb', date); drawMoney(); }
    catch (err) { b.disabled = false; say('העדכון נכשל: ' + err.message + '. אפשר להקליד שער.'); }
  });

  // ── Order: drag by the handle, or the arrows. A screen never leaves its area ──
  function drawOrder() {
    $('orderPage').innerHTML = `<p class="note">גוררים או לוחצים על החיצים. הסדר חל על התפריט ועל הלשוניות.</p>` + areas().map(a =>
      `<h3>${a.title}</h3><ul class="order-list" data-order="${a.id}">${a.items.map(i => `<li data-key="${i.key}"><span class="order-grip" aria-hidden="true">${icon('grip-vertical')}</span><span>${i.title}</span>
        <button type="button" class="slider-tool" data-move="-1" aria-label="${i.title}: למעלה">${icon('chevron-up')}</button><button type="button" class="slider-tool" data-move="1" aria-label="${i.title}: למטה">${icon('chevron-down')}</button></li>`).join('')}</ul>`).join('')
      + '<button type="button" class="btn-ghost set-reset" id="orderReset">חזרה לסדר המקורי</button>';
  }
  const report = list => on.order(list.dataset.order, [...list.children].map(li => li.dataset.key));
  $('orderPage').addEventListener('click', e => {
    if (e.target.closest('#orderReset')) { on.order(null); drawOrder(); return; }
    const b = e.target.closest('[data-move]');
    if (!b) return;
    const li = b.closest('li'), other = b.dataset.move < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (!other) return;
    if (b.dataset.move < 0) other.before(li); else other.after(li);
    b.focus();
    report(li.parentElement);
  });
  $('orderPage').addEventListener('pointerdown', e => {
    const li = !e.button && !e.target.closest('button') && e.target.closest('.order-list > li');
    if (!li) return;
    e.preventDefault();
    const list = li.parentElement, before = [...list.children].map(x => x.dataset.key).join();
    li.classList.add('is-moving');
    const move = ev => {
      const over = [...list.children].find(x => { const r = x.getBoundingClientRect(); return x !== li && ev.clientY > r.top && ev.clientY < r.bottom; });
      if (over) { const r = over.getBoundingClientRect(), low = ev.clientY > r.top + r.height / 2; if (low) over.after(li); else over.before(li); }
    };
    const end = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      li.classList.remove('is-moving');
      if ([...list.children].map(x => x.dataset.key).join() !== before) report(list);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });

  return { refresh: () => TABS[now()](), open };
}

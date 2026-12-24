// The settings panel's pages: the look, the currency of each screen, and the order of the screens inside each area.
// It draws the choices and reports them; app.js keeps them (store.settings, so a backup carries them) and applies them.
import { ACCENTS, THEMES, TONES, accentOf } from './look.js';
import { CURRENCIES, SHEET_MONEY, currencyOf, fetchRates } from './money.js';
import { TILTS } from './motion.js';
import { PRESSES } from './press.js';
import { icon } from './icons.js';
import { fileCounts } from './files-view.js';
import { AVERAGES, LINES, WIDTHS, averagesOf } from './averages.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const options = (pairs, chosen) => pairs.map(([v, text]) => `<option value="${v}"${v === chosen ? ' selected' : ''}>${text}</option>`).join('');
const curOptions = (list, chosen) => options(list.map(c => [c, `${CURRENCIES[c][0]} ${CURRENCIES[c][1]}`]), chosen);

/**
 * areas: () => [{ id, title, items: [{ key, title }] }] in their order now · rates: () => ({ USD, EUR, GBP })
 * on: { look(patch), average(n, patch), money(patch), order(area, keys), rate(cur, value, source?, date?), start(value), files(tab) }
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

  // ── Files: how many there are, and the way to their own window (files-view.js) ──
  function drawFiles() {
    const n = fileCounts(getStore()), num = v => v.toLocaleString('he-IL'), row = (tab, title, text) => `<li><button type="button" class="tree-item tree-btn" data-files="${tab}">${icon('file-spreadsheet', 'ico')}<span>${title}</span><small>${text}</small></button></li>`;
    $('filesPage').innerHTML = `<ul>${row('charges', 'דפי חיוב', n.charges ? `${num(n.charges)} · ${num(n.chargeRows)} חיובים` : 'אין עדיין')}${row('trades', 'השקעות', n.trades ? `${num(n.trades)} · ${num(n.actions)} פעולות` : 'אין עדיין')}${row('restores', 'גיבויים ששוחזרו', n.restores ? num(n.restores) : 'אין עדיין')}</ul>
      <button type="button" class="btn-primary" data-files="">${icon('file-spreadsheet')} פתיחת חלון הקבצים</button><p class="note">ייבוא, רשימת הקבצים ומחיקה, הכול במקום אחד.</p>`;
  }
  $('filesPage').addEventListener('click', e => { const b = e.target.closest('[data-files]'); if (b) on.files(b.dataset.files); });

  // ── Look ──
  function drawLook() {
    const s = get(), accent = accentOf(s), preset = Object.values(ACCENTS).some(([, hex]) => hex === accent);
    $('accentPick').innerHTML = Object.entries(ACCENTS).map(([k, [name, hex]]) =>
      `<button type="button" data-accent-pick="${k}" style="--swatch:${hex}" title="${name}" aria-label="${name}" aria-pressed="${hex === accent}">${icon('check')}</button>`).join('')
      + `<label class="swatch-own${preset ? '' : ' is-on'}" title="צבע אישי" style="--swatch:${accent}"><input type="color" value="${accent}" aria-label="צבע אישי" />${icon('pencil')}</label>`;
    $('themePick').innerHTML = options(Object.entries(THEMES), s.theme || 'light');
    $('tonesPick').innerHTML = options(Object.entries(TONES).map(([k, [name]]) => [k, name]), s.tones || 'classic');
    $('averagesPick').innerHTML = Object.entries(averagesOf(s)).map(([n, a]) => `<div class="ma-row" data-average="${n}"><span>${n}<svg viewBox="0 0 40 8" aria-hidden="true"><path class="ma-line is-${n}" d="M2 4H38"/></svg></span>
      <input type="color" value="${a.color}" data-part="color" title="צבע ממוצע ${n}" aria-label="צבע ממוצע ${n}" />
      <select data-part="width" aria-label="עובי ממוצע ${n}">${options(Object.entries(WIDTHS), String(a.width))}</select><select data-part="line" aria-label="סוג הקו של ממוצע ${n}">${options(Object.entries(LINES), a.line)}</select></div>`).join('');
    $('tiltPick').innerHTML = options(Object.entries(TILTS), s.tilt || 'all');
    $('pressPick').innerHTML = options(Object.entries(PRESSES), s.press || 'on');
  }
  $('accentPick').addEventListener('click', e => {
    const b = e.target.closest('[data-accent-pick]');
    if (!b) return;
    on.look({ accent: b.dataset.accentPick });
    drawLook();
    $('accentPick').querySelector(`[data-accent-pick="${b.dataset.accentPick}"]`).focus({ preventScroll: true });
  });
  $('accentPick').addEventListener('input', e => { if (e.target.type === 'color') on.look({ accent: e.target.value }); });
  $('accentPick').addEventListener('change', e => { if (e.target.type === 'color') drawLook(); });
  $('themePick').addEventListener('change', e => on.look({ theme: e.target.value === 'light' ? undefined : e.target.value }));
  $('tonesPick').addEventListener('change', e => on.look({ tones: e.target.value }));
  $('tiltPick').addEventListener('change', e => on.look({ tilt: e.target.value }));
  $('pressPick').addEventListener('change', e => on.look({ press: e.target.value }));
  $('averagesPick').addEventListener('input', e => { const { part } = e.target.dataset; if (part) on.average(e.target.closest('[data-average]').dataset.average, { [part]: part === 'width' ? Number(e.target.value) : e.target.value }); });
  $('lookReset').addEventListener('click', () => { for (const n of Object.keys(AVERAGES)) on.average(n, { color: undefined, width: undefined, line: undefined }); on.look({ theme: undefined, accent: undefined, tones: undefined, tilt: undefined, press: undefined }); drawLook(); });

  // ── Currency ──
  function drawMoney(note = '') {
    const s = get(), r = rates(), row = (id, title) => `<div class="set-row"><label for="cur-${id}">${title}</label><select id="cur-${id}" data-cur-sheet="${id}">${curOptions(SHEET_MONEY[id], currencyOf(s, id))}</select></div>`;
    const calcs = areas()[0].items;
    $('moneyPage').innerHTML = `<h3>מחשבונים</h3><p class="note">המטבע שבו מוקלדים המספרים. החלפה לא ממירה אותם.</p>${calcs.map(i => row(i.key, i.title)).join('')}
      <h3>השקעות והוצאות</h3><p class="note">הנתונים נשארים כמו שנרשמו, והתצוגה מומרת לפי השער הנוכחי.</p>${row('holdings', 'תמונת מצב נוכחית')}${row('budgets', 'הוצאות וחיובים')}
      <h3>שערים, בשקלים</h3><p class="note">השער של הדולר משותף עם אזור ההשקעות, ורענון המחירים שם מחליף אותו.</p><div class="rates">${['USD', 'EUR', 'GBP'].map(c => `<label>${CURRENCIES[c].join(' ')}<input type="number" min="0" step="0.0001" inputmode="decimal" dir="ltr" data-rate="${c}" value="${r[c] ?? ''}" placeholder="אין שער" /></label>`).join('')}</div>
      <button type="button" class="btn-ghost" id="ratesFetch">${icon('refresh-ccw')} עדכון מהבנק המרכזי האירופי</button><p class="note" id="ratesNote" role="status"></p>`;
    say(note);
  }
  function say(note) {
    const s = get(), r = rates(), lacking = ['holdings', 'budgets'].map(k => currencyOf(s, k)).find(c => c !== 'ILS' && !r[c]);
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

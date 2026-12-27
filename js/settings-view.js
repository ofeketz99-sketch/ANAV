// The settings panel's pages: general, colours, background and motion, trading, the currency of each screen, and the order of the screens.
// It draws the choices and reports them; app.js keeps them (store.settings, so a backup carries them) and applies them.
import { ACCENTS, THEMES, TONES, accentOf } from './look.js';
import { CURRENCIES, currencyOf, fetchRates } from './money.js';
import { TILTS } from './motion.js';
import { PRESSES } from './press.js';
import { icon } from './icons.js';
import { dayLabel } from './charts.js';
import { AVERAGES, LINES, WIDTHS, averagesOf } from './averages.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const options = (pairs, chosen) => pairs.map(([v, text]) => `<option value="${v}"${v === chosen ? ' selected' : ''}>${text}</option>`).join('');
// A short choice is a row of buttons. They are drawn once, so the mark slides from one to the next.
const seg = (id, pairs, chosen) => {
  const box = $(id);
  if (!box.querySelector('button')) box.insertAdjacentHTML('beforeend', pairs.map(([v, text]) => `<button type="button" data-val="${v}">${text}</button>`).join(''));
  box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === chosen)));
};
const onSeg = (id, pick) => $(id).addEventListener('click', e => { const b = e.target.closest('[data-val]'); if (!b) return; $(id).querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); pick(b.dataset.val); });

/**
 * areas: () => [{ id, title, items: [{ key, title }] }] in their order now · rates: () => ({ USD, EUR, GBP })
 * on: { look(patch), average(n, patch), shortMiss(on), money(patch), order(area, keys), rate(cur, value, source?, date?), start(value) }
 */
export function createSettings({ get, areas, rates, on }) {
  const TABS = { data: drawStart, look: drawLook, motion: drawMotion, trade: drawTrade, money: drawMoney, order: drawOrder };
  const open = tab => {
    document.querySelectorAll('[data-settings]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.settings === tab)));
    document.querySelectorAll('[data-settings-page]').forEach(p => { p.hidden = p.dataset.settingsPage !== tab; });
    $('settingsPages').scrollTop = 0;
    document.querySelector(`[data-settings="${tab}"]`).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    TABS[tab]();
  };
  $('settingsTabs').addEventListener('click', e => { const b = e.target.closest('[data-settings]'); if (b) open(b.dataset.settings); });
  const now = () => document.querySelector('[data-settings][aria-pressed="true"]').dataset.settings;

  function drawStart() {
    $('startPick').innerHTML = `<option value="">האחרון שהיה פתוח</option><option value="#home"${get().start === '#home' ? ' selected' : ''}>בית</option>` + areas().map(a =>
      `<optgroup label="${a.title}">${options(a.items.map(i => [i.hash, i.title]), get().start)}</optgroup>`).join('');
  }
  $('startPick').addEventListener('change', e => on.start(e.target.value));

  // ── Colours ──
  function drawLook() {
    const s = get(), accent = accentOf(s), preset = Object.values(ACCENTS).some(([, hex]) => hex === accent);
    $('accentPick').innerHTML = Object.entries(ACCENTS).map(([k, [name, hex]]) =>
      `<button type="button" data-accent-pick="${k}" style="--swatch:${hex}" title="${name}" aria-label="${name}" aria-pressed="${hex === accent}">${icon('check')}</button>`).join('')
      + `<label class="swatch-own${preset ? '' : ' is-on'}" title="צבע אישי" style="--swatch:${accent}"><input type="color" value="${accent}" aria-label="צבע אישי" />${icon('pencil')}</label>`;
    seg('themePick', Object.entries(THEMES), s.theme || 'light');
    $('tonesPick').innerHTML = options(Object.entries(TONES).map(([k, [name]]) => [k, name]), s.tones || 'classic');
    seg('menuPick', [['one', 'צבע אחד'], ['area', 'לפי אזור']], s.menu === 'area' ? 'area' : 'one');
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
  onSeg('themePick', v => on.look({ theme: v === 'light' ? undefined : v }));
  $('tonesPick').addEventListener('change', e => on.look({ tones: e.target.value }));
  $('tiltPick').addEventListener('change', e => on.look({ tilt: e.target.value }));
  onSeg('menuPick', v => on.look({ menu: v === 'area' ? v : undefined }));
  onSeg('pressPick', v => on.look({ press: v }));

  // ── Background and motion: the background and the transitions keep their own choice (backdrop.js, transition.js) ──
  function drawMotion() {
    const s = get();
    $('tiltPick').innerHTML = options(Object.entries(TILTS), s.tilt || 'all');
    seg('pressPick', Object.entries(PRESSES), s.press || 'on');
  }

  // ── Trading ──
  function drawTrade() {
    const s = get();
    seg('shortPick', [['no', 'לא פספוס'], ['yes', 'פספוס']], s.shortMiss === true ? 'yes' : 'no');
    $('shortNote').textContent = s.shortMiss === true ? 'ויתור נבדק גם מול שורט, ושורט טוב שלא נלקח מוריד מהציון' : 'ויתור נבדק רק מול לונג, ושורט שלא נלקח לא מוריד מהציון';
    $('averagesPick').innerHTML = Object.entries(averagesOf(s)).map(([n, a]) => `<div class="set-row" data-average="${n}"><span class="set-name">ממוצע ${n}<svg viewBox="0 0 40 8" aria-hidden="true"><path class="ma-line is-${n}" d="M2 4H38"/></svg></span>
      <input type="color" value="${a.color}" data-part="color" title="צבע ממוצע ${n}" aria-label="צבע ממוצע ${n}" /><select data-part="width" aria-label="עובי ממוצע ${n}">${options(Object.entries(WIDTHS), String(a.width))}</select><select data-part="line" aria-label="סוג הקו של ממוצע ${n}">${options(Object.entries(LINES), a.line)}</select></div>`).join('');
  }
  onSeg('shortPick', v => { on.shortMiss(v === 'yes'); drawTrade(); });
  $('averagesPick').addEventListener('input', e => { const { part } = e.target.dataset; if (part) on.average(e.target.closest('[data-average]').dataset.average, { [part]: part === 'width' ? Number(e.target.value) : e.target.value }); });

  // ── Back to the original, each page by itself ──
  const RESETS = {
    look() { on.look({ theme: undefined, accent: undefined, tones: undefined, menu: undefined }); },
    motion() { on.look({ tilt: undefined, press: undefined }); for (const q of ['#backdropPick [data-backdrop="silk"]', '#backdropMove [data-val="live"]', '#transitionPick [data-val="on"]']) document.querySelector(q).click(); },
    trade() { on.shortMiss(false); for (const n of Object.keys(AVERAGES)) on.average(n, { color: undefined, width: undefined, line: undefined }); },
    order() { on.order(null); },
  };
  $('settingsPages').addEventListener('click', e => { const k = e.target.closest('[data-set-reset]')?.dataset.setReset; if (k) { RESETS[k](); TABS[k](); } });

  // ── Currency ──
  function drawMoney(note = '') {
    const s = get(), r = rates(), row = (id, title) => `<div class="set-row"><span class="set-name" id="cur-${id}">${title}</span><div class="seg" role="group" aria-labelledby="cur-${id}" data-cur-sheet="${id}">${['ILS', 'USD'].map(c => `<button type="button" data-cur-pick="${c}" aria-pressed="${c === currencyOf(s, id)}" title="${CURRENCIES[c][1]}" aria-label="${CURRENCIES[c][1]}">${CURRENCIES[c][0]}</button>`).join('')}</div></div>`;
    $('moneyPage').innerHTML = `<h4>שער הדולר</h4><div class="set-group"><div class="set-row"><label for="rateUsd">דולר אחד בשקלים<small id="ratesNote" role="status"></small></label><button type="button" class="btn-ghost" id="ratesFetch" title="עדכון מהבנק המרכזי האירופי">${icon('refresh-ccw')} עדכון</button><input type="number" id="rateUsd" min="0" step="0.0001" inputmode="decimal" dir="ltr" data-rate="USD" value="${r.USD ?? ''}" placeholder="אין שער" /></div></div>
      <h4>השקעות והוצאות</h4><p class="set-say">הנתונים נשארים כמו שנרשמו, והתצוגה מומרת לפי השער.</p><div class="set-group">${row('holdings', 'תמונת מצב נוכחית')}${row('budgets', 'הוצאות וחיובים')}</div>
      <h4>מחשבונים</h4><p class="set-say">המטבע שבו מוקלדים המספרים. החלפה לא ממירה אותם.</p><div class="set-group is-two">${areas()[0].items.map(i => row(i.key, i.title)).join('')}</div>`;
    say(note);
  }
  function say(note) {
    const s = get(), r = rates(), lacking = ['holdings', 'budgets'].map(k => currencyOf(s, k)).find(c => c !== 'ILS' && !r[c]);
    $('ratesNote').textContent = note || (lacking ? `חסר שער ל${CURRENCIES[lacking][1]}, ולכן הסכומים עדיין מוצגים בשקלים.` : s.ratesDate ? 'עודכן לפי ' + dayLabel(s.ratesDate) : 'משותף עם אזור ההשקעות');
  }
  $('moneyPage').addEventListener('change', e => {
    const { rate } = e.target.dataset;
    if (rate) { const v = Number(e.target.value); if (v > 0) on.rate({ [rate]: v }); else e.target.value = rates()[rate] ?? ''; say(''); }
  });
  $('moneyPage').addEventListener('click', async e => {
    const pick = e.target.closest('[data-cur-pick]'), b = e.target.closest('#ratesFetch');
    if (pick) {
      const bar = pick.parentElement;
      bar.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === pick)));
      on.money({ currency: { ...get().currency, [bar.dataset.curSheet]: pick.dataset.curPick } });
      say('');
    }
    if (!b) return;
    b.disabled = true;
    say('מעדכן…');
    try { const { date, ...r } = await fetchRates(); on.rate(r, 'ecb', date); drawMoney(); }
    catch (err) { b.disabled = false; say('העדכון נכשל: ' + err.message + '. אפשר להקליד שער.'); }
  });

  // ── Order: drag by the handle, or the arrows. A screen never leaves its area ──
  function drawOrder() {
    $('orderPage').innerHTML = `<p class="set-say">גוררים או לוחצים על החיצים. הסדר חל על התפריט ועל הלשוניות.</p><div class="order-areas">` + areas().map(a =>
      `<section><h4>${a.title}</h4><ul class="set-group order-list" data-order="${a.id}">${a.items.map(i => `<li data-key="${i.key}"><span class="order-grip" aria-hidden="true">${icon('grip-vertical')}</span><span>${i.title}</span>
        <button type="button" class="slider-tool" data-move="-1" aria-label="${i.title}: למעלה">${icon('chevron-up')}</button><button type="button" class="slider-tool" data-move="1" aria-label="${i.title}: למטה">${icon('chevron-down')}</button></li>`).join('')}</ul></section>`).join('') + '</div>';
  }
  const report = list => on.order(list.dataset.order, [...list.children].map(li => li.dataset.key));
  $('orderPage').addEventListener('click', e => {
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

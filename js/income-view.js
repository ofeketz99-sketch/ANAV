// The income screen of the budget: the sums of one month by source, and all the months beside what was charged in them.
// The sums come from income.js; the charges are given by budget-view.js, which also saves and undoes.
import * as N from './income.js';
import { icon } from './icons.js';
import { ask } from './ask.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const pct = v => (v === null ? '' : (v > 0 && v < 1 ? '<1' : Math.round(v)) + '%');
const typed = c => (c / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** get, set(next): the incomes · spent(month): { cents, whole } of the charges, or null · first(): the first month with charges
 *  money(agorot): as shown · monthName · today(): a date · plan: { state(): { linked, own, value, near }, link(), unlink() }, the budget calculator */
export function createIncomeView({ get, set, spent, first, money, monthName, today, plan, refresh }) {
  let month = '', all = false, shape = '', bound = false;
  const now = () => today().slice(0, 7), data = () => N.normalize(get());
  const save = next => { set(next); refresh(); };
  // Before anything is typed there is one line, for the salary; it is kept with its first sum.
  const made = d => (d.sources.length ? d : N.addSource(d, N.FIRST));
  const rowsOf = d => (all ? d.sources : N.sourcesAt(made(d), month));
  const colour = s => `var(--c${s.color})`;

  function render() {
    if (!bound) bind();
    const d = data();
    $('incNewer').hidden = !d.newer;
    $('incBody').hidden = !!d.newer;
    if (d.newer) return;
    if (!N.isMonth(month)) month = now();
    const m = N.monthOf(d, month), s = spent(month), left = N.leftOf(m.total, s?.cents), avg = N.average(d, now());
    const kpi = (label, value, cls = '') => `<article class="card kpi"><span class="kpi-label">${label}</span><strong class="kpi-value${cls}">${value}</strong></article>`;
    $('incSummary').innerHTML = kpi('הכנסה ב' + esc(monthName(month)), m.total === null ? 'חסר' : money(m.total))
      + kpi('נשאר אחרי החיובים' + (s && !s.whole ? ', בינתיים' : ''), left === null ? '–' : money(left), left < 0 ? ' is-loss' : '')
      + kpi(!avg || avg.months === 1 ? 'הכנסה ממוצעת' : `ממוצע ${avg.months} החודשים האחרונים`, avg ? money(avg.cents) : '–');
    drawEntry(d, m);
    drawPlan();
    drawHistory(d);
  }

  function drawEntry(d, m) {
    const rows = rowsOf(d), next = [month, all, ...rows.map(s => s.id)].join('|'), from = N.before(d, month);
    $('incMonth').textContent = monthName(month);
    $('incNext').disabled = month >= now();
    if (next !== shape) {
      shape = next;
      $('incRows').innerHTML = rows.map((s, i) => `<div class="inc-row" data-source="${esc(s.id)}"><i style="background:${colour(s)}"></i><input type="text" class="alloc-name" maxlength="40" placeholder="מקור ${i + 1}" aria-label="שם מקור ההכנסה" data-inc="name" /><span class="inc-share num"></span><span class="inc-sum" dir="ltr"><span>₪</span><input type="text" inputmode="decimal" autocomplete="off" placeholder="לא הוזן" data-inc="sum" /></span><button type="button" class="unit-btn alloc-remove" data-inc="remove">${icon('x')}</button></div>`).join('');
    }
    rows.forEach((s, i) => {
      const el = $('incRows').children[i], [name, sum] = el.querySelectorAll('input'), part = m.parts.find(p => p.id === s.id), label = s.name || 'מקור ' + (i + 1);
      if (document.activeElement !== name) name.value = s.name;
      if (document.activeElement !== sum) sum.value = part ? typed(part.cents) : '';
      sum.setAttribute('aria-label', `סכום בשקלים, ${label}`);
      sum.removeAttribute('aria-invalid');
      el.lastElementChild.style.visibility = d.sources.length ? '' : 'hidden';
      el.lastElementChild.title = 'מחיקת המקור';
      el.lastElementChild.setAttribute('aria-label', 'מחיקת המקור ' + label);
      el.querySelector('.inc-share').textContent = part && m.parts.length > 1 ? pct(part.share) : '';
    });
    $('incBar').innerHTML = bar(m, m.total);
    $('incBar').hidden = m.parts.length < 2;
    const can = from && rows.some(s => !(s.id in (d.months[month] || {})) && s.id in d.months[from]);
    $('incCopy').hidden = !can;
    $('incCopy').textContent = can ? `כמו ב${monthName(from)}` : '';
    $('incClear').disabled = m.total === null;
    const more = d.sources.length - N.sourcesAt(d, month).length;
    $('incMore').hidden = !more;
    $('incMore').textContent = all ? 'פחות מקורות' : more === 1 ? 'עוד מקור אחד' : `עוד ${more} מקורות`;
  }
  const bar = (m, most) => (most > 0 ? m.parts.filter(p => p.cents).map(p => `<span title="${esc(p.name)}: ${esc(money(p.cents))}" style="width:${(100 * p.cents / most).toFixed(2)}%;background:${colour(p)}"></span>`).join('') : '');

  function drawPlan() {
    const p = plan.state();
    $('incPlan').hidden = p.value === null;
    if (p.value === null) return;
    $('incPlanSay').textContent = p.linked ? `ההכנסה בתכנון התקציב מתעדכנת מכאן: ${p.value}.${p.near ? ' השדה שם מוגבל, ולכן נלקח הערך הקרוב.' : ''}` : `בתכנון התקציב רשומה הכנסה של ${p.own}. כאן הממוצע הוא ${p.value}.`;
    $('incLink').textContent = p.linked ? 'ניתוק' : 'חיבור לתכנון';
  }

  // Every month from the first that has something, the newest first. What is not known says so.
  function drawHistory(d) {
    const known = [N.monthsOf(d)[0], first(), month].filter(Boolean).sort(), start = known[0] < N.shift(now(), -5) ? known[0] : N.shift(now(), -5), keys = [];
    for (let k = now(); k >= start && keys.length < 240; k = N.shift(k, -1)) keys.push(k);
    const sums = keys.map(k => N.monthOf(d, k)), most = Math.max(0, ...sums.map(m => m.total || 0));
    $('incTable').innerHTML = `<thead><tr><th>חודש</th><th>הכנסה</th><th class="inc-wide">לפי מקור</th><th title="החיובים שנקלטו מכרטיסי האשראי">חיובים</th><th>נשאר</th></tr></thead><tbody>${keys.map((k, i) => {
      const m = sums[i], s = spent(k), left = N.leftOf(m.total, s?.cents), soft = s && !s.whole ? '<small class="cell-note">לא מלא</small>' : '';
      return `<tr${k === month ? ' class="is-on"' : ''}><td><button type="button" class="link-btn" data-inc-month="${k}"${k === month ? ' aria-current="true"' : ''}><b>${esc(monthName(k))}</b></button></td><td class="num">${m.total === null ? `<button type="button" class="link-btn inc-missing" data-inc-month="${k}">חסר</button>` : money(m.total)}</td><td class="inc-wide"><div class="alloc-bar inc-line">${bar(m, most)}</div></td><td class="num">${s ? money(s.cents) + soft : '<span class="inc-missing">חסר</span>'}</td><td class="num${left < 0 ? ' is-loss' : ''}">${left === null ? '–' : money(left)}</td></tr>`;
    }).join('')}</tbody>`;
  }

  const rowOf = el => el.closest('[data-source]')?.dataset.source;
  function show(k, focus = true) {
    month = k > now() ? now() : k; all = false;
    render();
    if (focus) $('incRows').querySelector('[data-inc="sum"]')?.focus({ preventScroll: true });
  }
  function bind() {
    bound = true;
    $('incPrev').addEventListener('click', () => show(N.shift(month, -1), false));
    $('incNext').addEventListener('click', () => show(N.shift(month, 1), false));
    $('incRows').addEventListener('change', e => {
      const what = e.target.dataset.inc, d = made(data()), id = rowOf(e.target);
      if (what === 'name') return save(N.renameSource(d, id, e.target.value.trim()));
      const cents = N.parseSum(e.target.value);
      if (cents === undefined) { e.target.setAttribute('aria-invalid', 'true'); $('incNote').textContent = 'הסכום צריך להיות מספר, בלי מינוס. הסכום הקודם נשאר שמור.'; return; }
      $('incNote').textContent = '';
      save(N.setSum(d, month, id, cents));
    });
    $('incRows').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { const f = [...$('incRows').querySelectorAll(`[data-inc="${e.target.dataset.inc}"]`)], to = f[f.indexOf(e.target) + 1]; if (to) to.focus(); else e.target.blur(); } });
    // After a sum is typed the field shows it as it was kept.
    $('incRows').addEventListener('focusout', () => setTimeout(() => { if (!$('incRows').querySelector('[aria-invalid]') && !$('incBody').hidden && N.isMonth(month)) drawEntry(data(), N.monthOf(data(), month)); }));
    $('incRows').addEventListener('click', async e => {
      const b = e.target.closest('[data-inc="remove"]');
      if (!b) return;
      const id = rowOf(b), d = data(), s = d.sources.find(x => x.id === id), n = N.usedIn(d, id);
      if (n && !await ask(`למחוק את "${N.nameOf(d, s)}" ואת הסכומים שלו ${n === 1 ? 'מחודש אחד' : `מ־${n} חודשים`}? כדי למחוק רק מהחודש הזה, מרוקנים את הסכום. אפשר לבטל בכפתור הביטול.`, { yes: 'מחיקה', danger: true })) return;
      save(N.removeSource(data(), id));
    });
    $('incAdd').addEventListener('click', () => {
      save(N.addSource(made(data())));
      const name = $('incRows').lastElementChild.querySelector('[data-inc="name"]');
      name.focus();
    });
    $('incMore').addEventListener('click', () => { all = !all; render(); });
    $('incCopy').addEventListener('click', () => save(N.fillFromBefore(data(), month)));
    $('incClear').addEventListener('click', () => save(N.clearMonth(data(), month)));
    $('incLink').addEventListener('click', () => { if (plan.state().linked) plan.unlink(); else plan.link(); drawPlan(); });
    $('incTable').addEventListener('click', e => { const b = e.target.closest('[data-inc-month]'); if (b) show(b.dataset.incMonth); });
  }
  return { render, open: k => { month = N.isMonth(k) ? k : month; all = false; } };
}

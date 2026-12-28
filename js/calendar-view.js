// The screen of Wall Street's calendar: what happens after buying on a chosen day, and all the weeks or the whole year with the
// dates that matter. The dates are in market-calendar.js. The choices of the view are kept in this browser only.
import { FIRST, LAST, HOLIDAYS, HALF_DAYS, KINDS, plus, weekday, monday, hoursOf, reasonOf, eventsIn, weekOf, afterBuying, israelTime } from './market-calendar.js';

import { isLite } from './lite.js';
import { lead, list, row as line } from './lean.js';

const KEY = 'anav.calendar.v1', DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'], LETTERS = 'אבגדהוש';
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const short = d => `${d.slice(8)}/${d.slice(5, 7)}`, named = d => `יום ${DAYS[weekday(d)]} ${short(d)}`;
const dot = k => `<i class="cal-dot" data-kind="${k}"></i>`;
const row = e => `<li>${dot(e.kind)}<span>${e.title} <small>${named(e.date)}${e.time ? ', ' + israelTime(e.date, e.time) : ''}${e.unsure ? ' · לא סופי' : ''}</small></span></li>`;
const stop = d => `<li class="cal-stop"><span>${HOLIDAYS[d] ? 'סגור' : `מקוצר, עד ${israelTime(d, '13:00')}`} <small>${named(d)}, ${reasonOf(d)}</small></span></li>`;
const localDay = (n = new Date()) => [n.getFullYear(), String(n.getMonth() + 1).padStart(2, '0'), String(n.getDate()).padStart(2, '0')].join('-');
const fit = d => (d < FIRST ? FIRST : d > LAST ? LAST : d);

export function readView(raw) {
  let v = null;
  try { v = JSON.parse(raw || 'null'); } catch (_) { /* damaged: as new */ }
  return { mode: v?.mode === 'weeks' ? 'weeks' : 'year', only: v?.only === true, off: Array.isArray(v?.off) ? v.off.filter(k => KINDS[k]) : [] };
}
/** The headline of a day of buying, and the line under it. */
export function verdict(day) {
  const a = afterBuying(day);
  if (!a.open) { let d = day; while (!hoursOf(d)) d = plus(d, 1); return [`אין מסחר ביום הזה. המסחר חוזר ב${named(d)}`, HOLIDAYS[day] || 'סוף שבוע רגיל.']; }
  const left = a.left === 0 ? 'מיד אחרי היום הזה' : a.left === 1 ? (a.half ? 'נשאר רק יום מסחר מקוצר אחד' : 'נשאר יום מסחר אחד') : `נשארו ${a.left} ימי מסחר${a.half ? ', אחד מהם מקוצר' : ''}`;
  const kind = a.closed > 2 ? 'הפסקה ארוכה מסוף שבוע רגיל.' : a.closed === 2 ? 'סוף שבוע רגיל.' : 'הפסקה של יום אחד באמצע השבוע.';
  return [`${left}, ואז ${a.closed === 1 ? 'יום סגור אחד' : a.closed + ' ימים סגורים'}`, `${kind} המסחר חוזר ב${named(a.back)}.`];
}

const inDays = n => (n === 0 ? 'היום' : n === 1 ? 'מחר' : `בעוד ${n} ימים`);
/** The short site on a phone: what is left of the week, the next events, and the trading days of two weeks. */
export function leanCalendar(today) {
  const [head, sub] = verdict(today), days = Array.from({ length: 14 }, (_, i) => plus(today, i)).filter(d => ![0, 6].includes(weekday(d)) && d <= LAST), away = d => Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
  const next = eventsIn(today, '9999', []).slice(0, 3), when = e => named(e.date) + (e.time ? ', ' + israelTime(e.date, e.time) : '') + (e.unsure ? ' · לא סופי' : '');
  const state = d => (HOLIDAYS[d] ? '<span class="is-loss">סגור</span>' : HALF_DAYS[d] ? `עד ${israelTime(d, '13:00')}` : '<span class="lean-soft">רגיל</span>');
  return lead('ימי מסחר', head, sub, 'is-words') + list('האירועים הבאים', next.map(e => line(e.title, when(e), inDays(away(e.date)))), 'אין אירוע נוסף בלוח.')
    + list('השבועיים הקרובים', days.map(d => line(named(d), [reasonOf(d), ...eventsIn(d, d, []).map(e => e.title)].filter(Boolean).join(', '), state(d))));
}

export function createCalendar(root) {
  let today = fit(localDay()), day = today, picked = today, drawn = false, heard = false, st = readView(null);
  try { st = readView(localStorage.getItem(KEY)); } catch (_) { /* no storage */ }
  const $ = n => root.querySelector(`[data-cal="${n}"]`);
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (_) { /* no storage */ } };

  function drawDay() {
    const [head, sub] = verdict(day), a = afterBuying(day), days = Array.from({ length: 14 }, (_, i) => plus(day, i)), next = eventsIn(plus(day, 1), '9999', st.off)[0];
    const items = [...days.filter(reasonOf).map(d => [d, stop(d)]), ...eventsIn(days[0], days[13], st.off).map(e => [e.date, row(e)])].sort((x, y) => x[0].localeCompare(y[0]));
    $('date').value = day; $('prev').disabled = day <= FIRST; $('next').disabled = day >= LAST; $('today').disabled = day === today;
    $('say').textContent = head; $('sub').textContent = sub;
    $('bars').innerHTML = days.map((d, i) => `<div class="cal-col${i ? '' : ' is-day'}"><span class="cal-tube${hoursOf(d) ? '' : ' is-shut'}"><i style="height:${hoursOf(d) / 6.5 * 100}%"></i></span><b>${LETTERS[weekday(d)]}׳</b><span>${+d.slice(8)}<span class="cal-mon">/${d.slice(5, 7)}</span></span><span class="cal-dots">${eventsIn(d, d, st.off).map(e => dot(e.kind)).join('')}</span></div>`).join('');
    $('facts').innerHTML = [[a.sessions, `ימי מסחר ב־7 הימים הבאים${days.slice(1, 8).some(d => HALF_DAYS[d]) ? ', אחד מקוצר' : ''}`], [a.hours, 'שעות מסחר ב־7 הימים הבאים (בשבוע מלא 32.5)'], [next ? short(next.date) : '–', next ? 'האירוע הבא: ' + next.title : 'אין אירוע נוסף בלוח']]
      .map(([v, t]) => `<div><strong>${v}</strong><span>${t}</span></div>`).join('');
    $('soon').innerHTML = items.map(x => x[1]).join('') || '<li class="cal-none">אין אירועים ב־14 הימים האלה.</li>';
  }
  function weeks() {
    let out = '';
    for (let m = monday(today); m <= LAST; m = plus(m, 7)) {
      const w = weekOf(m), items = w.days.filter(reasonOf).map(stop).join('') + eventsIn(m, plus(m, 6), st.off).map(row).join('');
      if (st.only && !w.short) continue;
      out += `<div class="cal-week${w.short ? ' is-short' : ''}"><div class="cal-count"><strong>${w.open}</strong><span>${m === monday(today) ? 'השבוע' : 'ימי מסחר'}${w.half ? ', אחד מקוצר' : ''}</span></div>
        <div class="cal-days">${w.days.map(d => `<span class="${hoursOf(d) ? (HALF_DAYS[d] ? 'is-half' : '') : 'is-shut'}${d === today ? ' is-today' : ''}"><small>${LETTERS[weekday(d)]}׳</small>${short(d)}</span>`).join('')}</div><ul class="cal-list">${items}</ul></div>`;
    }
    return out;
  }
  const detail = () => `<h3>${named(picked)}: ${HOLIDAYS[picked] ? 'סגור, ' + HOLIDAYS[picked] : HALF_DAYS[picked] ? 'מקוצר, ' + HALF_DAYS[picked] : hoursOf(picked) ? 'מסחר רגיל' : 'סוף שבוע'}</h3><ul class="cal-list">${eventsIn(picked, picked, st.off).map(row).join('') || '<li class="cal-none">אין אירוע ביום הזה.</li>'}</ul>`;
  function year() {
    let out = '';
    for (let m = today.slice(0, 8) + '01'; m <= LAST; m = plus(m, 32).slice(0, 8) + '01') {
      let cells = '', open = 0;
      for (let d = m; d.slice(0, 7) === m.slice(0, 7); d = plus(d, 1)) {
        const ev = eventsIn(d, d, st.off), what = [reasonOf(d), ...ev.map(e => e.title)].filter(Boolean).join(', ');
        if (hoursOf(d)) open++;
        cells += `<button type="button" data-day="${d}" aria-pressed="${d === picked}" aria-label="${named(d)}${what ? ', ' + what : ''}" class="${HOLIDAYS[d] ? 'is-holiday' : hoursOf(d) ? (HALF_DAYS[d] ? 'is-half' : '') : 'is-off'}"${ev[0] ? ` data-kind="${ev[0].kind}"` : ''}${d === m ? ` style="grid-column-start:${weekday(d) + 1}"` : ''}>${+d.slice(8)}${ev[1] ? dot(ev[1].kind) : ''}</button>`;
      }
      out += `<div><h3>${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)} <small>${open} ימי מסחר</small></h3><div class="cal-month">${[...LETTERS].map(l => `<span>${l}׳</span>`).join('')}${cells}</div></div>`;
    }
    return `<div class="cal-detail" data-cal="detail" role="status">${detail()}</div><div class="cal-year">${out}</div>`;
  }
  function drawAll() {
    root.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === st.mode)));
    root.querySelectorAll('.inv-chip[data-off]').forEach(b => b.setAttribute('aria-pressed', String(!st.off.includes(b.dataset.off))));
    $('only').hidden = st.mode === 'year'; $('only').setAttribute('aria-pressed', String(st.only));
    $('all').innerHTML = st.mode === 'year' ? year() : weeks();
  }
  const go = d => { if (d >= FIRST && d <= LAST) { day = d; drawDay(); } else $('date').value = day; };

  function build() {
    root.innerHTML = `<section class="card" aria-labelledby="calBuy"><div class="card-head"><h2 id="calBuy">אם קונים ביום הזה</h2><div class="cal-pick">
        <button type="button" class="btn-ghost" data-cal="prev">יום קודם</button><input type="date" data-cal="date" min="${FIRST}" max="${LAST}" aria-label="יום הקנייה" /><button type="button" class="btn-ghost" data-cal="next">יום הבא</button><button type="button" class="btn-ghost" data-cal="today">היום</button></div></div>
        <div role="status"><p class="cal-say" data-cal="say"></p><p class="sub" data-cal="sub"></p></div><div class="cal-bars" data-cal="bars" aria-hidden="true"></div><div class="cal-facts" data-cal="facts"></div><ul class="cal-list cal-soon" data-cal="soon"></ul></section>
      <section class="card" aria-labelledby="calAll"><div class="card-head"><h2 id="calAll">ימי מסחר ואירועים</h2><div class="cal-pick"><button type="button" class="inv-chip" data-cal="only">רק שבועות קצרים</button>
        <div class="seg" role="group" aria-label="תצוגה"><button type="button" data-mode="weeks">שבועות</button><button type="button" data-mode="year">שנה</button></div></div></div>
        <div class="inv-chips" role="group" aria-label="אילו אירועים להציג">${Object.entries(KINDS).map(([k, t]) => `<button type="button" class="inv-chip" data-off="${k}">${dot(k)}${t}</button>`).join('')}</div><div data-cal="all"></div>
        <p class="sub">השעות לפי שעון ישראל. התאריכים נאספו ב־23.12.2026 עד סוף 2027, ועשויים להשתנות. "לא סופי": נמצא רק באתרים שאינם רשמיים. לחוק ה־Clarity אין כרגע מועד הצבעה.
        לבדיקה: <a href="https://www.nyse.com/markets/hours-calendars" target="_blank" rel="noopener">NYSE</a>, <a href="https://www.bls.gov/schedule/2027/home.htm" target="_blank" rel="noopener">BLS</a>, <a href="https://www.bea.gov/news/schedule" target="_blank" rel="noopener">BEA</a>, <a href="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" target="_blank" rel="noopener">הפד</a>.</p></section>`;
    $('date').addEventListener('change', e => go(e.target.value));
    if (heard) return;
    heard = true;
    root.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || isLite()) return;
      const { cal, mode, off, day: d } = b.dataset;
      if (cal === 'prev') go(plus(day, -1)); else if (cal === 'next') go(plus(day, 1)); else if (cal === 'today') go(today);
      else if (cal === 'only') { st.only = !st.only; keep(); drawAll(); }
      else if (mode) { st.mode = mode; keep(); drawAll(); }
      else if (off) { st.off = st.off.includes(off) ? st.off.filter(k => k !== off) : [...st.off, off]; keep(); drawDay(); drawAll(); }
      else if (d) { root.querySelector('[data-day][aria-pressed="true"]')?.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-pressed', 'true'); picked = d; $('detail').innerHTML = detail(); }
    });
  }
  return {
    render() {
      const now = fit(localDay());   // the page may have stayed open since yesterday
      root.classList.toggle('lean', isLite());
      if (isLite()) { root.innerHTML = leanCalendar(now); drawn = false; return; }
      if (!drawn) { build(); drawn = true; }
      if (now !== today) { if (day === today) day = now; if (picked === today) picked = now; today = now; }
      drawDay(); drawAll();
    },
  };
}

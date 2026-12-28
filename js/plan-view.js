// The screen "תכנון תיק": the sectors of a plan with their targets on one side, the papers of the chosen sector on the other. Every
// change is kept at once (store.portfolioPlans), and each is one step of an undo of this screen's own. The sums come from
// portfolio-plan.js, and what is really held from the log. The card "תוכנית מול ביצוע" of the holdings screen is drawn here too.
import * as P from './portfolio-plan.js';
import { icon } from './icons.js';
import { ask } from './ask.js';
import { morph } from './morph.js';
import { bindPop } from './pop.js';
import { bindMenu, openMenu } from './more-menu.js';
import { openSheet } from './sheet.js';
import { attachTicker } from './ticker.js';
import { signOf, tagOf, pickSign, NOWHERE } from './sector-picker.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const one = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 1 }), two = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 2 }), whole = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const DASH = '–', LOOSE = 'loose';
const pct = (v, f = one) => (v === null || v === undefined ? DASH : `<bdi dir="ltr">${v < 0 && f.format(-v) !== '0' ? '−' : ''}${f.format(Math.abs(v))}%</bdi>`);
const ils = minor => (minor === null || minor === undefined ? DASH : `<bdi dir="ltr">${minor < 0 ? '−' : ''}₪${whole.format(Math.abs(Math.round(minor / 100)))}</bdi>`);
const usd = minor => `<bdi dir="ltr">${minor < 0 ? '−' : ''}$${two.format(Math.abs(minor / 100))}</bdi>`;
const many = (n, single, more) => (n === 1 ? single : n + ' ' + more);
/** What is missing for the weights, in words. */
export function missingText({ prices, rate, empty }) {
  return [prices?.length ? `חסר מחיר ל־${prices.map(s => `<bdi dir="ltr">${esc(s)}</bdi>`).join(', ')}` : '', rate ? 'חסר שער דולר' : '', empty ? 'אין עדיין שווי לתיק' : ''].filter(Boolean).join(' · ');
}
// "חסר" and "עודף" say where things stand; they are not an instruction to buy or to sell.
const gapWord = (status, gap, show) => (status === 'none' ? 'בלי יעד' : status === 'unknown' ? 'לא ידוע' : status === 'ok' ? 'לפי התוכנית' : `${status === 'short' ? 'חסר' : 'עודף'} ${show(Math.abs(gap))}`);
// What is above the target by more than allowed is a darker shade of the same colour.
const meter = (weight, target, most, colour, over) => `<span class="plan-meter${over ? ' is-over' : ''}" style="--sec: var(--c${colour})${over ? `; --upto: ${((target || 0) / weight * 100).toFixed(1)}%` : ''}" aria-hidden="true"><i style="width:${weight > 0 ? Math.min(100, weight / most * 100) : 0}%"></i><b style="inset-inline-start:${Math.min(100, (target ?? 0) / most * 100)}%"${target === null ? ' hidden' : ''}></b></span>`;
const longest = r => Math.max(1, ...[...r.sectors, r.loose].flatMap(s => [s.weight || 0, s.targetPct || 0]));

/** ctx: getStore, setStore, persist · compute() → the engine's result · papers() → what the ticker suggests from · money(agorot) in the currency of the
 *  holdings screen · changed(): something outside this screen should be drawn again · undone(): the state of the undo button changed. */
export function createPlanView({ getStore, setStore, persist, compute, papers, money, changed = () => {}, undone = () => {} }) {
  const raw = () => getStore().portfolioPlans, state = () => P.normalize(raw()), history = [];
  let rulesPop = null, shown = null, chosen = null, creating = false, unit = {}, built = false, drag = null;
  const planNow = (s = state()) => s.plans.find(p => p.id === shown) || P.activePlan(s);
  function save(next) {
    if (P.isNewer(raw())) return;
    history.push({ was: raw(), shown, chosen });
    if (history.length > 50) history.shift();
    setStore({ ...getStore(), portfolioPlans: next });
    persist();
    undone();
  }
  /** Changes the plan on show. A change that changes nothing is not a step. */
  function change(make) {
    const s = state(), plan = planNow(s), next = plan && make(plan);
    if (!next || next === plan) return false;
    save(P.changePlan(s, plan.id, () => next));
    render();
    return true;
  }
  function undo() {
    const step = history.pop();
    if (!step) return;
    setStore({ ...getStore(), portfolioPlans: step.was });
    ({ shown, chosen } = step); creating = false;
    persist(); undone(); render();
  }

  // ── Drawing ──
  // Drawn over what is there, so that what is under the pointer or being typed in stays the same thing. A field shows what is kept.
  function put(box, html) {
    const at = document.activeElement, key = box.contains(at) ? at.dataset.k : null;
    morph(box, html);
    for (const el of box.querySelectorAll('input, select, textarea')) {
      if (el === document.activeElement) continue;
      if (el.tagName === 'SELECT') el.value = el.dataset.value ?? el.value; else if (el.tagName === 'TEXTAREA') el.value = el.defaultValue; else if (el.type === 'checkbox') el.checked = el.defaultChecked; else el.value = el.defaultValue;
    }
    // The rows may have changed places: the focus follows its own control, not its place.
    if (key && (!document.contains(at) || at.dataset.k !== key)) box.querySelector(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
  const say = text => { const n = $('planSay'); if (n) n.textContent = text; };
  function drawTools(s, plan) {
    $('planPickBox').hidden = $('planMore').hidden = !plan || creating;
    if (!plan) return;
    $('planPick').innerHTML = s.plans.map(p => `<option value="${esc(p.id)}"${p.id === plan.id ? ' selected' : ''}>${esc(p.name)}${p.id === s.activeId && s.plans.length > 1 ? ' (פעילה)' : ''}</option>`).join('');
    $('planMenu').querySelector('[data-plan="active"]').hidden = plan.id === s.activeId;
  }
  function render() {
    if ($('planPanel').hidden) return;
    const box = $('planBody'), s = state(), plan = planNow(s);
    drawTools(s, plan);
    if (P.isNewer(raw())) { built = false; box.innerHTML = '<section class="card empty-card"><h2>התוכנית נשמרה בגרסה חדשה יותר של האתר</h2><p class="sub">כדי לא לפגוע בה, היא לא מוצגת ולא משתנה כאן.</p></section>'; return; }
    if (!plan || creating) { built = false; box.innerHTML = start(!!plan); return; }
    if (!built) build(box);
    const r = P.compare(plan, compute());
    if (!(chosen === LOOSE && r.loose.papers.length) && !plan.sectors.some(x => x.id === chosen)) chosen = plan.sectors[0].id;
    put($('planSum'), sumLine(s, plan, r));
    put($('planRows'), rows(plan, r));
    put($('planHead'), detailHead(r));
    put($('planPapers'), detail(plan, r));
    const cash = chosen === P.CASH, sector = plan.sectors.find(x => x.id === chosen);
    $('planAddBox').hidden = !sector || cash;
    put($('planNoteBox'), sector ? `<label>הערה על הסקטור<textarea data-k="note" data-f="note" data-s="${esc(chosen)}" rows="2" maxlength="600" placeholder="למה הוא בתיק, ומה ישנה את דעתי">${esc(sector.note)}</textarea></label>` : '<p class="sub">מניה בלי סקטור נספרת בתיק, אבל לא מול שום יעד.</p>');
    drawRules(plan, r);
  }
  const start = again => `<section class="card empty-card plan-start"><h2>${again ? 'תוכנית חדשה' : 'איך להתחיל?'}</h2><p class="sub">מחלקים את התיק לסקטורים, קובעים לכל אחד יעד, ורואים מול מה שיש בפועל. הכול ניתן לשינוי אחר כך.</p>
    <div class="plan-ways"><button type="button" data-start="now">${icon('briefcase')}<b>מהאחזקות שלי היום</b><small>הסקטורים שכתובים בהגדרות הניירות, עם המשקל שלהם היום כיעד</small></button>
    <button type="button" data-start="template">${icon('layers')}<b>מתבנית סקטורים</b><small>תשעה סקטורים עם שם ואייקון, בלי יעדים</small></button>
    <button type="button" data-start="empty">${icon('plus')}<b>מאפס</b><small>רק מזומן, ומוסיפים לבד</small></button></div>${again ? '<div class="form-actions"><button type="button" class="btn-ghost is-strong" data-start="back">חזרה לתוכנית</button></div>' : ''}</section>`;
  // The parts that are drawn again one by one; the field that adds a paper is never drawn again, because it has a list of its own.
  function build(box) {
    built = true;
    box.innerHTML = `<section class="card plan-sum" id="planSum" aria-label="סך היעדים"></section>
      <div class="plan-grid"><section class="card plan-list" aria-label="סקטורים"><div class="plan-rows" id="planRows" data-fill></div><div class="plan-foot"><button type="button" class="btn-ghost is-strong" data-do="add">${icon('plus')} סקטור</button><span class="note live-line" id="planSay" role="status"></span></div></section>
      <section class="card plan-side" aria-label="המניות בסקטור"><div class="plan-head" id="planHead"></div><div class="plan-papers" id="planPapers"></div>
        <div class="plan-foot" id="planAddBox"><label class="plan-add">${icon('plus')}<input id="planAdd" type="text" maxlength="40" placeholder="הוספת מניה: סימול או שם" aria-label="הוספת מניה לסקטור" /></label></div><div id="planNoteBox" class="plan-note"></div></section></div>
      <button type="button" class="acct plan-rules" id="planRules" aria-expanded="false"><i>${icon('sliders-horizontal')}</i><span id="planRulesSum"></span><i class="chev">${icon('chevron-down')}</i></button><div class="acct-pop plan-pop" id="planRulesPop" popover="manual" aria-label="כללים ותקרות"></div>`;
    rulesPop = bindPop($('planRules'), $('planRulesPop'), { wide: 720 });
    const input = $('planAdd'), field = attachTicker(input, { data: papers, bad: () => say('לא נמצא סימול כזה. סימול הוא אותיות באנגלית ומספרים.'), pick(p) {
      if (!p.symbol) return;
      const was = planNow().papers.find(x => x.symbol === p.symbol), from = was && P.sectorOfPaper(planNow(), p.symbol), here = chosen;
      input.value = ''; field.set('');
      if (from?.id === here) { say(`${p.symbol} כבר נמצאת בסקטור הזה.`); return; }
      change(plan => P.assign(plan, p, here));
      say(from ? `${p.symbol} עברה לכאן מ"${from.name}".` : '');
    } });
  }

  function sumLine(s, plan, r) {
    const { sum, left } = r, over = left < 0, most = Math.max(100, sum || 0), missing = missingText(r), can = left > 0 && plan.sectors.some(x => !x.locked);
    const words = sum === null ? 'סך היעדים לא ידוע' : `הוקצה <b>${pct(sum, two)}</b>`, rest = sum === null ? 'יש יעד בשקלים' : left === 0 ? 'הכול הוקצה' : over ? `<b>${pct(-left, two)}</b> יותר מדי` : `נשאר <b>${pct(left, two)}</b>${r.total ? ` · ${ils(left * r.total / 100)}` : ''}`;
    return `<div class="plan-sums"><strong>${words}</strong><span class="${left ? 'is-warn' : ''}">${left ? icon('circle-alert') : icon('check')}<span>${rest}</span></span></div>
      <div class="plan-bar" aria-hidden="true">${r.sectors.map(x => `<i style="--sec: var(--c${x.color}); width:${sum === null ? 0 : (x.targetPct || 0) / most * 100}%" title="${esc(x.name)}"></i>`).join('')}<b style="inset-inline-start:${100 / most * 100}%"${over ? '' : ' hidden'}></b></div>
      <span class="plan-state">${missing ? `<span class="is-warn">${missing}</span>` : plan.id === s.activeId ? `<span>שווי התיק ${ils(r.total)}</span>` : '<span>טיוטה. מסכים אחרים משתמשים בתוכנית הפעילה</span>'}</span>
      <button type="button" class="btn-ghost is-strong" data-do="share" title="מחלק את מה שנשאר בין הסקטורים שאינם נעולים, לפי היחס ביניהם"${can ? '' : ' disabled'}>חלק את היתרה</button>`;
  }
  const field = (v, attrs, hint = '') => `<input type="number" min="0" step="any" inputmode="decimal" value="${v ?? ''}" placeholder="${hint}" ${attrs} />`;
  function rows(plan, r) {
    const most = longest(r), by = s => s.target?.by || unit[s.id] || 'pct';
    const line = s => {
      const id = esc(s.id), n = esc(s.name), u = by(s), stuck = !!s.target && !r.total;
      return `<div class="plan-row${s.id === chosen ? ' is-on' : ''}" data-row="${id}" role="listitem"><button type="button" class="plan-grip" data-k="g:${id}" data-grip="${id}" aria-label="הזזת ${n}: חצים למעלה ולמטה" title="גרירה, או חצים במקלדת">${icon('grip-vertical')}</button>
        <button type="button" class="plan-sign" data-k="i:${id}" data-do="sign" data-s="${id}" aria-label="אייקון וצבע של ${n}" title="אייקון וצבע">${signOf(s)}</button>
        <input class="plan-name" data-k="n:${id}" data-f="name" data-s="${id}" type="text" maxlength="40" value="${n}" aria-label="שם הסקטור" />
        <span class="plan-target">${field(s.target?.value, `data-k="t:${id}" data-f="target" data-s="${id}" aria-label="יעד של ${n}"`, '–')}<button type="button" data-k="u:${id}" data-do="unit" data-s="${id}" title="${stuck ? 'אפשר להמיר רק כששווי התיק ידוע' : u === 'pct' ? 'מעבר לשקלים' : 'מעבר לאחוזים'}" aria-label="היחידה של היעד: ${u === 'pct' ? 'אחוזים' : 'שקלים'}"${stuck ? ' disabled' : ''}>${u === 'pct' ? '%' : '₪'}</button></span>
        <span class="plan-other">${!s.target ? '' : u === 'pct' ? ils(s.targetIls) : pct(s.targetPct, two)}</span>
        <span class="plan-now">${meter(s.weight, s.targetPct, most, s.color, s.status === 'over')}<b>${pct(s.weight)}</b></span>
        <span class="plan-gap" data-status="${s.negative ? 'over' : s.status}">${s.negative ? 'מזומן שלילי' : gapWord(s.status, s.gapPct, pct)}</span>
        <button type="button" class="icon-btn mini plan-lock" data-k="l:${id}" data-do="lock" data-s="${id}" aria-pressed="${s.locked}" title="${s.locked ? 'היעד נעול: חלוקת היתרה לא תשנה אותו' : 'נעילת היעד'}" aria-label="נעילת היעד של ${n}">${icon(s.locked ? 'lock' : 'lock-open')}</button>
        <button type="button" class="icon-btn mini" data-k="m:${id}" data-do="menu" data-s="${id}" aria-haspopup="true" aria-label="פעולות על ${n}" title="פעולות">${icon('ellipsis-vertical')}</button></div>`;
    };
    const l = r.loose, loose = `<div class="plan-row is-loose${chosen === LOOSE ? ' is-on' : ''}" data-row="${LOOSE}" role="listitem"${l.papers.length ? '' : ' hidden'}><i></i><span class="plan-sign">${signOf(NOWHERE)}</span><button type="button" class="link-btn" data-k="loose" data-do="loose">לא משויך (${l.papers.length})</button><i></i><i></i><span class="plan-now">${meter(l.weight, null, most, NOWHERE.color)}<b>${pct(l.weight)}</b></span><span class="plan-gap" data-status="${l.held ? 'over' : 'none'}">${l.held ? 'צריך שיוך' : ''}</span><i></i><i></i></div>`;
    return `<div class="plan-row is-top" aria-hidden="true"><i></i><i></i><span>סקטור</span><span>יעד</span><span>${r.sectors.some(s => s.target && by(s) === 'ils') ? 'שווה ערך' : 'יעד בשקלים'}</span><span>בפועל, והקו הוא היעד</span><span>הפער</span><i></i><i></i></div>${r.sectors.map(line).join('')}${loose}`;
  }
  function detailHead(r) {
    const s = r.sectors.find(x => x.id === chosen), x = s || { ...NOWHERE, ...r.loose, targetPct: null };
    const warn = s?.papersOver ? `יעדי המניות מגיעים ל־${pct(s.papersPct, two)}, יותר מיעד הסקטור` : x.missing?.length ? missingText({ prices: x.missing.filter(m => r.prices.includes(m)), rate: r.rate }) : s?.negative ? 'המזומן שלילי: אולי חסרה הפקדה או המרת מט״ח' : '';
    return `${signOf(x)}<div><h2><bdi>${esc(x.name)}</bdi></h2><p class="${warn ? 'is-warn' : ''}">${warn || `בפועל ${pct(x.weight)} · ${ils(x.value)}${s?.target ? ` · יעד ${pct(s.targetPct, two)}` : ''}${s && !s.cash && s.papersPct ? ` · יעדי המניות ${pct(s.papersPct, two)}` : ''}`}</p></div>`;
  }
  // A paper: what was left empty shows the plan's own size in grey.
  function detail(plan, r) {
    if (chosen === P.CASH) { const c = compute().cash; return `<dl class="plan-cash"><div><dt>בשקלים</dt><dd>${ils(c.ILS)}</dd></div><div><dt>בדולרים</dt><dd>${usd(c.USD)}</dd></div></dl><p class="sub">המזומן מחושב מכל הפעולות ביומן, ולכן אין בו מניות.</p>`; }
    const loose = chosen === LOOSE, list = loose ? r.loose.papers : r.sectors.find(s => s.id === chosen).papers;
    if (!list.length) return '<p class="plan-none">אין עדיין מניות בסקטור הזה. אפשר להוסיף גם מניה שעוד לא קנית.</p>';
    const size = (p, k, label) => `<td data-col="${k}">${field(p.own[k], `data-k="${k}:${esc(p.symbol)}" data-f="${k}" data-p="${esc(p.symbol)}" max="100" aria-label="${label} של ${esc(p.symbol)}, באחוזים מהתיק"${p.own[k] === null && k !== 'target' && plan.defaults[k] !== null ? ' title="ברירת המחדל של התוכנית"' : ''}${p.planned ? '' : ' disabled'}`, k === 'target' ? '–' : plan.defaults[k] ?? '–')}</td>`;
    const states = p => (p.held ? `<span class="plan-held">${icon('check')}${P.HELD}</span>` : `<select data-k="state:${esc(p.symbol)}" data-f="state" data-p="${esc(p.symbol)}" data-value="${p.state}" aria-label="מצב של ${esc(p.symbol)}">${Object.entries(P.STATES).map(([k, l]) => `<option value="${k}"${k === p.state ? ' selected' : ''}>${l}</option>`).join('')}</select>`);
    const row = p => { const s = esc(p.symbol); return `<tr data-paper="${s}"><td data-col="grip"><button type="button" class="plan-grip" data-k="pg:${s}" data-pgrip="${s}" aria-label="העברת ${s} לסקטור אחר" title="גרירה לסקטור אחר, או לחיצה לבחירה">${icon('grip-vertical')}</button></td><td data-col="symbol"><b dir="ltr">${s}</b><small class="cell-note">${esc(p.name)}</small></td><td data-col="state">${states(p)}</td>
      <td class="num${p.overCap ? ' is-warn' : ''}" data-col="now" title="${p.overCap ? 'מעל התקרה' : ''}">${p.held ? pct(p.weight) : DASH}</td>${size(p, 'entry', 'גודל כניסה')}${size(p, 'target', 'משקל יעד')}${size(p, 'cap', 'תקרה')}
      <td data-col="note">${loose ? toSector(plan, p) : `<input type="text" maxlength="600" data-k="pn:${s}" data-f="note" data-p="${s}" value="${esc(p.note)}" placeholder="הערה" aria-label="הערה על ${s}" title="${esc(p.note)}" />`}</td><td data-col="menu"><button type="button" class="icon-btn mini" data-k="pm:${s}" data-do="pmenu" data-p="${s}" aria-haspopup="true" aria-label="פעולות על ${s}" title="פעולות">${icon('ellipsis-vertical')}</button></td></tr>`; };
    return `<table class="table"><thead><tr><th data-col="grip"></th><th data-col="symbol">מניה</th><th data-col="state">מצב</th><th data-col="now">בפועל</th><th data-col="entry">כניסה %</th><th data-col="target">יעד %</th><th data-col="cap">תקרה %</th><th data-col="note">${loose ? 'שיוך' : 'הערה'}</th><th data-col="menu"></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>`;
  }
  const options = plan => plan.sectors.filter(s => s.id !== P.CASH).map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
  const toSector = (plan, p) => `<select class="plan-to" data-k="to:${esc(p.symbol)}" data-to="${esc(p.symbol)}" data-value="" aria-label="שיוך ${esc(p.symbol)} לסקטור"><option value="">שיוך לסקטור…</option>${options(plan)}</select>`;

  // ── Rules: sizes for the whole plan, and caps shared by a few sectors ──
  function drawRules(plan, r) {
    const d = plan.defaults, over = r.caps.filter(c => c.over || c.targetOver), set = v => (v === null ? 'לא הוגדרה' : pct(v, two)), says = [`כניסה: ${set(d.entry)}`, `תקרה למניה: ${set(d.cap)}`, d.count ? `${r.count} מניות, עד ${d.count}` : 'בלי מספר מרבי', `סטייה מותרת: ${two.format(plan.tolerance)}`, plan.caps.length ? many(plan.caps.length, 'תקרה משותפת אחת', 'תקרות משותפות') : 'בלי תקרות משותפות'];
    put($('planRulesSum'), `<b>כללים</b> <small>${says.join(' · ')}</small> <em class="is-warn"${over.length || r.countOver ? '' : ' hidden'}>${over.length ? `חריגה: ${over.map(c => esc(c.name)).join(', ')}` : 'יותר מניות מהמרבי'}</em>`);
    const rule = (k, label, v, hint) => `<label>${label}${field(v, `data-k="r:${k}" data-rule="${k}"`, hint)}</label>`;
    put($('planRulesPop'), `<div class="plan-rule-row">${rule('entry', 'גודל כניסה (%)', d.entry, '–')}${rule('cap', 'תקרה למניה (%)', d.cap, '–')}${rule('count', 'מספר מניות מרבי', d.count, '–')}${rule('tolerance', 'סטייה מותרת (נקודות אחוז)', plan.tolerance, '2')}</div>
      <h3>תקרות משותפות</h3><p class="sub">סקטורים שתלויים באותו דבר, למשל <bdi>AI</bdi>, ונספרים יחד.</p>
      ${r.caps.map(c => `<div class="plan-cap"><input type="text" maxlength="40" value="${esc(c.name)}" data-k="cn:${esc(c.id)}" data-cap="${esc(c.id)}" data-f="name" aria-label="שם התקרה" /><span class="plan-target">${field(c.limit, `max="100" data-k="cl:${esc(c.id)}" data-cap="${esc(c.id)}" data-f="limit" aria-label="התקרה של ${esc(c.name)}"`, '–')}<span>%</span></span><span class="${c.over || c.targetOver ? 'is-warn' : 'sub'}">בפועל ${pct(c.weight)} · יעדים ${pct(c.target)}</span><button type="button" class="icon-btn mini" data-k="cx:${esc(c.id)}" data-do="uncap" data-cap="${esc(c.id)}" aria-label="מחיקת ${esc(c.name)}" title="מחיקה">${icon('trash-2')}</button>
        <div class="inv-chips">${plan.sectors.filter(s => s.id !== P.CASH).map(s => `<button type="button" class="inv-chip" data-k="cs:${esc(c.id + s.id)}" data-do="capof" data-cap="${esc(c.id)}" data-s="${esc(s.id)}" aria-pressed="${c.sectorIds.includes(s.id)}">${esc(s.name)}</button>`).join('')}</div></div>`).join('')}
      <button type="button" class="btn-ghost" data-k="cadd" data-do="cap">${icon('plus')} תקרה משותפת</button>`);
    rulesPop.place();
  }

  // ── תוכנית מול ביצוע: the active plan beside what is held, in the holdings screen ──
  const opened = new Set();
  function renderCard(calc) {
    const box = $('planCardBody'), plan = P.activePlan(state());
    if (!plan || P.isNewer(raw())) { box.innerHTML = '<p class="plan-none">אין עדיין תוכנית. בתכנון קובעים כמה מהתיק הולך לכל סקטור, וכאן רואים כמה באמת נמצא בו.</p><div class="form-actions plan-go"><button type="button" class="btn-primary" data-plan-go>לתכנון תיק</button></div>'; return; }
    const r = P.compare(plan, calc), most = longest(r), missing = missingText(r), warn = [missing, r.sectors.some(s => s.negative) ? 'המזומן שלילי' : '', ...r.caps.filter(c => c.over).map(c => `"${esc(c.name)}": ${pct(c.weight)}, מעל התקרה של ${pct(c.limit, two)}`), r.countOver ? `${r.count} מניות, והמרבי הוא ${plan.defaults.count}` : ''].filter(Boolean);
    const paper = (p, loose) => `<div class="pvs-paper"><b dir="ltr">${esc(p.symbol)}</b><span class="${p.overCap ? 'is-warn' : ''}">${p.held ? pct(p.weight) : P.STATES[p.state]}</span>${loose ? toSector(plan, p) : `<span>יעד ${pct(p.target, two)}</span><span class="${p.overCap ? 'is-warn' : ''}">תקרה ${pct(p.cap, two)}</span>`}</div>`;
    const line = (s, loose) => `<details class="pvs" data-pvs="${esc(s.id)}"${opened.has(s.id) ? ' open' : ''}${loose && !s.held ? ' hidden' : ''}><summary>${tagOf(s)}${meter(s.weight, s.targetPct, most, s.color, s.status === 'over')}<b>${s.weight === null && s.value !== null ? money(s.value) : pct(s.weight)}</b><span>${s.target && s.targetPct === null ? money(s.targetIls) : pct(s.targetPct)}</span><span class="plan-gap" data-status="${loose || s.negative ? 'over' : s.status}">${loose ? 'צריך שיוך' : `${gapWord(s.status, s.gapPct, pct)}${['short', 'over'].includes(s.status) ? `<small>${money(Math.abs(s.gapIls))}</small>` : ''}`}</span><i class="chev">${icon('chevron-down')}</i></summary>
      <div class="pvs-papers">${s.cash ? `<p class="sub">${ils(calc.cash.ILS)} · ${usd(calc.cash.USD)}</p>` : s.papers.filter(p => !loose || p.held).map(p => paper(p, loose)).join('') || '<p class="sub">אין מניות בסקטור הזה.</p>'}</div></details>`;
    put(box, `<p class="note live-line pvs-warn is-warn"><span>${warn.join(' · ')}</span></p><div class="pvs is-top" aria-hidden="true"><span>סקטור</span><span></span><span>בפועל</span><span>יעד</span><span>הפער</span></div>${r.sectors.map(s => line(s)).join('')}${line({ ...NOWHERE, ...r.loose, id: LOOSE, targetPct: null, status: 'none', gapPct: null }, true)}`);
  }
  /** Puts a held paper in a sector of the active plan, from another screen. The undo of this screen takes it back. */
  // The line of the buy form. picked: the sector chosen there for a paper that has none; it is kept only once the buy is saved.
  const needsSector = symbol => { const plan = P.activePlan(state()); return !!plan && !P.isNewer(raw()) && !P.sectorOfPaper(plan, symbol); };
  function renderBuy(box, buy, picked) {
    const now = P.activePlan(state());
    box.hidden = !buy || !now || P.isNewer(raw());
    if (box.hidden) return;
    const loose = buy.symbol && needsSector(buy.symbol), plan = loose && picked ? P.assign(now, { symbol: buy.symbol, market: buy.market }, picked) : now, r = P.afterBuy(plan, compute(), buy), parts = [], warn = [];
    const room = (left, what) => (left < -0.005 ? warn : parts).push(left < -0.005 ? `${pct(-left)} מעל ${what}` : `נשאר ${pct(left)} עד ${what}`);
    if (r?.missing) warn.push(missingText(r.missing));
    else if (r) {
      if (r.sector) { parts.push(`אחרי הקנייה ${pct(r.weight)}`); if (r.targetLeft !== null) room(r.targetLeft, 'היעד'); for (const c of r.caps) warn.push(`"${esc(c.name)}" ${pct(c.weight)}, מעל ${pct(c.limit, two)}`); }
      if (r.capLeft !== null) room(r.capLeft, 'תקרת המניה');
      if (r.countOver) warn.push(`${r.count} מניות, והמרבי הוא ${plan.defaults.count}`);
    }
    put(box, `<span${r?.sector && !loose ? '' : ' hidden'}>${tagOf(r?.sector || NOWHERE)}</span><select class="plan-to" data-k="buyto" data-buy-to data-value="${esc(picked || '')}" aria-label="שיוך המניה לסקטור"${loose && r ? '' : ' hidden'}><option value="">שיוך לסקטור…</option>${options(now)}</select><span>${parts.join(' · ')}</span><span class="is-warn"${warn.length ? '' : ' hidden'}>${warn.join(' · ')}</span>`);
  }
  /** For the position calculator: the room left up to the cap of a paper of the plan (portfolio-plan.js capRoom), or null. */
  const roomFor = symbol => (P.isNewer(raw()) ? null : P.capRoom(P.activePlan(state()), compute(), symbol));
  function assignActive(symbol, to, paper = heldPaper(symbol)) {
    const s = state(), plan = P.activePlan(s), next = plan && P.assign(plan, paper, to);
    if (!next || next === plan) return;
    save(P.changePlan(s, plan.id, () => next));
    changed();
  }

  // ── Actions ──
  async function dropSector(id) {
    const plan = planNow(), s = plan.sectors.find(x => x.id === id), inside = plan.papers.filter(p => p.sectorId === id).length, others = plan.sectors.filter(x => x.id !== id && x.id !== P.CASH);
    const go = to => { change(p => P.removeSector(p, id, to)); say(`"${s.name}" נמחק. אפשר לבטל בכפתור הביטול.`); };
    if (!inside) { go(null); return; }
    const sheet = openSheet({ title: `מחיקת "${s.name}"`, sub: `${inside === 1 ? 'יש בו מניה אחת' : `יש בו ${inside} מניות`}. לאן להעביר?`, html: `<form><div class="fields"><label class="is-wide">המניות יעברו אל<select name="to"><option value="">להשאיר לא משויך</option>${others.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label></div><div class="form-actions"><button type="submit" class="btn-primary is-danger">מחיקת הסקטור</button><button type="button" class="btn-ghost" data-no>ביטול</button></div></form>` });
    sheet.el.classList.add('is-small');
    sheet.body.querySelector('[data-no]').addEventListener('click', sheet.close);
    sheet.body.querySelector('form').addEventListener('submit', e => { e.preventDefault(); sheet.close(); go(e.target.elements.to.value || null); });
  }
  const moveBy = (id, step) => { change(p => P.moveSector(p, id, p.sectors.findIndex(s => s.id === id) + step)); $('planRows').querySelector(`[data-grip="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); };
  const item = (pick, name, text) => `<button type="button" data-pick="${esc(pick)}">${icon(name)} ${text}</button>`;
  function sectorMenu(button, id) {
    const at = planNow().sectors.findIndex(s => s.id === id), last = planNow().sectors.length - 1, cash = id === P.CASH;
    openMenu(button, `${at > 0 ? item('up', 'chevron-up', 'הזזה למעלה') : ''}${at < last ? item('down', 'chevron-down', 'הזזה למטה') : ''}${item('sign', 'pencil', 'אייקון וצבע')}${cash ? '' : `${item('copy', 'copy', 'שכפול')}<hr />${item('drop', 'trash-2', 'מחיקה')}`}`, k => ({ up: () => moveBy(id, -1), down: () => moveBy(id, 1), sign: () => sign(id), copy: () => change(p => { const c = P.copySector(p, id); chosen = c.id; return c.plan; }), drop: () => dropSector(id) })[k]());
  }
  function paperMenu(button, symbol) {
    const plan = planNow(), p = plan.papers.find(x => x.symbol === symbol), here = p?.sectorId ?? null;
    openMenu(button, `<small>העברה אל</small>${plan.sectors.filter(s => s.id !== P.CASH && s.id !== here).map(s => `<button type="button" data-pick="to:${esc(s.id)}">${signOf(s)} <bdi>${esc(s.name)}</bdi></button>`).join('')}${here ? item('to:', 'shapes', 'לא משויך') : ''}${p ? `<hr />${item('drop', 'trash-2', 'הסרה מהתוכנית')}` : ''}`, k => (k === 'drop' ? change(x => P.removePaper(x, symbol)) : move(symbol, k.slice(3) || null)));
  }
  const heldPaper = symbol => compute().holdings.find(h => h.symbol === symbol) || { symbol };
  const move = (symbol, to) => change(p => P.assign(p, heldPaper(symbol), to));
  const sign = id => pickSign({ get: () => planNow().sectors.find(s => s.id === id), set: patch => change(p => P.patchSector(p, id, patch)) });
  function rename(text, title, done) {
    const sheet = openSheet({ title, html: `<form><div class="fields"><label class="is-wide">שם<input name="name" type="text" maxlength="40" required value="${esc(text)}" /></label></div><div class="form-actions"><button type="submit" class="btn-primary">שמירה</button></div></form>` });
    sheet.el.classList.add('is-small');
    const f = sheet.body.querySelector('form'); f.elements.name.select();
    f.addEventListener('submit', e => { e.preventDefault(); const name = f.elements.name.value.trim(); if (!name) return; sheet.close(); done(name); });
  }
  const PLANS = {
    active: plan => { save({ ...state(), activeId: plan.id }); render(); },
    add: () => { creating = true; render(); },
    copy: plan => { const c = P.copyPlan(state(), plan.id); save(c.state); shown = c.id; render(); },
    name: plan => rename(plan.name, 'שם התוכנית', name => change(p => ({ ...p, name }))),
    async drop(plan) {
      if (!await ask(`למחוק את התוכנית "${plan.name}"? האחזקות והיומן לא משתנים, ואפשר לבטל בכפתור הביטול.`, { yes: 'מחיקה', danger: true })) return;
      save(P.removePlan(state(), plan.id)); shown = null; render();
    },
  };
  // For a second plan, the sector a paper has in the active one comes before the one written on the paper.
  const heldNow = () => { const c = compute(), p = P.activePlan(state()); return { ...c, holdings: c.holdings.map(h => ({ ...h, sector: P.sectorOfPaper(p, h.symbol)?.name || h.sector })) }; };
  function begin(how) {
    creating = false;
    if (how !== 'back') {
      const s = state(), name = s.plans.length ? `תוכנית ${s.plans.length + 1}` : 'התוכנית שלי', plan = how === 'now' ? P.planFromHoldings(heldNow(), name) : how === 'template' ? P.templatePlan(name) : P.emptyPlan(name);
      save(P.addPlan(s, plan)); shown = plan.id; chosen = null;
    }
    render();
  }
  const DO = {
    add() { let id; change(p => { const made = P.addSector(p); id = chosen = made.id; return made.plan; }); $('planRows').querySelector(`[data-k="n:${CSS.escape(id)}"]`).select(); },
    share() { change(p => P.distribute(p, P.basis(compute()).total)); },
    sign: b => sign(b.dataset.s), menu: b => sectorMenu(b, b.dataset.s), pmenu: b => paperMenu(b, b.dataset.p), loose() { chosen = LOOSE; render(); },
    lock: b => change(p => P.patchSector(p, b.dataset.s, { locked: !p.sectors.find(s => s.id === b.dataset.s).locked })),
    unit(b) {
      const id = b.dataset.s, s = P.compare(planNow(), compute()).sectors.find(x => x.id === id), to = (s.target?.by || unit[id] || 'pct') === 'pct' ? 'ils' : 'pct';
      unit = { ...unit, [id]: to };
      if (s.target) change(p => P.patchSector(p, id, { target: { by: to, value: to === 'ils' ? Math.round(s.targetIls / 100) : Math.round(s.targetPct * 100) / 100 } })); else render();
    },
    cap() { const id = P.newId('c'); change(p => ({ ...p, caps: [...p.caps, { id, name: 'תקרה משותפת', limit: null, sectorIds: [] }] })); $('planRulesPop').querySelector(`[data-k="cn:${id}"]`).select(); },
    uncap: b => change(p => ({ ...p, caps: p.caps.filter(c => c.id !== b.dataset.cap) })),
    capof: b => change(p => ({ ...p, caps: p.caps.map(c => (c.id !== b.dataset.cap ? c : { ...c, sectorIds: c.sectorIds.includes(b.dataset.s) ? c.sectorIds.filter(x => x !== b.dataset.s) : [...c.sectorIds, b.dataset.s] })) })),
  };
  // A number that cannot be taken goes back to what was kept, with a word about why.
  function numberOf(el, max) {
    if (el.value.trim() === '' && !el.validity.badInput) return { v: null };
    const v = Number(el.value);
    if (!el.validity.badInput && Number.isFinite(v) && v >= 0 && v <= max) { say(''); return { v }; }
    el.value = el.defaultValue; say(max === 100 ? 'אחוז הוא מספר בין 0 ל־100.' : 'צריך מספר חיובי.');
    return null;
  }
  function onChange(e) {
    const el = e.target, { f, s, p, cap, rule, to } = el.dataset;
    if (to !== undefined) { if (el.value) move(to, el.value); return; }
    if (rule) { const n = numberOf(el, rule === 'count' ? 1000 : 100); if (n) change(x => (rule === 'tolerance' ? { ...x, tolerance: n.v } : { ...x, defaults: { ...x.defaults, [rule]: n.v } })); return; }
    if (cap) { const n = f === 'limit' ? numberOf(el, 100) : { v: el.value }; if (n) change(x => ({ ...x, caps: x.caps.map(c => (c.id === cap ? { ...c, [f]: n.v } : c)) })); return; }
    if (p) { const n = ['entry', 'target', 'cap'].includes(f) ? numberOf(el, 100) : { v: el.value }; if (n) change(x => P.patchPaper(x, p, { [f]: n.v })); return; }
    if (!s) return;
    if (f === 'name' && !el.value.trim()) { el.value = el.defaultValue; return; }
    if (f === 'target') { const by = planNow().sectors.find(x => x.id === s).target?.by || unit[s] || 'pct', n = numberOf(el, by === 'pct' ? 100 : 1e12); if (n) { unit[s] = by; change(x => P.patchSector(x, s, { target: n.v === null ? null : { by, value: n.v } })); } } else change(x => P.patchSector(x, s, { [f]: el.value }));
  }
  function choose(id) { if (id && id !== chosen) { chosen = id; say(''); render(); } }

  // Dragging by the grip: a sector to another place, a paper onto a sector. Nothing moves until it is let go; the place it goes to is marked.
  const rowAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('#planRows [data-row]')?.dataset.row;
  function markDrag(over) {
    drag.over = over;
    for (const el of $('planRows').children) el.classList.toggle('is-into', !!drag.paper && el.dataset.row === over), el.classList.toggle('is-held', el.dataset.row === drag.sector);
    const ids = planNow().sectors.map(s => s.id), down = ids.indexOf(over) > ids.indexOf(drag.sector);
    for (const el of $('planRows').children) { const here = !!drag.sector && el.dataset.row === over && over !== drag.sector; el.classList.toggle('is-before', here && !down); el.classList.toggle('is-after', here && down); }
  }
  function endDrag(keep) {
    if (!drag) return;
    const { sector, paper, over, moved } = drag;
    for (const el of $('planRows').children) el.classList.remove('is-into', 'is-held', 'is-before', 'is-after');
    drag = null;
    $('planBody').classList.remove('is-dragging');
    if (!keep || !moved || !over) return;
    if (paper) { if (over !== P.CASH) move(paper, over === LOOSE ? null : over); } else if (over !== LOOSE && over !== sector) { chosen = sector; change(p => P.moveSector(p, sector, p.sectors.findIndex(s => s.id === over))); }
  }

  function bind() {
    const box = $('planBody'), card = $('planCardBody');
    card.addEventListener('toggle', e => { const id = e.target.dataset?.pvs; if (id) opened[e.target.open ? 'add' : 'delete'](id); }, true);
    card.addEventListener('change', e => { if (e.target.dataset.to && e.target.value) assignActive(e.target.dataset.to, e.target.value); });
    bindMenu($('planMore'), $('planMenu'));
    $('planMenu').addEventListener('click', e => { const b = e.target.closest('[data-plan]'); if (b) PLANS[b.dataset.plan](planNow()); });
    $('planPick').addEventListener('change', e => { shown = e.target.value; chosen = null; render(); });
    box.addEventListener('change', onChange);
    box.addEventListener('click', e => {
      const go = e.target.closest('[data-start]'), b = e.target.closest('[data-do]');
      if (go) begin(go.dataset.start); else if (b) DO[b.dataset.do](b); else if (e.target.closest('[data-pgrip]') && !drag) { const g = e.target.closest('[data-pgrip]'); if (!g.dataset.dragged) paperMenu(g, g.dataset.pgrip); delete g.dataset.dragged; } else choose(e.target.closest('[data-row]')?.dataset.row);
    });
    box.addEventListener('focusin', e => choose(e.target.closest('[data-row]')?.dataset.row));
    box.addEventListener('keydown', e => {
      const g = e.target.closest('[data-grip]'), step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (g && step) { e.preventDefault(); moveBy(g.dataset.grip, step); } else if (e.key === 'Enter' && e.target.matches('input:not(#planAdd)')) { e.preventDefault(); e.target.blur(); e.target.focus({ preventScroll: true }); }
    });
    box.addEventListener('pointerdown', e => {
      const g = e.target.closest('[data-grip], [data-pgrip]');
      if (!g || e.button) return;
      drag = { sector: g.dataset.grip, paper: g.dataset.pgrip, y: e.clientY, x: e.clientX, moved: false, grip: g, over: null };
      g.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', e => {
      if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5)) return;
      if (!drag.moved) { drag.moved = true; if (drag.paper) drag.grip.dataset.dragged = '1'; box.classList.add('is-dragging'); }
      markDrag(rowAt(e) || null);
    });
    box.addEventListener('pointerup', () => endDrag(true));
    box.addEventListener('pointercancel', () => endDrag(false));
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ' && !$('portfolioView').hidden && !$('planPanel').hidden && !e.target.closest?.('input, textarea, select, dialog')) { e.preventDefault(); undo(); }
    });
  }
  /** The sector of a paper in the active plan, to be shown beside its symbol. */
  const sectorOf = symbol => P.sectorOfPaper(P.activePlan(state()), symbol);
  const tag = symbol => { const s = sectorOf(symbol); return tagOf(s || NOWHERE); };
  /** Whether the sector of a paper is the plan's to say: it is held, or written in the plan. */
  const owns = symbol => { const p = P.activePlan(state()); return !!p && (p.papers.some(x => x.symbol === symbol) || compute().holdings.some(h => h.symbol === symbol)); };
  return { renderCard, renderBuy, needsSector, roomFor, assign: assignActive, sectors: () => P.activePlan(state())?.sectors || [], sectorOf, owns, tag, bind, render, undo, canUndo: () => history.length > 0, reset() { history.length = 0; shown = chosen = null; creating = false; undone(); }, active: () => P.activePlan(state()) };
}

// The screen of the financial questionnaire: the list of the saved ones, the questions of one of them, a topic at a time, and
// its results (quiz-results.js). Every answer is saved at once. The questions are in quiz-data.js, the score in quiz-score.js.
import { TOPICS, AREAS, BY, keysOf, optOf } from './quiz-data.js';
import * as Z from './quiz-score.js';
import * as S from './quiz-store.js';
import { finished, trend, pairOf, compare } from './quiz-compare.js';
import { results, firstMethod, comparison, trendCard, tone, esc, dayOf } from './quiz-results.js';
import { ask, tell } from './ask.js';
import { icon } from './icons.js';
import { openMenu } from './more-menu.js';
import { openSheet } from './sheet.js';

const bar = pct => `<span class="q-bar"><i style="--w:${pct}%"></i></span>`;
const pick = (value, icn, label) => `<button type="button" data-pick="${value}">${icon(icn)} ${label}</button>`;

/** get() what is saved, set(state). known(): { facts, income } of the owner of the site (quiz-facts.js). */
export function createQuiz({ get, set, known = () => ({ facts: {}, income: null }) }) {
  const box = document.getElementById('quizBody');
  let view = 'list', open = '', pair = null, data = { facts: {}, income: null };
  const state = () => S.read(get()), item = () => S.find(state(), open);
  const save = x => set(S.put(state(), x));

  // ── The list ─────────────────────────────────────────────────
  function row(x) {
    const p = x.method === 1 || x.done ? null : Z.progress(x.answers), score = x.method === 1 ? x.result?.score ?? null : x.done ? Z.evaluate(x).score : null;
    const status = x.method === 1 ? 'שיטה קודמת' : x.done ? (score === null ? 'חסרות תשובות' : '') : `טיוטה, ${p.done} מתוך ${p.total}`;
    const when = x.updated && x.done && dayOf(x.updated) !== dayOf(x.done) ? `${dayOf(x.done)}, עודכן ${dayOf(x.updated)}` : dayOf(x.done || x.updated || x.created);
    return `<li data-item="${esc(x.id)}"><button type="button" class="qz-open" data-q="open"><b><bdi>${esc(x.name)}</bdi></b><small>${[when, x.owner === 'me' ? 'שלי' : 'של מישהו אחר'].filter(Boolean).join(' · ')}</small></button>
      <span class="qz-state">${status ? `<small>${status}</small>` : ''}${p ? bar(p.pct) : score === null ? '' : `<b class="${tone(score)}">${score}</b>`}</span><button type="button" class="icon-btn" data-q="menu" aria-label="פעולות על ${esc(x.name)}" title="פעולות">${icon('ellipsis-vertical')}</button></li>`;
  }
  function list(st) {
    if (st.newer) return '<section class="card empty-card"><h2 tabindex="-1">השאלונים נשמרו בגרסה חדשה יותר של האתר</h2><p class="sub">מרעננים את הדף כדי לפתוח אותם. שום דבר לא נמחק.</p></section>';
    if (!st.items.length) return '<section class="card empty-card"><h2 tabindex="-1">עוד אין שאלונים</h2><p class="sub">השאלון משקף איך מתנהלים עם כסף, וכמה זה דומה למה שחשבת על עצמך.</p><button type="button" class="btn-primary" data-q="new">שאלון חדש</button></section>';
    const line = trend(st);
    return `<section class="card qz-list"><div class="card-head"><h2 tabindex="-1">השאלונים</h2><span class="q-to">${finished(st).length > 1 ? `<button type="button" class="btn-ghost" data-q="compare">${icon('arrow-left-right')} השוואה</button>` : ''}<button type="button" class="btn-primary" data-q="new">${icon('plus')} שאלון חדש</button></span></div>
      <ul>${S.sorted(st).map(row).join('')}</ul><p class="sub">כדי למדוד שיפור פותחים שאלון חדש. עריכה של שאלון גמור מעדכנת את התוצאה שלו.</p></section>${line ? trendCard(line) : ''}`;
  }

  // ── The data of the site beside an answer ────────────────────
  // Only in a questionnaire of the owner, and only after the question was answered. The first answer is kept apart, as the estimate.
  const isMine = x => x.owner === 'me' && x.method !== 1;
  const shown = (x, id, now = new Date()) => (x.seen[id] || !data.facts[id] ? x : { ...x, seen: { ...x.seen, [id]: { value: data.facts[id], at: now.toISOString() } } });
  /** Answers that were here before their data was: from now on the data stands beside them. A finished one stays as it was. */
  function note(x) {
    if (!isMine(x) || x.done) return x;
    const { a, asked } = Z.look(x.answers);
    return asked.filter(q => q.topic === TOPICS[x.pos]?.id && a[q.id] !== undefined).reduce((y, q) => shown(y, q.id), x);
  }
  function fact(x, q, v) {
    const s = isMine(x) && v !== undefined && x.seen[q.id], f = s?.value;
    if (!f?.say) return '';
    const differs = f.opt && f.opt !== v && !s.kept, first = x.first[q.id], was = f.opt === v && first !== undefined && first !== v ? optOf(q, first)?.[1] : '';
    return `<div class="qz-fact"><p>בנתונים שלך: <b>${esc(f.say)}</b>. <small>${[f.card ? 'לפי מה שעבר בכרטיס' : '', f.months ? `${f.months} חודשים` : ''].filter(Boolean).join(', ')}${was ? ` · קודם ענית: ${esc(was)}` : ''}</small></p>${differs ? '<span><button type="button" class="btn-ghost is-strong" data-q="take">עדכון לפי הנתונים</button><button type="button" class="btn-ghost" data-q="keep">השארת התשובה שלי</button></span>' : ''}</div>`;
  }
  // The answers of the question about a purchase that is too big, with the sum each percent is for this person.
  function withSum(x, q, id, label) {
    const pct = { u2: 2, u5: 5, u10: 10, over: 10 }[id];
    return q.id === 'q45' && pct && data.income && isMine(x) ? `${label} (${id === 'over' ? 'מעל' : 'עד'} ${(Math.round(data.income * pct / 1e4 / 10) * 10).toLocaleString('he-IL')} ₪)` : label;
  }

  // ── The questions ────────────────────────────────────────────
  function choices(q, v) {
    if (q.num) return Array.from({ length: q.num + 1 }, (_, i) => [i, String(i)]);
    return q.opts.map(o => [o[0], o[1]]);
  }
  function questions(x) {
    const { a, keys, asked } = Z.look(x.answers), pos = Math.min(TOPICS.length - 1, x.pos), t = TOPICS[pos], p = Z.progress(x.answers), last = pos === TOPICS.length - 1;
    const steps = TOPICS.map((y, i) => {
      const list = asked.filter(q => q.topic === y.id), n = list.filter(q => a[q.id] !== undefined).length;
      return `<button type="button" class="inv-chip" data-topic="${i}" data-area="${y.area}" style="--done:${list.length ? Math.round(n / list.length * 100) : 100}%" aria-pressed="${i === pos}"${n === list.length ? ' data-full' : ''}><span>${esc(y.short)}</span> <small>${list.length ? `${n}/${list.length}` : 'לא רלוונטי'}</small></button>`;
    }).join('');
    const mine = asked.filter(q => q.topic === t.id);
    return `<section class="card q-top"><div class="card-head"><b><bdi>${esc(x.name)}</bdi> <small class="sub">${p.done} מתוך ${p.total} שאלות נענו</small></b><span class="q-to"><button type="button" class="btn-ghost" data-q="list">כל השאלונים</button><button type="button" class="btn-ghost is-strong" data-q="result">לתוצאות</button></span></div><div role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.pct}" aria-label="התקדמות">${bar(p.pct)}</div><nav class="inv-chips" aria-label="נושאים">${steps}</nav></section>
      <section class="card q-card" data-area="${t.area}"><div class="q-scroll" data-pos="${pos}"><h2 tabindex="-1">${esc(t.name)}${t.area ? ` <span class="q-area">${esc(AREAS[t.area])}</span>` : ''}</h2>${t.weight ? '' : '<p class="sub">השאלות האלה לא נכנסות לציון. הן קובעות אילו שאלות יופיעו בהמשך, ואילו נסיבות נלקחות בחשבון.</p>'}
        ${mine.length ? `<ol class="q-list">${mine.map(q => {
          const v = a[q.id], on = id => (q.multi ? (v || []).includes(id) : v === id);
          return `<li data-id="${q.id}"${v === undefined ? '' : ' data-has'}><p id="t-${q.id}">${esc(Z.say(q, keys))}</p><div class="inv-chips${q.num ? ' is-num' : ''}" role="${q.multi ? 'group' : 'radiogroup'}" aria-labelledby="t-${q.id}">${choices(q, v).map(([id, label]) => `<button type="button" class="inv-chip" role="${q.multi ? 'checkbox' : 'radio'}" aria-checked="${on(id)}" data-opt="${esc(id)}">${esc(withSum(x, q, id, label)).replace(/(\d)–(\d)/g, '$1\u2060–\u2060$2')}</button>`).join('')}</div>${fact(x, q, v)}</li>`;
        }).join('')}</ol>` : '<p class="sub">אין בנושא הזה שאלות שמתאימות למה שענית.</p>'}</div>
        <div class="form-actions q-moves"><button type="button" class="btn-ghost is-strong" data-q="prev"${pos ? '' : ' disabled'}>${icon('chevron-left', 'is-back')} הנושא הקודם</button><button type="button" class="btn-primary" data-q="${last ? 'result' : 'next'}">${last ? 'לתוצאות' : 'הנושא הבא'} ${icon('chevron-left')}</button></div></section>`;
  }

  // ── Drawing ──────────────────────────────────────────────────
  function render(focus) {
    let x = S.find(state(), open);
    if (view === 'compare') { const ids = finished(state()).map(y => y.id); if (!pair?.every(id => ids.includes(id))) pair = pairOf(state()); if (!pair) view = 'list'; }
    else if (!x) view = 'list';
    else if (view === 'quiz') { const n = note(x); if (n !== x) save(x = n); }
    const st = state();
    const was = box.querySelector('.q-scroll'), at = was && x && Number(was.dataset.pos) === x.pos ? was.scrollTop : 0;
    box.innerHTML = view === 'list' ? list(st) : view === 'compare' ? comparison(finished(st), pair, compare(...pair.map(id => S.find(st, id)))) : view === 'result' ? (x.method === 1 ? firstMethod(x) : results(x, finished(st).some(y => y.id !== x.id) && !!x.done)) : questions(x);
    if (at) box.querySelector('.q-scroll')?.scrollTo({ top: at, behavior: 'instant' });   // an answer does not move the list
    if (focus) { scrollTo({ top: 0 }); box.querySelector('h2')?.focus({ preventScroll: true }); }
  }
  const go = next => { view = next; data = known(); render(true); };
  // The way to the results, from anywhere: a questionnaire with enough answers is finished from here on.
  function toCompare() { pair = pairOf(state(), view === 'result' ? open : ''); go('compare'); }
  function toResults() { const x = item(); if (x.method !== 1 && !x.done) save(Z.settled(x, new Date(), true)); go('result'); }
  /** To one question: its topic is opened, and the first of its options gets the focus. */
  function toQuestion(id) {
    save({ ...item(), pos: TOPICS.findIndex(t => t.id === BY[id].topic) }); view = 'quiz'; data = known(); render();
    const li = box.querySelector(`[data-id="${id}"]`); li?.scrollIntoView({ block: 'center', behavior: 'instant' }); li?.querySelector('[data-opt]').focus({ preventScroll: true });
  }
  function to(pos) { save({ ...item(), pos: Math.max(0, Math.min(TOPICS.length - 1, pos)) }); go('quiz'); }

  function answer(id, value) {
    const x = item(), q = BY[id], answers = { ...x.answers }, had = Z.clean(answers)[id];
    if (q.multi) {
      const alone = o => keysOf(optOf(q, o)).includes('alone'), was = had || [];
      const list = was.includes(value) ? was.filter(o => o !== value) : alone(value) ? [value] : [...was.filter(o => !alone(o)), value];
      if (list.length) answers[id] = q.opts.map(o => o[0]).filter(o => list.includes(o)); else delete answers[id];
    } else if (had === value) delete answers[id]; else answers[id] = value;
    // The estimate: what was answered before the data was seen.
    const next = isMine(x) && data.facts[id] && !x.seen[id] && answers[id] !== undefined ? shown({ ...x, answers, first: { ...x.first, [id]: had ?? value } }, id) : { ...x, answers };
    save(Z.settled(next));
  }
  function byData(id, take) {
    const x = item(), s = x.seen[id];
    save(take ? Z.settled({ ...x, answers: { ...x.answers, [id]: s.value.opt } }) : { ...x, seen: { ...x.seen, [id]: { ...s, kept: true } } });
    render(); box.querySelector(`[data-id="${id}"] [aria-checked="true"]`)?.focus({ preventScroll: true });
  }

  // ── Windows ──────────────────────────────────────────────────
  function create() {
    const st = state();
    if (S.isFull(st)) { tell(`יש כבר ${S.MOST} שאלונים, וזה הגבול. כדי להוסיף, מוחקים קודם אחד.`); return; }
    const before = S.sorted(st).find(x => x.owner === 'me' && x.method !== 1 && Object.keys(x.answers).length), mine = S.defaultName(new Date());
    const choice = (name, value, title, note, on) => `<label class="qz-pick"><input type="radio" name="${name}" value="${value}"${on ? ' checked' : ''} /><span><b>${title}</b>${note ? `<small>${note}</small>` : ''}</span></label>`;
    const sheet = openSheet({ title: 'שאלון חדש', html: `<form class="qz-new"><div class="fields"><label class="is-wide">שם<input name="name" type="text" maxlength="${S.NAME}" required value="${esc(mine)}" /></label></div>
      <fieldset><legend>מי ממלא</legend>${choice('owner', 'me', 'שלי', '', true)}${choice('owner', 'other', 'של מישהו אחר', '')}</fieldset><p class="sub" data-if="other" hidden>התשובות נשמרות אצלך, בעל האתר, ונכנסות לגיבוי שלך. כדאי לומר את זה למי שממלא.</p>
      ${before ? `<fieldset data-if="me"><legend>איך מתחילים</legend>${choice('from', 'empty', 'ריק', 'בלי להיגרר אחרי התשובות הקודמות', true)}${choice('from', 'before', 'מהתשובות הקודמות', esc(before.name))}</fieldset>` : ''}
      <div class="form-actions"><button type="submit" class="btn-primary">התחלה</button></div></form>` });
    const form = sheet.body.querySelector('form'), name = form.elements.name;
    form.addEventListener('change', () => {
      const me = form.elements.owner.value === 'me';
      for (const el of form.querySelectorAll('[data-if]')) el.hidden = (el.dataset.if === 'me') !== me;
      if (!me && name.value === mine) name.value = ''; else if (me && !name.value) name.value = mine;
      name.placeholder = me ? '' : 'למשל: דנה';
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const owner = form.elements.owner.value, copy = owner === 'me' && before && form.elements.from.value === 'before';
      start({ name: name.value, owner, answers: copy ? S.carried(before) : {} }, () => sheet.close(), name);
    });
    name.select();
  }
  function start(what, done = () => {}, field) {
    // Answers that are brought over are not estimates: the data is marked as already shown beside them.
    data = known();
    const at = new Date().toISOString(), seen = what.owner === 'me' ? Object.fromEntries(Object.keys(what.answers || {}).filter(id => data.facts[id]).map(id => [id, { value: data.facts[id], at }])) : {};
    const r = S.add(state(), { ...what, seen });
    if (r.error) { if (field && !S.cleanName(field.value)) { field.setCustomValidity(r.error); field.reportValidity(); field.addEventListener('input', () => field.setCustomValidity(''), { once: true }); } else tell(r.error); return; }
    done(); set(r.st); open = r.id; go('quiz');
  }
  function rename(x) {
    const sheet = openSheet({ title: 'שינוי שם', html: `<form><div class="fields"><label class="is-wide">שם<input name="name" type="text" maxlength="${S.NAME}" required value="${esc(x.name)}" /></label></div><div class="form-actions"><button type="submit" class="btn-primary">שמירה</button></div></form>` });
    const form = sheet.body.querySelector('form'), name = form.elements.name;
    name.addEventListener('input', () => name.setCustomValidity(''));
    form.addEventListener('submit', e => { e.preventDefault(); const r = S.rename(state(), x.id, name.value); if (r.error) { name.setCustomValidity(r.error); name.reportValidity(); return; } set(r.st); sheet.close(); render(); });
    name.select();
  }
  async function act(what, x) {
    if (what === 'open') { open = x.id; go(x.done || x.method === 1 ? 'result' : 'quiz'); }
    else if (what === 'rename') rename(x);
    else if (what === 'copy') { const r = S.duplicate(state(), x.id); if (r.error) tell(r.error); else { set(r.st); render(); } }
    else if (what === 'carry') start({ name: S.defaultName(new Date()), owner: 'me', answers: S.carried(x) });
    else if (what === 'drop' && await ask(`למחוק את "${x.name}"? אי אפשר לבטל את המחיקה.`, { yes: 'מחיקה', danger: true })) { set(S.remove(state(), x.id)); if (open === x.id) open = ''; render(true); }
  }

  box.addEventListener('click', e => {
    const opt = e.target.closest('[data-opt]'), topic = e.target.closest('[data-topic]'), button = e.target.closest('[data-q]'), what = button?.dataset.q;
    if (opt) {
      const id = opt.closest('[data-id]').dataset.id, value = opt.dataset.opt, find = () => box.querySelector(`[data-id="${id}"] [data-opt="${value}"]`), y = opt.getBoundingClientRect().top;
      answer(id, BY[id].num ? Number(value) : value);
      render();
      // Questions that come or go by this answer do not move it from under the finger.
      const now = find(), moved = now.getBoundingClientRect().top - y;
      if (Math.abs(moved) > 1) { const s = box.querySelector('.q-scroll'); if (s.scrollHeight > s.clientHeight + 1) s.scrollTop += moved; else scrollBy({ top: moved, behavior: 'instant' }); }
      now.focus({ preventScroll: true });
    } else if (topic) to(Number(topic.dataset.topic));
    else if (what === 'new') create();
    else if (what === 'next') to(item().pos + 1);
    else if (what === 'prev') to(item().pos - 1);
    else if (what === 'result') toResults();
    else if (what === 'compare') toCompare();
    else if (what === 'take' || what === 'keep') byData(button.closest('[data-id]').dataset.id, what === 'take');
    else if (what === 'missing') toQuestion(button.dataset.to);
    else if (what === 'list' || what === 'quiz') go(what);
    else if (what === 'carry') act('carry', item());
    else if (what === 'open') act('open', S.find(state(), button.closest('[data-item]').dataset.item));
    else if (what === 'menu') {
      const x = S.find(state(), button.closest('[data-item]').dataset.item);
      openMenu(button, `${pick('open', 'list-checks', 'פתיחה')}${pick('rename', 'pencil', 'שינוי שם')}${x.method === 1 ? pick('carry', 'copy', 'שאלון חדש מהתשובות האלה') : pick('copy', 'copy', 'שכפול')}<hr />${pick('drop', 'trash-2', 'מחיקה')}`, value => act(value, x));
    }
  });
  box.addEventListener('change', e => { const i = e.target.dataset.side; if (i === undefined) return; pair[i] = e.target.value; render(); box.querySelector(`[data-side="${i}"]`)?.focus({ preventScroll: true }); });
  // The arrows move between the options of a question.
  box.addEventListener('keydown', e => {
    const opt = e.target.closest('[data-opt]'), step = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[e.key];
    if (!opt || !step) return;
    e.preventDefault();
    const all = [...opt.parentNode.children];
    all[(all.indexOf(opt) + step + all.length) % all.length].focus();
  });
  return { render: () => { data = known(); render(); }, reset: () => { pair = null; if (!item()) { view = 'list'; open = ''; } } };
}

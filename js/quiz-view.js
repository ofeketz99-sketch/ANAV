// The questionnaire of the financial mind: 96 questions in 15 topics, and the score made from them (quiz-data.js). One topic
// at a time; every answer is saved at once, so it can be left and picked up again. The answers go with the site's backup.
import { FinQuiz as Z } from './quiz-data.js';
import { ask } from './ask.js';
import { icon } from './icons.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const tone = s => (s === null || s === undefined ? '' : s >= 75 ? 'is-good' : s >= 55 ? 'is-mid' : 'is-low');
export function readQuiz(v) {
  const o = v && typeof v === 'object' ? v : {};
  return { version: Z.VERSION, answers: Z.clean(o.answers), pos: Math.min(Z.TOPICS.length - 1, Math.max(0, Math.trunc(Number(o.pos)) || 0)), done: typeof o.done === 'string' ? o.done : null,
    history: Array.isArray(o.history) ? o.history.filter(h => h && typeof h.date === 'string' && Number.isFinite(h.score)).slice(-24) : [] };
}
/** get() the saved state, set(state). */
export function createQuiz({ get, set }) {
  const box = document.getElementById('quizBody');
  let view = '';
  const bar = s => `<span class="q-bar ${tone(s)}"><i style="--w:${s ?? 0}%"></i></span>`;

  function questions(st) {
    const a = st.answers, keys = Z.keys(a), t = Z.TOPICS[st.pos], p = Z.progress(a), last = st.pos === Z.TOPICS.length - 1, area = Z.PILLARS.find(x => x[0] === t.pillar)?.[1];
    const steps = Z.TOPICS.map((x, i) => {
      const list = x.qs.filter(q => Z.asked(q, keys)), n = list.filter(q => a[q.id] !== undefined).length;
      return `<button type="button" class="inv-chip" data-topic="${i}" data-area="${x.pillar || ''}" style="--done:${Math.round(n / list.length * 100)}%" aria-pressed="${i === st.pos}"${n === list.length ? ' data-full' : ''}><span>${esc(x.short)}</span> <small>${n}/${list.length}</small></button>`;
    }).join('');
    return `<section class="card q-top"><div class="card-head"><b>${p.done} מתוך ${p.total} שאלות נענו</b><button type="button" class="btn-ghost is-strong" data-q="result"${p.done ? '' : ' disabled'}>לתוצאות</button></div><div role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.pct}" aria-label="התקדמות">${bar(p.pct).replace(/ is-\w+/, '')}</div><nav class="inv-chips" aria-label="נושאים">${steps}</nav></section>
      <section class="card q-card" data-area="${t.pillar || ''}"><div class="q-scroll" data-pos="${st.pos}"><h2 tabindex="-1">${esc(t.name)}${area ? ` <span class="q-area">${esc(area)}</span>` : ''}</h2>${t.weight ? '' : '<p class="sub">השאלות האלה מתאימות את המשך השאלון ולא נכנסות לציון.</p>'}
        <ol class="q-list">${t.qs.filter(q => Z.asked(q, keys)).map(q => {
          const v = a[q.id], on = i => (q.multi ? (v || []).includes(i) : v === i);
          return `<li data-id="${q.id}"${v === undefined ? '' : ' data-has'}><p id="t-${q.id}">${esc(q.text)}</p><div class="inv-chips" role="${q.multi ? 'group' : 'radiogroup'}" aria-labelledby="t-${q.id}">${q.opts.map((o, i) => `<button type="button" class="inv-chip" role="${q.multi ? 'checkbox' : 'radio'}" aria-checked="${on(i)}" data-opt="${i}">${esc(o[0]).replace(/(\d)–(\d)/g, '$1\u2060–\u2060$2')}</button>`).join('')}</div></li>`;
        }).join('')}</ol></div>
        <div class="form-actions q-moves"><button type="button" class="btn-ghost is-strong" data-q="prev"${st.pos ? '' : ' disabled'}>${icon('chevron-left', 'is-back')} הנושא הקודם</button><button type="button" class="btn-primary" data-q="${last ? 'finish' : 'next'}">${last ? 'לתוצאות' : 'הנושא הבא'} ${icon('chevron-left')}</button></div></section>`;
  }
  function results(st) {
    const r = Z.result(st.answers);
    if (r.score === null) return '<section class="card empty-card"><h2>עוד אין מספיק תשובות</h2><p class="sub">עונים על כמה שאלות, והציון מופיע כאן.</p><button type="button" class="btn-primary" data-q="quiz">לשאלון</button></section>';
    const topics = r.topics.filter(t => t.weight && t.score !== null).sort((x, y) => y.score - x.score), C = 2 * Math.PI * 52;
    const know = Z.ALL.filter(q => q.quiz).map(q => { const v = st.answers[q.id], ok = v !== undefined && q.opts[v][2] === 'ok'; return `<li><span>${esc(q.text)}</span><b class="${v === undefined ? '' : ok ? 'is-gain' : 'is-loss'}">${esc(q.opts.find(o => o[2] === 'ok')[0])}</b><small>${v === undefined ? 'לא נענתה' : ok ? 'ענית נכון' : 'ענית אחרת'}</small></li>`; }).join('');
    return `<section class="card q-hero"><svg viewBox="0 0 120 120" class="${tone(r.score)}" role="img" aria-label="הציון ${r.score} מתוך 100"><circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="52" stroke-dasharray="${(C * r.score / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/><text x="60" y="69" text-anchor="middle">${r.score}</text></svg>
        <div><h2 tabindex="-1">${esc(r.band)}</h2><p>${esc(r.summary)}</p><p class="sub">לפי ${r.answered} מתוך ${r.total} שאלות. תמונת מצב להכוונה, לא ייעוץ פיננסי.</p>${st.history.length > 1 ? `<p class="sub">ציונים קודמים: ${st.history.slice(-6).map(h => `<b>${h.score}</b> (${esc(h.date.split('-').reverse().join('/'))})`).join(' · ')}</p>` : ''}
        <div class="form-actions"><button type="button" class="btn-ghost is-strong" data-q="quiz">עריכת התשובות</button><button type="button" class="btn-ghost" data-q="restart">התחלה מחדש</button></div></div></section>
      <section class="kpis">${r.pillars.map(p => `<article class="card kpi"><span class="kpi-label">${esc(p.name)}</span><strong class="kpi-value">${p.score ?? '–'}</strong>${bar(p.score)}</article>`).join('')}</section>
      <div class="q-cols"><section class="card"><h2>כל הנושאים</h2><ul class="q-rows">${topics.map(t => `<li><span>${esc(t.name)}</span>${bar(t.score)}<b>${t.score}</b></li>`).join('')}</ul></section>
      <section class="card"><h2>מה כדאי לחזק קודם</h2>${r.focus.length ? `<ul class="q-tips">${r.focus.map(t => `<li><b>${esc(t.name)} (${t.score})</b><span>${esc(t.tip || '')}</span></li>`).join('')}</ul>` : '<p class="sub">אין נושא מתחת ל־70.</p>'}${r.flags.length ? `<h3>שווה תשומת לב</h3><ul class="q-tips">${r.flags.map(f => `<li><span>${esc(f)}</span></li>`).join('')}</ul>` : ''}${r.strengths.length ? `<h3>החוזקות שלך</h3><p>${r.strengths.map(t => `${esc(t.name)} (${t.score})`).join(' · ')}</p>` : ''}</section></div>
      <section class="card"><details class="explain"><summary>בדיקת ידע: ${r.knowledge.right} מתוך ${r.knowledge.total}</summary><ul class="q-know">${know}</ul></details></section>`;
  }
  function render(focus) {
    const st = readQuiz(get());
    if (!view) view = st.done ? 'result' : 'quiz';
    const was = box.querySelector('.q-scroll'), at = was && Number(was.dataset.pos) === st.pos ? was.scrollTop : 0;
    box.innerHTML = view === 'result' ? results(st) : questions(st);
    if (at) box.querySelector('.q-scroll')?.scrollTo({ top: at, behavior: 'instant' });   // an answer does not move the list
    if (focus) { scrollTo({ top: 0 }); box.querySelector('h2')?.focus({ preventScroll: true }); }
  }
  const go = (next, st) => { if (st) set(st); view = next; render(true); };
  box.addEventListener('click', async e => {
    const st = readQuiz(get()), opt = e.target.closest('[data-opt]'), topic = e.target.closest('[data-topic]'), act = e.target.closest('[data-q]')?.dataset.q;
    if (opt) {
      const id = opt.closest('[data-id]').dataset.id, q = Z.ALL.find(x => x.id === id), i = Number(opt.dataset.opt);
      if (q.multi) {
        const had = st.answers[id] || [], alone = x => q.opts[x][2] === 'noinv';   // "not investing" stands alone
        const list = had.includes(i) ? had.filter(x => x !== i) : alone(i) ? [i] : [...had.filter(x => !alone(x)), i];
        if (list.length) st.answers[id] = list.sort((x, y) => x - y); else delete st.answers[id];
      } else if (st.answers[id] === i) delete st.answers[id]; else st.answers[id] = i;
      set({ ...st, answers: Z.clean(st.answers) });
      render();
      box.querySelector(`[data-id="${id}"] [data-opt="${i}"]`)?.focus({ preventScroll: true });
    } else if (topic) go('quiz', { ...st, pos: Number(topic.dataset.topic) });
    else if (act === 'next') go('quiz', { ...st, pos: Math.min(Z.TOPICS.length - 1, st.pos + 1) });
    else if (act === 'prev') go('quiz', { ...st, pos: Math.max(0, st.pos - 1) });
    else if (act === 'quiz' || act === 'result') go(act);
    else if (act === 'finish') {
      const { score } = Z.result(st.answers), date = new Date().toLocaleDateString('sv');
      go('result', score === null ? st : { ...st, done: date, history: [...st.history.filter(h => h.date !== date), { date, score }].slice(-24) });
    } else if (act === 'restart' && await ask('למחוק את כל התשובות ולהתחיל מחדש? הציונים הקודמים נשמרים.', { yes: 'התחלה מחדש', danger: true })) go('quiz', { ...st, answers: {}, pos: 0, done: null });
  });
  // The arrows move between the options of a question.
  box.addEventListener('keydown', e => {
    const opt = e.target.closest('[data-opt]'), step = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[e.key];
    if (!opt || !step) return;
    e.preventDefault();
    const all = [...opt.parentNode.children];
    all[(all.indexOf(opt) + step + all.length) % all.length].focus();
  });
  return { render: () => render(), reset: () => { view = ''; } };
}

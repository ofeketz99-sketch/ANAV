// A trial, seen only at ?style: two sharper shapes for the whole site, and the leading result of every calculator on the accent.
// Nothing is saved with the user's data, and without ?style nothing of this is loaded. Once it is decided on, this file and
// styles/style-demo.css either become a setting or are deleted.
const KEY = 'anav.styleDemo', root = document.documentElement;
const ROWS = [['shape', 'צורה', [['', 'רגילה'], ['wave', 'קמור־קעור'], ['cut', 'חיתוך חד']]], ['lead', 'תיבה ראשית', [['', 'רגילה'], ['on', 'צבועה']]]];
let now = { shape: 'wave', lead: 'on' };
try { now = { ...now, ...JSON.parse(sessionStorage.getItem(KEY)) }; } catch (_) { /* the first look */ }

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = new URL('../styles/style-demo.css', import.meta.url);
document.head.append(link);

const bar = document.createElement('section');
bar.id = 'styleDemo';
bar.className = 'card';
bar.setAttribute('aria-label', 'הדגמת סגנון');
bar.innerHTML = ROWS.map(([key, name, list]) => `<div class="seg" role="group" aria-label="${name}"><span>${name}</span>${list.map(([v, t]) => `<button type="button" data-demo="${key}" data-v="${v}">${t}</button>`).join('')}</div>`).join('') + '<button type="button" class="btn-ghost" data-hide title="הסרגל חוזר ברענון הדף">הסתרה</button>';
document.body.append(bar);
function show() {
  for (const [key] of ROWS) if (now[key]) root.setAttribute(`data-demo-${key}`, now[key]); else root.removeAttribute(`data-demo-${key}`);
  for (const b of bar.querySelectorAll('[data-demo]')) b.setAttribute('aria-pressed', String(now[b.dataset.demo] === b.dataset.v));
  sessionStorage.setItem(KEY, JSON.stringify(now));
}
bar.addEventListener('click', e => { const b = e.target.closest('button'); if (b?.dataset.hide !== undefined) bar.hidden = true; else if (b) { now[b.dataset.demo] = b.dataset.v; show(); } });
show();

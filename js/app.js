// App wiring: the look switch, the sidebar, the magnetic KPI cards, and the calculators (one renderer for all).
import { CALCS } from './calculators.js';
import { loadSaved, saveSaved, buildData, backupText, parseBackup, clampValues } from './backup.js';

const THEME_KEY = 'anav.theme.v2';
const root = document.documentElement;
const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const money = v => '₪' + fmt.format(Math.round(v));
const show = v => (typeof v === 'number' ? (Number.isFinite(v) ? money(v) : '–') : String(v));

// ── Look (theme) ──────────────────────────────────────────────
const LOOKS = ['minimal-sharp', 'original', 'young'];
function safeGet(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
function setLook(name) {
  if (!LOOKS.includes(name)) name = 'minimal-sharp';
  root.setAttribute('data-theme', name);
  document.querySelectorAll('[data-theme-set]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.themeSet === name)));
  try { localStorage.setItem(THEME_KEY, name); } catch (_) { /* private mode: the look lasts this visit */ }
}
setLook(safeGet(THEME_KEY) || 'minimal-sharp');
document.querySelectorAll('[data-theme-set]').forEach(b => b.addEventListener('click', () => setLook(b.dataset.themeSet)));

// ── Sidebar ───────────────────────────────────────────────────
const shell = document.querySelector('.shell');
const toggle = $('sidebarToggle');
toggle.addEventListener('click', () => {
  const collapsed = shell.classList.toggle('is-collapsed');
  toggle.setAttribute('aria-expanded', String(!collapsed));
});

// ── Magnetic KPI cards (fine pointer only, not with reduced motion) ──
const canMagnet = matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches;
function bindMagnet(card) {
  card.addEventListener('pointermove', e => {
    const r = card.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const nx = (x - r.width / 2) / (r.width / 2), ny = (y - r.height / 2) / (r.height / 2);
    card.style.setProperty('--mx', x + 'px');
    card.style.setProperty('--my', y + 'px');
    card.classList.add('is-moving');
    card.style.transform = `perspective(900px) translate3d(${nx * 3}px, ${ny * 3 - 1}px, 0) rotateX(${-ny * 1.6}deg) rotateY(${nx * 1.6}deg)`;
  });
  card.addEventListener('pointerleave', () => { card.classList.remove('is-moving'); card.style.transform = ''; });
}

// ── Calculator screens ────────────────────────────────────────
let current = 'mortgage';
const defaultsOf = c => Object.fromEntries(c.fields.map(f => [f[0], f[5]]));
// The saved state: our calculators' values, plus anything else kept from earlier versions (see backup.js).
let store = loadSaved() || buildData({});
const values = {};
for (const [key, c] of Object.entries(CALCS)) {
  values[key] = { ...defaultsOf(c), ...(store.values?.[key] || {}) };
}
function persist() {
  const { version, values: stored, ...preserved } = store;
  store = buildData(Object.fromEntries(Object.keys(CALCS).map(k => [k, values[k]])), preserved);
  saveSaved(store);
}

function buildForm(key) {
  const c = CALCS[key], form = $('calcForm');
  form.innerHTML = c.fields.map(([name, label, min, max, step, , unit]) =>
    `<label>${label} (${unit})<input name="${name}" type="number" min="${min}" max="${max}" step="${step}" value="${values[key][name]}" inputmode="decimal" /></label>`
  ).join('');
}

function readForm(key) {
  const out = {};
  for (const f of CALCS[key].fields) {
    const v = parseFloat($('calcForm').elements[f[0]].value);
    out[f[0]] = Number.isFinite(v) ? v : values[key][f[0]];
  }
  return out;
}

function render() {
  const c = CALCS[current];
  const s = readForm(current);
  values[current] = s;
  persist();
  $('pageTitle').textContent = c.title;
  $('pageSub').textContent = c.subtitle;
  const res = c.compute(s);
  if (!res) {
    $('formNote').textContent = 'בדוק את הנתונים: הערכים חייבים להיות חיוביים ומתאימים לטווח.';
    $('kpis').innerHTML = '';
    $('chart').innerHTML = '';
    $('scheduleBody').innerHTML = '';
    return;
  }
  $('formNote').textContent = '';
  $('kpis').innerHTML = res.kpis.map(([label, v]) =>
    `<article class="card kpi magnet" data-magnetic><span class="kpi-label">${label}</span><strong class="kpi-value">${show(v)}</strong></article>`
  ).join('');
  if (canMagnet) document.querySelectorAll('#kpis [data-magnetic]').forEach(bindMagnet);
  drawChart(res.series, res.seriesMax);
  $('scheduleHead').innerHTML = `<tr><th>שנה</th><th>יתרה / ערך בסוף השנה (₪)</th><th>${res.table[0] ? res.table[0][2] : ''}</th></tr>`;
  $('scheduleBody').innerHTML = res.table.map(([y, end, label, val]) =>
    `<tr><td>${y}</td><td class="num">${money(end)}</td><td class="num">${money(val)}</td></tr>`
  ).join('');
}

// Balance per year as SVG. The scale starts at zero.
function drawChart(monthly, maxY) {
  const box = $('chart');
  const w = box.clientWidth || 520, h = box.clientHeight || 260;
  const pad = { l: 56, r: 12, t: 12, b: 28 };
  const points = [];
  for (let m = 0; m < monthly.length; m += 12) points.push(monthly[m]);
  if (points[points.length - 1] !== monthly[monthly.length - 1]) points.push(monthly[monthly.length - 1]);
  const top = Math.max(maxY || 1, 1);
  const x = i => pad.l + (i / Math.max(1, points.length - 1)) * (w - pad.l - pad.r);
  const y = v => pad.t + (1 - v / top) * (h - pad.t - pad.b);
  const line = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const grid = [0, 0.25, 0.5, 0.75, 1].map(f => {
    const yy = y(top * f).toFixed(1);
    return `<line x1="${pad.l}" x2="${w - pad.r}" y1="${yy}" y2="${yy}" stroke="var(--chart-grid)"/>` +
      `<text x="${pad.l - 8}" y="${yy}" text-anchor="end" dominant-baseline="middle" font-size="11" fill="var(--ink-3)">${fmt.format(Math.round(top * f / 1000))}k</text>`;
  }).join('');
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="גרף לאורך זמן">
    <defs><linearGradient id="fillG" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--accent)" stop-opacity="0.16"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/>
    </linearGradient></defs>
    ${grid}<path d="${area}" fill="url(#fillG)"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
  </svg>`;
}

// Navigation: the sidebar links open a calculator by its key in the address (#loan, #savings, #mortgage).
function openCalc(key) {
  if (!CALCS[key]) key = 'mortgage';
  current = key;
  buildForm(key);
  document.querySelectorAll('[data-calc]').forEach(a => {
    const on = a.dataset.calc === key;
    a.classList.toggle('is-on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  render();
}
document.querySelectorAll('[data-calc]').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  history.replaceState(null, '', '#' + a.dataset.calc);
  openCalc(a.dataset.calc);
}));
$('calcForm').addEventListener('input', render);
window.addEventListener('resize', render);
openCalc((location.hash || '#mortgage').slice(1));

// ── Backup and restore (same file format as the old app) ──
$('backupBtn').addEventListener('click', () => {
  const text = backupText(store);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'finance-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  $('saveStatus').textContent = 'קובץ גיבוי נוצר';
});
$('restoreBtn').addEventListener('click', () => $('restoreFile').click());
$('restoreFile').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 2500000) throw new Error('קובץ גדול מדי');
    const data = parseBackup(await file.text());
    if (!confirm('לשחזר את הנתונים מהקובץ? הפעולה תחליף את הנתונים הנוכחיים.')) return;
    const { version, values: incoming, ...rest } = data;
    const clean = clampValues(incoming, Object.fromEntries(Object.entries(CALCS).map(([k, c]) => [k, c.fields])));
    for (const [key, c] of Object.entries(CALCS)) values[key] = { ...defaultsOf(c), ...(clean[key] || {}) };
    store = buildData({}, rest);
    persist();
    openCalc(current);
    $('saveStatus').textContent = 'הגיבוי שוחזר';
  } catch (err) {
    alert('לא ניתן לשחזר: ' + err.message);
  }
});

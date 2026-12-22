// App wiring: the look switch, the sidebar, the magnetic KPI cards, and the mortgage calculator.
// The maths is in finance.js (ported and tested against the old module).
import { schedule } from './finance.js';

const THEME_KEY = 'anav.theme.v2';
const root = document.documentElement;

// ── Look (theme) ──────────────────────────────────────────────
const LOOKS = ['minimal-sharp', 'original', 'young'];
function setLook(name) {
  if (!LOOKS.includes(name)) name = 'minimal-sharp';
  root.setAttribute('data-theme', name);
  document.querySelectorAll('[data-theme-set]').forEach(b => {
    b.setAttribute('aria-checked', String(b.dataset.themeSet === name));
  });
  try { localStorage.setItem(THEME_KEY, name); } catch (_) { /* private mode: keep the look for this visit */ }
}
setLook(safeGet(THEME_KEY) || 'minimal-sharp');
document.querySelectorAll('[data-theme-set]').forEach(b => b.addEventListener('click', () => setLook(b.dataset.themeSet)));

function safeGet(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }

// ── Sidebar ───────────────────────────────────────────────────
const shell = document.querySelector('.shell');
const toggle = document.getElementById('sidebarToggle');
toggle.addEventListener('click', () => {
  const collapsed = shell.classList.toggle('is-collapsed');
  toggle.setAttribute('aria-expanded', String(!collapsed));
});

// ── Magnetic KPI cards (fine pointer only, not with reduced motion) ──
const canMagnet = matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches;
if (canMagnet) {
  document.querySelectorAll('[data-magnetic]').forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const nx = (x - r.width / 2) / (r.width / 2), ny = (y - r.height / 2) / (r.height / 2);
      card.style.setProperty('--mx', x + 'px');
      card.style.setProperty('--my', y + 'px');
      card.classList.add('is-moving');
      card.style.transform = `perspective(900px) translate3d(${nx * 3}px, ${ny * 3 - 1}px, 0) rotateX(${-ny * 1.6}deg) rotateY(${nx * 1.6}deg)`;
    });
    card.addEventListener('pointerleave', () => {
      card.classList.remove('is-moving');
      card.style.transform = '';
    });
  });
}

// ── Mortgage calculator ───────────────────────────────────────
const fmt = new Intl.NumberFormat('he-IL', { maximumFractionDigits: 0 });
const money = v => '₪' + fmt.format(Math.round(v));
const $ = id => document.getElementById(id);

function readInputs() {
  const num = (id, fallback) => {
    const v = parseFloat($(id).value);
    return Number.isFinite(v) ? v : fallback;
  };
  return {
    price: num('price', 0), own: num('own', 0), rate: num('rate', 0), years: num('years', 0),
  };
}

function render() {
  const { price, own, rate, years } = readInputs();
  const note = $('formNote');
  const loan = price - own;
  if (price <= 0 || loan <= 0 || years <= 0 || years > 40 || rate < 0) {
    note.textContent = 'בדוק את הנתונים: מחיר גדול מההון העצמי, תקופה עד 40 שנים, ריבית לא שלילית.';
    return;
  }
  note.textContent = '';
  const s = schedule(loan, rate, years, 0);
  const total = loan + s.interest;
  $('kpiPayment').textContent = money(s.base);
  $('kpiLoan').textContent = money(loan);
  $('kpiInterest').textContent = money(s.interest);
  $('kpiTotal').textContent = money(total);
  drawChart(s.monthlySeries, loan);
  drawTable(s.monthlySeries);
}

// Balance per year, plus a dashed line at the start. Plain SVG, no library.
function drawChart(monthly, loan) {
  const box = $('chart');
  const w = box.clientWidth || 520, h = box.clientHeight || 260;
  const pad = { l: 56, r: 12, t: 12, b: 28 };
  const points = [];
  for (let m = 0; m < monthly.length; m += 12) points.push(monthly[m]);
  if (points[points.length - 1] !== monthly[monthly.length - 1]) points.push(monthly[monthly.length - 1]);
  const maxY = loan || 1;
  const x = i => pad.l + (i / Math.max(1, points.length - 1)) * (w - pad.l - pad.r);
  const y = v => pad.t + (1 - v / maxY) * (h - pad.t - pad.b);
  const line = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const grid = [0, 0.25, 0.5, 0.75, 1].map(f => {
    const v = maxY * f, yy = y(v).toFixed(1);
    return `<line x1="${pad.l}" x2="${w - pad.r}" y1="${yy}" y2="${yy}" stroke="var(--chart-grid)"/>` +
      `<text x="${pad.l - 8}" y="${yy}" text-anchor="end" dominant-baseline="middle" font-size="11" fill="var(--ink-3)">${fmt.format(Math.round(v / 1000))}k</text>`;
  }).join('');
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="יתרה לאורך זמן">
    <defs><linearGradient id="fillG" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--accent)" stop-opacity="0.16"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/>
    </linearGradient></defs>
    ${grid}
    <path d="${area}" fill="url(#fillG)"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
  </svg>`;
}

function drawTable(monthly) {
  const rows = [];
  for (let y = 1; y * 12 <= monthly.length + 11; y++) {
    const start = (y - 1) * 12, end = Math.min(y * 12, monthly.length - 1);
    if (start >= monthly.length - 1) break;
    const balanceStart = monthly[start], balanceEnd = monthly[end];
    const principal = balanceStart - balanceEnd;
    rows.push(`<tr><td>${y}</td><td class="num">${money(balanceEnd)}</td><td class="num">${money(Math.max(0, principal))}</td></tr>`);
  }
  $('scheduleBody').innerHTML = rows.join('');
}

document.getElementById('mortgageForm').addEventListener('input', render);
window.addEventListener('resize', render);
render();

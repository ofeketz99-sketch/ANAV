// The planned position as a picture to keep or to send, in place of a photo of the screen: the paper, its last days with the plan beside
// them, and what the plan comes to. It is drawn from the numbers and not from the page, so it is sharp and the same from every device, and
// always light. The size of the account is never on it, and the sums can be left out for a picture that is sent to others.
import { positionPrice, positionUnits, positionPct, positionR } from './position.js';
import { signOf } from './money.js';
import { inLight, rgbOf } from './look.js';
import { dayLabel } from './charts.js';
import { sma } from './indicators.js';
import { openSheet } from './sheet.js';
import { icon } from './icons.js';

const W = 1080, H = 1350, PAD = 64, FONT = 'Heebo, Arial, sans-serif';
/** What is written under the chart: [name, value, tone]. sums: with money and units, or with percents and ratios alone. */
export function pictureFacts(p, sums = true) {
  const money = v => signOf(p.accountCur) + Math.round(v).toLocaleString('he-IL'), size = positionPct(p.share);
  const gain = p.account > 0 ? positionPct(100 * p.gain / p.account) : '–', stopAtr = p.atr > 0 ? (p.perUnit / p.atr).toFixed(p.perUnit < p.atr ? 2 : 1) + ' ATR' : positionPct(p.stopPct);
  return sums
    ? [['גודל הפוזיציה', money(p.valueIls), ''], ['כמות', positionUnits(p.qty, ''), ''], ['מרחק לסטופ', stopAtr, ''], ['הפסד בסטופ', money(p.loss), 'loss'], ['רווח ביעד', money(p.gain), 'gain'], ['נקודת איזון', positionPrice(p.breakeven, p.sign), '']]
    : [['חלק מהתיק', size, ''], ['הצלחות לאיזון', p.ratio > 0 ? positionPct(100 / (1 + p.ratio)) : '–', ''], ['מרחק לסטופ', stopAtr, ''], ['הפסד בסטופ', positionPct(p.lossPct), 'loss'], ['רווח ביעד', gain, 'gain'], ['נקודת איזון', positionPrice(p.breakeven, p.sign), '']];
}
export const pictureName = (symbol, day) => `${(symbol || 'position').replace(/[^\w.-]/g, '')}-${day}.png`;

function tones() {
  const css = getComputedStyle(document.documentElement), probe = document.createElement('i');
  document.body.append(probe);
  const out = Object.fromEntries(['accent', 'gain', 'loss', 'ink', 'ink-2', 'ink-3', 'line', 'surface', 'bg-canvas', 'ma-50', 'ma-200'].map(n => { probe.style.color = `var(--${n})`; return [n, rgbOf(getComputedStyle(probe).color)]; }));
  probe.remove();
  return (name, a = 1) => (css && out[name] ? `rgba(${out[name].join(', ')}, ${a})` : '#000');
}

/** Draws the picture on a canvas of its own and returns it. */
export function drawPicture({ p, symbol, name, averages, sums = true, day }) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), t = inLight(tones);
  c.width = W; c.height = H;
  // An entry in parts: the middle line is their average, and each part is a thin line of its own.
  const parts = p.parts?.length > 1 ? p.parts.filter(q => q.qty > 0) : [];
  if (parts.length) p = { ...p, entry: p.avg, perUnit: p.avg - p.stop, stopPct: 100 * (1 - p.stop / p.avg) };
  const box = (l, top, w, h, r, fill, line) => { x.beginPath(); x.roundRect(l, top, w, h, r); if (fill) { x.fillStyle = fill; x.fill(); } if (line) { x.strokeStyle = line; x.lineWidth = 2; x.stroke(); } };
  // rtl: the words; numbers are written from the left whatever is beside them. most: the widest it may be, and then the letters get smaller.
  const say = (text, at, y, size, weight, color, align = 'right', { rtl = false, most = 0 } = {}) => {
    x.direction = rtl ? 'rtl' : 'ltr'; x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillStyle = color;
    do { x.font = `${weight} ${size}px ${FONT}`; } while (most && x.measureText(text).width > most && --size > 14);
    x.fillText(text, at, y);
    return x.measureText(text).width;
  };
  const back = x.createLinearGradient(0, 0, W, H);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  back.addColorStop(0, t('accent', 0.13)); back.addColorStop(0.55, t('accent', 0.03)); back.addColorStop(1, t('accent', 0.1));
  x.fillStyle = back; x.fillRect(0, 0, W, H);

  // The head: the paper, its name, and the ratio on the other side.
  say(symbol || 'תוכנית כניסה', W - PAD, 132, 76, 800, t('ink'), 'right', { rtl: !symbol, most: 620 });
  say(name || 'תוכנית לונג', W - PAD, 182, 32, 500, t('ink-2'), 'right', { rtl: !name, most: 640 });
  box(PAD, 68, 218, 116, 28, t('accent'));
  say(positionR(p.ratio), PAD + 109, 131, 50, 800, '#fff', 'center', { most: 190 });
  say('סיכוי מול סיכון', PAD + 109, 164, 23, 500, 'rgba(255, 255, 255, .88)', 'center', { rtl: true });

  // The chart: the days on the left, the plan after them, the prices at its right edge.
  const top = 228, tall = 640, left = PAD, wide = W - 2 * PAD, axis = 176, zone = 200, bars = p.bars || [], days = wide - axis - zone - 30;
  box(left, top, wide, tall, 30, '#fff', t('line'));
  const lows = [p.stop, ...bars.map(b => b[3])], highs = [p.target, ...bars.map(b => b[2])], low = Math.min(...lows), high = Math.max(...highs), edge = (high - low) * 0.07 || 1;
  const y = v => top + tall - 44 - (tall - 62) * ((v - low + edge) / (high - low + 2 * edge)), zoneX = left + 30 + days, end = zoneX + zone;
  x.fillStyle = t('gain', 0.15); x.fillRect(zoneX, y(p.target), zone, y(p.entry) - y(p.target));
  x.fillStyle = t('loss', 0.15); x.fillRect(zoneX, y(p.entry), zone, y(p.stop) - y(p.entry));
  for (const q of parts) { x.strokeStyle = t('accent'); x.lineWidth = 3; x.beginPath(); x.moveTo(zoneX, y(q.at)); x.lineTo(end, y(q.at)); x.stroke(); }
  if (bars.length) {
    const step = days / bars.length, at = i => left + 18 + (i + 0.5) * step, body = Math.max(1.5, step * 0.66);
    bars.forEach(([, o, h, l, cl], i) => {
      x.fillStyle = t(cl >= o ? 'gain' : 'loss', 0.85);
      x.fillRect(at(i) - 0.75, y(h), 1.5, Math.max(1, y(l) - y(h)));
      x.fillRect(at(i) - body / 2, y(Math.max(o, cl)), body, Math.max(1.5, Math.abs(y(o) - y(cl))));
    });
    x.save(); x.beginPath(); x.rect(left, top + 4, days + 26, tall - 46); x.clip();
    for (const n of ['50', '200']) {
      const list = averages?.[n]?.on === false ? [] : p.averages?.[n] || [];
      x.beginPath();
      let on = false;
      list.forEach((v, i) => { if (v === null) return; if (on) x.lineTo(at(i), y(v)); else x.moveTo(at(i), y(v)); on = true; });
      x.strokeStyle = t('ma-' + n); x.lineWidth = 2.5; x.lineJoin = 'round'; x.stroke();
    }
    x.restore();
    say(dayLabel(bars[0][0]), left + 18, top + tall - 14, 22, 500, t('ink-3'), 'left');
    say(dayLabel(bars.at(-1)[0]), zoneX - 8, top + tall - 14, 22, 500, t('ink-3'), 'right');
  } else say('בלי היסטוריית מחירים', left + days / 2 + 20, top + tall / 2, 28, 500, t('ink-3'), 'center', { rtl: true });
  // The three prices. Their labels keep a distance, the lines stay in their true place.
  const rows = [['target', 'יעד', 'gain'], ['entry', parts.length ? 'ממוצע' : 'כניסה', 'ink-2'], ['stop', 'סטופ', 'loss']].map(([k, word, tone]) => ({ k, word, tone, at: y(p[k]), tag: y(p[k]) })), gap = 74;
  for (let k = 0; k < 40; k++) {
    for (let i = 1; i < 3; i++) { const d = gap - (rows[i].tag - rows[i - 1].tag); if (d > 0) { rows[i - 1].tag -= d / 2; rows[i].tag += d / 2; } }
    rows[0].tag = Math.max(top + 42, rows[0].tag); rows[2].tag = Math.min(top + tall - 42, rows[2].tag);
  }
  for (const r of rows) {
    x.strokeStyle = t(r.tone, 0.4); x.lineWidth = 2; x.setLineDash([7, 7]); x.beginPath(); x.moveTo(left + 14, r.at); x.lineTo(zoneX, r.at); x.stroke(); x.setLineDash([]);
    x.strokeStyle = t(r.tone); x.lineWidth = 4; x.beginPath(); x.moveTo(zoneX, r.at); x.lineTo(end, r.at); x.lineTo(end + 12, r.tag); x.stroke();
    box(end + 10, r.tag - 34, axis - 18, 68, 16, '#fff', t(r.tone, 0.55));
    const move = r.k === 'entry' ? '' : (r.k === 'stop' ? '−' : '+') + positionPct(Number(Math.abs(100 * (p[r.k] / p.entry - 1)).toFixed(1)));
    say(r.word, end + axis - 20, r.tag - 9, 20, 600, t(r.tone), 'right', { rtl: true });
    say(move, end + 22, r.tag - 9, 20, 600, t(r.tone), 'left');
    say(positionPrice(p[r.k], p.sign), end + 1 + axis / 2, r.tag + 21, 27, 800, t(r.tone === 'ink-2' ? 'ink' : r.tone), 'center', { most: axis - 40 });
  }

  // What it comes to: six boxes, from the right.
  const cell = (wide - 2 * 20) / 3;
  pictureFacts(p, sums).forEach(([word, value, tone], i) => {
    const l = W - PAD - cell - (i % 3) * (cell + 20), at = top + tall + 28 + Math.floor(i / 3) * 172;
    box(l, at, cell, 152, 24, '#fff', t(tone || 'line', tone ? 0.45 : 1));
    say(value, l + cell / 2, at + 78, 46, 800, t(tone || 'ink'), 'center', { most: cell - 36 });
    say(word, l + cell / 2, at + 121, 25, 500, t('ink-2'), 'center', { rtl: true });
  });
  say('A.NAV', W - PAD, H - 40, 30, 800, t('accent'), 'right');
  say(dayLabel(day), PAD, H - 40, 26, 500, t('ink-3'), 'left');
  return c;
}

const KEY = 'anav.picture.sums';
/** The window of the picture: how it looks, with or without the sums, and what to do with it. */
export async function openPicture(plan) {
  let sums = true, file = null, url = '';
  try { sums = localStorage.getItem(KEY) !== 'off'; } catch (_) { /* with them */ }
  const day = new Date().toLocaleDateString('sv');
  const { body } = openSheet({ title: 'תמונה של הפוזיציה', sub: 'גודל התיק לא מופיע בתמונה', onClose: () => URL.revokeObjectURL(url), html: `<img class="picture-view" alt="התמונה של הפוזיציה" width="${W}" height="${H}" />
    <div class="picture-tools"><div class="seg" role="group" aria-label="מה לכתוב בתמונה"><button type="button" data-sums="on">עם סכומים</button><button type="button" data-sums="off">אחוזים בלבד</button></div>
    <button type="button" class="btn-primary" data-send hidden>${icon('share')} שיתוף</button><button type="button" class="btn-ghost is-strong" data-copy hidden>${icon('copy')} העתקה</button><button type="button" class="btn-ghost is-strong" data-keep>${icon('download')} שמירה</button></div><p class="note" role="status"></p>` });
  const copy = body.querySelector('[data-copy]'), send = body.querySelector('[data-send]'), note = body.querySelector('.note');
  async function draw() {
    body.querySelectorAll('[data-sums]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.sums === 'on') === sums)));
    await Promise.race([Promise.all([500, 800].map(w => document.fonts?.load(`${w} 40px Heebo`, 'אa1'))).catch(() => {}), new Promise(r => setTimeout(r, 1200))]);
    const blob = await new Promise(r => drawPicture({ ...plan, sums, day }).toBlob(r, 'image/png'));
    if (!blob || !body.isConnected) return;
    file = new File([blob], pictureName(plan.symbol, day), { type: 'image/png' });
    URL.revokeObjectURL(url);
    body.querySelector('img').src = url = URL.createObjectURL(blob);
    send.hidden = !navigator.canShare?.({ files: [file] });
  }
  copy.hidden = !(navigator.clipboard?.write && globalThis.ClipboardItem);
  body.addEventListener('click', async e => {
    const pick = e.target.closest('[data-sums]');
    if (pick) { sums = pick.dataset.sums === 'on'; try { localStorage.setItem(KEY, pick.dataset.sums); } catch (_) { /* for this time */ } draw(); }
    if (e.target.closest('[data-keep]') && file) {
      const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
      document.body.append(a); a.click(); a.remove();
      note.textContent = 'התמונה ירדה.';
    }
    if (e.target.closest('[data-copy]') && file) try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]); note.textContent = 'התמונה הועתקה. אפשר להדביק אותה בצ׳אט או במסמך.'; } catch (_) { note.textContent = 'ההעתקה לא עבדה בדפדפן הזה. אפשר לשמור או לשתף את התמונה.'; }
    if (e.target.closest('[data-send]') && file) try { await navigator.share({ files: [file] }); } catch (err) { if (err?.name !== 'AbortError') note.textContent = 'השיתוף לא עבד. אפשר לשמור את התמונה ולשלוח אותה.'; }
  });
  draw();
}

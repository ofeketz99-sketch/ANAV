// One value on a slider: its name, the value (a click on it types an exact one), the track with a mark at the default,
// and small buttons: lock, keep as default, back to default. Double click on the track also goes back to the default.
import { STEPS, toPos, fromPos, nudge, clamp, parseTyped } from './slider-scale.js';
import { motionOff } from './motion.js';
import { icon } from './icons.js';

const THUMB = 20;
const plain = v => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const withUnit = (v, unit) => (unit === '₪' ? '₪' + plain(v) : unit === '%' ? plain(v) + '%' : `${plain(v)} ${unit}`);
// Fills any range input up to its thumb.
export function paintRange(el, value = Number(el.value)) {
  const min = Number(el.min), max = Number(el.max), f = max > min ? clamp((value - min) / (max - min), 0, 1) : 0;
  el.style.setProperty('--fill', `calc(${(f * 100).toFixed(3)}% + ${((0.5 - f) * THUMB).toFixed(2)}px)`);
  return f;
}
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="shackle" d="M7 11V7a5 5 0 0 1 10 0v4"/><rect x="3" y="11" width="18" height="11" rx="2"/></svg>';

/**
 * spec: { id, label, unit, min, max, scale, value, def?, lock?: '' | 'value' | 'goal' }
 * on: { change(value, 'drag' | 'key' | 'type' | 'default'), settle?, keep?(), lock?() }
 */
export function createSliderField(spec, on) {
  const { id, label, unit } = spec;
  let { min, max, scale } = spec, value = spec.value, def = spec.def, shown = value, frame = 0, dragging = false, held = false;
  const el = document.createElement('div');
  el.className = 'slider-row';
  el.dataset.field = id;
  const tool = (cls, inner) => `<button type="button" class="slider-tool ${cls}">${inner}</button>`;
  el.innerHTML = `<div class="slider-head">
      <label for="range-${id}">${label}</label>
      <span class="slider-tools">${spec.lock ? tool('tool-lock', LOCK + (spec.lock === 'goal' ? '<span></span>' : '')) : ''}${def === undefined ? '' : tool('tool-keep', icon('bookmark')) + tool('tool-back', icon('rotate-ccw'))}</span>
      <span class="slider-badge" aria-hidden="true"></span>
      <span class="slider-value" dir="ltr" data-unit="${unit === '%' ? 'after' : 'before'}"><span>${unit}</span><input type="text" id="number-${id}" name="${id}" inputmode="decimal" autocomplete="off" aria-label="${label}, הקלדת ערך מדויק (${unit})" title="לחיצה להקלדת ערך מדויק" /></span>
    </div>
    <div class="slider-track" dir="ltr"><input type="range" id="range-${id}" min="0" max="${STEPS}" step="any" />
      ${def === undefined ? '' : '<i class="default-mark"></i>'}<output class="slider-bubble" aria-hidden="true"></output><span class="slider-ends" aria-hidden="true"><span></span><span></span></span></div>`;
  const $ = s => el.querySelector(s);
  const range = $('input[type=range]'), box = $('input[type=text]'), bubble = $('.slider-bubble'), mark = $('.default-mark');
  const lockBtn = $('.tool-lock'), keepBtn = $('.tool-keep'), backBtn = $('.tool-back');
  const say = (b, text) => { b.title = text; b.setAttribute('aria-label', `${text}: ${label}`); };

  function draw(v) {
    shown = v;
    if (!dragging || held) range.value = toPos(scale, v);
    const f = paintRange(range, toPos(scale, v));
    range.setAttribute('aria-valuetext', withUnit(v, unit));
    bubble.textContent = withUnit(v, unit);
    bubble.style.left = `calc(${(f * 100).toFixed(3)}% + ${((0.5 - f) * THUMB).toFixed(2)}px)`;
    if (document.activeElement !== box) { box.value = plain(v); }
  }
  function drawRest() {
    const [a, b] = $('.slider-ends').children;
    a.textContent = withUnit(scale.lo, unit); b.textContent = withUnit(scale.hi, unit);
    if (def === undefined) return;
    const f = toPos(scale, def) / STEPS;
    mark.style.left = `calc(${(f * 100).toFixed(3)}% + ${((0.5 - f) * THUMB).toFixed(2)}px)`;
    const at = Math.abs(value - def) < 1e-9;
    el.classList.toggle('at-default', at);
    say(backBtn, 'חזרה לברירת המחדל, ' + withUnit(def, unit));
  }
  // The thumb glides to a value that was not dragged to; the value itself is already set.
  function glide(to) {
    cancelAnimationFrame(frame);
    if (motionOff() || Math.abs(to - shown) < 1e-9) { draw(to); return; }
    const from = toPos(scale, shown), end = toPos(scale, to), start = performance.now(), first = shown;
    const step = now => {
      const t = clamp((now - start) / 460, 0, 1), e = 1 - (1 - t) ** 4;
      if (t >= 1) { draw(to); return; }
      const pos = from + (end - from) * e;
      draw(from === end ? first + (to - first) * e : fromPos(scale, pos));
      range.value = pos; paintRange(range, pos);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }
  const commit = (v, how) => on.change(clamp(v, min, max), how);

  range.addEventListener('input', () => {
    if (!dragging) { dragging = true; el.classList.add('is-dragging'); cancelAnimationFrame(frame); }
    let v = fromPos(scale, Number(range.value));
    // A default between two steps is still reachable by dragging: the thumb catches on its mark.
    if (def !== undefined && Math.abs(toPos(scale, def) - Number(range.value)) < 6) v = def;
    if (v !== value) commit(v, 'drag');
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('is-dragging');
    range.value = toPos(scale, value);
    on.settle?.();
  };
  range.addEventListener('change', release);
  range.addEventListener('blur', release);
  range.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); commit(e.key === 'Home' ? scale.lo : scale.hi, 'key'); return; }
    if (!dir) return;
    e.preventDefault();
    let v = value;
    for (let i = 0; i < Math.abs(dir); i++) v = nudge(scale, v, Math.sign(dir), min, max);
    commit(v, 'key');
  });
  const back = () => { if (def !== undefined && !range.disabled) commit(def, 'default'); };
  range.addEventListener('dblclick', back);
  backBtn?.addEventListener('click', back);
  keepBtn?.addEventListener('click', () => { on.keep(); pulse(mark); });
  lockBtn?.addEventListener('click', () => on.lock());
  const pulse = node => { if (!motionOff()) node.animate([{ scale: 1 }, { scale: 2.1 }, { scale: 1 }], { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' }); };

  box.addEventListener('focus', () => { box.value = String(Number(value.toFixed(4))); requestAnimationFrame(() => box.select()); });
  box.addEventListener('change', () => { const v = parseTyped(box.value); if (Number.isFinite(v)) commit(v, 'type'); });
  box.addEventListener('blur', () => draw(value));
  box.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); box.blur(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.value = String(value); box.blur(); }
  });

  // Touch: a vertical swipe scrolls the page, a sideways one moves the thumb, a tap sets it, two taps go back to the default.
  let touch = null, lastTap = 0;
  const pointTo = x => {
    const r = range.getBoundingClientRect();
    range.value = STEPS * clamp((x - r.left - THUMB / 2) / Math.max(1, r.width - THUMB), 0, 1);
    range.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const track = $('.slider-track');
  track.addEventListener('touchstart', e => {
    if (range.disabled || e.touches.length !== 1) return;
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, mode: '' };
    e.preventDefault();
  }, { passive: false });
  track.addEventListener('touchmove', e => {
    if (!touch) return;
    const { clientX: x, clientY: y } = e.touches[0], dx = x - touch.x, dy = y - touch.y;
    if (!touch.mode && Math.hypot(dx, dy) > 8) { touch.mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'slide' : 'scroll'; touch.last = y; }
    if (touch.mode === 'slide') pointTo(x);
    if (touch.mode === 'scroll') { scrollBy(0, touch.last - y); touch.last = y; }
    e.preventDefault();
  }, { passive: false });
  const touchEnd = e => {
    if (!touch) return;
    if (!touch.mode && e.type === 'touchend') {
      const now = Date.now();
      if (now - lastTap < 330) { back(); lastTap = 0; } else { pointTo(touch.x); lastTap = now; }
    }
    touch = null;
    release();
  };
  track.addEventListener('touchend', touchEnd);
  track.addEventListener('touchcancel', touchEnd);

  const api = {
    el, range, box,
    get value() { return value; },
    set(v, { smooth = false } = {}) {
      value = v;
      if (smooth) glide(v); else if (Math.abs(v - shown) > 1e-9 || !frame) { cancelAnimationFrame(frame); draw(v); }
      drawRest();
    },
    // The slider's far end and the field's largest value (the equity follows the price, a year follows the period).
    setMax(hi, top = hi) { if (scale.hi === hi && max === top) return; scale = { ...scale, hi }; max = top; draw(value); drawRest(); },
    setDefault(v, custom) {
      def = v;
      drawRest();
      const same = Math.abs(value - def) < 1e-9;
      keepBtn.classList.toggle('is-on', custom);
      keepBtn.disabled = same && !custom;
      say(keepBtn, same && custom ? 'ביטול ברירת המחדל האישית' : 'קביעת הערך הנוכחי כברירת מחדל');
    },
    // state: 'free' | 'locked' | 'computed'
    setState(state) {
      held = state !== 'free';
      el.dataset.state = state;
      range.disabled = box.disabled = held;
      if (backBtn) backBtn.disabled = held;
      $('.slider-badge').textContent = state === 'computed' ? 'מחושב' : '';
      if (!lockBtn) return;
      const on = state === 'locked';
      lockBtn.setAttribute('aria-pressed', String(on));
      if (spec.lock === 'goal') lockBtn.lastElementChild.textContent = on ? 'שחרר יעד' : 'נעל יעד';
      say(lockBtn, spec.lock === 'goal' ? (on ? 'שחרור היעד' : 'נעילת היעד וחישוב ערך אחד לפיו') : (on ? 'שחרור הערך' : 'נעילת הערך'));
    },
  };
  draw(value); drawRest();
  if (spec.lock) api.setState('free');
  return api;
}

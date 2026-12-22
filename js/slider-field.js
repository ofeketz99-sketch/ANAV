// One value as a field that is itself the slider: its name, small buttons (lock, keep as default, back to default) and
// the value sit in the box, and the box fills, very lightly, up to a thin soft edge. Dragging anywhere moves the edge; a click on the
// value types an exact one; a double click goes back to the default, which a small notch marks.
import { STEPS, toPos, fromPos, nudge, clamp, parseTyped } from './slider-scale.js';
import { motionOff } from './motion.js';
import { icon } from './icons.js';

const THUMB = 16; // of a plain range input
const EDGE = 14;  // the room the curved edge needs inside the box
const plain = v => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const withUnit = (v, unit) => ('₪$€£'.includes(unit) ? unit + plain(v) : unit === '%' ? plain(v) + '%' : `${plain(v)} ${unit}`);
// Fills any range input up to its thumb.
export function paintRange(el, value = Number(el.value)) {
  const min = Number(el.min), max = Number(el.max), f = max > min ? clamp((value - min) / (max - min), 0, 1) : 0;
  el.style.setProperty('--fill', `calc(${(f * 100).toFixed(3)}% + ${((0.5 - f) * THUMB).toFixed(2)}px)`);
  return f;
}
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="shackle" d="M7 11V7a5 5 0 0 1 10 0v4"/><rect x="3" y="11" width="18" height="11" rx="2"/></svg>';

/**
 * spec: { id, label, unit, min, max, scale, value, def?, lock?: '' | 'value' | 'goal', extra?: HTML shown beside the name }
 * on: { change(value, 'drag' | 'key' | 'type' | 'default'), settle?, keep?(), lock?() }
 */
export function createSliderField(spec, on) {
  const { id, label, unit } = spec;
  let { min, max, scale } = spec, value = spec.value, def = spec.def, shown = value, frame = 0, dragging = false, held = false;
  const el = document.createElement('div');
  el.className = 'slider-row';
  el.dataset.field = id;
  const tool = (cls, inner) => `<button type="button" class="slider-tool ${cls}">${inner}</button>`;
  el.innerHTML = `<div class="slider-track" dir="ltr">
      <svg class="slider-fill" aria-hidden="true"><defs><linearGradient id="fill-${id}"><stop offset="0" class="fill-from"/><stop offset="1" class="fill-to"/></linearGradient></defs>
        <path class="fill-area" fill="url(#fill-${id})"/><path class="edge-halo"/><path class="edge"/></svg>
      ${def === undefined ? '' : '<i class="default-mark"></i>'}
      <input type="range" id="range-${id}" min="0" max="${STEPS}" step="any" />
      <div class="slider-head" dir="rtl">
        <label for="range-${id}">${label}</label>
        <span class="slider-tools">${spec.lock ? tool('tool-lock', LOCK + (spec.lock === 'goal' ? '<span></span>' : '')) : ''}${on.keep ? tool('tool-keep', icon('bookmark')) : ''}${def === undefined ? '' : tool('tool-back', icon('rotate-ccw'))}</span>${spec.extra || ''}
        <span class="slider-badge" aria-hidden="true"></span>
        <span class="slider-value" dir="ltr" title="לחיצה להקלדת ערך מדויק" data-unit="${unit === '%' || unit === 'R' ? 'after' : 'before'}"><span>${unit}</span><input type="text" id="number-${id}" name="${id}" inputmode="decimal" autocomplete="off" aria-label="${label}, הקלדת ערך מדויק (${unit})" />${icon('pencil')}</span>
      </div>
    </div>`;
  const $ = s => el.querySelector(s);
  const range = $('input[type=range]'), box = $('input[type=text]'), mark = $('.default-mark');
  const lockBtn = $('.tool-lock'), keepBtn = $('.tool-keep'), backBtn = $('.tool-back');
  const say = (b, text) => { b.title = text; b.setAttribute('aria-label', `${text}: ${label}`); };

  const track = $('.slider-track'), valueBox = $('.slider-value');
  const [area, halo, edge] = el.querySelectorAll('.slider-fill > path');
  // The fill's edge: almost straight. It bends back a little from the way it moves, then straightens.
  let edgeX = null, bend = 0, settling = 0;
  function drawEdge() {
    const w = track.clientWidth, h = track.clientHeight;
    if (!w) return;
    const x = EDGE / 2 + (w - EDGE) * edgeX, b = bend;
    const curve = `${x.toFixed(2)} -4C${(x - b).toFixed(2)} ${h * 0.35} ${(x - b).toFixed(2)} ${h * 0.65} ${x.toFixed(2)} ${h + 4}`;
    area.setAttribute('d', `M0 -4L${curve}L0 ${h + 4}Z`);
    halo.setAttribute('d', 'M' + curve);
    edge.setAttribute('d', 'M' + curve);
  }
  function paint(pos) {
    const at = clamp(pos / STEPS, 0, 1), moved = edgeX === null ? 0 : (at - edgeX) * track.clientWidth;
    edgeX = at;
    if (moved && !motionOff()) {
      bend = clamp(bend + moved * 0.3, -8, 8);
      if (!settling) settling = requestAnimationFrame(settle);
    }
    drawEdge();
  }
  function settle() {
    bend *= 0.84;
    settling = Math.abs(bend) > 0.15 ? requestAnimationFrame(settle) : 0;
    if (!settling) bend = 0;
    drawEdge();
  }
  new ResizeObserver(drawEdge).observe(track);

  function draw(v) {
    shown = v;
    if (!dragging || held) range.value = toPos(scale, v);
    paint(toPos(scale, v));
    range.setAttribute('aria-valuetext', withUnit(v, unit));
    if (document.activeElement !== box) { box.value = plain(v); }
  }
  function drawRest() {
    if (def === undefined) return;
    const f = toPos(scale, def) / STEPS;
    mark.style.left = `calc(${(f * 100).toFixed(3)}% + ${((0.5 - f) * EDGE).toFixed(2)}px)`;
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
      const t = clamp((now - start) / 240, 0, 1), e = 1 - (1 - t) ** 4;
      if (t >= 1) { draw(to); return; }
      const pos = from + (end - from) * e;
      draw(from === end ? first + (to - first) * e : fromPos(scale, pos));
      range.value = pos; paint(pos);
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
  keepBtn?.addEventListener('click', () => on.keep());
  lockBtn?.addEventListener('click', () => on.lock());
  // On the value: a click types, a drag slides (from where the edge is, without a jump).
  let pull = null;
  valueBox.addEventListener('pointerdown', e => {
    if (box.disabled || document.activeElement === box || e.button) return;
    e.preventDefault();
    pull = { x: e.clientX, from: toPos(scale, value), moved: false };
    valueBox.setPointerCapture(e.pointerId);
  });
  valueBox.addEventListener('pointermove', e => {
    if (!pull || (!pull.moved && Math.abs(e.clientX - pull.x) < 4)) return;
    pull.moved = true;
    slideTo(pull.from + STEPS * (e.clientX - pull.x) / Math.max(1, track.clientWidth - EDGE));
  });
  const letGo = e => {
    if (!pull) return;
    const { moved } = pull;
    pull = null;
    if (moved) release(); else if (e.type === 'pointerup') box.focus();
  };
  valueBox.addEventListener('pointerup', letGo);
  valueBox.addEventListener('pointercancel', letGo);
  box.addEventListener('focus', () => { box.value = String(Number(value.toFixed(4))); box.select(); });
  box.addEventListener('change', () => { const v = parseTyped(box.value); if (Number.isFinite(v)) commit(v, 'type'); });
  box.addEventListener('blur', () => draw(value));
  box.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); box.blur(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.value = String(value); box.blur(); }
  });

  // Touch: a vertical swipe scrolls the page, a sideways one moves the thumb, a tap sets it, two taps go back to the default.
  let touch = null, lastTap = 0;
  function slideTo(pos) {
    range.value = clamp(pos, 0, STEPS);
    range.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const pointTo = x => {
    const r = range.getBoundingClientRect();
    slideTo(STEPS * (x - r.left - EDGE / 2) / Math.max(1, r.width - EDGE));
  };
  track.addEventListener('touchstart', e => {
    if (range.disabled || e.touches.length !== 1 || e.target.closest('.slider-value, .slider-tools')) return;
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
      if (!keepBtn) return;
      const same = Math.abs(value - def) < 1e-9;
      keepBtn.classList.toggle('is-on', custom);
      keepBtn.disabled = same && !custom;
      say(keepBtn, same && custom ? 'ביטול ברירת המחדל האישית' : 'קביעת הערך הנוכחי כברירת מחדל');
    },
    // state: 'free' | 'locked' | 'computed' | 'linked' (it follows a value of another screen; drawn as computed)
    setState(state) {
      const linked = state === 'linked';
      if (linked) state = 'computed';
      held = state !== 'free';
      el.dataset.state = state;
      range.disabled = box.disabled = held;
      if (backBtn) backBtn.disabled = held;
      $('.slider-badge').textContent = linked ? 'מחובר' : state === 'computed' ? 'מחושב' : '';
      if (!lockBtn) return;
      lockBtn.disabled = linked;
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

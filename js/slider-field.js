// One value as a field that is itself the slider: its name, small buttons (lock, keep as default, back to default) and
// the value sit in the box, and the box fills, very lightly, up to a thin soft edge. Dragging anywhere moves the edge from where
// it is, a click brings it there, and a click on the value types an exact one; a double click goes back to the default, which a small notch marks. The range follows the value: dragging past an
// end goes on, and at rest near an end the range is set anew around the value. A long press (or a right click) sets it by hand.
import { STEPS, toPos, fromPos, middleOf, nudge, clamp, parseTyped, stretch, fitScale } from './slider-scale.js';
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
 * spec: { id, label, unit, min, max, scale, value, def?, lock?: '' | 'value' | 'goal', unitBtn?: HTML of a button in place of the unit (another way to set the same thing),
 *   range?: { lo, hi, mid? } the user set, fixed?: the range never changes }
 * on: { change(value, 'drag' | 'key' | 'type' | 'jump' | 'default'), settle?, keep?(), lock?(), range?({ lo, hi, mid? } | null) }
 */
export function createSliderField(spec, on) {
  const { id, label, unit } = spec;
  let { min, max, scale } = spec, value = spec.value, def = spec.def, shown = value, frame = 0, followed = null, dragging = false, held = false;
  const own = r => Number.isFinite(r?.lo) && Number.isFinite(r?.hi) && r.lo < r.hi && r.lo >= min && r.hi <= max && (!scale.log || r.lo > 0);
  let base = scale, custom = !spec.fixed && own(spec.range), asked = null;
  const ends = ({ lo, hi, mid }) => (mid > lo && mid < hi ? { lo, hi, mid } : { lo, hi });
  if (custom) scale = { ...scale, ...ends(spec.range) };
  if (!spec.fixed && (value !== def || value < scale.lo || value > scale.hi)) scale = fitScale(scale, value, min, max, custom);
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
        <span class="slider-name"><label for="range-${id}">${label}</label><span class="slider-hint" dir="ltr"></span></span>
        <span class="slider-tools">${spec.lock ? tool('tool-lock', LOCK + (spec.lock === 'goal' ? '<span></span>' : '')) : ''}${on.keep ? tool('tool-keep', icon('bookmark')) : ''}${def === undefined ? '' : tool('tool-back', icon('rotate-ccw'))}</span>
        <span class="slider-badge" aria-hidden="true"></span>
        <span class="slider-value" dir="ltr" title="לחיצה להקלדת ערך מדויק" data-unit="${unit === '%' || unit === 'R' ? 'after' : 'before'}"><span>${unit}</span><input type="text" id="number-${id}" name="${id}" inputmode="decimal" autocomplete="off" aria-label="${label}, הקלדת ערך מדויק (${unit})" />${icon('pencil')}</span>${spec.unitBtn || ''}
      </div>
    </div><span class="slider-ends" dir="ltr" aria-hidden="true"><b></b><b></b></span>`;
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

  // While it is dragged the edge stays with the pointer, also between two values (a year, a trade).
  function draw(v, pos = dragging && v === followed ? Number(range.value) : toPos(scale, v)) {
    shown = v;
    if (!dragging || held) range.value = pos;
    paint(pos);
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
    const from = (edgeX ?? 0) * STEPS, end = toPos(scale, to), start = performance.now(), first = shown;
    if (motionOff() || (Math.abs(to - first) < 1e-9 && Math.abs(end - from) < 0.5)) { frame = 0; draw(to); return; }
    const step = now => {
      const t = clamp((now - start) / 240, 0, 1), e = 1 - (1 - t) ** 4, pos = from + (end - from) * e;
      if (t >= 1) { frame = 0; draw(to); return; }
      draw(Math.abs(to - first) < 1e-9 ? to : Math.abs(from - end) < 0.5 ? first + (to - first) * e : fromPos(scale, pos), pos);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }
  // The range, once the slider rests. Its new ends show for a moment.
  let endsTimer = 0;
  function rest() {
    if (spec.fixed) { glide(value); return; }
    const next = fitScale(scale, value, min, max, custom);
    if (next === scale) { glide(value); return; }
    const moved = next.lo !== scale.lo || next.hi !== scale.hi;
    useScale(next);
    if (custom) on.range?.(ends(next));
    if (moved || custom) showEnds();
  }
  function useScale(next) { scale = next; glide(value); drawRest(); }
  function showEnds() {
    const { lo, hi, mid } = ends(scale);
    el.querySelector('.slider-ends').innerHTML = [lo, mid, hi].filter(v => v !== undefined).map(v => `<b>${withUnit(v, unit)}</b>`).join('');
    el.classList.add('shows-ends');
    clearTimeout(endsTimer);
    endsTimer = setTimeout(() => el.classList.remove('shows-ends'), 1600);
  }
  const commit = (v, how) => on.change(clamp(v, min, max), how);

  range.addEventListener('input', () => {
    if (!dragging) { dragging = true; el.classList.add('is-dragging'); cancelAnimationFrame(frame); }
    let v = fromPos(scale, Number(range.value));
    // A default between two steps is still reachable by dragging: the thumb catches on its mark.
    if (def !== undefined && Math.abs(toPos(scale, def) - Number(range.value)) < 3) v = def;
    followed = v;
    if (v !== value) commit(v, 'drag'); else draw(v);
  });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('is-dragging');
    on.settle?.();
    rest();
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
    rest();
  });
  const back = () => { if (def !== undefined && !range.disabled) commit(def, 'default'); };
  range.addEventListener('dblclick', back);
  backBtn?.addEventListener('click', back);
  keepBtn?.addEventListener('click', () => on.keep());
  lockBtn?.addEventListener('click', () => on.lock());
  // Anywhere on the box, a drag moves the edge from where it is, by as much as the pointer moved. A click brings the
  // edge to that spot; on the value, it types.
  function slideTo(pos) {
    range.value = clamp(pos, 0, STEPS);
    range.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const puller = x => {
    let at = toPos(scale, value), last = x;
    return to => {
      // Past an end the range stretches, and nothing piles up: turning back moves the edge at once.
      at += STEPS * (to - last) / Math.max(1, track.clientWidth - EDGE);
      if (!spec.fixed) scale = stretch(scale, at, min, max);
      at = clamp(at, 0, STEPS);
      last = to;
      slideTo(at);
    };
  };
  const pointTo = x => {
    const r = range.getBoundingClientRect(), pos = clamp(STEPS * (x - r.left - EDGE / 2) / Math.max(1, r.width - EDGE), 0, STEPS);
    const v = def !== undefined && Math.abs(toPos(scale, def) - pos) < 3 ? def : fromPos(scale, pos);
    if (v !== value) commit(v, 'jump');
  };
  // A long press, a right click or the menu key: the range, by hand.
  let holding = 0;
  function hold(stop) { clearTimeout(holding); if (!spec.fixed) holding = setTimeout(() => { stop(); openRange(); }, 500); }
  if (!spec.fixed) track.addEventListener('contextmenu', e => {
    if (range.disabled || document.activeElement === box) return;
    e.preventDefault();
    clearTimeout(holding); pull = null;
    openRange();
  });
  function openRange() {
    document.querySelector('.range-pop:popover-open')?.close();
    const pop = document.createElement('div'), show = v => String(Number(v.toFixed(4)));
    pop.className = 'range-pop'; pop.popover = 'manual'; pop.tabIndex = -1;
    pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'טווח הסליידר: ' + label);
    pop.innerHTML = `<strong>טווח הסליידר</strong><div><label>מ־<input type="text" inputmode="decimal" dir="ltr" value="${show(scale.lo)}"></label><label title="הערך שיעמוד באמצע הסליידר. ריק: לפי הקצוות">מרכז<input type="text" inputmode="decimal" dir="ltr" value="${show(middleOf(scale))}"></label><label>עד<input type="text" inputmode="decimal" dir="ltr" value="${show(scale.hi)}"></label></div>
      <p role="alert"></p><div><button type="button" class="btn-primary" data-do="save">שמירה</button><button type="button" class="btn-ghost" data-do="auto">אוטומטי</button></div>`;
    document.body.append(pop);
    pop.showPopover();
    const at = el.getBoundingClientRect(), size = { width: pop.offsetWidth, height: pop.offsetHeight }; // its own size: it is still growing
    pop.style.left = clamp(at.left + (at.width - size.width) / 2, 8, Math.max(8, innerWidth - size.width - 8)) + 'px';
    pop.style.top = (at.bottom + 6 + size.height > innerHeight ? Math.max(8, at.top - size.height - 6) : at.bottom + 6) + 'px';
    // Until it is typed, the middle follows the two ends.
    const [from, middle, to] = pop.querySelectorAll('input');
    let ownMid = ends(scale).mid !== undefined;
    const endsNow = () => ({ lo: clamp(parseTyped(from.value), min, max), hi: clamp(parseTyped(to.value), min, max) });
    pop.addEventListener('input', e => {
      if (e.target === middle) { ownMid = middle.value.trim() !== ''; return; }
      if (!ownMid && own(endsNow())) middle.value = show(middleOf({ ...base, ...endsNow() }));
    });
    const outside = e => { if (!pop.contains(e.target)) pop.close(); }, gone = () => pop.close();
    pop.close = () => { if (pop.matches(':popover-open')) pop.hidePopover(); setTimeout(() => pop.remove(), 400); document.removeEventListener('pointerdown', outside, true); removeEventListener('scroll', gone); removeEventListener('hashchange', gone); };
    document.addEventListener('pointerdown', outside, true); addEventListener('scroll', gone); addEventListener('hashchange', gone);
    const save = () => {
      const next = endsNow();
      if (!own(next)) { pop.querySelector('p').textContent = `צריך שני מספרים, מהקטן לגדול, בין ${plain(min)} ל־${plain(max)}.`; return; }
      if (ownMid) {
        next.mid = parseTyped(middle.value);
        if (!(next.mid > next.lo && next.mid < next.hi)) { pop.querySelector('p').textContent = `המרכז צריך להיות בין ${plain(next.lo)} ל־${plain(next.hi)}.`; return; }
      }
      custom = true;
      useScale({ ...base, ...next });
      on.range?.(next);
      pop.close(); range.focus({ preventScroll: true }); showEnds();
    };
    pop.addEventListener('click', e => {
      const what = e.target.closest('[data-do]')?.dataset.do;
      if (what === 'save') save();
      if (what !== 'auto') return;
      custom = false;
      useScale(fitScale(base, value, min, max));
      on.range?.(null);
      pop.close(); range.focus({ preventScroll: true }); showEnds();
    });
    pop.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); save(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); pop.close(); range.focus({ preventScroll: true }); }
    });
    pop.focus({ preventScroll: true });
  }
  let pull = null;
  function grab(target, tap) {
    target.addEventListener('pointerdown', e => {
      if (range.disabled || e.button) return;
      if (target === range ? e.pointerType === 'touch' : document.activeElement === box) return; // touch on the box: below
      e.preventDefault();
      if (target === range) range.focus({ preventScroll: true });
      pull = { x: e.clientX, move: null };
      hold(() => { pull = null; });
      target.setPointerCapture(e.pointerId);
    });
    target.addEventListener('pointermove', e => {
      if (!pull || (!pull.move && Math.abs(e.clientX - pull.x) < 4)) return;
      clearTimeout(holding);
      pull.move ??= puller(e.clientX);
      pull.move(e.clientX);
    });
    const letGo = e => {
      clearTimeout(holding);
      if (!pull) return;
      const { move, x } = pull;
      pull = null;
      if (move) release(); else if (e.type === 'pointerup') tap(x);
    };
    target.addEventListener('pointerup', letGo);
    target.addEventListener('pointercancel', letGo);
  }
  grab(range, pointTo);
  grab(valueBox, () => box.focus());
  box.addEventListener('focus', () => { box.value = String(Number(value.toFixed(4))); box.select(); });
  box.addEventListener('change', () => { const v = parseTyped(box.value); if (Number.isFinite(v)) { commit(v, 'type'); cancelAnimationFrame(frame); draw(value); rest(); } });
  box.addEventListener('blur', () => draw(value));
  box.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); box.blur(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.value = String(value); box.blur(); }
  });

  // Touch: a vertical swipe scrolls the page, a sideways one moves the edge from where it is, a tap brings it there, two taps go back to the default.
  let touch = null, lastTap = 0;
  track.addEventListener('touchstart', e => {
    if (range.disabled || e.touches.length !== 1 || e.target.closest('.slider-value, .slider-tools, .unit-btn')) return;
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, mode: '' };
    hold(() => { touch = null; });
    e.preventDefault();
  }, { passive: false });
  track.addEventListener('touchmove', e => {
    if (!touch) return;
    const { clientX: x, clientY: y } = e.touches[0], dx = x - touch.x, dy = y - touch.y;
    if (!touch.mode && Math.hypot(dx, dy) > 8) { clearTimeout(holding); touch.mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'slide' : 'scroll'; touch.last = y; touch.move = puller(x); }
    if (touch.mode === 'slide') touch.move(x);
    if (touch.mode === 'scroll') { scrollBy(0, touch.last - y); touch.last = y; }
    e.preventDefault();
  }, { passive: false });
  const touchEnd = e => {
    clearTimeout(holding);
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
      // Set from elsewhere to a value the range does not reach (an undo, a scenario, a line dragged on the chart).
      if (!dragging && !spec.fixed && (v < scale.lo || v > scale.hi)) scale = fitScale(scale, v, min, max, custom);
      if (smooth) glide(v); else if (Math.abs(v - shown) > 1e-9 || !frame) { cancelAnimationFrame(frame); draw(v); }
      drawRest();
    },
    // The same value in other units, under its name (a percent of the account in money, a distance as a price).
    setHint(text = '') { const h = $('.slider-hint'); if (h.textContent !== text) h.textContent = text; },
    // The slider's far end and the field's largest value (the equity follows the price, a year follows the period).
    setMax(hi, top = hi) {
      if (asked === hi + '|' + top || (!asked && base.hi === hi && max === top)) return;
      asked = hi + '|' + top;
      const plainRange = !custom && scale.lo === base.lo && scale.hi === base.hi;
      base = { ...base, hi }; max = top;
      scale = plainRange ? base : { ...scale, hi: Math.max(Math.min(scale.hi, top), scale.lo + scale.step) };
      draw(value); drawRest();
    },
    setDefault(v, custom) {
      def = v;
      drawRest();
      if (!keepBtn) return;
      const same = Math.abs(value - def) < 1e-9;
      keepBtn.classList.toggle('is-on', custom);
      mark.classList.toggle('is-own', custom);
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

// Topping Speed: touch input.
// Floating joystick (left 40% of the screen), camera drag (the rest), multi-touch
// tracking by touch ID, three-finger tap detection and a tap helper for HTML buttons.
// Phase 1 adds the gameplay button cluster, layout presets and the left-handed option.

import { CONFIG } from '../config.js';

const T = CONFIG.TOUCH;
const G = CONFIG.GESTURE;

export const OWNER = Object.freeze({ NONE: 'none', JOYSTICK: 'joystick', CAMERA: 'camera' });

// Live input, read by the game every fixed step. Never reallocated.
export const input = {
  move: {
    x: 0,            // -1 (left) .. 1 (right), after dead zone and full-speed remap
    y: 0,            // -1 (back) .. 1 (forward / up on screen)
    magnitude: 0,    // 0 .. 1
    rawMagnitude: 0, // thumb distance / radius, before the remap
    angleDeg: 0,     // 0 = up, 90 = right, clockwise
    active: false,
  },
  look: {
    dx: 0,           // CSS px of camera drag since the last consumeLook()
    dy: 0,
    totalX: 0,       // lifetime totals, for the debug panel
    totalY: 0,
    active: false,
  },
  touchCount: 0,     // fingers currently tracked on the game surface
};

// One record per finger, pooled so nothing is allocated while playing.
const records = [];
for (let i = 0; i < T.maxTouches; i++) {
  records.push({ inUse: false, id: -1, owner: OWNER.NONE, startX: 0, startY: 0, x: 0, y: 0, startTime: 0, marker: null });
}

let layer = null;
let enabled = true;
let scale = 1;
let radiusPx = T.joystickRadius;

let joystickId = -1;
let cameraId = -1;
let baseX = 0;
let baseY = 0;
let joyFull = false;

let joyEl = null;
let knobEl = null;
let markersEl = null;
let showMarkers = CONFIG.DEBUG.showTouchMarkers;

const threeFingerListeners = [];

// ---------- Setup ----------

export function initTouch(touchLayer, uiLayer) {
  layer = touchLayer;
  joyEl = uiLayer.querySelector('#joystick');
  knobEl = joyEl.querySelector('.joy-knob');
  markersEl = uiLayer.querySelector('#touch-markers');

  for (let i = 0; i < records.length; i++) {
    const m = document.createElement('div');
    m.className = 'touch-marker hidden';
    markersEl.appendChild(m);
    records[i].marker = m;
  }

  const active = { passive: false };
  layer.addEventListener('touchstart', onStart, active);
  layer.addEventListener('touchmove', onMove, active);
  layer.addEventListener('touchend', onEnd, active);
  layer.addEventListener('touchcancel', onEnd, active);

  // Three-finger tap watches every touch on the page, including over the UI.
  const watch = { passive: true, capture: true };
  window.addEventListener('touchstart', tapStart, watch);
  window.addEventListener('touchmove', tapMove, watch);
  window.addEventListener('touchend', tapEnd, watch);
  window.addEventListener('touchcancel', tapCancel, watch);

  window.addEventListener('blur', resetTouch);
}

// Called when the UI scale changes.
export function setTouchScale(s) {
  scale = s;
  radiusPx = T.joystickRadius * s;
  joyEl.style.setProperty('--joy-r', radiusPx + 'px');
  joyEl.style.setProperty('--knob-r', T.knobRadius * s + 'px');
}

// Game input on or off (off while paused or on a menu). Releases everything held.
export function setTouchEnabled(on) {
  enabled = on;
  if (!on) resetTouch();
}

export function setShowTouchMarkers(on) {
  showMarkers = on;
  for (let i = 0; i < records.length; i++) updateMarker(records[i]);
}
export function getShowTouchMarkers() {
  return showMarkers;
}

// Returns accumulated camera drag and clears it. Writes into `out` to avoid allocations.
export function consumeLook(out) {
  out.x = input.look.dx;
  out.y = input.look.dy;
  input.look.dx = 0;
  input.look.dy = 0;
  return out;
}

// Releases every finger (pause, blur, orientation change, lost touchend).
export function resetTouch() {
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.inUse) release(r);
  }
  input.look.dx = 0;
  input.look.dy = 0;
}

// For the debug panel: calls fn(record) for every tracked finger.
export function forEachTouch(fn) {
  for (let i = 0; i < records.length; i++) if (records[i].inUse) fn(records[i]);
}

export function onThreeFingerTap(fn) {
  threeFingerListeners.push(fn);
}

// ---------- Game surface touches ----------

function findRecord(id) {
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.inUse && r.id === id) return r;
  }
  return null;
}

function allocRecord(id) {
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (!r.inUse) {
      r.inUse = true;
      r.id = id;
      return r;
    }
  }
  return null;
}

function onStart(e) {
  if (e.cancelable) e.preventDefault();
  const zoneX = window.innerWidth * T.joystickZone;
  const now = performance.now();
  const list = e.changedTouches;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (findRecord(t.identifier)) continue;
    const r = allocRecord(t.identifier);
    if (!r) continue; // more fingers than the pool holds
    r.startX = r.x = t.clientX;
    r.startY = r.y = t.clientY;
    r.startTime = now;
    r.owner = OWNER.NONE;
    // Phase 1: the button cluster is hit-tested here, before the joystick and camera zones.
    if (enabled) {
      if (t.clientX < zoneX) {
        if (joystickId === -1) {
          r.owner = OWNER.JOYSTICK;
          joystickId = r.id;
          startJoystick(t.clientX, t.clientY);
        }
      } else if (cameraId === -1) {
        r.owner = OWNER.CAMERA;
        cameraId = r.id;
        input.look.active = true;
      }
    }
    input.touchCount++;
    updateMarker(r);
  }
}

function onMove(e) {
  if (e.cancelable) e.preventDefault();
  const list = e.changedTouches;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    const r = findRecord(t.identifier);
    if (!r) continue;
    const x = t.clientX;
    const y = t.clientY;
    if (r.owner === OWNER.JOYSTICK) {
      moveJoystick(x, y);
    } else if (r.owner === OWNER.CAMERA) {
      input.look.dx += x - r.x;
      input.look.dy += y - r.y;
      input.look.totalX += x - r.x;
      input.look.totalY += y - r.y;
    }
    r.x = x;
    r.y = y;
    updateMarker(r);
  }
}

function onEnd(e) {
  if (e.cancelable) e.preventDefault();
  const list = e.changedTouches;
  for (let i = 0; i < list.length; i++) {
    const r = findRecord(list[i].identifier);
    if (r) release(r);
  }
}

function release(r) {
  if (r.owner === OWNER.JOYSTICK && joystickId === r.id) endJoystick();
  if (r.owner === OWNER.CAMERA && cameraId === r.id) {
    cameraId = -1;
    input.look.active = false;
  }
  r.inUse = false;
  r.id = -1;
  r.owner = OWNER.NONE;
  if (input.touchCount > 0) input.touchCount--;
  updateMarker(r);
}

// ---------- Floating joystick ----------

function startJoystick(x, y) {
  baseX = x;
  baseY = y;
  joyEl.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
  knobEl.style.transform = 'translate3d(0,0,0)';
  joyEl.classList.remove('hidden');
  setJoyFull(false);
  input.move.active = true;
  writeMove(0, 0, 0, 0);
}

function moveJoystick(x, y) {
  let dx = x - baseX;
  let dy = y - baseY;
  let dist = Math.sqrt(dx * dx + dy * dy);

  if (T.followThumb && dist > radiusPx) {
    // Drag the base along so the thumb stays on the rim.
    const k = (dist - radiusPx) / dist;
    baseX += dx * k;
    baseY += dy * k;
    dx = x - baseX;
    dy = y - baseY;
    dist = radiusPx;
    joyEl.style.transform = 'translate3d(' + baseX + 'px,' + baseY + 'px,0)';
  }

  const clamped = dist < radiusPx ? dist : radiusPx;
  const nx = dist > 0 ? dx / dist : 0;
  const ny = dist > 0 ? dy / dist : 0;
  knobEl.style.transform = 'translate3d(' + nx * clamped + 'px,' + ny * clamped + 'px,0)';

  const raw = clamped / radiusPx;
  // 10% dead zone, full speed past 85%.
  let m = (raw - T.deadZone) / (T.fullSpeedAt - T.deadZone);
  if (m < 0) m = 0;
  else if (m > 1) m = 1;

  writeMove(nx * m, -ny * m, m, raw);
  setJoyFull(raw >= T.fullSpeedAt);
}

function endJoystick() {
  joystickId = -1;
  joyEl.classList.add('hidden');
  input.move.active = false;
  writeMove(0, 0, 0, 0);
}

function writeMove(x, y, m, raw) {
  const mv = input.move;
  mv.x = x;
  mv.y = y;
  mv.magnitude = m;
  mv.rawMagnitude = raw;
  if (m > 0) {
    let a = Math.atan2(x, y) * (180 / Math.PI);
    if (a < 0) a += 360;
    mv.angleDeg = a;
  }
}

function setJoyFull(full) {
  if (full === joyFull) return;
  joyFull = full;
  joyEl.classList.toggle('full', full);
}

// ---------- Debug touch markers ----------

function updateMarker(r) {
  const m = r.marker;
  if (!m) return;
  if (!showMarkers || !r.inUse) {
    if (!m.classList.contains('hidden')) m.classList.add('hidden');
    return;
  }
  m.className = 'touch-marker ' + r.owner;
  m.textContent = String(r.id % 1000);
  m.style.transform = 'translate3d(' + r.x + 'px,' + r.y + 'px,0)';
}

// ---------- Three-finger tap ----------

const tap = {
  active: false,
  firstTime: 0,
  maxCount: 0,
  ids: new Array(T.maxTouches).fill(-1),
  xs: new Array(T.maxTouches).fill(0),
  ys: new Array(T.maxTouches).fill(0),
};

function tapSlot(id) {
  for (let i = 0; i < tap.ids.length; i++) if (tap.ids[i] === id) return i;
  return -1;
}

function tapStart(e) {
  const now = performance.now();
  // A new gesture starts only when no other finger was already down.
  if (e.touches.length === e.changedTouches.length) {
    tap.active = true;
    tap.firstTime = now;
    tap.maxCount = 0;
    tap.ids.fill(-1);
  }
  if (!tap.active) return;
  if (now - tap.firstTime > G.threeFingerMaxSpreadMs) {
    tap.active = false;
    return;
  }
  const list = e.changedTouches;
  for (let i = 0; i < list.length; i++) {
    const free = tapSlot(-1);
    if (free === -1) break;
    tap.ids[free] = list[i].identifier;
    tap.xs[free] = list[i].clientX;
    tap.ys[free] = list[i].clientY;
  }
  if (e.touches.length > tap.maxCount) tap.maxCount = e.touches.length;
  if (tap.maxCount > 3) tap.active = false;
}

function tapMove(e) {
  if (!tap.active) return;
  const limit = G.threeFingerMaxMovePx;
  const list = e.changedTouches;
  for (let i = 0; i < list.length; i++) {
    const s = tapSlot(list[i].identifier);
    if (s === -1) continue;
    const dx = list[i].clientX - tap.xs[s];
    const dy = list[i].clientY - tap.ys[s];
    if (dx * dx + dy * dy > limit * limit) {
      tap.active = false;
      return;
    }
  }
}

function tapEnd(e) {
  if (!tap.active || e.touches.length > 0) return;
  tap.active = false;
  if (tap.maxCount === 3 && performance.now() - tap.firstTime <= G.threeFingerMaxTimeMs) {
    for (let i = 0; i < threeFingerListeners.length; i++) threeFingerListeners[i]();
  }
}

function tapCancel() {
  tap.active = false;
}

// ---------- Tap helper for HTML buttons ----------

// Calls handler when a finger lifts inside el without having dragged away.
// Adds the .pressed class while held. Works inside .scrollable panels.
export function bindTap(el, handler) {
  let id = -1;
  let sx = 0;
  let sy = 0;
  const slop = 14;

  const find = (list) => {
    for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
    return null;
  };
  const cancel = () => {
    id = -1;
    el.classList.remove('pressed');
  };

  el.addEventListener('touchstart', (e) => {
    const inScroller = !!el.closest('.scrollable');
    if (e.cancelable && !inScroller) e.preventDefault();
    if (id !== -1) return;
    const t = e.changedTouches[0];
    id = t.identifier;
    sx = t.clientX;
    sy = t.clientY;
    el.classList.add('pressed');
  }, { passive: false });

  el.addEventListener('touchmove', (e) => {
    const t = find(e.changedTouches);
    if (!t) return;
    const dx = t.clientX - sx;
    const dy = t.clientY - sy;
    if (dx * dx + dy * dy > slop * slop) cancel();
  }, { passive: true });

  el.addEventListener('touchend', (e) => {
    const t = find(e.changedTouches);
    if (!t) return;
    if (e.cancelable) e.preventDefault();
    cancel();
    const r = el.getBoundingClientRect();
    if (t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom) {
      handler(e);
    }
  }, { passive: false });

  el.addEventListener('touchcancel', cancel);
}

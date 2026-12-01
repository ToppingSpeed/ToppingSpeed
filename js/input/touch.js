// Topping Speed: touch input.
// Floating joystick, camera drag, the gameplay button cluster (Standard and Wide
// layouts, left-handed mirroring), multi-touch tracking by touch ID, three-finger
// tap detection and a tap helper for HTML buttons.
//
// Every finger is claimed when it lands: a button first, then the joystick zone
// (left 40%, or right 40% left-handed), then camera drag. Only buttons act, so a
// camera drag can never press Jump.

import { CONFIG } from '../config.js';
import { settings, onSettingsChange } from '../settings.js';
import { platform } from '../platform.js';
import { pressAction, releaseAction, dragAction } from './actions.js';

const T = CONFIG.TOUCH;
const G = CONFIG.GESTURE;
const B = CONFIG.BUTTONS;

export const OWNER = Object.freeze({ NONE: 'none', JOYSTICK: 'joystick', CAMERA: 'camera', BUTTON: 'button' });

// Live input, read by the game. Never reallocated.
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

// ---------- Buttons ----------

// Gameplay buttons. Labels are what players see.
const BUTTON_DEFS = [
  { id: 'jump', label: 'JUMP', group: 'cluster' },
  { id: 'throw', label: 'THROW', group: 'cluster' },
  { id: 'dash', label: 'DASH', group: 'cluster' },
  { id: 'slide', label: 'SLIDE', group: 'cluster' },
  { id: 'tool1', label: '', group: 'cluster' },
  { id: 'tool2', label: '', group: 'cluster' },
  { id: 'interact', label: 'HIDE', group: 'cluster', hidden: true }, // only near hide spots (Phase 5)
  { id: 'pause', label: '', group: 'top' },
  { id: 'emote', label: '', group: 'top', hidden: true },          // online only (Phase 10)
];

const buttons = {};
const buttonList = [];
let buttonsEl = null;
let buttonsVisible = false;
let activePreset = 'standard';

// ---------- Finger records (pooled) ----------

const records = [];
for (let i = 0; i < T.maxTouches; i++) {
  records.push({ inUse: false, id: -1, owner: OWNER.NONE, button: null, startX: 0, startY: 0, x: 0, y: 0, startTime: 0, marker: null });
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

  buttonsEl = document.createElement('div');
  buttonsEl.id = 'buttons';
  buttonsEl.className = 'hidden';
  uiLayer.insertBefore(buttonsEl, joyEl);
  for (const def of BUTTON_DEFS) {
    const el = document.createElement('div');
    el.className = 'touch-btn btn-' + def.id;
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = def.label;
    el.appendChild(label);
    buttonsEl.appendChild(el);
    const b = { id: def.id, def, el, label, cx: 0, cy: 0, r: 0, shown: !def.hidden, touchId: -1, flags: {} };
    el.classList.toggle('hidden', !b.shown);
    buttons[def.id] = b;
    buttonList.push(b);
  }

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

  onSettingsChange((key) => {
    if (key === 'leftHanded') resetTouch();
    if (key === 'leftHanded' || key === 'layoutPreset' || key === 'buttonSize' || key === 'buttonOpacity') layoutButtons();
  });
}

// Called when the UI scale or window size changes.
export function setTouchScale(s) {
  scale = s;
  radiusPx = T.joystickRadius * s;
  joyEl.style.setProperty('--joy-r', radiusPx + 'px');
  joyEl.style.setProperty('--knob-r', T.knobRadius * s + 'px');
  layoutButtons();
}

// Game input on or off (off while paused or on a menu). Releases everything held.
export function setTouchEnabled(on) {
  enabled = on;
  if (!on) resetTouch();
}

// Shows or hides the whole button cluster.
export function setButtonsVisible(on) {
  buttonsVisible = on;
  if (buttonsEl) buttonsEl.classList.toggle('hidden', !on);
}

// Shows or hides one button (context buttons, tool slots).
export function setButtonShown(id, on) {
  const b = buttons[id];
  if (!b || b.shown === on) return;
  b.shown = on;
  b.el.classList.toggle('hidden', !on);
  if (!on && b.touchId !== -1) {
    const r = findRecord(b.touchId);
    if (r) release(r);
  }
}

// Adds or removes a CSS state on a button: 'ring' (roll needed), 'cooldown', 'empty'.
export function setButtonFlag(id, flag, on) {
  const b = buttons[id];
  if (!b || !!b.flags[flag] === on) return;
  b.flags[flag] = on;
  b.el.classList.toggle(flag, on);
}

export function setButtonLabel(id, text) {
  const b = buttons[id];
  if (b && b.label.textContent !== text) b.label.textContent = text;
}

// 'standard' or 'wide': the preset in use after resolving 'auto'.
export function getActivePreset() {
  return activePreset;
}

function resolvePreset() {
  const p = settings.layoutPreset;
  if (p === 'standard' || p === 'wide') return p;
  return platform.shortSide >= B.widePresetMinShortSide ? 'wide' : 'standard';
}

export function layoutButtons() {
  if (!buttonsEl) return;
  activePreset = resolvePreset();
  const preset = B.presets[activePreset];
  const left = settings.leftHanded;
  const w = platform.width || window.innerWidth;
  const h = platform.height || window.innerHeight;
  const safe = platform.safe;
  const s = scale * settings.buttonSize;

  document.body.classList.toggle('left-handed', left);
  buttonsEl.style.setProperty('--btn-opacity', String(settings.buttonOpacity));

  for (let i = 0; i < buttonList.length; i++) {
    const b = buttonList[i];
    const top = b.def.group === 'top';
    const p = top ? B.top[b.id] : preset[b.id];
    const fromSide = p.x * s;
    b.cx = left ? safe.left + fromSide : w - safe.right - fromSide;
    b.cy = top ? safe.top + p.y * s : h - safe.bottom - p.y * s;
    b.r = (p.size * s) / 2;
    const d = b.r * 2;
    b.el.style.width = d + 'px';
    b.el.style.height = d + 'px';
    b.el.style.fontSize = Math.round(d * 0.2) + 'px';
    b.el.style.transform = 'translate3d(' + (b.cx - b.r) + 'px,' + (b.cy - b.r) + 'px,0)';
  }
}

function hitButton(x, y) {
  if (!buttonsVisible) return null;
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < buttonList.length; i++) {
    const b = buttonList[i];
    if (!b.shown || b.touchId !== -1) continue;
    const dx = x - b.cx;
    const dy = y - b.cy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= b.r * B.hitScale && d < bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

// ---------- Misc public API ----------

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

function inJoystickZone(x) {
  const w = window.innerWidth;
  return settings.leftHanded ? x > w * (1 - T.joystickZone) : x < w * T.joystickZone;
}

function onStart(e) {
  if (e.cancelable) e.preventDefault();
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
    r.button = null;
    if (enabled) {
      const b = hitButton(t.clientX, t.clientY);
      if (b) {
        r.owner = OWNER.BUTTON;
        r.button = b;
        b.touchId = r.id;
        b.el.classList.add('down');
        pressAction(b.id);
      } else if (inJoystickZone(t.clientX)) {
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
    } else if (r.owner === OWNER.BUTTON && r.button) {
      // A held button stays held when the thumb slides off it (Throw aims this way).
      dragAction(r.button.id, x - r.startX, y - r.startY);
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
  if (r.owner === OWNER.BUTTON && r.button) {
    const b = r.button;
    b.touchId = -1;
    b.el.classList.remove('down');
    releaseAction(b.id);
  }
  r.inUse = false;
  r.id = -1;
  r.owner = OWNER.NONE;
  r.button = null;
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

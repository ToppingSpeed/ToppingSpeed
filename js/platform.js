// Topping Speed: iPad platform glue.
// Window size and orientation checks, UI scale, safe-area insets, blocking browser
// gestures (zoom, scroll, long-press, pull-to-refresh), visibility and Screen Wake Lock.

import { CONFIG } from './config.js';

const UI = CONFIG.UI;

// Read-only for other modules. Updated by updateLayout().
export const platform = {
  width: 0,                // CSS px
  height: 0,
  shortSide: 0,
  uiScale: 1,
  devicePixelRatio: 1,
  deviceLandscape: true,   // how the iPad itself is held
  standalone: false,       // launched from the Home Screen
  safe: { top: 0, right: 0, bottom: 0, left: 0 },
  // Reasons the game can't run right now: 'portrait', 'narrow', 'hidden'.
  blockedBy: new Set(),
  get blocked() { return this.blockedBy.size > 0; },
  wakeLock: 'not requested', // 'unsupported' | 'on' | 'off' | 'failed: ...'
};

let onLayout = null;
let onBlockChange = null;
let safeProbe = null;
let settleTimer = 0;

// ---------- Setup ----------

export function initPlatform(handlers) {
  onLayout = handlers.onLayout || null;
  onBlockChange = handlers.onBlockChange || null;

  platform.standalone =
    window.navigator.standalone === true ||
    matchMedia('(display-mode: fullscreen)').matches ||
    matchMedia('(display-mode: standalone)').matches;

  // Hidden element whose padding reads back the env(safe-area-inset-*) values.
  safeProbe = document.createElement('div');
  safeProbe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
  document.body.appendChild(safeProbe);

  blockBrowserGestures();

  const relayout = () => scheduleLayout();
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', relayout);
  if (screen.orientation && screen.orientation.addEventListener) {
    screen.orientation.addEventListener('change', relayout);
  }
  if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', () => setBlocked('hidden', true));
  window.addEventListener('pageshow', onVisibility);

  updateLayout();
  onVisibility();
}

// ---------- Layout ----------

function scheduleLayout() {
  updateLayout();
  // iPadOS reports stale sizes for a moment after a rotation, so check again.
  clearTimeout(settleTimer);
  settleTimer = setTimeout(updateLayout, UI.resizeSettleMs);
}

function readDeviceLandscape(w, h) {
  const so = screen.orientation;
  if (so && typeof so.type === 'string') return so.type.indexOf('landscape') === 0;
  if (typeof window.orientation === 'number') return Math.abs(window.orientation) === 90;
  return w >= h;
}

export function updateLayout() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  platform.width = w;
  platform.height = h;
  platform.shortSide = Math.min(w, h);
  platform.devicePixelRatio = window.devicePixelRatio || 1;
  platform.deviceLandscape = readDeviceLandscape(w, h);

  const scale = Math.min(UI.maxScale, Math.max(UI.minScale, platform.shortSide / UI.referenceShortSide));
  platform.uiScale = scale;
  document.documentElement.style.setProperty('--s', scale.toFixed(3));

  if (safeProbe) {
    const cs = getComputedStyle(safeProbe);
    platform.safe.top = parseFloat(cs.paddingTop) || 0;
    platform.safe.right = parseFloat(cs.paddingRight) || 0;
    platform.safe.bottom = parseFloat(cs.paddingBottom) || 0;
    platform.safe.left = parseFloat(cs.paddingLeft) || 0;
  }

  // Portrait iPad: "Turn your iPad sideways".
  // Landscape iPad but a narrow window (Split View, Slide Over, Stage Manager): "Make Topping Speed full screen".
  const portrait = !platform.deviceLandscape;
  setBlocked('portrait', portrait, true);
  setBlocked('narrow', !portrait && w < UI.narrowWindowWidth, true);
  emitBlockChange();

  if (onLayout) onLayout(platform);
}

// ---------- Blocking reasons ----------

let blockDirty = false;

function setBlocked(reason, on, deferEmit) {
  const had = platform.blockedBy.has(reason);
  if (on === had) return;
  if (on) platform.blockedBy.add(reason);
  else platform.blockedBy.delete(reason);
  blockDirty = true;
  if (!deferEmit) emitBlockChange();
}

function emitBlockChange() {
  if (!blockDirty) return;
  blockDirty = false;
  if (onBlockChange) onBlockChange(platform.blockedBy);
}

function onVisibility() {
  const hidden = document.visibilityState === 'hidden';
  setBlocked('hidden', hidden);
  if (!hidden && wakeLockWanted) requestWakeLock();
}

// ---------- Browser gestures ----------

function allowsDefault(target) {
  return !!(target && target.closest && target.closest('.allow-default'));
}
function allowsScroll(target) {
  return !!(target && target.closest && target.closest('.scrollable, .allow-default'));
}

function blockBrowserGestures() {
  const active = { passive: false };

  // Stops double-tap zoom, the long-press magnifier and text selection.
  document.addEventListener('touchstart', (e) => {
    if (e.cancelable && !allowsScroll(e.target)) e.preventDefault();
  }, active);

  // Stops scrolling, rubber-banding, pinch zoom and pull-to-refresh.
  document.addEventListener('touchmove', (e) => {
    if (e.cancelable && !allowsScroll(e.target)) e.preventDefault();
  }, active);

  // Stops synthetic clicks and double-tap zoom; UI buttons use bindTap() instead.
  document.addEventListener('touchend', (e) => {
    if (e.cancelable && !allowsDefault(e.target)) e.preventDefault();
  }, active);

  // Safari's own pinch and rotate gestures.
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  document.addEventListener('gesturestart', stop, active);
  document.addEventListener('gesturechange', stop, active);
  document.addEventListener('gestureend', stop, active);
  document.addEventListener('dblclick', stop, active);
  document.addEventListener('contextmenu', stop, active);
  document.addEventListener('selectstart', (e) => {
    if (!allowsDefault(e.target)) e.preventDefault();
  });
}

// ---------- Screen Wake Lock ----------

let wakeLockWanted = false;
let wakeSentinel = null;
let wakePending = false;

// Keeps the screen awake mid-shift. Safe to call often.
export async function requestWakeLock() {
  wakeLockWanted = true;
  if (!('wakeLock' in navigator)) {
    platform.wakeLock = 'unsupported';
    return;
  }
  if (wakeSentinel || wakePending || document.visibilityState !== 'visible') return;
  wakePending = true;
  try {
    wakeSentinel = await navigator.wakeLock.request('screen');
    platform.wakeLock = 'on';
    wakeSentinel.addEventListener('release', () => {
      wakeSentinel = null;
      platform.wakeLock = 'off';
    });
  } catch (err) {
    platform.wakeLock = 'failed: ' + (err && err.name ? err.name : 'error');
  } finally {
    wakePending = false;
  }
}

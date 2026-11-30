// Topping Speed: FPS counter (top-left corner) and frame timing stats.
// Shown by default during development; becomes a Settings option in Phase 8.

import { CONFIG } from '../config.js';

const D = CONFIG.DEBUG;

export const frameStats = {
  fps: 0,          // rendered frames per second
  physicsHz: 0,    // fixed steps per second
  frameMs: 0,      // average time between rendered frames
  worstMs: 0,      // longest gap in the last sample
};

let el = null;
let visible = false;
let frames = 0;
let steps = 0;
let worst = 0;
let sampleStart = 0;
let lastFrame = 0;
let lastClass = '';

export function initFps(element) {
  el = element;
  setFpsVisible(D.showFps);
}

export function setFpsVisible(on) {
  visible = on;
  el.classList.toggle('hidden', !on);
}

export function isFpsVisible() {
  return visible;
}

// Starts a fresh sample (after a pause, so the gap isn't counted).
export function resetFps(now) {
  frames = 0;
  steps = 0;
  worst = 0;
  sampleStart = now;
  lastFrame = 0;
}

// Call once per rendered frame with the number of physics steps it ran.
export function countFrame(now, stepsThisFrame) {
  if (sampleStart === 0) sampleStart = now;
  frames++;
  steps += stepsThisFrame;
  if (lastFrame > 0 && now - lastFrame > worst) worst = now - lastFrame;
  lastFrame = now;

  const elapsed = now - sampleStart;
  if (elapsed < D.fpsSampleMs) return;

  frameStats.fps = (frames * 1000) / elapsed;
  frameStats.physicsHz = (steps * 1000) / elapsed;
  frameStats.frameMs = elapsed / frames;
  frameStats.worstMs = worst;
  frames = 0;
  steps = 0;
  worst = 0;
  sampleStart = now;

  if (!visible) return;
  const f = Math.round(frameStats.fps);
  el.textContent = f + ' FPS';
  const cls = f >= D.fpsGood ? '' : f >= D.fpsOkay ? 'okay' : 'bad';
  if (cls !== lastClass) {
    if (lastClass) el.classList.remove(lastClass);
    if (cls) el.classList.add(cls);
    lastClass = cls;
  }
}

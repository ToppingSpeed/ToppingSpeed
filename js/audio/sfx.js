// Topping Speed: sound effects (Web Audio, all generated in code).
// Phase 0: unlocks audio on the first tap, pauses it when the app is hidden,
// and plays a test beep from the debug panel. Phase 9 adds every game sound.

import { CONFIG } from '../config.js';

const A = CONFIG.AUDIO;

let ctx = null;
let master = null;
let unlockArmed = false;

// 'locked' until the first tap, then whatever the AudioContext reports.
export function audioStatus() {
  if (!ctx) return 'locked (tap to unlock)';
  return ctx.state;
}

export function getAudioContext() {
  return ctx;
}

export function initAudio() {
  armUnlock();
}

function armUnlock() {
  if (unlockArmed) return;
  unlockArmed = true;
  // iOS only lets audio start inside a touchend handler.
  window.addEventListener('touchend', unlock, { capture: true, passive: true });
}

function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = A.masterVolume;
    master.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume();
  // A one-sample silent buffer wakes the audio hardware on older iPadOS.
  const buffer = ctx.createBuffer(1, 1, 22050);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start(0);

  if (ctx.state === 'running') disarm();
  else ctx.resume().then(() => { if (ctx.state === 'running') disarm(); }, () => {});
}

function disarm() {
  if (!unlockArmed) return;
  unlockArmed = false;
  window.removeEventListener('touchend', unlock, { capture: true });
}

// Called when the app is hidden.
export function suspendAudio() {
  if (ctx && ctx.state === 'running') ctx.suspend();
}

// Called when the app is visible again. iPadOS may need another tap first.
export function resumeAudio() {
  if (!ctx) return;
  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {});
    armUnlock();
  }
}

// Short test tone, used by the debug panel to check that audio is unlocked.
export function playTestBeep() {
  if (!ctx || ctx.state !== 'running') return false;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(A.testBeepHz, t);
  osc.frequency.exponentialRampToValueAtTime(A.testBeepHz * 1.5, t + A.testBeepSeconds);
  gain.gain.setValueAtTime(A.testBeepVolume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + A.testBeepSeconds);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t);
  osc.stop(t + A.testBeepSeconds + 0.02);
  return true;
}

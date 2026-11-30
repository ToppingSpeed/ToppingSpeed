// Topping Speed: boot, the fixed 60 Hz game loop and the game-state machine.
//
// Physics runs in fixed 1/60 s steps; rendering interpolates between the last two
// steps and is capped at 60 fps, even on 120 Hz iPads.

import * as THREE from '../lib/three.module.js';
import { CONFIG } from './config.js';
import { platform, initPlatform, requestWakeLock } from './platform.js';
import {
  input, initTouch, setTouchScale, setTouchEnabled, resetTouch, onThreeFingerTap,
  forEachTouch, setShowTouchMarkers, getShowTouchMarkers,
} from './input/touch.js';
import { initAudio, suspendAudio, resumeAudio, audioStatus, playTestBeep } from './audio/sfx.js';
import { createSky } from './world/sky.js';
import { createTestScene } from './world/testScene.js';
import { initFps, setFpsVisible, isFpsVisible, countFrame, resetFps, frameStats } from './ui/fps.js';
import {
  initErrorCapture, initDebugPanel, addSection, toggleDebug, tickDebug,
} from './ui/debug.js';
import { showRotateScreen } from './ui/screens/rotate.js';
import { showNarrowScreen } from './ui/screens/narrow.js';
import { showPauseScreen, hidePauseScreen } from './ui/screens/pause.js';

const LOOP = CONFIG.LOOP;
const FIXED_DT = LOOP.fixedDt;
const MIN_FRAME_MS = 1000 / LOOP.renderCapFps - LOOP.capToleranceMs;

// ---------- Game-state machine ----------

export const STATE = Object.freeze({
  BOOT: 'boot',
  LOADING: 'loading',
  PLAYING: 'playing',
  PAUSED: 'paused',
  // Later phases add TITLE, MENU, SHIFT_INTRO, DELIVERY_RESULT, CARD_PICK,
  // SHIFT_COMPLETE, FIRED and the other screens from SPEC.md.
});

export const game = {
  state: null,       // current state name
  previous: null,    // the state before it
  def: null,         // current state definition
  simTime: 0,        // seconds of simulated play
  quality: CONFIG.RENDER.defaultQuality,
};

// Each state can define:
//   simulate  run fixed physics steps (update)
//   draw      render every frame (render)
//   enter(prev), exit(next), update(dt), render(alpha)
const states = {
  [STATE.BOOT]: {
    simulate: false,
    draw: false,
  },

  [STATE.LOADING]: {
    simulate: false,
    draw: false,
    enter() {
      buildWorld();
      setState(STATE.PLAYING);
    },
  },

  [STATE.PLAYING]: {
    simulate: true,
    draw: true,
    enter() {
      setTouchEnabled(true);
    },
    exit() {
      setTouchEnabled(false);
    },
    update(dt) {
      world.update(dt, input);
      game.simTime += dt;
    },
    render(alpha) {
      world.render(alpha);
    },
  },

  [STATE.PAUSED]: {
    simulate: false,
    draw: false, // the last frame stays on screen; redrawn only after a resize
    enter() {
      showPauseScreen(resumeFromPause);
    },
    exit() {
      hidePauseScreen();
    },
    render(alpha) {
      world.render(alpha);
    },
  },
};

export function setState(name) {
  const next = states[name];
  if (!next) throw new Error('Unknown game state: ' + name);
  if (name === game.state) return;
  const prev = game.state;
  if (game.def && game.def.exit) game.def.exit(name);
  game.previous = prev;
  game.state = name;
  game.def = next;
  resetLoopClock();
  if (next.enter) next.enter(prev);
}

function resumeFromPause() {
  if (platform.blocked || game.state !== STATE.PAUSED) return;
  setState(STATE.PLAYING);
  requestWakeLock();
  resumeAudio();
}

function togglePause() {
  if (game.state === STATE.PLAYING) setState(STATE.PAUSED);
  else if (game.state === STATE.PAUSED) resumeFromPause();
}

// ---------- Rendering ----------

let canvas = null;
let renderer = null;
let scene = null;
let camera = null;
let sky = null;
let world = null;

function createRenderer() {
  canvas = document.getElementById('game');
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: CONFIG.RENDER.antialias,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setClearColor(CONFIG.RENDER.clearColour, 1);
  renderer.shadowMap.type = THREE.PCFShadowMap;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(CONFIG.RENDER.fov, 4 / 3, CONFIG.RENDER.near, CONFIG.RENDER.far);
}

function buildWorld() {
  sky = createSky(scene);
  world = createTestScene(scene, camera);
  applyQuality(game.quality);
  world.render(1);
}

// Pixel ratio = min(devicePixelRatio, 1.5), lowered by the quality preset and render scale.
function applyRenderSize() {
  if (!renderer || platform.width === 0 || platform.height === 0) return;
  const preset = CONFIG.QUALITY[game.quality];
  const ratio = Math.min(window.devicePixelRatio || 1, CONFIG.RENDER.maxPixelRatio, preset.pixelRatio) * CONFIG.RENDER.renderScale;
  renderer.setPixelRatio(ratio);
  renderer.setSize(platform.width, platform.height, false);
  camera.aspect = platform.width / platform.height;
  camera.updateProjectionMatrix();
  redrawRequested = true;
}

function applyQuality(name) {
  game.quality = name;
  const size = CONFIG.QUALITY[name].shadowMapSize;
  const shadowsChanged = renderer.shadowMap.enabled !== size > 0;
  renderer.shadowMap.enabled = size > 0;
  if (sky) sky.setShadowMapSize(size);
  if (shadowsChanged) {
    scene.traverse((o) => {
      if (o.material) o.material.needsUpdate = true;
    });
  }
  applyRenderSize();
}

function cycleQuality() {
  const order = ['low', 'medium', 'high'];
  applyQuality(order[(order.indexOf(game.quality) + 1) % order.length]);
}

// ---------- Fixed-step loop ----------

let accumulator = 0;
let lastFrameMs = 0;
let redrawRequested = false;

function resetLoopClock() {
  accumulator = 0;
  lastFrameMs = performance.now();
  resetFps(lastFrameMs);
}

function frame(now) {
  requestAnimationFrame(frame);

  // 60 fps cap: on a 120 Hz screen every other callback is skipped.
  const sinceLast = now - lastFrameMs;
  if (sinceLast < MIN_FRAME_MS) return;
  lastFrameMs = now;
  let frameDt = sinceLast / 1000;
  if (frameDt > LOOP.maxFrameTime) frameDt = LOOP.maxFrameTime;

  const def = game.def;
  const blocked = platform.blocked;
  let steps = 0;

  if (def.simulate && !blocked) {
    accumulator += frameDt;
    while (accumulator >= FIXED_DT && steps < LOOP.maxStepsPerFrame) {
      def.update(FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }
    // Too far behind: drop the time rather than spiral.
    if (accumulator >= FIXED_DT) accumulator %= FIXED_DT;
  }

  if ((def.draw || redrawRequested) && def.render && !blocked) {
    def.render(def.simulate ? accumulator / FIXED_DT : 1);
    sky.update(camera, world.focus);
    renderer.render(scene, camera);
    redrawRequested = false;
    if (def.draw) countFrame(now, steps);
  }

  tickDebug(now);
}

// ---------- Platform events ----------

function onLayout(p) {
  setTouchScale(p.uiScale);
  applyRenderSize();
}

function onBlockChange(reasons) {
  const portrait = reasons.has('portrait');
  showRotateScreen(portrait);
  showNarrowScreen(!portrait && reasons.has('narrow'));

  if (reasons.size > 0) {
    resetTouch();
    if (game.state === STATE.PLAYING) setState(STATE.PAUSED);
  }
  if (reasons.has('hidden')) suspendAudio();
  else resumeAudio();
}

// ---------- Debug panel ----------

const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const DIRECTIONS = ['Up', 'Up-right', 'Right', 'Down-right', 'Down', 'Down-left', 'Left', 'Up-left'];

function sign(v) {
  return (v >= 0 ? '+' : '') + v.toFixed(2);
}

function buildJoystickDial() {
  const row = document.createElement('div');
  row.className = 'joy-dial-row';
  row.innerHTML =
    '<div class="joy-dial"><div class="arm"></div><div class="dot"></div></div>' +
    '<div class="joy-dial-text"><span class="big"></span>\n<span class="nums"></span></div>';
  const dial = row.querySelector('.joy-dial');
  const arm = row.querySelector('.arm');
  const dot = row.querySelector('.dot');
  const big = row.querySelector('.big');
  const nums = row.querySelector('.nums');

  const update = () => {
    const m = input.move;
    const r = dial.clientWidth / 2 - 10;
    dot.style.transform = 'translate(' + (m.x * r).toFixed(1) + 'px,' + (-m.y * r).toFixed(1) + 'px)';
    arm.style.height = (m.magnitude * r).toFixed(1) + 'px';
    arm.style.transform = 'rotate(' + (m.angleDeg + 180).toFixed(1) + 'deg)';
    let head;
    if (!m.active) head = 'Not touching';
    else if (m.magnitude === 0) head = 'Dead zone';
    else {
      const i = Math.round(m.angleDeg / 45) % 8;
      head = ARROWS[i] + ' ' + DIRECTIONS[i] + ' ' + Math.round(m.angleDeg) + '°';
    }
    const text = 'x ' + sign(m.x) + '  y ' + sign(m.y) + '\nspeed ' + m.magnitude.toFixed(2) + '  thumb ' + m.rawMagnitude.toFixed(2);
    if (big.textContent !== head) big.textContent = head;
    if (nums.textContent !== text) nums.textContent = text;
  };
  return { row, update };
}

function buildDebugPanel() {
  initDebugPanel(document.getElementById('debug-panel'));

  addSection('Performance')
    .row('Frame rate', () => frameStats.fps.toFixed(1) + ' FPS')
    .row('Physics', () => frameStats.physicsHz.toFixed(1) + ' Hz (fixed ' + LOOP.physicsHz + ')')
    .row('Frame time', () => frameStats.frameMs.toFixed(1) + ' ms, worst ' + frameStats.worstMs.toFixed(1))
    .row('Draw calls', () => renderer.info.render.calls + ' (' + renderer.info.render.triangles + ' triangles)')
    .row('Quality', () => game.quality + ', pixel ratio ' + renderer.getPixelRatio().toFixed(2))
    .row('Canvas', () => canvas.width + ' × ' + canvas.height + ' px');

  addSection('Game')
    .row('State', () => game.state + (game.previous ? ' (from ' + game.previous + ')' : ''))
    .row('Paused by', () => (platform.blocked ? Array.from(platform.blockedBy).join(', ') : 'nothing'))
    .row('Play time', () => game.simTime.toFixed(1) + ' s')
    .row('Test cube', () => (world ? world.getDebugInfo() : '-'));

  const dial = buildJoystickDial();
  addSection('Joystick').custom(dial.row, dial.update);

  addSection('Touches')
    .row('Fingers down', () => String(input.touchCount))
    .row('Tracked', () => {
      let s = '';
      forEachTouch((r) => {
        s += (s ? '\n' : '') + '#' + r.id + ' ' + r.owner + ' (' + Math.round(r.x) + ', ' + Math.round(r.y) + ')';
      });
      return s || 'none';
    })
    .row('Camera drag', () => (input.look.active ? 'dragging, ' : '') + 'total x ' + Math.round(input.look.totalX) + ', y ' + Math.round(input.look.totalY));

  addSection('Screen')
    .row('Window', () => platform.width + ' × ' + platform.height + ' CSS px')
    .row('Device pixel ratio', () => String(platform.devicePixelRatio))
    .row('UI scale', () => platform.uiScale.toFixed(2))
    .row('Safe area', () => {
      const s = platform.safe;
      return 'T ' + s.top + '  R ' + s.right + '  B ' + s.bottom + '  L ' + s.left;
    })
    .row('iPad held', () => (platform.deviceLandscape ? 'landscape' : 'portrait'))
    .row('Home Screen app', () => (platform.standalone ? 'yes' : 'no (in Safari)'))
    .row('Wake lock', () => platform.wakeLock)
    .row('Audio', audioStatus)
    .row('Version', () => CONFIG.VERSION + ', three.js r' + THREE.REVISION);

  addSection('Tools').buttons([
    { label: 'FPS counter', isOn: isFpsVisible, onTap: () => setFpsVisible(!isFpsVisible()) },
    { label: 'Touch markers', isOn: getShowTouchMarkers, onTap: () => setShowTouchMarkers(!getShowTouchMarkers()) },
    { label: () => 'Quality: ' + game.quality, onTap: cycleQuality },
    { label: 'Test sound', onTap: playTestBeep },
    { label: () => (game.state === STATE.PAUSED ? 'Resume' : 'Pause'), onTap: togglePause },
    { label: 'Reload', onTap: () => location.reload() },
  ]);

  addSection('Errors').errorList();
}

// ---------- Boot ----------

function boot() {
  initErrorCapture(document.getElementById('error-badge'));
  setState(STATE.BOOT);

  createRenderer();
  initFps(document.getElementById('fps'));
  initTouch(document.getElementById('touch-layer'), document.getElementById('ui'));
  initAudio();
  buildDebugPanel();
  onThreeFingerTap(toggleDebug);

  // The first tap also asks to keep the screen awake.
  window.addEventListener('touchend', () => requestWakeLock(), { once: true, capture: true, passive: true });

  initPlatform({ onLayout, onBlockChange });
  onBlockChange(platform.blockedBy);

  setState(STATE.LOADING);

  const bootMessage = document.getElementById('boot-message');
  if (bootMessage) bootMessage.remove();
  window.__tsBooted = true;

  // Handy from Safari's Web Inspector.
  window.ToppingSpeed = { CONFIG, STATE, game, input, platform, setState, three: { THREE, renderer, scene, camera } };

  requestAnimationFrame(frame);
}

boot();

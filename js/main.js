// Topping Speed: boot, the fixed 60 Hz game loop and the game-state machine.
//
// Physics runs in fixed 1/60 s steps; rendering interpolates between the last two
// steps and is capped at 60 fps, even on 120 Hz iPads.

import * as THREE from '../lib/three.module.js';
import { CONFIG } from './config.js';
import { settings, setSetting } from './settings.js';
import { platform, initPlatform, requestWakeLock } from './platform.js';
import {
  input, initTouch, setTouchScale, setTouchEnabled, resetTouch, onThreeFingerTap,
  forEachTouch, setShowTouchMarkers, getShowTouchMarkers, setButtonsVisible,
  setButtonFlag, setButtonLabel, getActivePreset,
} from './input/touch.js';
import { actions, readStick, consumeActions, setCameraYaw, releaseAllActions } from './input/actions.js';
import { initAudio, suspendAudio, resumeAudio, audioStatus, playTestBeep } from './audio/sfx.js';
import { createSky } from './world/sky.js';
import { createPlayground } from './world/playground.js';
import { createCity, districtAt } from './world/city.js';
import { makeWaypoint } from './world/objects.js';
import { Player, PSTATE, PEVENT } from './player/player.js';
import { CameraController } from './player/camera.js';
import { Rig } from './player/rig.js';
import { Pizza, PizzaView, PZEVENT } from './pizza/pizza.js';
import { initHud, setHudVisible, updateHud, showBigText, showPop, updateNav, setNavMap } from './ui/hud.js';
import { initFps, setFpsVisible, isFpsVisible, countFrame, resetFps, frameStats } from './ui/fps.js';
import {
  initErrorCapture, initDebugPanel, addSection, toggleDebug, tickDebug, logError,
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
//   enter(prev), exit(next), update(dt), render(alpha, frameDt)
const states = {
  [STATE.BOOT]: {
    simulate: false,
    draw: false,
  },

  [STATE.LOADING]: {
    simulate: false,
    draw: false,
    enter() {
      // Signs use the bundled font, so wait for it (but never for long).
      const fontReady = document.fonts && document.fonts.load
        ? document.fonts.load("700 64px 'Fredoka'").catch(() => null)
        : Promise.resolve();
      const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
      Promise.race([fontReady, timeout]).then(() => {
        try {
          buildWorld();
        } catch (err) {
          failBoot(err);
          return;
        }
        setState(STATE.PLAYING);
        if (window.__tsReady) window.__tsReady();
      });
    },
  },

  [STATE.PLAYING]: {
    simulate: true,
    draw: true,
    enter() {
      setTouchEnabled(true);
      setButtonsVisible(true);
      setHudVisible(true);
    },
    exit() {
      setTouchEnabled(false);
      releaseAllActions();
      setButtonsVisible(false);
      setButtonFlag('slide', 'ring', false);
    },
    update(dt) {
      if (actions.pause.pressed) {
        consumeActions();
        setState(STATE.PAUSED);
        return;
      }
      readStick(input.move);
      pizza.preStep(dt);              // pizza bounce: before the player moves
      player.update(dt, actions);
      pizza.update(dt, actions);
      consumeActions();
      game.simTime += dt;
    },
    render(alpha, frameDt) {
      renderPlayer(alpha, frameDt);
      setButtonFlag('slide', 'ring', player.rollWarning);
      const dashReady = player.state === PSTATE.AIR ? player.airDashes > 0 : player.dashCooldown <= 0 || player.state === PSTATE.DASH;
      setButtonFlag('dash', 'cooldown', !dashReady);
      // Throw becomes Deliver near a customer's door.
      const deliver = pizza.deliverMode || pizza.aiming;
      setButtonLabel('throw', deliver ? 'DELIVER' : 'THROW');
      setButtonFlag('throw', 'deliver', deliver);
      setButtonFlag('throw', 'cooldown', !pizza.throwReady && !pizza.aiming);
      updateHud(pizza);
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
      renderPlayer(alpha, 0);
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

// ---------- World, player, camera ----------

let canvas = null;
let renderer = null;
let scene = null;
let camera = null;
let sky = null;
let map = null;
let player = null;
let rig = null;
let camCtrl = null;
let pizza = null;
let pizzaView = null;
let waypoint = null;
const focus = new THREE.Vector3();

// Which map to build: the city, or the Parkour Playground (debug panel, or ?map=playground).
const MAPS = {
  city: { label: 'Crust City', create: createCity },
  playground: { label: 'Parkour Playground', create: createPlayground },
};
let mapId = /[?&]map=playground\b/.test(location.search) ? 'playground' : 'city';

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
  map = MAPS[mapId].create(scene);
  player = new Player(map.collision);
  camCtrl = new CameraController(camera);
  camCtrl.setWorld(map.collision);
  rig = new Rig(scene, player);
  player.on(onPlayerEvent);
  pizza = new Pizza(player, map.collision);
  pizza.setStops(map.pads, map.doors, map.targets);
  pizzaView = new PizzaView(scene, pizza, rig, camera);
  pizza.on(onPizzaEvent);
  waypoint = makeWaypoint();
  scene.add(waypoint.group);
  setNavMap(map.minimap || null);
  resetRoute();
  teleport(map.spawn);
  applyQuality(game.quality);
  renderPlayer(1, 0);
  buildTeleportButtons();
  buildDoorButtons();
}

// Swaps the map (debug panel). The player, camera and pizza move over to the new one.
function switchMap(id) {
  if (!MAPS[id] || !map) return;
  pizza.clear();
  if (map.setActiveDoor) map.setActiveDoor(null);
  map.dispose();
  mapId = id;
  map = MAPS[id].create(scene);
  player.world = map.collision;
  pizza.world = map.collision;
  camCtrl.setWorld(map.collision);
  pizza.setStops(map.pads, map.doors, map.targets);
  setNavMap(map.minimap || null);
  resetRoute();
  teleport(map.spawn);
  applyQuality(game.quality);
  buildTeleportButtons();
  buildDoorButtons();
  redrawRequested = true;
}

// ---------- Practice deliveries (Phase 3) ----------
// Until orders arrive in Phase 4: the waypoint leads to the pick-up pad, then (once you
// have a pizza) to a customer door, door after door through the city's 45 doors.

const route = {
  index: -1,        // into map.allDoors
  door: null,       // the target door's data
  pending: false,   // the target hasn't had its pizza yet
  delivered: 0,
};

function resetRoute() {
  route.index = -1;
  route.door = null;
  route.pending = false;
  route.delivered = 0;
  if (map && map.setActiveDoor) map.setActiveDoor(null);
}

// Makes door i of the city the target (and the live delivery door).
function setRouteDoor(i) {
  if (!map || !map.allDoors || map.allDoors.length === 0) return;
  const n = map.allDoors.length;
  route.index = ((i % n) + n) % n;
  route.door = map.allDoors[route.index];
  route.pending = true;
  map.setActiveDoor(route.door);
  pizza.setStops(map.pads, map.doors, map.targets);
}

function nearestDoorIndex() {
  let best = 0;
  let bestD = Infinity;
  map.allDoors.forEach((d, i) => {
    const dx = d.position.x - player.x;
    const dz = d.position.z - player.z;
    const dd = dx * dx + dz * dz;
    if (dd < bestD) {
      bestD = dd;
      best = i;
    }
  });
  return best;
}

function teleportToDoor(far) {
  const d = route.door;
  if (!d) return;
  const fx = Math.sin(d.facing);
  const fz = -Math.cos(d.facing);
  const yaw = d.facing + Math.PI;
  if (far) {
    const back = CONFIG.PIZZA.delivery.range + 8;
    teleport({ x: d.position.x + fx * back, y: 0.2, z: d.position.z + fz * back, yaw });
  } else if (d.type === 'window') {
    // Upstairs windows: at the foot of the fire escape's ladder, or on the garage roof.
    let best = null;
    let bestD = 15 * 15;
    for (const c of map.collision.climbables) {
      if (c.topY === null || c.topY > d.position.y + 0.5) continue;
      const dd = (c.x - d.position.x) ** 2 + (c.z - d.position.z) ** 2;
      if (dd < bestD) {
        bestD = dd;
        best = c;
      }
    }
    if (best) teleport({ x: best.x + best.nx * 0.9, y: best.minY + 0.05, z: best.z + best.nz * 0.9, yaw: Math.atan2(-best.nx, best.nz) });
    else teleport({ x: d.position.x + fx * (d.zoneOffset + 2.9), y: d.position.y + 0.05, z: d.position.z + fz * (d.zoneOffset + 2.9), yaw });
  } else {
    // In front of the door, facing it.
    teleport({ x: d.position.x + fx * 5, y: d.position.y + 0.05, z: d.position.z + fz * 5, yaw });
  }
  if (game.state === STATE.PAUSED) redrawRequested = true;
}

// What the waypoint, compass and minimap point at this frame.
const navTarget = { x: 0, y: 0, z: 0, colour: '#FFC93C' };
const nav = { camYaw: 0, px: 0, py: 0, pz: 0, pyaw: 0, target: null, dots: null };
const BEAM_HEX = '#' + CONFIG.NAV.beamColour.toString(16).padStart(6, '0');

function updateWaypoint(x, y, z) {
  let kind = null;
  if (pizza.hasPizza) {
    // Heading for the door.
    const door = map.doors.length ? (route.door ? map.doors[0] : nearest(map.doors, x, z)) : null;
    if (door) {
      kind = 'door';
      navTarget.x = door.x;
      navTarget.y = door.y;
      navTarget.z = door.z;
      navTarget.colour = BEAM_HEX;
    }
  } else if (map.pads.length) {
    const pad = nearest(map.pads, x, z);
    kind = 'pad';
    navTarget.x = pad.x;
    navTarget.y = pad.y;
    navTarget.z = pad.z;
    navTarget.colour = '#FFFFFF';
  }
  if (kind !== waypoint.kind || navTarget.x !== waypoint.x || navTarget.z !== waypoint.z) {
    waypoint.set(kind, navTarget.x, navTarget.y, navTarget.z, CONFIG.NAV.beamColour);
  }
  nav.target = kind ? navTarget : null;
}

function nearest(list, x, z) {
  let best = list[0];
  let bestD = Infinity;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    const d = (o.x - x) * (o.x - x) + (o.z - z) * (o.z - z);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

function teleport(t) {
  player.spawn(t.x, t.y + 0.05, t.z, t.yaw);
  camCtrl.snapBehind(t.yaw);
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Interpolates the player between physics steps and places the rig and camera.
function renderPlayer(alpha, frameDt) {
  const x = player.prevX + (player.x - player.prevX) * alpha;
  const y = player.prevY + (player.y - player.prevY) * alpha;
  const z = player.prevZ + (player.z - player.prevZ) * alpha;
  const yaw = lerpAngle(player.prevYaw, player.yaw, alpha);
  rig.update(frameDt, x, y, z, yaw);
  pizzaView.update(frameDt, alpha);
  camCtrl.setAim(pizza.aiming, pizza.aimYaw);
  camCtrl.update(frameDt, x, y, z, player);
  setCameraYaw(camCtrl.yaw);
  focus.set(x, y, z);
  sky.update(camera, focus);
  if (map.update) map.update(frameDt);
  updateWaypoint(x, y, z);
  waypoint.update(frameDt, camera);
  nav.camYaw = camCtrl.yaw;
  nav.px = x;
  nav.py = y;
  nav.pz = z;
  nav.pyaw = yaw;
  updateNav(performance.now(), nav);
}

// ---------- Rendering ----------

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
      if (o.material) {
        const list = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of list) m.needsUpdate = true;
      }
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
    while (accumulator >= FIXED_DT && steps < LOOP.maxStepsPerFrame && game.def === def) {
      def.update(FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }
    // Too far behind: drop the time rather than spiral.
    if (accumulator >= FIXED_DT) accumulator %= FIXED_DT;
  }

  const cur = game.def;
  if ((cur.draw || redrawRequested) && cur.render && !blocked) {
    cur.render(cur.simulate ? accumulator / FIXED_DT : 1, frameDt);
    renderer.render(scene, camera);
    redrawRequested = false;
    if (cur.draw) countFrame(now, steps);
  }

  tickDebug(now);
  tickInfoBar(now);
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

// ---------- Player events (debug move feed) ----------

const moveLog = [];

function onPlayerEvent(type, value) {
  if (type === PEVENT.RESPAWN) camCtrl.snapBehind(player.yaw);
  let text = type;
  if (type === PEVENT.LAND) {
    if (value < 4) return; // skip tiny steps off kerbs
    text = 'land ' + value.toFixed(1) + ' m/s';
  } else if (type === PEVENT.HARD_LANDING) text = 'hard landing (pizza -' + value + ')';
  else if (type === PEVENT.SPLAT) text = 'SPLAT (pizza -' + value + ')';
  else if (type === PEVENT.WATER) text = 'water (heat -' + value + ')';
  else if (type === PEVENT.LEDGE_POP) text = 'ledge pop ' + value.toFixed(1) + ' m';
  else if (type === PEVENT.WALL_HIT) {
    if (value < CONFIG.PIZZA.wallSlamSpeed) return; // only log slams
    text = 'wall slam ' + value.toFixed(1) + ' m/s';
  } else if (type === PEVENT.PIZZA_BOUNCE) text = 'pizza bounce';
  moveLog.push(game.simTime.toFixed(1) + ' s  ' + text);
  if (moveLog.length > CONFIG.DEBUG.moveLogLength) moveLog.shift();
}

// ---------- Pizza events: HUD messages and the debug log ----------

function onPizzaEvent(type, value) {
  let text = null;
  switch (type) {
    case PZEVENT.PICKED_UP:
      showPop('GOT THE PIZZA!', 'good');
      text = 'picked up a pizza';
      // Practice route: the next door gets the order.
      if (map.allDoors && map.allDoors.length) {
        if (!route.pending) setRouteDoor(route.index + 1);
        showPop('DELIVER TO ' + route.door.name.toUpperCase(), 'good');
        text += ' for ' + route.door.name;
      }
      break;
    case PZEVENT.BOUNCE:
      showPop('PIZZA STEP!', 'good');
      text = 'Pizza Step (' + value + ' this jump)';
      break;
    case PZEVENT.TARGET:
      showPop('DING!', 'good');
      text = 'hit ' + (value && value.name ? value.name : 'a target');
      break;
    case PZEVENT.DAMAGE:
      showPop('-' + value + ' CONDITION', 'bad');
      text = 'pizza condition -' + value;
      break;
    case PZEVENT.SOGGY:
      showPop('SOGGY! -' + value + ' HEAT', 'bad');
      text = 'soggy pizza, heat -' + value;
      break;
    case PZEVENT.MISSED:
      showPop('MISSED! GRAB IT', 'bad');
      text = 'delivery throw missed';
      break;
    case PZEVENT.DELIVERED: {
      showBigText('DELIVERED!', 'good', 1500);
      route.delivered++;
      route.pending = false;
      if (value.method === 'throw') {
        showPop(value.metres.toFixed(1) + ' m THROW  +' + value.style + (value.bonus ? '  (x1.5)' : ''), 'good');
        text = 'delivered: ' + value.metres.toFixed(1) + ' m throw, style ' + value.style + (value.midAir ? ', mid-air' : '') + (value.afterKick ? ', after a wall kick' : '');
      } else {
        showPop('HAND DELIVERY', 'good');
        text = 'delivered by hand';
      }
      break;
    }
    case PZEVENT.RUINED:
      showBigText(value === 'heat' ? 'PIZZA WENT COLD!' : 'PIZZA RUINED!', 'bad', 1800);
      text = 'pizza ruined (' + value + ')';
      break;
    case PZEVENT.WALL:
      text = 'thrown box hit a wall';
      break;
    case PZEVENT.RECALL:
      text = 'pizza recalled';
      break;
    default:
      return;
  }
  if (!text) return;
  moveLog.push(game.simTime.toFixed(1) + ' s  ' + text);
  if (moveLog.length > CONFIG.DEBUG.moveLogLength) moveLog.shift();
}

// ---------- Movement info bar ----------

let infoBarEl = null;
let infoBarOn = CONFIG.DEBUG.showInfoBar;
let infoBarLast = 0;

function setInfoBar(on) {
  infoBarOn = on;
  infoBarEl.classList.toggle('hidden', !on);
}

function tickInfoBar(now) {
  if (!infoBarOn || !player || now - infoBarLast < 1000 / CONFIG.DEBUG.infoBarRefreshHz) return;
  infoBarLast = now;
  const sp = player.hSpeed;
  const text =
    player.state.toUpperCase() + (player.animeRun ? ' (ANIME RUN)' : player.crouching ? ' (CROUCH)' : player.wallSliding ? ' (WALL SLIDE)' : '') +
    '   ' + sp.toFixed(1) + ' m/s  ' + Math.round(sp * 3.6) + ' km/h' +
    '   sprint ' + Math.round(player.sprintLevel * 100) + '%' +
    '   double jump ' + (player.canDoubleJump ? 'yes' : 'no') +
    '   air dash ' + (player.airDashes > 0 ? 'yes' : 'no');
  if (infoBarEl.textContent !== text) infoBarEl.textContent = text;
}

// ---------- Debug panel ----------

const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const DIRECTIONS = ['Up', 'Up-right', 'Right', 'Down-right', 'Down', 'Down-left', 'Left', 'Up-left'];

function sign(v) {
  return (v >= 0 ? '+' : '') + v.toFixed(2);
}

function onOff(v) {
  return v ? 'on' : 'off';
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

let teleportSection = null;
let doorSection = null;
let doorButtonsEl = null;

function buildDoorButtons() {
  if (!doorSection) return;
  if (doorButtonsEl) doorButtonsEl.remove();
  const before = doorSection.element.children.length;
  if (!map || !map.allDoors) return;
  doorSection.buttons(map.allDoors.map((d, i) => ({
    label: d.id,
    onTap: () => {
      setRouteDoor(i);
      if (!pizza.hasPizza) pizza.give(null);
      teleportToDoor(false);
    },
  })));
  doorButtonsEl = doorSection.element.children[before] || null;
}

let teleportButtonsEl = null;
function buildTeleportButtons() {
  if (!teleportSection || !map) return;
  if (teleportButtonsEl) teleportButtonsEl.remove();
  const before = teleportSection.element.children.length;
  teleportSection.buttons(map.teleports.map((t) => ({
    label: t.label,
    onTap: () => {
      teleport(t);
      if (game.state === STATE.PAUSED) redrawRequested = true;
    },
  })));
  teleportButtonsEl = teleportSection.element.children[before] || null;
}

function buildDebugPanel() {
  initDebugPanel(document.getElementById('debug-panel'));

  addSection('Player')
    .row('State', () => (player ? player.state + ' for ' + player.stateTime.toFixed(1) + ' s' : '-'))
    .row('Speed', () => (player ? player.hSpeed.toFixed(2) + ' m/s (' + Math.round(player.hSpeed * 3.6) + ' km/h), up ' + player.vy.toFixed(1) : '-'))
    .row('Sprint', () => (player ? Math.round(player.sprintLevel * 100) + '%, top speed ' + player.topSpeed.toFixed(1) + ' m/s' : '-'))
    .row('Position', () => (player ? player.x.toFixed(1) + ', ' + player.y.toFixed(2) + ', ' + player.z.toFixed(1) : '-'))
    .row('Moves left', () => (player ? 'double jump ' + (player.canDoubleJump ? 'yes' : 'no') + ', air dash ' + player.airDashes + ', dash cooldown ' + Math.max(0, player.dashCooldown).toFixed(1) : '-'))
    .row('Recent moves', () => (moveLog.length ? moveLog.slice().reverse().join('\n') : 'none yet'));

  addSection('Pizza')
    .row('State', () => (pizza ? pizza.state + (pizza.aiming ? ' (aiming)' : '') + ' for ' + pizza.stateTime.toFixed(1) + ' s' : '-'))
    .row('Heat', () => (pizza && pizza.hasPizza ? pizza.heat.toFixed(1) : '-'))
    .row('Condition', () => (pizza && pizza.hasPizza ? pizza.condition.toFixed(0) : '-'))
    .row('Bounces', () => (pizza ? pizza.bouncesThisAir + ' this jump (max ' + (CONFIG.PIZZA.bounce.perAirtime + pizza.extraBounces) + ')' : '-'))
    .row('Door', () => (pizza && pizza.targetDoor ? pizza.targetDoor.name + (pizza.deliverMode ? ': Deliver' : '') : 'none in range'))
    .row('Delivered', () => {
      if (!pizza) return '-';
      const r = pizza.lastResult;
      return pizza.deliveries + (r ? '  (last: ' + (r.method === 'throw' ? r.metres.toFixed(1) + ' m throw, style ' + r.style : 'by hand') + ')' : '');
    });
  addSection('Pizza tools').buttons([
    { label: 'New pizza', onTap: () => pizza && pizza.give(null) },
    { label: 'Remove pizza', onTap: () => pizza && pizza.clear() },
    { label: 'Heat -25', onTap: () => pizza && pizza.hasPizza && pizza.soggy(25) },
    { label: 'Condition -25', onTap: () => pizza && pizza.damage(25) },
  ]);

  addSection('Map')
    .row('Map', () => (map ? map.name : '-'))
    .row('District', () => {
      if (!map || mapId !== 'city') return '-';
      const d = districtAt(player.x, player.z);
      return d ? d.name : 'outside the districts';
    })
    .row('City', () => {
      if (!map || !map.stats) return '-';
      const s = map.stats;
      return s.colliders + ' colliders, ' + s.climbables + ' ladders and pipes, ' + s.windows + ' windows\n' +
        s.awnings + ' awnings, ' + s.trampolines + ' trampolines, ' + s.trees + ' trees, ' + s.meshes + ' merged meshes';
    })
    .buttons([
      { label: 'Crust City', isOn: () => mapId === 'city', onTap: () => switchMap('city') },
      { label: 'Parkour Playground', isOn: () => mapId === 'playground', onTap: () => switchMap('playground') },
    ]);

  addSection('Delivery doors')
    .row('Target', () => {
      if (!map || !map.allDoors) return 'only on Crust City';
      const d = route.door;
      if (!d) return 'none yet: grab a pizza (' + map.allDoors.length + ' doors)';
      const dx = d.position.x - player.x;
      const dz = d.position.z - player.z;
      return d.id + ': ' + d.name + '\n' + d.district + ', ' + d.type + (d.customers.length ? ', ' + d.customers.join(', ') : '') +
        '\n' + Math.round(Math.sqrt(dx * dx + dz * dz)) + ' m away, ' + (pizza.deliverMode ? 'DELIVER' : 'not in range');
    })
    .row('Delivered', () => String(route.delivered))
    .buttons([
      { label: 'Previous', onTap: () => setRouteDoor(route.index - 1) },
      { label: 'Next', onTap: () => setRouteDoor(route.index + 1) },
      { label: 'Random', onTap: () => map.allDoors && setRouteDoor(Math.floor(Math.random() * map.allDoors.length)) },
      { label: 'Nearest', onTap: () => map.allDoors && setRouteDoor(nearestDoorIndex()) },
      { label: 'Go to door', onTap: () => teleportToDoor(false) },
      { label: 'Go 38 m back', onTap: () => teleportToDoor(true) },
      { label: 'New pizza', onTap: () => pizza.give(null) },
    ]);
  doorSection = addSection('All doors (tap: target and go)');

  teleportSection = addSection('Teleport');

  addSection('Controls').buttons([
    { label: () => 'Layout: ' + settings.layoutPreset + (settings.layoutPreset === 'auto' ? ' (' + getActivePreset() + ')' : ''),
      onTap: () => {
        const order = ['auto', 'standard', 'wide'];
        setSetting('layoutPreset', order[(order.indexOf(settings.layoutPreset) + 1) % order.length]);
      } },
    { label: 'Left-handed', isOn: () => settings.leftHanded, onTap: () => setSetting('leftHanded', !settings.leftHanded) },
    { label: () => 'Slide: ' + settings.slideMode, onTap: () => setSetting('slideMode', settings.slideMode === 'hold' ? 'toggle' : 'hold') },
    { label: 'Invert camera', isOn: () => settings.invertCameraY, onTap: () => setSetting('invertCameraY', !settings.invertCameraY) },
    { label: 'Camera follow', isOn: () => settings.cameraAutoFollow, onTap: () => setSetting('cameraAutoFollow', !settings.cameraAutoFollow) },
    { label: 'Info bar', isOn: () => infoBarOn, onTap: () => setInfoBar(!infoBarOn) },
  ]);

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
    .row('Map', () => (map ? map.name : '-'));

  const dial = buildJoystickDial();
  addSection('Joystick').custom(dial.row, dial.update);

  addSection('Touches')
    .row('Fingers down', () => String(input.touchCount))
    .row('Tracked', () => {
      let s = '';
      forEachTouch((r) => {
        s += (s ? '\n' : '') + '#' + r.id + ' ' + r.owner + (r.button ? ' ' + r.button.id : '') + ' (' + Math.round(r.x) + ', ' + Math.round(r.y) + ')';
      });
      return s || 'none';
    })
    .row('Buttons held', () => {
      const held = ['jump', 'dash', 'slide', 'throw', 'tool1', 'tool2'].filter((id) => actions[id].held);
      if (actions.throw.held && (actions.throw.dragX || actions.throw.dragY)) held.push('(throw slid ' + Math.round(actions.throw.dragX) + ', ' + Math.round(actions.throw.dragY) + ')');
      return held.length ? held.join(', ') : 'none';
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

// Shows a start-up failure on the loading screen (index.html's boot guard).
function failBoot(err) {
  logError((err && err.message ? err.message : String(err)) + (err && err.stack ? '\n' + String(err.stack).split('\n').slice(0, 3).join('\n') : ''));
  if (window.__tsBootErrors && err) window.__tsBootErrors.push(err.message || String(err));
  if (window.__tsBootFail) window.__tsBootFail('Something stopped the game from starting.');
}

function boot() {
  initErrorCapture(document.getElementById('error-badge'));
  setState(STATE.BOOT);

  createRenderer();
  initFps(document.getElementById('fps'));
  initTouch(document.getElementById('touch-layer'), document.getElementById('ui'));
  initHud(document.getElementById('ui'));
  initAudio();
  buildDebugPanel();
  onThreeFingerTap(toggleDebug);
  infoBarEl = document.getElementById('info-bar');
  if (!infoBarEl) {
    infoBarEl = document.createElement('div');
    infoBarEl.id = 'info-bar';
    document.getElementById('ui').appendChild(infoBarEl);
  }
  setInfoBar(infoBarOn);

  // The first tap also asks to keep the screen awake.
  window.addEventListener('touchend', () => requestWakeLock(), { once: true, capture: true, passive: true });

  initPlatform({ onLayout, onBlockChange });
  onBlockChange(platform.blockedBy);

  setState(STATE.LOADING);
  window.__tsBooted = true; // the loading screen goes once the world is built

  // Handy from Safari's Web Inspector.
  window.ToppingSpeed = {
    CONFIG, STATE, game, input, actions, platform, settings, setState, setSetting,
    get player() { return player; },
    get pizza() { return pizza; },
    get map() { return map; },
    get route() { return route; },
    get rig() { return rig; },
    get camCtrl() { return camCtrl; },
    teleport: (i) => teleport(map.teleports[i]),
    teleportTo: (t) => teleport(t),
    switchMap,
    setRouteDoor,
    three: { THREE, get renderer() { return renderer; }, get scene() { return scene; }, get camera() { return camera; } },
  };

  requestAnimationFrame(frame);
}

try {
  boot();
} catch (err) {
  failBoot(err);
}

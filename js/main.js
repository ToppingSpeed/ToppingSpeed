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
  setButtonFlag, setButtonLabel, setButtonShown, getActivePreset,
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
import { Pizza, PizzaView, PZEVENT, PIZZA } from './pizza/pizza.js';
import { initHud, setHudVisible, updateHud, showBigText, showPop, updateNav, setNavMap } from './ui/hud.js';
import { Scoring, PizzaRating, deliveryPay } from './game/scoring.js';
import { Shift, SHEVENT } from './game/shift.js';
import { lineKindForRank } from './game/orders.js';
import { CustomerView } from './world/customer.js';
import { RECIPES } from './anim/recipes.js';
import {
  updateShiftHud, holdOrderCard, orderCardRect, showToast, resetCash, formatCash,
} from './ui/shiftHud.js';
import { updateCombo } from './ui/combo.js';
import { initSpeech, say, clearSpeech, updateSpeech } from './ui/speech.js';
import { showNewOrder, hideNewOrder } from './ui/screens/newOrder.js';
import { showDeliveryResult, hideDeliveryResult } from './ui/screens/deliveryResult.js';
import { showShiftComplete, hideShiftComplete } from './ui/screens/shiftComplete.js';
import { showFired, hideFired } from './ui/screens/fired.js';
import { showShiftIntro, hideShiftIntro } from './ui/screens/shiftIntro.js';
import { initFps, setFpsVisible, isFpsVisible, countFrame, resetFps, frameStats } from './ui/fps.js';
import {
  initErrorCapture, initDebugPanel, addSection, toggleDebug, tickDebug, logError,
} from './ui/debug.js';
import { showRotateScreen } from './ui/screens/rotate.js';
import { showNarrowScreen } from './ui/screens/narrow.js';
import { showPauseScreen, hidePauseScreen } from './ui/screens/pause.js';
import { NavGrid } from './ai/navgrid.js';
import { NpcPool } from './ai/npcview.js';
import { Sight } from './ai/sight.js';
import { Thieves, TEVENT, TSTATE } from './ai/thief.js';
import { Police, POEVENT } from './ai/police.js';
import { Pedestrians } from './ai/pedestrians.js';
import { Breakables } from './world/breakables.js';
import { updateThreatHud } from './ui/threat.js';

const LOOP = CONFIG.LOOP;
const SH = CONFIG.SHIFT;
const FIXED_DT = LOOP.fixedDt;
const MIN_FRAME_MS = 1000 / LOOP.renderCapFps - LOOP.capToleranceMs;

// ---------- Game-state machine ----------

export const STATE = Object.freeze({
  BOOT: 'boot',
  LOADING: 'loading',
  PLAYING: 'playing',
  PAUSED: 'paused',
  SHIFT_INTRO: 'shiftIntro',         // Phase 4 placeholder: Start Shift
  SHIFT_COMPLETE: 'shiftComplete',   // 7:00 PM: Overtime or Clock Out
  FIRED: 'fired',                    // 3 strikes
  // Later phases add TITLE, MENU, CARD_PICK and the other screens from SPEC.md.
  // The delivery result and the new-order phone aren't states: play carries on
  // under them.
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
        setState(shift.doors.length ? STATE.SHIFT_INTRO : STATE.PLAYING);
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
      // A tackle or stomp freezes the action for a moment (hit-stop).
      if (hitStop > 0) {
        hitStop -= dt;
        return;
      }
      readStick(input.move);
      if (navGrid) navGrid.budget = CONFIG.NAVGRID.searchesPerStep;
      pizza.preStep(dt);              // pizza bounce: before the player moves
      player.update(dt, actions);
      pizza.update(dt, actions);
      if (breakables) breakables.update(dt, player);
      thieves.update(dt, actions);    // reads this step's Jump and Dash taps (tug-of-war)
      police.update(dt, actions);
      peds.update(dt);
      scoring.update(dt);
      updateCourierReaction(dt);
      consumeActions();
      game.simTime += dt;
      shift.update(dt);               // may end the shift (a state change)
    },
    render(alpha, frameDt) {
      renderPlayer(alpha, frameDt);
      setButtonFlag('slide', 'ring', player.rollWarning);
      // (On a wall run, Dash is an air dash.)
      const inAir = player.state === PSTATE.AIR || player.state === PSTATE.WALL_RUN;
      const dashReady = inAir ? player.airDashes > 0 : player.dashCooldown <= 0 || player.state === PSTATE.DASH;
      setButtonFlag('dash', 'cooldown', !dashReady);
      // Throw becomes Deliver near a customer's door.
      const deliver = pizza.deliverMode || pizza.aiming;
      setButtonLabel('throw', deliver ? 'DELIVER' : 'THROW');
      setButtonFlag('throw', 'deliver', deliver);
      setButtonFlag('throw', 'cooldown', !pizza.throwReady && !pizza.aiming);
      // Hide: only near a hide spot (Exit while hidden).
      const hidden = player.state === PSTATE.HIDE;
      setButtonShown('interact', hidden || !!police.nearSpot);
      setButtonLabel('interact', hidden ? 'EXIT' : 'HIDE');
      updateHud(pizza, player);
      updateShiftHud(shift, rating.value, frameDt);
      updateCombo(scoring, frameDt);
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

  // The world keeps drawing (the courier idles) behind these screens.
  [STATE.SHIFT_INTRO]: {
    simulate: false,
    draw: true,
    enter() {
      setHudVisible(false);
      clearOrderUi();
      showShiftIntro({ bank: shift.bank, banner: introBanner }, startRunFromIntro);
      introBanner = '';
    },
    exit() {
      hideShiftIntro();
    },
    render(alpha, frameDt) {
      renderPlayer(1, frameDt);
    },
  },

  [STATE.SHIFT_COMPLETE]: {
    simulate: false,
    draw: true,
    enter() {
      setHudVisible(false);
      clearOrderUi();
      stopCourierReaction();
      rig.anim.setLabMode({ kind: 'recipe', name: 'victory' });
      showShiftComplete(endInfo, { onOvertime: startOvertime, onClockOut: clockOut });
    },
    exit() {
      hideShiftComplete();
      rig.anim.setLabMode(null);
    },
    render(alpha, frameDt) {
      renderPlayer(1, frameDt);
    },
  },

  [STATE.FIRED]: {
    simulate: false,
    draw: true,
    enter() {
      setHudVisible(false);
      clearOrderUi();
      stopCourierReaction();
      rig.anim.setLabMode({ kind: 'recipe', name: 'fired' });
      showFired(endInfo, courierOnScreen(), { onRetry: retryAfterFired });
    },
    exit() {
      hideFired();
      rig.anim.setLabMode(null);
    },
    render(alpha, frameDt) {
      renderPlayer(1, frameDt);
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
let scoring = null;
let rating = null;
let shift = null;
let customer = null;
const focus = new THREE.Vector3();

// Phase 5: the navigation grid, NPCs, police and breakables.
let navGrid = null;        // the city's NavGrid (null on the Playground)
let npcPool = null;
let sight = null;
let thieves = null;
let police = null;
let peds = null;
let breakables = null;
let hitStop = 0;           // s of frozen action left after a tackle or stomp
let npcsWarm = false;
const aiCtx = { player: null, pizza: null, shift: null, scoring: null, police: null, breakables: null, sight: null, districtAt: null };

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
  pizzaView = new PizzaView(scene, pizza, rig, camera);
  pizza.on(onPizzaEvent);
  // Scoring listens before the shift, so a throw's style counts towards its delivery.
  scoring = new Scoring(player, pizza);
  rating = new PizzaRating();
  shift = new Shift(pizza, player, scoring, rating);
  shift.on(onShiftEvent);
  shift.setMap(map.allDoors || null, map.pads);
  buildAi();
  setupAi();
  pizza.setStops(map.pads, map.doors, map.targets);
  customer = new CustomerView(scene);
  waypoint = makeWaypoint();
  scene.add(waypoint.group);
  setNavMap(map.minimap || null);
  teleport(map.spawn);
  applyQuality(game.quality);
  renderPlayer(1, 0);
  buildTeleportButtons();
  buildDoorButtons();
}

// Swaps the map (debug panel). The player, camera and pizza move over to the new one.
function switchMap(id) {
  if (!MAPS[id] || !map) return;
  shift.stop();
  clearOrderUi();
  stopCourierReaction();
  pizza.clear();
  if (map.setActiveDoor) map.setActiveDoor(null);
  thieves.clear();
  police.clear();
  peds.clear();
  player.release();
  if (player.state === PSTATE.HIDE) player.exitHide();
  map.dispose();
  mapId = id;
  map = MAPS[id].create(scene);
  player.world = map.collision;
  pizza.world = map.collision;
  camCtrl.setWorld(map.collision);
  setupAi();
  pizza.setStops(map.pads, map.doors, map.targets);
  setNavMap(map.minimap || null);
  shift.setMap(map.allDoors || null, map.pads);
  teleport(map.spawn);
  applyQuality(game.quality);
  buildTeleportButtons();
  buildDoorButtons();
  redrawRequested = true;
  // The city starts a fresh run; the Playground has no shift (combo and style only).
  if (game.state !== STATE.PLAYING && game.state !== STATE.PAUSED) setState(STATE.PLAYING);
  if (shift.doors.length) startRun();
}

// ---------- Thieves, police, pedestrians and breakables (Phase 5) ----------

function buildAi() {
  sight = new Sight();
  sight.setCamera(camera);
  npcPool = new NpcPool(scene);
  thieves = new Thieves(scene, npcPool);
  police = new Police(scene, npcPool);
  peds = new Pedestrians(scene);
  aiCtx.player = player;
  aiCtx.pizza = pizza;
  aiCtx.shift = shift;
  aiCtx.scoring = scoring;
  aiCtx.police = police;
  aiCtx.sight = sight;
  aiCtx.districtAt = districtAt;
  thieves.bind(aiCtx);
  police.bind(aiCtx);
  peds.bind(aiCtx);
  thieves.on(onThiefEvent);
  police.on(onPoliceEvent);
}

// The current map's nav grid and breakables (the city has them; the Playground doesn't).
function setupAi() {
  if (breakables) {
    breakables.dispose();
    breakables = null;
  }
  navGrid = null;
  if (map.navBounds) {
    navGrid = new NavGrid(map.collision, map.navBounds);
    breakables = new Breakables(scene, map.breakableSpecs);
    breakables.onSmash = onSmash;
    map.targets = breakables.targets;    // the thrown pizza smashes them too
    const st = navGrid.stats;
    logLine('nav grid: ' + st.nodes + ' nodes, ' + st.climbLinks + ' climb links, ' + st.gapLinks + ' gap links (' + Math.round(navGrid.buildMs) + ' ms)');
  }
  aiCtx.breakables = breakables;
  sight.setWorld(map.collision);
  thieves.setMap(navGrid, map.collision, map);
  police.setMap(navGrid, map.collision, map);
  peds.setMap(navGrid, map.collision);
  // Build the thieves and cops once up front, so none is built mid-chase.
  if (navGrid && !npcsWarm) {
    npcsWarm = true;
    npcPool.prewarm('snatcher', 2);
    npcPool.prewarm('sprinter', 1);
    npcPool.prewarm('rat', 1);
    npcPool.prewarm('bikeBandit', 1);
    npcPool.prewarm('cop', 3);
  }
}

// Everyone goes home (new run, back to HQ).
function clearAi() {
  thieves.clear();
  police.clear();
  player.release();
  hitStop = 0;
}

function onSmash(rec, byPlayer) {
  if (!byPlayer) return;
  scoring.addMove('smash', CONFIG.SCORING.style.smash);
  police.chaos(CONFIG.POLICE.chaos.breakable);
  logLine('smashed a ' + rec.kind);
}

function onThiefEvent(type, v) {
  switch (type) {
    case TEVENT.SPAWN:
      logLine('thief: ' + v.type.name + ' appeared ' + Math.round(v.distance || 0) + ' m away');
      break;
    case TEVENT.LUNGE:
      logLine(v.type.name + ' lunges');
      break;
    case TEVENT.GRAB:
      stopCourierReaction();
      logLine(v.type.name + ' grabbed the pizza: tug-of-war');
      break;
    case TEVENT.SHOOK_FREE:
      showPop('SHOOK FREE!', 'good');
      logLine('shook the thief off (pizza -' + CONFIG.THIEVES.tugLoss + ')');
      break;
    case TEVENT.STOLEN:
      showBigText('PIZZA STOLEN!', 'bad', 1600);
      logLine(v.type.name + ' stole the pizza');
      break;
    case TEVENT.STUNNED:
      logLine('thief stunned (' + v.how + ')');
      break;
    case TEVENT.DROPPED:
      showPop('GRAB IT BACK!', 'good');
      break;
    case TEVENT.ESCAPED:
      // With an order on, the shift's FAILED message says it.
      if (!shift.active || !shift.order || shift.order.status !== 'failed') showBigText('THIEF GOT AWAY!', 'bad', 1800);
      logLine(v.type.name + ' got away with the pizza');
      break;
    case TEVENT.HIT_STOP:
      hitStop = Math.max(hitStop, v);
      break;
    default:
      break;
  }
}

function onPoliceEvent(type, v) {
  switch (type) {
    case POEVENT.STARS:
      logLine('police heat: ' + v + (v === 1 ? ' star' : ' stars'));
      break;
    case POEVENT.WHISTLE:
      showPop('WHISTLE! A COP SPOTTED YOU', 'bad');
      break;
    case POEVENT.TASED:
      showPop('TASED! SLOWED DOWN', 'bad');
      rig.anim.flinch();
      rig.anim.react('shocked', 1.2);
      logLine('tased');
      break;
    case POEVENT.DODGED:
      showPop('DODGED!', 'good');
      break;
    case POEVENT.BUSTED:
      stopCourierReaction();
      showBigText('BUSTED!', 'bad', 2000);
      logLine('BUSTED');
      break;
    case POEVENT.BUSTED_DONE:
      thieves.clear();
      teleport(map.spawn);
      break;
    case POEVENT.HEAT_LOST:
      showToast('Heat lost', 'good');
      logLine('lost the police');
      break;
    case POEVENT.HIDE:
      if (v) showPop('THEY SAW YOU HIDE!', 'bad');
      break;
    default:
      break;
  }
}

// The courier's pose while a thief tugs at the pizza or a cop has them.
const TUG_POSE = Object.freeze({ kind: 'pose', name: 'hitFlinch', osc: [{ joint: 'chestTwist', amp: 15, hz: 8 }], carry: 'low' });
const BUSTED_POSE = Object.freeze({ kind: 'recipe', name: 'busted' });
let courierHeld = null;

function updateCourierHold() {
  const want = police.busted ? BUSTED_POSE : thieves.tugger ? TUG_POSE : null;
  if (want === courierHeld) return;
  courierHeld = want;
  rig.anim.setLabMode(want);
  if (want === TUG_POSE) rig.anim.react('shocked', 0.8);
}

// Minimap dots: thieves red, cops (and their car and drone) blue.
const DOTS = [];
const dotList = [];
for (let i = 0; i < 16; i++) DOTS.push({ x: 0, z: 0, colour: '' });
function addDot(x, z, colour) {
  if (dotList.length >= DOTS.length) return;
  const d = DOTS[dotList.length];
  d.x = x;
  d.z = z;
  d.colour = colour;
  dotList.push(d);
}
function updateDots() {
  dotList.length = 0;
  const H = CONFIG.HUD;
  for (const t of thieves.list) if (t.active && t.state !== TSTATE.RUN_OFF) addDot(t.agent.x, t.agent.z, H.thiefDotColour);
  for (const c of police.cops) if (c.active) addDot(c.agent.x, c.agent.z, H.copDotColour);
  if (police.car && police.car.active) addDot(police.car.x, police.car.z, H.copDotColour);
  if (police.drone && police.drone.active) addDot(police.drone.x, police.drone.z, H.copDotColour);
  nav.dots = dotList;
}

// ---------- The shift: orders, results and the end screens (Phase 4) ----------

let introBanner = '';    // e.g. "CLOCKED OUT! +$1,240 banked" on the next shift intro
let endInfo = null;      // the COMPLETE or FIRED event's info, for its screen
let lastRuin = '';       // why the pizza was last ruined ('heat' or 'condition')

// A new run from shift 1 (Start Shift, Try Again, switching to the city).
function startRun() {
  clearOrderUi();
  clearAi();
  resetCash();
  shift.startRun();
}

function startRunFromIntro() {
  if (game.state !== STATE.SHIFT_INTRO) return;
  setState(STATE.PLAYING);
  startRun();
  requestWakeLock();
  resumeAudio();
}

// Overtime: straight into the next shift, from where you stand, with the pizza you carry.
function startOvertime() {
  if (game.state !== STATE.SHIFT_COMPLETE) return;
  setState(STATE.PLAYING);
  shift.overtime();
}

// Clock Out: bank the run's cash and go back to HQ.
function clockOut() {
  if (game.state !== STATE.SHIFT_COMPLETE) return;
  const banked = shift.clockOut();
  backToHq();
  introBanner = 'CLOCKED OUT!  +' + formatCash(banked) + ' banked';
  setState(STATE.SHIFT_INTRO);
}

function retryAfterFired() {
  if (game.state !== STATE.FIRED) return;
  backToHq();
  setState(STATE.PLAYING);
  startRun();
}

function backToHq() {
  clearAi();
  pizza.clear();
  scoring.reset();
  teleport(map.spawn);
}

// The live door goes dark and the customer goes in.
function clearOrderDoor() {
  if (map.setActiveDoor) map.setActiveDoor(null);
  pizza.setStops(map.pads, map.doors, map.targets);
  customer.hide();
  clearSpeech();
}

// Everything about the current order leaves the screen at once.
function clearOrderUi() {
  hideNewOrder();
  hideDeliveryResult();
  holdOrderCard(false);
  if (map && customer) clearOrderDoor();
}

// Roughly what an order pays (B rank, 4 stars), for the phone.
function payHint(o) {
  const b = CONFIG.SCORING.ranks.find((r) => r.id === 'B');
  return deliveryPay({
    routeMetres: o.routeMetres, rank: b, typePay: o.type.pay, shiftPay: shift.shiftPay,
    rating: rating.value, stars: 4, tipMul: 1,
  }).total;
}

function logLine(text) {
  moveLog.push(game.simTime.toFixed(1) + ' s  ' + text);
  if (moveLog.length > CONFIG.DEBUG.moveLogLength) moveLog.shift();
}

function onShiftEvent(type, v) {
  switch (type) {
    case SHEVENT.SHIFT_START:
      clearOrderUi();
      showBigText('SHIFT ' + v.shiftNum, 'good', 1600);
      if (v.overtime) showToast('Overtime: pay x' + shift.shiftPay.toFixed(2), 'good');
      logLine('shift ' + v.shiftNum + ' started');
      break;
    case SHEVENT.ORDER: {
      hideDeliveryResult();
      map.setActiveDoor(v.door);
      pizza.setStops(map.pads, map.doors, map.targets);
      customer.show(v);
      say(v.waitingLine, '', 0);
      holdOrderCard(true);
      showNewOrder(v, orderCardRect, () => holdOrderCard(false), payHint(v));
      logLine('order #' + v.n + ': ' + v.type.label + ' for ' + v.customer.name + ', ' + v.address +
        ' (' + v.routeMetres + ' m, par ' + Math.round(v.par) + ' s)');
      break;
    }
    case SHEVENT.PICKUP:
      showPop('DELIVER TO ' + v.address.toUpperCase(), 'good');
      break;
    case SHEVENT.DELIVERED:
      // The door stays lit for the celebration, but takes no second pizza.
      pizza.setStops(map.pads, [], map.targets);
      showDeliveryResult(v);
      customer.react(lineKindForRank(v.rank.id), v.rank.id);
      clearSpeech();   // the result panel's bubble speaks for them
      startCourierReaction(v.rank.id);
      logLine('delivered: rank ' + v.rank.id + ' (score ' + Math.round(v.score.total) + ', ' + v.time.toFixed(1) +
        ' s, par ' + Math.round(v.par) + ' s), ' + formatCash(v.total));
      break;
    case SHEVENT.RESULT_DONE:
      clearOrderDoor();
      break;
    case SHEVENT.FAILED: {
      const text = v.reason === 'late' ? 'ORDER CANCELLED!' : v.reason === 'cold' ? 'TOO COLD!'
        : v.reason === 'stolen' ? 'THIEF GOT AWAY!' : v.reason === 'busted' ? '' : lastRuin === 'heat' ? 'PIZZA WENT COLD!' : 'PIZZA RUINED!';
      if (text) showBigText(text, 'bad', 1800);   // (Busted says BUSTED! already)
      pizza.setStops(map.pads, [], map.targets);
      customer.react('fail', 'D');
      say(v.line, 'bad', SH.failedOrderDelay * 1000);
      logLine('order failed (' + v.reason + ')');
      break;
    }
    case SHEVENT.STRIKE:
      showToast('STRIKE ' + v.strikes + ' OF ' + v.max + (v.strikes >= v.max ? ': YOU\'RE FIRED!' : ''), 'bad');
      break;
    case SHEVENT.WARNING:
      showBigText(v + ' MINUTES LEFT!', 'bad', 1800);
      break;
    case SHEVENT.COMPLETE:
      endInfo = v;
      logLine('shift complete');
      setState(STATE.SHIFT_COMPLETE);
      break;
    case SHEVENT.FIRED:
      endInfo = v;
      logLine('FIRED');
      setState(STATE.FIRED);
      break;
    default:
      break;
  }
}

// Where the courier is on screen (CSS px), for the FIRED spotlight.
const _spot = new THREE.Vector3();
function courierOnScreen() {
  camera.updateMatrixWorld();
  _spot.set(player.x, player.y + 1, player.z).project(camera);
  return { x: (_spot.x + 1) * 0.5 * platform.width, y: (1 - _spot.y) * 0.5 * platform.height };
}

// The courier's reaction to the rank, if stood still: a backflip for SSS, a fist pump
// for S and SS, a thumbs up for A and B, a shrug for C and D. Moving cancels it.
const courierAnim = { name: null, t: 0, dur: 0 };

function startCourierReaction(rankId) {
  if (player.state !== PSTATE.GROUND || player.hSpeed > 0.6 || input.move.active) return;
  const name = rankId === 'SSS' ? 'backflip'
    : rankId === 'SS' || rankId === 'S' ? 'fistPump'
      : rankId === 'A' || rankId === 'B' ? 'thumbsUp' : 'shrug';
  rig.anim.setLabMode({ kind: 'recipe', name });
  courierAnim.name = name;
  courierAnim.t = 0;
  courierAnim.dur = (RECIPES[name] ? RECIPES[name].dur : 900) / 1000 + 0.35;
}

function stopCourierReaction() {
  if (!courierAnim.name) return;
  courierAnim.name = null;
  rig.anim.setLabMode(null);
}

function updateCourierReaction(dt) {
  if (!courierAnim.name) return;
  courierAnim.t += dt;
  if (courierAnim.t > courierAnim.dur || input.move.active || player.state !== PSTATE.GROUND || player.hSpeed > 0.6) {
    stopCourierReaction();
  }
}

// The door of the order in progress (debug teleports).
function orderDoor() {
  return shift && shift.order ? shift.order.door : null;
}

function nearestDoor() {
  let best = null;
  let bestD = Infinity;
  for (const d of map.allDoors) {
    const dd = (d.position.x - player.x) ** 2 + (d.position.z - player.z) ** 2;
    if (dd < bestD) {
      bestD = dd;
      best = d;
    }
  }
  return best;
}

// Debug: a new order at this door (or a random one), dropping the one in progress.
function debugOrder(opts) {
  if (!shift.active) return null;
  shift.dropOrder();
  return shift.newOrder(opts);
}

// Debug: a thief of this type 12-30 m away (handing you a pizza to steal if you have none).
function debugThief(typeId) {
  if (!thieves || !navGrid) return null;
  if (!pizza.hasPizza) pizza.give(null);
  const t = thieves.spawn(typeId, true);
  if (t && game.state === STATE.PAUSED) redrawRequested = true;
  return t;
}

// Debug: delivers the pizza to the order's door by hand, right now.
function deliverNow() {
  const o = shift.order;
  if (!o || o.status !== 'active' || !map.doors.length) return null;
  if (!pizza.hasPizza) pizza.give(null);
  pizza.deliver(map.doors[0], 'hand');
  return shift.result;
}

function teleportToDoor(far) {
  const d = orderDoor();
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

let waypointColour = -1;

function updateWaypoint(x, y, z) {
  let kind = null;
  let colour = CONFIG.NAV.beamColour;
  const o = shift.active ? shift.order : null;
  const carrier = thieves.carrier;
  if (pizza.state === PIZZA.STOLEN && carrier) {
    // A thief has it: the compass and minimap point at them (no beam).
    navTarget.x = carrier.agent.x;
    navTarget.y = carrier.agent.y;
    navTarget.z = carrier.agent.z;
    navTarget.colour = CONFIG.HUD.thiefDotColour;
    if (waypoint.kind !== null) waypoint.set(null, 0, 0, 0, colour);
    nav.target = navTarget;
    return;
  }
  if (pizza.hasPizza) {
    // Heading for the order's door (in the order type's colour). With no order on the
    // way, nothing to point at; on the Playground, the nearest practice door.
    let door = null;
    if (o && o.status === 'active' && map.doors.length) door = map.doors[0];
    else if (!shift.active && map.doors.length) door = nearest(map.doors, x, z);
    if (door) {
      kind = 'door';
      navTarget.x = door.x;
      navTarget.y = door.y;
      navTarget.z = door.z;
      if (o && door === map.doors[0] && o.status === 'active') {
        colour = o.colour;
        navTarget.colour = o.colourCss;
      } else navTarget.colour = BEAM_HEX;
    }
  } else if (map.pads.length) {
    const pad = nearest(map.pads, x, z);
    kind = 'pad';
    navTarget.x = pad.x;
    navTarget.y = pad.y;
    navTarget.z = pad.z;
    navTarget.colour = '#FFFFFF';
  }
  if (kind !== waypoint.kind || navTarget.x !== waypoint.x || navTarget.z !== waypoint.z || colour !== waypointColour) {
    waypoint.set(kind, navTarget.x, navTarget.y, navTarget.z, colour);
    waypointColour = colour;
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
  customer.update(frameDt, x, z, pizza.hasPizza);
  camera.updateMatrixWorld();
  // Thieves, cops, pedestrians and the bits of smashed crates.
  sight.update();
  const cp = camera.position;
  thieves.render(frameDt, alpha, cp);
  police.render(frameDt, alpha, cp);
  peds.render(frameDt, alpha, cp);
  if (breakables) breakables.render(frameDt);
  updateCourierHold();
  updateDots();
  updateThreatHud(thieves, police, player, camera, platform.width, platform.height);
  if (customer.visible) updateSpeech(camera, customer.x, customer.headY, customer.z, x, z, platform.width, platform.height);
  else updateSpeech(camera, null, 0, 0, x, z, platform.width, platform.height);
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
      break;
    case PZEVENT.BOUNCE:
      text = 'Pizza Step (' + value + ' this jump)';   // the move feed shows it
      break;
    case PZEVENT.TARGET:
      if (!value || !value.breakable) showPop('DING!', 'good');   // smashes show in the move feed
      text = 'hit ' + (value && value.name ? value.name : 'a target');
      break;
    case PZEVENT.RECOVERED:
      showBigText('RECOVERED!', 'good', 1400);
      text = 'pizza recovered from a thief';
      break;
    case PZEVENT.LOST:
      text = 'pizza lost (' + value + ')';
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
      // In a shift, the delivery result screen takes over (this runs before the shift's
      // listener). On the Playground: the Phase 2 messages.
      if (!shift || !shift.active) {
        showBigText('DELIVERED!', 'good', 1500);
        if (value.method === 'throw') showPop(value.metres.toFixed(1) + ' m THROW  +' + value.style + (value.bonus ? '  (x1.5)' : ''), 'good');
        else showPop('HAND DELIVERY', 'good');
      }
      if (value.method === 'throw') {
        text = 'delivered: ' + value.metres.toFixed(1) + ' m throw, style ' + value.style + (value.midAir ? ', mid-air' : '') + (value.afterKick ? ', after a wall kick' : '');
      } else {
        text = 'delivered by hand';
      }
      break;
    }
    case PZEVENT.RUINED:
      lastRuin = value;
      // With an order on, the shift's FAILED message says it.
      if (!shift || !shift.active || !shift.order || shift.order.status !== 'active') {
        showBigText(value === 'heat' ? 'PIZZA WENT COLD!' : 'PIZZA RUINED!', 'bad', 1800);
      }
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
  doorSection.buttons(map.allDoors.map((d) => ({
    label: d.id,
    onTap: () => {
      if (!debugOrder({ door: d })) return;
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

  addSection('Shift')
    .row('Shift', () => {
      if (!shift) return '-';
      if (!shift.run) return 'no run (' + shift.phase + ')' + (shift.doors.length ? '' : ', no orders on this map');
      return shift.shiftNum + ', ' + shift.clockText + ' (' + Math.round(shift.clock) + ' of ' + SH.realSeconds + ' s), ' + shift.phase +
        (shift.clockPaused ? ', clock paused' : '') + '\nstrikes ' + shift.strikes + ' of ' + shift.maxStrikes + ', pay x' + shift.shiftPay.toFixed(2);
    })
    .row('Order', () => {
      const o = shift && shift.order;
      if (!o) return 'none';
      return '#' + o.n + ' ' + o.type.label + ' for ' + o.customer.name + ' (' + o.status + ')\n' + o.address + ', ' + o.district +
        (o.door.type === 'window' ? ' (window)' : '') + '\n' + o.elapsed.toFixed(1) + ' s, par ' + o.par.toFixed(1) + ', max ' + o.max.toFixed(1) +
        ', ' + o.routeMetres + ' m' + (o.pickedUp ? ', has pizza' : '');
    })
    .row('Last result', () => {
      const r = shift && shift.result;
      if (!r) return 'none';
      const sc = r.score;
      return r.rank.id + ', score ' + sc.total.toFixed(1) + ' (speed ' + sc.speed.toFixed(1) + ', condition ' + sc.condition.toFixed(1) +
        ', heat ' + sc.heat.toFixed(1) + ', style ' + sc.style.toFixed(1) + ')\n' + formatCash(r.pay) + ' + ' + formatCash(r.tip) + ' tip, ' + r.stars + ' stars';
    })
    .row('Cash', () => (shift ? 'run ' + formatCash(shift.cash) + ', banked ' + formatCash(shift.bank) : '-'))
    .row('Rating', () => (rating ? rating.value.toFixed(2) + ' (' + rating.history.length + ' customers)' : '-'))
    .row('Combo', () => (scoring ? 'x' + scoring.mult.toFixed(1) + ' ' + (scoring.word || '') + ', ' + scoring.chain + ' moves, ' +
      Math.round(scoring.comboTimeLeft * 10) / 10 + ' s left\ndelivery style ' + scoring.deliveryStyle + ', best x' + scoring.bestMult.toFixed(1) : '-'))
    .buttons([
      { label: 'Start new run', onTap: () => {
        if (!shift.doors.length) return;
        if (game.state !== STATE.PLAYING && game.state !== STATE.PAUSED) setState(STATE.PLAYING);
        startRun();
      } },
      { label: 'Order: Standard', onTap: () => debugOrder({ type: 'standard' }) },
      { label: 'Order: Rush', onTap: () => debugOrder({ type: 'rush' }) },
      { label: 'Order: Hot and Fresh', onTap: () => debugOrder({ type: 'hot' }) },
      { label: 'Deliver now', onTap: deliverNow },
      { label: 'Drop order', onTap: () => {
        shift.dropOrder();
        clearOrderUi();
      } },
      { label: 'Fail order (strike)', onTap: () => shift.fail('late') },
      { label: 'Strike', onTap: () => shift.active && shift.strike('debug') },
      { label: 'Ruin pizza', onTap: () => pizza.damage(1000) },
      { label: 'Clock +1 min', onTap: () => { shift.clock += SH.realSeconds / SH.gameMinutes; } },
      { label: 'Clock to 6:54', onTap: () => { shift.clock = Math.max(shift.clock, SH.realSeconds * 54 / 60); } },
      { label: 'End shift (7:00)', onTap: () => { shift.clock = SH.realSeconds; } },
      { label: 'Go to door', onTap: () => teleportToDoor(false) },
      { label: 'Go 38 m back', onTap: () => teleportToDoor(true) },
      { label: 'Nearest door', onTap: () => map.allDoors && debugOrder({ door: nearestDoor() }) },
    ]);
  addSection('Thieves and police')
    .row('Nav grid', () => {
      if (!navGrid) return 'none on this map';
      const st = navGrid.stats;
      return st.nodes + ' nodes (' + st.roofNodes + ' on roofs), ' + st.climbLinks + ' climb links, ' + st.gapLinks + ' gap links\n' +
        'built in ' + Math.round(navGrid.buildMs) + ' ms, ' + navGrid.searches + ' searches, last ' + navGrid.lastExpansions + ' nodes';
    })
    .row('Thieves', () => {
      if (!thieves || !navGrid) return '-';
      let s = thieves.activeCount + ' of ' + thieves.maxActive + (thieves.enabled ? '' : ' (off)') +
        ', next in ' + Math.max(0, thieves.spawnT).toFixed(0) + ' s';
      for (const t of thieves.list) {
        if (!t.active) continue;
        s += '\n' + t.type.name + ': ' + t.state + ', ' + t.distance.toFixed(0) + ' m' + (t.hasBox ? ', HAS THE PIZZA (' + t.escapeT.toFixed(0) + ' s)' : '');
      }
      const st = thieves.stats;
      return s + '\nstolen ' + st.stolen + ', recovered ' + st.recovered + ', got away ' + st.escaped + ', stunned ' + st.stunned;
    })
    .row('Police', () => {
      if (!police || !navGrid) return '-';
      let cops = 0;
      for (const c of police.cops) if (c.active) cops++;
      return 'heat ' + Math.round(police.heat) + ' (' + police.stars + ' stars), ' + (police.copSeesPlayer ? 'SEEN' : 'unseen for ' + police.unseenT.toFixed(0) + ' s') +
        '\n' + cops + ' cops' + (police.car && police.car.active ? ', patrol car (' + police.car.state + ')' : '') +
        (police.drone && police.drone.active ? ', drone' : '') + (police.roadblock.active ? ', roadblock' : '') +
        '\nbusted ' + police.stats.busted + ', lost them ' + police.stats.lost + ', tased ' + police.stats.tased;
    })
    .row('Street life', () => (peds && navGrid ? peds.activeCount + ' pedestrians (' + peds.bumped + ' knocked over), ' +
      (breakables ? breakables.intactCount + ' of ' + breakables.records.length + ' breakables intact' : '') + ', ' + (npcPool ? npcPool.count : 0) + ' NPC bodies built' : '-'))
    .buttons([
      { label: 'Snatcher', onTap: () => debugThief('snatcher') },
      { label: 'Sprinter', onTap: () => debugThief('sprinter') },
      { label: 'Rooftop Rat', onTap: () => debugThief('rat') },
      { label: 'Bike Bandit', onTap: () => debugThief('bikeBandit') },
      { label: 'Clear thieves', onTap: () => thieves && thieves.clear() },
      { label: 'Thieves spawn', isOn: () => thieves && thieves.enabled, onTap: () => { thieves.enabled = !thieves.enabled; } },
      { label: 'Heat +100', onTap: () => police && police.chaos(100) },
      { label: 'Clear heat', onTap: () => police && police.clear() },
      { label: 'Pedestrians', isOn: () => peds && peds.enabled, onTap: () => { peds.enabled = !peds.enabled; } },
    ]);
  doorSection = addSection('All doors (tap: an order there, and go)');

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
  initSpeech(document.getElementById('hud'));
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
    get shift() { return shift; },
    get scoring() { return scoring; },
    get rating() { return rating; },
    get customer() { return customer; },
    get rig() { return rig; },
    get camCtrl() { return camCtrl; },
    get navGrid() { return navGrid; },
    get thieves() { return thieves; },
    get police() { return police; },
    get peds() { return peds; },
    get breakables() { return breakables; },
    get npcPool() { return npcPool; },
    teleport: (i) => teleport(map.teleports[i]),
    teleportTo: (t) => teleport(t),
    switchMap,
    debugOrder,
    debugThief,
    deliverNow,
    three: { THREE, get renderer() { return renderer; }, get scene() { return scene; }, get camera() { return camera; } },
  };

  requestAnimationFrame(frame);
}

try {
  boot();
} catch (err) {
  failBoot(err);
}

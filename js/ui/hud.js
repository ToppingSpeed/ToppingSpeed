// Topping Speed: the in-game HUD (HTML over the canvas).
// Phase 2: the pizza status widget (bottom-centre: a box icon with a condition bar and
// a heat thermometer, steam when hot, cracks under 30), big centre text ("DELIVERED!",
// "PIZZA RUINED!") and small pop-ups ("PIZZA STEP!").
// Phase 3: navigation. The compass bar (top-centre, compass.js) and the minimap
// (top-left, minimap.js) both point at the waypoint target.
// Phase 5: threat arrows, "!" marks, the red edge, SHAKE FREE!, the chase timer, the
// police heat badges and the hide prompt (threat.js).
// Phase 4: the shift clock, strikes, shift number, order card, cash, rating and toasts
// (shiftHud.js), the combo meter and move feed (combo.js), and here: the speed
// ("54 km/h") next to the pizza status, the ability pips above it (double jump, air
// dash, throw ready) and the speed lines over the whole screen above 12 m/s.
// DOM is only touched when a shown value changes.

import { CONFIG } from '../config.js';
import { PIZZA } from '../pizza/pizza.js';
import { initCompass } from './compass.js';
import { initMinimap } from './minimap.js';
import { initShiftHud } from './shiftHud.js';
import { initCombo } from './combo.js';
import { initThreatHud } from './threat.js';

const Z = CONFIG.PIZZA;

let root = null;
let statusEl = null;
let condFill = null;
let condNum = null;
let heatFill = null;
let heatNum = null;
let noteEl = null;
let tagEl = null;
let bigEl = null;
let popsEl = null;
const pops = [];
const popTimes = [];
let nextPop = 0;
let bigTimer = null;
let compass = null;
let minimap = null;
let speedEl = null;
let pipEls = null;
let linesEl = null;

const shown = { cond: -1, heat: -1, cls: '', note: '', kmh: -1, pips: '', lines: -1 };
const POP_LANE_MS = 700;   // a pop-up keeps its lane this long

const CRACKS =
  '<svg class="pz-cracks" viewBox="0 0 56 56" aria-hidden="true">' +
  '<polyline points="6,14 16,22 13,30 22,36 20,46" />' +
  '<polyline points="50,10 41,18 44,26 36,31" />' +
  '<polyline points="34,52 31,44 38,40" />' +
  '</svg>';

export function initHud(uiEl) {
  root = document.createElement('div');
  root.id = 'hud';
  root.className = 'hidden';
  root.innerHTML =
    '<div id="speed-lines"><div class="sl a"></div><div class="sl b"></div></div>' +
    '<div id="pops"></div>' +
    '<div id="big-text" class="hidden"></div>' +
    '<div id="pizza-status" class="none">' +
      '<div class="pz-icon">' +
        '<div class="pz-steam"><i></i><i></i><i></i></div>' +
        '<div class="pz-box"><div class="pz-lid"></div><div class="pz-logo"></div><div class="pz-band"></div>' + CRACKS + '</div>' +
        '<div class="pz-tag">OUT</div>' +
      '</div>' +
      '<div class="pz-meters">' +
        '<div class="pz-row cond"><span class="pz-label">CONDITION</span>' +
          '<div class="pz-bar"><div class="fill"></div></div><span class="pz-num">100</span></div>' +
        '<div class="pz-row heat"><span class="pz-label">HEAT</span>' +
          '<div class="pz-thermo"><div class="tube"><div class="fill"></div></div><div class="bulb"></div></div>' +
          '<span class="pz-num">100</span></div>' +
      '</div>' +
      '<div class="pz-note"></div>' +
      '<div class="pz-pips">' +
        '<div class="pip jump"><i></i><span>JUMP</span></div>' +
        '<div class="pip dash"><i></i><span>DASH</span></div>' +
        '<div class="pip throw"><i></i><span>THROW</span></div>' +
      '</div>' +
      '<div class="pz-speed"><b>0</b><span>km/h</span></div>' +
    '</div>';
  uiEl.insertBefore(root, uiEl.firstChild);
  const top = document.createElement('div');
  top.id = 'hud-top';
  root.appendChild(top);
  compass = initCompass(top);
  const tl = document.createElement('div');
  tl.id = 'hud-tl';
  root.appendChild(tl);
  minimap = initMinimap(tl);
  initShiftHud(root, top, tl);
  initCombo(root);
  initThreatHud(root, root.querySelector('#hud-tr'));
  statusEl = root.querySelector('#pizza-status');
  speedEl = root.querySelector('.pz-speed b');
  pipEls = {
    jump: root.querySelector('.pip.jump'),
    dash: root.querySelector('.pip.dash'),
    throw: root.querySelector('.pip.throw'),
  };
  linesEl = root.querySelector('#speed-lines');
  drawSpeedLines(root.querySelectorAll('#speed-lines .sl'));
  condFill = root.querySelector('.pz-row.cond .fill');
  condNum = root.querySelector('.pz-row.cond .pz-num');
  heatFill = root.querySelector('.pz-row.heat .fill');
  heatNum = root.querySelector('.pz-row.heat .pz-num');
  noteEl = root.querySelector('.pz-note');
  tagEl = root.querySelector('.pz-tag');
  bigEl = root.querySelector('#big-text');
  popsEl = root.querySelector('#pops');
  for (let i = 0; i < 4; i++) {
    const el = document.createElement('div');
    el.className = 'pop hidden';
    popsEl.appendChild(el);
    pops.push(el);
    popTimes.push(-1e9);
  }
}

export function setHudVisible(on) {
  if (root) root.classList.toggle('hidden', !on);
}

// Speed lines: two pre-drawn layers of streaks from the screen edges, flickering in
// turn (only opacity changes, so the iPad composites them cheaply).
function drawSpeedLines(layers) {
  for (let k = 0; k < layers.length; k++) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 768;
    const g = c.getContext('2d');
    let seed = 1234 + k * 977;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    g.translate(512, 384);
    for (let i = 0; i < 90; i++) {
      const a = rand() * Math.PI * 2;
      const r0 = 330 + rand() * 120;
      const r1 = r0 + 200 + rand() * 300;
      const w = 1.5 + rand() * 3.5;
      g.strokeStyle = 'rgba(255,255,255,' + (0.35 + rand() * 0.5).toFixed(2) + ')';
      g.lineWidth = w;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(Math.cos(a) * r0 * 1.33, Math.sin(a) * r0);
      g.lineTo(Math.cos(a) * r1 * 1.33, Math.sin(a) * r1);
      g.stroke();
    }
    layers[k].style.backgroundImage = 'url(' + c.toDataURL('image/png') + ')';
    c.width = c.height = 1;
  }
}

// Called every rendered frame. pizza: the Pizza (js/pizza/pizza.js); player: the
// Player (js/player/player.js), for the speed, pips and speed lines.
export function updateHud(pizza, player) {
  if (!root) return;
  if (player) updateMovement(pizza, player);
  const has = pizza.hasPizza;
  const cond = has ? Math.ceil(pizza.condition) : 0;
  const heat = has ? Math.ceil(pizza.heat) : 0;

  const stolen = pizza.state === PIZZA.STOLEN;
  let cls = has ? '' : 'none';
  if (stolen) cls += ' out stolen';
  if (has) {
    if (pizza.isOut) cls += ' out';
    if (heat >= Z.hotAbove) cls += ' hot';
    else if (heat < 35) cls += ' cold';
    if (cond < Z.crackedBelow) cls += ' cracked';
    if (cond < Z.lowWarning) cls += ' warn-cond';
    if (heat < Z.lowWarning) cls += ' warn-heat';
    cls += cond > 60 ? ' cond-good' : cond >= Z.crackedBelow ? ' cond-ok' : ' cond-bad';
  }
  if (cls !== shown.cls) {
    statusEl.className = cls;
    tagEl.textContent = stolen ? 'STOLEN' : 'OUT';
    shown.cls = cls;
  }
  if (cond !== shown.cond) {
    condFill.style.transform = 'scaleX(' + (cond / Z.conditionStart).toFixed(3) + ')';
    condNum.textContent = String(cond);
    shown.cond = cond;
  }
  if (heat !== shown.heat) {
    heatFill.style.transform = 'scaleX(' + (heat / Z.heatStart).toFixed(3) + ')';
    heatNum.textContent = heat + '°';
    shown.heat = heat;
  }
  const note = stolen ? 'A thief has it: catch them!' : has ? (pizza.aiming ? 'Slide your thumb to aim, let go to throw' : pizza.deliverMode ? 'Walk into the ring, or hold Throw to aim' : '') : 'No pizza: run over a pick-up pad';
  if (note !== shown.note) {
    noteEl.textContent = note;
    noteEl.classList.toggle('hidden', note === '');
    shown.note = note;
  }
}

const H = CONFIG.HUD;

function updateMovement(pizza, player) {
  const sp = player.hSpeed;
  const kmh = Math.round(sp * 3.6);
  if (kmh !== shown.kmh) {
    speedEl.textContent = String(kmh);
    shown.kmh = kmh;
  }
  // Pips: lit when the move is ready.
  const inAir = !player.grounded;
  const dj = player.canDoubleJump;
  const dash = inAir ? player.airDashes > 0 : player.dashCooldown <= 0;
  const thr = pizza.hasPizza && pizza.throwReady;
  const pips = (dj ? 1 : 0) + (dash ? 2 : 0) + (thr ? 4 : 0) + (pizza.hasPizza ? 8 : 0);
  const key = String(pips);
  if (key !== shown.pips) {
    pipEls.jump.classList.toggle('off', !dj);
    pipEls.dash.classList.toggle('off', !dash);
    pipEls.throw.classList.toggle('off', !thr);
    pipEls.throw.classList.toggle('hidden', !pizza.hasPizza);
    shown.pips = key;
  }
  // Speed lines fade in above 12 m/s.
  const k = Math.max(0, Math.min(1, (sp - H.speedLinesFrom) / (H.speedLinesFull - H.speedLinesFrom)));
  const o = Math.round(k * H.speedLinesOpacity * 50) / 50;
  if (o !== shown.lines) {
    linesEl.style.opacity = String(o);
    linesEl.classList.toggle('hidden', o <= 0);
    shown.lines = o;
  }
}

// The city picture for the minimap (city.minimap), or null on maps without one.
export function setNavMap(mapInfo) {
  if (minimap) minimap.setMap(mapInfo);
  if (root) root.classList.toggle('no-map', !mapInfo);
}

// Called every rendered frame. nav: { camYaw, px, py, pz, pyaw, target: { x, y, z,
// colour } | null, dots }. The compass and minimap both point at nav.target.
export function updateNav(now, nav) {
  if (!root) return;
  compass.update(nav.camYaw, nav.px, nav.py, nav.pz, nav.target);
  minimap.update(now, nav);
}

// Big text in the middle of the screen, e.g. "DELIVERED!". kind: '' | 'good' | 'bad'.
export function showBigText(text, kind, ms) {
  if (!bigEl) return;
  bigEl.textContent = text;
  bigEl.className = 'pop-in ' + (kind || '');
  // Restart the pop-in animation.
  void bigEl.offsetWidth;
  if (bigTimer) clearTimeout(bigTimer);
  bigTimer = setTimeout(() => {
    bigEl.className = 'hidden';
    bigTimer = null;
  }, ms || 1400);
}

// Small text that rises and fades above the pizza status, e.g. "PIZZA STEP! +40".
// Pop-ups that arrive together stack in lanes, so they never cover each other.
export function showPop(text, kind) {
  if (!popsEl) return;
  const now = performance.now();
  const busy = [false, false, false, false];
  for (let i = 0; i < pops.length; i++) {
    const age = now - popTimes[i];
    if (age < POP_LANE_MS) busy[Math.min(3, +pops[i].dataset.lane || 0)] = true;
  }
  let lane = busy.indexOf(false);
  if (lane < 0) lane = 0;
  const el = pops[nextPop];
  popTimes[nextPop] = now;
  nextPop = (nextPop + 1) % pops.length;
  el.dataset.lane = String(lane);
  el.style.setProperty('--lane', String(lane));
  el.textContent = text;
  el.className = 'pop ' + (kind || '');
  void el.offsetWidth;
  el.classList.add('go');
}

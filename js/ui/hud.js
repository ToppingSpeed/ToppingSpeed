// Topping Speed: the in-game HUD (HTML over the canvas).
// Phase 2: the pizza status widget (bottom-centre: a box icon with a condition bar and
// a heat thermometer, steam when hot, cracks under 30), big centre text ("DELIVERED!",
// "PIZZA RUINED!") and small pop-ups ("PIZZA STEP!").
// Phase 3: navigation. The compass bar (top-centre, compass.js) and the minimap
// (top-left, minimap.js) both point at the waypoint target. Phase 4 adds the rest of
// the HUD table (#hud-tl takes the clock and strikes above the minimap).
// DOM is only touched when a shown value changes.

import { CONFIG } from '../config.js';
import { initCompass } from './compass.js';
import { initMinimap } from './minimap.js';

const Z = CONFIG.PIZZA;

let root = null;
let statusEl = null;
let condFill = null;
let condNum = null;
let heatFill = null;
let heatNum = null;
let noteEl = null;
let bigEl = null;
let popsEl = null;
const pops = [];
const popTimes = [];
let nextPop = 0;
let bigTimer = null;
let compass = null;
let minimap = null;

const shown = { cond: -1, heat: -1, cls: '', note: '' };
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
  statusEl = root.querySelector('#pizza-status');
  condFill = root.querySelector('.pz-row.cond .fill');
  condNum = root.querySelector('.pz-row.cond .pz-num');
  heatFill = root.querySelector('.pz-row.heat .fill');
  heatNum = root.querySelector('.pz-row.heat .pz-num');
  noteEl = root.querySelector('.pz-note');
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

// Called every rendered frame. pizza: the Pizza (js/pizza/pizza.js).
export function updateHud(pizza) {
  if (!root) return;
  const has = pizza.hasPizza;
  const cond = has ? Math.ceil(pizza.condition) : 0;
  const heat = has ? Math.ceil(pizza.heat) : 0;

  let cls = has ? '' : 'none';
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
  const note = has ? (pizza.aiming ? 'Slide your thumb to aim, let go to throw' : pizza.deliverMode ? 'Walk into the ring, or hold Throw to aim' : '') : 'No pizza: run over a pick-up pad';
  if (note !== shown.note) {
    noteEl.textContent = note;
    noteEl.classList.toggle('hidden', note === '');
    shown.note = note;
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

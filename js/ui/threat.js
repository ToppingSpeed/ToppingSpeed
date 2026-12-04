// Topping Speed: the threat HUD (Phase 5).
// - Threat arrows at the screen edge for thieves within 50 m you can't see on screen.
// - A red pulsing screen edge while a thief is within 10 m.
// - A "!" over each thief's head within 60 m.
// - "SHAKE FREE!" with a ring that fills as you tap Jump or Dash (tug-of-war).
// - The chase-back timer while a thief has your pizza ("CATCH THEM! 0:14").
// - Police heat badges under the pizza rating (they flash while heat is rising).
// - The hide prompt near hide spots, and what's happening while you hide.
// Everything is pooled HTML; the DOM is only touched when a shown value changes.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { TSTATE } from '../ai/thief.js';
import { PSTATE } from '../player/player.js';

const T = CONFIG.THIEVES;
const H = CONFIG.HUD;
const P = CONFIG.POLICE;
const MAX = CONFIG.THIEVES.maxCap;

const BADGE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8 20.5 5v6.2c0 5.4-3.6 9.4-8.5 11-4.9-1.6-8.5-5.6-8.5-11V5z"/>' +
  '<path class="st" d="m12 7.2 1.5 3 3.3.5-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.5z"/></svg>';

const _v = new THREE.Vector3();

let root = null;
let edgeEl = null;
let shakeEl = null;
let shakeRing = null;
let chaseEl = null;
let chaseTime = null;
let heatEl = null;
let heatFill = null;
let badges = [];
let hideEl = null;
const arrows = [];
const marks = [];
const shown = {
  edge: false, shake: -2, chase: -2, stars: -1, rising: false, heatPart: -1, hide: '', heatOn: false,
};

export function initThreatHud(hudRoot, trEl) {
  root = document.createElement('div');
  root.id = 'threat';
  root.innerHTML =
    '<div id="threat-edge"></div>' +
    '<div id="shake-free" class="hidden"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="42"/>' +
      '<circle class="ring" cx="50" cy="50" r="42"/></svg><span>SHAKE FREE!</span><small>TAP JUMP OR DASH</small></div>' +
    '<div id="chase-timer" class="hidden">CATCH THE THIEF! <b>0:20</b></div>' +
    '<div id="hide-prompt" class="hidden"></div>';
  hudRoot.appendChild(root);
  edgeEl = root.querySelector('#threat-edge');
  shakeEl = root.querySelector('#shake-free');
  shakeRing = root.querySelector('#shake-free .ring');
  chaseEl = root.querySelector('#chase-timer');
  chaseTime = chaseEl.querySelector('b');
  hideEl = root.querySelector('#hide-prompt');
  for (let i = 0; i < MAX; i++) {
    const a = document.createElement('div');
    a.className = 'threat-arrow hidden';
    a.innerHTML = '<i></i>';
    root.appendChild(a);
    arrows.push({ el: a, on: false, x: -1, y: -1, r: 0, o: -1 });
    const m = document.createElement('div');
    m.className = 'threat-mark hidden';
    m.textContent = '!';
    root.appendChild(m);
    marks.push({ el: m, on: false, x: -1, y: -1 });
  }

  // Police heat: three badges under the rating.
  heatEl = document.createElement('div');
  heatEl.id = 'heat-badges';
  heatEl.className = 'hidden';
  heatEl.innerHTML = '<i class="b">' + BADGE + '</i><i class="b">' + BADGE + '</i><i class="b">' + BADGE + '</i>' +
    '<div class="heat-bar"><div class="fill"></div></div>';
  (trEl || hudRoot).appendChild(heatEl);
  badges = Array.from(heatEl.querySelectorAll('.b'));
  heatFill = heatEl.querySelector('.fill');
}

function setOn(item, on) {
  if (item.on === on) return;
  item.on = on;
  item.el.classList.toggle('hidden', !on);
}

// Every rendered frame. cam: the THREE camera; w, h: the view size in CSS px.
export function updateThreatHud(thieves, police, player, cam, w, h) {
  if (!root) return;
  let near = Infinity;
  let ai = 0;
  let mi = 0;
  const cx = w / 2;
  const cy = h / 2;
  if (thieves) {
    for (const t of thieves.list) {
      if (!t.active || !t.body) continue;
      const ag = t.agent;
      const d = t.distance;
      if (t.state !== TSTATE.RUN_OFF && t.state !== TSTATE.STUNNED && d < near) near = d;
      if (d > T.arrowRange && d > T.markRange) continue;
      // Where on screen?
      const top = ag.y + t.body.height + H.markHeight;
      _v.set(ag.x, top, ag.z).project(cam);
      const behind = _v.z > 1;
      let sx = (_v.x * 0.5 + 0.5) * w;
      let sy = (-_v.y * 0.5 + 0.5) * h;
      const onScreen = !behind && sx > 0 && sx < w && sy > 0 && sy < h;
      const leaving = t.state === TSTATE.RUN_OFF;
      // "!" over their head.
      if (onScreen && d <= T.markRange && !leaving && mi < marks.length) {
        const m = marks[mi++];
        setOn(m, true);
        const x = Math.round(sx);
        const y = Math.round(sy);
        if (x !== m.x || y !== m.y) {
          m.el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-100%)';
          m.x = x;
          m.y = y;
        }
        m.el.classList.toggle('stunned', t.state === TSTATE.STUNNED);
      }
      // An arrow at the edge when they're off screen.
      if (!onScreen && d <= T.arrowRange && !leaving && t.state !== TSTATE.STUNNED && ai < arrows.length) {
        const a = arrows[ai++];
        setOn(a, true);
        let dx = sx - cx;
        let dy = sy - cy;
        if (behind) {
          dx = -dx;
          dy = -dy;
        }
        const ang = Math.atan2(dy, dx);
        const rx = cx * H.arrowInset;
        const ry = cy * H.arrowInset;
        sx = cx + Math.cos(ang) * rx;
        sy = cy + Math.sin(ang) * ry;
        const x = Math.round(sx);
        const y = Math.round(sy);
        const r = Math.round((ang * 180) / Math.PI);
        if (x !== a.x || y !== a.y || r !== a.r) {
          a.el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) rotate(' + r + 'deg)';
          a.x = x;
          a.y = y;
          a.r = r;
        }
        const o = Math.round((1 - 0.6 * Math.min(1, d / T.arrowRange)) * 20) / 20;
        if (o !== a.o) {
          a.el.style.opacity = String(o);
          a.o = o;
        }
        a.el.classList.toggle('carrier', t.hasBox);
      }
    }
  }
  for (let i = ai; i < arrows.length; i++) setOn(arrows[i], false);
  for (let i = mi; i < marks.length; i++) setOn(marks[i], false);

  // Red edge while one is close.
  const edge = near <= T.edgeRange;
  if (edge !== shown.edge) {
    edgeEl.classList.toggle('on', edge);
    shown.edge = edge;
  }

  // Tug-of-war.
  const tug = thieves ? thieves.tugProgress : -1;
  const tq = tug < 0 ? -1 : Math.round(tug * 20) / 20;
  if (tq !== shown.shake) {
    shakeEl.classList.toggle('hidden', tq < 0);
    if (tq >= 0) shakeRing.style.strokeDashoffset = String(264 * (1 - tq));
    shown.shake = tq;
  }

  // Chase-back timer.
  const left = thieves ? thieves.escapeLeft : -1;
  const ls = left < 0 ? -1 : Math.ceil(left);
  if (ls !== shown.chase) {
    chaseEl.classList.toggle('hidden', ls < 0);
    if (ls >= 0) {
      chaseTime.textContent = '0:' + String(ls).padStart(2, '0');
      chaseEl.classList.toggle('urgent', ls <= 5);
    }
    shown.chase = ls;
  }

  // Heat badges.
  const heat = police ? police.heat : 0;
  const heatOn = heat > 0.5;
  if (heatOn !== shown.heatOn) {
    heatEl.classList.toggle('hidden', !heatOn);
    shown.heatOn = heatOn;
  }
  if (heatOn) {
    const stars = police.stars;
    if (stars !== shown.stars) {
      for (let i = 0; i < badges.length; i++) badges[i].classList.toggle('on', i < stars);
      shown.stars = stars;
    }
    const part = stars >= 3 ? 1 : Math.round(((heat - stars * P.perStar) / P.perStar) * 40) / 40;
    if (part !== shown.heatPart) {
      heatFill.style.transform = 'scaleX(' + part + ')';
      shown.heatPart = part;
    }
    const rising = police.rising;
    if (rising !== shown.rising) {
      heatEl.classList.toggle('rising', rising);
      shown.rising = rising;
    }
  }

  // Hide prompt.
  let hide = '';
  if (player && police) {
    if (player.state === PSTATE.HIDE) {
      if (police.hideBlown) hide = 'SPOTTED!';
      else if (heat > 0) hide = 'HIDING... ' + Math.max(0, Math.ceil(P.hideUnseenTime - police.hiddenT));
      else hide = 'HIDDEN';
    } else if (police.nearSpot) {
      hide = 'HIDE: ' + police.nearSpot.kind.toUpperCase();
    }
  }
  if (hide !== shown.hide) {
    hideEl.textContent = hide;
    hideEl.classList.toggle('hidden', !hide);
    hideEl.classList.toggle('bad', hide === 'SPOTTED!');
    shown.hide = hide;
  }
}

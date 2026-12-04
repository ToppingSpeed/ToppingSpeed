// Topping Speed: the customer's speech bubble, pinned over their head in the world
// ("Yoo-hoo! Over here, dear!" while you're on the way, then a line that changes with
// the rank). One bubble, moved with a transform each frame; hidden behind the camera,
// off screen or beyond CONFIG.HUD.speechRange.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';

const H = CONFIG.HUD;
const _v = new THREE.Vector3();

let el = null;
let textEl = null;
let text = '';
let kind = '';
let until = 0;
const shown = { x: NaN, y: NaN, on: false, text: '', kind: '', fade: -1 };

export function initSpeech(parent) {
  el = document.createElement('div');
  el.id = 'speech';
  el.className = 'hidden';
  el.innerHTML = '<div class="sp-anchor"><div class="sp-text"></div></div>';
  parent.appendChild(el);
  textEl = el.querySelector('.sp-text');
}

// Says a line. kind: '' | 'good' | 'bad'. ms: how long (0 = until changed).
export function say(line, k, ms) {
  text = line || '';
  kind = k || '';
  until = ms ? performance.now() + ms : 0;
}

export function clearSpeech() {
  text = '';
}

// Every rendered frame. camera: the game camera; x, y, z: the top of the customer's
// head (null: no customer). px, pz: you.
export function updateSpeech(camera, x, y, z, px, pz, width, height) {
  if (!el) return;
  if (until && performance.now() > until) {
    text = '';
    until = 0;
  }
  let on = !!text && x !== null;
  let sx = 0;
  let sy = 0;
  let fade = 1;
  if (on) {
    const d = Math.hypot(x - px, z - pz);
    if (d > H.speechRange) on = false;
    else {
      fade = Math.min(1, (H.speechRange - d) / 8);
      _v.set(x, y + H.speechHeight, z).project(camera);
      if (_v.z > 1 || _v.x < -1.2 || _v.x > 1.2 || _v.y < -1.2 || _v.y > 1.3) on = false;
      sx = Math.round((_v.x + 1) * 0.5 * width);
      sy = Math.round((1 - _v.y) * 0.5 * height);
    }
  }
  if (on !== shown.on) {
    el.classList.toggle('hidden', !on);
    shown.on = on;
    if (on) shown.text = '';   // pop in again
  }
  if (!on) return;
  if (text !== shown.text || kind !== shown.kind) {
    // The bubble pops in (the inner box animates; the outer one is moved).
    textEl.textContent = text;
    textEl.className = 'sp-text' + (kind ? ' ' + kind : '');
    void textEl.offsetWidth;
    textEl.className = 'sp-text pop-in' + (kind ? ' ' + kind : '');
    shown.text = text;
    shown.kind = kind;
  }
  if (sx !== shown.x || sy !== shown.y) {
    el.style.transform = 'translate(' + sx + 'px,' + sy + 'px)';
    shown.x = sx;
    shown.y = sy;
  }
  const f = Math.round(fade * 10) / 10;
  if (f !== shown.fade) {
    el.style.opacity = String(f);
    shown.fade = f;
  }
}

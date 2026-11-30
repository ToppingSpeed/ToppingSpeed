// Topping Speed: expressive faces (docs/ANIMATION_GUIDE.md, "Face decal" and "Faces").
// A 256 x 256 canvas texture on a 0.30 m plane, 0.002 m in front of the head.
// Eyes, brows and mouth are drawn per expression; the eyes shift up to 6 px towards
// where the character looks, blink every 2-5 s, and each expression holds at least
// 0.4 s so it never flickers. The canvas is only redrawn when something changes.

import * as THREE from '../../lib/three.module.js';

export const EXPRESSIONS = ['neutral', 'focused', 'determined', 'happy', 'shocked', 'sad', 'dizzy'];

const INK = '#1B1420';
const SIZE = 256;
const MIN_HOLD = 0.4;     // s
const BLINK_TIME = 0.1;   // s

function hexToRgb(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',') + ')';
}

let gradientMap = null;
function faceGradient() {
  if (!gradientMap) {
    gradientMap = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat);
    gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
    gradientMap.needsUpdate = true;
  }
  return gradientMap;
}
let planeGeo = null;

export class Face {
  // opts: { skin (hex), blush (bool), moustache (hex or null), lashes (bool), seed }
  constructor(opts = {}) {
    this.opts = Object.assign({ skin: 0xf2c79e, blush: true, moustache: null, lashes: false, browColour: null }, opts);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 2;
    this.material = new THREE.MeshToonMaterial({
      map: this.texture, gradientMap: faceGradient(), alphaTest: 0.5, alphaToCoverage: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    if (!planeGeo) planeGeo = new THREE.PlaneGeometry(0.30, 0.30);
    this.mesh = new THREE.Mesh(planeGeo, this.material);
    this.mesh.name = 'face';
    this.mesh.userData.decal = true;
    this.mesh.position.set(0, 0.20, 0.202);

    this.expression = 'neutral';
    this.held = 99;           // s the current expression has been shown
    this.queued = null;       // waiting for the hold time to pass
    this.blinking = 0;        // s left of the current blink
    this.blinkWait = 1 + Math.random() * 3;
    this.lookX = 0;           // -1..1, + = the character's left
    this.lookY = 0;           // -1..1, + = up
    this.drawn = '';          // key of what is on the canvas
    this.enabled = true;
    this.redraw();
  }

  // Changes the expression, but never sooner than 0.4 s after the last change (unless forced).
  set(name, force) {
    if (name === this.expression) { this.queued = null; return; }
    if (force || this.held >= MIN_HOLD) {
      this.expression = name;
      this.held = 0;
      this.queued = null;
      if (name === 'shocked' || name === 'dizzy') this.blinking = 0;
    } else {
      this.queued = name;
    }
  }

  look(x, y) {
    this.lookX = x < -1 ? -1 : x > 1 ? 1 : x;
    this.lookY = y < -1 ? -1 : y > 1 ? 1 : y;
  }

  blink() {
    if (this.expression !== 'shocked' && this.expression !== 'dizzy') this.blinking = BLINK_TIME;
  }

  update(dt) {
    this.held += dt;
    if (this.queued && this.held >= MIN_HOLD) this.set(this.queued, true);
    if (this.blinking > 0) this.blinking -= dt;
    this.blinkWait -= dt;
    if (this.blinkWait <= 0) {
      this.blinkWait = 2 + Math.random() * 3;   // every 2-5 s at random
      this.blink();
    }
    this.redraw();
  }

  redraw() {
    const lx = Math.round(this.lookX * 6), ly = Math.round(-this.lookY * 6);
    const closed = this.blinking > 0;
    const key = this.expression + (closed ? '|b' : '') + '|' + lx + ',' + ly;
    if (key === this.drawn) return;
    this.drawn = key;
    drawFace(this.ctx, this.expression, closed, lx, ly, this.opts);
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    this.material.dispose();
  }
}

// ---------- Drawing ----------
// Canvas x grows towards the character's left (it faces +Z), y grows downwards.
// Eye line at y 110, brows at 66, mouth at 176. The flat part of the head front
// is roughly x 26-230, y 17-222.

const EYE_Y = 108, EYE_DX = 46, BROW_Y = 58, MOUTH_Y = 180;
const ERX = 21, ERY = 32;   // eye radii (px)

export function drawFace(g, expr, closed, lx, ly, o) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, SIZE, SIZE);
  // Features are drawn 20% larger round the middle of the face: big eyes read better.
  g.setTransform(1.2, 0, 0, 1.2, -128 * 0.2, -122 * 0.2);
  g.lineCap = 'round';
  g.lineJoin = 'round';

  if (o.blush && expr !== 'dizzy') {
    g.fillStyle = mixHex(o.skin, 0xff5a6e, expr === 'happy' ? 0.42 : 0.28);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(128 + s * 74, 150, 17, 10, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  for (const s of [-1, 1]) {
    const cx = 128 + s * EYE_DX + lx, cy = EYE_Y + ly;
    if (closed && expr !== 'happy') drawClosedEye(g, cx, cy, s);
    else drawEye(g, expr, cx, cy, s, o);
    drawBrow(g, expr, 128 + s * EYE_DX + lx * 0.5, BROW_Y + ly * 0.5, s, o);
  }
  drawMouth(g, expr, 128 + lx * 0.4, MOUTH_Y + ly * 0.3);
  if (o.moustache != null) drawMoustache(g, 128 + lx * 0.4, MOUTH_Y - 18 + ly * 0.3, o.moustache);
}

function ellipse(g, x, y, rx, ry) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}

function highlight(g, x, y, big) {
  g.fillStyle = '#FFFFFF';
  ellipse(g, x + 7, y - 15, big ? 8 : 6.5, big ? 9 : 7.5);
  g.fill();
  ellipse(g, x - 7, y + 14, 3.5, 3.5);
  g.fill();
}

// s = -1 for the eye on the canvas left (the character's right), +1 for the other.
function drawEye(g, expr, x, y, s, o) {
  g.fillStyle = INK;
  g.strokeStyle = INK;
  switch (expr) {
    case 'happy': {   // upside-down U arcs
      g.lineWidth = 10;
      g.beginPath();
      g.arc(x, y + 10, 17, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();
      return;
    }
    case 'shocked': { // small dots in wide whites
      g.fillStyle = '#FFFFFF';
      ellipse(g, x, y, 24, 31);
      g.fill();
      g.lineWidth = 5;
      g.stroke();
      g.fillStyle = INK;
      ellipse(g, x, y + 2, 7, 8);
      g.fill();
      g.fillStyle = '#FFFFFF';
      ellipse(g, x + 3, y - 2, 2.5, 2.5);
      g.fill();
      return;
    }
    case 'dizzy': {   // spirals
      g.lineWidth = 6;
      g.beginPath();
      for (let a = 0; a < Math.PI * 5; a += 0.2) {
        const r = 2 + a * 1.25;
        const px = x + Math.cos(a * s) * r, py = y + Math.sin(a * s) * r;
        if (a === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
      return;
    }
    default: break;
  }
  // Tall rounded ovals, then lids cut away for the narrowed and droopy looks.
  ellipse(g, x, y, ERX, ERY);
  g.fill();
  highlight(g, x, y, expr === 'neutral');
  let lid = 0, slant = 0;      // lid: fraction of the eye covered; slant: + = lower at the inner corner
  if (expr === 'focused') { lid = 0.30; slant = 10; }
  else if (expr === 'determined') { lid = 0.46; slant = 16; }
  else if (expr === 'sad') { lid = 0.30; slant = -14; }
  if (lid > 0) {
    const top = y - ERY + lid * ERY * 2;
    const inner = -s;          // the inner corner is towards the canvas centre
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.moveTo(x - 30, y - 40);
    g.lineTo(x + 30, y - 40);
    g.lineTo(x + 30, top + slant * (inner > 0 ? 1 : -1) * 0.5);
    g.lineTo(x - 30, top - slant * (inner > 0 ? 1 : -1) * 0.5);
    g.closePath();
    g.fill();
    g.restore();
    // Lid line.
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x - 20, top - slant * (inner > 0 ? 1 : -1) * 0.5 * (20 / 30));
    g.lineTo(x + 20, top + slant * (inner > 0 ? 1 : -1) * 0.5 * (20 / 30));
    g.stroke();
  }
  if (o.lashes && expr !== 'determined') {
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x + s * 14, y - 20);
    g.lineTo(x + s * 24, y - 28);
    g.stroke();
  }
}

function drawClosedEye(g, x, y, s) {
  g.strokeStyle = INK;
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(x - 19, y + 4);
  g.quadraticCurveTo(x, y + 13, x + 19, y + 4);
  g.stroke();
}

function drawBrow(g, expr, x, y, s, o) {
  if (expr === 'dizzy') return;
  let lift = 0, tilt = 0;      // tilt: + = inner end lower
  switch (expr) {
    case 'focused': tilt = 9; lift = 4; break;
    case 'determined': tilt = 15; lift = 6; break;
    case 'happy': lift = -8; tilt = -3; break;
    case 'shocked': lift = -16; break;
    case 'sad': tilt = -12; lift = -2; break;
    default: break;
  }
  const inner = -s;
  const half = 16;
  const xi = x + inner * half, xo = x - inner * half;
  const yi = y + lift + tilt * 0.5, yo = y + lift - tilt * 0.5;
  g.strokeStyle = o.browColour || INK;
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(xo, yo);
  if (expr === 'happy' || expr === 'shocked') g.quadraticCurveTo(x, Math.min(yi, yo) - 7, xi, yi);
  else g.lineTo(xi, yi);
  g.stroke();
}

function drawMouth(g, expr, x, y) {
  g.strokeStyle = INK;
  g.fillStyle = INK;
  g.lineWidth = 7;
  switch (expr) {
    case 'focused':
      g.beginPath();
      g.moveTo(x - 14, y);
      g.lineTo(x + 14, y);
      g.stroke();
      break;
    case 'determined': {   // grit teeth
      g.fillStyle = '#FFFFFF';
      g.lineWidth = 5;
      roundRect(g, x - 25, y - 11, 50, 22, 7);
      g.fill();
      g.stroke();
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x - 22, y);
      g.lineTo(x + 22, y);
      for (const dx of [-9, 9]) {
        g.moveTo(x + dx, y - 9);
        g.lineTo(x + dx, y + 9);
      }
      g.stroke();
      break;
    }
    case 'happy': {        // big open smile with a tongue
      g.fillStyle = '#7A1F2B';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x - 28, y - 10);
      g.quadraticCurveTo(x, y - 4, x + 28, y - 10);
      g.quadraticCurveTo(x + 24, y + 26, x, y + 26);
      g.quadraticCurveTo(x - 24, y + 26, x - 28, y - 10);
      g.closePath();
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = '#F07C8C';
      ellipse(g, x + 2, y + 26, 16, 11);
      g.fill();
      g.restore();
      g.stroke();
      break;
    }
    case 'shocked':
      ellipse(g, x, y + 2, 9, 12);
      g.fill();
      break;
    case 'sad':
      g.beginPath();
      g.moveTo(x - 16, y + 7);
      g.quadraticCurveTo(x, y - 9, x + 16, y + 7);
      g.stroke();
      break;
    case 'dizzy':
      g.lineWidth = 6;
      g.beginPath();
      for (let i = 0; i <= 24; i++) {
        const px = x - 24 + i * 2, py = y + Math.sin(i * 0.8) * 4;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
      break;
    default:               // neutral: small, slightly smiling line
      g.beginPath();
      g.moveTo(x - 15, y - 2);
      g.quadraticCurveTo(x, y + 7, x + 15, y - 2);
      g.stroke();
      break;
  }
}

function drawMoustache(g, x, y, hex) {
  g.fillStyle = '#' + hex.toString(16).padStart(6, '0');
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x, y - 6);
  g.quadraticCurveTo(x + 22, y - 14, x + 36, y + 4);
  g.quadraticCurveTo(x + 20, y + 2, x, y + 6);
  g.quadraticCurveTo(x - 20, y + 2, x - 36, y + 4);
  g.quadraticCurveTo(x - 22, y - 14, x, y - 6);
  g.closePath();
  g.fill();
  g.stroke();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

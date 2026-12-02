// Topping Speed: the compass bar (top-centre of the HUD).
// A 180° strip with N / NE / E / SE / S / SW / W / NW and ticks every 15°, scrolling
// with the camera. The target shows as a diamond with its distance ("214 m") and an
// up or down arrow when it's more than 6 m above or below you. Off the strip, the
// diamond waits at the edge with an arrow pointing the way to turn.
// DOM is only touched when something visible changes.

import { CONFIG } from '../config.js';

const NV = CONFIG.NAV;
const RAD = 180 / Math.PI;
const LABELS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

function wrapDeg(a) {
  a %= 360;
  if (a > 180) a -= 360;
  if (a < -180) a += 360;
  return a;
}

export function initCompass(parent) {
  const root = document.createElement('div');
  root.id = 'compass';
  root.innerHTML =
    '<div class="cp-window"><div class="cp-strip"></div></div>' +
    '<div class="cp-notch"></div>' +
    '<div class="cp-target hidden"><div class="cp-diamond"></div><div class="cp-edge"></div>' +
    '<div class="cp-info"><span class="cp-vert"></span><span class="cp-dist"></span></div></div>';
  parent.appendChild(root);
  const strip = root.querySelector('.cp-strip');
  const win = root.querySelector('.cp-window');
  const targetEl = root.querySelector('.cp-target');
  const edgeEl = root.querySelector('.cp-edge');
  const distEl = root.querySelector('.cp-dist');
  const vertEl = root.querySelector('.cp-vert');

  // Ticks from -360° to +720°, so any heading has a full 180° of strip either side.
  // Positions are in % of one degree's width (set as a CSS variable).
  let html = '';
  for (let d = -360; d <= 720; d += NV.compassTickDeg) {
    const n = ((d % 360) + 360) % 360;
    const label = LABELS[n];
    const major = label !== undefined;
    html += '<i class="cp-tick' + (major ? ' major' : '') + (n % 90 === 0 ? ' cardinal' : '') + '" style="left:calc(var(--ppd) * ' + (d + 360) + ')">' +
      (major ? '<b>' + label + '</b>' : '') + '</i>';
  }
  strip.innerHTML = html;

  let width = 0;
  const measure = () => {
    width = win.clientWidth;
    root.style.setProperty('--ppd', (width / NV.compassSpanDeg) + 'px');
  };
  window.addEventListener('resize', () => { width = 0; });

  const shown = { offset: NaN, tx: NaN, dist: '', vert: '', edge: '', target: false };

  return {
    root,
    // camYaw: rad (0 = north, clockwise). target: { x, y, z } or null.
    update(camYaw, px, py, pz, target) {
      if (width === 0) measure();
      if (width === 0) return;
      const ppd = width / NV.compassSpanDeg;
      let heading = (camYaw * RAD) % 360;
      if (heading < 0) heading += 360;
      const offset = Math.round((width / 2 - (heading + 360) * ppd) * 2) / 2;
      if (offset !== shown.offset) {
        strip.style.transform = 'translateX(' + offset + 'px)';
        shown.offset = offset;
      }

      const has = !!target;
      if (has !== shown.target) {
        targetEl.classList.toggle('hidden', !has);
        shown.target = has;
      }
      if (!has) return;
      const dx = target.x - px;
      const dz = target.z - pz;
      const bearing = Math.atan2(dx, -dz) * RAD;
      const rel = wrapDeg(bearing - heading);
      const half = NV.compassSpanDeg / 2;
      let edge = '';
      let rx = rel;
      if (rel > half - 4) {
        rx = half - 4;
        edge = 'right';
      } else if (rel < -half + 4) {
        rx = -half + 4;
        edge = 'left';
      }
      const tx = Math.round((width / 2 + rx * ppd) * 2) / 2;
      if (tx !== shown.tx) {
        targetEl.style.transform = 'translateX(' + tx + 'px)';
        shown.tx = tx;
      }
      if (edge !== shown.edge) {
        edgeEl.textContent = edge === 'right' ? '▶' : edge === 'left' ? '◀' : '';
        targetEl.classList.toggle('at-edge', edge !== '');
        shown.edge = edge;
      }
      const dist = Math.round(Math.sqrt(dx * dx + dz * dz)) + ' m';
      if (dist !== shown.dist) {
        distEl.textContent = dist;
        shown.dist = dist;
      }
      const dy = target.y - py;
      const vert = dy > NV.verticalArrowAbove ? '▲' : dy < -NV.verticalArrowAbove ? '▼' : '';
      if (vert !== shown.vert) {
        vertEl.textContent = vert;
        vertEl.classList.toggle('hidden', vert === '');
        shown.vert = vert;
      }
    },
  };
}

// Topping Speed: the minimap (top-left, under the shift clock and strikes from Phase 4).
// A 160 px circle that turns with the camera: the city drawn from above (pre-drawn
// once by city.js), you in the middle, the target, pizza shops, and later thieves
// (red), cops (blue) and teammates. A target beyond the rim waits on the rim.
// Redrawn at 30 Hz; the canvas matches the screen's pixel density.

import { CONFIG } from '../config.js';

const NV = CONFIG.NAV;
const TAU = Math.PI * 2;

export function initMinimap(parent) {
  const root = document.createElement('div');
  root.id = 'minimap';
  root.innerHTML = '<canvas></canvas><div class="mm-north">N</div>';
  parent.appendChild(root);
  const canvas = root.querySelector('canvas');
  const north = root.querySelector('.mm-north');
  const g = canvas.getContext('2d');

  let map = null;
  let sizePx = 0;
  // Per-draw values, kept here so drawing allocates nothing.
  let cx = 0;
  let cs = 1;
  let sn = 0;
  let scale = 1;
  let ox = 0;
  let oz = 0;
  const p = { x: 0, y: 0, d: 0 };
  // World point -> minimap pixel (rotated with the camera), into p.
  const toScreen = (x, z) => {
    const dx = (x - ox) * scale;
    const dz = (z - oz) * scale;
    p.x = cx + dx * cs - dz * sn;
    p.y = cx + dx * sn + dz * cs;
    p.d = Math.sqrt((p.x - cx) * (p.x - cx) + (p.y - cx) * (p.y - cx));
  };
  let dpr = 1;
  let last = 0;
  let shownNX = NaN;
  let shownNY = NaN;

  const resize = () => {
    sizePx = root.clientWidth;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(sizePx * dpr));
    canvas.height = Math.max(1, Math.round(sizePx * dpr));
  };
  window.addEventListener('resize', () => { sizePx = 0; });

  // A pizza-shop marker: a little slice on a yellow disc.
  const shopIcon = (x, y, r) => {
    g.fillStyle = '#1A1423';
    g.beginPath();
    g.arc(x, y, r + 1.5, 0, TAU);
    g.fill();
    g.fillStyle = '#FFC93C';
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.fillStyle = '#E63946';
    g.beginPath();
    g.moveTo(x, y + r * 0.6);
    g.lineTo(x - r * 0.5, y - r * 0.4);
    g.lineTo(x + r * 0.5, y - r * 0.4);
    g.closePath();
    g.fill();
  };

  const diamond = (x, y, r, colour) => {
    g.fillStyle = '#1A1423';
    g.beginPath();
    g.moveTo(x, y - r - 2.5);
    g.lineTo(x + r + 2.5, y);
    g.lineTo(x, y + r + 2.5);
    g.lineTo(x - r - 2.5, y);
    g.closePath();
    g.fill();
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.closePath();
    g.fill();
  };

  return {
    root,
    // mapInfo: city.minimap ({ canvas, x0, z0, ppm, shops }) or null.
    setMap(mapInfo) {
      map = mapInfo;
      last = 0;
    },
    // nav: { camYaw, px, pz, pyaw, target: { x, z, colour } | null, dots: [{ x, z, colour }] }
    update(now, nav) {
      if (now - last < 1000 / NV.minimapRefreshHz) return;
      last = now;
      if (sizePx === 0) resize();
      if (sizePx === 0) return;
      const W = canvas.width;
      const c = W / 2;
      const rimPx = c - 3 * dpr;
      scale = rimPx / NV.minimapRadius;              // canvas px per metre
      cx = c;
      ox = nav.px;
      oz = nav.pz;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, W);
      g.save();
      g.beginPath();
      g.arc(c, c, rimPx, 0, TAU);
      g.clip();
      g.fillStyle = '#3B2F52';
      g.fillRect(0, 0, W, W);
      // The city, turned so the camera's forward points up.
      g.translate(c, c);
      g.rotate(-nav.camYaw);
      if (map) {
        const R = NV.minimapRadius * 1.5;
        const sx = (nav.px - R - map.x0) * map.ppm;
        const sy = (nav.pz - R - map.z0) * map.ppm;
        const sw = R * 2 * map.ppm;
        g.imageSmoothingEnabled = true;
        g.drawImage(map.canvas, sx, sy, sw, sw, -R * scale, -R * scale, R * 2 * scale, R * 2 * scale);
      }
      g.restore();

      cs = Math.cos(-nav.camYaw);
      sn = Math.sin(-nav.camYaw);
      // Shops.
      if (map && map.shops) {
        for (const s of map.shops) {
          toScreen(s.x, s.z);
          if (p.d > rimPx - 6 * dpr) continue;
          shopIcon(p.x, p.y, 5.5 * dpr);
        }
      }
      // Other dots (thieves, cops, teammates: Phase 5 and 10).
      if (nav.dots) {
        for (const d of nav.dots) {
          toScreen(d.x, d.z);
          if (p.d > rimPx - 3 * dpr) continue;
          g.fillStyle = d.colour;
          g.beginPath();
          g.arc(p.x, p.y, 4 * dpr, 0, TAU);
          g.fill();
        }
      }
      // Target: on the map, or waiting on the rim.
      if (nav.target) {
        toScreen(nav.target.x, nav.target.z);
        const lim = rimPx - 8 * dpr;
        if (p.d > lim) {
          p.x = c + (p.x - c) * (lim / p.d);
          p.y = c + (p.y - c) * (lim / p.d);
        }
        diamond(p.x, p.y, 6 * dpr, nav.target.colour || '#FFC93C');
      }
      // You: an arrow pointing the way you face.
      g.save();
      g.translate(c, c);
      g.rotate(nav.pyaw - nav.camYaw);
      g.fillStyle = '#FFFFFF';
      g.strokeStyle = '#1A1423';
      g.lineWidth = 2.5 * dpr;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(0, -9 * dpr);
      g.lineTo(7 * dpr, 7 * dpr);
      g.lineTo(0, 3 * dpr);
      g.lineTo(-7 * dpr, 7 * dpr);
      g.closePath();
      g.stroke();
      g.fill();
      g.restore();

      // "N" on the rim, where north is.
      const nx = 50 + 50 * Math.sin(-nav.camYaw) * 0.86;
      const ny = 50 - 50 * Math.cos(-nav.camYaw) * 0.86;
      const qx = Math.round(nx * 4);
      const qy = Math.round(ny * 4);
      if (qx !== shownNX || qy !== shownNY) {
        north.style.left = (qx / 4) + '%';
        north.style.top = (qy / 4) + '%';
        shownNX = qx;
        shownNY = qy;
      }
    },
  };
}

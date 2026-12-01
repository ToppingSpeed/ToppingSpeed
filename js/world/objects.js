// Topping Speed: world objects.
// Phase 2: the pizza stops. Pick-up pads (run over one to grab a pizza), customer
// doors (with a 2.5 m delivery zone, a glowing outline when you can deliver, and a
// door that swings open when the customer takes the box) and bells to hit with a
// thrown box. Phase 3 adds awnings, trampolines, ziplines, ladders and hide spots.
//
// Each maker returns a plain object the pizza reads (positions, radius) with
// group (add it to the scene), update(dt, ...) and dispose().
// Yaw: 0 = facing north (-Z), clockwise positive, like the rest of the game.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { toonMaterial } from './materials.js';
import { buildPizzaBox } from '../anim/build.js';

const S = CONFIG.STOPS;
const C = CONFIG.COLOURS;
const TAU = Math.PI * 2;

// Collects what an object created, so dispose() frees exactly that (and never the
// shared character geometry the pad's floating box uses).
function tracker() {
  const list = [];
  return {
    add(...items) {
      for (const it of items) list.push(it);
      return items[0];
    },
    dispose() {
      for (const it of list) if (it && it.dispose) it.dispose();
      list.length = 0;
    },
  };
}

function glowMaterial(colour, opacity) {
  return new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
}

// ---------- Pick-up pad ----------

// A glowing disc with a pizza box spinning over it. opts: { x, y, z, radius, label }
export function makePickupPad(opts) {
  const t = tracker();
  const radius = opts.radius || CONFIG.PIZZA.pad.radius;
  const group = new THREE.Group();
  group.name = 'pickupPad';
  group.position.set(opts.x, opts.y || 0, opts.z);

  const base = new THREE.Mesh(t.add(new THREE.CylinderGeometry(radius, radius + 0.08, 0.08, 40)), t.add(toonMaterial(C.outline)));
  base.position.y = 0.04;
  base.receiveShadow = true;
  group.add(base);

  const rimGeo = t.add(new THREE.TorusGeometry(radius - 0.02, 0.07, 8, 48));
  rimGeo.rotateX(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, t.add(toonMaterial(S.padRimColour)));
  rim.position.y = 0.09;
  group.add(rim);

  // Glowing top with a pizza slice painted on it.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d');
  g.fillStyle = '#FFC93C';
  g.beginPath();
  g.arc(128, 128, 126, 0, TAU);
  g.fill();
  g.fillStyle = '#FFE08A';
  g.beginPath();
  g.arc(128, 128, 96, 0, TAU);
  g.fill();
  // slice: crust at the top, point at the bottom
  g.lineJoin = 'round';
  g.lineWidth = 10;
  g.strokeStyle = '#1A1423';
  g.fillStyle = '#FFC93C';
  g.beginPath();
  g.moveTo(128, 200);
  g.lineTo(70, 78);
  g.quadraticCurveTo(128, 52, 186, 78);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#E9C46A';
  g.beginPath();
  g.moveTo(70, 78);
  g.quadraticCurveTo(128, 52, 186, 78);
  g.quadraticCurveTo(128, 70, 70, 78);
  g.fill();
  g.fillStyle = '#E63946';
  for (const [x, y] of [[112, 108], [146, 112], [128, 146]]) {
    g.beginPath();
    g.arc(x, y, 11, 0, TAU);
    g.fill();
  }
  const tex = t.add(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  const topGeo = t.add(new THREE.CircleGeometry(radius - 0.09, 40));
  topGeo.rotateX(-Math.PI / 2);
  const topMat = t.add(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.95 }));
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.y = 0.085;
  group.add(top);

  // Soft glow ring that pulses outwards.
  const pulseGeo = t.add(new THREE.RingGeometry(radius * 0.92, radius, 48));
  pulseGeo.rotateX(-Math.PI / 2);
  const pulseMat = t.add(glowMaterial(S.padGlowColour, 0.6));
  const pulse = new THREE.Mesh(pulseGeo, pulseMat);
  pulse.position.y = 0.1;
  group.add(pulse);

  // A pizza box spinning over the pad, tipped so its lid shows.
  const icon = new THREE.Group();
  const tip = new THREE.Group();
  tip.rotation.x = 0.5;
  icon.add(tip);
  const box = buildPizzaBox();
  tip.add(box.group);
  icon.scale.setScalar(S.padIconScale);
  icon.position.y = S.padIconHeight;
  group.add(icon);

  let time = Math.random() * 10;
  let shown = 1;
  return {
    kind: 'pad',
    name: opts.label || 'Pick-up pad',
    x: opts.x,
    y: opts.y || 0,
    z: opts.z,
    radius,
    group,
    // available: you have no pizza, so this pad will give you one.
    update(dt, available) {
      time += dt;
      shown += ((available ? 1 : 0) - shown) * Math.min(1, dt * 8);
      const k = (time * S.padPulseHz) % 1;
      const s = 1 + 0.35 * k;
      pulse.scale.set(s, 1, s);
      pulseMat.opacity = (0.15 + 0.6 * (1 - k)) * (0.25 + 0.75 * shown);
      topMat.opacity = 0.45 + 0.5 * shown;
      icon.visible = shown > 0.02;
      icon.scale.setScalar(S.padIconScale * Math.max(0.01, shown));
      icon.position.y = S.padIconHeight + Math.sin(time * 2.2) * 0.12;
      icon.rotation.y = time * S.padIconSpin;
      icon.rotation.z = Math.sin(time * 1.3) * 0.15;
    },
    dispose: t.dispose,
  };
}

// ---------- Customer door ----------

// A front door on a wall. opts: { x, y, z (the door's foot, on the wall face), yaw (the
// way the door faces), colour, number, zoneOffset (m in front of the door), name }
// The delivery zone sits zoneOffset in front, on the floor at y.
export function makeCustomerDoor(opts) {
  const t = tracker();
  const D = CONFIG.PIZZA.delivery;
  const yaw = opts.yaw || 0;
  const fx = Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const off = opts.zoneOffset === undefined ? 1.9 : opts.zoneOffset;
  const y0 = opts.y || 0;

  const group = new THREE.Group();
  group.name = 'door: ' + (opts.name || 'customer');
  // Built facing +Z, then turned to face `yaw`.
  const front = new THREE.Group();
  front.position.set(opts.x, y0, opts.z);
  front.rotation.y = Math.PI - yaw;
  group.add(front);

  const W = 1.15;
  const H = 2.15;
  const ink = t.add(toonMaterial(C.outline));
  const frameGeo = t.add(new THREE.BoxGeometry(1, 1, 1));
  const box = (w, h, d, x, y, z, mat, parent = front) => {
    const m = new THREE.Mesh(frameGeo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Frame, step and mat.
  box(0.14, H + 0.14, 0.2, -W / 2 - 0.07, (H + 0.14) / 2, 0.06, ink);
  box(0.14, H + 0.14, 0.2, W / 2 + 0.07, (H + 0.14) / 2, 0.06, ink);
  box(W + 0.28, 0.14, 0.2, 0, H + 0.07, 0.06, ink);
  box(1.7, 0.14, 0.55, 0, 0.07, 0.3, t.add(toonMaterial(C.concrete)));
  box(1.2, 0.02, 0.7, 0, 0.15, 0.95, t.add(toonMaterial(opts.matColour || C.tomato)));

  // The door itself, on a hinge at its left edge.
  const hinge = new THREE.Group();
  hinge.position.set(-W / 2, 0, 0.02);
  front.add(hinge);
  const panelMat = t.add(toonMaterial(opts.colour || C.basil));
  box(W, H, 0.08, W / 2, H / 2, 0, panelMat, hinge);
  box(W * 0.55, 0.5, 0.02, W / 2, H * 0.72, 0.05, t.add(toonMaterial(C.glass)), hinge);
  const knob = new THREE.Mesh(t.add(new THREE.SphereGeometry(0.06, 12, 8)), t.add(toonMaterial(C.cheese)));
  knob.position.set(W - 0.15, H * 0.47, 0.08);
  hinge.add(knob);

  // House number.
  if (opts.number) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#FFF6E0';
    g.fillRect(0, 0, 128, 96);
    g.strokeStyle = '#1A1423';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 120, 88);
    g.fillStyle = '#1A1423';
    g.font = "700 64px 'Fredoka', ui-rounded, system-ui, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(opts.number), 64, 52);
    const tex = t.add(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(t.add(new THREE.PlaneGeometry(0.42, 0.32)), t.add(new THREE.MeshBasicMaterial({ map: tex })));
    plate.position.set(W / 2 + 0.45, H * 0.75, 0.03);
    front.add(plate);
  }

  // Glowing outline (only while you can deliver here).
  const glowMat = t.add(glowMaterial(S.doorGlowColour, 0.9));
  const glow = new THREE.Group();
  const gw = 0.12;
  box(gw, H + 0.4, 0.05, -W / 2 - 0.26, (H + 0.4) / 2, 0.2, glowMat, glow);
  box(gw, H + 0.4, 0.05, W / 2 + 0.26, (H + 0.4) / 2, 0.2, glowMat, glow);
  box(W + 0.64, gw, 0.05, 0, H + 0.34, 0.2, glowMat, glow);
  glow.visible = false;
  front.add(glow);

  // Delivery zone on the floor.
  const zx = opts.x + fx * off;
  const zz = opts.z + fz * off;
  const ringGeo = t.add(new THREE.RingGeometry(D.zoneRadius - 0.16, D.zoneRadius, 56));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = t.add(glowMaterial(S.zoneColour, S.zoneIdleOpacity));
  const zone = new THREE.Mesh(ringGeo, ringMat);
  zone.position.set(zx, y0 + 0.03, zz);
  zone.renderOrder = 3;
  group.add(zone);
  const fillGeo = t.add(new THREE.CircleGeometry(D.zoneRadius - 0.16, 56));
  fillGeo.rotateX(-Math.PI / 2);
  const fillMat = t.add(glowMaterial(S.zoneColour, 0.06));
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.position.copy(zone.position);
  fill.renderOrder = 3;
  group.add(fill);
  const zoneColour = new THREE.Color(S.zoneColour);
  const doneColour = new THREE.Color(S.zoneDoneColour);

  let time = 0;
  let open = 0;          // 0 closed .. 1 open
  let openTimer = 0;
  let flash = 0;         // green flash after a delivery
  let active = 0;

  return {
    kind: 'door',
    name: opts.name || 'Customer door',
    x: zx,                 // zone centre, on the floor
    y: y0,
    z: zz,
    radius: D.zoneRadius,
    doorX: opts.x,
    doorZ: opts.z,
    yaw,
    // Where the customer takes the box (hand deliveries fly here).
    handX: opts.x + fx * 0.45,
    handY: y0 + 1.15,
    handZ: opts.z + fz * 0.45,
    group,
    deliveries: 0,
    // inRange: you could deliver here right now (Throw shows Deliver).
    update(dt, inRange) {
      time += dt;
      active += ((inRange ? 1 : 0) - active) * Math.min(1, dt * 10);
      glow.visible = active > 0.02;
      glowMat.opacity = active * (0.55 + 0.4 * Math.sin(time * TAU * S.doorGlowPulseHz));
      if (openTimer > 0) openTimer -= dt;
      open += ((openTimer > 0 ? 1 : 0) - open) * Math.min(1, dt * (openTimer > 0 ? 12 : 5));
      hinge.rotation.y = -open * 1.7;
      flash = Math.max(0, flash - dt / 1.2);
      ringMat.color.copy(zoneColour).lerp(doneColour, flash);
      fillMat.color.copy(ringMat.color);
      const pulse = 0.5 + 0.5 * Math.sin(time * TAU * S.doorGlowPulseHz);
      ringMat.opacity = S.zoneIdleOpacity + (S.zoneActiveOpacity - S.zoneIdleOpacity) * Math.max(active * (0.7 + 0.3 * pulse), flash);
      fillMat.opacity = 0.05 + 0.12 * Math.max(active, flash);
    },
    // A delivery landed: the door swings open and the zone flashes green.
    celebrate() {
      this.deliveries++;
      openTimer = S.doorOpenTime;
      flash = 1;
    },
    dispose: t.dispose,
  };
}

// ---------- Bell (a target for thrown boxes) ----------

// A bell hanging from a little gallows. opts: { x, y, z, yaw, height (of the bell) }
// Throw the box through it to ring it (pizza targets: bells, buttons, breakables).
// The posts are 1.8 m apart: give them colliders where the bell stands.
export function makeBell(opts) {
  const t = tracker();
  const h = opts.height || 1.4;
  const top = h + 1.0;          // crossbar, above head height
  const group = new THREE.Group();
  group.name = 'bell';
  group.position.set(opts.x, opts.y || 0, opts.z);
  group.rotation.y = Math.PI - (opts.yaw || 0);
  const ink = t.add(toonMaterial(C.outline));
  const unit = t.add(new THREE.BoxGeometry(1, 1, 1));
  const post = (w, hh, d, x, y, z) => {
    const m = new THREE.Mesh(unit, ink);
    m.scale.set(w, hh, d);
    m.position.set(x, y, z);
    m.castShadow = true;
    group.add(m);
  };
  post(0.14, top, 0.14, -0.9, top / 2, 0);
  post(0.14, top, 0.14, 0.9, top / 2, 0);
  post(1.94, 0.14, 0.14, 0, top, 0);

  // Hangs on a short rope; the bell's middle is at height h.
  const pivot = new THREE.Group();
  pivot.position.set(0, top - 0.05, 0);
  group.add(pivot);
  const rope = new THREE.Mesh(unit, ink);
  rope.scale.set(0.03, 0.5, 0.03);
  rope.position.y = -0.25;
  pivot.add(rope);
  const drop = top - 0.05 - h;  // pivot to the bell's middle
  const bellMat = t.add(toonMaterial(C.cheese));
  const bell = new THREE.Mesh(t.add(new THREE.CylinderGeometry(0.16, 0.36, 0.5, 20, 1, true)), bellMat);
  bell.material.side = THREE.DoubleSide;
  bell.position.y = -drop;
  bell.castShadow = true;
  pivot.add(bell);
  const crown = new THREE.Mesh(t.add(new THREE.SphereGeometry(0.16, 16, 8, 0, TAU, 0, Math.PI / 2)), bellMat);
  crown.position.y = -drop + 0.25;
  pivot.add(crown);
  const clapper = new THREE.Mesh(t.add(new THREE.SphereGeometry(0.08, 10, 8)), ink);
  clapper.position.y = -drop - 0.22;
  pivot.add(clapper);

  const swing = { x: 0, v: 0 };
  let ring = 0;
  const lit = new THREE.Color(0xffffff);
  const base = new THREE.Color(C.cheese);
  return {
    kind: 'bell',
    name: opts.name || 'Bell',
    x: opts.x,
    y: (opts.y || 0) + h,
    z: opts.z,
    radius: S.bellRadius,
    group,
    rings: 0,
    lastThrowId: -1,
    hit() {
      this.rings++;
      swing.v += 9;
      ring = S.bellRingTime;
    },
    update(dt) {
      // Bouncy swing back to rest.
      const k = 2 * Math.PI * 1.4;
      swing.v += (-k * k * swing.x - 2 * 0.12 * k * swing.v) * dt;
      swing.x += swing.v * dt;
      pivot.rotation.x = swing.x * 0.6;
      ring = Math.max(0, ring - dt);
      bellMat.color.copy(base).lerp(lit, Math.min(1, ring * 2) * (0.5 + 0.5 * Math.sin(ring * 40)));
    },
    dispose: t.dispose,
  };
}

// Topping Speed: world objects.
// Phase 2: the pizza stops. Pick-up pads (run over one to grab a pizza), customer
// doors (with a 2.5 m delivery zone, a glowing outline when you can deliver, and a
// door that swings open when the customer takes the box) and bells to hit with a
// thrown box.
// Phase 3: the city's repeated and moving objects, each drawn with InstancedMesh or
// one merged mesh: windows, door panels, house numbers, shop signs, bouncy awnings,
// trampolines and trees; plus the waypoint beam and Hot Slice HQ's giant spinning
// pizza. (Ladders, drainpipes, fire escapes, fences, dumpsters and streetlights are
// static, so citykit.js merges them into the district geometry.)
//
// Each maker returns a plain object with group (add it to the scene), update(dt, ...)
// and dispose(). Yaw: 0 = facing north (-Z), clockwise positive, like the rest of the game.

import * as THREE from '../../lib/three.module.js';
import { mergeGeometries } from '../../lib/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { toonMaterial, toonGradient } from './materials.js';
import { buildPizzaBox } from '../anim/build.js';
import { springBouncy, rng } from '../anim/math.js';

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

// A front door (or an upstairs window) on a wall, with a 2.5 m delivery zone, a
// glowing outline while you can deliver, and a panel that swings open when the
// customer takes the box.
// opts: { x, y, z (the door's foot, on the wall face), yaw (the way the door faces),
//   type ('door' | 'window'), colour, number, zoneOffset (m in front of the door),
//   name, frame (false: no frame, step or mat; the city draws those) }
// The delivery zone sits zoneOffset in front, on the floor at y.
// The city has one of these per door type and moves it with place() to whichever
// door is the current target, so 45+ doors cost nothing until they're needed.
export function makeCustomerDoor(opts) {
  const t = tracker();
  const D = CONFIG.PIZZA.delivery;
  const type = opts.type || 'door';
  const isWindow = type === 'window';
  const W = isWindow ? 1.05 : 1.15;
  const H = isWindow ? 1.15 : 2.15;
  const sill = isWindow ? 0.95 : 0;

  const group = new THREE.Group();
  group.name = 'door: ' + (opts.name || 'customer');
  // Built facing +Z, then turned to face `yaw`.
  const front = new THREE.Group();
  group.add(front);

  const ink = t.add(toonMaterial(C.outline));
  const unitGeo = t.add(new THREE.BoxGeometry(1, 1, 1));
  const box = (w, h, d, x, y, z, mat, parent = front) => {
    const m = new THREE.Mesh(unitGeo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Frame, step and mat.
  if (opts.frame !== false) {
    box(0.14, H + 0.14, 0.2, -W / 2 - 0.07, sill + (H + 0.14) / 2, 0.06, ink);
    box(0.14, H + 0.14, 0.2, W / 2 + 0.07, sill + (H + 0.14) / 2, 0.06, ink);
    box(W + 0.28, 0.14, 0.2, 0, sill + H + 0.07, 0.06, ink);
    if (!isWindow) {
      box(1.7, 0.14, 0.55, 0, 0.07, 0.3, t.add(toonMaterial(C.concrete)));
      box(1.2, 0.02, 0.7, 0, 0.15, 0.95, t.add(toonMaterial(opts.matColour || C.tomato)));
    } else {
      box(W + 0.28, 0.12, 0.2, 0, sill - 0.06, 0.06, ink);
    }
  }

  // The door (or window sash) itself, on a hinge at its left edge.
  const hinge = new THREE.Group();
  hinge.position.set(-W / 2, sill, 0.02);
  front.add(hinge);
  const panelMat = t.add(toonMaterial(opts.colour || (isWindow ? S.windowSashColour : C.basil)));
  box(W, H, 0.08, W / 2, H / 2, 0, panelMat, hinge);
  if (!isWindow) {
    box(W * 0.55, 0.5, 0.02, W / 2, H * 0.72, 0.05, t.add(toonMaterial(C.glass)), hinge);
    const knob = new THREE.Mesh(t.add(new THREE.SphereGeometry(0.06, 12, 8)), t.add(toonMaterial(C.cheese)));
    knob.position.set(W - 0.15, H * 0.47, 0.08);
    hinge.add(knob);
  } else {
    // Glazing bars on the window.
    box(0.05, H, 0.03, W / 2, H / 2, 0.05, ink, hinge);
    box(W, 0.05, 0.03, W / 2, H / 2, 0.05, ink, hinge);
  }

  // House number.
  let plate = null;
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
    plate = new THREE.Mesh(t.add(new THREE.PlaneGeometry(0.42, 0.32)), t.add(new THREE.MeshBasicMaterial({ map: tex })));
    plate.position.set(W / 2 + 0.45, sill + H * 0.75, 0.03);
    front.add(plate);
  }

  // Glowing outline (only while you can deliver here).
  const glowMat = t.add(glowMaterial(S.doorGlowColour, 0.9));
  const glow = new THREE.Group();
  const gw = 0.12;
  box(gw, H + 0.4, 0.05, -W / 2 - 0.26, sill + (H + 0.4) / 2 - 0.2, 0.2, glowMat, glow);
  box(gw, H + 0.4, 0.05, W / 2 + 0.26, sill + (H + 0.4) / 2 - 0.2, 0.2, glowMat, glow);
  box(W + 0.64, gw, 0.05, 0, sill + H + 0.14, 0.2, glowMat, glow);
  if (isWindow) box(W + 0.64, gw, 0.05, 0, sill - 0.26, 0.2, glowMat, glow);
  glow.visible = false;
  front.add(glow);

  // Delivery zone on the floor.
  const ringGeo = t.add(new THREE.RingGeometry(D.zoneRadius - 0.16, D.zoneRadius, 56));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = t.add(glowMaterial(S.zoneColour, S.zoneIdleOpacity));
  const zone = new THREE.Mesh(ringGeo, ringMat);
  zone.renderOrder = 3;
  group.add(zone);
  const fillGeo = t.add(new THREE.CircleGeometry(D.zoneRadius - 0.16, 56));
  fillGeo.rotateX(-Math.PI / 2);
  const fillMat = t.add(glowMaterial(S.zoneColour, 0.06));
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.renderOrder = 3;
  group.add(fill);
  const zoneColour = new THREE.Color(S.zoneColour);
  const doneColour = new THREE.Color(S.zoneDoneColour);

  let time = 0;
  let open = 0;          // 0 closed .. 1 open
  let openTimer = 0;
  let flash = 0;         // green flash after a delivery
  let active = 0;

  const door = {
    kind: 'door',
    type,
    name: opts.name || 'Customer door',
    data: null,            // the city's door data while placed there
    x: 0, y: 0, z: 0,      // zone centre, on the floor
    radius: D.zoneRadius,
    doorX: 0,
    doorZ: 0,
    yaw: 0,
    handX: 0, handY: 0, handZ: 0, // where the customer takes the box (hand deliveries fly here)
    group,
    deliveries: 0,
    // Moves the door: { x, y, z, yaw, zoneOffset, colour, name, data }
    place(p) {
      const yaw = p.yaw || 0;
      const fx = Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const off = p.zoneOffset === undefined ? (isWindow ? 0.95 : 1.9) : p.zoneOffset;
      const y0 = p.y || 0;
      front.position.set(p.x, y0, p.z);
      front.rotation.y = Math.PI - yaw;
      this.x = p.x + fx * off;
      this.y = y0;
      this.z = p.z + fz * off;
      this.doorX = p.x;
      this.doorZ = p.z;
      this.yaw = yaw;
      this.handX = p.x + fx * 0.45;
      this.handY = y0 + sill + (isWindow ? 0.6 : 1.15);
      this.handZ = p.z + fz * 0.45;
      if (p.name) this.name = p.name;
      this.data = p.data || null;
      if (p.colour !== undefined) panelMat.color.set(p.colour);
      zone.position.set(this.x, y0 + 0.03, this.z);
      fill.position.copy(zone.position);
      open = 0;
      openTimer = 0;
      flash = 0;
      active = 0;
      hinge.rotation.y = 0;
      glow.visible = false;
    },
    // inRange: you could deliver here right now (Throw shows Deliver).
    update(dt, inRange) {
      time += dt;
      active += ((inRange ? 1 : 0) - active) * Math.min(1, dt * 10);
      glow.visible = active > 0.02;
      glowMat.opacity = active * (0.55 + 0.4 * Math.sin(time * TAU * S.doorGlowPulseHz));
      if (openTimer > 0) openTimer -= dt;
      open += ((openTimer > 0 ? 1 : 0) - open) * Math.min(1, dt * (openTimer > 0 ? 12 : 5));
      hinge.rotation.y = -open * (isWindow ? 1.3 : 1.7);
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
  door.place({ x: opts.x || 0, y: opts.y || 0, z: opts.z || 0, yaw: opts.yaw || 0, zoneOffset: opts.zoneOffset, name: opts.name, data: opts.data });
  return door;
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

// ---------- City instancers (Phase 3) ----------

const _o = new THREE.Object3D();
const _col = new THREE.Color();
const _m4 = new THREE.Matrix4();

// A matrix that stands a +Z-facing shape on a wall facing `yaw`, with a local offset.
function faceMatrix(out, x, y, z, yaw, ox, oy, oz, sx, sy, sz) {
  _o.position.set(x, y, z);
  _o.rotation.set(0, Math.PI - yaw, 0);
  _o.scale.set(1, 1, 1);
  _o.updateMatrix();
  _o.translateX(ox);
  _o.translateY(oy);
  _o.translateZ(oz);
  _o.scale.set(sx, sy, sz);
  _o.updateMatrix();
  return out.copy(_o.matrix);
}

function canvasTex(w, h, draw, t) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = t.add(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Windows: one InstancedMesh of framed glass quads for the whole city.
// list: [{ x, y, z, yaw, w, h, tint }] (centre of the window, 3 cm off the wall).
export function makeWindows(list) {
  const t = tracker();
  const tex = canvasTex(64, 96, (g, w, h) => {
    g.fillStyle = '#2B2238';
    g.fillRect(0, 0, w, h);
    const grad = g.createLinearGradient(0, 6, 0, h - 6);
    grad.addColorStop(0, '#CFEBFF');
    grad.addColorStop(0.55, '#7FBFEF');
    grad.addColorStop(1, '#4E8FCB');
    g.fillStyle = grad;
    g.fillRect(6, 6, w - 12, h - 12);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.moveTo(10, 40);
    g.lineTo(30, 10);
    g.lineTo(40, 10);
    g.lineTo(10, 55);
    g.fill();
    g.fillStyle = '#2B2238';
    g.fillRect(w / 2 - 2, 6, 4, h - 12);
    g.fillRect(6, h * 0.45 - 2, w - 12, 4);
  }, t);
  const geo = t.add(new THREE.PlaneGeometry(1, 1));
  const mat = t.add(new THREE.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  mesh.name = 'windows';
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    mesh.setMatrixAt(i, faceMatrix(_m4, w.x, w.y, w.z, w.yaw, 0, 0, 0, w.w, w.h, 1));
    mesh.setColorAt(i, _col.set(w.tint === undefined ? 0xffffff : w.tint));
  }
  mesh.count = list.length;
  mesh.computeBoundingSphere();
  mesh.matrixAutoUpdate = false;
  return { group: mesh, count: list.length, dispose: t.dispose };
}

// Closed door panels (and window sashes) for every door in the city, instanced.
// The active delivery door hides its panel with setHidden() while the interactive
// door (makeCustomerDoor) stands in its place.
// list: [{ x, y (panel bottom), z, yaw, type, w, h, colour }]
export function makeDoorPanels(list) {
  const t = tracker();
  const group = new THREE.Group();
  group.name = 'door panels';
  const panelGeo = t.add(new THREE.BoxGeometry(1, 1, 0.08));
  const panelMat = t.add(toonMaterial(0xffffff));
  const panels = new THREE.InstancedMesh(panelGeo, panelMat, Math.max(1, list.length));
  panels.castShadow = true;
  panels.receiveShadow = true;
  // Glass and knob on doors (unit space: the panel is 1 x 1, scaled to the door).
  const glass = new THREE.BoxGeometry(0.55, 0.233, 0.02);
  glass.translate(0, 0.22, 0.05);
  const knob = new THREE.BoxGeometry(0.09, 0.045, 0.08);
  knob.translate(0.37, -0.03, 0.06);
  const colourise = (g, hex) => {
    _col.set(hex);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = _col.r;
      arr[i * 3 + 1] = _col.g;
      arr[i * 3 + 2] = _col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const detailGeo = t.add(mergeGeometries([colourise(glass.toNonIndexed(), C.glass), colourise(knob.toNonIndexed(), C.cheese)]));
  glass.dispose();
  knob.dispose();
  const detailMat = t.add(toonMaterial(0xffffff, { vertexColors: true }));
  const doorsOnly = list.filter((p) => p.type !== 'window');
  const details = new THREE.InstancedMesh(detailGeo, detailMat, Math.max(1, doorsOnly.length));
  let di = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    p._i = i;
    p._d = -1;
    faceMatrix(_m4, p.x, p.y, p.z, p.yaw, 0, p.h / 2, 0.02, p.w, p.h, 1);
    panels.setMatrixAt(i, _m4);
    panels.setColorAt(i, _col.set(p.type === 'window' ? S.windowSashColour : p.colour));
    if (p.type !== 'window') {
      p._d = di;
      details.setMatrixAt(di++, _m4);
    }
  }
  panels.count = list.length;
  details.count = di;
  panels.computeBoundingSphere();
  details.computeBoundingSphere();
  group.add(panels);
  group.add(details);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  return {
    group,
    setHidden(p, hidden) {
      if (!p || p._i === undefined) return;
      if (hidden) _m4.copy(zero);
      else faceMatrix(_m4, p.x, p.y, p.z, p.yaw, 0, p.h / 2, 0.02, p.w, p.h, 1);
      panels.setMatrixAt(p._i, _m4);
      panels.instanceMatrix.needsUpdate = true;
      if (p._d >= 0) {
        details.setMatrixAt(p._d, _m4);
        details.instanceMatrix.needsUpdate = true;
      }
    },
    dispose: t.dispose,
  };
}

// Text on walls, drawn into one atlas texture and merged into one mesh: house numbers
// ('plate') and shop, neon and street signs. list: [{ x, y, z, yaw, w, h, text, style }]
export function makeTextBoards(list, opts) {
  const t = tracker();
  const o = opts || {};
  const cellW = o.cellW || 512;
  const cellH = o.cellH || 128;
  const sizeW = o.width || o.size || 1024;
  const sizeH = o.height || o.size || 1024;
  const cols = Math.floor(sizeW / cellW);
  const rows = Math.floor(sizeH / cellH);
  const n = Math.min(list.length, cols * rows);
  const canvas = document.createElement('canvas');
  canvas.width = sizeW;
  canvas.height = sizeH;
  const g = canvas.getContext('2d');
  const font = (px) => "700 " + px + "px 'Fredoka', ui-rounded, system-ui, sans-serif";
  const geos = [];
  for (let i = 0; i < n; i++) {
    const it = list[i];
    const cx = (i % cols) * cellW;
    const cy = Math.floor(i / cols) * cellH;
    const style = it.style || 'shop';
    g.save();
    g.beginPath();
    g.rect(cx, cy, cellW, cellH);
    g.clip();
    const pad = Math.round(cellH * 0.08);
    if (style === 'plate') {
      g.fillStyle = '#FFF6E0';
      g.fillRect(cx, cy, cellW, cellH);
      g.strokeStyle = '#1A1423';
      g.lineWidth = Math.max(3, cellH * 0.1);
      g.strokeRect(cx + 2, cy + 2, cellW - 4, cellH - 4);
      g.fillStyle = '#1A1423';
    } else if (style === 'neon') {
      g.fillStyle = '#1A1423';
      g.fillRect(cx, cy, cellW, cellH);
      g.shadowColor = it.glow || '#FF5FA2';
      g.shadowBlur = cellH * 0.25;
      g.fillStyle = it.colour || '#FFD1E8';
    } else if (style === 'street') {
      g.fillStyle = '#2A6F4F';
      g.fillRect(cx, cy, cellW, cellH);
      g.strokeStyle = '#F4F1E8';
      g.lineWidth = 6;
      g.strokeRect(cx + 6, cy + 6, cellW - 12, cellH - 12);
      g.fillStyle = '#F4F1E8';
    } else {
      g.fillStyle = it.bg || '#FFF1D6';
      g.fillRect(cx, cy, cellW, cellH);
      g.strokeStyle = it.border || '#E63946';
      g.lineWidth = 10;
      g.strokeRect(cx + 5, cy + 5, cellW - 10, cellH - 10);
      g.fillStyle = it.colour || '#1A1423';
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let px = Math.round(cellH * (style === 'plate' ? 0.62 : 0.56));
    g.font = font(px);
    while (g.measureText(it.text).width > cellW - pad * 3 && px > 10) {
      px -= 2;
      g.font = font(px);
    }
    g.fillText(it.text, cx + cellW / 2, cy + cellH / 2 + px * 0.05);
    if (style === 'neon') g.fillText(it.text, cx + cellW / 2, cy + cellH / 2 + px * 0.05);
    g.restore();
    // A quad facing out of the wall, with UVs into this cell (flipY: v = 1 at the top).
    const q = new THREE.PlaneGeometry(it.w, it.h);
    const uv = q.attributes.uv;
    const u0 = cx / sizeW, u1 = (cx + cellW) / sizeW;
    const v1 = 1 - cy / sizeH, v0 = 1 - (cy + cellH) / sizeH;
    for (let k = 0; k < uv.count; k++) {
      uv.setXY(k, uv.getX(k) < 0.5 ? u0 : u1, uv.getY(k) < 0.5 ? v0 : v1);
    }
    q.applyMatrix4(faceMatrix(_m4, it.x, it.y, it.z, it.yaw, 0, 0, 0, 1, 1, 1));
    geos.push(q);
  }
  const tex = t.add(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (geos.length === 0) geos.push(new THREE.PlaneGeometry(0.001, 0.001));
  const geo = t.add(mergeGeometries(geos));
  for (const q of geos) q.dispose();
  const mat = t.add(new THREE.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = o.name || 'text boards';
  mesh.matrixAutoUpdate = false;
  return { group: mesh, count: n, dropped: list.length - n, dispose: t.dispose };
}

// Bouncy striped awnings, instanced. They squash down and wobble back when landed on
// (guide: 3 Hz, zeta 0.25). list: [{ x, y, z (wall foot), yaw, width, colour }]
export function makeAwnings(list) {
  const t = tracker();
  const A = CONFIG.OBJECTS.awning;
  // Unit-wide canopy: x -0.5..0.5, from the wall (z = 0, top) curving out and down
  // to z = depth; origin at the wall top (the squash pivot). Plus a valance flap.
  const segs = 6;
  const pos = [];
  const uvs = [];
  const idx = [];
  const drop = A.highEdge - A.lowEdge;
  for (let i = 0; i <= segs; i++) {
    const th = (i / segs) * Math.PI / 2;
    const z = A.depth * Math.sin(th);
    const y = -drop * (1 - Math.cos(th));
    pos.push(-0.5, y, z, 0.5, y, z);
    uvs.push(0, i / (segs + 1), 1, i / (segs + 1));
  }
  // Valance: straight down 0.28 m at the front edge.
  pos.push(-0.5, -drop - 0.28, A.depth, 0.5, -drop - 0.28, A.depth);
  uvs.push(0, 1, 1, 1);
  for (let i = 0; i <= segs; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = t.add(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Stripes: the instance colour tints the canvas, then the shader below turns every
  // other stripe back to white.
  const tex2 = canvasTex(128, 8, (g) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#FFFFFF' : '#F3EFE6';
      g.fillRect(i * 16, 0, 16, 8);
    }
  }, t);
  const mat = t.add(new THREE.MeshToonMaterial({ map: tex2, gradientMap: toonGradient(), side: THREE.DoubleSide }));
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      #ifdef USE_COLOR
      {
        float stripe = step(0.5, fract(vMapUv.x * 4.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.95, 0.91) / max(vColor.rgb, vec3(0.05)), stripe);
      }
      #endif`);
  };
  mat.customProgramCacheKey = () => 'ts-awning';
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  mesh.name = 'awnings';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const springs = [];
  const place = (i, sq) => {
    const a = list[i];
    faceMatrix(_m4, a.x, a.y + A.highEdge, a.z, a.yaw, 0, 0, 0, a.width, 1 + sq * A.squash, 1 - sq * 0.12);
    mesh.setMatrixAt(i, _m4);
  };
  for (let i = 0; i < list.length; i++) {
    list[i]._i = i;
    springs.push({ x: 0, v: 0, on: false });
    place(i, 0);
    mesh.setColorAt(i, _col.set(list[i].colour));
  }
  mesh.count = list.length;
  mesh.computeBoundingSphere();
  const active = [];
  return {
    group: mesh,
    // Landed on: v = impact speed (m/s).
    kick(rec, v) {
      const s = springs[rec._i];
      if (!s) return;
      s.v -= 3 + Math.min(v, 30) * 0.12;
      if (!s.on) {
        s.on = true;
        active.push(rec._i);
      }
    },
    update(dt) {
      if (active.length === 0) return;
      for (let k = active.length - 1; k >= 0; k--) {
        const i = active[k];
        const s = springs[i];
        springBouncy(s, 0, CONFIG.OBJECTS.springHz, CONFIG.OBJECTS.springZeta, dt);
        if (Math.abs(s.x) < 0.002 && Math.abs(s.v) < 0.02) {
          s.x = 0;
          s.v = 0;
          s.on = false;
          active.splice(k, 1);
        }
        place(i, Math.max(-0.9, Math.min(0.6, s.x)));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose: t.dispose,
  };
}

// Backyard trampolines, instanced: frame ring and a mat that dips 0.25 m and springs
// back. (The legs are static city geometry.) list: [{ x, y, z, colour }]
export function makeTrampolines(list) {
  const t = tracker();
  const T = CONFIG.OBJECTS.trampoline;
  const group = new THREE.Group();
  group.name = 'trampolines';
  const ringGeo = t.add(new THREE.TorusGeometry(T.radius, 0.09, 4, 20));
  ringGeo.rotateX(Math.PI / 2);
  const padGeo = t.add(new THREE.CylinderGeometry(T.radius + 0.02, T.radius + 0.02, 0.06, 20, 1, true));
  const matGeo = t.add(new THREE.CylinderGeometry(T.radius * 0.93, T.radius * 0.93, 0.03, 20));
  const ringMat = t.add(toonMaterial(0xffffff));
  const matMat = t.add(toonMaterial(0x2b2238));
  const rings = new THREE.InstancedMesh(ringGeo, ringMat, Math.max(1, list.length));
  const pads = new THREE.InstancedMesh(padGeo, ringMat, Math.max(1, list.length));
  const mats = new THREE.InstancedMesh(matGeo, matMat, Math.max(1, list.length));
  for (const m of [rings, pads, mats]) {
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }
  const springs = [];
  const placeMat = (i, dip) => {
    const r = list[i];
    _o.position.set(r.x, r.y + T.matHeight + dip, r.z);
    _o.rotation.set(0, 0, 0);
    _o.scale.set(1 - dip * 0.1, 1, 1 - dip * 0.1);
    _o.updateMatrix();
    mats.setMatrixAt(i, _o.matrix);
  };
  const colours = [0x2a9d8f, 0xe63946, 0x6ec6ff, 0xffc93c];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    r._i = i;
    springs.push({ x: 0, v: 0, on: false });
    _o.position.set(r.x, r.y + T.matHeight, r.z);
    _o.rotation.set(0, 0, 0);
    _o.scale.set(1, 1, 1);
    _o.updateMatrix();
    rings.setMatrixAt(i, _o.matrix);
    pads.setMatrixAt(i, _o.matrix);
    rings.setColorAt(i, _col.set(r.colour || colours[i % colours.length]));
    pads.setColorAt(i, _col.set(r.colour || colours[i % colours.length]));
    placeMat(i, 0);
  }
  for (const m of [rings, pads, mats]) {
    m.count = list.length;
    m.computeBoundingSphere();
  }
  const active = [];
  return {
    group,
    kick(rec, v) {
      const s = springs[rec._i];
      if (!s) return;
      s.v -= 2.5 + Math.min(v, 30) * 0.12;
      if (!s.on) {
        s.on = true;
        active.push(rec._i);
      }
    },
    update(dt) {
      if (active.length === 0) return;
      for (let k = active.length - 1; k >= 0; k--) {
        const i = active[k];
        const s = springs[i];
        springBouncy(s, 0, CONFIG.OBJECTS.springHz, CONFIG.OBJECTS.springZeta, dt);
        if (Math.abs(s.x) < 0.002 && Math.abs(s.v) < 0.02) {
          s.x = 0;
          s.v = 0;
          s.on = false;
          active.splice(k, 1);
        }
        placeMat(i, Math.max(-T.dip, Math.min(0.1, s.x)));
      }
      mats.instanceMatrix.needsUpdate = true;
    },
    dispose: t.dispose,
  };
}

// Picket fences, instanced: see-through panels of pickets and two rails (alpha-tested,
// so shadows have gaps too). list: [{ x, y, z (centre), yaw (0: runs along x), len, h, colour }]
export function makeFences(list) {
  const t = tracker();
  const tex = canvasTex(128, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#FFFFFF';
    // Six pickets with pointed tops per panel.
    for (let i = 0; i < 6; i++) {
      const x = i * (w / 6) + 4;
      const pw = w / 6 - 8;
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x, 9);
      g.lineTo(x + pw / 2, 1);
      g.lineTo(x + pw, 9);
      g.lineTo(x + pw, h);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#D9D4CB';
    g.fillRect(0, 17, w, 6);
    g.fillRect(0, h - 18, w, 6);
  }, t);
  tex.wrapS = THREE.RepeatWrapping;
  const geo = t.add(new THREE.PlaneGeometry(1, 1));
  geo.translate(0, 0.5, 0);
  const mat = t.add(new THREE.MeshToonMaterial({ map: tex, gradientMap: toonGradient(), alphaTest: 0.5, side: THREE.DoubleSide }));
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  mesh.name = 'picket fences';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    _o.position.set(p.x, p.y, p.z);
    _o.rotation.set(0, p.yaw, 0);
    _o.scale.set(p.len, p.h, 1);
    _o.updateMatrix();
    mesh.setMatrixAt(i, _o.matrix);
    mesh.setColorAt(i, _col.set(p.colour || 0xf4f1e8));
  }
  mesh.count = list.length;
  mesh.computeBoundingSphere();
  return { group: mesh, dispose: t.dispose };
}

// Trees, instanced: a trunk and 2-3 faceted canopy blobs each, swaying gently.
// list: [{ x, y, z, scale, seed }]
const treeClock = { value: 0 };
export function makeTrees(list) {
  const t = tracker();
  const group = new THREE.Group();
  group.name = 'trees';
  const trunkGeo = t.add(new THREE.CylinderGeometry(0.15, 0.22, 2.4, 6));
  trunkGeo.translate(0, 1.2, 0);
  const blobGeo = t.add(new THREE.IcosahedronGeometry(1, 0));
  blobGeo.computeVertexNormals();
  const trunkMat = t.add(toonMaterial(0x7f5539));
  const leafMat = t.add(toonMaterial(0xffffff));
  leafMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = treeClock;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vec3 tsBase = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float tsH = max(position.y + 0.6, 0.0);
        float tsS = sin(uTime * 1.3 + tsBase.x * 0.4 + tsBase.z * 0.3) * 0.5 + sin(uTime * 2.1 + tsBase.z) * 0.25;
        transformed.x += tsS * 0.05 * tsH;
        transformed.z += tsS * 0.035 * tsH;
        #endif`);
  };
  leafMat.customProgramCacheKey = () => 'ts-tree-sway';
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, list.length));
  const blobs = new THREE.InstancedMesh(blobGeo, leafMat, Math.max(1, list.length * 3));
  trunks.castShadow = true;
  blobs.castShadow = true;
  blobs.receiveShadow = true;
  const greens = [0x2a9d8f, 0x3fae7a, 0x248277, 0x5bb36a];
  let nb = 0;
  for (let i = 0; i < list.length; i++) {
    const tr = list[i];
    const R = rng(tr.seed || i + 1);
    const s = tr.scale || 1;
    _o.position.set(tr.x, tr.y, tr.z);
    _o.rotation.set(0, R() * 6.28, 0);
    _o.scale.set(s, s, s);
    _o.updateMatrix();
    trunks.setMatrixAt(i, _o.matrix);
    const n = 2 + Math.floor(R() * 2);
    for (let k = 0; k < n; k++) {
      const bs = (1.25 + R() * 0.5 - k * 0.2) * s;
      _o.position.set(tr.x + (R() - 0.5) * 0.9 * s, tr.y + (2.6 + k * 0.85) * s, tr.z + (R() - 0.5) * 0.9 * s);
      _o.rotation.set(R() * 3, R() * 3, R() * 3);
      _o.scale.set(bs, bs * 0.85, bs);
      _o.updateMatrix();
      blobs.setMatrixAt(nb, _o.matrix);
      blobs.setColorAt(nb, _col.set(greens[Math.floor(R() * greens.length)]));
      nb++;
    }
  }
  trunks.count = list.length;
  blobs.count = nb;
  trunks.computeBoundingSphere();
  blobs.computeBoundingSphere();
  group.add(trunks);
  group.add(blobs);
  return {
    group,
    update(dt) {
      treeClock.value += dt;
    },
    dispose: t.dispose,
  };
}

// ---------- Waypoint ----------

// The waypoint: a tall glowing beam over the target door (coloured by order type) and
// a big spinning pizza over the pick-up pad you're heading for. Both ignore fog so they
// can be seen across the city.
export function makeWaypoint() {
  const t = tracker();
  const NV = CONFIG.NAV;
  const group = new THREE.Group();
  group.name = 'waypoint';

  const beamGeo = t.add(new THREE.CylinderGeometry(NV.beamRadius, NV.beamRadius, NV.beamHeight, 24, 1, true));
  beamGeo.translate(0, NV.beamHeight / 2, 0);
  const uniforms = {
    uColour: { value: new THREE.Color(NV.beamColour) },
    uTime: { value: 0 },
    uFade: { value: 1 },
    uHeight: { value: NV.beamHeight },
  };
  const beamMat = t.add(new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying float vH;
      varying float vEdge;
      void main() {
        vH = position.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vEdge = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColour;
      uniform float uTime;
      uniform float uFade;
      uniform float uHeight;
      varying float vH;
      varying float vEdge;
      void main() {
        float k = vH / uHeight;
        float fall = 1.0 - smoothstep(0.0, 1.0, k);
        float bands = 0.75 + 0.25 * sin(vH * 0.35 - uTime * 5.0);
        float a = pow(vEdge, 1.6) * fall * bands * 0.75 * uFade;
        gl_FragColor = vec4(uColour * (0.8 + 0.6 * vEdge), a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  }));
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.frustumCulled = false;
  beam.renderOrder = 8;
  group.add(beam);

  // Pulsing ring on the floor round the beam.
  const ringGeo = t.add(new THREE.RingGeometry(NV.beamRadius * 0.85, NV.beamRadius * 1.15, 40));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = t.add(new THREE.MeshBasicMaterial({ color: NV.beamColour, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.06;
  ring.renderOrder = 8;
  group.add(ring);

  // A spinning pizza slice over pick-up pads (a sprite: always faces the camera).
  const iconTex = canvasTex(256, 256, (g) => {
    g.translate(128, 128);
    g.lineJoin = 'round';
    g.fillStyle = 'rgba(26,20,35,0.85)';
    g.beginPath();
    g.arc(0, 0, 122, 0, TAU);
    g.fill();
    g.fillStyle = '#FFC93C';
    g.beginPath();
    g.arc(0, 0, 108, 0, TAU);
    g.fill();
    // slice
    g.lineWidth = 12;
    g.strokeStyle = '#1A1423';
    g.fillStyle = '#FFD45E';
    g.beginPath();
    g.moveTo(0, 82);
    g.lineTo(-62, -52);
    g.quadraticCurveTo(0, -84, 62, -52);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#E9C46A';
    g.beginPath();
    g.moveTo(-62, -52);
    g.quadraticCurveTo(0, -84, 62, -52);
    g.quadraticCurveTo(0, -64, -62, -52);
    g.fill();
    g.fillStyle = '#E63946';
    for (const [x, y] of [[-18, -18], [20, -14], [0, 26]]) {
      g.beginPath();
      g.arc(x, y, 13, 0, TAU);
      g.fill();
    }
  }, t);
  const iconMat = t.add(new THREE.SpriteMaterial({ map: iconTex, fog: false, depthTest: false, transparent: true }));
  const icon = new THREE.Sprite(iconMat);
  icon.scale.setScalar(NV.padIconScale);
  icon.renderOrder = 9;
  group.add(icon);

  group.visible = false;
  let kind = null;
  let time = 0;
  const colour = new THREE.Color(NV.beamColour);
  const wp = {
    group,
    kind: null,
    x: 0, y: 0, z: 0,
    // kind: 'door' | 'pad' | null. colour: beam colour (doors).
    set(k, x, y, z, beamColour) {
      kind = k;
      this.kind = k;
      this.x = x;
      this.y = y;
      this.z = z;
      group.visible = !!k;
      if (!k) return;
      group.position.set(x, y, z);
      beam.visible = k === 'door';
      ring.visible = k === 'door';
      icon.visible = k === 'pad';
      icon.position.set(0, NV.padIconHeight, 0);
      colour.set(beamColour === undefined ? NV.beamColour : beamColour);
      uniforms.uColour.value.copy(colour);
      ringMat.color.copy(colour);
    },
    update(dt, camera) {
      if (!kind) return;
      time += dt;
      uniforms.uTime.value = time;
      // Fade the beam when the camera is right next to it, so it never fills the screen.
      const dx = camera.position.x - wp.x;
      const dz = camera.position.z - wp.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      uniforms.uFade.value = Math.min(1, Math.max(0.15, (d - NV.beamRadius) / 10));
      const p = (time * NV.beamPulseHz) % 1;
      ring.scale.setScalar(1 + p * 0.8);
      ringMat.opacity = 0.7 * (1 - p);
      iconMat.rotation = Math.sin(time * 2) * 0.25;
      icon.position.y = NV.padIconHeight + Math.sin(time * 1.6) * 0.4;
      // "Spin": squash the sprite's width like a coin turning.
      const s = Math.cos(time * 2.6);
      icon.scale.set(NV.padIconScale * Math.max(0.12, Math.abs(s)), NV.padIconScale, 1);
    },
    dispose: t.dispose,
  };
  return wp;
}

// ---------- Hot Slice HQ's giant spinning pizza (visible citywide) ----------

export function makePizzaSign(x, y, z, radius, spin) {
  const t = tracker();
  const group = new THREE.Group();
  group.name = 'giant pizza sign';
  group.position.set(x, y, z);
  const spinner = new THREE.Group();
  group.add(spinner);

  const face = canvasTex(512, 512, (g) => {
    g.translate(256, 256);
    // crust
    g.fillStyle = '#C98B5B';
    g.beginPath();
    g.arc(0, 0, 256, 0, TAU);
    g.fill();
    g.fillStyle = '#E9C46A';
    g.beginPath();
    g.arc(0, 0, 238, 0, TAU);
    g.fill();
    // sauce and cheese
    g.fillStyle = '#E63946';
    g.beginPath();
    g.arc(0, 0, 212, 0, TAU);
    g.fill();
    g.fillStyle = '#FFC93C';
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * TAU;
      const r = 196 + Math.sin(i * 2.7) * 10;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
    // pepperoni
    const pep = [[0, 0], [-100, -60], [90, -90], [110, 60], [-70, 100], [-140, 30], [30, 140], [40, -150], [-30, -110], [150, -10]];
    for (const [px, py] of pep) {
      g.fillStyle = '#B82A36';
      g.beginPath();
      g.arc(px, py, 30, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.beginPath();
      g.arc(px - 8, py - 8, 9, 0, TAU);
      g.fill();
    }
    // basil
    g.fillStyle = '#2A9D8F';
    for (const [px, py, a] of [[60, 20, 0.5], [-40, 50, 2], [-90, -130, 1], [130, 120, 2.5], [-160, -40, 0.2]]) {
      g.save();
      g.translate(px, py);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, 0, 22, 11, 0, 0, TAU);
      g.fill();
      g.restore();
    }
    // slice cuts
    g.strokeStyle = 'rgba(26,20,35,0.35)';
    g.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI + 0.2;
      g.beginPath();
      g.moveTo(Math.cos(a) * 212, Math.sin(a) * 212);
      g.lineTo(-Math.cos(a) * 212, -Math.sin(a) * 212);
      g.stroke();
    }
  }, t);
  const discGeo = t.add(new THREE.CylinderGeometry(radius, radius, 0.9, 48));
  discGeo.rotateX(Math.PI / 2);
  const side = t.add(new THREE.MeshToonMaterial({ color: 0xc98b5b, gradientMap: toonGradient(), fog: false }));
  const faceMat = t.add(new THREE.MeshToonMaterial({ map: face, gradientMap: toonGradient(), fog: false }));
  const disc = new THREE.Mesh(discGeo, [side, faceMat, faceMat]);
  disc.castShadow = true;
  spinner.add(disc);
  // Inverted-hull outline.
  const hull = new THREE.Mesh(discGeo, t.add(new THREE.MeshBasicMaterial({ color: C.outline, side: THREE.BackSide, fog: false })));
  hull.scale.set(1.04, 1.04, 1.25);
  spinner.add(hull);
  // A glowing rim so it reads at dusk too.
  const rimGeo = t.add(new THREE.TorusGeometry(radius * 1.06, 0.12, 6, 48));
  const rim = new THREE.Mesh(rimGeo, t.add(new THREE.MeshBasicMaterial({ color: 0xffe08a, fog: false })));
  spinner.add(rim);

  let time = 0;
  return {
    group,
    update(dt) {
      time += dt;
      spinner.rotation.y += spin * dt;
      spinner.position.y = Math.sin(time * 1.1) * 0.25;
    },
    dispose: t.dispose,
  };
}

// ---------- Rooftop billboards ----------

// Eight made-up adverts, drawn into one atlas; every billboard in the city is one quad
// in one merged mesh. list: [{ x, y, z, yaw, w, h, design (0-7) }]
const ADS = [
  { bg: '#E63946', fg: '#FFFFFF', accent: '#FFC93C', title: 'CRUST COLA', line: 'Fizz like nobody is watching' },
  { bg: '#6A4C93', fg: '#FFC93C', accent: '#FF9F68', title: 'PEPPERONI FM', line: '98.4 · all hits, no crusts' },
  { bg: '#FFC93C', fg: '#E63946', accent: '#1A1423', title: 'HOT SLICE', line: 'Hot pizza, fast feet' },
  { bg: '#6EC6FF', fg: '#1D3557', accent: '#FFFFFF', title: 'SPIN CITY', line: 'Laundry · we fold, you roll' },
  { bg: '#1D3557', fg: '#FFD1E8', accent: '#FF5FA2', title: 'NIGHT OWL', line: 'Diner · open late' },
  { bg: '#2A9D8F', fg: '#FFFFFF', accent: '#E9C46A', title: 'BASIL BANK', line: 'Grow your dough' },
  { bg: '#F4A261', fg: '#1A1423', accent: '#FFFFFF', title: 'MOZZA MOTORS', line: 'Cars that stretch' },
  { bg: '#1A1423', fg: '#FFC93C', accent: '#E63946', title: 'TOPPING SPEED', line: 'Run. Jump. Deliver.' },
];

export function makeBillboards(list) {
  const t = tracker();
  const size = 1024;
  const cw = 512, ch = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const font = (px) => "700 " + px + "px 'Fredoka', ui-rounded, system-ui, sans-serif";
  ADS.forEach((ad, i) => {
    const x = (i % 2) * cw, y = Math.floor(i / 2) * ch;
    g.save();
    g.translate(x, y);
    g.fillStyle = ad.bg;
    g.fillRect(0, 0, cw, ch);
    // A bold shape behind the words.
    g.fillStyle = ad.accent;
    g.globalAlpha = 0.85;
    g.beginPath();
    g.arc(cw - 70, ch / 2, 90, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
    // A pizza slice on the right.
    g.save();
    g.translate(cw - 70, ch / 2);
    g.rotate(0.35 * (i % 2 ? 1 : -1));
    g.fillStyle = '#FFD45E';
    g.strokeStyle = '#1A1423';
    g.lineWidth = 7;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(0, 55);
    g.lineTo(-42, -35);
    g.quadraticCurveTo(0, -56, 42, -35);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#E63946';
    for (const [px, py] of [[-12, -12], [12, -8], [0, 18]]) {
      g.beginPath();
      g.arc(px, py, 8, 0, TAU);
      g.fill();
    }
    g.restore();
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    let px = 82;
    g.font = font(px);
    while (g.measureText(ad.title).width > cw - 190 && px > 30) {
      px -= 4;
      g.font = font(px);
    }
    g.lineJoin = 'round';
    g.lineWidth = px / 7;
    g.strokeStyle = '#1A1423';
    g.strokeText(ad.title, 26, ch * 0.42);
    g.fillStyle = ad.fg;
    g.fillText(ad.title, 26, ch * 0.42);
    g.font = font(28);
    g.fillStyle = ad.fg;
    g.fillText(ad.line, 28, ch * 0.75);
    g.strokeStyle = '#1A1423';
    g.lineWidth = 10;
    g.strokeRect(5, 5, cw - 10, ch - 10);
    g.restore();
  });
  const tex = t.add(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const geos = [];
  for (const it of list) {
    const d = ((it.design % ADS.length) + ADS.length) % ADS.length;
    const cx = (d % 2) * cw, cy = Math.floor(d / 2) * ch;
    const q = new THREE.PlaneGeometry(it.w, it.h);
    const uv = q.attributes.uv;
    const u0 = cx / size, u1 = (cx + cw) / size;
    const v1 = 1 - cy / size, v0 = 1 - (cy + ch) / size;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) < 0.5 ? u0 : u1, uv.getY(k) < 0.5 ? v0 : v1);
    q.applyMatrix4(faceMatrix(_m4, it.x, it.y, it.z, it.yaw, 0, 0, 0, 1, 1, 1));
    geos.push(q);
  }
  if (geos.length === 0) geos.push(new THREE.PlaneGeometry(0.001, 0.001));
  const geo = t.add(mergeGeometries(geos));
  for (const q of geos) q.dispose();
  const mat = t.add(new THREE.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'billboards';
  mesh.matrixAutoUpdate = false;
  return { group: mesh, dispose: t.dispose };
}

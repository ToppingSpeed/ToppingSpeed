// Topping Speed: props (docs/ANIMATION_GUIDE.md, "Props").
// Each builder returns { group, update(dt, time, ctx) }. ctx can carry a speed
// (m/s) for vehicles, or a `kick` for things that bounce when landed on.
// Same toon style as the characters: rounded parts, outlines on small props only.

import * as THREE from '../../lib/three.module.js';
import { part, ball, cyl, ring, joint, buildPizzaBox, canvasTexture, toon, GRADIENT } from './build.js';
import { springBouncy, spring, clamp, TAU, rng } from './math.js';

const INK = 0x1b1420;

// ---------- Pizza box and the Big Order stack ----------

export function makePizzaBox() {
  const box = buildPizzaBox();
  const lid = spring();
  let timer = 1;
  return {
    group: box.group, box,
    update(dt, t, ctx = {}) {
      timer -= dt;
      if (ctx.demo && timer <= 0) { lid.v += 7; timer = 2.5; }   // viewer: a little flap now and then
      springBouncy(lid, 0, 5, 0.35, dt);
      if (lid.x < 0) { lid.x = 0; lid.v = -lid.v * 0.3; }
      box.lid.rotation.x = -lid.x;
    },
  };
}

// Three boxes, 0.065 m apart, each yawed a random ±2° and on its own spring (each slightly slower).
export function makeBoxStack(seed = 3) {
  const R = rng(seed);
  const group = new THREE.Group();
  group.name = 'boxStack';
  const boxes = [];
  for (let i = 0; i < 3; i++) {
    const holder = joint(group, 'stack' + i, 0, i * 0.065, 0);
    const b = buildPizzaBox();
    b.group.rotation.y = (R() * 2 - 1) * 2 * Math.PI / 180;
    holder.add(b.group);
    boxes.push({ holder, sx: spring(), sz: spring(), freq: 2.5 - i * 0.25 });
  }
  return {
    group,
    // ctx.accelX / accelZ: the carrier's acceleration (m/s²) in the stack's space.
    update(dt, t, ctx = {}) {
      let ax = ctx.accelX || 0, az = ctx.accelZ || 0;
      if (ctx.demo) { ax = 9 * Math.sin(TAU * 0.5 * t) * (Math.sin(TAU * 0.5 * t) > 0.7 ? 1 : 0); az = 6 * Math.sin(TAU * 0.33 * t + 1); }
      let lagX = 0, lagZ = 0;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        springBouncy(b.sx, clamp(-ax * 0.003 * (i + 1), -0.06, 0.06), b.freq, 0.35, dt);
        springBouncy(b.sz, clamp(-az * 0.003 * (i + 1), -0.06, 0.06), b.freq, 0.35, dt);
        lagX = b.sx.x;
        lagZ = b.sz.x;
        b.holder.position.set(lagX, i * 0.065, lagZ);
        b.holder.rotation.set(lagZ * 1.5, 0, -lagX * 1.5);
      }
    },
  };
}

// ---------- Vehicles ----------

const CAR_COLOURS = [0x6ec6ff, 0xe9c46a, 0x2a9d8f, 0xf4a261, 0xb392ac, 0xe63946];

function buildCar(body, opts = {}) {
  const group = new THREE.Group();
  group.name = opts.name || 'car';
  const chassis = joint(group, 'chassis', 0, 0, 0);
  const shell = joint(chassis, 'shell', 0, 0.62, 0);
  part(shell, 1.8, 0.6, 4.0, body, { r: 0.16, outline: false });
  part(shell, 1.6, 0.55, 2.0, body, { y: 0.55, z: -0.25, r: 0.14, outline: false });
  // windows
  const glass = 0x36506e;
  part(shell, 1.5, 0.42, 0.04, glass, { y: 0.56, z: 0.76, rx: -0.35, r: 0.02, outline: false });
  part(shell, 1.5, 0.40, 0.04, glass, { y: 0.56, z: -1.26, rx: 0.3, r: 0.02, outline: false });
  for (const s of [-1, 1]) part(shell, 0.04, 0.38, 1.7, glass, { x: s * 0.805, y: 0.56, z: -0.25, r: 0.02, outline: false });
  // lights and bumpers
  for (const s of [-1, 1]) {
    part(shell, 0.34, 0.14, 0.05, 0xfff4c2, { x: s * 0.6, y: 0.06, z: 2.0, r: 0.04, outline: false });
    part(shell, 0.30, 0.12, 0.05, 0xe63946, { x: s * 0.62, y: 0.08, z: -2.0, r: 0.04, outline: false });
  }
  part(shell, 1.84, 0.14, 0.18, 0x3d405b, { y: -0.22, z: 2.0, r: 0.06, outline: false });
  part(shell, 1.84, 0.14, 0.18, 0x3d405b, { y: -0.22, z: -2.0, r: 0.06, outline: false });
  // wheels: cylinders turned 90°, with hubs so the spin reads
  const wheels = [];
  for (const [x, z] of [[-0.86, 1.3], [0.86, 1.3], [-0.86, -1.3], [0.86, -1.3]]) {
    const w = joint(group, 'wheel', x, 0.32, z);
    cyl(w, 0.32, 0.32, 0.26, 0x22222a, { rz: Math.PI / 2, outline: false, segments: 20 });
    cyl(w, 0.17, 0.17, 0.27, 0xc0c4cc, { rz: Math.PI / 2, outline: false, segments: 10 });
    part(w, 0.28, 0.06, 0.30, 0x8a8f99, { r: 0.02, outline: false });
    wheels.push(w);
  }
  const bob = spring();
  const pitch = spring();
  let prevSpeed = 0;
  return {
    group, shell,
    update(dt, t, ctx = {}) {
      const speed = ctx.speed ?? (ctx.demo ? 8 + 6 * Math.sin(TAU * 0.15 * t) : 0);
      for (const w of wheels) w.rotation.x += (speed * dt) / 0.32;           // spin by distance / radius
      const accel = (speed - prevSpeed) / Math.max(dt, 1e-3);
      prevSpeed = speed;
      const road = 0.012 * Math.sin(t * speed * 1.7) + 0.008 * Math.sin(t * speed * 3.1 + 1);
      springBouncy(bob, road, 2.2, 0.35, dt);
      springBouncy(pitch, clamp(-accel * 0.004, -0.05, 0.05), 1.8, 0.4, dt);
      shell.position.y = 0.62 + bob.x;
      shell.rotation.x = pitch.x;
      if (opts.onUpdate) opts.onUpdate(dt, t);
    },
  };
}

export function makeCar(seed = 1) {
  return buildCar(CAR_COLOURS[seed % CAR_COLOURS.length]);
}

export function makePoliceCar() {
  let car = null;
  const lights = [];
  const onUpdate = (dt, t) => {
    const on = Math.floor(t * 8) % 2 === 0;                     // alternates red / blue at 4 Hz
    lights[0].material.color.setHex(on ? 0xff2a3a : 0x3a1010);
    lights[1].material.color.setHex(on ? 0x101a3a : 0x2a6aff);
  };
  car = buildCar(0xf1faee, { name: 'policeCar', onUpdate });
  const shell = car.shell;
  for (const s of [-1, 1]) part(shell, 0.02, 0.24, 2.6, 0x1d3557, { x: s * 0.905, y: 0.02, z: 0.1, r: 0.01, outline: false });
  part(shell, 1.0, 0.10, 0.3, 0x222222, { y: 0.88, z: -0.25, r: 0.04, outline: false });
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.26), new THREE.MeshBasicMaterial({ color: 0xff2a3a }));
    m.position.set(s * 0.25, 0.97, -0.25);
    shell.add(m);
    lights.push(m);
  }
  return car;
}

export function makeBMX() {
  const group = new THREE.Group();
  group.name = 'bmx';
  const frame = 0xe63946;
  const wheels = [];
  for (const z of [0.52, -0.52]) {
    const w = joint(group, 'wheel', 0, 0.32, z);
    ring(w, 0.29, 0.035, 0x222222, { ry: Math.PI / 2 });
    for (let i = 0; i < 4; i++) part(w, 0.015, 0.56, 0.015, 0xc0c4cc, { rx: (i * Math.PI) / 4, r: 0.005, outline: false });
    cyl(w, 0.04, 0.04, 0.08, 0x8a8f99, { rz: Math.PI / 2, outline: false });
    wheels.push(w);
  }
  // frame tubes
  const tube = (x0, y0, z0, x1, y1, z1, th = 0.045) => {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    const m = part(group, th, len, th, frame, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, r: th / 2 - 0.002 });
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
    return m;
  };
  tube(0, 0.32, -0.52, 0, 0.36, 0.0);        // chain stay
  tube(0, 0.36, 0.0, 0, 0.66, -0.12);        // seat tube
  tube(0, 0.66, -0.12, 0, 0.62, 0.36);       // top tube
  tube(0, 0.36, 0.0, 0, 0.58, 0.40);         // down tube
  tube(0, 0.32, 0.52, 0, 0.80, 0.38);        // fork
  tube(0, 0.66, -0.12, 0, 0.32, -0.52);      // seat stay
  part(group, 0.12, 0.05, 0.26, INK, { y: 0.74, z: -0.16, r: 0.02 });             // seat
  part(group, 0.04, 0.16, 0.04, 0x8a8f99, { y: 0.70, z: -0.14, r: 0.015, outline: false });
  part(group, 0.62, 0.04, 0.04, 0x8a8f99, { y: 0.86, z: 0.36, r: 0.015 });        // handlebars
  for (const s of [-1, 1]) part(group, 0.08, 0.05, 0.05, INK, { x: s * 0.31, y: 0.86, z: 0.36, r: 0.02 });
  // cranks and pedals
  const crank = joint(group, 'crank', 0, 0.36, 0.0);
  const pedals = [];
  for (const s of [-1, 1]) {
    part(crank, 0.03, 0.18, 0.03, 0x8a8f99, { x: s * 0.07, y: s * 0.09, r: 0.01, outline: false });
    const pedal = joint(crank, 'pedal', s * 0.13, s * 0.18, 0);
    part(pedal, 0.1, 0.025, 0.07, INK, { r: 0.01 });
    pedals.push(pedal);
  }
  cyl(crank, 0.07, 0.07, 0.04, 0x8a8f99, { rz: Math.PI / 2, outline: false });
  let phase = 0;
  return {
    group, crank, pedals,
    get phase() { return phase; },
    update(dt, t, ctx = {}) {
      const speed = ctx.speed ?? (ctx.demo ? 6 : 0);
      for (const w of wheels) w.rotation.x += (speed * dt) / 0.32;
      phase += (speed * dt) / 2.2;                // one crank turn every 2.2 m
      crank.rotation.x = phase * TAU;
      for (const p of pedals) p.rotation.x = -phase * TAU;      // pedals stay level
    },
  };
}

export function makeDrone() {
  const group = new THREE.Group();
  group.name = 'drone';
  const tilt = joint(group, 'tilt', 0, 1.6, 0);
  part(tilt, 0.4, 0.12, 0.4, 0x3d405b, { r: 0.05 });
  part(tilt, 0.16, 0.06, 0.06, 0x4cc9f0, { y: -0.02, z: 0.2, r: 0.02, outline: false });
  const rotors = [];
  for (const [x, z] of [[0.32, 0.32], [-0.32, 0.32], [0.32, -0.32], [-0.32, -0.32]]) {
    part(tilt, 0.06, 0.04, Math.hypot(x, z) * 1.1, 0x3d405b, { x: x / 2, z: z / 2, ry: Math.atan2(x, z), r: 0.015, outline: false });
    const r = joint(tilt, 'rotor', x, 0.07, z);
    cyl(r, 0.03, 0.03, 0.05, INK, { y: -0.02, outline: false });
    part(r, 0.34, 0.01, 0.05, 0xd8dde6, { r: 0.004, outline: false });
    part(r, 0.05, 0.01, 0.34, 0xd8dde6, { r: 0.004, outline: false });
    rotors.push(r);
  }
  const tx = spring(), tz = spring(), bob = spring();
  return {
    group,
    update(dt, t, ctx = {}) {
      for (let i = 0; i < rotors.length; i++) rotors[i].rotation.y += (i % 2 ? -1 : 1) * 60 * dt;   // fast
      const vx = ctx.vx ?? (ctx.demo ? 3 * Math.sin(TAU * 0.2 * t) : 0);
      const vz = ctx.vz ?? (ctx.demo ? 2 * Math.cos(TAU * 0.13 * t) : 0);
      springBouncy(tz, clamp(vz * 0.06, -0.35, 0.35), 1.6, 0.6, dt);       // tilts towards travel
      springBouncy(tx, clamp(vx * 0.06, -0.35, 0.35), 1.6, 0.6, dt);
      springBouncy(bob, 0.04 * Math.sin(TAU * 0.7 * t), 2, 0.5, dt);
      tilt.rotation.set(tz.x, 0, -tx.x);
      tilt.position.y = 1.6 + bob.x;
    },
  };
}

// ---------- City furniture ----------

let treeMat = null;
const treeTime = { value: 0 };
function swayMaterial(hex) {
  // Gentle sway in the vertex shader: higher vertices move more.
  const m = new THREE.MeshToonMaterial({ color: hex, gradientMap: GRADIENT });   // faceted: flat normals on the geometry
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = treeTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 tsWorld = modelMatrix * vec4(transformed, 1.0);
        float tsH = max(tsWorld.y - 1.0, 0.0);
        float tsS = sin(uTime * 1.3 + tsWorld.x * 0.4 + tsWorld.z * 0.3) * 0.5 + sin(uTime * 2.1 + tsWorld.z) * 0.25;
        transformed.x += tsS * 0.012 * tsH * tsH;
        transformed.z += tsS * 0.008 * tsH * tsH;`);
  };
  m.customProgramCacheKey = () => 'ts-sway';
  return m;
}

export function makeTree(seed = 2) {
  const R = rng(seed);
  const group = new THREE.Group();
  group.name = 'tree';
  if (!treeMat) treeMat = [swayMaterial(0x2a9d8f), swayMaterial(0x3fae7a), swayMaterial(0x248277)];
  cyl(group, 0.14, 0.2, 2.2, 0x7f5539, { y: 1.1, segments: 8 });
  const geo = new THREE.IcosahedronGeometry(1, 0);
  geo.computeVertexNormals();   // non-indexed: one normal per face, so the canopy is faceted
  const n = 2 + Math.floor(R() * 2);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, treeMat[i % 3]);
    const s = 1.0 + R() * 0.5 - i * 0.15;
    m.scale.set(s, s * 0.85, s);
    m.position.set((R() - 0.5) * 0.7, 2.5 + i * 0.75, (R() - 0.5) * 0.7);
    m.rotation.set(R() * 3, R() * 3, R() * 3);
    m.castShadow = true;
    group.add(m);
  }
  return { group, update(dt, t) { treeTime.value = t; } };   // one shared wind clock
}

export function makeDumpster() {
  const group = new THREE.Group();
  group.name = 'dumpster';
  const green = 0x2a6f4f;
  part(group, 1.8, 1.1, 1.1, green, { y: 0.6, r: 0.06, outline: false });
  part(group, 1.86, 0.08, 1.16, 0x245c42, { y: 0.98, r: 0.03, outline: false });
  for (const x of [-0.7, 0.7]) for (const z of [-0.45, 0.45]) cyl(group, 0.07, 0.07, 0.08, INK, { x, y: 0.06, z, rz: Math.PI / 2, outline: false });
  const lid = joint(group, 'lid', 0, 1.15, -0.55);
  part(lid, 1.84, 0.06, 1.12, 0x1f4d37, { z: 0.56, r: 0.02, outline: false });
  part(lid, 0.5, 0.05, 0.05, 0x8a8f99, { y: 0.04, z: 1.08, r: 0.02, outline: false });
  const s = spring();
  let timer = 0.5;
  return {
    group, lid,
    pop() { s.v += 9; },                       // a player hides inside: the lid pops open
    update(dt, t, ctx = {}) {
      timer -= dt;
      if (ctx.demo && timer <= 0) { s.v += 9; timer = 3; }
      springBouncy(s, 0, 3.2, 0.3, dt);
      if (s.x < 0) { s.x = 0; s.v = -s.v * 0.35; }
      lid.rotation.x = -Math.min(1.9, s.x);
    },
  };
}

export function makeAwning() {
  const group = new THREE.Group();
  group.name = 'awning';
  const tex = canvasTexture('awning', [128, 16], (g) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#F4F1E8' : '#E63946';
      g.fillRect(i * 16, 0, 16, 16);
    }
  });
  // A curved strip: a slice of a cylinder.
  const geo = new THREE.CylinderGeometry(1.2, 1.2, 3.0, 24, 1, true, -Math.PI * 0.08, Math.PI * 0.5);
  geo.rotateZ(Math.PI / 2);
  const mat = new THREE.MeshToonMaterial({ map: tex, gradientMap: GRADIENT, side: THREE.DoubleSide });
  const flex = joint(group, 'flex', 0, 2.4, 0);
  const strip = new THREE.Mesh(geo, mat);
  strip.position.set(0, -1.2, 0.0);
  strip.castShadow = true;
  flex.add(strip);
  for (const s of [-1, 1]) part(group, 0.05, 0.05, 1.3, 0x3d405b, { x: s * 1.45, y: 2.05, z: 0.55, rx: 0.35, r: 0.02, outline: false });
  const sp = spring();
  let timer = 1;
  return {
    group,
    kick(v = 1) { sp.v -= 4 * v; },            // landed on: squashes down and bounces back
    update(dt, t, ctx = {}) {
      timer -= dt;
      if (ctx.demo && timer <= 0) { sp.v -= 4; timer = 2.2; }
      springBouncy(sp, 0, 3, 0.25, dt);
      flex.scale.y = 1 + sp.x * 0.5;
      flex.rotation.x = sp.x * 0.25;
    },
  };
}

export function makeTrampoline() {
  const group = new THREE.Group();
  group.name = 'trampoline';
  ring(group, 1.0, 0.07, 0x2a9d8f, { y: 0.55, rx: Math.PI / 2 });
  const matJ = joint(group, 'mat', 0, 0.55, 0);
  cyl(matJ, 0.94, 0.94, 0.02, INK, { outline: false, segments: 28 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    part(group, 0.05, 0.55, 0.05, 0x3d405b, { x: Math.cos(a) * 0.98, y: 0.275, z: Math.sin(a) * 0.98, r: 0.02, outline: false });
  }
  const sp = spring();
  let timer = 0.8;
  return {
    group,
    kick(v = 1) { sp.v -= 5 * v; },            // the mat dips 0.25 m and springs back
    update(dt, t, ctx = {}) {
      timer -= dt;
      if (ctx.demo && timer <= 0) { sp.v -= 5; timer = 1.8; }
      springBouncy(sp, 0, 3, 0.25, dt);
      matJ.position.y = 0.55 + clamp(sp.x, -0.25, 0.1);
      matJ.scale.set(1 - sp.x * 0.05, 1, 1 - sp.x * 0.05);
    },
  };
}

// The model viewer's prop list.
export const PROPS = [
  { id: 'pizzaBox', name: 'Pizza box', make: makePizzaBox, scale: 3 },
  { id: 'boxStack', name: 'Box stack (Big Order)', make: makeBoxStack, scale: 3 },
  { id: 'car', name: 'Car', make: () => makeCar(0), scale: 0.45 },
  { id: 'policeCar', name: 'Police car', make: makePoliceCar, scale: 0.45 },
  { id: 'bmx', name: 'BMX', make: makeBMX, scale: 1.3 },
  { id: 'drone', name: 'Drone', make: makeDrone, scale: 1.5 },
  { id: 'tree', name: 'Tree', make: makeTree, scale: 0.4 },
  { id: 'dumpster', name: 'Dumpster', make: makeDumpster, scale: 0.8 },
  { id: 'awning', name: 'Awning', make: makeAwning, scale: 0.6 },
  { id: 'trampoline', name: 'Trampoline', make: makeTrampoline, scale: 0.9 },
];

export { toon };

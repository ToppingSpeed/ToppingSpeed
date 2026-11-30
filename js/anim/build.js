// Topping Speed: characters and props from code (docs/ANIMATION_GUIDE.md,
// "Building good-looking characters and props from code").
// Chunky rounded parts, 3-step toon shading, dark outlines and expressive faces.
// Every limb is a Group at its joint with the mesh hanging off it, so every bend
// happens at a real joint. Geometries and materials are cached and shared.

import * as THREE from '../../lib/three.module.js';
import { RoundedBoxGeometry } from '../../lib/addons/geometries/RoundedBoxGeometry.js';
import { Face } from './face.js';

export const OUTLINE_COLOUR = 0x1b1420;
export const OUTLINE_WIDTH = 0.018;

const geoCache = new Map();
const matCache = new Map();
const texCache = new Map();

export const GRADIENT = (() => {
  const t = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

// Inverted hull pushed out along the normals in the vertex shader, so the line is
// 0.018 m thick everywhere, round corners included.
export const OUTLINE = (() => {
  const m = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOUR, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uOutline = { value: OUTLINE_WIDTH };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uOutline;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * uOutline;');
  };
  m.customProgramCacheKey = () => 'ts-outline-extrude';
  return m;
})();
// Hard-edged shapes (cylinders, cones) use a scaled hull instead: pushing split
// normals apart would crack the outline at the rims.
export const OUTLINE_SCALED = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOUR, side: THREE.BackSide });

export function toon(hex, map) {
  const key = map ? hex + '|' + map.uuid : hex;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshToonMaterial({ color: hex, gradientMap: GRADIENT, map: map || null }));
  }
  return matCache.get(key);
}

function cachedGeo(key, make) {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}
const k4 = (v) => (Math.round(v * 10000) / 10000).toString();

export function joint(parent, name, x = 0, y = 0, z = 0, order = 'YXZ') {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  g.rotation.order = order;
  parent.add(g);
  return g;
}

function place(mesh, o) {
  mesh.position.set(o.x || 0, o.y || 0, o.z || 0);
  if (o.rx || o.ry || o.rz) mesh.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
  mesh.castShadow = o.shadow !== false;
  if (o.name) mesh.name = o.name;
  if (o.list) o.list.push({ mesh, name: o.name || 'part' });
}

function addOutline(mesh, geo, scaled) {
  const ol = new THREE.Mesh(geo, scaled ? OUTLINE_SCALED : OUTLINE);
  ol.castShadow = false;
  ol.userData.outline = true;
  mesh.add(ol);
  return ol;
}

// Rounded box part. o: { x, y, z, rx, ry, rz, r (corner radius), outline, mat, map, name, list }
export function part(parent, w, h, d, hex, o = {}) {
  const r = Math.min(o.r ?? 0.05, w / 2, h / 2, d / 2);
  const geo = cachedGeo('rb|' + k4(w) + '|' + k4(h) + '|' + k4(d) + '|' + k4(r), () => new RoundedBoxGeometry(w, h, d, 2, r));
  const mesh = new THREE.Mesh(geo, o.mat || toon(hex, o.map));
  place(mesh, o);
  if (o.outline !== false) addOutline(mesh, geo, false);
  parent.add(mesh);
  return mesh;
}

// Ellipsoid (a sphere scaled per axis).
export function ball(parent, rx, ry, rz, hex, o = {}) {
  const geo = cachedGeo('sphere', () => new THREE.SphereGeometry(1, 18, 12));
  const mesh = new THREE.Mesh(geo, o.mat || toon(hex, o.map));
  place(mesh, o);
  mesh.scale.set(rx, ry, rz);
  if (o.outline !== false) {
    const ol = addOutline(mesh, geo, true);
    ol.scale.set((rx + OUTLINE_WIDTH) / rx, (ry + OUTLINE_WIDTH) / ry, (rz + OUTLINE_WIDTH) / rz);
  }
  parent.add(mesh);
  return mesh;
}

// Cylinder or cone along Y (rTop, rBottom, height).
export function cyl(parent, rTop, rBottom, h, hex, o = {}) {
  const seg = o.segments || 16;
  const geo = cachedGeo('cyl|' + k4(rTop) + '|' + k4(rBottom) + '|' + k4(h) + '|' + seg,
    () => new THREE.CylinderGeometry(rTop, rBottom, h, seg));
  const mesh = new THREE.Mesh(geo, o.mat || toon(hex, o.map));
  place(mesh, o);
  if (o.outline !== false) {
    const ol = addOutline(mesh, geo, true);
    const rr = Math.max(rTop, rBottom, 0.01);
    ol.scale.set((rr + OUTLINE_WIDTH) / rr, (h + 2 * OUTLINE_WIDTH) / h, (rr + OUTLINE_WIDTH) / rr);
  }
  parent.add(mesh);
  return mesh;
}

// Ring (glasses, wheels, chains) around its local Z axis.
export function ring(parent, radius, tube, hex, o = {}) {
  const geo = cachedGeo('torus|' + k4(radius) + '|' + k4(tube) + '|' + (o.arc || 0),
    () => new THREE.TorusGeometry(radius, tube, 8, 24, o.arc || Math.PI * 2));
  const mesh = new THREE.Mesh(geo, o.mat || toon(hex, o.map));
  place(mesh, o);
  if (o.outline !== false) addOutline(mesh, geo, false);
  parent.add(mesh);
  return mesh;
}

// Flat decal 0.002 m in front of a surface, facing +Z (rotate it for other faces).
export function decal(parent, w, h, texture, o = {}) {
  const geo = cachedGeo('plane|' + k4(w) + '|' + k4(h), () => new THREE.PlaneGeometry(w, h));
  const key = 'decal|' + texture.uuid;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshToonMaterial({
      map: texture, gradientMap: GRADIENT, alphaTest: 0.5, alphaToCoverage: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
  }
  const mesh = new THREE.Mesh(geo, matCache.get(key));
  mesh.position.set(o.x || 0, o.y || 0, o.z || 0);
  mesh.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
  mesh.userData.decal = true;
  parent.add(mesh);
  return mesh;
}

// ---------- Canvas textures (cached) ----------

export function canvasTexture(key, size, draw, opts = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = size[0];
  c.height = size[1];
  draw(c.getContext('2d'), c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  if (opts.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  texCache.set(key, t);
  return t;
}

// The Topping Speed badge: a cheesy slice on a red disc.
export function pizzaLogo() {
  return canvasTexture('pizzaLogo', [256, 256], (g) => {
    g.clearRect(0, 0, 256, 256);
    g.lineJoin = 'round';
    g.fillStyle = '#1B1420';
    g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#E63946';
    g.beginPath(); g.arc(128, 128, 106, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#FFF4E0';
    g.beginPath(); g.arc(128, 128, 88, 0, Math.PI * 2); g.fill();
    // slice
    g.lineWidth = 9;
    g.strokeStyle = '#1B1420';
    g.fillStyle = '#FFC93C';
    g.beginPath(); g.moveTo(70, 82); g.lineTo(186, 82); g.lineTo(128, 206); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#E9A84A';
    g.beginPath(); g.moveTo(62, 64); g.quadraticCurveTo(128, 46, 194, 64); g.lineTo(190, 88); g.quadraticCurveTo(128, 72, 66, 88); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#E63946';
    for (const [x, y, r] of [[106, 106, 12], [150, 110, 11], [128, 148, 10]]) {
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.lineWidth = 4; g.stroke();
    }
  });
}

// ---------- Characters ----------

// look: colours and build. Builds (multipliers): slim = limb 0.85, width 0.9; stocky =
// width 1.15, height 0.95; kid = height 0.75, head 1.1. Height scales joint offsets
// and part heights, never the whole character, so nothing is ever skewed.
export const BUILDS = {
  normal: {},
  slim: { limb: 0.85, width: 0.9 },
  stocky: { width: 1.15, height: 0.95, limb: 1.08 },
  kid: { height: 0.75, head: 1.1, limb: 0.9 },
};

export function buildCharacter(look = {}) {
  const L = Object.assign({
    skin: 0xf2c79e, shirt: 0xe63946, pants: 0x2b2d42, shoes: 0x1d1d1d,
    width: 1, height: 1, limb: 1, head: 1, chest: 1,
    cap: null, hair: null, face: {}, box: false, logo: false, extras: null,
  }, BUILDS[look.build] || {}, look);
  const sleeve = L.sleeve ?? L.shirt;
  const forearm = L.forearm ?? L.skin;
  const hands = L.hands ?? L.skin;
  const thighC = L.thigh ?? L.pants;
  const shinC = L.shin ?? L.pants;
  const H = L.height, W = L.width, T = L.limb, C = L.chest;
  const D = 1 + (W - 1) * 0.7;            // torso depth follows width a little
  const HT = Math.max(T, 0.95);           // hands and feet stay big: they read better

  const r = { look: L, parts: [], danglers: [] };
  const list = r.parts;
  r.dims = {
    H, W, T,
    hipsRestY: 0.72 * H,
    flipY: 0.9 * H,
    thighLen: 0.33 * H, shinLen: 0.31 * H, ankleH: 0.06 * H, hipJointY: -0.02 * H,
    hipX: 0.12 * W,
    upperArm: 0.28 * H, foreArm: 0.26 * H, handLen: 0.11 * H,
    shoulderX: 0.25 * W * C + 0.075 * T + 0.005, shoulderY: 0.18 * H,
    chestFront: 0.145 * D,
    headTop: (0.72 + 0.08 + 0.30 + 0.22 + 0.04) * H + 0.42 * L.head,
  };
  r.hipsRestY = r.dims.hipsRestY;

  r.character = new THREE.Group();
  r.character.name = L.name || 'character';
  r.squash = joint(r.character, 'squash');
  r.flip = joint(r.squash, 'flip', 0, r.dims.flipY, 0);
  r.body = joint(r.flip, 'body', 0, -r.dims.flipY, 0);
  r.hips = joint(r.body, 'hips', 0, r.hipsRestY, 0);
  part(r.hips, 0.40 * W, 0.18 * H, 0.26 * D, L.pelvis ?? L.pants, { y: 0.02 * H, name: 'pelvis', list });
  r.spine = joint(r.hips, 'spine', 0, 0.08 * H, 0);
  part(r.spine, 0.44 * W, 0.30 * H, 0.27 * D, L.belly ?? L.shirt, { y: 0.15 * H, r: 0.06, name: 'belly', list, map: L.shirtMap });
  r.chest = joint(r.spine, 'chest', 0, 0.30 * H, 0);
  part(r.chest, 0.50 * W * C, 0.26 * H, 0.29 * D, L.shirt, { y: 0.10 * H, r: 0.07, name: 'chest', list, map: L.shirtMap });
  r.neck = joint(r.chest, 'neck', 0, 0.22 * H, 0);
  part(r.neck, 0.12, 0.10 * H + 0.02, 0.12, L.skin, { y: 0.05 * H, r: 0.03, outline: false });
  r.head = joint(r.neck, 'head', 0, 0.04 * H, 0);
  r.head.scale.setScalar(L.head);
  part(r.head, 0.42, 0.42, 0.40, L.skin, { y: 0.21, r: 0.09, name: 'head', list });

  r.face = new Face(Object.assign({ skin: L.skin }, L.face));
  r.head.add(r.face.mesh);

  if (L.logo) decal(r.chest, 0.17, 0.17, pizzaLogo(), { y: 0.105 * H, z: r.dims.chestFront + 0.003 });

  if (L.cap != null) {
    if (L.hair != null) {   // hair peeking out under the cap at the back and sides
      part(r.head, 0.43, 0.13, 0.12, L.hair, { y: 0.31, z: -0.15, r: 0.05 });
    }
    part(r.head, 0.44, 0.13, 0.42, L.cap, { y: 0.42, r: 0.06, name: 'cap', list });
    part(r.head, 0.07, 0.035, 0.07, L.capButton ?? L.cap, { y: 0.49, r: 0.015 });
    r.capBrim = joint(r.head, 'capBrim', 0, 0.38, 0.20);
    part(r.capBrim, 0.30, 0.03, 0.18, L.brim ?? L.cap, { z: 0.08, r: 0.015 });
    r.danglers.push({ node: r.capBrim, kind: 'brim', s: { x: 0, v: 0 } });
  }

  const sx = r.dims.shoulderX;
  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R';
    // Shoulders spread sideways first, then swing forward (Euler 'XZY'), so "out" means
    // away from the body even with the arm overhead. Thighs use the guide's 'ZXY'.
    const sh = r['shoulder' + k] = joint(r.chest, 'shoulder' + k, sx * s, 0.18 * H, 0, 'XZY');
    part(sh, 0.15 * T, 0.30 * H, 0.15 * T, sleeve, { y: -0.13 * H, r: 0.05 * T, name: 'upperArm' + k, list, map: L.sleeve == null ? L.shirtMap : undefined });
    const el = r['elbow' + k] = joint(sh, 'elbow' + k, 0, -0.28 * H, 0);
    part(el, 0.14 * T, 0.28 * H, 0.14 * T, forearm, { y: -0.12 * H, r: 0.05 * T, name: 'forearm' + k, list });
    const wr = r['wrist' + k] = joint(el, 'wrist' + k, 0, -0.26 * H, 0);
    part(wr, 0.13 * HT, 0.12 * H, 0.13 * HT, hands, { y: -0.05 * H, r: 0.04, name: 'hand' + k, list });
    const th = r['thigh' + k] = joint(r.hips, 'thigh' + k, r.dims.hipX * s, -0.02 * H, 0, 'ZXY');
    part(th, 0.19 * T, 0.35 * H, 0.19 * T, thighC, { y: -0.155 * H, r: 0.06 * T, name: 'thigh' + k, list });
    const kn = r['knee' + k] = joint(th, 'knee' + k, 0, -0.33 * H, 0);
    part(kn, 0.17 * T, 0.33 * H, 0.17 * T, shinC, { y: -0.145 * H, r: 0.05 * T, name: 'shin' + k, list });
    const an = r['ankle' + k] = joint(kn, 'ankle' + k, 0, -0.31 * H, 0);
    const foot = part(an, 0.17 * HT, 0.08 * H, 0.27, L.shoes, { y: -0.02 * H, z: 0.05, r: 0.03, name: 'foot' + k, list });
    if (L.soles != null) part(foot, 0.172 * HT, 0.022, 0.272, L.soles, { y: -0.04 * H + 0.012, r: 0.01, outline: false });
  }

  r.boxAnchor = joint(r.chest, 'boxAnchor', 0, 0.02 * H, 0.36);
  if (L.box) {
    r.box = buildPizzaBox();
    r.boxAnchor.add(r.box.group);
    list.push({ mesh: r.box.group, name: 'box' });
  }

  if (L.extras) L.extras(r, L);

  r.character.traverse((o) => {
    if (o.isMesh && o.userData.outline) o.castShadow = false;
  });
  return r;
}

// ---------- Props used by every character ----------

// Pizza box: white tray with a lid hinged at the back edge and the logo on top.
// Origin = the box centre. The lid opens towards +Z (away from the carrier).
export function buildPizzaBox() {
  const group = new THREE.Group();
  group.name = 'pizzaBox';
  const box = { group };
  part(group, 0.42, 0.03, 0.42, 0xf4f1e8, { y: -0.008, r: 0.012, name: 'boxBase' });
  box.lid = joint(group, 'lid', 0, 0.007, -0.21);
  const lid = part(box.lid, 0.425, 0.017, 0.425, 0xf4f1e8, { y: 0.0085, z: 0.2125, r: 0.008, name: 'boxLid' });
  decal(lid, 0.26, 0.26, pizzaLogo(), { y: 0.0095, rx: -Math.PI / 2 });
  // red band round the front of the tray
  part(group, 0.426, 0.012, 0.03, 0xe63946, { y: -0.004, z: 0.199, r: 0.005, outline: false });
  return box;
}

let blobTex = null;
let blobGeo = null;
// Soft dark circle on the ground: shrinks and fades with height so jumps read even
// without real shadows. Scale 1.0 at 0 m to 0.5 at 6 m; opacity 0.35 to 0.15.
export function makeBlobShadow(radius = 0.5) {
  if (!blobTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(27,20,32,1)');
    grad.addColorStop(0.55, 'rgba(27,20,32,0.85)');
    grad.addColorStop(1, 'rgba(27,20,32,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    blobTex = new THREE.CanvasTexture(c);
    blobTex.colorSpace = THREE.SRGBColorSpace;
    blobGeo = new THREE.PlaneGeometry(1, 1);
    blobGeo.rotateX(-Math.PI / 2);
  }
  const m = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({
    map: blobTex, transparent: true, depthWrite: false, opacity: 0.35,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  m.name = 'blobShadow';
  m.renderOrder = 2;
  m.userData.radius = radius;
  m.scale.setScalar(radius * 2);
  return m;
}

export function placeBlobShadow(blob, x, groundY, z, heightAbove) {
  const t = Math.min(1, Math.max(0, heightAbove / 6));
  const s = blob.userData.radius * 2 * (1 - 0.5 * t);
  blob.position.set(x, groundY + 0.01, z);
  blob.scale.set(s, 1, s);
  blob.material.opacity = 0.35 - 0.2 * t;
}

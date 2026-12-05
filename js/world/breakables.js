// Topping Speed: breakables (Phase 5). Crates, trash cans, fruit stands and traffic
// cones from the city kit's list (kit.breakable). Run, dash, slide or roll into one
// fast enough, or hit it with the thrown pizza, and it smashes into pooled debris:
// +5 style and +5 police heat (main.js hands the smash to scoring and the police).
// Walk into one slowly and it just stops you. Thieves and cops barge through them
// (no credit). Each comes back after CONFIG.BREAKABLES.respawnTime once you're away.
//
// One InstancedMesh per kind (4 draw calls for the whole city) and one for the debris.
// The records double as pizza targets: { x, y, z, radius, hit(), lastThrowId }.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { mergeGeometries } from '../../lib/addons/utils/BufferGeometryUtils.js';
import { toonMaterial } from './materials.js';
import { PSTATE } from '../player/player.js';

const BR = CONFIG.BREAKABLES;
const KINDS = ['crate', 'trashCan', 'fruitStand', 'cone'];
const HASH = 8;   // m, spatial hash cell

// A part with a flat vertex colour.
function coloured(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function boxAt(w, h, d, x, y, z, hex) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return coloured(g, hex);
}

function cylAt(rt, rb, h, x, y, z, hex, seg) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg || 10, 1);
  g.translate(x, y, z);
  return coloured(g, hex);
}

function ballAt(r, x, y, z, hex) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.translate(x, y, z);
  return coloured(g, hex);
}

// Each kind's model, base at y = 0, front facing +Z.
function kindGeometry(kind) {
  const K = BR.kinds[kind];
  const parts = [];
  switch (kind) {
    case 'crate': {
      const s = K.w;
      parts.push(boxAt(s, s, s, 0, s / 2, 0, K.colour));
      for (const y of [0.16, s - 0.16]) parts.push(boxAt(s + 0.03, 0.1, s + 0.03, 0, y, 0, 0x7d5431));
      parts.push(boxAt(0.1, s - 0.3, s + 0.03, 0, s / 2, 0, 0x7d5431));
      break;
    }
    case 'trashCan':
      parts.push(cylAt(0.27, 0.24, K.h - 0.08, 0, (K.h - 0.08) / 2, 0, K.colour, 12));
      parts.push(cylAt(0.3, 0.3, 0.08, 0, K.h - 0.04, 0, 0x5c6370, 12));
      parts.push(boxAt(0.16, 0.05, 0.05, 0, K.h + 0.02, 0, 0x3d405b));
      for (const y of [0.25, 0.6]) parts.push(cylAt(0.275, 0.265, 0.04, 0, y, 0, 0x6b7280, 12));
      break;
    case 'fruitStand': {
      const w = K.w;
      parts.push(boxAt(w, 0.1, 0.8, 0, 0.72, 0, K.colour));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(boxAt(0.08, 0.68, 0.08, sx * (w / 2 - 0.08), 0.34, sz * 0.32, 0x5c3a24));
      const fruit = [0xf4a261, 0xe63946, 0x84a59d, 0xffc93c];
      for (let k = 0; k < 2; k++) {
        const cx = (k - 0.5) * (w / 2);
        parts.push(boxAt(w / 2 - 0.1, 0.18, 0.62, cx, 0.86, 0, 0xc49a6c));
        for (let i = 0; i < 6; i++) {
          parts.push(ballAt(0.09, cx - 0.22 + (i % 3) * 0.22, 1.0, -0.14 + Math.floor(i / 3) * 0.28, fruit[(k * 2 + i) % 4]));
        }
      }
      // A little striped canopy on two poles.
      for (const sx of [-1, 1]) parts.push(boxAt(0.05, 0.9, 0.05, sx * (w / 2 - 0.05), 1.2, -0.35, 0x5c3a24));
      parts.push(boxAt(w + 0.1, 0.06, 0.7, 0, 1.66, -0.1, 0xe63946));
      break;
    }
    default: {   // cone
      const c = new THREE.ConeGeometry(0.22, 0.7, 10, 1);
      c.translate(0, 0.35, 0);
      parts.push(coloured(c, K.colour));
      parts.push(cylAt(0.17, 0.19, 0.1, 0, 0.3, 0, 0xf4f1e8, 10));
      parts.push(boxAt(0.54, 0.05, 0.54, 0, 0.025, 0, K.colour));
      break;
    }
  }
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return g;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export class Breakables {
  // specs: [{ kind, x, y, z, yaw }] from the city kit.
  constructor(scene, specs) {
    this.scene = scene;
    this.records = [];
    this.hash = new Map();
    this.meshes = {};
    this.material = toonMaterial(0xffffff, { vertexColors: true });
    this.dirty = new Set();
    this.found = new Array(16).fill(null);
    this.onSmash = null;   // (record, byPlayer, how) => void
    this.smashed = 0;

    const counts = {};
    for (const s of specs || []) counts[s.kind] = (counts[s.kind] || 0) + 1;
    for (const kind of KINDS) {
      if (!counts[kind]) continue;
      const mesh = new THREE.InstancedMesh(kindGeometry(kind), this.material, counts[kind]);
      mesh.name = 'breakables: ' + kind;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.count = 0;
      scene.add(mesh);
      this.meshes[kind] = mesh;
    }
    for (const s of specs || []) {
      const K = BR.kinds[s.kind];
      const mesh = this.meshes[s.kind];
      const rec = {
        kind: s.kind, x: s.x, y: s.y + K.h / 2, z: s.z, baseY: s.y, yaw: s.yaw || 0, h: K.h,
        radius: K.radius, broken: false, timer: 0, index: mesh.count++, lastThrowId: -1,
        name: s.kind,
        breakable: true,
        hit: null,
      };
      rec.hit = () => this.smash(rec, true, 'throw');
      this.records.push(rec);
      const key = this.key(Math.floor(s.x / HASH), Math.floor(s.z / HASH));
      let list = this.hash.get(key);
      if (!list) {
        list = [];
        this.hash.set(key, list);
      }
      list.push(rec);
      this.writeMatrix(rec);
    }
    for (const kind of KINDS) {
      const m = this.meshes[kind];
      if (m) {
        m.instanceMatrix.needsUpdate = true;
        m.computeBoundingSphere();
      }
    }
    // The targets list the pizza checks (only intact ones react).
    this.targets = this.records;

    // Debris: small chunks in each piece's colour.
    const dg = new THREE.BoxGeometry(0.16, 0.12, 0.16);
    this.debris = new THREE.InstancedMesh(dg, toonMaterial(0xffffff), BR.debrisPieces);
    this.debris.name = 'debris';
    this.debris.frustumCulled = false;
    this.debris.count = BR.debrisPieces;
    this.pieces = [];
    for (let i = 0; i < BR.debrisPieces; i++) {
      this.pieces.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0, life: 0, floor: 0 });
      _m.makeScale(0, 0, 0);
      this.debris.setMatrixAt(i, _m);
      this.debris.setColorAt(i, _c.setHex(0xffffff));
    }
    this.nextPiece = 0;
    this.debrisLive = 0;
    scene.add(this.debris);
  }

  key(ix, iz) {
    return (ix + 1000) * 4096 + (iz + 1000);
  }

  writeMatrix(rec) {
    const mesh = this.meshes[rec.kind];
    if (rec.broken) _m.makeScale(0, 0, 0);
    else {
      _q.setFromAxisAngle(UP, -rec.yaw);
      _p.set(rec.x, rec.baseY, rec.z);
      _s.set(1, 1, 1);
      _m.compose(_p, _q, _s);
    }
    mesh.setMatrixAt(rec.index, _m);
    this.dirty.add(mesh);
  }

  // Collects every intact breakable within r of (x, z) into this.found; returns how many.
  near(x, z, r) {
    const out = this.found;
    let n = 0;
    const ix0 = Math.floor((x - r - 1) / HASH);
    const ix1 = Math.floor((x + r + 1) / HASH);
    const iz0 = Math.floor((z - r - 1) / HASH);
    const iz1 = Math.floor((z + r + 1) / HASH);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const list = this.hash.get(this.key(ix, iz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const rec = list[i];
          if (rec.broken) continue;
          const dx = rec.x - x;
          const dz = rec.z - z;
          const rr = rec.radius + r;
          if (dx * dx + dz * dz <= rr * rr && n < out.length) out[n++] = rec;
        }
      }
    }
    return n;
  }

  // Smashes one. byPlayer: you get the style (and the heat). how: 'run' | 'throw' | 'npc'.
  smash(rec, byPlayer, how) {
    if (rec.broken) return;
    rec.broken = true;
    rec.timer = BR.respawnTime;
    this.smashed++;
    this.writeMatrix(rec);
    this.burst(rec);
    if (this.onSmash) this.onSmash(rec, byPlayer, how);
  }

  burst(rec) {
    const K = BR.kinds[rec.kind];
    const n = rec.kind === 'fruitStand' ? 12 : rec.kind === 'cone' ? 5 : 8;
    const fruit = [0xf4a261, 0xe63946, 0x84a59d, 0xffc93c];
    for (let i = 0; i < n; i++) {
      const p = this.pieces[this.nextPiece];
      const idx = this.nextPiece;
      this.nextPiece = (this.nextPiece + 1) % this.pieces.length;
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 4;
      p.x = rec.x + (Math.random() - 0.5) * K.w * 0.6;
      p.y = rec.baseY + 0.2 + Math.random() * K.h * 0.8;
      p.z = rec.z + (Math.random() - 0.5) * K.w * 0.6;
      p.vx = Math.cos(a) * sp;
      p.vz = Math.sin(a) * sp;
      p.vy = 3 + Math.random() * 4;
      p.rx = Math.random() * 6;
      p.ry = Math.random() * 6;
      p.rz = Math.random() * 6;
      p.sx = (Math.random() - 0.5) * 14;
      p.sy = (Math.random() - 0.5) * 14;
      p.life = BR.debrisLife * (0.7 + Math.random() * 0.5);
      p.floor = rec.baseY;
      const colour = rec.kind === 'fruitStand' && i % 2 ? fruit[i % 4] : rec.kind === 'cone' && i % 3 === 2 ? 0xf4f1e8 : K.colour;
      this.debris.setColorAt(idx, _c.setHex(colour));
    }
    this.debris.instanceColor.needsUpdate = true;
    this.debrisLive = BR.debrisLife * 1.3;
  }

  // Fixed step. player: smashes and soft blocking. Respawns come back once you're away.
  update(dt, player) {
    // Respawns.
    for (let i = 0; i < this.records.length; i++) {
      const rec = this.records[i];
      if (!rec.broken) continue;
      rec.timer -= dt;
      if (rec.timer > 0) continue;
      const dx = rec.x - player.x;
      const dz = rec.z - player.z;
      if (dx * dx + dz * dz < 30 * 30) {
        rec.timer = 2;
        continue;
      }
      rec.broken = false;
      this.writeMatrix(rec);
    }
    if (!player) return;
    const st = player.state;
    if (st === PSTATE.SPLAT || st === PSTATE.WATER || st === PSTATE.CLIMB) return;
    const fast = player.hSpeed >= BR.smashSpeed || st === PSTATE.DASH || st === PSTATE.SLIDE || st === PSTATE.ROLL;
    const pr = CONFIG.PLAYER.radius;
    const n = this.near(player.x, player.z, pr);
    for (let i = 0; i < n; i++) {
      const rec = this.found[i];
      if (player.y > rec.baseY + rec.h - 0.05 || player.y + player.height < rec.baseY) continue;
      if (fast) {
        this.smash(rec, true, 'run');
        continue;
      }
      // Slow: it stops you (push out sideways).
      const dx = player.x - rec.x;
      const dz = player.z - rec.z;
      const d = Math.sqrt(dx * dx + dz * dz) || 1e-3;
      const push = rec.radius + pr - d;
      if (push > 0) {
        player.x += (dx / d) * push;
        player.z += (dz / d) * push;
      }
    }
  }

  // An NPC barging through at (x, y, z): smashes whatever it touches (no credit).
  barge(x, y, z) {
    const n = this.near(x, z, 0.35);
    for (let i = 0; i < n; i++) {
      const rec = this.found[i];
      if (y > rec.baseY + rec.h || y + 1.7 < rec.baseY) continue;
      this.smash(rec, false, 'npc');
    }
  }

  // Every rendered frame: debris flies, and changed instances upload.
  render(dt) {
    for (const m of this.dirty) m.instanceMatrix.needsUpdate = true;
    this.dirty.clear();
    if (this.debrisLive <= 0) return;
    this.debrisLive -= dt;
    let any = false;
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i];
      if (p.life <= 0) continue;
      any = true;
      p.life -= dt;
      p.vy -= 22 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.floor + 0.06) {
        p.y = p.floor + 0.06;
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
        p.sx *= 0.5;
        p.sy *= 0.5;
      }
      p.rx += p.sx * dt;
      p.ry += p.sy * dt;
      const k = p.life <= 0 ? 0 : Math.min(1, p.life / 0.3);
      _e.set(p.rx, p.ry, p.rz);
      _q.setFromEuler(_e);
      _p.set(p.x, p.y, p.z);
      _s.set(k, k, k);
      _m.compose(_p, _q, _s);
      this.debris.setMatrixAt(i, _m);
    }
    this.debris.instanceMatrix.needsUpdate = true;
    if (!any) this.debrisLive = 0;
  }

  get intactCount() {
    let n = 0;
    for (const r of this.records) if (!r.broken) n++;
    return n;
  }

  dispose() {
    for (const kind of KINDS) {
      const m = this.meshes[kind];
      if (!m) continue;
      this.scene.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.scene.remove(this.debris);
    this.debris.geometry.dispose();
    this.debris.material.dispose();
    this.debris.dispose();
    this.material.dispose();
  }
}

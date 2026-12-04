// Topping Speed: how NPCs look (Phase 5). An NpcBody is a cast member (js/anim/cast.js)
// baked into one skinned mesh plus one outline (js/anim/skin.js), its own animator, a
// blob shadow and, while stunned, spinning stars over its head. Animation level of
// detail (docs/ANIMATION_GUIDE.md): under 15 m from the camera the pose updates every
// frame, to 40 m at 30 Hz, to 80 m at 10 Hz with no outline, and past 80 m it's hidden.
// The Bike Bandit rides a baked BMX.
//
// NpcPool keeps built bodies to reuse: thieves, cops and pedestrians are pooled by
// cast id, so spawning never builds a model mid-chase once the pool is warm.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { CAST, pedestrianEntry, buildCastMember } from '../anim/cast.js';
import { CharacterAnimator } from '../anim/animator.js';
import { makeBlobShadow, placeBlobShadow } from '../anim/build.js';
import { makeBMX } from '../anim/props.js';
import { bakeRigid, disposeBaked } from '../anim/skin.js';

const N = CONFIG.NPC;

let starGeo = null;
let starMat = null;

function castEntry(id) {
  if (id.startsWith('ped:')) return pedestrianEntry(+id.slice(4) || 1);
  for (const e of CAST) if (e.id === id) return e;
  return pedestrianEntry(1);
}

export class NpcBody {
  constructor(scene, castId, seed) {
    this.scene = scene;
    this.castId = castId;
    const entry = castEntry(castId);
    this.entry = entry;
    const rig = buildCastMember(entry);
    this.rig = rig;
    this.root = rig.character;
    this.root.name = 'npc: ' + entry.name;
    this.baked = bakeRigid(this.root, { keep: new Set([rig.face.mesh]), bounds: [0, 1, 0, 1.6], lowPoly: true });
    this.anim = new CharacterAnimator(rig, Object.assign({ seed: seed || 5 }, entry.anim, { carry: false, fidgets: false }));
    this.height = (rig.dims && rig.dims.headTop) || 1.8;

    // Tipping over (knocked-down pedestrians): rotation about the body's own side axis.
    this.root.rotation.order = 'YXZ';
    this.tilt = 0;
    this.tiltLift = 0;

    this.blob = makeBlobShadow(0.42);
    this.blob.visible = false;
    this.root.visible = false;

    // What the animator reads.
    this.d = {
      state: 'ground', speed: 0, vx: 0, vy: 0, vz: 0, yaw: 0, crouching: false, animeRun: false,
      wallSliding: false, stepVisual: 0, slopeDeg: 0, mantleTime: N.mantleTime, kickNx: 0, kickNz: 0,
      climbDist: 0, y: 0,
    };
    this.acc = 0;
    this.lift = 0;
    this.lod = 0;
    this.distance = 0;
    this.inScene = false;
    this.stars = null;
    this.starsOn = false;
    this.starDrop = 0;       // m lower for the stars (sat on the ground)
    this.bike = null;
    this.onBike = false;
    if (entry.signature === 'bike') {
      this.bike = makeBMX();
      this.bikeBaked = bakeRigid(this.bike.group, { bounds: [0, 0.5, 0, 1], lowPoly: true });
      this.bike.group.position.set(0, -0.36, 0.1);
      this.root.add(this.bike.group);
      this.onBike = true;
    }
  }

  show() {
    if (this.inScene) return;
    this.scene.add(this.root);
    this.scene.add(this.blob);
    this.inScene = true;
    this.anim.first = true;
    this.anim.snapNext = true;
    this.anim.setLabMode(null);
    this.acc = 1;
    this.tilt = 0;
    this.tiltLift = 0;
  }

  hide() {
    if (!this.inScene) return;
    this.scene.remove(this.root);
    this.scene.remove(this.blob);
    if (this.stars) this.scene.remove(this.stars);
    this.inScene = false;
    this.starsOn = false;
  }

  // Spinning stars over the head while stunned.
  setStars(on) {
    if (on === this.starsOn) return;
    this.starsOn = on;
    if (on && !this.stars) {
      if (!starGeo) {
        // A flat five-pointed star.
        const s = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const r = i % 2 ? 0.045 : 0.11;
          if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        starGeo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
        starGeo.translate(0, 0, -0.015);
        starMat = new THREE.MeshBasicMaterial({ color: N.starColour });
      }
      this.stars = new THREE.Group();
      this.stars.name = 'stun stars';
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Mesh(starGeo, starMat);
        const a = (i / 3) * Math.PI * 2;
        m.position.set(Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32);
        this.stars.add(m);
      }
    }
    if (on) this.scene.add(this.stars);
    else if (this.stars) this.scene.remove(this.stars);
  }

  // Every rendered frame. x, y, z, yaw: where (interpolated). src: the movement
  // snapshot { mode, vx, vy, vz, speed, climbDist, groundY }. cam: the camera position.
  // state: an animator state to force ('stunned', 'bike'), or null to follow src.mode.
  update(dt, x, y, z, yaw, src, cam, state) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    this.distance = dist;
    if (dist > N.lodFar) {
      this.root.visible = false;
      this.blob.visible = false;
      if (this.stars) this.stars.visible = false;
      this.acc += dt;
      return;
    }
    this.root.visible = true;
    this.blob.visible = true;
    const lod = dist < N.lodNear ? 0 : dist < N.lodMid ? 1 : 2;
    this.lod = lod;
    if (this.baked.outline) this.baked.outline.visible = lod < 2;
    const riding = this.bike && state === 'bike';
    const yOff = riding ? 0.36 : 0;

    const d = this.d;
    d.state = state || src.mode;
    d.speed = src.speed;
    d.vx = src.vx;
    d.vy = src.vy;
    d.vz = src.vz;
    d.yaw = yaw;
    d.y = y;
    d.climbDist = src.climbDist;
    this.acc += dt;
    const every = lod === 0 ? 0 : lod === 1 ? 1 / 30 : 1 / 10;
    this.root.position.set(x, y + yOff, z);
    if (this.acc >= every) {
      if (this.bike) {
        this.bike.update(this.acc, 0, { speed: riding ? src.speed : 0 });
        this.anim.pedal = this.bike.phase;
        // Stunned: the bike tips over beside them.
        const g = this.bike.group;
        if (riding) {
          g.position.set(0, -0.36, 0.1);
          g.rotation.set(0, 0, 0);
        } else {
          g.position.set(0.55, -0.02, 0);
          g.rotation.set(0, 0, 1.45);
        }
      }
      this.anim.update(this.acc, d);
      this.lift = this.anim.rootLift;
      this.acc = 0;
    } else {
      this.root.rotation.y = Math.PI - yaw;
    }
    this.root.position.y += this.lift + this.tiltLift;
    this.root.rotation.x = this.tilt;
    placeBlobShadow(this.blob, x, src.groundY, z, Math.max(0, y - src.groundY));
    if (this.starsOn) {
      const s = this.stars;
      s.visible = true;
      s.position.set(x, y + this.height + 0.25 - this.starDrop, z);
      s.rotation.y += dt * 5;
      for (const m of s.children) m.rotation.y = -s.rotation.y + performance.now() * 0.004;
    }
  }

  dispose() {
    this.hide();
    disposeBaked(this.baked);
    if (this.bikeBaked) disposeBaked(this.bikeBaked);
    if (this.rig.face) this.rig.face.dispose();
    this.blob.material.dispose();
  }
}

export class NpcPool {
  constructor(scene) {
    this.scene = scene;
    this.free = new Map();   // cast id -> [bodies]
    this.all = [];
    this.seed = 11;
  }

  // Builds n bodies ahead of time.
  prewarm(castId, n) {
    const list = this.listFor(castId);
    for (let i = 0; i < n; i++) list.push(this.make(castId));
  }

  listFor(castId) {
    let list = this.free.get(castId);
    if (!list) {
      list = [];
      this.free.set(castId, list);
    }
    return list;
  }

  make(castId) {
    const b = new NpcBody(this.scene, castId, this.seed++);
    this.all.push(b);
    return b;
  }

  get(castId) {
    const list = this.listFor(castId);
    const b = list.length ? list.pop() : this.make(castId);
    b.show();
    return b;
  }

  release(b) {
    if (!b) return;
    b.hide();
    b.setStars(false);
    this.listFor(b.castId).push(b);
  }

  get count() {
    return this.all.length;
  }

  dispose() {
    for (const b of this.all) b.dispose();
    this.all.length = 0;
    this.free.clear();
  }
}

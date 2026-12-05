// Topping Speed: the courier in the game.
// The model (js/anim/build.js) and the animator (js/anim/animator.js) are the same
// ones the Anim Lab uses (tools/animlab.html); this file feeds the animator from the
// player controller and adds the game-only extras: a blob shadow on the real ground,
// dash after-images and the splat gag (parts fly apart, then a bone pile).

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { buildCharacter, makeBlobShadow, placeBlobShadow } from '../anim/build.js';
import { CharacterAnimator } from '../anim/animator.js';
import { COURIER } from '../anim/cast.js';
import { PSTATE, PEVENT } from './player.js';

const R = CONFIG.RIG;
const DEG = Math.PI / 180;

export class Rig {
  constructor(scene, player) {
    this.scene = scene;
    this.player = player;
    this.disposables = [];

    this.rig = buildCharacter(COURIER.look);
    this.root = this.rig.character;
    this.root.name = 'courier';
    scene.add(this.root);
    this.anim = new CharacterAnimator(this.rig, Object.assign({ seed: 7 }, COURIER.anim));

    this.blob = makeBlobShadow(R.blobRadius);
    scene.add(this.blob);
    this.disposables.push(this.blob.material);
    this._probe = { found: false, height: 0, collider: null, slopeX: 0, slopeZ: 0 };

    // What the animator reads each frame (see the header of animator.js).
    this.d = {
      state: 'air', speed: 0, vx: 0, vy: 0, vz: 0, yaw: 0, crouching: false, animeRun: false,
      wallSliding: false, stepVisual: 0, slopeDeg: 0, mantleTime: 0.35, kickNx: 0, kickNz: 0,
      plantX: undefined, plantY: 0, plantZ: 0, climbDist: 0, wallRunSide: 1,
    };

    // Live nodes in order, so after-images can copy the pose.
    this.nodes = [];
    this.root.traverse((o) => this.nodes.push(o));
    this.ghosts = [];
    for (let i = 0; i < R.afterImages; i++) this.ghosts.push(this.makeGhost());
    this.nextGhost = 0;
    this.ghostQueue = 0;       // after-images still to spawn this dash
    this.ghostTimer = 0;

    this.makeSplatPieces();
    this.splatTime = 0;

    player.on((type, value) => this.onEvent(type, value));
  }

  // ---------- After-images (dash) ----------
  // Pooled, unlit copies of the pose, spawned at 0, 60 and 120 ms and fading over 250 ms.

  makeGhost() {
    const mat = new THREE.MeshBasicMaterial({ color: R.afterImageColour, transparent: true, opacity: 0, depthWrite: false });
    this.disposables.push(mat);
    const clone = this.root.clone(true);
    const nodes = [];
    clone.traverse((o) => {
      nodes.push(o);
      if (o.isMesh) {
        if (o.userData.outline || o.userData.decal) o.visible = false;
        o.material = mat;
        o.castShadow = false;
      }
    });
    clone.visible = false;
    clone.renderOrder = 5;
    this.scene.add(clone);
    return { root: clone, nodes, mat, life: 0 };
  }

  spawnGhost() {
    const g = this.ghosts[this.nextGhost];
    this.nextGhost = (this.nextGhost + 1) % this.ghosts.length;
    for (let i = 0; i < this.nodes.length; i++) {
      const src = this.nodes[i];
      const dst = g.nodes[i];
      dst.position.copy(src.position);
      dst.quaternion.copy(src.quaternion);
      dst.scale.copy(src.scale);
    }
    g.root.visible = true;
    g.life = R.afterImageLife;
  }

  // ---------- Splat: parts fly apart, bounce, fade; a bone pile pops up ----------

  makeSplatPieces() {
    this.pieces = [];
    for (const p of this.rig.parts) {
      const m = p.mesh.clone(true);
      m.visible = false;
      m.traverse((o) => { if (o.isMesh && !o.userData.outline) o.castShadow = true; });
      this.scene.add(m);
      this.pieces.push({ mesh: m, src: p.mesh, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0, bounced: false, scale: new THREE.Vector3() });
    }
    // Bone pile: a skull and four bones.
    const pile = new THREE.Group();
    const white = new THREE.MeshToonMaterial({ color: 0xf4f1ea });
    const dark = new THREE.MeshBasicMaterial({ color: 0x1b1420 });
    const skullGeo = new THREE.BoxGeometry(0.34, 0.3, 0.34);
    const eyeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.02);
    const shaftGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.42, 8);
    const knobGeo = new THREE.SphereGeometry(0.065, 8, 6);
    this.disposables.push(white, dark, skullGeo, eyeGeo, shaftGeo, knobGeo);
    const skull = new THREE.Mesh(skullGeo, white);
    skull.position.set(0, 0.15, 0);
    for (const ex of [-0.08, 0.08]) {
      const eye = new THREE.Mesh(eyeGeo, dark);
      eye.position.set(ex, 0.03, 0.17);
      skull.add(eye);
    }
    pile.add(skull);
    const bones = [[-0.35, 0.3, 0.4], [0.3, -0.25, -0.9], [0.05, 0.4, 1.6], [-0.2, -0.35, 2.4]];
    for (const [x, z, a] of bones) {
      const bone = new THREE.Group();
      const shaft = new THREE.Mesh(shaftGeo, white);
      shaft.rotation.z = Math.PI / 2;
      bone.add(shaft);
      for (const s of [-1, 1]) for (const k of [-1, 1]) {
        const knob = new THREE.Mesh(knobGeo, white);
        knob.position.set(s * 0.22, 0, k * 0.04);
        bone.add(knob);
      }
      bone.position.set(x, 0.06, z);
      bone.rotation.y = a;
      pile.add(bone);
    }
    pile.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    pile.visible = false;
    this.scene.add(pile);
    this.bonePile = pile;
  }

  startSplat() {
    this.root.updateMatrixWorld(true);
    const S = R.splatSpeed;
    for (const p of this.pieces) {
      p.src.getWorldPosition(p.mesh.position);
      p.src.getWorldQuaternion(p.mesh.quaternion);
      p.src.getWorldScale(p.scale);
      p.mesh.scale.copy(p.scale);
      p.mesh.visible = true;
      const a = Math.random() * Math.PI * 2;
      p.vx = Math.cos(a) * S * (0.4 + Math.random() * 0.6);
      p.vz = Math.sin(a) * S * (0.4 + Math.random() * 0.6);
      p.vy = S * (0.6 + Math.random() * 0.6);
      p.sx = (Math.random() - 0.5) * 20;
      p.sy = (Math.random() - 0.5) * 20;
      p.sz = (Math.random() - 0.5) * 20;
      p.bounced = false;
    }
    this.splatGround = this.player.y;
    this.splatTime = 0;
    this.root.visible = false;
    this.blob.visible = false;
    this.bonePile.position.set(this.player.x, this.player.y, this.player.z);
    this.bonePile.rotation.y = Math.random() * Math.PI * 2;
    this.bonePile.visible = true;
    this.bonePile.scale.setScalar(0.01);
  }

  endSplat() {
    for (const p of this.pieces) p.mesh.visible = false;
    this.bonePile.visible = false;
    this.root.visible = true;
    this.blob.visible = true;
  }

  updateSplat(dt) {
    const g = R.splatGravity;
    this.splatTime += dt;
    const fade = Math.max(0, 1 - (this.splatTime - R.splatFade) / 0.3);
    for (const p of this.pieces) {
      if (!p.mesh.visible) continue;
      p.vy -= g * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.sx * dt;
      p.mesh.rotation.y += p.sy * dt;
      p.mesh.rotation.z += p.sz * dt;
      if (p.mesh.position.y < this.splatGround + 0.08) {
        p.mesh.position.y = this.splatGround + 0.08;
        if (!p.bounced) {               // bounce once, then skid to a stop
          p.bounced = true;
          p.vy = -p.vy * R.splatBounce;
        } else {
          p.vy = 0;
        }
        p.vx *= 0.55;
        p.vz *= 0.55;
        p.sx *= 0.5;
        p.sy *= 0.5;
        p.sz *= 0.5;
      }
      p.mesh.scale.copy(p.scale).multiplyScalar(fade);
      if (fade <= 0) p.mesh.visible = false;
    }
    // The bone pile pops up with a little overshoot.
    const k = Math.min(1, this.splatTime / 0.35);
    const c1 = 1.70158, c3 = c1 + 1;
    this.bonePile.scale.setScalar(Math.max(0.01, 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2)));
  }

  // ---------- Events ----------

  onEvent(type, value) {
    const p = this.player;
    switch (type) {
      case PEVENT.DASH:
        this.ghostQueue = R.afterImages;
        this.ghostTimer = 0;
        break;
      case PEVENT.SPLAT:
        this.startSplat();
        break;
      case PEVENT.RESPAWN:
        this.endSplat();
        break;
      case PEVENT.VAULT: {
        // The left hand plants on the obstacle top, just ahead.
        const lx = -p.moveDirZ, lz = p.moveDirX;      // the character's left
        this.d.plantX = p.x + p.moveDirX * 0.55 + lx * 0.15;
        this.d.plantY = p.vaultTop;
        this.d.plantZ = p.z + p.moveDirZ * 0.55 + lz * 0.15;
        break;
      }
      case PEVENT.MANTLE: {
        // ... or on the ledge edge, by the wall.
        const lx = -p.moveDirZ, lz = p.moveDirX;
        this.d.plantX = p.moveToX - p.moveDirX * 0.52 + lx * 0.15;
        this.d.plantY = p.moveToY;
        this.d.plantZ = p.moveToZ - p.moveDirZ * 0.52 + lz * 0.15;
        break;
      }
      default:
        break;
    }
    this.anim.event(type, value);
  }

  // ---------- Per frame ----------

  // x, y, z, yaw: interpolated player position and facing.
  update(dt, x, y, z, yaw) {
    const p = this.player;

    // After-images fade (and the rest of a dash's spawn).
    for (const g of this.ghosts) {
      if (!g.root.visible) continue;
      g.life -= dt;
      if (g.life <= 0) g.root.visible = false;
      else g.mat.opacity = (g.life / R.afterImageLife) * R.afterImageOpacity;
    }
    if (this.ghostQueue > 0) {
      this.ghostTimer -= dt;
      if (this.ghostTimer <= 0) {
        this.spawnGhost();
        this.ghostQueue--;
        this.ghostTimer += R.afterImageGap;
      }
    }

    if (p.state === PSTATE.SPLAT) {
      this.updateSplat(dt);
      return;
    }

    // Hiding in a dumpster, booth or hedge: out of sight (Phase 5).
    if (p.state === PSTATE.HIDE) {
      this.root.visible = false;
      this.blob.visible = false;
      this.hidden = true;
      return;
    }
    if (this.hidden) {
      this.hidden = false;
      this.root.visible = true;
      this.anim.snapNext = true;
    }

    // Feed the animator.
    const d = this.d;
    d.state = p.state;
    d.speed = p.hSpeed;
    d.vx = p.vx;
    d.vy = p.vy;
    d.vz = p.vz;
    d.yaw = yaw;
    d.crouching = p.crouching;
    d.animeRun = p.animeRun;
    d.wallSliding = p.wallSliding;
    d.stepVisual = p.stepVisual;
    d.y = p.y;
    d.mantleTime = p.mantleTime;
    d.kickNx = p.lastKickNx;
    d.kickNz = p.lastKickNz;
    d.climbDist = p.climbDist;
    d.wallRunSide = p.wallRunSide;
    d.slopeDeg = 0;
    const g = p.ground;
    if (p.grounded && g.collider && (g.slopeX !== 0 || g.slopeZ !== 0) && d.speed > 0.5) {
      const along = (g.slopeX * p.vx + g.slopeZ * p.vz) / d.speed;      // rise per metre along the run
      d.slopeDeg = Math.atan(along) / DEG;
    }

    const root = this.root;
    root.position.set(x, y + p.stepVisual, z);
    this.anim.update(dt, d);
    root.position.y += this.anim.rootLift;

    // Blob shadow on whatever is under the feet.
    const probe = this._probe;
    const groundY = p.world.groundAt(x, z, 0.05, y + 0.1, probe) ? probe.height : y;
    this.blob.visible = p.state !== PSTATE.WATER;
    placeBlobShadow(this.blob, x, groundY, z, Math.max(0, y - groundY));
  }

  dispose() {
    this.scene.remove(this.root);
    this.scene.remove(this.blob);
    this.scene.remove(this.bonePile);
    for (const g of this.ghosts) this.scene.remove(g.root);
    for (const p of this.pieces) this.scene.remove(p.mesh);
    for (const d of this.disposables) if (d.dispose) d.dispose();
    if (this.rig.face) this.rig.face.dispose();
  }
}

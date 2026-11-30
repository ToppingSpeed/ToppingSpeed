// Topping Speed: blocky courier and procedural animation.
// Head 0.45 m, torso 0.7 m, legs 0.65 m, arms as long as the torso. Red cap, red
// shirt with a pizza logo, dark trousers, carrying the pizza box flat at chest height.
// Every pose is worked out in code each frame: no animation files.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { toonMaterial, outlineMaterial } from '../world/materials.js';
import { PSTATE, PEVENT } from './player.js';

const R = CONFIG.RIG;
const P = CONFIG.PLAYER;
const DEG = Math.PI / 180;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Shirt front: red with a pizza slice.
function makeLogoTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#E63946';
  g.fillRect(0, 0, 128, 128);
  g.lineJoin = 'round';
  g.lineWidth = 7;
  g.strokeStyle = '#1A1423';
  g.beginPath();
  g.moveTo(34, 40);
  g.lineTo(94, 40);
  g.lineTo(64, 104);
  g.closePath();
  g.fillStyle = '#FFC93C';
  g.fill();
  g.stroke();
  g.fillStyle = '#E9C46A';
  g.fillRect(30, 30, 68, 12);
  g.strokeRect(30, 30, 68, 12);
  g.fillStyle = '#E63946';
  for (const [x, y] of [[54, 56], [74, 58], [64, 78]]) {
    g.beginPath();
    g.arc(x, y, 6, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Rig {
  constructor(scene, player) {
    this.scene = scene;
    this.player = player;
    this.disposables = [];
    this.parts = [];   // { mesh, name } for splat pieces

    const mats = {
      shirt: toonMaterial(R.shirtColour),
      cap: toonMaterial(R.capColour),
      trousers: toonMaterial(R.trouserColour),
      shoe: toonMaterial(R.shoeColour),
      skin: toonMaterial(R.skinColour),
      box: toonMaterial(R.boxColour),
      boxLid: toonMaterial(0xd4ad52),
      logo: null,
      white: toonMaterial(0xf4f1ea),
      dark: toonMaterial(0x1a1423),
    };
    this.logoTex = makeLogoTexture();
    mats.logo = toonMaterial(0xffffff, { map: this.logoTex });
    this.mats = mats;
    for (const k in mats) this.disposables.push(mats[k]);
    this.disposables.push(this.logoTex);

    // Hierarchy: root (feet, yaw) > lean (around the feet) > flip (around the middle) > body.
    this.root = new THREE.Group();
    this.root.name = 'courier';
    this.lean = new THREE.Group();
    this.flip = new THREE.Group();
    this.flip.position.y = 0.9;
    this.body = new THREE.Group();
    this.body.position.y = -0.9;
    this.root.add(this.lean);
    this.lean.add(this.flip);
    this.flip.add(this.body);

    const legL = R.legLength;
    const torsoH = R.torsoHeight;
    this.hips = new THREE.Group();
    this.hips.position.y = legL;
    this.body.add(this.hips);

    // Torso with the logo on the front (-Z face).
    const torsoMats = [mats.shirt, mats.shirt, mats.shirt, mats.shirt, mats.shirt, mats.logo];
    this.torso = this.box(R.torsoWidth, torsoH, R.torsoDepth, torsoMats, this.hips, 0, torsoH / 2, 0, 'torso');

    // Head and cap.
    this.neck = new THREE.Group();
    this.neck.position.y = torsoH;
    this.hips.add(this.neck);
    const hs = R.headSize;
    this.head = this.box(hs, hs, hs, mats.skin, this.neck, 0, hs / 2, 0, 'head');
    this.box(hs + 0.04, 0.14, hs + 0.04, mats.cap, this.head, 0, hs / 2 - 0.02, 0);
    this.box(hs * 0.8, 0.04, 0.2, mats.cap, this.head, 0, hs / 2 - 0.08, -hs / 2 - 0.09);
    this.box(0.07, 0.09, 0.02, mats.dark, this.head, -0.1, 0.03, -hs / 2 - 0.005, null, false);
    this.box(0.07, 0.09, 0.02, mats.dark, this.head, 0.1, 0.03, -hs / 2 - 0.005, null, false);

    // Arms: sleeve and hand, pivoting at the shoulder.
    const aw = R.armWidth;
    const al = R.armLength;
    const ax = R.torsoWidth / 2 + aw / 2;
    this.armL = new THREE.Group();
    this.armR = new THREE.Group();
    this.armL.position.set(-ax, torsoH - 0.06, 0);
    this.armR.position.set(ax, torsoH - 0.06, 0);
    this.hips.add(this.armL);
    this.hips.add(this.armR);
    for (const [arm, name] of [[this.armL, 'armL'], [this.armR, 'armR']]) {
      const sleeve = this.box(aw + 0.01, al * 0.42, aw + 0.01, mats.shirt, arm, 0, -al * 0.21, 0, name);
      this.box(aw - 0.02, al * 0.58, aw - 0.02, mats.skin, sleeve, 0, -al * 0.5, 0);
    }

    // The pizza box, held flat in front of the chest.
    const [bw, bh, bd] = R.boxSize;
    this.boxGroup = new THREE.Group();
    this.boxGroup.position.set(0, torsoH * 0.62, -(R.torsoDepth / 2 + bd / 2 + 0.04));
    this.hips.add(this.boxGroup);
    this.pizzaBox = this.box(bw, bh, bd, [mats.box, mats.box, mats.boxLid, mats.box, mats.box, mats.box], this.boxGroup, 0, 0, 0, 'box');

    // Legs: trousers and shoes, pivoting at the hip.
    const lw = R.legWidth;
    const lx = R.torsoWidth / 4;
    this.legLGroup = new THREE.Group();
    this.legRGroup = new THREE.Group();
    this.legLGroup.position.set(-lx, legL, 0);
    this.legRGroup.position.set(lx, legL, 0);
    this.body.add(this.legLGroup);
    this.body.add(this.legRGroup);
    for (const [leg, name] of [[this.legLGroup, 'legL'], [this.legRGroup, 'legR']]) {
      const l = this.box(lw, legL - 0.1, lw + 0.02, mats.trousers, leg, 0, -(legL - 0.1) / 2, 0, name);
      this.box(lw + 0.02, 0.12, lw + 0.12, mats.shoe, l, 0, -(legL - 0.1) / 2 - 0.04, -0.05);
    }

    this.root.traverse((o) => {
      if (o.isMesh && !o.userData.outline) o.castShadow = true;
    });
    scene.add(this.root);

    // Live nodes, in order, so after-images can copy the pose.
    this.nodes = [];
    this.root.traverse((o) => this.nodes.push(o));
    this.ghosts = [];
    for (let i = 0; i < R.afterImages; i++) this.ghosts.push(this.makeGhost());
    this.nextGhost = 0;
    this.ghostTimer = 0;

    this.makeSplatPieces();

    // Smoothed joint angles.
    this.pose = { legL: 0, legR: 0, armL: R.carryArmAngle * DEG, armR: R.carryArmAngle * DEG, armLz: 0, armRz: 0, lean: 0, leanZ: 0, hipsY: 0, head: 0 };
    this.target = { ...this.pose };
    this.phase = 0;
    this.displayYaw = player.yaw;
    this.squash = 0;
    this.squashT = 0;
    this.time = 0;
    this.carrying = true;

    player.on((type, value) => this.onEvent(type, value));
  }

  // Box with an inverted-hull outline child.
  box(w, h, d, material, parent, x, y, z, name, outline) {
    const geo = new THREE.BoxGeometry(w, h, d);
    this.disposables.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    if (outline !== false) {
      const t = CONFIG.TOON.outlineThickness;
      const o = new THREE.Mesh(geo, outlineMaterial());
      o.scale.set((w + 2 * t) / w, (h + 2 * t) / h, (d + 2 * t) / d);
      o.userData.outline = true;
      o.castShadow = false;
      mesh.add(o);
    }
    if (name) this.parts.push({ mesh, name });
    return mesh;
  }

  // ---------- After-images (dash) ----------

  makeGhost() {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    this.disposables.push(mat);
    const clone = this.root.clone(true);
    const nodes = [];
    clone.traverse((o) => {
      nodes.push(o);
      if (o.isMesh) {
        o.material = mat;
        o.castShadow = false;
        if (o.userData.outline) o.visible = false;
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
    g.mat.color.setHex(R.shirtColour);
  }

  // ---------- Splat: limbs fly off, then a bone pile ----------

  makeSplatPieces() {
    this.pieces = [];
    for (const p of this.parts) {
      const m = p.mesh.clone(true);
      m.visible = false;
      this.scene.add(m);
      this.pieces.push({ mesh: m, src: p.mesh, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0 });
    }
    // Bone pile: a skull and four bones.
    const pile = new THREE.Group();
    const white = this.mats.white;
    const skullGeo = new THREE.BoxGeometry(0.34, 0.3, 0.34);
    const eyeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.02);
    const shaftGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.42, 8);
    const knobGeo = new THREE.SphereGeometry(0.065, 8, 6);
    this.disposables.push(skullGeo, eyeGeo, shaftGeo, knobGeo);
    const skull = new THREE.Mesh(skullGeo, white);
    skull.position.set(0, 0.15, 0);
    for (const ex of [-0.08, 0.08]) {
      const eye = new THREE.Mesh(eyeGeo, this.mats.dark);
      eye.position.set(ex, 0.03, -0.17);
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
      p.mesh.visible = true;
      const a = Math.random() * Math.PI * 2;
      p.vx = Math.cos(a) * S * (0.4 + Math.random() * 0.6);
      p.vz = Math.sin(a) * S * (0.4 + Math.random() * 0.6);
      p.vy = S * (0.6 + Math.random() * 0.6);
      p.sx = (Math.random() - 0.5) * 20;
      p.sy = (Math.random() - 0.5) * 20;
      p.sz = (Math.random() - 0.5) * 20;
    }
    this.splatGround = this.player.y;
    this.root.visible = false;
    this.bonePile.position.set(this.player.x, this.player.y, this.player.z);
    this.bonePile.rotation.y = Math.random() * Math.PI * 2;
    this.bonePile.visible = true;
    this.bonePile.scale.setScalar(0.01);
  }

  endSplat() {
    for (const p of this.pieces) p.mesh.visible = false;
    this.bonePile.visible = false;
    this.root.visible = true;
  }

  updateSplat(dt) {
    const g = R.splatGravity;
    for (const p of this.pieces) {
      if (!p.mesh.visible) continue;
      p.vy -= g * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.sx * dt;
      p.mesh.rotation.y += p.sy * dt;
      p.mesh.rotation.z += p.sz * dt;
      if (p.mesh.position.y < this.splatGround + 0.1) {
        p.mesh.position.y = this.splatGround + 0.1;
        p.vy = -p.vy * R.splatBounce;
        p.vx *= 0.6;
        p.vz *= 0.6;
        p.sx *= 0.5;
        p.sy *= 0.5;
        p.sz *= 0.5;
        if (Math.abs(p.vy) < 1) p.mesh.visible = false; // the bones take over
      }
    }
    const s = this.bonePile.scale.x;
    if (s < 1) this.bonePile.scale.setScalar(Math.min(1, s + dt * 4));
  }

  // ---------- Events ----------

  onEvent(type, value) {
    switch (type) {
      case PEVENT.LAND:
        this.squash = clamp(value * R.landSquashPerSpeed, 0, R.landSquashMax);
        this.squashT = R.landSquashTime;
        break;
      case PEVENT.DASH:
        this.spawnGhost();
        this.ghostTimer = 0;
        break;
      case PEVENT.SPLAT:
        this.startSplat();
        break;
      case PEVENT.RESPAWN:
        this.endSplat();
        this.displayYaw = this.player.yaw;
        break;
      default:
        break;
    }
  }

  // ---------- Per-frame pose ----------

  // x, y, z, yaw: interpolated player position and facing.
  update(dt, x, y, z, yaw) {
    const p = this.player;
    this.time += dt;

    // Ghosts fade.
    for (const g of this.ghosts) {
      if (!g.root.visible) continue;
      g.life -= dt;
      if (g.life <= 0) g.root.visible = false;
      else g.mat.opacity = (g.life / R.afterImageLife) * R.afterImageOpacity;
    }

    if (p.state === PSTATE.SPLAT) {
      this.updateSplat(dt);
      return;
    }

    this.root.position.set(x, y + p.stepVisual, z);
    this.displayYaw = wrapAngle(this.displayYaw + wrapAngle(yaw - this.displayYaw) * (1 - Math.exp(-R.yawSmoothing * dt)));
    this.root.rotation.y = -this.displayYaw;

    const t = this.target;
    const speed = p.hSpeed;
    const carry = R.carryArmAngle * DEG;
    const swingAmp = R.runLegSwing * DEG;

    // Defaults: standing, holding the box.
    t.legL = 0; t.legR = 0;
    t.armL = carry; t.armR = carry;
    t.armLz = 0; t.armRz = 0;
    t.lean = 0; t.leanZ = 0;
    t.hipsY = 0; t.head = 0;
    let flipX = 0;
    let stretch = 1;
    this.boxGroup.visible = this.carrying;

    switch (p.state) {
      case PSTATE.GROUND: {
        if (speed > 0.3) this.phase += (speed / R.strideLength) * Math.PI * dt;
        const swing = Math.sin(this.phase);
        if (p.crouching) {
          t.hipsY = -0.28;
          t.legL = 1.0 + swing * 0.35;
          t.legR = 1.0 - swing * 0.35;
          t.lean = -10 * DEG;
        } else if (speed > 0.3) {
          const amp = swingAmp * Math.min(1, speed / P.runSpeed);
          t.legL = swing * amp;
          t.legR = -swing * amp;
          t.hipsY = Math.abs(Math.cos(this.phase)) * 0.05 * Math.min(1, speed / P.runSpeed);
          t.lean = -Math.min(speed * R.runLeanPerSpeed, 14) * DEG;
          t.armL = carry + swing * 4 * DEG;
          t.armR = carry - swing * 4 * DEG;
          if (p.animeRun) {
            // Lean forward, arms straight back.
            t.lean = -R.animeLean * DEG;
            t.armL = -80 * DEG;
            t.armR = -80 * DEG;
            t.head = 15 * DEG;
          }
        } else {
          t.hipsY = Math.sin(this.time * 2.2) * 0.012;
        }
        break;
      }
      case PSTATE.AIR: {
        if (p.wallSliding) {
          t.armL = 160 * DEG;
          t.armR = carry;
          t.legL = 0.5;
          t.legR = 0.15;
        } else if (p.vy > 0) {
          t.legL = 0.8;
          t.legR = -0.35;
        } else {
          t.legL = 0.35;
          t.legR = 0.1;
          t.armLz = -0.25;
          t.armRz = 0.25;
        }
        // Double jump: a 360° front flip.
        const ft = p.time - p.doubleJumpTime;
        if (ft >= 0 && ft < P.doubleJump.flipTime) {
          flipX = -Math.PI * 2 * (ft / P.doubleJump.flipTime);
          t.legL = 1.4;
          t.legR = 1.4;
        }
        break;
      }
      case PSTATE.SLIDE:
        // Lie back, one leg forward.
        t.lean = R.slideLean * DEG;
        t.legL = 0.55;
        t.legR = 1.45;
        t.armL = 1.0;
        t.armR = 1.0;
        t.head = -50 * DEG;
        break;
      case PSTATE.DASH:
        stretch = R.stretch;
        t.lean = -20 * DEG;
        t.legL = -0.6;
        t.legR = 0.3;
        if (this.ghostTimer <= 0) {
          this.spawnGhost();
          this.ghostTimer = P.dash.duration / R.afterImages;
        }
        this.ghostTimer -= dt;
        break;
      case PSTATE.VAULT:
        // Hop sideways over, one hand down.
        t.leanZ = 35 * DEG;
        t.legL = 1.3;
        t.legR = 1.1;
        t.armR = -20 * DEG;
        t.armRz = 0.4;
        break;
      case PSTATE.MANTLE: {
        const k = p.stateTime / p.mantleTime;
        if (k < 0.5) {
          t.armL = 165 * DEG;
          t.armR = 165 * DEG;
          t.legL = 0.2;
          t.legR = -0.1;
        } else {
          t.legL = 1.4;
          t.legR = 1.2;
          t.lean = -25 * DEG;
        }
        break;
      }
      case PSTATE.ROLL: {
        // Tuck and spin forward.
        const k = Math.min(1, p.stateTime / P.roll.time);
        flipX = -Math.PI * 2 * k;
        t.legL = 1.7;
        t.legR = 1.7;
        t.armL = 1.5;
        t.armR = 1.5;
        t.hipsY = -0.25;
        break;
      }
      case PSTATE.STUMBLE: {
        const wob = Math.sin(this.time * 22);
        t.lean = (-28 + wob * 8) * DEG;
        t.armLz = -1.2 + wob * 0.3;
        t.armRz = 1.2 - wob * 0.3;
        t.armL = 0.3;
        t.armR = 0.3;
        t.legL = 0.6;
        t.legR = -0.2;
        t.hipsY = -0.15;
        break;
      }
      case PSTATE.WATER:
        t.armL = 170 * DEG;
        t.armR = 170 * DEG;
        t.armLz = -0.3 + Math.sin(this.time * 9) * 0.3;
        t.armRz = 0.3 - Math.sin(this.time * 9) * 0.3;
        t.legL = Math.sin(this.time * 8) * 0.5;
        t.legR = -Math.sin(this.time * 8) * 0.5;
        break;
      default:
        break;
    }

    // Popping up onto a low lip: tuck the legs while the body catches up.
    if (p.stepVisual < -0.25 && p.state !== PSTATE.SLIDE) {
      t.legL = 1.4;
      t.legR = 1.1;
      t.lean = -15 * DEG;
    }

    // Ease every joint towards its target.
    const k = 1 - Math.exp(-R.poseSmoothing * dt);
    const ps = this.pose;
    for (const key in ps) ps[key] += (t[key] - ps[key]) * k;

    this.legLGroup.rotation.x = ps.legL;
    this.legRGroup.rotation.x = ps.legR;
    this.armL.rotation.set(ps.armL, 0, ps.armLz);
    this.armR.rotation.set(ps.armR, 0, ps.armRz);
    this.hips.position.y = R.legLength + ps.hipsY;
    this.neck.rotation.x = ps.head;
    this.lean.rotation.set(ps.lean, 0, ps.leanZ);
    this.flip.rotation.x = flipX;

    // Squash on landing, stretch while dashing.
    let sy = 1;
    let sxz = 1;
    if (this.squashT > 0) {
      this.squashT -= dt;
      const s = this.squash * Math.max(0, this.squashT / R.landSquashTime);
      sy = 1 - s;
      sxz = 1 + s * 0.5;
    }
    if (stretch !== 1) this.flip.scale.set(0.88, 0.9, stretch);
    else this.flip.scale.set(sxz, sy, sxz);
  }

  dispose() {
    this.scene.remove(this.root);
    this.scene.remove(this.bonePile);
    for (const g of this.ghosts) this.scene.remove(g.root);
    for (const p of this.pieces) this.scene.remove(p.mesh);
    for (const d of this.disposables) if (d.dispose) d.dispose();
  }
}

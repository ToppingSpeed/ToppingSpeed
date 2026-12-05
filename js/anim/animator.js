// Topping Speed: the character animator. One per character; the game's rig and
// the Anim Lab both drive it, so what you test in the lab is what plays in game.
//
// Every frame it builds one pose in layers (docs/ANIMATION_GUIDE.md, "Layering"):
//   1. base       locomotion (distance-driven), a recipe, or a held pose
//   2. upper body pizza carry (two-hand / waiter / none), pizza actions (throw,
//                 delivery aim and lob, catch), idle fidgets, arm overrides
//   3. additive   breathing, weight shifts, landing impact, hips spring, look-at
//   4. fix-ups    hands IK'd onto the box, feet IK'd onto the ground, box and
//                 cap-brim springs, squash and stretch, flips, face
// State changes never pop: the offset from the old pose is eased out over the
// transition time ("inertialization"), except for deliberate impact snaps.
//
// The driver is a snapshot of the character's movement each frame:
//   { state, speed, vx, vy, vz, yaw, crouching, animeRun, wallSliding, stepVisual,
//     slopeDeg, mantleTime, kickNx, kickNz, climbDist, wallRunSide }
// (climbDist: metres climbed on ladders and drainpipes; it drives the climb cycle.
// wallRunSide: +1 when a wall run's wall is on the left, -1 on the right.)
// yaw uses the game's convention: 0 = facing north (-Z), clockwise positive.
// Events (jump, land, dash, ...) arrive through event(type, value).
// Pizza (Phase 2): setHolding(on) says whether the box is in the hands (the carry
// blends out while it's thrown); playUpper('throw' | 'lobRelease') plays an
// upper-body recipe while the legs keep going; setAim(on) holds the lobWindup;
// setCatchReady(on) reaches for a returning box; catchBox() takes it back.

import * as THREE from '../../lib/three.module.js';
import { JOINTS, makePose, copyPose, lerpPose, applyPose, mirrorPose, DEG } from './pose.js';
import { P, RECIPES, sampleRecipe } from './recipes.js';
import { locomotionPose, makeLocoState } from './locomotion.js';
import { blendMasked, followPose, RIGHT_ARM_MASK, LEFT_ARM_MASK, ARMS_MASK, LOWER_MASK, UPPER_MASK } from './layers.js';
import { armIK3, limbIK2D } from './ik.js';
import {
  TAU, clamp, lerp, damp, ease, smoothRange, angleDelta, springCritical, springBouncy, wobble, rng,
} from './math.js';

// How each state change blends (docs: "Layering, blending and transitions").
// dur in s; 0 = snap. Keys: 'from>to', '*>to' or 'from>*'.
const BLENDS = {
  'loco>air': [0.15, 'inOutQuad'],         // walking off a ledge (a jump overrides this)
  'crouch>air': [0.15, 'inOutQuad'],
  '*>air': [0.12, 'outCubic'],
  'air>loco': [0, null],                   // landing snaps; the impact layer does the rest
  'air>crouch': [0, null],
  '*>dash': [0, null],
  'dash>*': [0.12, 'outCubic'],
  'loco>slide': [0.10, 'outCubic'],
  'slide>*': [0.15, 'inOutQuad'],
  'air>wallSlide': [0.10, 'outQuad'],
  'wallSlide>wallKick': [0, null],
  '*>wallKick': [0, null],
  '*>stumble': [0, null],
  'vault>*': [0.10, 'inOutQuad'],
  'mantle>*': [0.10, 'inOutQuad'],
  'roll>*': [0.12, 'inOutQuad'],
  'stumble>*': [0.15, 'inOutQuad'],
  'loco>brake': [0.06, 'outQuad'],
  'brake>loco': [0.15, 'inOutQuad'],
  'loco>crouch': [0.12, 'inOutQuad'],
  'crouch>loco': [0.15, 'inOutQuad'],
  '*>water': [0.2, 'outQuad'],
  '*>climb': [0.12, 'outQuad'],
  'climb>*': [0.12, 'inOutQuad'],
  '*>wallRun': [0.1, 'outQuad'],
  'wallRun>*': [0.15, 'inOutQuad'],
  'pose>*': [0.25, 'inOutQuad'],
  '*>pose': [0.25, 'inOutQuad'],
  '*>*': [0.12, 'inOutQuad'],
};
function blendFor(from, to) {
  return BLENDS[from + '>' + to] || BLENDS['*>' + to] || BLENDS[from + '>*'] || BLENDS['*>*'];
}

// Modes driven by a recipe (the recipe blends from the pose it started in).
const RECIPE_MODES = { doubleJump: 'doubleJump', wallKick: 'wallKick', dash: 'dash', vault: 'vault',
  mantle: 'mantle', roll: 'roll', stumble: 'stumble' };
// Which hand holds the box in each mode: 'low' = both hands in front, 'waiter' = up on the right palm.
const CARRY_BY_MODE = { air: 'waiter', doubleJump: 'waiter', wallKick: 'waiter', wallSlide: 'waiter', dash: 'keep',
  vault: 'waiter', mantle: 'waiter', water: 'waiter', slide: 'low', roll: 'low', stumble: 'low', crouch: 'low',
  brake: 'keep', bike: 'none', stunned: 'none', climb: 'waiter', wallRun: 'waiter' };

const FIDGETS = ['lookAround', 'checkWatch', 'boxSpin', 'stretch'];
const FIDGET_TIME = { lookAround: 2.0, checkWatch: 1.5, boxSpin: 1.5, stretch: 2.0 };

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _ik = {};
const _ik2 = {};

export class CharacterAnimator {
  // opts: { carry (has the pizza box), posture (additive pose object), gait (locomotion mods),
  //         armOverride: { pose, mask }, anime (allowed), fidgets, seed, expressions (auto faces) }
  constructor(rig, opts = {}) {
    this.rig = rig;
    this.opts = Object.assign({ carry: false, posture: null, gait: null, armOverride: null, anime: true,
      fidgets: true, seed: 1, expressions: true, leanOverride: null }, opts);
    this.rand = rng(this.opts.seed * 7919 + 13);
    this.dims = rig.dims;

    // Pose buffers (all pre-allocated).
    this.A = makePose();          // base
    this.B = makePose();          // composed target
    this.cur = makePose();        // after overlap smoothing
    this.out = makePose();        // after fix-ups: what gets applied
    this.off = makePose();        // transition offset being eased out
    this.start = makePose();      // pose when the current recipe began
    this.tmp = makePose();
    this.tmp2 = makePose();
    this.mirror = makePose();
    this.posture = makePose(this.opts.posture || {});
    this.armPose = this.opts.armOverride ? makePose(P[this.opts.armOverride.pose]) : null;
    copyPose(this.A, P.idle);
    copyPose(this.B, P.idle);
    copyPose(this.cur, P.idle);
    copyPose(this.out, P.idle);

    this.loco = makeLocoState(this.opts.gait);
    this.loco.reach = (rig.dims.thighLen + rig.dims.shinLen) * 0.47;
    this.loco.animeAllowed = this.opts.anime;
    this.loco.phase = this.rand();

    this.time = 0;
    this.mode = 'loco';
    this.prevMode = 'loco';
    this.modeT = 0;              // s in the current mode
    this.fadeT = 1;
    this.fadeDur = 0;
    this.fadeEase = ease.inOutQuad;
    this.snapNext = false;
    this.restart = false;
    this.labMode = null;         // Anim Lab: { kind: 'pose'|'recipe', name, loop, mirror }

    // Movement measurements.
    this.vel = new THREE.Vector3();
    this.prevVel = new THREE.Vector3();
    this.accel = new THREE.Vector3();      // character space, smoothed: x = left, y = up, z = forward
    this.first = true;
    this.displayYaw = 0;
    this.yawSpring = { x: 0, v: 0 };
    this.yawTurn = null;         // { from, to, t, dur } wall-kick turn
    this.lastYaw = 0;
    this.yawRate = 0;            // deg/s, + = turning left
    this.recentTop = 0;          // m/s, decays: how fast we were going lately
    this.braking = false;
    this.brakeOut = 0;
    this.shuffle = 0;
    this.fallTime = 0;
    this.airTime = 0;
    this.jumpT = 99;             // s since the last jump take-off
    this.kickT = 99;             // s since the last wall kick
    this.djT = 99;               // s since the last double jump
    this.landSoft = false;
    this.jumped = false;
    this.wallMirror = false;
    this.stillTime = 0;

    // Layers.
    this.lowW = this.opts.carry ? 1 : 0;   // two-hand carry weight
    this.waiterW = 0;                      // waiter carry weight
    this.carryMode = 'low';
    this.idleW = 1;
    this.shift = { roll: 0, z: 0, tRoll: 0, tZ: 0, next: 4 };
    this.fidget = null;          // { name, t, dur }
    this.fidgetW = 0;
    this.fidgetWait = 6 + this.rand() * 4;
    this.impact = { t: 99, amount: 0, fast: false };
    this.hipsSpring = { x: 0, v: 0 };
    this.groundW = 1;
    this.pelvis = { x: 0, v: 0 };   // m the hips drop so planted feet can be reached
    this.footT = [{}, {}];
    this.feet = [{ planted: false, z: 0, floor: 0, prevGround: 0 }, { planted: false, z: 0, floor: 0, prevGround: 0 }];
    this.ledgeW = 0;

    // Look-at.
    this.lookYaw = 0;            // deg, damped (head follows the eyes)
    this.lookPitch = 0;
    this.lookTarget = null;      // world Vector3 to look at (Anim Lab: the camera)

    // Squash, stretch, flips.
    this.squashEnv = [];         // active envelopes { kind, t, dur, amount }
    this.flipActive = null;      // { turns, pivot, ease, from, to, lift }
    this.rootLift = 0;
    this.popIn = 99;             // s since respawn (scale-in)

    // Secondary motion.
    this.box = { pos: new THREE.Vector3(0, 0.02 * this.dims.H, 0.36), lagZ: { x: 0, v: 0 }, lagY: { x: 0, v: 0 },
      tilt: { x: 0, v: 0 }, roll: { x: 0, v: 0 }, lid: { x: 0, v: 0 }, spin: 0, visible: !!this.opts.carry,
      squash: { x: 0, v: 0 }, dip: { x: 0, v: 0 } };
    this.handTipL = new THREE.Vector3();

    // Pizza actions on the upper body.
    this.upper = null;           // { name, recipe, t } recipe playing (throw, lobRelease)
    this.upperW = 0;             // its weight
    this.upperLegW = 0;          // how much of its lower body applies (standing still only)
    this.upperStart = makePose();
    this.upperPose = makePose();
    this.aimOn = false;          // delivery aim: hold lobWindup
    this.aimRaw = 0;
    this.aimW = 0;
    this.aimPose = makePose();
    this.aimPoint = null;        // world Vector3 the head turns to while aiming
    this.catchOn = false;        // reaching for a returning box
    this.catchRaw = 0;
    this.catchW = 0;
    this.handTip = new THREE.Vector3();
    this.boxTarget = new THREE.Vector3();
    this.plant = null;           // { side: 'L', world: Vector3, from, to } hand planted on a ledge / obstacle

    // Faces.
    this.expr = 'neutral';
    this.exprHold = 0;           // s an event-driven expression stays
    this.faceOverride = null;    // Anim Lab

    if (rig.box) rig.box.group.visible = this.box.visible;
  }

  // ---------- Events ----------

  event(type, value) {
    switch (type) {
      case 'jump':
      case 'wallRunJump':
        this.jumpT = 0;
        this.jumped = true;
        this.addEnv('stretchY', 0.10, 0.12);
        if (type === 'wallRunJump') this.react('determined', 0.6);
        break;
      case 'slideJump':
        this.jumpT = 0;
        this.jumped = true;
        break;
      case 'doubleJump':
        this.djT = 0;
        this.restart = this.mode === 'doubleJump';
        this.addEnv('stretchY', 0.06, 0.10);
        this.react('determined', 0.6);
        break;
      case 'wallKick':
        this.kickT = 0;
        this.restart = this.mode === 'wallKick';
        this.react('determined', 0.6);
        break;
      case 'dash':
        this.restart = this.mode === 'dash';
        this.addEnv('stretchZ', 0.12, 0.3);
        this.react('determined', 0.5);
        break;
      case 'land': {
        const impact = clamp(value / 30, 0.05, 0.18);   // harder landing = bigger squash
        this.impact.t = 0;
        this.impact.amount = impact;
        this.impact.fast = this.speed > 6;
        this.landSoft = value < 6;          // stepping off a kerb blends; real landings snap
        if (!this.landSoft) this.snapNext = true;
        this.addEnv('squash', 0.12, impact);
        this.hipsSpring.v -= impact * 3;
        this.box.lagY.v -= impact * 3.5;
        if (value > 9) this.box.lid.v += value * 0.35;
        break;
      }
      case 'hardLanding':
        this.addEnv('squash', 0.08, 0.12);
        this.box.lagY.v -= 1.2;
        this.box.lid.v += 9;
        this.react('shocked', 0.45);
        break;
      case 'roll':
        this.box.lagY.v -= 0.4;
        break;
      case 'bouncePad':
      case 'pizzaBounce':
        // Feet hit the box (or an awning, or a trampoline): snap straight into the
        // rising pose (a deliberate impact).
        this.snapNext = true;
        this.addEnv('stretchY', 0.12, 0.14);
        this.react('determined', 0.6);
        break;
      // Pizza actions as events too, so the Anim Lab's scripted moves can play them.
      case 'throwStart':
        this.playUpper('throw');
        break;
      case 'throwRelease':
      case 'lobLetGo':
        this.setHolding(false);
        break;
      case 'catchReady':
        this.setCatchReady(true);
        break;
      case 'catch':
        this.catchBox();
        break;
      case 'aimStart':
        this.setAim(true);
        break;
      case 'lob':
        this.setAim(false);
        this.playUpper('lobRelease');
        break;
      case 'delivered':
        this.react('happy', 1.4);
        break;
      case 'ruined':
        this.react('sad', 1.6);
        break;
      case 'mantle':
      case 'vault':
        this.react('focused', 0.4);
        break;
      case 'water':
        this.react('shocked', 1.6);
        break;
      case 'splat':
        this.react('dizzy', 3.5);
        break;
      case 'respawn':
        this.popIn = 0;
        this.first = true;
        this.snapNext = true;
        this.fidget = null;
        this.fidgetW = 0;
        this.squashEnv.length = 0;
        this.endFlip();
        break;
      default:
        break;
    }
  }

  react(expr, hold) {
    this.expr = expr;
    this.exprHold = Math.max(this.exprHold, hold);
  }

  // ---------- Pizza actions ----------

  // Is the box in the hands? Off while it's thrown or delivered: the carry blends out
  // to the locomotion arms over 0.15 s (and back in on a catch or pick-up).
  setHolding(on) {
    this.box.visible = !!on;
    if (this.rig.box) this.rig.box.group.visible = this.box.visible && !!this.opts.carry;
  }

  get holding() {
    return this.box.visible;
  }

  // Upper-body recipe ('throw', 'lobRelease'): blends from wherever the arms are and
  // back out over 0.15 s when it ends. The legs keep running underneath.
  playUpper(name) {
    const recipe = RECIPES[name];
    if (!recipe) return;
    // Start from the arms as they're seen (hands IK'd onto the box), and let the
    // overlap smoothing start there too, so nothing jumps when the IK lets go.
    copyPose(this.upperStart, this.out);
    for (const j in ARMS_MASK) this.cur[j] = this.out[j];
    this.upper = { name, recipe, t: 0 };
    this.cancelFidget();
    if (name === 'throw') this.react('focused', 0.5);
  }

  // Delivery aim: hold lobWindup with a slow bob. aimPoint (a world Vector3, or null):
  // the head, eyes and chest turn towards it.
  setAim(on, aimPoint) {
    this.aimOn = !!on;
    this.aimPoint = on && aimPoint ? aimPoint : null;
    if (on) this.cancelFidget();
  }

  setCatchReady(on) {
    this.catchOn = !!on;
  }

  // The box is back in the hands: it squashes 1.2 / 0.8 and springs back; the arms dip.
  catchBox() {
    this.setHolding(true);
    this.catchOn = false;
    this.box.squash.x = 0.2;
    this.box.squash.v = 0;
    this.box.dip.v += 9;
    this.box.lagY.v -= 0.6;
  }

  addEnv(kind, dur, amount) {
    for (const e of this.squashEnv) if (e.kind === kind) { e.t = 0; e.dur = dur; e.amount = amount; return; }
    this.squashEnv.push({ kind, t: 0, dur, amount });
  }

  // Anim Lab: hold a library pose or play a recipe, or go back to the driver (null).
  setLabMode(m) {
    this.labMode = m;
    this.restart = true;
  }

  // Additive hit reaction (thieves, cops).
  flinch() {
    this.impact.t = 99;
    this.addEnv('squash', 0.08, 0.06);
  }

  // ---------- Per frame ----------

  update(dt, d) {
    if (dt <= 0) return;
    dt = Math.min(dt, 0.1);
    const rig = this.rig;
    const dims = this.dims;
    this.time += dt;

    this.measure(dt, d);
    this.updateYaw(dt, d);

    // Which mode are we in?
    this.kickT += dt;
    this.djT += dt;
    let mode = this.resolveMode(d, dt);
    if (mode !== this.mode || this.restart) this.beginMode(mode, d);
    this.modeT += dt;
    this.jumpT += dt;
    this.impact.t += dt;
    this.popIn += dt;

    // 1. Base.
    const A = this.A;
    this.basePose(A, dt, d);

    // 2. Upper body: carry, fidgets, arm overrides.
    const B = this.B;
    copyPose(B, A);
    this.updateCarry(dt, d);
    if (this.opts.carry) {
      blendMasked(B, B, P.carryLow, this.lowW, ARMS_MASK);
      blendMasked(B, B, P.carryWaiter, this.waiterW, RIGHT_ARM_MASK);
    }
    if (this.armPose && this.mode !== 'pose' && this.mode !== 'recipe') {
      blendMasked(B, B, this.armPose, this.opts.armOverride.weight ?? 1, this.opts.armOverride.mask || LEFT_ARM_MASK);
    }
    this.updateUpper(dt, d, B);
    this.updateFidget(dt, d, B);

    // 3. Additive.
    this.additive(dt, d, B);

    // Transition: ease out the offset from the previous pose (measured on the first frame).
    if (this.fadePending) {
      for (let i = 0; i < JOINTS.length; i++) this.off[JOINTS[i]] = this.cur[JOINTS[i]] - B[JOINTS[i]];
      this.fadePending = false;
    }
    if (this.fadeT < 1) {
      this.fadeT = Math.min(1, this.fadeT + dt / this.fadeDur);
      const k = 1 - this.fadeEase(this.fadeT);
      for (let i = 0; i < JOINTS.length; i++) B[JOINTS[i]] += this.off[JOINTS[i]] * k;
    }

    // Overlap: chest, head and arms trail the hips by a frame or three.
    this.snapped = this.snapNext || this.keyImpact;   // (the Anim Lab's pop check skips deliberate snaps)
    if (this.snapNext) {
      copyPose(this.cur, B);
      this.snapNext = false;
    } else {
      followPose(this.cur, B, dt, this.mode === 'dash' ? 2 : 1);
    }

    // 4. Fix-ups.
    const out = this.out;
    copyPose(out, this.cur);
    this.groundIK(dt, d, out);
    limits(out);
    applyPose(rig, out);
    this.updateFlip(dt);
    this.updateSquash(dt);
    this.updateBox(dt, d, out);
    this.updatePlant(dt, out);
    this.updateDanglers(dt);
    this.updateFace(dt, d);
  }

  // Velocity, acceleration (character space), turning rate.
  measure(dt, d) {
    this.vel.set(d.vx || 0, d.vy || 0, d.vz || 0);
    if (this.first) {
      this.prevVel.copy(this.vel);
      this.displayYaw = d.yaw;
      this.yawSpring.x = d.yaw;
      this.yawSpring.v = 0;
      this.lastYaw = d.yaw;
      this.first = false;
    }
    const ax = (this.vel.x - this.prevVel.x) / dt;
    const ay = (this.vel.y - this.prevVel.y) / dt;
    const az = (this.vel.z - this.prevVel.z) / dt;
    this.prevVel.copy(this.vel);
    const sy = Math.sin(this.displayYaw), cy = Math.cos(this.displayYaw);
    const fwd = ax * sy - az * cy;            // forward = (sin yaw, -cos yaw)
    const left = -ax * cy - az * sy;          // left = (-cos yaw, -sin yaw)
    const k = 1 - Math.exp(-22 * dt);         // physics runs at 60 Hz: smooth out the steps
    this.accel.x += (clamp(left, -80, 80) - this.accel.x) * k;
    this.accel.y += (clamp(ay, -80, 80) - this.accel.y) * k;
    this.accel.z += (clamp(fwd, -80, 80) - this.accel.z) * k;

    this.speed = d.speed;
    this.recentTop = Math.max(this.speed, this.recentTop - 5 * dt);
    const dy = angleDelta(this.lastYaw, d.yaw);
    this.lastYaw = d.yaw;
    const rate = -dy / dt / DEG;              // game yaw is clockwise: turning left = decreasing
    this.yawRate += (clamp(rate, -900, 900) - this.yawRate) * (1 - Math.exp(-14 * dt));
    this.yawStep = dy;
  }

  updateYaw(dt, d) {
    const rig = this.rig;
    if (this.yawTurn) {
      const yt = this.yawTurn;
      yt.t += dt;
      const k = ease.outCubic(Math.min(1, yt.t / yt.dur));
      this.displayYaw = yt.from + angleDelta(yt.from, yt.to) * k;
      this.yawSpring.x = this.displayYaw;
      this.yawSpring.v = 0;
      if (yt.t >= yt.dur) this.yawTurn = null;
    } else {
      const goal = this.yawSpring.x + angleDelta(this.yawSpring.x, d.yaw);
      springCritical(this.yawSpring, goal, d.state === 'slide' ? 0.12 : 0.05, dt);
      this.displayYaw = this.yawSpring.x;
    }
    rig.character.rotation.y = Math.PI - this.displayYaw;   // the character faces its local +Z
  }

  resolveMode(d, dt) {
    if (this.labMode) return this.labMode.kind === 'recipe' ? 'recipe' : this.labMode.kind;
    switch (d.state) {
      case 'ground': {
        if (d.crouching) return 'crouch';
        // Stopping hard from a run: brake pose until slow.
        const a = this.accel.z;
        // (not straight after a dash or landing: that speed drop isn't the player braking)
        if (!this.braking && this.mode === 'loco' && this.modeT > 0.2 && this.speed > 2.5 && this.speed < 12.5 && a < -24 && this.recentTop >= 6) this.braking = true;
        if (this.braking) {
          if (this.speed < 2 || a > -4) this.brakeOut += dt; else this.brakeOut = 0;
          if (this.brakeOut > 0.05 || this.speed < 0.5) { this.braking = false; this.brakeOut = 0; }
        }
        return this.braking ? 'brake' : 'loco';
      }
      case 'air':
        if (d.wallSliding) return 'wallSlide';
        if (this.kickT < 0.3) return 'wallKick';
        if (this.djT < 0.35) return 'doubleJump';
        return 'air';
      default:
        return d.state;
    }
  }

  // Starts a mode: works out the blend, snapshots the start pose, resets timers.
  beginMode(mode, d) {
    const from = this.mode;
    this.prevMode = from;
    this.mode = mode;
    this.modeT = 0;
    this.restart = false;
    if (from === 'roll' || this.flipActive) this.endFlip();
    if (mode !== 'loco' && mode !== 'crouch') this.cancelFidget();

    // Recipes blend from where we are: snapshot, no extra offset.
    copyPose(this.start, this.cur);
    let [dur, curve] = blendFor(from, mode);
    if (mode === 'air' && this.jumped && this.jumpT < 0.05) {    // a jump: quick blend into the take-off
      dur = 0.05;
      curve = 'outQuad';
    }
    this.jumped = false;
    if ((from === 'air' || from === 'doubleJump' || from === 'wallKick') && (mode === 'loco' || mode === 'crouch') && this.landSoft) {
      dur = 0.08;
      curve = 'outQuad';
    }
    this.landSoft = false;
    const recipe = mode === 'recipe' ? RECIPES[this.labMode.name] : RECIPES[RECIPE_MODES[mode]];
    if (recipe || mode === 'pose' && this.labMode && this.labMode.snap) dur = 0;
    if (recipe && recipe.keys[0].at === 0) this.snapNext = true;  // impact frames snap
    if (dur <= 0) {
      for (const j of JOINTS) this.off[j] = 0;
      this.fadeT = 1;
      this.fadePending = false;
    } else {
      // Offset = old pose - new pose; measured on the first frame of the new mode.
      this.fadePending = true;
      this.fadeDur = dur;
      this.fadeEase = ease[curve || 'inOutQuad'];
      this.fadeT = 0;
    }

    switch (mode) {
      case 'doubleJump':
        this.startFlip(RECIPES.doubleJump.flip, 0, 350);
        break;
      case 'roll': {
        const f = RECIPES.roll.flip;
        this.startFlip(f, 0, 450);
        break;
      }
      case 'wallKick': {
        // Which side is the wall on after the turn? (The kick poses are for a wall on the left.)
        const nx = d.kickNx || 0, nz = d.kickNz || 0;
        const sy = Math.sin(d.yaw), cy = Math.cos(d.yaw);
        const side = -nx * -cy + -nz * -sy;          // wall direction · character's left
        const turn = angleDelta(this.displayYaw, d.yaw);
        this.wallMirror = Math.abs(side) > 0.15 ? side < 0 : turn < 0;
        this.yawTurn = { from: this.displayYaw, to: d.yaw, t: 0, dur: RECIPES.wallKick.yawTurnMs / 1000 };
        break;
      }
      case 'stumble':
        this.addEnv('squash', 0.08, 0.12);
        break;
      case 'recipe': {
        const r = RECIPES[this.labMode.name];
        if (r && r.flip) this.startFlip(r.flip, r.flip.from || 0, r.flip.to || r.dur);
        if (r && r.stretch && r.stretch.z) this.addEnv('stretchZ', r.stretch.ms / 1000, r.stretch.z - 1);
        if (r && r.stretch && r.stretch.y) this.addEnv('stretchY', r.stretch.ms / 1000, r.stretch.y - 1);
        if (r && r.squash) this.addEnv('squash', r.squash.ms / 1000, 1 - r.squash.y);
        break;
      }
      case 'vault':
      case 'mantle':
        this.startPlant(d, mode);
        break;
      default:
        break;
    }
    if (mode !== 'vault' && mode !== 'mantle') this.plant = null;
  }

  // ---------- Layer 1: base pose ----------

  basePose(A, dt, d) {
    const L = this.loco;
    const tMs = this.modeT * 1000;
    switch (this.mode) {
      case 'loco':
      case 'crouch':
      case 'brake': {
        // Turning on the spot: shuffle the feet round.
        const turning = this.speed < 1 && Math.abs(this.yawRate) > 70 && this.mode === 'loco';
        this.shuffle = damp(this.shuffle, turning ? 1 : 0, 10, dt);
        if (this.shuffle > 0.01) L.phase = (L.phase + Math.abs(this.yawStep) / Math.PI * 0.5 * this.shuffle + 1) % 1;
        L.speed = this.mode === 'crouch' ? Math.min(this.speed, 3) : this.speed;
        L.accelFwd = this.accel.z;
        L.yawRateDeg = this.yawRate;
        L.slopeDeg = d.slopeDeg || 0;
        L.shuffle = this.shuffle;
        locomotionPose(A, L, dt);
        if (this.opts.leanOverride != null) A.spineFwd += this.opts.leanOverride - (L.g.lean || 0);
        // Standing still: blend into the idle pose (with breathing and weight shifts added later).
        this.idleW = 1 - smoothRange(Math.max(this.speed, this.shuffle * 1.5), 0.05, 1.4);
        if (this.idleW > 0) {
          const idle = this.tmp;
          copyPose(idle, P.idle);
          lerpPose(A, A, idle, this.idleW);
        }
        if (this.mode === 'crouch') {
          A.hipsY += P.crouch.hipsY;
          A.hipsZ += P.crouch.hipsZ;
          A.spineFwd += P.crouch.spineFwd;
          A.headDown += P.crouch.headDown;
        } else if (this.mode === 'brake') {
          lerpPose(A, A, P.brake, smoothRange(this.modeT, 0, 0.06));
        }
        break;
      }
      case 'air': {
        const vy = d.vy;
        const t = clamp((vy + 4) / 10, 0, 1);       // vy = -4 m/s -> 0 (fall), vy = +6 m/s -> 1 (rise)
        if (t > 0.5) lerpPose(A, P.apex, P.rise, (t - 0.5) * 2);
        else lerpPose(A, P.fall, P.apex, t * 2);
        if (this.jumpT < 0.1) lerpPose(A, P.takeoff, A, ease.outQuad(this.jumpT / 0.1));
        // Falling a long way: windmill the arms.
        this.fallTime = vy < -1 ? this.fallTime + dt : 0;
        const wm = smoothRange(this.fallTime, 0.8, 1.1);
        if (wm > 0) {
          const s = Math.sin(TAU * 3 * this.time);
          A.shoulderFwdL += 60 * s * wm;
          A.shoulderFwdR -= 60 * s * wm;
          A.shoulderOutL += 15 * wm;
          A.shoulderOutR += 15 * wm;
          A.hipFwdL += 12 * s * wm;
          A.hipFwdR -= 12 * s * wm;
        }
        // Lean into air steering.
        A.bodyRoll -= clamp(this.accel.x * 0.9, -12, 12);
        A.spineFwd += clamp(this.accel.z * 0.4, -6, 8);
        // Popping up onto a low lip: legs tuck while the body catches up.
        this.ledgeW = smoothRange(-(d.stepVisual || 0), 0.12, 0.45);
        if (this.ledgeW > 0) blendMasked(A, A, P.ledgeTuck, this.ledgeW, LOWER_MASK);
        break;
      }
      case 'wallSlide': {
        copyPose(A, P.wallSlide);
        const j = Math.sin(TAU * 12 * this.time);
        A.spineSide += j;
        A.bodyRoll += 0.6 * Math.sin(TAU * 12 * this.time + 1.3);
        A.headDown -= 6;                           // look up the wall
        break;
      }
      case 'slide': {
        const w = ease.outCubic(Math.min(1, this.modeT / 0.1));
        lerpPose(A, this.start, P.slide, w);
        A.bodyRoll -= clamp(this.yawRate * Math.max(this.speed, 4) / 60, -14, 14);  // lean into steering
        A.headYaw += clamp(this.yawRate * 0.08, -15, 15);
        break;
      }
      case 'wallRun': {
        // Running along a wall: the run cycle, with the whole body tilted away from the
        // wall so the feet press on it (the hips roll; the legs swing towards the wall).
        L.speed = Math.max(this.speed, 7);
        L.accelFwd = 0;
        L.yawRateDeg = 0;
        L.slopeDeg = 0;
        L.shuffle = 0;
        locomotionPose(A, L, dt);
        const side = d.wallRunSide || 1;
        const k = ease.outCubic(Math.min(1, this.modeT / 0.12));
        A.bodyRoll += 34 * side * k;
        A.spineSide -= 10 * side * k;
        A.headTilt -= 12 * side * k;
        A.spineFwd += 4;
        // The arm on the wall side reaches out to it now and then.
        if (side > 0) A.shoulderOutL += 18 * k;
        else A.shoulderOutR += 18 * k;
        break;
      }
      case 'climb': {
        // Facing the wall: the hands reach up in turn and the opposite knee lifts with
        // each, one full cycle every 0.9 m climbed. Hanging still freezes the cycle.
        // (With the pizza, the carry layer keeps the right hand up under the box.)
        const ph = TAU * ((d.climbDist || 0) / 0.9);
        const s = Math.sin(ph);
        zeroPoseLike(A);
        A.spineFwd = 6;
        A.headDown = -18;
        A.hipsY = -0.05 + 0.03 * Math.abs(Math.cos(ph));
        A.hipsZ = -0.04;
        A.bodyRoll = 3 * s;
        A.shoulderFwdL = 158 + 16 * s;
        A.shoulderOutL = 12;
        A.elbowL = 35 - 25 * s;
        A.shoulderFwdR = 158 - 16 * s;
        A.shoulderOutR = 12;
        A.elbowR = 35 + 25 * s;
        A.hipFwdL = 50 - 26 * s;
        A.kneeL = 85 - 30 * s;
        A.ankleUpL = 5;
        A.hipFwdR = 50 + 26 * s;
        A.kneeR = 85 + 30 * s;
        A.ankleUpR = 5;
        break;
      }
      case 'water': {
        copyPose(A, P.swim);
        const t = this.time;
        A.shoulderFwdL += 35 * Math.sin(TAU * 2.4 * t);
        A.shoulderOutL += 18 * Math.sin(TAU * 2.4 * t + 1.2);
        A.elbowL += 25 * Math.max(0, Math.sin(TAU * 2.4 * t + 0.6));
        A.hipFwdL += 25 * Math.sin(TAU * 3 * t);
        A.hipFwdR += 25 * Math.sin(TAU * 3 * t + Math.PI);
        A.kneeL += 20 * Math.max(0, Math.sin(TAU * 3 * t + 0.8));
        A.kneeR += 20 * Math.max(0, Math.sin(TAU * 3 * t + 0.8 + Math.PI));
        A.headTilt = 8 * Math.sin(TAU * 1.2 * t);
        A.spineSide = 5 * Math.sin(TAU * 1.2 * t + 0.5);
        A.hipsY = -0.04 + 0.03 * Math.sin(TAU * 1.6 * t);
        break;
      }
      case 'mantle': {
        const scale = 0.35 / Math.max(0.1, d.mantleTime || 0.35);
        sampleRecipe(RECIPES.mantle.keys, tMs * scale, A, this.start);
        break;
      }
      case 'wallKick': {
        sampleRecipe(RECIPES.wallKick.keys, tMs, this.tmp2, this.start);
        if (this.wallMirror) mirrorPose(this.tmp2, A); else copyPose(A, this.tmp2);
        break;
      }
      case 'stunned': {
        copyPose(A, P.idle);
        A.spineSide = 8 * Math.sin(TAU * 1.5 * this.time);
        A.spineFwd = 4 + 8 * Math.cos(TAU * 1.5 * this.time);
        A.headTilt = -10 * Math.sin(TAU * 1.5 * this.time + 0.6);
        A.shoulderOutL += 12;
        A.shoulderOutR += 12;
        break;
      }
      case 'bike': {
        // Seated on the BMX: legs pedal, hands on the bars, lean into turns.
        const ph = TAU * (this.pedal || 0);
        zeroPoseLike(A);
        A.hipsY = 0.12;
        A.spineFwd = 28;
        A.headDown = -20;
        A.hipFwdL = 30 + 35 * Math.sin(ph);
        A.hipFwdR = 30 + 35 * Math.sin(ph + Math.PI);
        A.kneeL = 60 + 40 * Math.cos(ph);
        A.kneeR = 60 + 40 * Math.cos(ph + Math.PI);
        A.ankleUpL = -10;
        A.ankleUpR = -10;
        A.hipOutL = A.hipOutR = 6;
        A.shoulderFwdL = A.shoulderFwdR = 62;
        A.shoulderOutL = A.shoulderOutR = 14;
        A.elbowL = A.elbowR = 28;
        A.bodyRoll = -clamp(this.yawRate * 0.05, -15, 15);
        break;
      }
      case 'pose': {
        const p = P[this.labMode.name] || P.idle;
        if (this.labMode.mirror) mirrorPose(p, A); else copyPose(A, p);
        // Held poses can wobble a joint (claps, head shakes): osc: [{ joint, amp, hz }].
        const osc = this.labMode.osc;
        if (osc) for (let i = 0; i < osc.length; i++) A[osc[i].joint] += osc[i].amp * Math.sin(TAU * osc[i].hz * this.modeT);
        break;
      }
      case 'recipe': {
        const r = RECIPES[this.labMode.name];
        let t = tMs;
        if (r && this.labMode.loop && t > r.dur + 400) {
          this.restart = true;
          t = r.dur + 400;
        }
        if (r) sampleRecipe(r.keys, t, A, this.start);
        if (r && r.wave && t < r.dur) A[r.wave.joint] += r.wave.amp * Math.sin(TAU * r.wave.hz * this.modeT) * smoothRange(t, 100, 250) * (1 - smoothRange(t, r.dur - 200, r.dur));
        if (r && r.bounce && t < r.dur) {
          const b = Math.abs(Math.sin(TAU * r.bounce.hz * 0.5 * this.modeT)) * smoothRange(t, 100, 200) * (1 - smoothRange(t, r.dur - 200, r.dur));
          A.hipsY += r.bounce.amp * b;
          A.chestFwd -= 6 * b;
          A.headDown -= 8 * b;
        }
        if (this.labMode.mirror) { copyPose(this.tmp2, A); mirrorPose(this.tmp2, A); }
        break;
      }
      default: {
        const r = RECIPES[RECIPE_MODES[this.mode]];
        if (r) sampleRecipe(r.keys, tMs, A, this.start);
        else copyPose(A, P.idle);
        break;
      }
    }
    // Deliberately explosive keys (marked impact: true) count as snaps for the Anim Lab.
    const rk = this.mode === 'recipe' ? RECIPES[this.labMode.name] : RECIPES[RECIPE_MODES[this.mode]];
    this.keyImpact = false;
    if (rk) {
      const prevT = tMs - 1000 / 60 * 1.5;
      for (const k of rk.keys) if (k.impact && tMs >= k.prevAt && prevT <= k.prevAt + 1000 / 60) this.keyImpact = true;
    }
    // Hunched or upright cast members.
    if (this.opts.posture && this.mode !== 'pose' && this.mode !== 'recipe' && this.mode !== 'bike') {
      for (let i = 0; i < JOINTS.length; i++) A[JOINTS[i]] += this.posture[JOINTS[i]];
    }
  }

  // ---------- Layer 2: carry and fidgets ----------

  updateCarry(dt, d) {
    if (!this.opts.carry) {
      this.lowW = this.waiterW = 0;
      return;
    }
    let want = CARRY_BY_MODE[this.mode] || 'low';
    const holding = this.box.visible;
    if (this.mode === 'loco') {
      // Hysteresis around 6 m/s so the box doesn't flick between hands.
      if (this.carryMode === 'waiter' ? this.speed > 5.3 : this.speed > 6.5) want = 'waiter';
      else want = 'low';
    }
    if (this.mode === 'pose' || this.mode === 'recipe') want = this.labMode.carry || 'low';
    if (want === 'keep') want = this.carryMode;
    if (holding && this.fidget && (this.fidget.name === 'checkWatch' || this.fidget.name === 'boxSpin')) want = 'waiter';
    if (!holding) want = 'none';         // thrown or delivered: locomotion arms
    this.carryMode = want;
    const rate = dt / 0.15;    // 0.15 s blend between carry modes
    const lowT = want === 'low' ? 1 : 0, waiterT = want === 'waiter' ? 1 : 0;
    this.lowRaw = moveTo(this.lowRaw ?? this.lowW, lowT, rate);
    this.waiterRaw = moveTo(this.waiterRaw ?? this.waiterW, waiterT, rate);
    this.lowW = ease.inOutQuad(this.lowRaw);
    this.waiterW = ease.inOutQuad(this.waiterRaw);
  }

  // Pizza actions (layer 2): delivery aim, throw and lob recipes, reaching for a catch.
  // Standing still, the aim and lob use the whole body (crouch, rise onto the toes);
  // on the move only the upper body, so the legs keep running.
  updateUpper(dt, d, B) {
    const standing = (this.mode === 'loco' ? 1 : 0) * (1 - smoothRange(this.speed, 0.6, 2.5));

    // Aim: lobWindup with a slow 1 Hz bob, eased in and out over 0.12 s.
    this.aimRaw = moveTo(this.aimRaw, this.aimOn ? 1 : 0, dt / 0.12);
    this.aimW = ease.inOutQuad(this.aimRaw);
    if (this.aimW > 0) {
      const a = this.aimPose;
      copyPose(a, P.lobWindup);
      const bob = Math.sin(TAU * this.time);
      a.hipsY += 0.012 * bob;
      a.spineFwd += 2 * bob;
      a.shoulderFwdL += 4 * bob;
      a.shoulderFwdR += 4 * bob;
      blendMasked(B, B, a, this.aimW, UPPER_MASK);
      if (standing > 0) blendMasked(B, B, a, this.aimW * standing, LOB_LEG_MASK);
      B.spineTwist += this.lookYaw * 0.25 * this.aimW;     // the body follows the head round to the target
    }

    // Recipe: starts from the pose it began in (no pop), holds its last key, then
    // blends back out over 0.15 s (inOutQuad).
    const u = this.upper;
    if (u) {
      u.t += dt;
      const r = u.recipe;
      const endT = r.dur / 1000;
      sampleRecipe(r.keys, Math.min(u.t, endT) * 1000, this.upperPose, this.upperStart);
      let w = 1;
      if (u.t > endT) w = 1 - ease.inOutQuad(Math.min(1, (u.t - endT) / 0.15));
      this.upperW = w;
      this.upperLegW = u.name === 'lobRelease' ? standing : 0;
      blendMasked(B, B, this.upperPose, w, UPPER_MASK);
      if (this.upperLegW > 0) blendMasked(B, B, this.upperPose, w * this.upperLegW, LOB_LEG_MASK);
      if (w <= 0) this.upper = null;
    } else {
      this.upperW = 0;
      this.upperLegW = 0;
    }

    // Reaching for the returning box (100 ms before it arrives), then a small dip on the catch.
    this.catchRaw = moveTo(this.catchRaw, this.catchOn ? 1 : 0, dt / 0.1);
    this.catchW = ease.inOutQuad(this.catchRaw) * (1 - this.upperW);
    if (this.catchW > 0) blendMasked(B, B, P.catch, this.catchW, CATCH_MASK);
    springBouncy(this.box.dip, 0, 5, 0.5, dt);
    if (this.box.dip.x !== 0) {
      B.shoulderFwdL -= 5 * this.box.dip.x;
      B.shoulderFwdR -= 5 * this.box.dip.x;
    }
  }

  cancelFidget() {
    if (this.fidget) this.fidget.cancel = true;
  }

  updateFidget(dt, d, B) {
    const canFidget = this.opts.fidgets && this.mode === 'loco' && this.speed < 0.2 && this.shuffle < 0.05 && !this.labMode &&
      !this.aimOn && !this.upper && !this.catchOn;
    this.stillTime = canFidget ? this.stillTime + dt : 0;
    if (!canFidget) this.cancelFidget();
    if (!this.fidget && canFidget) {
      this.fidgetWait -= dt;
      if (this.fidgetWait <= 0 && this.stillTime > 2.5) {
        let list = FIDGETS;
        if (!this.opts.carry || !this.box.visible) list = ['lookAround', 'checkWatch'];
        this.fidget = { name: list[Math.floor(this.rand() * list.length)], t: 0, cancel: false };
        this.fidget.dur = FIDGET_TIME[this.fidget.name];
        this.fidgetWait = 6 + this.rand() * 4;     // every 6-10 s
      }
    }
    const f = this.fidget;
    if (!f) {
      this.fidgetW = 0;
      return;
    }
    f.t += dt;
    // Weight: eased in over 0.25 s, out over the last 0.3 s; any input cancels it in 0.1 s.
    if (f.cancel) {
      this.fidgetW = Math.max(0, this.fidgetW - dt / 0.1);
      if (this.fidgetW <= 0) this.fidget = null;
    } else {
      this.fidgetW = smoothRange(f.t, 0, 0.25) * (1 - smoothRange(f.t, f.dur - 0.3, f.dur));
      if (f.t >= f.dur) this.fidget = null;
    }
    const w = this.fidgetW;
    if (w <= 0 || !this.fidget) return;
    switch (f.name) {
      case 'lookAround': {
        // Head sweeps left, holds, sweeps right, back to the front.
        const u = f.t / f.dur;
        const yaw = 40 * (u < 0.35 ? ease.inOutQuad(u / 0.35) : u < 0.8 ? 1 - 2 * ease.inOutQuad((u - 0.35) / 0.45) : -1 + ease.inOutQuad((u - 0.8) / 0.2));
        B.headYaw += yaw * 0.7 * w;
        B.chestTwist += yaw * 0.3 * w;
        B.headDown -= 4 * w;
        this.fidgetLook = yaw * w;
        break;
      }
      case 'checkWatch':
        blendMasked(B, B, P.checkWatch, w, CHECK_MASK);
        break;
      case 'boxSpin':
        blendMasked(B, B, P.boxSpin, w, SPIN_MASK);
        break;
      case 'stretch': {
        const u = f.t / f.dur;
        const s = Math.sin(Math.PI * u);
        blendMasked(B, B, P.stretch, w, STRETCH_MASK);
        B.spineSide += 8 * Math.sin(TAU * u) * w;
        B.hipsY += 0.01 * s * w;
        break;
      }
      default:
        break;
    }
  }

  // ---------- Layer 3: additive ----------

  additive(dt, d, B) {
    const idle = this.idleW * (this.mode === 'loco' ? 1 : 0);
    // Breathing (3.5 s cycle): chest lifts and shoulders rise on each inhale.
    const breath = Math.sin(TAU * this.time / 3.5);
    const bw = Math.max(idle, this.mode === 'pose' ? 1 : 0, this.mode === 'stunned' ? 1 : 0);
    if (bw > 0) {
      B.chestFwd += (-1.5 + 1.5 * breath) * bw;
      B.shoulderOutL += (0.5 + 0.5 * breath) * bw;
      B.shoulderOutR += (0.5 + 0.5 * breath) * bw;
      B.headDown += 0.8 * breath * bw;
    }
    // Weight shifts every 4-8 s.
    const sh = this.shift;
    sh.next -= dt;
    if (sh.next <= 0) {
      sh.next = 4 + this.rand() * 4;
      sh.tRoll = (this.rand() * 2 - 1) * 2;
      sh.tZ = (this.rand() * 2 - 1) * 0.02;
    }
    sh.roll = damp(sh.roll, sh.tRoll, 3, dt);
    sh.z = damp(sh.z, sh.tZ, 3, dt);
    if (idle > 0) {
      B.bodyRoll += sh.roll * idle;
      B.hipsZ += sh.z * idle;
      B.spineSide -= sh.roll * 0.6 * idle;
      B.headTilt += wobble(this.time * 0.6, this.opts.seed) * 2.5 * idle;
    }

    // Landing: snap to the land pose (weighted by impact), hold 50 ms, spring back over 150 ms.
    const im = this.impact;
    if (im.t < 0.2 && (this.mode === 'loco' || this.mode === 'crouch' || this.mode === 'brake')) {
      const fast = im.fast;
      const hold = 0.05, back = fast ? 0.1 : 0.15;
      // (running on: legs only, a quick smooth recovery so the stride isn't kicked)
      const u = Math.min(1, (im.t - hold) / back);
      const k = im.t < hold ? 1 : 1 - (fast ? ease.inOutQuad(u) : ease.outBack(u));
      const w = k * (im.amount / 0.18);
      blendMasked(B, B, P.land, w, fast ? LOWER_MASK : LAND_MASK);
    }
    springBouncy(this.hipsSpring, 0, 6, 0.5, dt);
    B.hipsY += this.hipsSpring.x * 0.6;

    // Look-at: head 70%, chest 30%, damped (the eyes lead in updateFace).
    this.updateLook(dt, d, B);
  }

  updateLook(dt, d, B) {
    let yaw = 0, pitch = 0;
    const lookAt = this.lookTarget || (this.aimW > 0.01 ? this.aimPoint : null);
    if (lookAt) {
      // World target into character space.
      const rig = this.rig;
      _v.copy(lookAt);
      rig.character.worldToLocal(_v);
      _v.y -= this.dims.headTop - 0.25;
      yaw = Math.atan2(_v.x, _v.z) / DEG;
      pitch = -Math.atan2(_v.y, Math.hypot(_v.x, _v.z)) / DEG;
    } else if (this.speed > 1 && (this.mode === 'loco' || this.mode === 'air' || this.mode === 'slide')) {
      // Into the turn: where we're going relative to where the body faces.
      const heading = Math.atan2(d.vx, -d.vz);
      yaw = -angleDelta(this.displayYaw, heading) / DEG;
      yaw += clamp(this.yawRate * 0.12, -25, 25);
    } else if (this.mode === 'wallSlide') {
      pitch = -20;
    }
    if (this.fidget && this.fidget.name === 'lookAround') yaw += this.fidgetLook || 0;
    yaw = clamp(yaw, -70, 70);
    pitch = clamp(pitch, -35, 35);
    this.eyeYaw = yaw;
    this.eyePitch = pitch;
    if (this.fidget && this.fidget.name === 'lookAround') yaw -= this.fidgetLook || 0; // already in the pose
    this.lookYaw = damp(this.lookYaw, yaw, 8, dt);
    this.lookPitch = damp(this.lookPitch, pitch, 8, dt);
    B.headYaw += this.lookYaw * 0.7;
    B.chestTwist += this.lookYaw * 0.3;
    B.headDown += this.lookPitch * 0.8;
  }

  // ---------- Layer 4: fix-ups ----------

  // Feet stay on the ground.
  // Walking and jogging (below ~5 m/s): each foot follows a designed path. In stance it
  // is fixed to the ground (moving back at exactly the ground speed); in the swing it
  // leaves and lands with matching speed on a soft arc. The legs are solved with IK.
  // Faster, the guide's sine cycle takes over (a stance is only 2-3 frames long and the
  // cycle's own foot speed matches the ground). Any foot that would sink is lifted
  // onto the ground, step-ups included, and a tilted toe or heel counts.
  groundIK(dt, d, p) {
    const m = this.mode;
    const grounded = m === 'loco' || m === 'crouch' || m === 'brake' || m === 'stunned' ||
      (m === 'pose' && this.labMode.ground !== false);
    this.groundW = moveTo(this.groundW, grounded ? 1 : 0, dt / 0.12);
    const walking = m === 'loco' || m === 'crouch';
    const slowEnough = 1 - smoothRange(this.speed, 4.5, 6.5);
    this.plantW = moveTo(this.plantW ?? 1, walking ? (1 - this.shuffle) * slowEnough : 0, dt / 0.1);
    if (this.groundW <= 0) {
      this.pelvis.x = 0;
      this.pelvis.v = 0;
      return;
    }
    const D = this.dims;
    const a = D.thighLen, b = D.shinLen;
    const lift = Math.max(0, -(d.stepVisual || 0));          // ground is this much above the drawn feet
    const floor = D.ankleH + lift;
    const pitch = p.bodyPitch;
    const L0 = this.loco;
    const cycle = L0.cycleLen || 1.1;
    // Ground height under the feet, in the drawn root's space. A planted foot keeps the
    // height of the spot it stands on in the world (so step-ups and slopes lift only the
    // swinging foot); a swinging foot aims for the ground under the player.
    const groundRel = lift;
    const rootY = (d.y ?? 0) + (d.stepVisual || 0);
    const dRoot = this.groundW >= 1 && this.prevRootY !== undefined ? rootY - this.prevRootY : 0;
    this.prevRootY = rootY;
    for (const F of this.feet) {
      if (F.planted) F.floor -= dRoot;
      if (!F.planted || Math.abs(F.floor - groundRel) > 0.6) F.floor = groundRel;
    }
    const hw = clamp(0.27 * D.H / cycle, 0.1, 0.25);          // stance half-width (phase)
    const swingLift = lerp(0.10, 0.16, smoothRange(this.speed, 1, 5)) * D.H;
    const W = this.plantW;
    const T = this.footT;
    let hipY = D.hipsRestY + p.hipsY + D.hipJointY;
    let drop = 0;
    for (let s = 0; s < 2; s++) {
      const L = s === 0;
      const hf = L ? p.hipFwdL : p.hipFwdR;
      const kn = L ? p.kneeL : p.kneeR;
      const au = L ? p.ankleUpL : p.ankleUpR;
      const a1 = (hf - pitch) * DEG, a2 = (hf - kn - pitch) * DEG;
      const z = a * Math.sin(a1) + b * Math.sin(a2);
      const y = hipY - (a * Math.cos(a1) + b * Math.cos(a2));   // ankle height above the ground
      let tilt = pitch - hf + kn - au;                            // foot tilt, + = toes down (deg)
      let tz = z, ty = y;
      let stanceW = 0;
      if (W > 0) {
        const pl = L ? L0.phase : (L0.phase + 0.5) % 1;
        let pz, py, ptilt;
        const F = this.feet[s];
        if (Math.abs(pl - 0.5) <= hw) {
          // Planted. It moves back by exactly the ground's travel (so it can't slide, even
          // while the gait changes), and rolls heel to toe: heel strike, flat, up on the toes.
          const q = (pl - (0.5 - hw)) / (2 * hw);
          if (!F.planted) { F.planted = true; F.z = (0.5 - pl) * cycle; }
          else F.z -= this.speed * dt;
          pz = F.z;
          ptilt = -14 * (1 - smoothRange(q, 0, 0.25)) + 38 * smoothRange(q, 0.6, 1);
          py = footFloorFor(ptilt, D, F.floor);
          stanceW = 1;
        } else {
          F.planted = false;
          F.floor = groundRel;
          let u = pl - (0.5 + hw);
          if (u < 0) u += 1;
          u /= 1 - 2 * hw;                                         // 0 = lift-off, 1 = touch-down
          const tan = -0.6 * (1 - 2 * hw) * cycle;                 // leaves and lands near ground speed
          const u2 = u * u, u3 = u2 * u;
          pz = (2 * u3 - 3 * u2 + 1) * -hw * cycle + (u3 - 2 * u2 + u) * tan + (-2 * u3 + 3 * u2) * hw * cycle + (u3 - u2) * tan;
          ptilt = 38 * (1 - smoothRange(u, 0, 0.5)) - 14 * smoothRange(u, 0.6, 1);   // toes down after lift-off, up for the heel strike
          py = footFloorFor(ptilt, D, lift) + swingLift * 0.5 * (1 - Math.cos(TAU * u));
        }
        // Standing still: feet settle under the hips.
        const iw = this.idleW;
        pz = lerp(pz, z, iw);
        py = lerp(py, floor, iw);
        ptilt = lerp(ptilt, 0, iw);
        stanceW = lerp(stanceW, 1, iw);
        tz = lerp(z, pz - p.hipsZ * (1 - iw), W);
        ty = lerp(y, py, W);
        tilt = lerp(tilt, ptilt, W);
      }
      if (L) L0.stanceL = stanceW * W; else L0.stanceR = stanceW * W;
      // Never sink: a tilted foot needs its ankle higher, or the toe (or heel) digs in.
      ty = smoothMax(ty, footFloorFor(tilt, D, lift), 0.03);
      // Can the leg reach it? If not, the hips must come down (feet near the ground only).
      const reach = 0.97 * (a + b);
      const maxHip = ty + Math.sqrt(Math.max(0, reach * reach - tz * tz));
      const near = 1 - smoothRange(ty - floor, 0.02, 0.08);
      drop = Math.max(drop, (hipY - maxHip) * near * W);
      T[s].z = tz; T[s].y = ty; T[s].tilt = tilt; T[s].hf = hf; T[s].kn = kn; T[s].au = au;
      T[s].solve = !(Math.abs(tz - z) < 1e-4 && Math.abs(ty - y) < 1e-4 && W <= 0);
    }
    // Pelvis drop (the guide's foot planting): hips come down as far as the planted feet need.
    springCritical(this.pelvis, clamp(drop, 0, 0.15 * D.H), 0.04, dt);
    const pd = Math.max(0, this.pelvis.x);
    p.hipsY -= pd;
    hipY -= pd;
    const w = this.groundW;
    for (let s = 0; s < 2; s++) {
      const t = T[s];
      if (!t.solve) continue;
      const L = s === 0;
      limbIK2D(t.z, hipY - t.y, a, b, true, _ik);
      const nhf = _ik.upperFwd + pitch, nk = _ik.flex;
      const nau = -(nhf - nk - pitch) - t.tilt;                   // foot at the wanted tilt
      if (L) {
        p.hipFwdL = lerp(t.hf, nhf, w);
        p.kneeL = lerp(t.kn, nk, w);
        p.ankleUpL = lerp(t.au, nau, w);
      } else {
        p.hipFwdR = lerp(t.hf, nhf, w);
        p.kneeR = lerp(t.kn, nk, w);
        p.ankleUpR = lerp(t.au, nau, w);
      }
    }
  }

  startFlip(f, fromMs, toMs) {
    const D = this.dims;
    const pivot = (f.pivotY || 0.9) * D.H;
    this.flipActive = { turns: f.turns, ease: ease[f.ease || 'inOutQuad'], from: fromMs / 1000, to: toMs / 1000, lift: f.lift || 0 };
    // Pivot changes happen together, so nothing visibly jumps.
    this.rig.flip.position.y = pivot;
    this.rig.body.position.y = -pivot;
  }

  endFlip() {
    const rig = this.rig;
    this.flipActive = null;
    rig.flip.rotation.x = 0;                // reset exactly
    rig.flip.position.y = this.dims.flipY;
    rig.body.position.y = -this.dims.flipY;
    this.rootLift = 0;
  }

  updateFlip() {
    const f = this.flipActive;
    if (!f) return;
    const t = this.modeT;
    const u = clamp((t - f.from) / (f.to - f.from), 0, 1);
    this.rig.flip.rotation.x = TAU * f.turns * f.ease(u);   // + x tips the top forward: a front flip
    this.rootLift = f.lift ? f.lift * 4 * u * (1 - u) : 0;
    if (t >= f.to) this.endFlip();
  }

  updateSquash(dt) {
    let sy = 1, sz = 1;
    for (let i = this.squashEnv.length - 1; i >= 0; i--) {
      const e = this.squashEnv[i];
      e.t += dt;
      const u = e.t / e.dur;
      if (u >= 1) {
        this.squashEnv.splice(i, 1);
        continue;
      }
      if (e.kind === 'squash') {
        // Snap, hold briefly, recover with a little overshoot.
        const k = u < 0.25 ? 1 : 1 - ease.outBack((u - 0.25) / 0.75);
        sy *= 1 - e.amount * k;
      } else if (e.kind === 'stretchY') {
        sy *= 1 + e.amount * (1 - ease.outQuad(u));
      } else if (e.kind === 'stretchZ') {
        sz *= 1 + e.amount * (1 - ease.outQuad(u));
      }
    }
    // Volume stays 1: y-squash widens x and z, z-stretch thins x and y.
    let pop = 1;
    if (this.popIn < 0.25) pop = Math.max(0.001, ease.outBack(this.popIn / 0.25));   // respawn: 0 -> 1.1 -> 1
    if (sy === 1 && sz === 1) {
      this.rig.squash.scale.set(pop, pop, pop);             // exactly 1 when nothing is active
    } else {
      this.rig.squash.scale.set(pop / Math.sqrt(sy * sz), pop * sy / Math.sqrt(sz), pop * sz / Math.sqrt(sy));
    }
  }

  updateBox(dt, d, p) {
    const rig = this.rig;
    if (!rig.box || !this.opts.carry) return;
    const D = this.dims;
    const box = this.box;
    rig.box.group.visible = box.visible;

    // Waiter carry: the box rides on the right palm. Where is the hand? (chest space)
    rig.shoulderR.updateMatrix();
    rig.elbowR.updateMatrix();
    rig.wristR.updateMatrix();
    _m.multiplyMatrices(rig.shoulderR.matrix, rig.elbowR.matrix).multiply(rig.wristR.matrix);
    this.handTip.set(0, -D.handLen - 0.01, 0).applyMatrix4(_m);

    const T = this.boxTarget;
    T.set(0, 0.02 * D.H, 0.36);                                     // two-hand carry
    const ww = this.waiterW;
    if (ww > 0) {
      _v.copy(this.handTip);
      _v.y += 0.034;
      _v.z += 0.03;
      T.lerp(_v, ww);
    }
    const f = this.fidget;
    let spin = 0;
    if (f && this.fidgetW > 0) {
      if (f.name === 'stretch') {
        _v.set(0, 0.68 * D.H, 0.08);
        T.lerp(_v, this.fidgetW);
      } else if (f.name === 'boxSpin') {
        T.y += 0.05 * this.fidgetW;                                 // up on one finger
        spin = 6 * this.fidgetW;                                    // rad/s
      }
    }
    if (this.mode === 'water') T.y += 0.12;                         // keep it out of the water!

    // Pizza actions: the box stays in the throwing hand through the wind-up, and
    // between both hands while aiming and lobbing.
    const u = this.upper;
    const throwGrip = u && u.name === 'throw' ? this.upperW : 0;
    const lobGrip = Math.max(this.aimW, u && u.name === 'lobRelease' ? this.upperW : 0);
    if (throwGrip > 0) {
      _v.copy(this.handTip);
      _v.y += 0.034;
      T.lerp(_v, throwGrip);
    }
    if (lobGrip > 0) {
      rig.shoulderL.updateMatrix();
      rig.elbowL.updateMatrix();
      rig.wristL.updateMatrix();
      _m.multiplyMatrices(rig.shoulderL.matrix, rig.elbowL.matrix).multiply(rig.wristL.matrix);
      this.handTipL.set(0, -D.handLen - 0.01, 0).applyMatrix4(_m);
      _v.copy(this.handTip).add(this.handTipL).multiplyScalar(0.5);
      T.lerp(_v, lobGrip);
    }
    const grip = Math.max(throwGrip, lobGrip);

    // Damp towards the target, then springs make it lag and wobble with the body.
    const k = 1 - Math.exp(-14 * dt);
    box.pos.lerp(T, ww > 0.98 || grip > 0.5 ? 1 - Math.exp(-30 * dt) : k);
    const acc = this.accel;
    springBouncy(box.lagZ, clamp(-acc.z * 0.004, -0.06, 0.06), 3, 0.45, dt);
    springBouncy(box.lagY, clamp(-acc.y * 0.002, -0.05, 0.05), 3, 0.45, dt);
    springBouncy(box.tilt, clamp(acc.z * 0.01, -0.3, 0.3), 3, 0.45, dt);
    springBouncy(box.roll, clamp(-acc.x * 0.008, -0.25, 0.25), 3, 0.45, dt);
    rig.boxAnchor.position.set(box.pos.x, box.pos.y + box.lagY.x, box.pos.z + box.lagZ.x);
    if (spin > 0) box.spin += spin * dt;
    else box.spin = damp(box.spin, Math.round(box.spin / TAU) * TAU, 6, dt);
    rig.boxAnchor.rotation.set(box.tilt.x, box.spin, box.roll.x);

    // Lid flaps open on hard landings, then bangs shut (it can't go below closed).
    springBouncy(box.lid, 0, 5, 0.35, dt);
    if (box.lid.x < 0) {
      box.lid.x = 0;
      box.lid.v = -box.lid.v * 0.3;
    }
    if (box.lid.x > 1.1) box.lid.x = 1.1;
    rig.box.lid.rotation.x = -box.lid.x;

    // Catch squash: 1.2 / 0.8, then a spring back to 1.
    springBouncy(box.squash, 0, 6, 0.4, dt);
    const sq = box.squash.x;
    if (Math.abs(sq) < 1e-4 && Math.abs(box.squash.v) < 1e-3) {
      box.squash.x = 0;
      box.squash.v = 0;
    }
    rig.box.group.scale.set(1 + sq, 1 - sq, 1 + sq);

    // Two-hand carry: hands IK'd onto the box edges (not while an action has the arms).
    const lw = this.lowW * (1 - this.upperW) * (1 - this.aimW) * (1 - this.catchW);
    if (lw > 0.001) {
      rig.boxAnchor.updateMatrix();
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? 1 : -1;
        _v.set(side * 0.20, -0.03, 0.05).applyMatrix4(rig.boxAnchor.matrix);   // where the wrist goes
        armIK3(D.shoulderX, D.shoulderY, 0, _v.x * side, _v.y, _v.z, 0.55, -0.55, -0.6, D.upperArm, D.foreArm, _ik2);
        const wgt = lw * (s === 1 ? 1 - ww : 1);
        if (s === 0) {
          p.shoulderFwdL = lerp(p.shoulderFwdL, _ik2.fwd, wgt);
          p.shoulderOutL = lerp(p.shoulderOutL, _ik2.out, wgt);
          p.shoulderTwistL = lerp(p.shoulderTwistL, _ik2.twist, wgt);
          p.elbowL = lerp(p.elbowL, _ik2.elbow, wgt);
        } else {
          p.shoulderFwdR = lerp(p.shoulderFwdR, _ik2.fwd, wgt);
          p.shoulderOutR = lerp(p.shoulderOutR, _ik2.out, wgt);
          p.shoulderTwistR = lerp(p.shoulderTwistR, _ik2.twist, wgt);
          p.elbowR = lerp(p.elbowR, _ik2.elbow, wgt);
        }
      }
      applyPose(rig, p);
    }
  }

  // Vault and mantle: the left hand plants on the obstacle top and stays put in the world.
  startPlant(d, mode) {
    if (d.plantX === undefined) {
      this.plant = null;
      return;
    }
    this.plant = { world: new THREE.Vector3(d.plantX, d.plantY, d.plantZ), mode };
  }

  updatePlant(dt, p) {
    const pl = this.plant;
    if (!pl) return;
    const rig = this.rig;
    const D = this.dims;
    const t = this.modeT;
    const w = pl.mode === 'vault'
      ? smoothRange(t, 0.02, 0.07) * (1 - smoothRange(t, 0.17, 0.24))
      : smoothRange(t, 0.02, 0.08) * (1 - smoothRange(t, 0.24, 0.33));
    if (w <= 0) return;
    rig.character.updateMatrixWorld(true);
    _m2.copy(rig.chest.matrixWorld).invert();
    _v.copy(pl.world).applyMatrix4(_m2);       // target in chest space
    _v.y += 0.06;                               // wrist sits above the palm
    armIK3(D.shoulderX, D.shoulderY, 0, _v.x, _v.y, _v.z, 0.6, -0.2, -0.7, D.upperArm, D.foreArm, _ik2);
    p.shoulderFwdL = lerp(p.shoulderFwdL, _ik2.fwd, w);
    p.shoulderOutL = lerp(p.shoulderOutL, _ik2.out, w);
    p.shoulderTwistL = lerp(p.shoulderTwistL, _ik2.twist, w);
    p.elbowL = lerp(p.elbowL, Math.min(150, _ik2.elbow), w);
    applyPose(rig, p);
  }

  // Loose parts lag: cap brim, hoods, tails, ties.
  updateDanglers(dt) {
    const acc = this.accel;
    const vy = this.vel.y;
    for (const g of this.rig.danglers) {
      if (g.kind === 'brim') {
        // Flips up when accelerating forward or falling fast, then wobbles back.
        springBouncy(g.s, clamp(acc.z * 0.02 - vy * 0.01, -0.5, 0.6), 4, 0.3, dt);
        g.node.rotation.x = -g.s.x;
      } else {
        const gain = g.gain || 1;
        if (!g.sz) g.sz = { x: 0, v: 0 };
        springBouncy(g.s, clamp((acc.z * 0.018 + vy * 0.01 + acc.y * 0.004) * gain, -(g.limit || 0.9), g.limit || 0.9), g.freq || 2.5, g.zeta || 0.35, dt);
        springBouncy(g.sz, clamp(-acc.x * 0.015 * gain, -(g.limit || 0.9), g.limit || 0.9), g.freq || 2.5, g.zeta || 0.35, dt);
        g.node.rotation.x = (g.baseX || 0) + g.s.x * (g.sign || 1);
        g.node.rotation.z = (g.baseZ || 0) + g.sz.x;
      }
    }
  }

  // ---------- Faces ----------

  updateFace(dt, d) {
    const face = this.rig.face;
    if (!face) return;
    this.exprHold -= dt;
    let e;
    if (this.faceOverride) e = this.faceOverride;
    else if (!this.opts.expressions) e = 'neutral';
    else if (this.exprHold > 0) e = this.expr;
    else {
      const m = this.mode;
      this.airTime = m === 'air' || m === 'doubleJump' || m === 'wallKick' ? this.airTime + dt : 0;
      if (m === 'water') e = 'shocked';
      else if (m === 'stunned') e = 'dizzy';
      else if (m === 'stumble') e = this.modeT < 0.35 ? 'shocked' : 'neutral';
      else if (this.fallTime > 1) e = 'shocked';
      else if (this.aimOn || this.upper || this.catchOn) e = 'focused';
      else if (this.fidget && !this.fidget.cancel) e = this.fidget.name === 'boxSpin' || this.fidget.name === 'stretch' ? 'happy' : this.fidget.name === 'checkWatch' ? 'focused' : 'neutral';
      else if (m === 'slide' || m === 'dash' || m === 'wallKick' || m === 'doubleJump' || m === 'wallRun' || d.animeRun || this.speed > 12) e = 'determined';
      else if (this.speed > 5 || m === 'air' || m === 'wallSlide' || m === 'vault' || m === 'mantle' || m === 'roll' || m === 'climb') e = 'focused';
      else e = 'neutral';
    }
    face.set(e, !!this.faceOverride);
    // Eyes lead the head: they look straight at the target while the head catches up.
    face.look(this.eyeYaw / 45, -(this.eyePitch || 0) / 35);
    face.update(dt);
  }
}

// Masks for the idle fidgets.
const CHECK_MASK = { headDown: 1, headYaw: 1, headTilt: 1, chestTwist: 1, shoulderFwdL: 1, shoulderOutL: 1, shoulderTwistL: 1, elbowL: 1 };
const SPIN_MASK = { headDown: 1, headTilt: 1, spineSide: 1, shoulderFwdL: 1, shoulderOutL: 1, shoulderTwistL: 1, elbowL: 1 };
// Standing aim and lob: the hips dip and rise and the ankles roll; the foot IK bends
// the knees, so the planted feet stay put.
const LOB_LEG_MASK = { hipsY: 1, ankleUpL: 1, ankleUpR: 1 };
const CATCH_MASK = { spineFwd: 0.6, shoulderFwdL: 1, shoulderOutL: 1, shoulderTwistL: 1, elbowL: 1,
  shoulderFwdR: 1, shoulderOutR: 1, shoulderTwistR: 1, elbowR: 1 };
const STRETCH_MASK = { hipsY: 1, spineFwd: 1, spineSide: 1, chestFwd: 1, headDown: 1, headTilt: 1, ankleUpL: 1, ankleUpR: 1 };
const LAND_MASK = Object.fromEntries(JOINTS.map((j) => [j, 1]));
for (const j of Object.keys(ARMS_MASK)) LAND_MASK[j] = 0.5;

// max(a, b) with the corner rounded over k (exactly max when they're far apart).
function smoothMax(a, b, k) {
  const d = a - b;
  if (d > k) return a;
  if (d < -k) return b;
  return b + (d + k) * (d + k) / (4 * k);
}

// Joint limits (rule 16): knees and elbows 0-150°, ankles -60 (toes down) to +50°.
// Ankles saturate softly so a fast-moving foot eases into its limit instead of stopping dead.
function limits(p) {
  p.kneeL = clamp(p.kneeL, 0, 150); p.kneeR = clamp(p.kneeR, 0, 150);
  p.elbowL = clamp(p.elbowL, 0, 150); p.elbowR = clamp(p.elbowR, 0, 150);
  p.ankleUpL = softLimit(p.ankleUpL, -60, 50, 15); p.ankleUpR = softLimit(p.ankleUpR, -60, 50, 15);
}
function softLimit(v, lo, hi, k) {
  if (v > hi - k) return hi - k + k * Math.tanh((v - (hi - k)) / k);
  if (v < lo + k) return lo + k - k * Math.tanh((lo + k - v) / k);
  return v;
}

// Lowest the ankle can be with the foot tilted (+ = toes down) without the toe or heel digging in.
function footFloorFor(tiltDeg, D, lift) {
  const t = tiltDeg * DEG;
  return lift + D.ankleH * Math.cos(t) + (t > 0 ? 0.185 : 0.085) * Math.abs(Math.sin(t));
}

function moveTo(x, target, step) {
  return x < target ? Math.min(target, x + step) : Math.max(target, x - step);
}

function zeroPoseLike(p) {
  for (let i = 0; i < JOINTS.length; i++) p[JOINTS[i]] = 0;
}

export { UPPER_MASK };

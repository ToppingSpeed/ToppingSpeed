// Topping Speed Anim Lab (docs/ANIMATION_GUIDE.md, "The Anim Lab").
// Inspect every character, pose and move slowly from any angle, using the game's
// own rig, pose, recipe and animator modules. Not linked from the game.
//
// Simulation runs at a fixed 60 Hz and keeps a history of every frame, so playback
// can be slowed to 0.1x (smoothly interpolated), paused and stepped frame by frame
// in both directions. The view runs 4 frames behind the simulation so the onion
// skin can show frames ahead as well as behind.

import * as THREE from '../lib/three.module.js';
import { buildCharacter, makeBlobShadow, placeBlobShadow } from '../js/anim/build.js';
import { CharacterAnimator } from '../js/anim/animator.js';
import { POSES } from '../js/anim/poses.js';
import { P, RECIPES } from '../js/anim/recipes.js';
import { JOINTS, makePose, copyPose, poseToJS } from '../js/anim/pose.js';
import { CAST, COURIER, buildCastMember, pedestrianEntry } from '../js/anim/cast.js';
import { PROPS, makeBMX } from '../js/anim/props.js';
import { EXPRESSIONS } from '../js/anim/face.js';
import { MOVES, makeMoveState, driverFrom, stepVisualDecay } from './labmoves.js';

const DT = 1 / 60;
const HIST = 360;          // frames of history (6 s)
const DELAY = 4;           // view runs this many frames behind the simulation
const TRAIL = 30;          // 0.5 s motion trails
const DEG = Math.PI / 180;

// ---------- Renderer, scene, lights ----------

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;          // keeps the toon colours punchy
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.autoClear = false;

const scene = new THREE.Scene();
const BG = new THREE.Color(0x3b2f52);
scene.background = BG;
scene.add(new THREE.HemisphereLight(0xffe8d6, 0x6a4c93, 0.9));
const sun = new THREE.DirectionalLight(0xffd6a5, 1.6);
sun.position.set(4, 8, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 30 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

const world = new THREE.Group();          // ground, grid, height bar, obstacles
scene.add(world);
const groundMat = new THREE.MeshToonMaterial({ color: 0x4a3d63 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
world.add(ground);
const grid = new THREE.GridHelper(60, 120, 0x8a78ad, 0x5d4d7d);   // 0.5 m lines
grid.position.y = 0.002;
world.add(grid);
const heightBar = new THREE.Group();
{
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.8, 0.03), new THREE.MeshBasicMaterial({ color: 0xffc93c }));
  bar.position.y = 0.9;
  heightBar.add(bar);
  for (let i = 1; i <= 18; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(i % 5 === 0 ? 0.14 : 0.07, 0.008, 0.008), new THREE.MeshBasicMaterial({ color: 0xffc93c }));
    t.position.set(0.03, i * 0.1, 0);
    heightBar.add(t);
  }
  heightBar.add(label('1.8 m', 0.2, 1.86));
  heightBar.position.set(-1.1, 0, 0);
}
world.add(heightBar);
const obstacles = new THREE.Group();
world.add(obstacles);
const water = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.45, depthWrite: false }));
water.rotation.x = -Math.PI / 2;
water.position.y = -0.4;
water.visible = false;
world.add(water);

function label(text, x, y) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 48;
  const g = c.getContext('2d');
  g.fillStyle = '#ffc93c';
  g.font = '700 30px Fredoka, sans-serif';
  g.fillText(text, 4, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.scale.set(0.4, 0.15, 1);
  s.position.set(x + 0.1, y, 0);
  return s;
}

// ---------- Cameras and views ----------

const persp = new THREE.PerspectiveCamera(35, 1, 0.05, 200);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 100);
const p40cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 100);
const view = { name: 'orbit', yaw: 0.65, pitch: 0.12, dist: 5.2, orthoH: 2.8, target: new THREE.Vector3(0, 0.9, 0) };
let camera = persp;

function placeCamera() {
  const t = view.target;
  const W = canvas.clientWidth, H = canvas.clientHeight;
  const aspect = W / Math.max(1, H);
  if (view.name === 'orbit' || view.name === 'back') {
    camera = persp;
    persp.aspect = aspect;
    if (view.name === 'back') {
      // The game camera: 5.5 m behind, aimed 1.8 m above the feet, 12° down.
      const yaw = subject.rig ? subject.rig.character.rotation.y + (subject.turntable ? subject.turntable.rotation.y : 0) : 0;
      const p = 12 * DEG;
      const ax = t.x, ay = t.y - 0.9 + 1.8, az = t.z;
      persp.fov = 70;
      persp.position.set(ax - Math.sin(yaw) * 5.5 * Math.cos(p), ay + 5.5 * Math.sin(p), az - Math.cos(yaw) * 5.5 * Math.cos(p));
      persp.lookAt(ax, ay, az);
    } else {
      persp.fov = 35;
      const cp = Math.cos(view.pitch);
      persp.position.set(t.x + Math.sin(view.yaw) * cp * view.dist, t.y + Math.sin(view.pitch) * view.dist, t.z + Math.cos(view.yaw) * cp * view.dist);
      persp.lookAt(t);
    }
    persp.updateProjectionMatrix();
  } else {
    camera = ortho;
    const h = view.orthoH;
    ortho.top = h / 2; ortho.bottom = -h / 2;
    ortho.left = -h / 2 * aspect; ortho.right = h / 2 * aspect;
    ortho.updateProjectionMatrix();
    if (view.name === 'side') ortho.position.set(t.x - 20, t.y, t.z);
    else if (view.name === 'front') ortho.position.set(t.x, t.y, t.z + 20);
    else ortho.position.set(t.x, t.y + 20, t.z + 0.001);
    ortho.up.set(0, view.name === 'top' ? 0 : 1, view.name === 'top' ? -1 : 0);
    ortho.lookAt(t);
  }
}

// ---------- Lab state ----------

const lab = {
  playing: true, speed: 1, loop: true, acc: 0, simTime: 0,
  mode: 'move',              // 'move' | 'treadmill' | 'pose' | 'recipe' | 'fidget' | 'model' | 'prop' | 'lineup' | 'bike'
  moveId: 'runJump', poseName: 'idle', recipeName: 'victory', fidgetName: 'checkWatch',
  mirror: false, carry: 'auto', expression: 'auto',
  tm: { speed: 9, turn: 0, slope: 0, carrying: true, crouch: false, dist: 0, cur: 0 },
  overlays: { axes: false, onion: false, trails: true, silhouette: false, p40: true },
  history: [], head: -1, display: 0, frames: 0,
  ms: null, move: null, d: {},
  checks: {}, worst: {},
};

const subject = { kind: 'character', entry: COURIER, rig: null, anim: null, turntable: null, blob: null, prop: null, extras: [] };
const turntable = new THREE.Group();
scene.add(turntable);
let bmx = null;

// ---------- Building subjects ----------

function clearSubject() {
  for (const o of subject.extras) o.parent && o.parent.remove(o);
  subject.extras.length = 0;
  turntable.clear();
  turntable.rotation.set(0, 0, 0);
  if (subject.rig && subject.rig.face) subject.rig.face.dispose();
  subject.rig = null;
  subject.anim = null;
  subject.prop = null;
  subject.lineup = null;
  ghosts.forEach((g) => g.root.parent && g.root.parent.remove(g.root));
  ghosts.length = 0;
  bmx = null;
}

function buildEntry(entry) {
  const rig = entry === COURIER ? buildCharacter(COURIER.look) : buildCastMember(entry);
  const anim = new CharacterAnimator(rig, Object.assign({ seed: hash(entry.id) }, entry.anim || {}));
  return { rig, anim };
}

function setSubject(kind, entry) {
  clearSubject();
  subject.kind = kind;
  subject.entry = entry;
  if (kind === 'character') {
    const { rig, anim } = buildEntry(entry);
    subject.rig = rig;
    subject.anim = anim;
    turntable.add(rig.character);
    rig.character.traverse((o) => { if (o.isMesh && !o.userData.outline && o.name !== 'face') o.castShadow = true; });
    subject.blob = subject.blob || makeBlobShadow(0.5);
    scene.add(subject.blob);
    subject.turntable = turntable;
    buildTracking();
    buildGhosts();
    buildAxes();
  } else if (kind === 'prop') {
    subject.prop = entry.make();
    turntable.add(subject.prop.group);
    subject.prop.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    if (subject.blob) subject.blob.visible = false;
    // Frame it: look at the middle of its bounds, from far enough to see all of it.
    const bb = new THREE.Box3().setFromObject(subject.prop.group);
    subject.propCentre = bb.getCenter(new THREE.Vector3());
    view.dist = Math.max(1.6, bb.getSize(new THREE.Vector3()).length() * 1.9);
    view.orthoH = Math.max(0.8, bb.getSize(new THREE.Vector3()).length() * 1.2);
  }
  resetSim();
}

function hash(s) {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return (h % 1000) + 1;
}

// Nodes whose transforms are recorded every frame.
let tracked = [];
function buildTracking() {
  const r = subject.rig;
  const set = new Set([r.character, r.squash, r.flip, r.body, r.hips, r.spine, r.chest, r.neck, r.head,
    r.shoulderL, r.elbowL, r.wristL, r.shoulderR, r.elbowR, r.wristR,
    r.thighL, r.kneeL, r.ankleL, r.thighR, r.kneeR, r.ankleR, r.boxAnchor]);
  if (r.box) set.add(r.box.lid);
  for (const g of r.danglers) set.add(g.node);
  tracked = Array.from(set);
  const order = [];
  r.character.traverse((o) => order.push(o));
  subject.trackIndex = tracked.map((n) => order.indexOf(n));
}

// ---------- Simulation ----------

const tmpV = new THREE.Vector3();
const prevFeet = [new THREE.Vector3(), new THREE.Vector3()];
const touchRun = [0, 0];
const lastCorner = [-1, -1];
const prevOut = makePose();
const prevOut2 = makePose();
const devAvg = {};
let hadPrev = false, hadPrev2 = false, lastSnapped = false;

function resetSim() {
  lab.history.length = 0;
  lab.head = -1;
  lab.display = 0;
  lab.acc = 0;
  lab.simTime = 0;
  lab.tm.dist = 0;
  lab.worst = {};
  hadPrev = hadPrev2 = false;
  lab.quiet = 8;
  trailHist.length = 0;
  obstacles.clear();
  water.visible = false;
  grid.visible = ground.visible = true;
  grid.position.z = 0;
  if (subject.anim) {
    const a = subject.anim;
    a.first = true;
    a.snapNext = true;
    a.labMode = null;
    a.faceOverride = lab.expression === 'auto' ? null : lab.expression;
    a.box.visible = subject.entry === COURIER ? lab.tm.carrying || lab.mode !== 'treadmill' : false;
    a.opts.carry = subject.entry === COURIER && a.box.visible;
    if (subject.rig.box) subject.rig.box.group.visible = a.box.visible;
    a.endFlip();
    a.squashEnv.length = 0;
    a.fidget = null;
    a.upper = null;          // pizza actions (Phase 2)
    a.aimOn = false;
    a.aimRaw = 0;
    a.catchOn = false;
    a.catchRaw = 0;
  }
  if (lab.mode === 'move') {
    lab.move = MOVES.find((m) => m.id === lab.moveId) || MOVES[0];
    lab.ms = makeMoveState();
    if (lab.move.init) lab.move.init(lab.ms);
    for (const o of lab.move.obstacles || []) obstacles.add(box(o));
    if (lab.move.water) { water.visible = true; ground.position.y = -1.7; grid.visible = false; } else ground.position.y = 0;
  } else {
    ground.position.y = 0;
  }
  if (subject.anim) {
    if (lab.mode === 'pose') subject.anim.setLabMode({ kind: 'pose', name: lab.poseName, mirror: lab.mirror || !!subject.entry.mirror, carry: carryFor() });
    if (lab.mode === 'recipe') subject.anim.setLabMode({ kind: 'recipe', name: lab.recipeName, loop: lab.loop, mirror: lab.mirror || !!subject.entry.mirror, carry: carryFor() });
    if (lab.mode === 'bike') {
      subject.anim.setLabMode({ kind: 'bike' });
      bmx = makeBMX();
      turntable.add(bmx.group);
    }
  }
  // Prime the history so the view can run behind the simulation.
  for (let i = 0; i <= DELAY; i++) simStep();
  lab.display = Math.max(0, lab.head - DELAY);
}

function carryFor() {
  return lab.carry === 'auto' ? 'low' : lab.carry;
}

function box(o) {
  const g = new THREE.Group();
  const size = [o.max[0] - o.min[0], o.max[1] - o.min[1], o.max[2] - o.min[2]];
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshToonMaterial({ color: o.colour || 0x9aa5b1 }));
  m.position.set((o.min[0] + o.max[0]) / 2, (o.min[1] + o.max[1]) / 2, (o.min[2] + o.max[2]) / 2);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0x1b1420 }));
  e.position.copy(m.position);
  g.add(e);
  return g;
}

function emit(type, value) {
  if (subject.anim) subject.anim.event(type, value);
  lab.lastEvent = type + (value ? ' ' + (+value).toFixed(1) : '');
  lab.lastEventT = lab.simTime;
}

function simStep() {
  restoreHead();
  const t = lab.simTime;
  const a = subject.anim;
  const r = subject.rig;
  const d = lab.d;
  let rootX = 0, rootY = 0, rootZ = 0;
  if (subject.kind === 'prop') {
    subject.prop.update(DT, t, { demo: true });
  } else if (a) {
    switch (lab.mode) {
      case 'move': {
        const s = lab.ms;
        if (s.t >= lab.move.dur) {
          if (!lab.loop) { lab.playing = false; break; }
          lab.ms = makeMoveState();
          if (lab.move.init) lab.move.init(lab.ms);
          a.first = true;
          a.snapNext = true;
          hadPrev = hadPrev2 = false;
          lab.quiet = 8;          // the loop teleports: give the checks a few frames
        }
        const ms = lab.ms;
        lab.move.step(ms, DT, emit);
        stepVisualDecay(ms, DT);
        ms.t += DT;
        driverFrom(ms, d);
        rootX = ms.x; rootY = ms.y + ms.stepVisual; rootZ = ms.z;
        break;
      }
      case 'treadmill': {
        const tm = lab.tm;
        const target = tm.speed;
        tm.cur = tm.cur < target ? Math.min(target, tm.cur + 50 * DT) : Math.max(target, tm.cur - 40 * DT);
        tm.dist += tm.cur * DT;
        Object.assign(d, { state: 'ground', speed: tm.cur, vx: 0, vz: tm.cur, vy: 0, yaw: Math.PI, crouching: tm.crouch,
          animeRun: tm.cur > 13, wallSliding: false, stepVisual: 0, y: 0, slopeDeg: tm.slope, yawRateOverride: tm.turn });
        a.box.visible = tm.carrying && subject.entry === COURIER;
        a.opts.carry = a.box.visible;
        if (lab.carry !== 'auto' && a.box.visible) a.carryForce = lab.carry; else a.carryForce = null;
        break;
      }
      case 'fidget':
        Object.assign(d, { state: 'ground', speed: 0, vx: 0, vz: 0, vy: 0, yaw: Math.PI, crouching: false, wallSliding: false, stepVisual: 0, slopeDeg: 0 });
        if (!a.fidget && t > 0.3) {
          a.fidget = { name: lab.fidgetName, t: 0, cancel: false, dur: { lookAround: 2, checkWatch: 1.5, boxSpin: 1.5, stretch: 2 }[lab.fidgetName] };
        }
        a.fidgetWait = 99;
        a.stillTime = 3;
        break;
      case 'bike': {
        Object.assign(d, { state: 'ground', speed: 0, vx: 0, vz: 0, vy: 0, yaw: Math.PI });
        bmx.update(DT, t, { speed: 6 });
        a.pedal = bmx.phase;
        break;
      }
      default:
        Object.assign(d, { state: 'ground', speed: 0, vx: 0, vz: 0, vy: 0, yaw: Math.PI, crouching: false, wallSliding: false, stepVisual: 0, slopeDeg: 0 });
        break;
    }
    r.character.position.set(rootX, rootY, rootZ);
    a.lookTarget = lab.mode === 'model' || lab.mode === 'pose' || lab.mode === 'recipe' ? lookCam : null;
    if (lab.mode === 'model' || lab.mode === 'lineup') a.fidgetWait = Math.min(a.fidgetWait, 99);
    a.update(DT, d);
    r.character.position.y += a.rootLift;
    if (bmx) {
      r.character.position.set(0, 0.36, -0.1);
    }
    if (lab.mode === 'model' && subject.turntable && lab.turntableOn) subject.turntable.rotation.y += 0.5 * DT;
    runChecks(d);
  }
  if (subject.lineup) for (const m of subject.lineup) m.anim.update(DT, m.d);
  lab.simTime += DT;
  recordHead();
}

// Lab-only animator hooks: turn rate and a forced carry mode for the treadmill.
const origMeasure = CharacterAnimator.prototype.measure;
CharacterAnimator.prototype.measure = function (dt, d) {
  origMeasure.call(this, dt, d);
  if (d.yawRateOverride !== undefined && d.yawRateOverride !== null) this.yawRate = d.yawRateOverride;
};
const origCarry = CharacterAnimator.prototype.updateCarry;
CharacterAnimator.prototype.updateCarry = function (dt, d) {
  if (this.carryForce && this.mode === 'loco') {
    const m = this.carryForce;
    this.carryMode = m;
    const rate = dt / 0.15;
    this.lowRaw = moveTo(this.lowRaw ?? this.lowW, m === 'low' ? 1 : 0, rate);
    this.waiterRaw = moveTo(this.waiterRaw ?? this.waiterW, m === 'waiter' ? 1 : 0, rate);
    this.lowW = this.lowRaw * this.lowRaw * (3 - 2 * this.lowRaw);
    this.waiterW = this.waiterRaw * this.waiterRaw * (3 - 2 * this.waiterRaw);
    return;
  }
  origCarry.call(this, dt, d);
};
function moveTo(x, t, s) { return x < t ? Math.min(t, x + s) : Math.max(t, x - s); }
const lookCam = new THREE.Vector3();

// ---------- History (record / restore / interpolate) ----------

const trailHist = [];
const TRAIL_POINTS = 5;

function recordHead() {
  const n = tracked.length;
  const buf = new Float32Array(n * 10 + 4);
  for (let i = 0; i < n; i++) {
    const o = tracked[i], k = i * 10;
    buf[k] = o.position.x; buf[k + 1] = o.position.y; buf[k + 2] = o.position.z;
    buf[k + 3] = o.quaternion.x; buf[k + 4] = o.quaternion.y; buf[k + 5] = o.quaternion.z; buf[k + 6] = o.quaternion.w;
    buf[k + 7] = o.scale.x; buf[k + 8] = o.scale.y; buf[k + 9] = o.scale.z;
  }
  buf[n * 10] = lab.tm.dist;
  buf[n * 10 + 1] = subject.turntable ? subject.turntable.rotation.y : 0;
  lab.head++;
  lab.history[lab.head % HIST] = buf;
  // Trail points (world): hands, feet, head.
  if (subject.rig) {
    const r = subject.rig;
    r.character.updateMatrixWorld(true);
    const pts = new Float32Array(TRAIL_POINTS * 3);
    const H = r.dims.H;
    const src = [[r.wristL, 0, -0.08 * H, 0], [r.wristR, 0, -0.08 * H, 0], [r.ankleL, 0, -0.05 * H, 0.05], [r.ankleR, 0, -0.05 * H, 0.05], [r.head, 0, 0.45, 0]];
    for (let i = 0; i < TRAIL_POINTS; i++) {
      tmpV.set(src[i][1], src[i][2], src[i][3]).applyMatrix4(src[i][0].matrixWorld);
      pts[i * 3] = tmpV.x; pts[i * 3 + 1] = tmpV.y; pts[i * 3 + 2] = tmpV.z - lab.tm.dist;
    }
    trailHist[lab.head % HIST] = pts;
  }
}

function frameBuf(i) {
  if (i < 0 || i > lab.head || lab.head - i >= HIST) return null;
  return lab.history[i % HIST];
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
function applyFrame(nodes, f, alpha = 0) {
  const a = frameBuf(Math.floor(f)), b = frameBuf(Math.floor(f) + 1) || a;
  if (!a) return;
  const t = b === a ? 0 : alpha;
  for (let i = 0; i < nodes.length; i++) {
    const o = nodes[i], k = i * 10;
    o.position.set(a[k] + (b[k] - a[k]) * t, a[k + 1] + (b[k + 1] - a[k + 1]) * t, a[k + 2] + (b[k + 2] - a[k + 2]) * t);
    qa.set(a[k + 3], a[k + 4], a[k + 5], a[k + 6]);
    qb.set(b[k + 3], b[k + 4], b[k + 5], b[k + 6]);
    o.quaternion.copy(qa).slerp(qb, t);
    o.scale.set(a[k + 7] + (b[k + 7] - a[k + 7]) * t, a[k + 8] + (b[k + 8] - a[k + 8]) * t, a[k + 9] + (b[k + 9] - a[k + 9]) * t);
  }
  const n = nodes.length * 10;
  return { dist: a[n] + (b[n] - a[n]) * t, turn: a[n + 1] };
}

function restoreHead() {
  if (lab.head >= 0 && subject.rig) applyFrame(tracked, lab.head, 0);
}

// ---------- Onion skin ----------

const ghosts = [];
const OFFSETS = [-4, -2, 2, 4];
function buildGhosts() {
  const r = subject.rig;
  for (const off of OFFSETS) {
    const root = r.character.clone(true);
    const mat = new THREE.MeshBasicMaterial({ color: off < 0 ? 0x4cc9f0 : 0xff9f1c, transparent: true, opacity: 0.22, depthWrite: false });
    const order = [];
    root.traverse((o) => {
      order.push(o);
      if (o.isMesh) {
        o.material = mat;
        o.castShadow = false;
        if (o.userData.outline || o.name === 'face') o.visible = false;
      }
    });
    root.visible = false;
    turntable.add(root);
    ghosts.push({ off, root, nodes: subject.trackIndex.map((i) => order[i]) });
  }
}

// ---------- Joint axes ----------

let axes = [];
function buildAxes() {
  axes = [];
  const r = subject.rig;
  const dotGeo = new THREE.SphereGeometry(0.022, 8, 6);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffc93c, depthTest: false });
  for (const k of ['hips', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR', 'thighL', 'kneeL', 'ankleL', 'thighR', 'kneeR', 'ankleR', 'flip']) {
    const ax = new THREE.AxesHelper(0.12);
    ax.material.depthTest = false;
    ax.renderOrder = 10;
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.renderOrder = 11;
    ax.add(dot);
    ax.visible = lab.overlays.axes;
    r[k].add(ax);
    axes.push(ax);
  }
}

// ---------- Trails ----------

const trailColours = [0x4cc9f0, 0xff5d8f, 0x80ed99, 0xffc93c, 0xffffff];
const trails = trailColours.map((c) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.9 }));
  l.renderOrder = 12;
  l.frustumCulled = false;
  scene.add(l);
  return l;
});

function updateTrails(f, dist) {
  const on = lab.overlays.trails && subject.rig;
  for (let p = 0; p < trails.length; p++) {
    const line = trails[p];
    line.visible = !!on;
    if (!on) continue;
    const arr = line.geometry.attributes.position.array;
    let n = 0;
    for (let i = Math.max(0, Math.floor(f) - TRAIL + 1); i <= Math.floor(f); i++) {
      const pts = trailHist[i % HIST];
      if (!pts || lab.head - i >= HIST) continue;
      arr[n * 3] = pts[p * 3]; arr[n * 3 + 1] = pts[p * 3 + 1]; arr[n * 3 + 2] = pts[p * 3 + 2] + dist;
      n++;
    }
    line.geometry.setDrawRange(0, n);
    line.geometry.attributes.position.needsUpdate = true;
  }
}

// ---------- Automatic checks ----------

const CHECKS = [
  ['joints', 'Knees and elbows in range (0-150°)'],
  ['sink', 'Soles never sink more than 1 cm'],
  ['slide', 'Planted feet don\'t slide (< 0.2 m/s)'],
  ['hands', 'Hands stay outside the torso'],
  ['pop', 'No pose pops: no joint jumps 30° off its path in a frame (except snaps)'],
  ['volume', 'Squash keeps volume, resets to exactly 1'],
  ['fps', 'Frame rate'],
];
const footLocal = [];
for (const x of [-0.085, 0.085]) for (const z of [-0.085, 0.185]) footLocal.push(new THREE.Vector3(x, -0.06, z));
const torsoInv = new THREE.Matrix4();

function runChecks(d) {
  const a = subject.anim, r = subject.rig;
  if (!a || lab.mode === 'model' || lab.mode === 'lineup') return;
  if (lab.quiet > 0) {
    lab.quiet--;
    hadPrev = hadPrev2 = false;
    touchRun[0] = touchRun[1] = 0;
    return;
  }
  const res = lab.checks;
  r.character.updateMatrixWorld(true);
  const o = a.out;
  // Joint ranges, as the layers ask for them (before the limits pass clamps them).
  let worstJ = 0;
  for (const j of ['kneeL', 'kneeR', 'elbowL', 'elbowR']) worstJ = Math.max(worstJ, -a.cur[j], a.cur[j] - 150);
  setCheck('joints', worstJ <= 1, worstJ > 0 ? worstJ.toFixed(1) + '° out' : 'ok');
  // Soles: lowest corner of each foot against the ground under the character.
  const groundY = lab.mode === 'move' ? lab.ms.groundY + 0 : 0;
  const groundedState = d.state === 'ground' || d.state === 'stumble';
  let sink = 0;
  const H = r.dims.H;
  for (let s = 0; s < 2; s++) {
    const ank = s === 0 ? r.ankleL : r.ankleR;
    let minY = Infinity, minK = 0;
    for (let k = 0; k < footLocal.length; k++) {
      const p = footLocal[k];
      tmpV.set(p.x, p.y * H, p.z).applyMatrix4(ank.matrixWorld);
      if (tmpV.y < minY) { minY = tmpV.y; minK = k; }
    }
    const lift = lab.mode === 'move' ? lab.ms.stepVisual : 0;
    if (groundedState) sink = Math.max(sink, groundY + lift - minY);
    // Sliding: the corner touching the ground (heel, toe or flat) moving against it.
    const c = footLocal[minK];
    tmpV.set(c.x, c.y * H, c.z).applyMatrix4(ank.matrixWorld);
    if (minK !== lastCorner[s]) touchRun[s] = 0;   // rolling onto another corner: start again
    lastCorner[s] = minK;
    // Planted = touching the ground for 3 frames in a row (a foot lifting off or landing isn't).
    const touching = groundedState && minY - (groundY + lift) < 0.008;
    touchRun[s] = touching ? touchRun[s] + 1 : 0;
    if (hadPrev && touchRun[s] >= 3 && a.mode === 'loco' && !a.labMode && a.modeT > 0.2 && a.impact.t > 0.25) {
      const groundVz = lab.mode === 'treadmill' ? -d.speed : 0;
      const vx = (tmpV.x - prevFeet[s].x) / DT, vz = (tmpV.z - prevFeet[s].z) / DT - groundVz;
      const slip = Math.hypot(vx, vz);
      track('slide', slip);
    }
    prevFeet[s].copy(tmpV);
  }
  setCheck('sink', sink <= 0.01, groundedState ? (sink * 100).toFixed(1) + ' cm' : 'airborne');
  const slipW = lab.worst.slide || 0;
  setCheck('slide', slipW <= 0.2, 'worst ' + slipW.toFixed(2) + ' m/s');
  // Hands inside the torso (chest and belly boxes, shrunk 1 cm).
  let inside = false;
  for (const w of [r.wristL, r.wristR]) {
    tmpV.set(0, -0.05 * H, 0).applyMatrix4(w.matrixWorld);
    for (const [joint, cy, hw, hh, hd] of [[r.chest, 0.10 * H, 0.25 * r.dims.W, 0.13 * H, 0.145], [r.spine, 0.15 * H, 0.22 * r.dims.W, 0.15 * H, 0.135]]) {
      torsoInv.copy(joint.matrixWorld).invert();
      const q = tmpV.clone().applyMatrix4(torsoInv);
      if (Math.abs(q.x) < hw - 0.03 && Math.abs(q.y - cy) < hh - 0.01 && Math.abs(q.z) < hd - 0.01) inside = true;
    }
  }
  if (inside) track('hands', 1);
  setCheck('hands', !lab.worst.hands, lab.worst.hands ? 'hand went inside' : 'ok');
  // Pops: a joint jumping more than 30° away from where it was heading (its last
  // frame's motion carried on), without a deliberate snap. A fast but smooth swing
  // (a sprinting knee turns 25° a frame) is not a pop; a sudden jump is.
  if (hadPrev2 && !a.snapped && !lastSnapped && a.modeT > DT * 1.5) {
    // A pop also has to stand out from the joint's own recent motion (3x its usual
    // swing), so a sprint's fast but smooth knee fold doesn't count.
    let big = 0, which = '';
    for (const j of JOINTS) {
      if (j === 'hipsY' || j === 'hipsZ') continue;
      const dj = Math.abs(o[j] - (2 * prevOut[j] - prevOut2[j]));
      const usual = devAvg[j] || 0;
      devAvg[j] = usual + (dj - usual) * 0.15;
      const score = dj > usual * 3 ? dj : Math.min(dj, 29);
      if (score > big) { big = score; which = j; }
    }
    if (big > (lab.worst.pop || 0)) lab.popJoint = which + ' in ' + a.mode;
    track('pop', big);
  }
  setCheck('pop', (lab.worst.pop || 0) <= 30, 'worst ' + (lab.worst.pop || 0).toFixed(1) + '°' + (lab.popJoint ? ' (' + lab.popJoint + ')' : ''));
  copyPose(prevOut2, prevOut);
  copyPose(prevOut, o);
  hadPrev2 = hadPrev;
  lastSnapped = a.snapped;
  // Volume.
  const sc = r.squash.scale;
  const pop = Math.cbrt(sc.x * sc.y * sc.z);
  const vol = sc.x * sc.y * sc.z;
  const activeEnv = a.squashEnv.length > 0;
  const volErr = activeEnv ? Math.abs(vol / (pop * pop * pop) - 1) : Math.abs(sc.x - sc.y) + Math.abs(sc.y - sc.z);
  track('volume', volErr);
  setCheck('volume', (lab.worst.volume || 0) < 0.02, 'error ' + ((lab.worst.volume || 0) * 100).toFixed(1) + '%');
  hadPrev = true;
}

function track(k, v) {
  lab.worst[k] = Math.max(lab.worst[k] || 0, v);
}
function setCheck(k, ok, text) {
  lab.checks[k] = { ok, text };
}

// ---------- Rendering ----------

const blackMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
const WHITE = new THREE.Color(0xffffff);
let fps = 60, fpsAcc = 0, fpsN = 0;

function render() {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  const f = lab.display;
  let dist = lab.tm.dist;
  if (subject.rig) {
    const info = applyFrame(tracked, f, f - Math.floor(f));
    if (info) dist = info.dist;
    // Onion skin.
    for (const g of ghosts) {
      const ok = lab.overlays.onion && frameBuf(Math.round(f) + g.off);
      g.root.visible = !!ok;
      if (ok) applyFrame(g.nodes, Math.round(f) + g.off, 0);
    }
    for (const ax of axes) ax.visible = lab.overlays.axes;
    // Camera follows the character (smoothly).
    const r = subject.rig;
    tmpV.set(r.character.position.x, r.character.position.y * 0.6 + 0.9 * r.dims.H, r.character.position.z);
    view.target.lerp(tmpV, lab.playing ? 0.2 : 1);
    if (subject.blob) {
      subject.blob.visible = true;
      const gy = lab.mode === 'move' ? lab.ms.groundY : 0;
      placeBlobShadow(subject.blob, r.character.position.x, gy, r.character.position.z, Math.max(0, r.character.position.y - gy));
    }
  } else if (subject.kind === 'prop') {
    view.target.copy(subject.propCentre || tmpV.set(0, 0.6, 0));
  }
  // Treadmill: the floor scrolls under the feet.
  if (lab.mode === 'treadmill') grid.position.z = -(dist % 0.5);
  updateTrails(f, lab.mode === 'treadmill' ? dist : 0);
  sun.target.position.copy(view.target);
  sun.position.copy(view.target).add(tmpV.set(4, 8, 6));
  lookCam.copy(camera.position);
  placeCamera();

  renderer.setViewport(0, 0, W, H);
  renderer.setScissorTest(false);
  if (lab.overlays.silhouette) {
    scene.overrideMaterial = blackMat;
    scene.background = WHITE;
    world.visible = false;
    trails.forEach((t) => (t.visible = false));
  }
  renderer.clear();
  renderer.render(scene, camera);

  // 40 px preview: 1.8 m tall = 40 px, flat black.
  const p40 = document.getElementById('p40');
  p40.style.display = lab.overlays.p40 && subject.rig ? 'block' : 'none';
  if (lab.overlays.p40 && subject.rig) {
    const rect = p40.getBoundingClientRect(), crect = canvas.getBoundingClientRect();
    const x = rect.left - crect.left, y = crect.bottom - rect.bottom;
    const pw = rect.width, ph = rect.height;
    const mh = ph / 40 * 1.8;
    p40cam.top = mh / 2; p40cam.bottom = -mh / 2; p40cam.left = -mh / 2 * pw / ph; p40cam.right = mh / 2 * pw / ph;
    p40cam.updateProjectionMatrix();
    const t = view.target;
    const dir = tmpV.copy(camera.position).sub(t);
    if (camera === ortho) dir.copy(ortho.position).sub(t);
    dir.y = Math.max(0, dir.y);
    dir.normalize().multiplyScalar(20);
    p40cam.position.copy(t).add(dir);
    p40cam.up.set(0, 1, 0);
    p40cam.lookAt(t);
    scene.overrideMaterial = blackMat;
    scene.background = WHITE;
    const wv = world.visible;
    world.visible = false;
    const tv = trails.map((tr) => tr.visible);
    trails.forEach((tr) => (tr.visible = false));
    ghosts.forEach((g) => (g.root.userData.v = g.root.visible, g.root.visible = false));
    if (subject.blob) subject.blob.visible = false;
    renderer.setScissorTest(true);
    renderer.setScissor(x, y, pw, ph);
    renderer.setViewport(x, y, pw, ph);
    renderer.clear();
    renderer.render(scene, p40cam);
    renderer.setScissorTest(false);
    world.visible = wv;
    trails.forEach((tr, i) => (tr.visible = tv[i]));
    ghosts.forEach((g) => (g.root.visible = g.root.userData.v));
  }
  scene.overrideMaterial = null;
  scene.background = BG;
  world.visible = true;
}

function snapCamera() {
  if (subject.rig) {
    const r = subject.rig;
    applyFrame(tracked, lab.display, 0);
    view.target.set(r.character.position.x, r.character.position.y * 0.6 + 0.9 * r.dims.H, r.character.position.z);
  }
}

// ---------- Main loop ----------

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const realDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fpsAcc += realDt; fpsN++;
  if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; setCheck('fps', fps > 50, fps.toFixed(0) + ' fps'); }
  if (lab.playing) {
    // Advance the view; simulate ahead so it stays DELAY frames behind.
    lab.display += (realDt * lab.speed) / DT;
    let steps = 0;
    while (lab.head < Math.floor(lab.display) + DELAY + 1 && steps < 12) { simStep(); steps++; }
    lab.display = Math.min(lab.display, lab.head - DELAY);
  }
  render();
  hudTick(now);
}

// ---------- UI ----------

const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, kids = []) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'onclick') e.addEventListener('click', attrs[k]);
    else if (k === 'oninput') e.addEventListener('input', attrs[k]);
    else if (k === 'class') e.className = attrs[k];
    else e.setAttribute(k, attrs[k]);
  }
  for (const c of [].concat(kids)) e.append(c);
  return e;
}
function btn(text, onclick, on) {
  const b = el('button', { onclick }, text);
  if (on) b.classList.add('on');
  return b;
}

function buildTopbar() {
  const top = $('topbar');
  top.innerHTML = '';
  const views = el('div', { class: 'group' });
  for (const [k, t] of [['orbit', 'Orbit'], ['side', 'Side'], ['front', 'Front'], ['back', 'Game'], ['top', 'Top']]) {
    views.append(btn(t, () => { view.name = k; buildTopbar(); }, view.name === k));
  }
  const play = el('div', { class: 'group' });
  play.append(btn(lab.playing ? '❚❚' : '▶', () => { lab.playing = !lab.playing; buildTopbar(); }));
  for (const s of [0.1, 0.25, 0.5, 1]) play.append(btn(s + 'x', () => { lab.speed = s; buildTopbar(); }, lab.speed === s));
  play.append(btn('◀', () => stepFrames(-1)));
  play.append(btn('▶|', () => stepFrames(1)));
  play.append(btn('Loop', () => { lab.loop = !lab.loop; buildTopbar(); }, lab.loop));
  const ov = el('div', { class: 'group' });
  for (const [k, t] of [['axes', 'Axes'], ['onion', 'Onion'], ['trails', 'Trails'], ['silhouette', 'Black'], ['p40', '40px']]) {
    ov.append(btn(t, () => { lab.overlays[k] = !lab.overlays[k]; buildTopbar(); }, lab.overlays[k]));
  }
  const tools = el('div', { class: 'group' });
  tools.append(btn('📷', screenshot));
  tools.append(btn('☰', () => { document.body.classList.toggle('nopanel'); resize(); }));
  top.append(views, play, ov, tools);
}

function stepFrames(n) {
  lab.playing = false;
  if (n > 0) {
    for (let i = 0; i < n; i++) {
      const next = Math.floor(lab.display) + 1;
      while (lab.head < next + DELAY) simStep();
      lab.display = next;
    }
  } else {
    lab.display = Math.max(Math.max(0, lab.head - HIST + 1), Math.floor(lab.display) + n);
    if (lab.display === Math.floor(lab.display) && lab.display !== Math.floor(lab.display)) lab.display = Math.floor(lab.display);
  }
  buildTopbar();
  render();
}

let tab = 'moves';
function buildPanel() {
  const tabs = $('tabs');
  tabs.innerHTML = '';
  for (const [k, t] of [['moves', 'Moves'], ['treadmill', 'Treadmill'], ['pose', 'Pose'], ['models', 'Models'], ['checks', 'Checks']]) {
    tabs.append(btn(t, () => { tab = k; buildPanel(); }, tab === k));
  }
  const c = $('content');
  c.innerHTML = '';
  if (tab === 'moves') buildMovesTab(c);
  else if (tab === 'treadmill') buildTreadmillTab(c);
  else if (tab === 'pose') buildPoseTab(c);
  else if (tab === 'models') buildModelsTab(c);
  else buildChecksTab(c);
}

function ensureCharacter() {
  if (subject.kind !== 'character') setSubject('character', COURIER);
}

function select(mode, name) {
  ensureCharacter();
  lab.mode = mode;
  if (mode === 'move') lab.moveId = name;
  if (mode === 'pose') lab.poseName = name;
  if (mode === 'recipe') lab.recipeName = name;
  if (mode === 'fidget') lab.fidgetName = name;
  lab.playing = true;
  resetSim();
  lab.worst = {};
  buildPanel();
  buildTopbar();
}

function buildMovesTab(c) {
  c.append(el('div', { class: 'hint' }, 'Test every move at 0.25x with Onion and Trails on. Arcs should be smooth curves; nothing should pop.'));
  c.append(el('h3', {}, 'Game moves'));
  const g1 = el('div', { class: 'grid' });
  for (const m of MOVES) g1.append(btn(m.name, () => select('move', m.id), lab.mode === 'move' && lab.moveId === m.id));
  c.append(g1);
  c.append(el('h3', {}, 'Idle fidgets'));
  const g2 = el('div', { class: 'grid' });
  for (const f of ['lookAround', 'checkWatch', 'boxSpin', 'stretch']) g2.append(btn(niceName(f), () => select('fidget', f), lab.mode === 'fidget' && lab.fidgetName === f));
  c.append(g2);
  c.append(el('h3', {}, 'Recipes'));
  const g3 = el('div', { class: 'grid' });
  for (const k of Object.keys(RECIPES)) g3.append(btn(niceName(k), () => select('recipe', k), lab.mode === 'recipe' && lab.recipeName === k));
  c.append(g3);
  c.append(el('h3', {}, 'Options for poses and recipes'));
  const row = el('div', { class: 'grid' });
  row.append(btn('Mirror', () => { lab.mirror = !lab.mirror; resetSim(); buildPanel(); }, lab.mirror));
  for (const m of ['auto', 'low', 'waiter', 'none']) row.append(btn('Carry: ' + m, () => { lab.carry = m; resetSim(); buildPanel(); }, lab.carry === m));
  c.append(row);
  c.append(el('h3', {}, 'Poses'));
  const g4 = el('div', { class: 'grid' });
  for (const k of Object.keys(POSES)) g4.append(btn(k, () => { select('pose', k); }, lab.mode === 'pose' && lab.poseName === k));
  c.append(g4);
}

function slider(labelText, min, max, step, value, onInput, fmt = (v) => v) {
  const val = el('span', { class: 'val' }, String(fmt(value)));
  const input = el('input', { type: 'range', min, max, step, value });
  input.addEventListener('input', () => { val.textContent = fmt(+input.value); onInput(+input.value); });
  return el('div', { class: 'row' }, [el('label', {}, labelText), input, val]);
}

function buildTreadmillTab(c) {
  const tm = lab.tm;
  c.append(el('div', { class: 'hint' }, 'The floor scrolls under the feet, so any foot sliding shows at once. Check 2, 5, 9, 12 and 15 m/s.'));
  c.append(btn(lab.mode === 'treadmill' ? 'Treadmill running' : 'Start treadmill', () => { ensureCharacter(); lab.mode = 'treadmill'; resetSim(); buildPanel(); }, lab.mode === 'treadmill'));
  c.append(slider('Speed (m/s)', 0, 16, 0.1, tm.speed, (v) => (tm.speed = v), (v) => (+v).toFixed(1)));
  const quick = el('div', { class: 'grid' });
  for (const s of [0, 2, 5, 9, 12, 15]) quick.append(btn(s + ' m/s', () => { tm.speed = s; buildPanel(); }));
  c.append(quick);
  c.append(slider('Turn (°/s)', -360, 360, 5, tm.turn, (v) => (tm.turn = v)));
  c.append(slider('Slope (°)', -30, 30, 1, tm.slope, (v) => (tm.slope = v)));
  const g = el('div', { class: 'grid' });
  g.append(btn('Carrying', () => { tm.carrying = !tm.carrying; buildPanel(); }, tm.carrying));
  g.append(btn('Crouch', () => { tm.crouch = !tm.crouch; buildPanel(); }, tm.crouch));
  for (const m of ['auto', 'low', 'waiter']) g.append(btn('Carry: ' + m, () => { lab.carry = m; buildPanel(); }, lab.carry === m));
  c.append(g);
}

function buildPoseTab(c) {
  const name = lab.mode === 'pose' ? lab.poseName : null;
  if (!name) {
    c.append(el('div', { class: 'hint' }, 'Pick a pose in Moves (or below) to edit it. Edits change the live pose library; use Copy as JS to keep them.'));
    const g = el('div', { class: 'grid' });
    for (const k of Object.keys(POSES)) g.append(btn(k, () => { select('pose', k); tab = 'pose'; buildPanel(); }));
    c.append(g);
    return;
  }
  const p = P[name];
  c.append(el('h3', {}, 'Editing: ' + name));
  const out = el('textarea', { readonly: 'readonly' });
  const tools = el('div', { class: 'grid' });
  tools.append(btn('Copy as JS', () => {
    const js = poseToJS(name, p);
    out.value = js;
    if (navigator.clipboard) navigator.clipboard.writeText(js).then(() => toast('Copied'), () => toast('Select the text below to copy'));
  }));
  tools.append(btn('Reset pose', () => { copyPose(p, makePose(POSES[name])); buildPanel(); }));
  c.append(tools, out);
  for (const j of JOINTS) {
    const metres = j === 'hipsY' || j === 'hipsZ';
    const flex = /^(knee|elbow)/.test(j);
    const min = metres ? -0.6 : flex ? 0 : -180, max = metres ? 0.4 : flex ? 150 : 180;
    c.append(slider(j, min, max, metres ? 0.005 : 1, p[j], (v) => { p[j] = v; }, (v) => (metres ? (+v).toFixed(3) : Math.round(v))));
  }
}

function buildModelsTab(c) {
  c.append(el('h3', {}, 'Characters'));
  const g = el('div', { class: 'grid' });
  for (const e of CAST) g.append(btn(e.name, () => showModel(e), subject.kind === 'character' && subject.entry === e && lab.mode === 'model'));
  g.append(btn('Random pedestrian', () => showModel(pedestrianEntry(1 + Math.floor(Math.random() * 9999)))));
  g.append(btn('Line-up (whole cast)', () => showLineup(), lab.mode === 'lineup'));
  c.append(g);
  if (subject.kind === 'character' && subject.entry) {
    c.append(el('h3', {}, subject.entry.name + ': signature move'));
    const s = el('div', { class: 'grid' });
    s.append(btn('Play ' + niceName(subject.entry.signature || 'wave'), () => playSignature(subject.entry)));
    s.append(btn('Walk', () => { lab.mode = 'treadmill'; lab.tm.speed = 2; lab.tm.carrying = subject.entry === COURIER; resetSim(); }));
    s.append(btn('Run', () => { lab.mode = 'treadmill'; lab.tm.speed = 9; resetSim(); }));
    s.append(btn('Stunned', () => { lab.mode = 'model'; resetSim(); subject.anim.setLabMode({ kind: 'stunned' }); }));
    c.append(s);
  }
  c.append(el('h3', {}, 'Face'));
  const f = el('div', { class: 'grid' });
  for (const e of ['auto'].concat(EXPRESSIONS)) f.append(btn(e, () => { lab.expression = e; if (subject.anim) subject.anim.faceOverride = e === 'auto' ? null : e; for (const m of subject.lineup || []) m.anim.faceOverride = e === 'auto' ? null : e; buildPanel(); }, lab.expression === e));
  f.append(btn('Blink', () => subject.rig && subject.rig.face.blink()));
  f.append(btn('Turntable', () => { lab.turntableOn = !lab.turntableOn; buildPanel(); }, lab.turntableOn));
  c.append(f);
  c.append(el('h3', {}, 'Props'));
  const pg = el('div', { class: 'grid' });
  for (const p of PROPS) pg.append(btn(p.name, () => { lab.mode = 'prop'; setSubject('prop', p); buildPanel(); }, subject.kind === 'prop' && subject.entry === p));
  c.append(pg);
}

function showModel(e) {
  lab.mode = 'model';
  setSubject('character', e);
  view.dist = 4.2;
  buildPanel();
}

function playSignature(e) {
  const sig = e.signature || 'wave';
  if (sig === 'bike') { lab.mode = 'bike'; resetSim(); return; }
  if (sig === 'walk') { lab.mode = 'treadmill'; lab.tm.speed = 2; lab.tm.carrying = false; resetSim(); return; }
  if (sig === 'copRun') { lab.mode = 'treadmill'; lab.tm.speed = 7; lab.tm.carrying = false; resetSim(); return; }
  if (RECIPES[sig]) { lab.mode = 'recipe'; lab.recipeName = sig; resetSim(); return; }
  lab.mode = 'pose'; lab.poseName = sig; resetSim();
}

function showLineup() {
  clearSubject();
  subject.kind = 'lineup';
  lab.mode = 'lineup';
  subject.lineup = [];
  const list = CAST.concat([pedestrianEntry(11), pedestrianEntry(42), pedestrianEntry(97)]);
  const n = list.length;
  list.forEach((e, i) => {
    const { rig, anim } = buildEntry(e);
    rig.character.position.set((i - (n - 1) / 2) * 0.95, 0, 0);
    anim.faceOverride = lab.expression === 'auto' ? null : lab.expression;
    turntable.add(rig.character);
    rig.character.traverse((o) => { if (o.isMesh && !o.userData.outline) o.castShadow = true; });
    subject.lineup.push({ rig, anim, d: { state: 'ground', speed: 0, vx: 0, vy: 0, vz: 0, yaw: Math.PI, stepVisual: 0 } });
  });
  view.name = 'front';
  view.orthoH = 3.2;
  view.target.set(0, 0.9, 0);
  resetSim();
  buildPanel();
  buildTopbar();
}

function buildChecksTab(c) {
  c.append(el('div', { class: 'hint' }, 'Worst values since the move started. Red = failing. Checks run on the courier and cast in moves, recipes, poses and the treadmill.'));
  c.append(btn('Reset worst values', () => { lab.worst = {}; hadPrev = false; }));
  const list = el('div', { id: 'checkList' });
  c.append(list);
  renderChecks();
}

function renderChecks() {
  const list = $('checkList');
  if (!list) return;
  list.innerHTML = '';
  for (const [k, name] of CHECKS) {
    const r = lab.checks[k] || { ok: true, text: '-' };
    list.append(el('div', { class: 'check' + (r.ok ? '' : ' fail') }, [el('div', { class: 'dot' }), el('div', { class: 'txt' }, [name, el('div', { class: 'sub' }, r.text)])]));
  }
}

let hudLast = 0;
function hudTick(now) {
  if (now - hudLast < 150) return;
  hudLast = now;
  const a = subject.anim;
  const fails = CHECKS.filter(([k]) => lab.checks[k] && !lab.checks[k].ok).length;
  let what = '';
  if (subject.kind === 'prop') what = subject.entry.name;
  else if (subject.kind === 'lineup') what = 'The cast';
  else if (lab.mode === 'move') what = lab.move.name;
  else if (lab.mode === 'treadmill') what = 'Treadmill ' + lab.tm.cur.toFixed(1) + ' m/s';
  else if (lab.mode === 'pose') what = 'Pose: ' + lab.poseName;
  else if (lab.mode === 'recipe') what = 'Recipe: ' + lab.recipeName;
  else if (lab.mode === 'fidget') what = 'Fidget: ' + niceName(lab.fidgetName);
  else what = subject.entry ? subject.entry.name : '';
  const frameNo = Math.floor(lab.display);
  $('hud').innerHTML = '<div class="big">' + what + '</div>' +
    (a ? 'mode ' + a.mode + ' · ' + (a.modeT * 1000).toFixed(0) + ' ms · carry ' + a.carryMode + (lab.lastEvent ? ' · event ' + lab.lastEvent : '') + '<br>' : '') +
    'frame ' + frameNo + ' · ' + lab.speed + 'x' + (lab.playing ? '' : ' (paused)') + ' · ' +
    (fails ? '<span style="color:#ff6b6b">' + fails + ' check' + (fails > 1 ? 's' : '') + ' failing</span>' : 'checks ok');
  if (tab === 'checks') renderChecks();
}

function niceName(k) {
  return k.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
}

function toast(t) {
  const e = $('toast');
  e.textContent = t;
  e.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => e.classList.remove('show'), 1600);
}

function screenshot() {
  render();
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = 'animlab-' + (lab.mode === 'move' ? lab.moveId : lab.mode) + '-' + Math.floor(lab.display) + '.png';
  document.body.append(a);
  a.click();
  a.remove();
  toast('Screenshot saved');
}

// ---------- Touch orbit ----------

const pointers = new Map();
let pinch = 0;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
canvas.addEventListener('pointerup', (e) => { pointers.delete(e.pointerId); pinch = 0; });
canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); pinch = 0; });
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  if (pointers.size === 1) {
    if (view.name === 'orbit') {
      view.yaw -= (e.clientX - p.x) * 0.008;
      view.pitch = Math.max(-0.3, Math.min(1.45, view.pitch + (e.clientY - p.y) * 0.006));
    }
  } else if (pointers.size === 2) {
    const [a, b] = Array.from(pointers.values());
    const dNow = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoom(pinch / Math.max(1, dNow));
    pinch = dNow;
  }
  p.x = e.clientX;
  p.y = e.clientY;
  if (pointers.size === 2) pinch = Math.hypot(...(() => { const [a, b] = Array.from(pointers.values()); return [a.x - b.x, a.y - b.y]; })());
});
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
function zoom(k) {
  view.dist = Math.max(1.2, Math.min(40, view.dist * k));
  view.orthoH = Math.max(0.6, Math.min(30, view.orthoH * k));
}

// ---------- Layout ----------

function resize() {
  const panelW = document.body.classList.contains('nopanel') ? 0 : $('panel').offsetWidth;
  const W = window.innerWidth - panelW, H = window.innerHeight;
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  renderer.setSize(W, H, false);
}
window.addEventListener('resize', resize);
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------- Automation (for screenshots and tests) ----------

window.lab = {
  state: lab, subject, view, MOVES, CAST, PROPS,
  select, showModel: (id) => showModel(CAST.find((e) => e.id === id) || pedestrianEntry(+id || 1)),
  showProp: (id) => { lab.mode = 'prop'; setSubject('prop', PROPS.find((x) => x.id === id)); },
  lineup: showLineup,
  treadmill(o = {}) { ensureCharacter(); Object.assign(lab.tm, o); lab.mode = 'treadmill'; resetSim(); },
  setView(name, o = {}) { view.name = name; Object.assign(view, o); buildTopbar(); },
  overlay(k, on) { lab.overlays[k] = on; buildTopbar(); },
  pause() { lab.playing = false; },
  play() { lab.playing = true; },
  stepFrames,
  // Simulates n frames at once and shows the latest one.
  advance(n) {
    lab.playing = false;
    for (let i = 0; i < n; i++) simStep();
    lab.display = lab.head - DELAY;
    snapCamera();
    render();
  },
  // Contact sheet: renders frames (relative to now, stepping `every` frames) into one image.
  sheet(count, every, cols = 4, cell = [300, 300]) {
    lab.playing = false;
    const rows = Math.ceil(count / cols);
    const sheet = document.createElement('canvas');
    sheet.width = cols * cell[0];
    sheet.height = rows * cell[1];
    const g = sheet.getContext('2d');
    g.fillStyle = '#222';
    g.fillRect(0, 0, sheet.width, sheet.height);
    for (let i = 0; i < count; i++) {
      if (i > 0) for (let k = 0; k < every; k++) simStep();
      lab.display = lab.head - DELAY;
      snapCamera();
      render();
      const W = canvas.width, H = canvas.height;
      const s = Math.min(W / cell[0], H / cell[1]);
      const sw = cell[0] * s, sh = cell[1] * s;
      g.drawImage(canvas, (W - sw) / 2, (H - sh) / 2, sw, sh, (i % cols) * cell[0], Math.floor(i / cols) * cell[1], cell[0], cell[1]);
      g.fillStyle = '#ffc93c';
      g.font = '700 18px sans-serif';
      const a = subject.anim;
      g.fillText('f' + Math.floor(lab.display) + (a ? ' ' + a.mode + ' ' + Math.round(a.modeT * 1000) + 'ms' : ''), (i % cols) * cell[0] + 6, Math.floor(i / cols) * cell[1] + 20);
    }
    let img = document.getElementById('sheetImg');
    if (!img) {
      img = document.createElement('img');
      img.id = 'sheetImg';
      img.style.cssText = 'position:fixed;left:0;top:0;z-index:99;background:#222';
      document.body.append(img);
    }
    img.src = sheet.toDataURL();
    img.style.width = sheet.width + 'px';
    img.style.display = 'block';
    return { w: sheet.width, h: sheet.height };
  },
  hideSheet() { const i = document.getElementById('sheetImg'); if (i) i.style.display = 'none'; },
  checks: () => JSON.parse(JSON.stringify({ checks: lab.checks, worst: lab.worst, popJoint: lab.popJoint })),
  setExpression(e) { lab.expression = e; if (subject.anim) subject.anim.faceOverride = e === 'auto' ? null : e; for (const m of subject.lineup || []) m.anim.faceOverride = e === 'auto' ? null : e; },
  render,
};

// ---------- Start ----------

const params = new URLSearchParams(location.search);
buildTopbar();
buildPanel();
resize();
setSubject('character', COURIER);
if (params.get('move')) select('move', params.get('move'));
requestAnimationFrame(frame);
window.labReady = true;

// Topping Speed: police heat and the cops (Phase 5, SPEC.md "Police heat").
//
// Heat runs 0-300, 100 per star. Chaos raises it: knocking over a pedestrian +15,
// tackling a thief where a cop can see you +20, smashing a fruit stand, crate or bin +5,
// trespassing on the construction site +2 a second, being hit by a car +10. It drains
// 5 a second after 10 s with no chaos and no cop seeing you.
//
//   1 star:  one foot cop (11 m/s) who blows a whistle when they spot you.
//   2 stars: two foot cops, and a patrol car that parks across a junction ahead of you.
//   3 stars: a taser cop too (2 s at half speed, -10 condition; a dash dodges the bolt),
//            a police drone that spots you from above, and roadblocks (a car and two
//            barriers you can vault).
//
// Busted: a cop touching you for 1 s while you're under 6 m/s. Your pizza is taken,
// that's a strike, heat resets and you're back at HQ.
// Losing them: hide in a dumpster, phone booth or hedge for 3 s while no cop sees you
// (a cop who saw you hide pulls you out), or stay out of their sight for 12 s.
//
// Cops run a state machine each (CSTATE): chase -> (tase windup) -> chase,
// chase -> search (lost you) -> chase | leave. Runs in the fixed step after the thieves;
// render() draws every frame. Other systems listen with police.on(...); see POEVENT.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { NAV } from './navgrid.js';
import { Agent, separate } from './agent.js';
import { PSTATE, headingOf } from '../player/player.js';
import { makePoliceCar, makeDrone } from '../anim/props.js';
import { part, makeBlobShadow, placeBlobShadow } from '../anim/build.js';
import { bakeRigid } from '../anim/skin.js';

const P = CONFIG.POLICE;
const N = CONFIG.NPC;
const MAX_COPS = 4;

export const CSTATE = Object.freeze({
  CHASE: 'chase',
  TASE: 'tase',             // taser wind-up (stands still, aiming)
  SEARCH: 'search',         // lost you: looking around where you were last seen
  LEAVE: 'leave',
});

export const POEVENT = Object.freeze({
  STARS: 'stars',           // value: the new star count
  WHISTLE: 'whistle',       // a cop spotted you
  TASED: 'tased',           // a taser bolt hit you
  DODGED: 'dodged',         // ...or you dashed through it
  BUSTED: 'busted',         // a cop has you (the Busted pose starts)
  BUSTED_DONE: 'bustedDone',// send the courier back to HQ
  HEAT_LOST: 'heatLost',    // you lost them
  HIDE: 'hide',             // into a hide spot; value: true if a cop saw you go in
});

function rand(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

class Cop {
  constructor(id) {
    this.id = id;
    this.active = false;
    this.agent = null;
    this.body = null;
    this.taser = false;
    this.state = CSTATE.CHASE;
    this.stateTime = 0;
    this.repathT = 0;
    this.sightT = Math.random() * P.sightEvery;
    this.sees = false;
    this.whistled = false;
    this.bustT = 0;
    this.taseCooldown = 0;
    this.distance = 0;
    this.seenByCamera = false;
    this.src = { mode: 'ground', vx: 0, vy: 0, vz: 0, speed: 0, climbDist: 0, groundY: 0 };
    this.prop = null;        // the taser in the hand
    // The bolt.
    this.bolt = { active: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, flown: 0, mesh: null };
  }
}

// A police car: the 2-star patrol car, or the car in a roadblock.
class Car {
  constructor(scene, world) {
    const car = makePoliceCar();
    this.view = car;
    this.root = car.group;
    bakeRigid(this.root, { bounds: [0, 0.8, 0, 2.6], lowPoly: true });
    this.root.visible = false;
    scene.add(this.root);
    this.blob = makeBlobShadow(1.6);
    this.blob.visible = false;
    scene.add(this.blob);
    this.active = false;
    this.state = 'drive';
    this.t = 0;
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.prevX = 0;
    this.prevZ = 0;
    this.yaw = 0;
    this.prevYaw = 0;
    this.baseYaw = 0;
    this.leaveFrom = 0;
    this.dirX = 0;
    this.dirZ = 0;
    this.speed = 0;
    this.toX = 0;
    this.toZ = 0;
    this.driven = 0;
    this.world = world;
    // One collider, reused (taken out of the world while the car isn't parked).
    this.collider = null;
    this.parked = false;
  }

  // Footprint across or along x, as a collider.
  park(world) {
    const L = P.car.length / 2;
    const W = P.car.width / 2;
    const alongX = Math.abs(Math.sin(this.yaw)) > 0.7;
    const hx = alongX ? L : W;
    const hz = alongX ? W : L;
    if (!this.collider || this.world !== world) {
      this.world = world;
      this.collider = world.addBox(this.x - hx, this.y, this.z - hz, this.x + hx, this.y + P.car.height, this.z + hz, 'police car');
    } else {
      const c = this.collider;
      world.removeCollider(c);
      c.minX = this.x - hx;
      c.maxX = this.x + hx;
      c.minZ = this.z - hz;
      c.maxZ = this.z + hz;
      c.minY = this.y;
      c.maxY = c.lowY = this.y + P.car.height;
      world.restoreCollider(c);
    }
    this.parked = true;
  }

  unpark() {
    if (this.collider && this.parked) this.world.removeCollider(this.collider);
    this.parked = false;
  }

  hide() {
    this.unpark();
    this.active = false;
    this.root.visible = false;
    this.blob.visible = false;
  }
}

export class Police {
  constructor(scene, pool) {
    this.scene = scene;
    this.pool = pool;
    this.cops = [];
    for (let i = 0; i < MAX_COPS; i++) this.cops.push(new Cop(i));
    this.nav = null;
    this.world = null;
    this.hideSpots = [];
    this.intersections = [];
    this.roads = [];
    this.listeners = [];
    this.ctx = null;
    this.time = 0;

    this.heat = 0;
    this.risingT = 0;        // s left of the heat badges flashing
    this.sinceChaos = 99;
    this.unseenT = 0;        // s since a cop (or the drone) last saw you
    this.hiddenT = 0;        // s hidden and unseen
    this.hideBlown = false;  // a cop saw you go in
    this.copSeesPlayer = false;
    this.droneSees = false;
    this.knownX = 0;         // where they last saw you
    this.knownY = 0;
    this.knownZ = 0;
    this.lastStars = 0;
    this.spawnT = 0;
    this.carCooldown = 0;
    this.roadblockCooldown = 0;
    this.bustedT = 0;        // > 0: the Busted pose is playing
    this.nearSpot = null;    // the hide spot in reach (the Hide button shows)
    this.stats = { busted: 0, lost: 0, tased: 0, spawned: 0 };

    // Vehicles and the drone are built once and reused.
    this.car = null;
    this.blockCar = null;
    this.barriers = [];
    this.barrierColliders = [];
    this.roadblock = { active: false, life: 0, x: 0, z: 0 };
    this.drone = null;

    // Taser bolts: a stretched glowing box each.
    this.boltGeo = new THREE.BoxGeometry(0.07, 0.07, 0.7);
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xfff275 });
    for (const c of this.cops) {
      const m = new THREE.Mesh(this.boltGeo, this.boltMat);
      m.visible = false;
      m.name = 'taser bolt';
      scene.add(m);
      c.bolt.mesh = m;
    }
    this.taserGeo = new THREE.BoxGeometry(0.05, 0.13, 0.08);
    this.taserMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
    this._g = { found: false, height: 0, collider: null, slopeX: 0, slopeZ: 0 };
    this._dir = { x: 0, z: 0 };
    this._carCtx = { speed: 0 };
    this._droneCtx = { vx: 0, vz: 0 };
  }

  // ctx: { player, pizza, shift, sight, districtAt }
  bind(ctx) {
    this.ctx = ctx;
  }

  setMap(nav, world, map) {
    this.clear();
    this.nav = nav;
    this.world = world;
    this.hideSpots = (map && map.hideSpots) || [];
    this.intersections = (map && map.intersections) || [];
    this.roads = (map && map.roads) || [];
    for (const c of this.cops) c.agent = nav ? new Agent(nav, world, NAV.STREET) : null;
    if (nav && !this.car) this.buildVehicles();
    if (this.car) {
      this.car.collider = null;
      this.blockCar.collider = null;
      this.barrierColliders.length = 0;
    }
  }

  buildVehicles() {
    const s = this.scene;
    this.car = new Car(s, this.world);
    this.blockCar = new Car(s, this.world);
    const B = P.barrier;
    for (let i = 0; i < P.roadblock.barriers; i++) {
      const g = new THREE.Group();
      g.name = 'police barrier';
      part(g, B.length, 0.32, B.depth * 0.5, 0xf1faee, { y: B.height - 0.2, r: 0.04 });
      for (const u of [-0.75, -0.25, 0.25, 0.75]) part(g, 0.22, 0.3, B.depth * 0.52, 0xe63946, { x: u * B.length * 0.5 + 0.04, y: B.height - 0.2, r: 0.02, outline: false });
      for (const sx of [-1, 1]) {
        part(g, 0.08, B.height - 0.2, 0.08, 0x3d405b, { x: sx * B.length * 0.4, y: (B.height - 0.2) / 2, r: 0.02 });
        part(g, 0.1, 0.06, B.depth, 0x3d405b, { x: sx * B.length * 0.4, y: 0.03, r: 0.02 });
      }
      g.visible = false;
      s.add(g);
      this.barriers.push(g);
    }
    const d = makeDrone();
    bakeRigid(d.group, { bounds: [0, 1.6, 0, 0.8], lowPoly: true });
    d.group.visible = false;
    s.add(d.group);
    const light = new THREE.Mesh(new THREE.CircleGeometry(P.drone.lightRadius, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.28, depthWrite: false }));
    light.renderOrder = 4;
    light.visible = false;
    s.add(light);
    this.drone = { view: d, light, active: false, leaving: false, t: 0, x: 0, y: 0, z: 0, prevX: 0, prevY: 0, prevZ: 0, vx: 0, vz: 0, sightT: 0 };
  }

  on(fn) {
    this.listeners.push(fn);
  }

  emit(type, value) {
    for (let i = 0; i < this.listeners.length; i++) this.listeners[i](type, value === undefined ? 0 : value, this);
  }

  // ---------- Heat ----------

  get stars() {
    return Math.min(3, Math.floor(this.heat / P.perStar + 1e-6));
  }

  get rising() {
    return this.risingT > 0;
  }

  get busted() {
    return this.bustedT > 0;
  }

  // Something chaotic happened where the police might hear of it.
  chaos(amount) {
    if (!this.nav || amount <= 0 || this.bustedT > 0) return;
    this.heat = Math.min(P.maxHeat, this.heat + amount);
    this.sinceChaos = 0;
    this.risingT = P.risingFlash;
    // They know where it happened.
    const p = this.ctx.player;
    this.knownX = p.x;
    this.knownY = p.y;
    this.knownZ = p.z;
    this.unseenT = 0;
    this.checkStars();
  }

  checkStars() {
    const s = this.stars;
    if (s !== this.lastStars) {
      this.lastStars = s;
      this.emit(POEVENT.STARS, s);
    }
  }

  // You lost them: heat to 0, everyone leaves.
  loseHeat() {
    this.heat = 0;
    this.hiddenT = 0;
    this.unseenT = 0;
    this.stats.lost++;
    this.checkStars();
    this.emit(POEVENT.HEAT_LOST);
  }

  // ---------- Hide spots ----------

  // The hide spot in reach of the courier, or null.
  findSpot() {
    const p = this.ctx.player;
    let best = null;
    let bestD = P.hideRadius * P.hideRadius;
    for (let i = 0; i < this.hideSpots.length; i++) {
      const s = this.hideSpots[i];
      const dx = s.x - p.x;
      const dz = s.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > bestD || Math.abs(s.y - p.y) > 1.6) continue;
      bestD = d2;
      best = s;
    }
    return best;
  }

  // Hide button.
  interact() {
    const p = this.ctx.player;
    if (p.state === PSTATE.HIDE) {
      p.exitHide();
      return;
    }
    const s = this.nearSpot;
    if (!s) return;
    if (p.state !== PSTATE.GROUND && p.state !== PSTATE.SLIDE && p.state !== PSTATE.ROLL && p.state !== PSTATE.STUMBLE) return;
    this.hideBlown = this.copSeesPlayer && this.heat > 0;
    this.hiddenT = 0;
    p.enterHide(s);
    this.emit(POEVENT.HIDE, this.hideBlown);
  }

  // ---------- Fixed step ----------

  update(dt, a) {
    if (!this.nav || !this.ctx) return;
    const c = this.ctx;
    const p = c.player;
    this.time += dt;
    if (this.risingT > 0) this.risingT -= dt;

    // Hide spot in reach (and the button).
    this.nearSpot = p.state === PSTATE.HIDE ? p.hideSpot : this.findSpot();
    if (a.interact && a.interact.pressed) this.interact();

    if (this.bustedT > 0) {
      this.updateBusted(dt);
      return;
    }

    // Trespassing on a building site.
    if (c.districtAt) {
      const d = c.districtAt(p.x, p.z);
      if (d && d.id === 'construction' && d.built) this.chaos(P.chaos.trespassPerSecond * dt);
    }

    // Who can see you?
    let sees = false;
    for (const cop of this.cops) {
      if (!cop.active) continue;
      cop.sightT -= dt;
      if (cop.sightT <= 0) {
        cop.sightT += P.sightEvery;
        cop.sees = this.copCanSee(cop);
      }
      if (cop.sees) sees = true;
    }
    if (this.drone && this.drone.active && !this.drone.leaving) {
      const d = this.drone;
      d.sightT -= dt;
      if (d.sightT <= 0) {
        d.sightT += P.sightEvery * 2;
        this.droneSees = this.droneCanSee();
      }
      if (this.droneSees) sees = true;
    } else {
      this.droneSees = false;
    }
    this.copSeesPlayer = sees;
    if (sees) {
      this.knownX = p.x;
      this.knownY = p.y;
      this.knownZ = p.z;
      this.unseenT = 0;
    } else {
      this.unseenT += dt;
    }

    // Heat drains when things have been quiet.
    this.sinceChaos += dt;
    if (this.heat > 0 && this.sinceChaos > P.drainDelay && !sees) {
      this.heat = Math.max(0, this.heat - P.drainRate * dt);
    }

    // Losing them.
    if (this.heat > 0 && this.anyUnits()) {
      if (p.state === PSTATE.HIDE && !this.hideBlown && !sees) {
        this.hiddenT += dt;
        if (this.hiddenT >= P.hideUnseenTime) this.loseHeat();
      } else {
        this.hiddenT = 0;
      }
      if (this.heat > 0 && this.unseenT >= P.losLoseTime) this.loseHeat();
    }
    if (p.state !== PSTATE.HIDE) this.hideBlown = false;
    this.checkStars();

    this.manageUnits(dt);
    for (const cop of this.cops) if (cop.active) this.updateCop(cop, dt);
    // Cops don't stand inside each other.
    for (let i = 0; i < this.cops.length; i++) {
      const a = this.cops[i];
      if (!a.active) continue;
      for (let j = i + 1; j < this.cops.length; j++) if (this.cops[j].active) separate(a.agent, this.cops[j].agent, P.copSpacing);
    }
    this.updateCar(dt);
    this.updateRoadblock(dt);
    this.updateDrone(dt);
  }

  anyUnits() {
    for (const c of this.cops) if (c.active && c.state !== CSTATE.LEAVE) return true;
    return (this.drone && this.drone.active && !this.drone.leaving) || (this.car && this.car.active);
  }

  copCanSee(cop) {
    const p = this.ctx.player;
    const ag = cop.agent;
    if (cop.state === CSTATE.LEAVE) return false;
    const dx = p.x - ag.x;
    const dz = p.z - ag.z;
    const d2 = dx * dx + dz * dz;
    if (p.state === PSTATE.HIDE) return d2 < P.hiddenSeeRadius * P.hiddenSeeRadius;
    if (d2 > P.sightRange * P.sightRange) return false;
    return this.ctx.sight.lineClear(ag.x, ag.y + P.eyeHeight, ag.z, p.x, p.y + 1.2, p.z);
  }

  droneCanSee() {
    const p = this.ctx.player;
    const d = this.drone;
    if (p.state === PSTATE.HIDE) return false;
    const dx = p.x - d.x;
    const dy = p.y - d.y;
    const dz = p.z - d.z;
    if (dx * dx + dy * dy + dz * dz > P.drone.range * P.drone.range) return false;
    return this.ctx.sight.lineClear(d.x, d.y - 0.3, d.z, p.x, p.y + 1.4, p.z);
  }

  // Brings in (or sends away) cops, the car, the drone and roadblocks for the star level.
  manageUnits(dt) {
    const stars = this.stars;
    const wantFoot = P.foot[stars];
    const wantTaser = P.taserCops[stars];
    let foot = 0;
    let taser = 0;
    for (const c of this.cops) {
      if (!c.active || c.state === CSTATE.LEAVE) continue;
      if (c.taser) taser++;
      else foot++;
    }
    // Too many for the heat: the extras head off.
    for (const c of this.cops) {
      if (!c.active || c.state === CSTATE.LEAVE) continue;
      if (c.taser && taser > wantTaser) {
        this.startLeave(c);
        taser--;
      } else if (!c.taser && foot > wantFoot) {
        this.startLeave(c);
        foot--;
      }
    }
    this.spawnT -= dt;
    if (this.spawnT <= 0 && (foot < wantFoot || taser < wantTaser)) {
      this.spawnT = this.spawnCop(taser < wantTaser) ? P.spawnEvery : 0.5;
    }
    // Patrol car at 2 stars and up.
    this.carCooldown -= dt;
    if (stars >= 2 && !this.car.active && this.carCooldown <= 0) {
      if (!this.spawnCar()) this.carCooldown = 1;
    }
    if (stars < 2 && this.car.active && this.car.state !== 'leave') this.carLeave();
    // Drone and roadblocks at 3.
    const d = this.drone;
    if (stars >= 3 && !d.active) this.spawnDrone();
    if (stars < 3 && d.active && !d.leaving) {
      d.leaving = true;
      d.t = 0;
    }
    this.roadblockCooldown -= dt;
    if (stars >= 3 && !this.roadblock.active && this.roadblockCooldown <= 0) {
      if (!this.placeRoadblock()) this.roadblockCooldown = 1.5;
    }
  }

  // ---------- Foot cops ----------

  spawnCop(withTaser) {
    let slot = null;
    for (const c of this.cops) if (!c.active) { slot = c; break; }
    if (!slot) return false;
    const p = this.ctx.player;
    const sight = this.ctx.sight;
    sight.update();
    const nav = this.nav;
    let node = -1;
    for (let i = 0; i < 12; i++) {
      const n = nav.randomNodeAround(p.x, p.z, P.spawnDist[0], P.spawnDist[1], 3, Math.random, 6);
      if (n < 0) continue;
      if (!sight.unseen(nav.nodeX(n), nav.nodeY[n], nav.nodeZ(n))) continue;
      node = n;
      break;
    }
    if (node < 0) return false;
    const c = slot;
    c.active = true;
    c.taser = withTaser;
    c.agent.place(nav.nodeX(node), nav.nodeY[node], nav.nodeZ(node), headingOf(p.x - nav.nodeX(node), p.z - nav.nodeZ(node)));
    c.body = this.pool.get('cop');
    if (withTaser) {
      if (!c.prop) {
        c.prop = new THREE.Mesh(this.taserGeo, this.taserMat);
        c.prop.position.set(0, -0.12, 0.05);
      }
      c.body.rig.wristR.add(c.prop);
    }
    c.state = CSTATE.CHASE;
    c.stateTime = 0;
    c.repathT = 0;
    c.sees = false;
    c.whistled = false;
    c.bustT = 0;
    c.taseCooldown = 1;
    this.stats.spawned++;
    return true;
  }

  despawnCop(c) {
    if (!c.active) return;
    c.active = false;
    if (c.prop && c.prop.parent) c.prop.parent.remove(c.prop);
    if (c.body) {
      c.body.anim.setLabMode(null);
      this.pool.release(c.body);
      c.body = null;
    }
  }

  setState(c, s) {
    c.state = s;
    c.stateTime = 0;
  }

  startLeave(c) {
    const p = this.ctx.player;
    const ag = c.agent;
    this.setState(c, CSTATE.LEAVE);
    if (c.body) c.body.anim.setLabMode(null);
    let dx = ag.x - p.x;
    let dz = ag.z - p.z;
    const d = Math.sqrt(dx * dx + dz * dz) || 1;
    dx /= d;
    dz /= d;
    ag.goalX = ag.x + dx * 40;
    ag.goalY = ag.y;
    ag.goalZ = ag.z + dz * 40;
    ag.clearPath();
    c.repathT = 0;
  }

  updateCop(c, dt) {
    const p = this.ctx.player;
    const ag = c.agent;
    ag.beginStep();
    c.stateTime += dt;
    c.taseCooldown -= dt;
    const dx = p.x - ag.x;
    const dz = p.z - ag.z;
    c.distance = Math.sqrt(dx * dx + dz * dz);
    this.updateBolt(c, dt);

    switch (c.state) {
      case CSTATE.CHASE: this.updateChase(c, dt); break;
      case CSTATE.TASE: this.updateTase(c, dt); break;
      case CSTATE.SEARCH: this.updateSearch(c, dt); break;
      case CSTATE.LEAVE: this.updateLeave(c, dt); break;
      default: break;
    }
    if (c.active && this.ctx.breakables && ag.hSpeed > 4) this.ctx.breakables.barge(ag.x, ag.y, ag.z);
  }

  updateChase(c, dt) {
    const p = this.ctx.player;
    const ag = c.agent;
    if (this.heat <= 0) {
      this.startLeave(c);
      return;
    }
    // Whistle on first sight.
    if (c.sees && !c.whistled && c.distance < P.whistleRange) {
      c.whistled = true;
      if (c.body) c.body.anim.react('determined', 1);
      this.emit(POEVENT.WHISTLE, c);
    }
    // Where to: you (if anyone can see you), else where you were last seen. A cop who
    // saw you hide comes to pull you out.
    const hidden = p.state === PSTATE.HIDE;
    let tx = this.knownX;
    let ty = this.knownY;
    let tz = this.knownZ;
    if (hidden && this.hideBlown && p.hideSpot) {
      tx = p.hideSpot.x;
      ty = p.hideSpot.y;
      tz = p.hideSpot.z;
    }
    const ddx = tx - ag.x;
    const ddz = tz - ag.z;
    const dd = Math.sqrt(ddx * ddx + ddz * ddz);
    if (!ag.busy && ag.grounded && dd < CONFIG.THIEVES.directChase && Math.abs(ty - ag.y) < 1) {
      ag.steer(dt, tx, tz, dd < P.standOff ? 0 : P.footSpeed);
    } else {
      c.repathT -= dt;
      if (!ag.busy && (c.repathT <= 0 || ag.pathDone)) {
        if (ag.seek(tx, ty, tz)) c.repathT = P.repath;
      }
      ag.follow(dt, P.footSpeed);
      if (ag.stuck >= 2 && !ag.busy) {
        if (!c.seenByCamera && ag.skipAhead()) ag.stuck = 0;
        else c.repathT = 0;
      }
    }

    // Pull you out of a hide spot they saw you go into.
    if (hidden && this.hideBlown && c.distance < P.pullOutRadius) {
      p.exitHide();
      this.hideBlown = false;
    }

    // Busted: touching you for a second while you're slow.
    if (!hidden && p.state !== PSTATE.HELD && c.distance <= P.bustRadius && Math.abs(p.y - ag.y) < 1.2 && p.hSpeed < P.bustMaxSpeed) {
      c.bustT += dt;
      if (c.bustT >= P.bustTime) {
        this.startBusted(c);
        return;
      }
    } else {
      c.bustT = Math.max(0, c.bustT - dt * 2);
    }

    // Taser: in range, with sight.
    if (c.taser && c.sees && c.taseCooldown <= 0 && !c.bolt.active && c.distance <= P.taser.range && c.distance >= P.taser.minRange && !hidden) {
      this.setState(c, CSTATE.TASE);
      if (c.body) c.body.anim.react('focused', 0.8);
      return;
    }

    // Lost you: look around.
    if (!this.copSeesPlayer && dd < 2 && !hidden) {
      this.setState(c, CSTATE.SEARCH);
      ag.clearPath();
    }
  }

  updateTase(c, dt) {
    const p = this.ctx.player;
    const ag = c.agent;
    ag.brake(dt);
    ag.face(headingOf(p.x - ag.x, p.z - ag.z), dt);
    if (c.stateTime < P.taser.windup) return;
    // Fire at where you are now.
    const b = c.bolt;
    const fx = Math.sin(ag.yaw);
    const fz = -Math.cos(ag.yaw);
    b.x = ag.x + fx * 0.5;
    b.y = ag.y + 1.2;
    b.z = ag.z + fz * 0.5;
    let dx = p.x - b.x;
    let dy = p.y + 1.0 - b.y;
    let dz = p.z - b.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    b.dx = dx / d;
    b.dy = dy / d;
    b.dz = dz / d;
    b.flown = 0;
    b.active = true;
    c.taseCooldown = P.taser.cooldown;
    this.setState(c, CSTATE.CHASE);
  }

  updateBolt(c, dt) {
    const b = c.bolt;
    if (!b.active) return;
    const p = this.ctx.player;
    const step = P.taser.boltSpeed * dt;
    const n = 3;
    for (let i = 0; i < n; i++) {
      b.x += b.dx * step / n;
      b.y += b.dy * step / n;
      b.z += b.dz * step / n;
      b.flown += step / n;
      const hx = p.x - b.x;
      const hy = p.y + 1.0 - b.y;
      const hz = p.z - b.z;
      if (hx * hx + hy * hy * 0.5 + hz * hz < P.boltHitRadius * P.boltHitRadius && p.state !== PSTATE.HIDE) {
        b.active = false;
        if (p.state === PSTATE.DASH) {
          this.emit(POEVENT.DODGED);
        } else {
          p.tase(P.taser.slowTime, P.taser.slowMul);
          if (this.ctx.pizza.holding) this.ctx.pizza.damage(P.taser.conditionLoss);
          this.stats.tased++;
          this.emit(POEVENT.TASED);
        }
        return;
      }
    }
    if (b.flown > P.boltMaxRange || this.world.overlapsColumn(b.x, b.z, 0.05, b.y - 0.05, b.y + 0.05)) b.active = false;
  }

  updateSearch(c, dt) {
    const ag = c.agent;
    if (this.heat <= 0) {
      this.startLeave(c);
      return;
    }
    if (this.copSeesPlayer) {
      this.setState(c, CSTATE.CHASE);
      c.repathT = 0;
      return;
    }
    // Wander around where they lost you.
    c.repathT -= dt;
    if (!ag.busy && (ag.pathDone || c.repathT <= 0) && c.repathT <= 0) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * P.searchWander;
      if (ag.seek(this.knownX + Math.sin(a) * r, this.knownY, this.knownZ - Math.cos(a) * r)) c.repathT = 2.5;
    }
    ag.follow(dt, P.footSpeed * 0.45);
    if (c.stateTime > P.searchTime) this.startLeave(c);
  }

  updateLeave(c, dt) {
    const ag = c.agent;
    c.repathT -= dt;
    if (!ag.busy && !ag.hasPath && c.repathT <= 0) {
      if (ag.seek(ag.goalX, ag.goalY, ag.goalZ)) c.repathT = 3;
    }
    ag.follow(dt, P.footSpeed * 0.7);
    const far = !c.body || c.body.distance > P.leaveDist;
    if ((!c.seenByCamera && (far || c.stateTime > P.leaveMax)) || c.stateTime > P.leaveMax * 2) this.despawnCop(c);
  }

  // ---------- Busted ----------

  startBusted(cop) {
    const p = this.ctx.player;
    this.bustedT = P.bustedHold;
    this.stats.busted++;
    p.hold();
    for (const c of this.cops) {
      if (!c.active) continue;
      c.bolt.active = false;
      if (c.body) c.body.anim.react(c === cop ? 'happy' : 'determined', 1.5);
    }
    this.emit(POEVENT.BUSTED, cop);
  }

  updateBusted(dt) {
    const p = this.ctx.player;
    for (const c of this.cops) {
      if (!c.active) continue;
      c.agent.beginStep();
      c.agent.brake(dt);
      c.agent.face(headingOf(p.x - c.agent.x, p.z - c.agent.z), dt);
    }
    this.bustedT -= dt;
    if (this.bustedT > 0) return;
    this.bustedT = 0;
    const c = this.ctx;
    // The pizza is confiscated, and that's a strike.
    if (c.pizza.hasPizza) c.pizza.lose('busted');
    const sh = c.shift;
    if (sh && sh.active) {
      if (sh.order && sh.order.status === 'active' && sh.order.pickedUp) sh.fail('busted');
      else if (sh.phase !== 'firing') sh.strike('busted');
    }
    this.heat = 0;
    this.unseenT = 0;
    this.hiddenT = 0;
    this.checkStars();
    this.clearUnits();
    p.release();
    this.emit(POEVENT.BUSTED_DONE);
  }

  // ---------- Patrol car ----------

  // The point in front of the courier (where they're heading).
  aheadDir(out) {
    const p = this.ctx.player;
    let fx = p.vx;
    let fz = p.vz;
    const s = Math.sqrt(fx * fx + fz * fz);
    if (s < 2) {
      fx = Math.sin(p.yaw);
      fz = -Math.cos(p.yaw);
    } else {
      fx /= s;
      fz /= s;
    }
    out.x = fx;
    out.z = fz;
    return out;
  }

  onRoad(x, z) {
    for (let i = 0; i < this.roads.length; i++) {
      const r = this.roads[i];
      if (x > r.x0 + 1 && x < r.x1 - 1 && z > r.z0 + 1 && z < r.z1 - 1) return true;
    }
    return false;
  }

  // A junction ahead of you within [lo, hi] m (best lined up with where you're going).
  pickJunction(lo, hi, needUnseen) {
    const p = this.ctx.player;
    const f = this.aheadDir(this._dir);
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < this.intersections.length; i++) {
      const j = this.intersections[i];
      const dx = j.x - p.x;
      const dz = j.z - p.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < lo || d > hi) continue;
      const along = (dx * f.x + dz * f.z) / d;
      if (needUnseen && !this.ctx.sight.unseen(j.x, j.y, j.z)) continue;
      // Ahead of you is best; behind you will do if there's nothing else.
      const score = along * 2 - d / hi;
      if (score > bestScore) {
        bestScore = score;
        best = j;
      }
    }
    return best;
  }

  spawnCar() {
    const p = this.ctx.player;
    const sight = this.ctx.sight;
    sight.update();
    const j = this.pickJunction(P.car.ahead[0], P.car.ahead[1], false);
    if (!j) return false;
    // Come in along a road into the junction, from a start you can't see.
    const dirs = [1, 0, -1, 0, 0, 1, 0, -1];
    const start = Math.floor(Math.random() * 4);
    for (let k = 0; k < 4; k++) {
      const i = (start + k) % 4;
      const ax = dirs[i * 2];
      const az = dirs[i * 2 + 1];
      const sx = j.x + ax * 40;
      const sz = j.z + az * 40;
      if (!this.onRoad(sx, sz) || !sight.unseen(sx, j.y, sz)) continue;
      // Don't drive in through you.
      const px = p.x - sx;
      const pz = p.z - sz;
      const t = px * -ax + pz * -az;
      if (t > 0 && t < 40 && Math.abs(px * az - pz * ax) < 3) continue;
      const car = this.car;
      car.active = true;
      car.state = 'drive';
      car.t = 0;
      car.x = car.prevX = sx;
      car.z = car.prevZ = sz;
      car.y = j.y;
      car.dirX = -ax;
      car.dirZ = -az;
      car.yaw = car.prevYaw = car.baseYaw = headingOf(-ax, -az);
      car.speed = P.car.speed;
      car.toX = j.x;
      car.toZ = j.z;
      car.driven = 0;
      car.root.visible = true;
      car.blob.visible = true;
      return true;
    }
    return false;
  }

  carLeave() {
    const car = this.car;
    car.leaveFrom = car.yaw;
    car.unpark();
    car.state = 'leave';
    car.t = 0;
    car.driven = 0;
  }

  updateCar(dt) {
    const car = this.car;
    if (!car || !car.active) return;
    car.prevX = car.x;
    car.prevZ = car.z;
    car.prevYaw = car.yaw;
    car.t += dt;
    switch (car.state) {
      case 'drive': {
        const dx = car.toX - car.x;
        const dz = car.toZ - car.z;
        const d = dx * car.dirX + dz * car.dirZ;
        let v = Math.min(P.car.speed, Math.max(2, (d / P.carBrake) * P.car.speed));
        if (this.blockedByPlayer(car)) v = 0;
        car.speed += (v - car.speed) * Math.min(1, dt * 4);
        const step = Math.min(car.speed * dt, Math.max(0, d));
        car.x += car.dirX * step;
        car.z += car.dirZ * step;
        if (d <= 0.05) {
          car.state = 'turn';
          car.t = 0;
          car.speed = 0;
        }
        break;
      }
      case 'turn': {
        // Swing round to sit across the junction.
        const k = Math.min(1, car.t / P.carTurnTime);
        car.yaw = car.baseYaw + (Math.PI / 2) * (k * k * (3 - 2 * k));
        if (k >= 1) {
          car.state = 'park';
          car.t = 0;
          car.park(this.world);
        }
        break;
      }
      case 'park':
        if (car.t >= P.car.parkTime) this.carLeave();
        break;
      case 'leave': {
        // Straighten up and drive on, then vanish out of sight.
        const k = Math.min(1, car.t / P.carTurnTime);
        car.yaw = car.leaveFrom + (car.baseYaw - car.leaveFrom) * (k * k * (3 - 2 * k));
        let v = P.car.speed * 0.7;
        if (this.blockedByPlayer(car)) v = 0;
        car.speed += (v - car.speed) * Math.min(1, dt * 2);
        car.x += car.dirX * car.speed * dt;
        car.z += car.dirZ * car.speed * dt;
        car.driven += car.speed * dt;
        const seen = this.ctx.sight.onScreen(car.x, car.y, car.z, 3);
        if ((car.driven > P.carLeaveDist && !seen) || car.t > 12) {
          car.hide();
          this.carCooldown = 6;
        }
        break;
      }
      default:
        break;
    }
  }

  // Is the courier just in front of the car? (It stops for you.)
  blockedByPlayer(car) {
    const p = this.ctx.player;
    const dx = p.x - car.x;
    const dz = p.z - car.z;
    const ahead = dx * car.dirX + dz * car.dirZ;
    const side = Math.abs(dx * car.dirZ - dz * car.dirX);
    return ahead > 0 && ahead < P.carStopAhead && side < P.car.width && Math.abs(p.y - car.y) < 2;
  }

  // ---------- Roadblocks ----------

  placeRoadblock() {
    const sight = this.ctx.sight;
    sight.update();
    const j = this.pickJunction(P.roadblock.ahead[0], P.roadblock.ahead[1], true);
    if (!j) return false;
    if (this.car.active && Math.abs(this.car.toX - j.x) < 1 && Math.abs(this.car.toZ - j.z) < 1) return false;
    const f = this.aheadDir(this._dir);
    // Across your way in: the car sideways in the middle, a barrier each side.
    const alongX = Math.abs(f.x) > Math.abs(f.z);   // you're coming along x: block across z
    const car = this.blockCar;
    car.active = true;
    car.state = 'park';
    car.x = car.prevX = j.x;
    car.z = car.prevZ = j.z;
    car.y = j.y;
    car.yaw = car.prevYaw = alongX ? 0 : Math.PI / 2;
    car.speed = 0;
    car.park(this.world);
    car.root.visible = true;
    car.blob.visible = true;
    const B = P.barrier;
    const off = P.car.length / 2 + B.length / 2 + 0.3;
    for (let i = 0; i < this.barriers.length; i++) {
      const s = i === 0 ? -1 : 1;
      const bx = alongX ? j.x : j.x + s * off;
      const bz = alongX ? j.z + s * off : j.z;
      const g = this.barriers[i];
      g.position.set(bx, j.y, bz);
      g.rotation.y = alongX ? Math.PI / 2 : 0;
      g.visible = true;
      const hx = alongX ? B.depth / 2 : B.length / 2;
      const hz = alongX ? B.length / 2 : B.depth / 2;
      let col = this.barrierColliders[i];
      if (!col) {
        col = this.world.addBox(bx - hx, j.y, bz - hz, bx + hx, j.y + B.height, bz + hz, 'barrier');
        this.barrierColliders[i] = col;
      } else {
        this.world.removeCollider(col);
        col.minX = bx - hx;
        col.maxX = bx + hx;
        col.minZ = bz - hz;
        col.maxZ = bz + hz;
        col.minY = j.y;
        col.maxY = col.lowY = j.y + B.height;
        this.world.restoreCollider(col);
      }
    }
    const rb = this.roadblock;
    rb.active = true;
    rb.life = P.roadblock.life;
    rb.x = j.x;
    rb.z = j.z;
    return true;
  }

  removeRoadblock() {
    const rb = this.roadblock;
    if (!rb.active) return;
    rb.active = false;
    this.blockCar.hide();
    for (const g of this.barriers) g.visible = false;
    for (const col of this.barrierColliders) if (col) this.world.removeCollider(col);
    this.roadblockCooldown = 4;
  }

  updateRoadblock(dt) {
    const rb = this.roadblock;
    if (!rb.active) return;
    rb.life -= dt;
    const done = rb.life <= 0 || this.stars < 3;
    // Clear it away where you can't see it go (or once it's long past).
    if (done && (!this.ctx.sight.onScreen(rb.x, 0, rb.z, 5) || rb.life < -P.roadblock.life)) this.removeRoadblock();
  }

  // ---------- Drone ----------

  spawnDrone() {
    const p = this.ctx.player;
    const d = this.drone;
    const f = this.aheadDir(this._dir);
    d.active = true;
    d.leaving = false;
    d.t = 0;
    d.x = d.prevX = p.x - f.x * 40;
    d.z = d.prevZ = p.z - f.z * 40;
    d.y = d.prevY = p.y + P.drone.height + 6;
    d.vx = d.vz = 0;
    d.sightT = 0;
    d.view.group.visible = true;
  }

  updateDrone(dt) {
    const d = this.drone;
    if (!d || !d.active) return;
    const p = this.ctx.player;
    d.prevX = d.x;
    d.prevY = d.y;
    d.prevZ = d.z;
    d.t += dt;
    let tx;
    let ty;
    let tz;
    if (d.leaving) {
      // Up and away.
      tx = d.x + d.vx;
      tz = d.z + d.vz;
      ty = d.y + 8;
      if (d.t > 5) {
        d.active = false;
        d.view.group.visible = false;
        d.light.visible = false;
        return;
      }
    } else {
      // Hangs a little behind you, high up.
      tx = p.x - p.vx * 0.35;
      tz = p.z - p.vz * 0.35;
      ty = Math.max(p.y, 0) + P.drone.height;
    }
    let dx = tx - d.x;
    let dz = tz - d.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const sp = d.leaving ? P.drone.speed * 1.5 : P.drone.speed;
    const want = Math.min(sp, dist * 1.5);
    const wvx = dist > 0.01 ? (dx / dist) * want : 0;
    const wvz = dist > 0.01 ? (dz / dist) * want : 0;
    const k = Math.min(1, dt * 2.5);
    d.vx += (wvx - d.vx) * k;
    d.vz += (wvz - d.vz) * k;
    d.x += d.vx * dt;
    d.z += d.vz * dt;
    d.y += (ty - d.y) * Math.min(1, dt * 1.5);
  }

  // ---------- Clearing up ----------

  clearUnits() {
    for (const c of this.cops) {
      c.bolt.active = false;
      c.bolt.mesh.visible = false;
      this.despawnCop(c);
    }
    if (this.car) {
      if (this.car.active) this.car.hide();
      this.removeRoadblock();
      this.roadblockCooldown = 0;
      const d = this.drone;
      d.active = false;
      d.view.group.visible = false;
      d.light.visible = false;
    }
    this.carCooldown = 0;
  }

  // Heat and everyone gone (map change, new shift, debug).
  clear() {
    this.clearUnits();
    this.heat = 0;
    this.risingT = 0;
    this.sinceChaos = 99;
    this.unseenT = 0;
    this.hiddenT = 0;
    this.hideBlown = false;
    this.copSeesPlayer = false;
    this.bustedT = 0;
    this.lastStars = 0;
    this.nearSpot = null;
  }

  // ---------- Drawing ----------

  render(dt, alpha, cam) {
    if (!this.nav) return;
    const sight = this.ctx.sight;
    for (const c of this.cops) {
      const b = c.bolt;
      b.mesh.visible = b.active;
      if (b.active) {
        b.mesh.position.set(b.x, b.y, b.z);
        b.mesh.lookAt(b.x + b.dx, b.y + b.dy, b.z + b.dz);
      }
      if (!c.active || !c.body) continue;
      const ag = c.agent;
      const x = ag.prevX + (ag.x - ag.prevX) * alpha;
      const y = ag.prevY + (ag.y - ag.prevY) * alpha;
      const z = ag.prevZ + (ag.z - ag.prevZ) * alpha;
      let dyaw = ag.yaw - ag.prevYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const s = c.src;
      s.mode = ag.mode;
      s.vx = ag.vx;
      s.vy = ag.vy;
      s.vz = ag.vz;
      s.speed = ag.hSpeed;
      s.climbDist = ag.climbDist;
      s.groundY = ag.groundY;
      c.body.update(dt, x, y, z, ag.prevYaw + dyaw * alpha, s, cam, null);
      c.seenByCamera = c.body.distance < N.lodFar && sight.onScreen(x, y, z, 1);
    }
    this.renderCar(this.car, dt, alpha);
    this.renderCar(this.blockCar, dt, alpha);
    const d = this.drone;
    if (d && d.active) {
      const x = d.prevX + (d.x - d.prevX) * alpha;
      const y = d.prevY + (d.y - d.prevY) * alpha;
      const z = d.prevZ + (d.z - d.prevZ) * alpha;
      d.view.group.position.set(x, y - 1.6, z);
      this._droneCtx.vx = d.vx;
      this._droneCtx.vz = d.vz;
      d.view.update(dt, this.time, this._droneCtx);
      const g = this._g;
      const ground = this.world.groundAt(x, z, 0.1, y - 0.5, g) ? g.height : 0;
      d.light.position.set(x, ground + 0.06, z);
      d.light.visible = !d.leaving;
      d.light.material.opacity = this.droneSees ? 0.4 : 0.22;
    }
  }

  renderCar(car, dt, alpha) {
    if (!car || !car.active) return;
    const x = car.prevX + (car.x - car.prevX) * alpha;
    const z = car.prevZ + (car.z - car.prevZ) * alpha;
    const yaw = car.prevYaw + (car.yaw - car.prevYaw) * alpha;
    car.root.position.set(x, car.y, z);
    car.root.rotation.y = Math.PI - yaw;
    this._carCtx.speed = car.speed;
    car.view.update(dt, this.time, this._carCtx);
    placeBlobShadow(car.blob, x, car.y, z, 0);
    // A long shadow under a long car.
    car.blob.scale.set(P.car.width * 1.1, 1, P.car.length * 1.05);
    car.blob.rotation.y = -yaw;
  }
}

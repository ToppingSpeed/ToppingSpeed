// Topping Speed: the pizza. Carrying, the Cappy-style throw (hover, return, bounce),
// the delivery throw (aim mode, arc preview, landing ring), hand deliveries, and the
// pizza's heat and condition. Every number is in CONFIG.PIZZA.
//
// Pizza runs in the fixed 60 Hz step as a state machine (PIZZA below):
//   none -> carried (run over a pick-up pad)
//   carried -> windup -> out -> hover -> return -> carried        (tap Throw)
//                        out -> drop (hit a wall) -> return
//   carried -> [aiming] -> lobWindup -> lob -> delivered | ground (missed) -> return
//   carried -> handoff -> delivered                               (walk into the zone)
//   carried (or out) -> stolen (a thief has it) -> ground (thief stunned) -> carried
//                                                -> none (the thief got away: lost)
// Order each step: preStep() (bounce check, before the player moves), player.update(),
// update(). Other systems listen with pizza.on((type, value) => ...); see PZEVENT.
//
// PizzaView draws it: the thrown box, its shadow, the arc preview and landing ring,
// the bounce ring burst, and it drives the courier's throw, lob, aim and catch poses.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { platform } from '../platform.js';
import { PSTATE, PEVENT, headingOf } from '../player/player.js';
import { buildPizzaBox, makeBlobShadow, placeBlobShadow } from '../anim/build.js';

const Z = CONFIG.PIZZA;
const T = Z.throw;
const B = Z.bounce;
const D = Z.delivery;
const PL = CONFIG.PLAYER;
const S = CONFIG.STOPS;
const DEG = Math.PI / 180;

export const PIZZA = Object.freeze({
  NONE: 'none',             // no pizza: run over a pick-up pad
  CARRIED: 'carried',       // in your hands (aiming is a flag on this state)
  WINDUP: 'windup',         // throw pressed: it leaves the hand after throw.releaseDelay
  OUT: 'out',               // flying out, spinning flat like a frisbee
  HOVER: 'hover',           // waiting in the air: land on it to bounce
  DROP: 'drop',             // hit a wall: falls for a moment, then returns
  RETURN: 'return',         // homing back to your hands
  LOB_WINDUP: 'lobWindup',  // delivery throw let go: it leaves the hands after delivery.releaseDelay
  LOB: 'lob',               // delivery throw in flight
  GROUND: 'ground',         // a missed delivery throw lying on the ground
  HANDOFF: 'handoff',       // the customer is taking it (hand delivery)
  STOLEN: 'stolen',         // a thief is running off with it (Phase 5; js/ai/thief.js moves it)
});

export const PZEVENT = Object.freeze({
  PICKED_UP: 'pickedUp',    // value: the pad
  THROW: 'throw',           // wind-up started
  RELEASE: 'release',       // left the hands; value: 'throw' | 'lob' | 'hand'
  RECALL: 'recall',         // Throw tapped while it was out: come back now
  WALL: 'wall',             // a thrown box hit a wall
  HOVER: 'hover',
  CATCH: 'catch',           // back in your hands
  BOUNCE: 'bounce',         // Pizza Step; value: bounces this airtime
  TARGET: 'target',         // hit a bell, button or breakable; value: the target
  AIM_START: 'aimStart',
  AIM_END: 'aimEnd',
  LOB: 'lob',               // delivery throw let go (the release pose starts)
  MISSED: 'missed',         // a delivery throw came down outside the zone
  DELIVERED: 'delivered',   // value: { door, method, metres, style, bonus, midAir, afterKick, heat, condition }
  RUINED: 'ruined',         // value: 'heat' | 'condition'
  DAMAGE: 'damage',         // value: condition lost
  SOGGY: 'soggy',           // value: heat lost to water
  STOLEN: 'stolen',         // a thief took it
  DROPPED: 'dropped',       // a stunned thief dropped it (grab it back)
  RECOVERED: 'recovered',   // you grabbed it back from a thief
  LOST: 'lost',             // gone for good; value: 'thief' | 'busted'
});

// States where the box is out of your hands (you run faster).
const OUT_STATES = new Set([PIZZA.OUT, PIZZA.HOVER, PIZZA.DROP, PIZZA.RETURN, PIZZA.LOB, PIZZA.GROUND]);
// Player states you can throw from.
const THROW_STATES = new Set([PSTATE.GROUND, PSTATE.AIR, PSTATE.SLIDE, PSTATE.DASH]);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class Pizza {
  constructor(player, world) {
    this.player = player;
    this.world = world;

    this.state = PIZZA.NONE;
    this.stateTime = 0;
    this.time = 0;
    this.heat = 0;
    this.condition = 0;

    // The box while it's out of your hands (centre of the box).
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.prevX = 0;
    this.prevY = 0;
    this.prevZ = 0;
    this.spin = 0;           // rad about Y (drawn), integrated here so it interpolates
    this.prevSpin = 0;
    this.travelled = 0;      // m flown out on this throw
    this.outTime = 0;        // s it flies out for
    this.eta = 99;           // s until a returning box reaches your hands
    this.cooldown = 0;       // s until you can throw again after a catch
    this.throwId = 0;
    this.bouncesThisAir = 0;
    this.recovering = false; // on the ground after a thief dropped it (grab = RECOVERED!)

    // Hooks for later phases.
    this.extraBounces = 0;   // Bouncy Box perk (Phase 6)
    this.allowThrow = true;  // Fragile orders: no throws or bounces (Phase 7b)
    this.damageMul = 1;      // Fragile orders: condition damage x2 (Phase 7b)

    // World stops.
    this.pads = [];
    this.doors = [];
    this.targets = [];
    this.targetDoor = null;  // door in range with line of sight (Throw becomes Deliver)
    this.deliverMode = false;

    // Delivery aim.
    this.aiming = false;
    this.aimTime = 0;
    this.aimDoor = null;
    this.aimBaseX = 0;
    this.aimBaseY = 0;
    this.aimBaseZ = 0;
    this.aimFwdX = 0;
    this.aimFwdZ = -1;
    this.aimX = 0;           // where the aim point is now
    this.aimY = 0;
    this.aimZ = 0;
    this.aimYaw = 0;         // heading from you to the aim point
    this.lobToX = 0;
    this.lobToY = 0;
    this.lobToZ = 0;
    this.lobFromX = 0;
    this.lobFromZ = 0;
    this.lobMidAir = false;
    this.lobAfterKick = false;
    this.lastKickTime = -99;

    // Arc preview (filled while aiming): points along the predicted flight.
    this.arcX = new Float32Array(D.arcDots + 1);
    this.arcY = new Float32Array(D.arcDots + 1);
    this.arcZ = new Float32Array(D.arcDots + 1);
    this.arcCount = 0;
    this.arcEndX = 0;
    this.arcEndY = 0;
    this.arcEndZ = 0;
    this.arcHitsZone = false;

    // Hand delivery.
    this.handFromX = 0;
    this.handFromY = 0;
    this.handFromZ = 0;
    this.handDoor = null;

    // Stats for the debug panel (Phase 4 scores them).
    this.deliveries = 0;
    this.lastResult = null;

    this.listeners = [];
    this._g = { found: false, height: 0, collider: null, slopeX: 0, slopeZ: 0 };
    this._hit = { distance: 0, nx: 0, ny: 0, nz: 0, collider: null };
    this._v = { x: 0, y: 0, z: 0 };
    this._lastStick = null; // this step's actions (throws go where the stick points)

    player.on((type, value) => this.onPlayerEvent(type, value));
  }

  // ---------- Events ----------

  on(fn) {
    this.listeners.push(fn);
  }

  emit(type, value) {
    for (let i = 0; i < this.listeners.length; i++) this.listeners[i](type, value === undefined ? 0 : value, this);
  }

  // ---------- Queries ----------

  get hasPizza() {
    return this.state !== PIZZA.NONE;
  }

  // In your hands (including the moment before it leaves them).
  get holding() {
    return this.state === PIZZA.CARRIED || this.state === PIZZA.WINDUP || this.state === PIZZA.LOB_WINDUP;
  }

  get isOut() {
    return OUT_STATES.has(this.state);
  }

  // Can a tap of Throw do something right now? (The HUD greys the button otherwise.)
  get throwReady() {
    if (this.state === PIZZA.OUT || this.state === PIZZA.HOVER || this.state === PIZZA.DROP) return true; // recall
    return this.state === PIZZA.CARRIED && this.canThrowNow();
  }

  canThrowNow() {
    return this.cooldown <= 0 && this.allowThrow && THROW_STATES.has(this.player.state);
  }

  // Can the player take the box back right now?
  playerCanCatch() {
    const s = this.player.state;
    return s !== PSTATE.SPLAT && s !== PSTATE.WATER;
  }

  // Is a point inside a door's delivery zone?
  inZone(door, x, y, z) {
    const dx = x - door.x;
    const dz = z - door.z;
    if (dx * dx + dz * dz > door.radius * door.radius) return false;
    return y >= door.y - D.zoneBelow && y <= door.y + D.zoneAbove;
  }

  // ---------- Setup ----------

  // pads: [{ x, y, z, radius }], doors: [{ x, y, z, radius, ... }],
  // targets: [{ x, y, z, radius, hit() }] (bells, buttons, breakables; thieves later).
  setStops(pads, doors, targets) {
    this.pads = pads || [];
    this.doors = doors || [];
    this.targets = targets || [];
    this.targetDoor = null;
    this.deliverMode = false;
  }

  // A fresh pizza in your hands (pick-up pads, and the debug panel).
  give(pad) {
    this.heat = Z.heatStart;
    this.condition = Z.conditionStart;
    this.cancelAim();
    this.setState(PIZZA.CARRIED);
    this.cooldown = 0;
    this.emit(PZEVENT.PICKED_UP, pad || null);
  }

  // Takes the pizza away without a fuss (debug panel, map changes).
  clear() {
    this.cancelAim();
    this.recovering = false;
    this.setState(PIZZA.NONE);
    this.player.speedMul = 1;
  }

  // ---------- Thieves and police (Phase 5) ----------

  // Is the box somewhere a thief could grab it off (hovering, dropping or on the ground)?
  get loose() {
    return this.state === PIZZA.HOVER || this.state === PIZZA.DROP || this.state === PIZZA.GROUND || this.state === PIZZA.RETURN;
  }

  // A thief has it. From here js/ai/thief.js moves the box (x, y, z) each step.
  steal() {
    if (!this.hasPizza) return;
    this.cancelAim();
    this.recovering = false;
    this.eta = 99;
    this.setState(PIZZA.STOLEN);
    this.emit(PZEVENT.STOLEN);
  }

  // A stunned thief drops it here: it lands on the ground for you to grab.
  dropAt(x, y, z) {
    if (this.state !== PIZZA.STOLEN) return;
    const g = this._g;
    this.x = this.prevX = x;
    this.z = this.prevZ = z;
    this.y = this.prevY = this.world.groundAt(x, z, T.radius * 0.6, y + 0.5, g) ? g.height + T.halfHeight : y;
    this.vx = this.vy = this.vz = 0;
    this.recovering = true;
    this.setState(PIZZA.GROUND);
    this.emit(PZEVENT.DROPPED);
  }

  // Gone for good (the thief reached a hideout, or the police took it). why: 'thief' | 'busted'.
  lose(why) {
    if (!this.hasPizza) return;
    this.cancelAim();
    this.recovering = false;
    this.setState(PIZZA.NONE);
    this.player.speedMul = 1;
    this.emit(PZEVENT.LOST, why);
  }

  setState(s) {
    this.state = s;
    this.stateTime = 0;
  }

  // ---------- Player events: damage, water, wall kicks ----------

  onPlayerEvent(type, value) {
    switch (type) {
      case PEVENT.HARD_LANDING:
      case PEVENT.SPLAT:
        if (this.holding) this.damage(value);
        if (type === PEVENT.SPLAT) this.cancelAim();
        break;
      case PEVENT.WALL_HIT:
        if (this.holding && value > Z.wallSlamSpeed) this.damage(Z.wallSlamLoss);
        break;
      case PEVENT.WATER:
        this.cancelAim();
        if (this.holding) this.soggy(value);
        break;
      case PEVENT.WALL_KICK:
        this.lastKickTime = this.time;
        break;
      case PEVENT.RESPAWN:
        this.bouncesThisAir = 0;
        this.cancelAim();
        if (this.state === PIZZA.WINDUP || this.state === PIZZA.LOB_WINDUP) this.setState(PIZZA.CARRIED);
        break;
      default:
        break;
    }
  }

  damage(amount) {
    if (!this.hasPizza || amount <= 0) return;
    amount *= this.damageMul;
    this.condition = Math.max(0, this.condition - amount);
    this.emit(PZEVENT.DAMAGE, amount);
    if (this.condition <= 0) this.ruin('condition');
  }

  soggy(amount) {
    if (!this.hasPizza || amount <= 0) return;
    this.heat = Math.max(0, this.heat - amount);
    this.emit(PZEVENT.SOGGY, amount);
    if (this.heat <= 0) this.ruin('heat');
  }

  ruin(why) {
    this.cancelAim();
    this.heat = Math.max(0, this.heat);
    this.condition = Math.max(0, this.condition);
    this.setState(PIZZA.NONE);
    this.emit(PZEVENT.RUINED, why);
  }

  // ---------- Fixed step, part 1: before the player moves ----------

  // Pizza bounce: if the player's feet reach the top of the thrown box this step,
  // launch them now (so they never touch the ground under it first).
  preStep(dt) {
    const p = this.player;
    if (this.state !== PIZZA.OUT && this.state !== PIZZA.HOVER) return;
    if (!this.allowThrow || p.state !== PSTATE.AIR || p.vy > B.maxRise) return;
    if (this.bouncesThisAir >= B.perAirtime + this.extraBounces) return;
    const dx = p.x - this.x;
    const dz = p.z - this.z;
    const d2 = dx * dx + dz * dz;
    const top = this.y + T.halfHeight;
    // Landing assist: falling on it from close by, where would you come down? If that
    // misses the box, drift towards it (nothing changes when you're on target).
    if (p.vy < B.maxRise && d2 < B.assistRadius * B.assistRadius && p.y > top - B.below && p.y < top + B.assistHeight) {
      const h = Math.max(0, p.y - top);
      const t = Math.max(dt, (Math.sqrt(p.vy * p.vy + 2 * PL.gravity * h) + p.vy) / PL.gravity);
      const mx = dx + p.vx * t;
      const mz = dz + p.vz * t;
      const miss = Math.sqrt(mx * mx + mz * mz);
      const aim = B.radius * 0.5;
      if (miss > aim) {
        // A gentle drift of position (the air speed cap would undo a push).
        const step = Math.min(B.assistSpeed, (miss - aim) / t) * dt;
        p.x -= (mx / miss) * step;
        p.z -= (mz / miss) * step;
      }
    }
    if (d2 > B.radius * B.radius) return;
    // Feet reach the top this step, or are a little under it (a late landing, or the
    // top of a jump that only just reached it).
    const next = p.y + (p.vy - PL.gravity * dt) * dt;
    if (p.y < top - B.below || Math.min(p.y, next) > top + 0.02) return;

    this.bouncesThisAir++;
    p.pizzaBounce(top, B.speed);
    this.emit(PZEVENT.BOUNCE, this.bouncesThisAir);
    this.damage(Z.bounceLoss);
    // Like a cap after a cap jump, it flies straight back to your hands.
    if (this.state === PIZZA.OUT || this.state === PIZZA.HOVER) this.setState(PIZZA.RETURN);
  }

  // ---------- Fixed step, part 2: after the player moves ----------

  update(dt, a) {
    const p = this.player;
    this._lastStick = a;
    this.time += dt;
    this.stateTime += dt;
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevSpin = this.spin;
    this.cooldown -= dt;

    // A landing (or anything that isn't flying) starts a new airtime.
    if (p.grounded || (p.state !== PSTATE.AIR && p.state !== PSTATE.DASH)) this.bouncesThisAir = 0;

    // Heat drains while you have a pizza.
    if (this.hasPizza) {
      this.heat -= Z.heatDrain * dt;
      if (this.heat <= 0) {
        this.heat = 0;
        this.ruin('heat');
      }
    }

    this.updateDoors();
    this.handleThrowButton(dt, a);

    switch (this.state) {
      case PIZZA.NONE: this.checkPads(); break;
      case PIZZA.CARRIED: this.updateCarried(dt, a); break;
      case PIZZA.WINDUP: this.updateWindup(); break;
      case PIZZA.OUT: this.updateOut(dt); break;
      case PIZZA.HOVER: this.updateHover(dt); break;
      case PIZZA.DROP: this.updateDrop(dt); break;
      case PIZZA.RETURN: this.updateReturn(dt); break;
      case PIZZA.LOB_WINDUP: this.updateLobWindup(); break;
      case PIZZA.LOB: this.updateLob(dt); break;
      case PIZZA.GROUND: this.updateGround(dt); break;
      case PIZZA.HANDOFF: this.updateHandoff(dt); break;
      default: break;
    }

    // You run 10% faster while the box is out of your hands (or a thief has it).
    p.speedMul = this.isOut || this.state === PIZZA.STOLEN ? T.runBoost : 1;
  }

  // ---------- Throw button ----------

  handleThrowButton(dt, a) {
    const t = a.throw;
    if (t.pressed) {
      switch (this.state) {
        case PIZZA.CARRIED:
          if (this.aiming || !this.canThrowNow()) break;
          if (this.deliverMode) this.startAim();
          else this.startThrow();
          break;
        case PIZZA.OUT:
        case PIZZA.HOVER:
        case PIZZA.DROP:
          this.setState(PIZZA.RETURN);
          this.emit(PZEVENT.RECALL);
          break;
        default:
          break;
      }
    }
    if (!this.aiming) return;
    this.aimTime += dt;
    if (this.state !== PIZZA.CARRIED) {
      this.cancelAim();
      return;
    }
    this.updateAim(a);
    if (t.released || !t.held) this.startLob();
  }

  // ---------- Carried: hand deliveries ----------

  updateCarried(dt) {
    const p = this.player;
    const door = this.targetDoor;
    if (this.aiming) {
      // Standing still while aiming: turn to face the aim point.
      if (p.state === PSTATE.GROUND && p.hSpeed < 0.5) {
        const diff = wrapAngle(this.aimYaw - p.yaw);
        p.yaw = wrapAngle(p.yaw + diff * Math.min(1, CONFIG.CAMERA.aimYawRate * dt));
      }
      return;
    }
    if (!door) return;
    if (p.hSpeed >= D.handMaxSpeed) return;
    if (!this.inZone(door, p.x, p.y, p.z)) return;
    // Walk (or run) into the zone: the customer takes it.
    this.handDoor = door;
    this.handFromX = p.x + Math.sin(p.yaw) * 0.4;
    this.handFromY = p.y + T.catchHeight;
    this.handFromZ = p.z - Math.cos(p.yaw) * 0.4;
    this.x = this.prevX = this.handFromX;
    this.y = this.prevY = this.handFromY;
    this.z = this.prevZ = this.handFromZ;
    this.setState(PIZZA.HANDOFF);
    this.emit(PZEVENT.RELEASE, 'hand');
  }

  updateHandoff(dt) {
    const door = this.handDoor;
    const k = Math.min(1, this.stateTime / D.handoffTime);
    const e = k * k * (3 - 2 * k);
    const tx = door.handX;
    const ty = door.handY;
    const tz = door.handZ;
    this.x = this.handFromX + (tx - this.handFromX) * e;
    this.y = this.handFromY + (ty - this.handFromY) * e + Math.sin(Math.PI * k) * 0.4;
    this.z = this.handFromZ + (tz - this.handFromZ) * e;
    this.spin += 4 * dt;
    if (k >= 1) this.deliver(door, 'hand');
  }

  // ---------- Cappy-style throw ----------

  startThrow() {
    const p = this.player;
    this.throwId++;
    this.setState(PIZZA.WINDUP);
    this.emit(PZEVENT.THROW);
    // Standing still: face the way it'll go (the stick, if pushed).
    if (p.state === PSTATE.GROUND && p.hSpeed < 2) {
      const a = this._lastStick;
      if (a && a.moveMag >= T.stickAim) p.yaw = headingOf(a.moveX, a.moveZ);
    }
  }

  updateWindup() {
    if (!this.playerCanCatch()) {
      this.setState(PIZZA.CARRIED);
      return;
    }
    if (this.stateTime + 1e-6 >= T.releaseDelay) this.releaseThrow();
  }

  // Where it goes: the stick if it's pushed, otherwise the way you face.
  throwDirection(out) {
    const p = this.player;
    const a = this._lastStick;
    if (a && a.moveMag >= T.stickAim) {
      out.x = a.moveX;
      out.z = a.moveZ;
    } else {
      out.x = Math.sin(p.yaw);
      out.z = -Math.cos(p.yaw);
    }
    return out;
  }

  releaseThrow() {
    const p = this.player;
    const dir = this.throwDirection(this._v);
    // Thrown in the air it aims down, so it hovers below your feet, ready to land on.
    // From the ground it glides down to waist height, so a jump clears it.
    // It carries your momentum: it always flies for the same time, but moving fast it
    // goes further, to where you'll be a moment after it stops (reachIn), so you can
    // always run it down and jump on it. Standing or running, that's the spec's 10 m.
    const inAir = !p.grounded;
    const flight = T.distance / T.speed;
    const along = Math.max(0, p.vx * dir.x + p.vz * dir.z) * (inAir ? 1 : T.runBoost);
    const base = inAir ? T.distance * Math.cos(T.airPitch * DEG) : T.distance;
    const reach = clamp(along * (flight + T.reachIn) - T.handForward, base, T.maxDistance);
    this.placeAtHands(dir.x, dir.z, T.handHeight, T.handForward);
    const h = reach / flight;
    this.vy = inAir ? -T.speed * Math.sin(T.airPitch * DEG) : -(T.handHeight - T.groundHoverHeight) / flight;
    this.vx = dir.x * h;
    this.vz = dir.z * h;
    this.outTime = flight;
    this.travelled = 0;
    this.setState(PIZZA.OUT);
    this.emit(PZEVENT.RELEASE, 'throw');
  }

  // Puts the box at your hands (or your centre, if a wall is right in front).
  placeAtHands(dx, dz, height, forward) {
    const p = this.player;
    let x = p.x + dx * forward;
    let z = p.z + dz * forward;
    const y = p.y + height;
    if (this.world.overlapsColumn(x, z, T.radius, y - T.halfHeight, y + T.halfHeight)) {
      x = p.x;
      z = p.z;
    }
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = z;
  }

  updateOut(dt) {
    // (stateTime already includes this step)
    const fly = Math.min(dt, this.outTime - (this.stateTime - dt));
    if (fly > 0 && !this.flyMove(fly)) {
      this.hitWall();
      return;
    }
    this.travelled += Math.sqrt(this.vx * this.vx + this.vy * this.vy + this.vz * this.vz) * Math.max(0, fly);
    this.spin += T.spin * dt;
    this.checkTargets();
    if (this.stateTime >= this.outTime - 1e-6) {
      this.vx = this.vy = this.vz = 0;
      this.setState(PIZZA.HOVER);
      this.emit(PZEVENT.HOVER);
    }
  }

  // Moves a flying box by its velocity for dt: it keeps its clearance over floors and
  // water (skimming up slopes and low steps), and stops at walls (returns false).
  flyMove(dt) {
    const w = this.world;
    const g = this._g;
    const dist = Math.sqrt(this.vx * this.vx + this.vy * this.vy + this.vz * this.vz) * dt;
    const n = Math.max(1, Math.ceil(dist / T.substep));
    const sdt = dt / n;
    for (let i = 0; i < n; i++) {
      const nx = this.x + this.vx * sdt;
      const nz = this.z + this.vz * sdt;
      let ny = this.y + this.vy * sdt;
      if (w.groundAt(nx, nz, T.radius, ny + T.skimUp, g) && ny < g.height + T.clearance) ny = g.height + T.clearance;
      const water = w.waterAt(nx, nz);
      if (water && ny < water.surfaceY + T.clearance) ny = water.surfaceY + T.clearance;
      if (w.overlapsColumn(nx, nz, T.radius, ny - T.halfHeight, ny + T.halfHeight)) return false;
      this.x = nx;
      this.y = ny;
      this.z = nz;
    }
    return true;
  }

  hitWall() {
    this.vx *= -T.wallBounce;
    this.vz *= -T.wallBounce;
    this.vy = 0;
    this.setState(PIZZA.DROP);
    this.emit(PZEVENT.WALL);
  }

  updateHover(dt) {
    this.spin += T.hoverSpin * dt;
    if (this.stateTime >= T.hoverTime) this.setState(PIZZA.RETURN);
  }

  updateDrop(dt) {
    this.spin += T.hoverSpin * 0.5 * dt;
    const r = this.fallMove(dt, T.dropGravity);
    if (r === 'water') {
      this.soggy(PL.water.heatLoss);
      if (this.hasPizza) this.setState(PIZZA.RETURN);
      return;
    }
    if (this.stateTime >= T.wallDropTime) this.setState(PIZZA.RETURN);
  }

  // Falls under gravity for dt: bounces back off walls, stops on floors.
  // Returns 'air', 'landed' or 'water'.
  fallMove(dt, gravity) {
    const w = this.world;
    const g = this._g;
    const vy0 = this.vy;
    this.vy -= gravity * dt;
    const vyAvg = (vy0 + this.vy) * 0.5;
    const dist = Math.sqrt(this.vx * this.vx + vyAvg * vyAvg + this.vz * this.vz) * dt;
    const n = Math.max(1, Math.ceil(dist / T.substep));
    const sdt = dt / n;
    for (let i = 0; i < n; i++) {
      // Sideways: bounce back off walls.
      let nx = this.x + this.vx * sdt;
      let nz = this.z + this.vz * sdt;
      if (w.overlapsColumn(nx, nz, T.radius, this.y - T.halfHeight, this.y + T.halfHeight)) {
        this.vx *= -D.restBounce;
        this.vz *= -D.restBounce;
        nx = this.x;
        nz = this.z;
      }
      // Up: bump heads with ceilings.
      let ny = this.y + vyAvg * sdt;
      if (vyAvg > 0 && w.overlapsColumn(nx, nz, T.radius, ny - T.halfHeight, ny + T.halfHeight)) {
        ny = this.y;
        this.vy = Math.min(0, this.vy);
      }
      // Down: land on whatever is underneath.
      const bottom = this.y - T.halfHeight;
      if (w.groundAt(nx, nz, T.radius * 0.6, bottom + 0.05, g) && ny - T.halfHeight <= g.height) {
        this.x = nx;
        this.z = nz;
        this.y = g.height + T.halfHeight;
        this.vx = this.vy = this.vz = 0;
        return 'landed';
      }
      const water = w.waterAt(nx, nz);
      this.x = nx;
      this.y = ny;
      this.z = nz;
      if (water && ny < water.surfaceY) return 'water';
    }
    if (this.y < PL.fallOutY) return 'water'; // fell out of the world: treat like a splash
    return 'air';
  }

  updateReturn(dt) {
    const p = this.player;
    const cx = p.x;
    const cy = p.y + T.catchHeight;
    const cz = p.z;
    const dx = cx - this.x;
    const dy = cy - this.y;
    const dz = cz - this.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // Faster than you by returnSpeed, so it catches you even at a full sprint.
    const speed = (dist > T.farDistance ? T.returnSpeedFar : T.returnSpeed) + p.hSpeed;
    this.spin += T.spin * dt;
    this.eta = dist / (speed - p.hSpeed);
    const canCatch = this.playerCanCatch();
    if (canCatch && dist <= Math.max(T.catchRadius, speed * dt)) {
      this.catchBox();
      return;
    }
    // Homes straight in (it doesn't need a clear path). Waits nearby while you respawn.
    const stopAt = canCatch ? 0 : 1.5;
    if (dist <= stopAt) return;
    const step = Math.min(speed * dt, dist - stopAt);
    this.x += (dx / dist) * step;
    this.y += (dy / dist) * step;
    this.z += (dz / dist) * step;
  }

  catchBox() {
    this.eta = 99;
    this.setState(PIZZA.CARRIED);
    this.cooldown = T.catchCooldown;
    this.emit(PZEVENT.CATCH);
    if (this.recovering) {
      this.recovering = false;
      this.emit(PZEVENT.RECOVERED);
    }
  }

  // Bells, buttons and breakables the flying box passes through (once each per throw).
  checkTargets() {
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      if (t.lastThrowId === this.throwId || t.broken) continue;
      const dx = t.x - this.x;
      const dy = t.y - this.y;
      const dz = t.z - this.z;
      const r = t.radius + T.radius;
      if (dx * dx + dy * dy + dz * dz > r * r) continue;
      t.lastThrowId = this.throwId;
      if (t.hit) t.hit(this);
      this.emit(PZEVENT.TARGET, t);
    }
  }

  // ---------- Doors and pads ----------

  // The door you could deliver to: in range, with line of sight from your chest.
  updateDoors() {
    const p = this.player;
    let best = null;
    let bestD = D.range * D.range;
    if (this.state === PIZZA.CARRIED || this.state === PIZZA.WINDUP || this.state === PIZZA.LOB_WINDUP) {
      const ex = p.x;
      const ey = p.y + T.handHeight;
      const ez = p.z;
      for (let i = 0; i < this.doors.length; i++) {
        const d = this.doors[i];
        const dx = d.x - ex;
        const dy = d.y + D.losHeight - ey;
        const dz = d.z - ez;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > bestD) continue;
        const len = Math.sqrt(d2);
        if (len > 0.5 && this.world.raycast(ex, ey, ez, dx / len, dy / len, dz / len, len, this._hit)) continue;
        best = d;
        bestD = d2;
      }
    }
    this.targetDoor = best;
    this.deliverMode = best !== null && this.state === PIZZA.CARRIED && this.allowThrow;
  }

  checkPads() {
    const p = this.player;
    for (let i = 0; i < this.pads.length; i++) {
      const pad = this.pads[i];
      const dx = p.x - pad.x;
      const dz = p.z - pad.z;
      if (dx * dx + dz * dz > pad.radius * pad.radius) continue;
      const dy = p.y - pad.y;
      if (dy < -0.5 || dy > Z.pad.reachAbove) continue;
      this.give(pad);
      return;
    }
  }

  // ---------- Delivery throw: aim ----------

  startAim() {
    const p = this.player;
    const door = this.targetDoor;
    this.aiming = true;
    this.aimTime = 0;
    this.aimDoor = door;
    this.aimBaseX = door.x;
    this.aimBaseY = door.y;
    this.aimBaseZ = door.z;
    // The thumb slides the aim point: up = further, sideways = across.
    let fx = door.x - p.x;
    let fz = door.z - p.z;
    const len = Math.sqrt(fx * fx + fz * fz);
    if (len > 0.01) {
      fx /= len;
      fz /= len;
    } else {
      fx = Math.sin(p.yaw);
      fz = -Math.cos(p.yaw);
    }
    this.aimFwdX = fx;
    this.aimFwdZ = fz;
    this.aimX = door.x;
    this.aimY = door.y;
    this.aimZ = door.z;
    this.aimYaw = headingOf(fx, fz);
    this.emit(PZEVENT.AIM_START);
  }

  cancelAim() {
    if (!this.aiming) return;
    this.aiming = false;
    this.arcCount = 0;
    this.emit(PZEVENT.AIM_END);
  }

  updateAim(a) {
    const p = this.player;
    const k = D.aimMetresPerPx / (platform.uiScale || 1);
    const side = a.throw.dragX * k;
    const fwd = -a.throw.dragY * k;
    const fx = this.aimFwdX;
    const fz = this.aimFwdZ;
    let tx = this.aimBaseX + fx * fwd - fz * side;
    let tz = this.aimBaseZ + fz * fwd + fx * side;

    // Keep it in throwing range.
    let dx = tx - p.x;
    let dz = tz - p.z;
    let d = Math.sqrt(dx * dx + dz * dz);
    if (d > D.maxDistance) {
      tx = p.x + (dx / d) * D.maxDistance;
      tz = p.z + (dz / d) * D.maxDistance;
    } else if (d < D.minDistance) {
      const ux = d > 0.01 ? dx / d : fx;
      const uz = d > 0.01 ? dz / d : fz;
      tx = p.x + ux * D.minDistance;
      tz = p.z + uz * D.minDistance;
    }

    // Height: the door's floor when you haven't slid away from it, else the surface there.
    let ty = this.aimBaseY;
    if (Math.abs(side) > 0.3 || Math.abs(fwd) > 0.3) {
      const g = this._g;
      ty = this.world.groundAt(tx, tz, 0.05, Math.max(p.y, this.aimBaseY) + 4, g) ? g.height : p.y;
    }
    this.aimX = tx;
    this.aimY = ty;
    this.aimZ = tz;
    dx = tx - p.x;
    dz = tz - p.z;
    d = Math.sqrt(dx * dx + dz * dz);
    if (d > 0.01) this.aimYaw = headingOf(dx / d, dz / d);

    // Preview from where the hands will let go.
    const sx = p.x + Math.sin(this.aimYaw) * 0.2;
    const sz = p.z - Math.cos(this.aimYaw) * 0.2;
    this.buildArc(sx, p.y + D.releaseHeight, sz, tx, ty + T.halfHeight, tz);
  }

  // Lob velocity from (sx, sy, sz) to (tx, ty, tz): flight time grows with distance.
  solveLob(sx, sy, sz, tx, ty, tz, out) {
    const dx = tx - sx;
    const dz = tz - sz;
    const h = Math.sqrt(dx * dx + dz * dz);
    const t = clamp(D.flightTimeBase + h * D.flightTimePerMetre, 0.35, 2.2);
    out.x = dx / t;
    out.z = dz / t;
    out.y = (ty - sy + 0.5 * D.gravity * t * t) / t;
    return t;
  }

  // Samples the predicted flight into arcX/Y/Z, stopping where it would hit something
  // or be caught in a delivery zone. arcHitsZone says whether it would deliver.
  buildArc(sx, sy, sz, tx, ty, tz) {
    const v = this._v;
    const flight = this.solveLob(sx, sy, sz, tx, ty, tz, v);
    const n = D.arcDots;
    const span = Math.min(D.arcMaxTime, flight * 1.25);
    const hit = this._hit;
    this.arcHitsZone = false;
    this.arcX[0] = sx;
    this.arcY[0] = sy;
    this.arcZ[0] = sz;
    let count = 1;
    let px = sx;
    let py = sy;
    let pz = sz;
    for (let i = 1; i <= n; i++) {
      const t = (span * i) / n;
      let x = sx + v.x * t;
      let y = sy + v.y * t - 0.5 * D.gravity * t * t;
      let z = sz + v.z * t;
      const vyNow = v.y - D.gravity * t;
      // Would the customer catch it here?
      let stop = false;
      if (vyNow < 0) {
        for (let j = 0; j < this.doors.length; j++) {
          if (this.inZone(this.doors[j], x, y, z)) {
            this.arcHitsZone = true;
            stop = true;
            break;
          }
        }
      }
      // Or does it hit something on the way?
      const sdx = x - px;
      const sdy = y - py;
      const sdz = z - pz;
      const len = Math.sqrt(sdx * sdx + sdy * sdy + sdz * sdz);
      if (len > 1e-4 && this.world.raycast(px, py, pz, sdx / len, sdy / len, sdz / len, len, hit)) {
        x = px + (sdx / len) * hit.distance;
        y = py + (sdy / len) * hit.distance;
        z = pz + (sdz / len) * hit.distance;
        stop = true;
        if (!this.arcHitsZone) {
          for (let j = 0; j < this.doors.length; j++) {
            if (this.inZone(this.doors[j], x, y + T.halfHeight, z)) {
              this.arcHitsZone = true;
              break;
            }
          }
        }
      }
      this.arcX[count] = x;
      this.arcY[count] = y;
      this.arcZ[count] = z;
      count++;
      px = x;
      py = y;
      pz = z;
      if (stop) break;
    }
    this.arcCount = count;
    this.arcEndX = px;
    this.arcEndY = py;
    this.arcEndZ = pz;
  }

  // ---------- Delivery throw: lob ----------

  // Let go of Throw: a quick tap lobs straight at the door; a hold lobs at the aim point.
  startLob() {
    const p = this.player;
    if (this.aimTime < D.tapTime && this.aimDoor) {
      this.lobToX = this.aimDoor.x;
      this.lobToY = this.aimDoor.y;
      this.lobToZ = this.aimDoor.z;
    } else {
      this.lobToX = this.aimX;
      this.lobToY = this.aimY;
      this.lobToZ = this.aimZ;
    }
    const dx = this.lobToX - p.x;
    const dz = this.lobToZ - p.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d > 0.01) this.aimYaw = headingOf(dx / d, dz / d);
    this.aiming = false;
    this.arcCount = 0;
    this.emit(PZEVENT.AIM_END);
    this.setState(PIZZA.LOB_WINDUP);
    this.emit(PZEVENT.LOB);
  }

  updateLobWindup() {
    if (!this.playerCanCatch()) {
      this.setState(PIZZA.CARRIED);
      return;
    }
    if (this.stateTime + 1e-6 < D.releaseDelay) return;
    const p = this.player;
    const fx = Math.sin(this.aimYaw);
    const fz = -Math.cos(this.aimYaw);
    this.placeAtHands(fx, fz, D.releaseHeight, 0.2);
    const v = this._v;
    this.solveLob(this.x, this.y, this.z, this.lobToX, this.lobToY + T.halfHeight, this.lobToZ, v);
    this.vx = v.x;
    this.vy = v.y;
    this.vz = v.z;
    this.lobFromX = this.x;
    this.lobFromZ = this.z;
    this.lobMidAir = !p.grounded;
    this.lobAfterKick = this.time - this.lastKickTime <= D.afterKickTime;
    this.setState(PIZZA.LOB);
    this.emit(PZEVENT.RELEASE, 'lob');
  }

  updateLob(dt) {
    this.spin += T.hoverSpin * 0.6 * dt;
    const r = this.fallMove(dt, D.gravity);
    // Caught on the way down?
    if (this.vy < 0 || r === 'landed') {
      for (let i = 0; i < this.doors.length; i++) {
        const d = this.doors[i];
        if (this.inZone(d, this.x, this.y, this.z)) {
          this.deliver(d, 'throw');
          return;
        }
      }
    }
    if (r === 'water') {
      this.soggy(PL.water.heatLoss);
      if (this.hasPizza) this.setState(PIZZA.RETURN);
      return;
    }
    if (r === 'landed') {
      this.setState(PIZZA.GROUND);
      this.emit(PZEVENT.MISSED);
    }
  }

  // A missed delivery throw: grab it, or it flies back by itself (a bit battered).
  updateGround() {
    const p = this.player;
    const dx = p.x - this.x;
    const dz = p.z - this.z;
    const dy = this.y - p.y;
    const r = D.groundGrabRadius;
    if (this.playerCanCatch() && dx * dx + dz * dz <= r * r && dy > -1 && dy < PL.height) {
      this.catchBox();
      this.cooldown = 0;
      return;
    }
    // Dropped by a thief: it waits longer and comes back unharmed.
    if (this.recovering) {
      if (this.stateTime >= CONFIG.THIEVES.droppedReturnTime) this.setState(PIZZA.RETURN);
      return;
    }
    if (this.stateTime >= D.missReturnTime) {
      this.damage(D.missReturnLoss);
      if (this.hasPizza) this.setState(PIZZA.RETURN);
    }
  }

  // ---------- Delivered ----------

  deliver(door, method) {
    let metres = 0;
    if (method === 'throw') {
      const dx = this.x - this.lobFromX;
      const dz = this.z - this.lobFromZ;
      metres = Math.round(Math.sqrt(dx * dx + dz * dz) * 10) / 10;
    }
    const midAir = method === 'throw' && this.lobMidAir;
    const afterKick = method === 'throw' && this.lobAfterKick;
    const bonus = midAir || afterKick;
    const style = method === 'throw' ? Math.round(metres * D.styleMetre * (bonus ? D.styleBonus : 1)) : 0;
    const result = {
      door, method, metres, style, bonus, midAir, afterKick,
      heat: Math.round(this.heat), condition: Math.round(this.condition),
    };
    this.deliveries++;
    this.lastResult = result;
    this.setState(PIZZA.NONE);
    this.emit(PZEVENT.DELIVERED, result);
  }
}

// ---------- Drawing ----------

const _v1 = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

export class PizzaView {
  // rig: the courier's Rig (js/player/rig.js), for the box in the hands and the poses.
  // camera: the box out in the world tips its top towards it, so it reads from afar.
  constructor(scene, pizza, rig, camera) {
    this.scene = scene;
    this.pizza = pizza;
    this.rig = rig;
    this.camera = camera || null;
    this.anim = rig.anim;
    this.disposables = [];

    // The box out in the world (same model as the one in the hands), drawn a little
    // bigger so it's easy to spot and land on: holder (faces the camera) > tilt > spin.
    this.box = buildPizzaBox();
    this.box.group.traverse((o) => {
      if (o.isMesh && !o.userData.outline) o.castShadow = true;
    });
    this.holder = new THREE.Group();
    this.holder.name = 'thrownPizza';
    this.holder.visible = false;
    this.tilter = new THREE.Group();
    this.holder.add(this.tilter);
    this.tilter.add(this.box.group);
    scene.add(this.holder);
    this.shadow = makeBlobShadow(S.worldBoxShadow);
    this.shadow.visible = false;
    scene.add(this.shadow);
    this.disposables.push(this.shadow.material);
    this._probe = { found: false, height: 0, collider: null, slopeX: 0, slopeZ: 0 };

    // From the hands to the flight path: the drawn box starts where the hand box was.
    this.offset = new THREE.Vector3();
    this.offsetLife = 0;
    this.offsetTime = 0.12;

    // Arc preview: dots along the flight, then a ring where it lands.
    const dotGeo = new THREE.SphereGeometry(S.arcDotSize, 8, 6);
    const dotMat = new THREE.MeshBasicMaterial({ color: S.arcDotColour, transparent: true, opacity: 0.95, depthWrite: false });
    this.dots = new THREE.InstancedMesh(dotGeo, dotMat, CONFIG.PIZZA.delivery.arcDots + 1);
    this.dots.count = 0;
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 6;
    this.dots.visible = false;
    scene.add(this.dots);
    this.disposables.push(dotGeo, dotMat);

    const ringGeo = new THREE.RingGeometry(0.42, 0.6, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: S.ringMissColour, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    const dotCentre = new THREE.Mesh(new THREE.CircleGeometry(0.12, 20).rotateX(-Math.PI / 2), ringMat);
    this.ring.add(dotCentre);
    this.ring.renderOrder = 6;
    this.ring.visible = false;
    scene.add(this.ring);
    this.disposables.push(ringGeo, ringMat, dotCentre.geometry);
    this.ringHit = new THREE.Color(S.ringHitColour);
    this.ringMiss = new THREE.Color(S.ringMissColour);

    // Ring burst on a bounce (pooled).
    const burstGeo = new THREE.RingGeometry(0.82, 1, 48);
    burstGeo.rotateX(-Math.PI / 2);
    this.bursts = [];
    for (let i = 0; i < 2; i++) {
      const m = new THREE.MeshBasicMaterial({ color: S.burstColour, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(burstGeo, m);
      mesh.visible = false;
      mesh.renderOrder = 6;
      scene.add(mesh);
      this.bursts.push({ mesh, life: 0 });
      this.disposables.push(m);
    }
    this.disposables.push(burstGeo);
    this.nextBurst = 0;

    // The point the courier looks at while aiming (a live reference the animator reads).
    this.aimPoint = new THREE.Vector3();

    // Start empty-handed.
    this.anim.opts.carry = true;
    this.anim.setHolding(false);
    this.anim.lowW = this.anim.waiterW = 0;
    this.anim.lowRaw = this.anim.waiterRaw = 0;

    pizza.on((type, value) => this.onEvent(type, value));
  }

  onEvent(type, value) {
    const a = this.anim;
    const z = this.pizza;
    switch (type) {
      case PZEVENT.PICKED_UP:
        a.catchBox();
        this.holder.visible = false;
        break;
      case PZEVENT.THROW:
        a.playUpper('throw');
        break;
      case PZEVENT.LOB:
        a.setAim(false);
        a.playUpper('lobRelease');
        break;
      case PZEVENT.RELEASE: {
        // The flying box takes over from the one in the hands, from exactly where it was.
        const handBox = this.rig.rig.box ? this.rig.rig.box.group : null;
        if (handBox && handBox.visible) {
          handBox.updateWorldMatrix(true, false);
          handBox.getWorldPosition(_v1);
          this.offset.set(_v1.x - z.x, _v1.y - z.y, _v1.z - z.z);
          if (this.offset.lengthSq() > 4) this.offset.set(0, 0, 0);
        } else {
          this.offset.set(0, 0, 0);
        }
        this.offsetLife = value === 'hand' ? 0 : this.offsetTime;
        a.setHolding(false);
        break;
      }
      case PZEVENT.AIM_START:
        this.aimPoint.set(z.aimX, z.aimY + 0.3, z.aimZ);
        a.setAim(true, this.aimPoint);
        break;
      case PZEVENT.AIM_END:
        if (z.state !== PIZZA.LOB_WINDUP) a.setAim(false);
        break;
      case PZEVENT.CATCH:
        a.catchBox();
        this.holder.visible = false;
        break;
      case PZEVENT.BOUNCE:
        this.burst(z.x, z.y, z.z);
        break;
      case PZEVENT.DELIVERED:
        a.react('happy', 1.4);
        if (value && value.door && value.door.celebrate) value.door.celebrate();
        break;
      case PZEVENT.RUINED:
        a.setHolding(false);
        a.setAim(false);
        a.react('sad', 1.6);
        break;
      case PZEVENT.STOLEN:
        this.offset.set(0, 0, 0);
        this.offsetLife = 0;
        a.setHolding(false);
        a.setAim(false);
        a.react('shocked', 1.2);
        break;
      case PZEVENT.LOST:
        a.setHolding(false);
        a.react('sad', 1.6);
        break;
      default:
        break;
    }
  }

  burst(x, y, z) {
    const b = this.bursts[this.nextBurst];
    this.nextBurst = (this.nextBurst + 1) % this.bursts.length;
    b.mesh.position.set(x, y, z);
    b.mesh.visible = true;
    b.life = S.burstTime;
  }

  // Every rendered frame, after the rig (so the hand box is posed) and before the camera.
  update(dt, alpha) {
    const z = this.pizza;
    const a = this.anim;
    const stolen = z.state === PIZZA.STOLEN;
    const out = z.isOut || z.state === PIZZA.HANDOFF || stolen;

    // The flying box.
    const g = this.holder;
    g.visible = out;
    this.shadow.visible = out;
    if (out) {
      let x = z.prevX + (z.x - z.prevX) * alpha;
      let y = z.prevY + (z.y - z.prevY) * alpha;
      let zz = z.prevZ + (z.z - z.prevZ) * alpha;
      if (this.offsetLife > 0) {
        this.offsetLife = Math.max(0, this.offsetLife - dt);
        const k = this.offsetLife / this.offsetTime;
        const e = k * k;
        x += this.offset.x * e;
        y += this.offset.y * e;
        zz += this.offset.z * e;
      }
      if (z.state === PIZZA.HOVER) y += Math.sin(z.stateTime * Math.PI * 2 * T.hoverBobHz) * T.hoverBobHeight;
      g.position.set(x, y, zz);
      const spin = z.prevSpin + (z.spin - z.prevSpin) * alpha;
      // Tip the top towards the camera while it's in the air; flat on the ground.
      const flying = z.state !== PIZZA.GROUND && !stolen;
      const cam = this.camera;
      g.rotation.y = stolen ? 0 : cam ? Math.atan2(cam.position.x - x, cam.position.z - zz) : 0;
      const wobble = z.state === PIZZA.DROP ? 0.25 * Math.sin(spin * 0.7) : 0;
      this.tilter.rotation.x = (flying ? T.viewTilt : 0) + wobble;
      this.box.group.rotation.y = spin;
      const pulse = z.state === PIZZA.HOVER ? 1 + 0.04 * Math.sin(z.stateTime * 18) : 1;
      const big = flying ? T.viewScale : stolen ? 1.15 : 1;
      g.scale.set(big * pulse, big, big * pulse);
      const probe = this._probe;
      const ground = z.world.groundAt(x, zz, 0.05, y, probe) ? probe.height : y - 50;
      placeBlobShadow(this.shadow, x, ground, zz, Math.max(0, y - ground));
      this.shadow.visible = y - ground < 30;
    }

    // Reach for it just before it's back.
    a.setCatchReady(z.state === PIZZA.RETURN && z.eta <= T.catchPoseLead && z.playerCanCatch());

    // Aim: dots along the arc and the landing ring.
    const aiming = z.aiming && z.arcCount > 1;
    this.dots.visible = aiming;
    this.ring.visible = aiming;
    if (aiming) {
      this.aimPoint.set(z.aimX, z.aimY + 0.3, z.aimZ);
      const n = z.arcCount;
      const t = performance.now() * 0.001;
      for (let i = 0; i < n; i++) {
        // Dots march along the arc so it reads as a path.
        const pulse = 0.75 + 0.25 * Math.sin(t * 10 - i * 0.9);
        _p.set(z.arcX[i], z.arcY[i], z.arcZ[i]);
        _s.set(pulse, pulse, pulse);
        _m4.compose(_p, _q.identity(), _s);
        this.dots.setMatrixAt(i, _m4);
      }
      this.dots.count = n;
      this.dots.instanceMatrix.needsUpdate = true;
      this.ring.position.set(z.arcEndX, z.arcEndY + 0.03, z.arcEndZ);
      this.ring.material.color.copy(z.arcHitsZone ? this.ringHit : this.ringMiss);
      const rs = 1 + 0.08 * Math.sin(t * 8);
      this.ring.scale.set(rs, 1, rs);
    }

    // Ring bursts.
    for (const b of this.bursts) {
      if (!b.mesh.visible) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.mesh.visible = false;
        continue;
      }
      const k = 1 - b.life / S.burstTime;
      const r = 0.3 + (S.burstSize - 0.3) * (1 - (1 - k) * (1 - k));
      b.mesh.scale.set(r, 1, r);
      b.mesh.material.opacity = 0.9 * (1 - k);
    }

    // Pads, doors and targets.
    for (const pad of z.pads) if (pad.update) pad.update(dt, z.state === PIZZA.NONE);
    for (const door of z.doors) if (door.update) door.update(dt, door === z.targetDoor);
    for (const t of z.targets) if (t.update) t.update(dt);
  }

  dispose() {
    this.scene.remove(this.holder);
    this.scene.remove(this.shadow);
    this.scene.remove(this.dots);
    this.scene.remove(this.ring);
    for (const b of this.bursts) this.scene.remove(b.mesh);
    for (const d of this.disposables) if (d.dispose) d.dispose();
  }
}

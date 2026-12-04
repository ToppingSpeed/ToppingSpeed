// Topping Speed: pizza thieves (Phase 5, SPEC.md "Enemies: thieves and police").
//
// After each pick-up a thief appears every 20-40 s, 40-70 m away and out of camera
// view, from a marked alley door, a manhole or (Rooftop Rats) a roof hatch. Up to
// 1 + shift / 2 of them at once (5 at most). Each one runs a state machine (TSTATE):
//
//   chase -> lunge (0.25 s telegraph) -> tug (0.4 s tug-of-war) -> flee (with your pizza)
//                \-> (missed: stumble)          \-> stunned (you shook free, -15 condition)
//   flee -> escaped (reached a hideout, or 20 s ran out: pizza lost, strike)
//   any -> stunned (dash tackle 2 s, stomp 2 s, thrown pizza 1.5 s; drops your box)
//   stunned -> runOff -> gone       chase -> runOff (no pizza to steal, or 15 s over 60 m away)
//
// The snatch rule: a thief within 1.2 m grabs only when you're under 8 m/s, stumbling or
// mid-landing; any faster and you break free. A thief touching your box while it
// hovers or lies on the ground steals it.
//
// The four types: Snatcher (streets, 10 m/s), Sprinter (2 s at 14 m/s, 3 s at 8),
// Rooftop Rat (climbs ladders and drainpipes, jumps gaps, 11 m/s) and Bike Bandit
// (BMX, streets only, 16 m/s). Every number is in CONFIG.THIEVES.
//
// Runs in the fixed step (update) after the pizza, before actions are consumed (the
// tug reads this step's Jump and Dash taps). render() draws them every frame.
// Other systems listen with thieves.on((type, value) => ...); see TEVENT.

import { CONFIG } from '../config.js';
import { NAV } from './navgrid.js';
import { Agent, separate } from './agent.js';
import { PSTATE, headingOf } from '../player/player.js';
import { PIZZA, PZEVENT } from '../pizza/pizza.js';

const T = CONFIG.THIEVES;
const N = CONFIG.NPC;
const SC = CONFIG.SCORING.style;

export const TSTATE = Object.freeze({
  CHASE: 'chase',
  LUNGE: 'lunge',
  TUG: 'tug',
  FLEE: 'flee',             // running for a hideout with your pizza
  STUNNED: 'stunned',
  RUN_OFF: 'runOff',        // leaving (after a stun, or bored)
});

export const TEVENT = Object.freeze({
  SPAWN: 'spawn',           // value: the thief
  LUNGE: 'lunge',           // a grab is coming
  GRAB: 'grab',             // tug-of-war started
  SHOOK_FREE: 'shookFree',
  STOLEN: 'stolen',         // value: the thief
  STUNNED: 'stunned',       // value: { thief, how: 'shake' | 'throw' | 'tackle' | 'stomp' }
  DROPPED: 'dropped',       // a stunned thief dropped your box
  ESCAPED: 'escaped',       // got away with it; value: the thief
  HIT_STOP: 'hitStop',      // a tackle or stomp landed: freeze for a moment (value: s)
});

const NAV_CLASS = { street: NAV.STREET, climber: NAV.CLIMBER, bike: NAV.BIKE };
const LUNGE_MODE = Object.freeze({ kind: 'recipe', name: 'thiefLunge' });
const TUG_MODE = Object.freeze({ kind: 'pose', name: 'thiefLunge', osc: [{ joint: 'chestTwist', amp: 14, hz: 7 }], carry: 'none' });
// Stunned: sat on the ground, head lolling.
const SIT_MODE = Object.freeze({ kind: 'pose', name: 'sitDazed', osc: [{ joint: 'headTilt', amp: 14, hz: 1.4 }, { joint: 'spineSide', amp: 6, hz: 0.9 }], carry: 'none', ground: false });

function rand(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

class Thief {
  constructor(id) {
    this.id = id;
    this.active = false;
    this.typeId = 'snatcher';
    this.type = T.types.snatcher;
    this.agent = null;
    this.body = null;
    this.state = TSTATE.CHASE;
    this.stateTime = 0;
    this.repathT = 0;
    this.cooldown = 0;       // before it can lunge again
    this.stunT = 0;
    this.stunHow = '';
    this.lastStuck = 0;
    this.farT = 0;
    this.escapeT = 0;
    this.burstT = 0;         // Sprinter: time into the burst-cruise cycle
    this.hasBox = false;
    this.hideout = null;
    this.lastThrowId = -1;
    this.taps = 0;
    this.distance = 0;       // m from the player (horizontal), for the HUD
    this.dy = 0;
    this.seenByCamera = false;
    this.speedNow = 0;
    // Snapshot the body view reads.
    this.src = { mode: 'ground', vx: 0, vy: 0, vz: 0, speed: 0, climbDist: 0, groundY: 0 };
    this.labOn = null;
  }
}

export class Thieves {
  constructor(scene, pool) {
    this.scene = scene;
    this.pool = pool;
    this.list = [];
    for (let i = 0; i < T.maxCap; i++) this.list.push(new Thief(i));
    this.nav = null;
    this.world = null;
    this.hideouts = [];
    this.spawnPoints = [];
    this.listeners = [];
    this.enabled = true;
    this.spawnT = rand(T.spawnEvery[0], T.spawnEvery[1]);
    this.time = 0;
    this.carrier = null;     // the thief running off with your pizza
    this.tugger = null;      // the thief in a tug-of-war with you
    this.lunger = null;
    this.stats = { spawned: 0, stolen: 0, recovered: 0, escaped: 0, stunned: 0 };
    this._stunInfo = { thief: null, how: '' };
    this.ctx = null;
  }

  // ctx: { player, pizza, shift, scoring, police, breakables, sight }
  bind(ctx) {
    this.ctx = ctx;
    ctx.pizza.on((type) => this.onPizzaEvent(type));
  }

  // A new map: its nav grid (null = no thieves here), hideouts and spawn points.
  setMap(nav, world, map) {
    this.clear();
    this.nav = nav;
    this.world = world;
    this.hideouts = (map && map.hideouts) || [];
    this.spawnPoints = (map && map.spawnPoints) || [];
    for (const t of this.list) t.agent = nav ? new Agent(nav, world, NAV.STREET) : null;
  }

  on(fn) {
    this.listeners.push(fn);
  }

  emit(type, value) {
    for (let i = 0; i < this.listeners.length; i++) this.listeners[i](type, value === undefined ? 0 : value, this);
  }

  // ---------- Queries ----------

  get activeCount() {
    let n = 0;
    for (const t of this.list) if (t.active) n++;
    return n;
  }

  // Max at once: 1 + shift / 2, capped at 5.
  get maxActive() {
    const s = Math.max(1, this.ctx && this.ctx.shift ? this.ctx.shift.shiftNum : 1);
    return Math.min(T.maxCap, T.maxBase + Math.floor(s * T.maxPerShift + 1e-6));
  }

  // Seconds left to catch the thief with your pizza (or -1).
  get escapeLeft() {
    return this.carrier ? Math.max(0, this.carrier.escapeT) : -1;
  }

  // Tug-of-war: 0-1 of the taps needed (or -1 when not in one).
  get tugProgress() {
    if (this.tugger) return Math.min(1, this.tugger.taps / T.tugTaps);
    if (this.lunger) return Math.min(1, this.lunger.taps / T.tugTaps);
    return -1;
  }

  get tugTimeLeft() {
    return this.tugger ? Math.max(0, T.tugTime - this.tugger.stateTime) : 0;
  }

  // ---------- Pizza events ----------

  onPizzaEvent(type) {
    const c = this.ctx;
    switch (type) {
      case PZEVENT.PICKED_UP:
        this.spawnT = rand(T.spawnEvery[0], T.spawnEvery[1]);
        break;
      case PZEVENT.RECOVERED:
        this.stats.recovered++;
        if (c.scoring) c.scoring.addMove('recovered', SC.recovered);
        break;
      default:
        break;
    }
  }

  // ---------- Spawning ----------

  // Types allowed this shift, picked by weight.
  pickType() {
    const s = Math.max(1, this.ctx.shift ? this.ctx.shift.shiftNum : 1);
    let total = 0;
    for (const id in T.types) if (T.types[id].from <= s) total += T.weights[id] || 1;
    let r = Math.random() * total;
    for (const id in T.types) {
      if (T.types[id].from > s) continue;
      r -= T.weights[id] || 1;
      if (r <= 0) return id;
    }
    return 'snatcher';
  }

  // Tries to spawn one thief. typeId: force a type (debug). near: 12-30 m away and
  // never mind the camera (debug). Returns the thief or null.
  spawn(typeId, near) {
    if (!this.nav) return null;
    let slot = null;
    for (const t of this.list) if (!t.active) { slot = t; break; }
    if (!slot) return null;
    const id = typeId || this.pickType();
    const type = T.types[id];
    const p = this.ctx.player;
    const sight = this.ctx.sight;
    sight.update();
    const lo = near ? 12 : T.spawnDist[0];
    const hi = near ? 30 : T.spawnDist[1];
    // Reservoir pick among the spawn points that qualify.
    let pick = null;
    let seen = 0;
    for (let i = 0; i < this.spawnPoints.length; i++) {
      const s = this.spawnPoints[i];
      if (s.kind === 'hatch' && type.nav !== 'climber') continue;
      const dx = s.x - p.x;
      const dz = s.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < lo * lo || d2 > hi * hi) continue;
      if (!near && !sight.unseen(s.x, s.y, s.z)) continue;
      seen++;
      if (Math.random() * seen < 1) pick = s;
    }
    const nav = this.nav;
    let node = -1;
    let yaw = 0;
    if (pick) {
      node = nav.nodeNear(pick.x, pick.y + 0.1, pick.z, 1.5, 3);
      yaw = pick.yaw || 0;
    } else {
      // No door, manhole or hatch in the ring (the middle of HQ Plaza): any street spot
      // out of view will do.
      for (let i = 0; i < 8 && node < 0; i++) {
        const n = nav.randomNodeAround(p.x, p.z, lo, hi, 3, Math.random, 4);
        if (n >= 0 && (near || sight.unseen(nav.nodeX(n), nav.nodeY[n], nav.nodeZ(n)))) node = n;
      }
      yaw = headingOf(p.x - (node >= 0 ? nav.nodeX(node) : p.x), p.z - (node >= 0 ? nav.nodeZ(node) : p.z));
    }
    if (node < 0) return null;
    const t = slot;
    t.active = true;
    t.typeId = id;
    t.type = type;
    t.agent.cls = NAV_CLASS[type.nav];
    t.agent.place(nav.nodeX(node), nav.nodeY[node], nav.nodeZ(node), yaw);
    t.body = this.pool.get(type.cast);
    t.state = TSTATE.CHASE;
    t.stateTime = 0;
    t.repathT = Math.random() * 0.2;
    t.cooldown = 0.5;
    t.stunT = 0;
    t.farT = 0;
    t.burstT = 0;
    t.hasBox = false;
    t.hideout = null;
    t.lastThrowId = this.ctx.pizza.throwId;
    t.taps = 0;
    t.labOn = null;
    this.stats.spawned++;
    this.emit(TEVENT.SPAWN, t);
    return t;
  }

  despawn(t) {
    if (!t.active) return;
    t.active = false;
    if (t === this.carrier) this.carrier = null;
    if (t === this.tugger) {
      this.tugger = null;
      this.ctx.player.release();
    }
    if (t === this.lunger) this.lunger = null;
    if (t.body) {
      t.body.anim.setLabMode(null);
      this.pool.release(t.body);
      t.body = null;
    }
  }

  // Everyone gone (map change, new shift, debug).
  clear() {
    for (const t of this.list) this.despawn(t);
    this.carrier = null;
    this.tugger = null;
    this.lunger = null;
    this.spawnT = rand(T.spawnEvery[0], T.spawnEvery[1]);
  }

  // ---------- Fixed step ----------

  update(dt, a) {
    if (!this.nav || !this.ctx) return;
    const c = this.ctx;
    const pz = c.pizza;
    this.time += dt;

    // The spawn clock runs while you carry a pizza (not while a thief has it).
    if (this.enabled && pz.hasPizza && pz.state !== PIZZA.STOLEN && c.player.state !== PSTATE.HIDE) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        if (this.activeCount < this.maxActive && this.spawn(null, false)) this.spawnT = rand(T.spawnEvery[0], T.spawnEvery[1]);
        else this.spawnT = 2;
      }
    }

    for (const t of this.list) if (t.active) this.updateThief(t, dt, a);
    for (let i = 0; i < this.list.length; i++) {
      const t = this.list[i];
      if (!t.active || t.state === TSTATE.TUG) continue;
      for (let j = i + 1; j < this.list.length; j++) {
        const o = this.list[j];
        if (o.active && o.state !== TSTATE.TUG) separate(t.agent, o.agent, N.radius * 2.2);
      }
    }
  }

  setState(t, s) {
    t.state = s;
    t.stateTime = 0;
  }

  // How fast this thief runs right now (the Sprinter bursts and cruises).
  speedOf(t, dt) {
    const ty = t.type;
    let v = ty.speed;
    if (ty.burstSpeed) {
      t.burstT = (t.burstT + dt) % (ty.burstTime + ty.cruiseTime);
      v = t.burstT < ty.burstTime ? ty.burstSpeed : ty.speed;
    }
    return v;
  }

  // Can a thief grab you right now? Under 8 m/s, stumbling or just landed.
  vulnerable() {
    const p = this.ctx.player;
    const s = p.state;
    if (s === PSTATE.DASH || s === PSTATE.HELD || s === PSTATE.HIDE || s === PSTATE.SPLAT || s === PSTATE.WATER) return false;
    if (s === PSTATE.STUMBLE) return true;
    if (p.grounded && p.time - p.lastLandTime < T.landingWindow) return true;
    return p.hSpeed < T.snatchMaxSpeed;
  }

  updateThief(t, dt, a) {
    const c = this.ctx;
    const p = c.player;
    const pz = c.pizza;
    const ag = t.agent;
    ag.beginStep();
    t.stateTime += dt;
    t.cooldown -= dt;
    const dx = p.x - ag.x;
    const dz = p.z - ag.z;
    t.distance = Math.sqrt(dx * dx + dz * dz);
    t.dy = p.y - ag.y;

    // Hits from you first: dash tackles, stomps and the thrown box.
    if (t.state !== TSTATE.STUNNED && this.checkHits(t)) return;

    switch (t.state) {
      case TSTATE.CHASE: this.updateChase(t, dt); break;
      case TSTATE.LUNGE: this.updateLunge(t, dt, a); break;
      case TSTATE.TUG: this.updateTug(t, dt, a); break;
      case TSTATE.FLEE: this.updateFlee(t, dt); break;
      case TSTATE.STUNNED: this.updateStunned(t, dt); break;
      case TSTATE.RUN_OFF: this.updateRunOff(t, dt); break;
      default: break;
    }
    if (!t.active) return;

    // Crashing through crates and bins on the way.
    if (c.breakables && ag.hSpeed > 4) c.breakables.barge(ag.x, ag.y, ag.z);

    // Carrying your box: it rides in their hands.
    if (t.hasBox) {
      const fx = Math.sin(ag.yaw);
      const fz = -Math.cos(ag.yaw);
      pz.x = ag.x + fx * T.handOut;
      pz.y = ag.y + T.handHeight + (t.type.nav === 'bike' ? 0.36 : 0);
      pz.z = ag.z + fz * T.handOut;
    }
  }

  // ---------- Hits: tackles, stomps, the thrown box ----------

  checkHits(t) {
    const c = this.ctx;
    const p = c.player;
    const pz = c.pizza;
    const ag = t.agent;
    const hd = t.distance;
    // Dash tackle.
    if (p.state === PSTATE.DASH && hd <= T.tackleRadius && Math.abs(t.dy) < 1.6) {
      this.stun(t, T.stunTackle, 'tackle');
      if (c.scoring) c.scoring.addMove('stun', SC.stun);
      if (c.police && c.police.copSeesPlayer) c.police.chaos(CONFIG.POLICE.chaos.tackleSeen);
      this.emit(TEVENT.HIT_STOP, 0.06);
      return true;
    }
    // Stomp: falling onto their head.
    const feet = p.y - ag.y;
    if (p.state === PSTATE.AIR && p.vy < 0 && hd <= T.stompRadius && feet >= T.stompHeight && feet <= (t.body ? t.body.height : 1.8) + 0.5) {
      this.stun(t, T.stunStomp, 'stomp');
      p.stompBounce(ag.y + (t.body ? t.body.height : 1.8), T.stompBounce);
      if (c.scoring) c.scoring.addMove('stomp', SC.stomp);
      if (c.shift && c.shift.stats) c.shift.stats.thievesStomped++;
      if (c.police && c.police.copSeesPlayer) c.police.chaos(CONFIG.POLICE.chaos.tackleSeen);
      this.emit(TEVENT.HIT_STOP, 0.06);
      return true;
    }
    // The thrown box flying through them.
    if ((pz.state === PIZZA.OUT || pz.state === PIZZA.RETURN) && t.lastThrowId !== pz.throwId) {
      const bx = pz.x - ag.x;
      const by = pz.y - (ag.y + 1.0);
      const bz = pz.z - ag.z;
      const r = T.throwHitRadius + N.radius;
      if (bx * bx + by * by * 0.4 + bz * bz <= r * r) {
        t.lastThrowId = pz.throwId;
        this.stun(t, T.stunThrow, 'throw');
        if (c.scoring) c.scoring.addMove('stun', SC.stun);
        return true;
      }
    }
    return false;
  }

  // Knocked dizzy: drops your box if they had it.
  stun(t, seconds, how) {
    const c = this.ctx;
    const ag = t.agent;
    if (t === this.tugger) {
      this.tugger = null;
      c.player.release();
    }
    if (t === this.lunger) this.lunger = null;
    if (t.hasBox) {
      t.hasBox = false;
      this.carrier = null;
      c.pizza.dropAt(c.pizza.x, c.pizza.y, c.pizza.z);
      this.emit(TEVENT.DROPPED, t);
    }
    ag.cancelTrav();
    ag.clearPath();
    this.setState(t, TSTATE.STUNNED);
    t.stunT = seconds;
    t.stunHow = how;
    if (t.body) {
      t.body.anim.setLabMode(null);
      t.labOn = null;
      t.body.anim.flinch();
    }
    // A missed lunge is only a stumble (no stars, no fuss).
    if (how === 'miss') return;
    if (t.body) {
      t.body.setStars(true);
      t.body.starDrop = 0.6;
      t.body.anim.setLabMode(SIT_MODE);
      t.body.anim.react('dizzy', seconds + 0.3);
      t.labOn = SIT_MODE;
    }
    this.stats.stunned++;
    this._stunInfo.thief = t;
    this._stunInfo.how = how;
    this.emit(TEVENT.STUNNED, this._stunInfo);
  }

  // ---------- States ----------

  updateChase(t, dt) {
    const c = this.ctx;
    const p = c.player;
    const pz = c.pizza;
    const ag = t.agent;
    // Nothing to steal: off they go.
    if (!pz.hasPizza || pz.state === PIZZA.STOLEN) {
      this.startRunOff(t);
      return;
    }
    // Too far for too long: give up.
    if (t.distance > T.giveUpDist) {
      t.farT += dt;
      if (t.farT >= T.giveUpTime) {
        this.startRunOff(t);
        return;
      }
    } else {
      t.farT = 0;
    }

    // After the box if it's loose, otherwise after you.
    const loose = pz.state === PIZZA.HOVER || pz.state === PIZZA.DROP || pz.state === PIZZA.GROUND;
    const tx = loose ? pz.x : p.x;
    const ty = loose ? pz.y - 0.3 : p.y;
    const tz = loose ? pz.z : p.z;
    const speed = this.speedOf(t, dt);
    t.speedNow = speed;

    if (loose) {
      const bx = pz.x - ag.x;
      const bz = pz.z - ag.z;
      const by = pz.y - ag.y;
      if (bx * bx + bz * bz <= T.grabLooseRadius * T.grabLooseRadius && by > -0.5 && by < 2.2) {
        this.takeBox(t);
        return;
      }
    }

    // Close and level: straight at you.
    const ddx = tx - ag.x;
    const ddz = tz - ag.z;
    const dd = Math.sqrt(ddx * ddx + ddz * ddz);
    if (!ag.busy && ag.grounded && dd < T.directChase && Math.abs(ty - ag.y) < 1) {
      ag.steer(dt, tx, tz, speed);
    } else {
      t.repathT -= dt;
      if (!ag.busy && (t.repathT <= 0 || ag.pathDone)) {
        if (ag.seek(tx, ty, tz)) t.repathT = T.repath;
      }
      ag.follow(dt, speed);
      this.unstick(t);
    }

    // The snatch.
    if (!loose && t.cooldown <= 0 && pz.holding && !ag.busy && t.distance <= T.snatchRadius && Math.abs(t.dy) < 1.2 &&
      this.vulnerable() && !this.tugger && !this.lunger) {
      this.setState(t, TSTATE.LUNGE);
      t.taps = 0;
      this.lunger = t;
      if (t.body && t.type.nav !== 'bike') {
        t.body.anim.setLabMode(LUNGE_MODE);
        t.labOn = LUNGE_MODE;
      }
      if (t.body) t.body.anim.react('determined', 0.6);
      this.emit(TEVENT.LUNGE, t);
    }
  }

  // Stuck on something: try a fresh route; far from the camera, just hop along the path.
  unstick(t) {
    const ag = t.agent;
    if (ag.stuck === t.lastStuck) return;
    t.lastStuck = ag.stuck;
    if (ag.stuck < 1.5) return;
    if (t.body && t.body.distance > 30 && ag.skipAhead()) return;
    if (ag.stuck > 6 && !t.hasBox && !t.seenByCamera) {
      this.despawn(t);
      return;
    }
    t.repathT = 0;
    ag.clearPath();
  }

  updateLunge(t, dt, a) {
    const c = this.ctx;
    const p = c.player;
    const ag = t.agent;
    // Taps during the lunge count towards shaking free.
    if (a.jump.pressed || a.dash.pressed) t.taps++;
    ag.face(headingOf(p.x - ag.x, p.z - ag.z), dt);
    if (t.distance > 0.8) ag.steer(dt, p.x, p.z, Math.min(6, t.distance / dt));
    else ag.brake(dt);
    if (t.stateTime < T.lungeTime) return;
    this.lunger = null;
    // In reach and still slow enough: a grab. Otherwise a miss and a stumble.
    if (t.distance <= T.lungeReach && Math.abs(t.dy) < 1.4 && this.vulnerable() && c.pizza.holding && !this.tugger) {
      this.setState(t, TSTATE.TUG);
      this.tugger = t;
      p.hold();
      if (t.body && t.type.nav !== 'bike') {
        t.body.anim.setLabMode(TUG_MODE);
        t.labOn = TUG_MODE;
      }
      this.emit(TEVENT.GRAB, t);
      if (t.taps >= T.tugTaps) this.shakeFree(t);
      return;
    }
    t.cooldown = T.regrabCooldown;
    this.stun(t, T.lungeMissStun, 'miss');
  }

  updateTug(t, dt, a) {
    const c = this.ctx;
    const p = c.player;
    const ag = t.agent;
    if (a.jump.pressed || a.dash.pressed) t.taps++;
    // Pull against you, an arm's length away.
    const dx = ag.x - p.x;
    const dz = ag.z - p.z;
    const d = Math.sqrt(dx * dx + dz * dz) || 1;
    const want = 0.75;
    ag.vx = ag.vz = 0;
    ag.x = p.x + (dx / d) * want;
    ag.z = p.z + (dz / d) * want;
    ag.yaw = headingOf(-dx, -dz);
    if (t.taps >= T.tugTaps) {
      this.shakeFree(t);
      return;
    }
    if (!c.pizza.holding) {
      // The pizza went somewhere else (ruined, delivered): let go.
      this.tugger = null;
      p.release();
      this.startRunOff(t);
      return;
    }
    if (t.stateTime < T.tugTime) return;
    // Lost the tug: they have it.
    this.tugger = null;
    p.release();
    c.pizza.steal();
    this.takeBox(t);
  }

  shakeFree(t) {
    const c = this.ctx;
    this.tugger = null;
    c.player.release();
    c.pizza.damage(T.tugLoss);
    if (c.scoring) c.scoring.addMove('shakeFree', SC.shakeFree);
    t.cooldown = T.regrabCooldown;
    this.emit(TEVENT.SHOOK_FREE, t);
    this.stun(t, T.stunShake, 'shake');
  }

  // The thief has your pizza: run for the nearest hideout.
  takeBox(t) {
    const c = this.ctx;
    if (c.pizza.state !== PIZZA.STOLEN) c.pizza.steal();
    t.hasBox = true;
    this.carrier = t;
    t.escapeT = T.escapeTime;
    t.hideout = this.nearestHideout(t);
    t.repathT = 0;
    t.agent.clearPath();
    if (t.body) {
      t.body.anim.setLabMode(null);
      t.labOn = null;
      t.body.anim.react('happy', 1);
    }
    if (c.scoring) c.scoring.breakCombo('grabbed');
    this.stats.stolen++;
    this.setState(t, TSTATE.FLEE);
    this.emit(TEVENT.STOLEN, t);
    // Every other thief has nothing to chase now.
    for (const o of this.list) if (o.active && o !== t && (o.state === TSTATE.CHASE || o.state === TSTATE.LUNGE)) this.startRunOff(o);
  }

  // The nearest hideout at least hideoutMinDist away (any, if none is that far).
  nearestHideout(t) {
    const ag = t.agent;
    let best = null;
    let bestD = Infinity;
    let any = null;
    let anyD = Infinity;
    const min2 = T.hideoutMinDist * T.hideoutMinDist;
    for (const h of this.hideouts) {
      const dx = h.x - ag.x;
      const dz = h.z - ag.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min2 && d2 < bestD) {
        bestD = d2;
        best = h;
      }
      if (d2 < anyD) {
        anyD = d2;
        any = h;
      }
    }
    return best || any;
  }

  updateFlee(t, dt) {
    const c = this.ctx;
    const ag = t.agent;
    const h = t.hideout;
    // The pizza went (confiscated, gone cold): nothing left to run with.
    if (c.pizza.state !== PIZZA.STOLEN) {
      t.hasBox = false;
      this.carrier = null;
      this.startRunOff(t);
      return;
    }
    t.escapeT -= dt;
    const speed = this.speedOf(t, dt) * T.carrySpeedMul;
    t.speedNow = speed;
    if (h) {
      const dx = h.x - ag.x;
      const dz = h.z - ag.z;
      if (dx * dx + dz * dz < 1.4 * 1.4 && Math.abs(h.y - ag.y) < 2) {
        this.escape(t);
        return;
      }
      t.repathT -= dt;
      if (!ag.busy && (ag.pathDone || t.repathT <= 0)) {
        if (ag.seek(h.x, h.y, h.z)) t.repathT = 2;
      }
      if (ag.pathDone && !ag.busy && dx * dx + dz * dz < 9) ag.steer(dt, h.x, h.z, speed);
      else ag.follow(dt, speed);
      this.unstick(t);
    } else {
      ag.brake(dt);
    }
    if (t.escapeT <= 0) this.escape(t);
  }

  // Into the hideout with your pizza: it's gone, and that's a strike.
  escape(t) {
    const c = this.ctx;
    t.hasBox = false;
    this.carrier = null;
    this.stats.escaped++;
    c.pizza.lose('thief');
    if (c.shift && c.shift.order && c.shift.order.status === 'active') c.shift.fail('stolen');
    this.emit(TEVENT.ESCAPED, t);
    this.despawn(t);
  }

  updateStunned(t, dt) {
    const ag = t.agent;
    ag.brake(dt);
    t.stunT -= dt;
    if (t.stunT > 0) return;
    if (t.body) t.body.setStars(false);
    // A missed lunge only stumbles them: back to the chase.
    if (t.stunHow === 'miss' && this.ctx.pizza.hasPizza && this.ctx.pizza.state !== PIZZA.STOLEN) {
      this.setState(t, TSTATE.CHASE);
      t.repathT = 0;
      return;
    }
    this.startRunOff(t);
  }

  startRunOff(t) {
    const c = this.ctx;
    const ag = t.agent;
    if (t === this.lunger) this.lunger = null;
    if (t.body) {
      t.body.anim.setLabMode(null);
      t.labOn = null;
      t.body.setStars(false);
      t.body.starDrop = 0;
    }
    this.setState(t, TSTATE.RUN_OFF);
    // Away from you.
    let dx = ag.x - c.player.x;
    let dz = ag.z - c.player.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.1) {
      dx = Math.sin(ag.yaw);
      dz = -Math.cos(ag.yaw);
    } else {
      dx /= d;
      dz /= d;
    }
    const r = rand(T.runOffDist[0], T.runOffDist[1]);
    ag.goalX = ag.x + dx * r;
    ag.goalZ = ag.z + dz * r;
    ag.goalY = ag.y;
    ag.clearPath();
    t.repathT = 0;
  }

  updateRunOff(t, dt) {
    const ag = t.agent;
    const speed = this.speedOf(t, dt);
    t.speedNow = speed;
    t.repathT -= dt;
    if (!ag.busy && !ag.hasPath && t.repathT <= 0) {
      if (ag.seek(ag.goalX, ag.goalY, ag.goalZ)) t.repathT = 3;
    }
    ag.follow(dt, speed);
    this.unstick(t);
    if (!t.active) return;
    // Gone once out of sight (or after a while, whatever).
    if (t.stateTime > T.afterStunFlee) {
      const far = !t.body || t.body.distance > T.despawnUnseen;
      if ((!t.seenByCamera && (far || t.stateTime > T.runOffMax)) || t.stateTime > T.runOffMax * 2) this.despawn(t);
    }
  }

  // ---------- Drawing ----------

  // Every rendered frame. alpha: interpolation between the last two steps. cam: camera position.
  render(dt, alpha, cam) {
    if (!this.nav) return;
    const sight = this.ctx.sight;
    for (const t of this.list) {
      if (!t.active || !t.body) continue;
      const ag = t.agent;
      const x = ag.prevX + (ag.x - ag.prevX) * alpha;
      const y = ag.prevY + (ag.y - ag.prevY) * alpha;
      const z = ag.prevZ + (ag.z - ag.prevZ) * alpha;
      let dyaw = ag.yaw - ag.prevYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const yaw = ag.prevYaw + dyaw * alpha;
      const s = t.src;
      s.mode = ag.mode;
      s.vx = ag.vx;
      s.vy = ag.vy;
      s.vz = ag.vz;
      s.speed = t.state === TSTATE.TUG ? 0 : ag.hSpeed;
      s.climbDist = ag.climbDist;
      s.groundY = ag.groundY;
      let state = null;
      if (t.state === TSTATE.STUNNED) state = 'stunned';
      else if (t.type.nav === 'bike') state = 'bike';
      // Lunge recipe done: back to running.
      if (t.labOn === LUNGE_MODE && t.state !== TSTATE.LUNGE && t.state !== TSTATE.TUG) {
        t.body.anim.setLabMode(null);
        t.labOn = null;
      }
      t.body.update(dt, x, y, z, yaw, s, cam, state);
      t.seenByCamera = t.body.distance < N.lodFar && sight.onScreen(x, y, z, 1);
    }
  }
}

// Topping Speed: pedestrians (Phase 5). Simple people who stroll about the pavements
// near you so there's someone to knock over: run into one at 10 m/s or more and they
// go flying head over heels (style +20, police heat +15), lie dazed for a moment, then
// get up and run off in a panic.
//
// There are CONFIG.PEDESTRIANS.count of them, each with its own look, kept around you:
// they appear 22-70 m away out of view and vanish past 95 m. Each strolls from place to
// place in straight lines the nav grid says are clear (no path searches), sometimes
// stopping for a while. States (PEDSTATE): walk, idle, down (flying and lying), panic.

import { CONFIG } from '../config.js';
import { NAV, NODE_PAVEMENT } from './navgrid.js';
import { Agent } from './agent.js';
import { NpcBody } from './npcview.js';
import { PSTATE, headingOf } from '../player/player.js';

const PD = CONFIG.PEDESTRIANS;
const N = CONFIG.NPC;

export const PEDSTATE = Object.freeze({
  WALK: 'walk',
  IDLE: 'idle',
  DOWN: 'down',
  PANIC: 'panic',
});

export const PEDEVENT = Object.freeze({
  BUMPED: 'bumped',         // value: the pedestrian
});

function rand(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

class Ped {
  constructor(id) {
    this.id = id;
    this.active = false;
    this.agent = null;
    this.body = null;
    this.state = PEDSTATE.WALK;
    this.stateTime = 0;
    this.wait = 0;
    this.tx = 0;
    this.tz = 0;
    this.flying = false;
    this.tilt = 0;
    this.seenByCamera = false;
    this.src = { mode: 'ground', vx: 0, vy: 0, vz: 0, speed: 0, climbDist: 0, groundY: 0 };
  }
}

export class Pedestrians {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.nav = null;
    this.world = null;
    this.ctx = null;
    this.listeners = [];
    this.enabled = true;
    this.bumped = 0;
    this._g = { found: false, height: 0, collider: null, slopeX: 0, slopeZ: 0 };
  }

  // ctx: { player, scoring, police, sight }
  bind(ctx) {
    this.ctx = ctx;
  }

  on(fn) {
    this.listeners.push(fn);
  }

  emit(type, value) {
    for (let i = 0; i < this.listeners.length; i++) this.listeners[i](type, value, this);
  }

  setMap(nav, world) {
    this.clear();
    this.nav = nav;
    this.world = world;
    if (!nav) return;
    // Bodies are built once (each a different look) and kept.
    while (this.list.length < PD.count) {
      const i = this.list.length;
      const p = new Ped(i);
      p.body = new NpcBody(this.scene, 'ped:' + (1 + ((i * 7) % PD.seeds)), 31 + i);
      this.list.push(p);
    }
    for (const p of this.list) p.agent = new Agent(nav, world, NAV.STREET);
  }

  clear() {
    for (const p of this.list) this.despawn(p);
  }

  get activeCount() {
    let n = 0;
    for (const p of this.list) if (p.active) n++;
    return n;
  }

  despawn(p) {
    if (!p.active) return;
    p.active = false;
    p.body.setStars(false);
    p.body.hide();
  }

  // A pavement node in [lo, hi] m of (x, z), or -1.
  pavementNode(x, z, lo, hi, tries) {
    const nav = this.nav;
    let any = -1;
    for (let i = 0; i < tries; i++) {
      const n = nav.randomNodeAround(x, z, lo, hi, 3, Math.random, 3);
      if (n < 0) continue;
      if (nav.nodeFlags[n] & NODE_PAVEMENT) return n;
      if (any < 0) any = n;
    }
    return any;
  }

  trySpawn(p) {
    const pl = this.ctx.player;
    const nav = this.nav;
    const sight = this.ctx.sight;
    const n = this.pavementNode(pl.x, pl.z, PD.spawnDist[0], PD.spawnDist[1], 6);
    if (n < 0) return false;
    const x = nav.nodeX(n);
    const y = nav.nodeY[n];
    const z = nav.nodeZ(n);
    if (!sight.unseen(x, y, z)) return false;
    p.active = true;
    p.agent.place(x, y, z, Math.random() * Math.PI * 2);
    p.body.show();
    p.body.setStars(false);
    p.tilt = 0;
    p.flying = false;
    this.pickStroll(p);
    return true;
  }

  // Somewhere to stroll to in a clear straight line, or stand about for a bit.
  pickStroll(p) {
    const nav = this.nav;
    const ag = p.agent;
    p.stateTime = 0;
    if (Math.random() < PD.idleChance) {
      p.state = PEDSTATE.IDLE;
      p.wait = rand(PD.idleTime[0], PD.idleTime[1]);
      return;
    }
    const from = nav.nodeNear(ag.x, ag.y + 0.1, ag.z, 1, 1);
    if (from >= 0) {
      for (let i = 0; i < 4; i++) {
        const to = this.pavementNode(ag.x, ag.z, PD.wanderDist[0], PD.wanderDist[1], 2);
        if (to < 0 || !nav.straightWalk(from, to)) continue;
        p.state = PEDSTATE.WALK;
        p.tx = nav.nodeX(to);
        p.tz = nav.nodeZ(to);
        return;
      }
    }
    p.state = PEDSTATE.IDLE;
    p.wait = rand(1, 2);
  }

  // ---------- Fixed step ----------

  update(dt) {
    if (!this.nav || !this.ctx) return;
    const pl = this.ctx.player;
    let spawned = 0;
    for (const p of this.list) {
      if (!p.active) {
        if (this.enabled && spawned < PD.spawnPerStep && this.trySpawn(p)) spawned++;
        continue;
      }
      const ag = p.agent;
      const dx = ag.x - pl.x;
      const dz = ag.z - pl.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > PD.despawnDist * PD.despawnDist || !this.enabled) {
        this.despawn(p);
        continue;
      }
      ag.beginStep();
      p.stateTime += dt;
      switch (p.state) {
        case PEDSTATE.WALK: this.updateWalk(p, dt); break;
        case PEDSTATE.IDLE: this.updateIdle(p, dt); break;
        case PEDSTATE.DOWN: this.updateDown(p, dt); break;
        case PEDSTATE.PANIC: this.updatePanic(p, dt); break;
        default: break;
      }
      if (p.state !== PEDSTATE.DOWN) this.checkBump(p, d2);
    }
  }

  updateWalk(p, dt) {
    const ag = p.agent;
    const dx = p.tx - ag.x;
    const dz = p.tz - ag.z;
    if (dx * dx + dz * dz < 0.3 * 0.3 || ag.stuck > 1.5) {
      ag.stuck = 0;
      this.pickStroll(p);
      return;
    }
    ag.steer(dt, p.tx, p.tz, PD.walkSpeed);
  }

  updateIdle(p, dt) {
    p.agent.brake(dt);
    if (p.stateTime >= p.wait) this.pickStroll(p);
  }

  updatePanic(p, dt) {
    const ag = p.agent;
    const pl = this.ctx.player;
    // Run away from you.
    let dx = ag.x - pl.x;
    let dz = ag.z - pl.z;
    const d = Math.sqrt(dx * dx + dz * dz) || 1;
    dx /= d;
    dz /= d;
    ag.steer(dt, ag.x + dx * 5, ag.z + dz * 5, PD.panicSpeed);
    if (p.stateTime >= PD.panicTime) this.pickStroll(p);
  }

  // Flying, then lying dazed, then back up.
  updateDown(p, dt) {
    const ag = p.agent;
    const w = this.world;
    const g = this._g;
    if (p.flying) {
      ag.vy -= N.gravity * dt;
      const pos = ag._pos;
      pos.x = ag.x + ag.vx * dt;
      pos.z = ag.z + ag.vz * dt;
      w.resolveCircle(pos, N.radius, ag.y + 0.3, ag.y + 1.2);
      ag.x = pos.x;
      ag.z = pos.z;
      const ny = ag.y + ag.vy * dt;
      p.tilt -= PD.tumbleSpin * dt;
      if (ag.vy < 0 && w.groundAt(ag.x, ag.z, 0.2, ag.y + 0.05, g) && ny <= g.height) {
        ag.y = g.height;
        ag.groundY = g.height;
        ag.vx = ag.vz = ag.vy = 0;
        p.flying = false;
        p.stateTime = 0;
        p.tilt = -Math.PI / 2;
      } else {
        ag.y = ny;
        if (ag.y < -20) ag.y = 0.1;
      }
      return;
    }
    // Lying there, then up again.
    if (p.stateTime < PD.downTime) {
      p.tilt = -Math.PI / 2;
      return;
    }
    const k = Math.min(1, (p.stateTime - PD.downTime) / PD.getUpTime);
    p.tilt = -Math.PI / 2 * (1 - k);
    if (k >= 1) {
      p.tilt = 0;
      p.body.setStars(false);
      ag.grounded = true;
      p.state = PEDSTATE.PANIC;
      p.stateTime = 0;
    }
  }

  // Ran into at speed: off they fly.
  checkBump(p, d2) {
    const pl = this.ctx.player;
    const ag = p.agent;
    const r = PD.bumpRadius;
    if (d2 > r * r || Math.abs(pl.y - ag.y) > 1.2) return;
    const speed = pl.hSpeed;
    if (speed < PD.bumpSpeed || pl.state === PSTATE.HIDE || pl.state === PSTATE.HELD) {
      // Slower: they just get out of the way (and look shocked).
      if (p.state !== PEDSTATE.PANIC && speed > 3) {
        p.state = PEDSTATE.PANIC;
        p.stateTime = PD.panicTime * 0.6;
        p.body.anim.react('shocked', 1);
      }
      return;
    }
    // Along your run, and a little away from you.
    const ux = pl.vx / speed;
    const uz = pl.vz / speed;
    let ax = ag.x - pl.x;
    let az = ag.z - pl.z;
    const al = Math.sqrt(ax * ax + az * az) || 1;
    ax /= al;
    az /= al;
    ag.vx = (ux * 0.7 + ax * 0.3) * PD.knockAway;
    ag.vz = (uz * 0.7 + az * 0.3) * PD.knockAway;
    ag.vy = PD.knockUp;
    ag.yaw = headingOf(-ux, -uz);    // facing you as they go
    ag.grounded = false;
    p.flying = true;
    p.state = PEDSTATE.DOWN;
    p.stateTime = 0;
    p.body.setStars(true);
    p.body.anim.react('shocked', PD.downTime + 1);
    this.bumped++;
    const c = this.ctx;
    if (c.scoring) c.scoring.addMove('bump', CONFIG.SCORING.style.bump);
    if (c.police) c.police.chaos(CONFIG.POLICE.chaos.pedestrian);
    this.emit(PEDEVENT.BUMPED, p);
  }

  // ---------- Drawing ----------

  render(dt, alpha, cam) {
    if (!this.nav) return;
    const sight = this.ctx.sight;
    for (const p of this.list) {
      if (!p.active) continue;
      const ag = p.agent;
      const x = ag.prevX + (ag.x - ag.prevX) * alpha;
      const y = ag.prevY + (ag.y - ag.prevY) * alpha;
      const z = ag.prevZ + (ag.z - ag.prevZ) * alpha;
      let dyaw = ag.yaw - ag.prevYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const s = p.src;
      const down = p.state === PEDSTATE.DOWN;
      s.mode = down ? 'air' : ag.mode;
      s.vx = down ? 0 : ag.vx;
      s.vy = down ? 0 : ag.vy;
      s.vz = down ? 0 : ag.vz;
      s.speed = down ? 0 : ag.hSpeed;
      s.climbDist = 0;
      s.groundY = down && p.flying ? ag.groundY : ag.y;
      const b = p.body;
      b.tilt = p.tilt;
      b.tiltLift = down && !p.flying ? 0.16 * Math.min(1, -p.tilt / (Math.PI / 2)) : 0;
      b.update(dt, x, y, z, ag.prevYaw + dyaw * alpha, s, cam, null);
      p.seenByCamera = b.distance < N.lodFar && sight.onScreen(x, y, z, 1);
    }
  }

  dispose() {
    for (const p of this.list) p.body.dispose();
    this.list.length = 0;
  }
}

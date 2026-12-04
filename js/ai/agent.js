// Topping Speed: how NPCs move (Phase 5). An Agent is a small kinematic body: it
// steers along a nav-grid path (js/ai/navgrid.js), slides off walls with the collision
// world's resolveCircle, steps up and down kerbs, falls under gravity and plays out
// the path's special links as short scripted moves: vaults, mantles, drops, ladder and
// drainpipe climbs and rooftop gap jumps. It runs in the fixed 60 Hz step and keeps
// its previous position for interpolated drawing.
//
// mode (what the animator sees): 'ground' | 'air' | 'vault' | 'mantle' | 'climb'.
// Thieves and cops call seek(x, y, z) to plan a route (searches share a per-step
// budget: nav.budget, reset by the AI manager each step), then follow(dt, speed).

import { CONFIG } from '../config.js';
import { NAV, LINK, makePath } from './navgrid.js';
import { headingOf } from '../player/player.js';

const A = CONFIG.NPC;
const G = CONFIG.NAVGRID;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function smooth(t) {
  return t * t * (3 - 2 * t);
}

export class Agent {
  constructor(nav, world, cls) {
    this.nav = nav;
    this.world = world;
    this.cls = cls === undefined ? NAV.STREET : cls;
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.prevX = 0;
    this.prevY = 0;
    this.prevZ = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = 0;
    this.prevYaw = 0;
    this.grounded = true;
    this.groundY = 0;          // last ground under the feet (blob shadow)
    this.mode = 'ground';
    this.climbDist = 0;
    this.path = makePath(700);
    this.pi = 1;               // index of the next path node
    this.hasPath = false;
    this.goalX = 0;
    this.goalY = 0;
    this.goalZ = 0;
    this.lookT = 0;
    this.progX = 0;
    this.progZ = 0;
    this.progT = 0;
    this.stuck = 0;            // s without progress while trying to move
    this.trav = { type: -1, t: 0, dur: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, v0: 0, phase: 0, c: null, up: true, fx: 0, fz: 0, ly: 0 };
    this._pos = { x: 0, z: 0 };
    this._g = { found: false, height: 0, collider: null, slopeX: 0, slopeZ: 0 };
  }

  place(x, y, z, yaw) {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = z;
    this.yaw = this.prevYaw = yaw || 0;
    this.vx = this.vy = this.vz = 0;
    this.grounded = true;
    this.groundY = y;
    this.mode = 'ground';
    this.trav.type = -1;
    this.hasPath = false;
    this.stuck = 0;
    this.progT = 0;
  }

  get hSpeed() {
    return Math.sqrt(this.vx * this.vx + this.vz * this.vz);
  }

  get busy() {
    return this.trav.type >= 0;
  }

  // Start of every fixed step (before any movement call).
  beginStep() {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevYaw = this.yaw;
  }

  // ---------- Planning ----------

  // Plans a route to (x, y, z). Street walkers and bikes can't reach roofs: they head
  // for the street under the target instead. Returns false when this step's search
  // budget is spent (ask again next step).
  seek(x, y, z) {
    const nav = this.nav;
    if (nav.budget <= 0) return false;
    nav.budget--;
    let start = nav.nodeNear(this.x, this.y + 0.1, this.z, 1.2, 2);
    if (start < 0) start = nav.nodeNear(this.x, this.y + 0.1, this.z, 3, 3);
    let goal = nav.nodeNear(x, y + 0.1, z, 1.5, 3);
    if (this.cls !== NAV.CLIMBER && (goal < 0 || nav.nodeY[goal] > G.gapRoofMin)) {
      const g2 = nav.groundNodeNear(x, z, 10);
      if (g2 >= 0) goal = g2;
    }
    if (goal < 0) goal = nav.groundNodeNear(x, z, 12);
    this.goalX = x;
    this.goalY = y;
    this.goalZ = z;
    nav.findPath(start, goal, this.cls, this.path);
    this.pi = 1;
    this.hasPath = this.path.count > 1;
    this.lookT = 0;
    return true;
  }

  clearPath() {
    this.hasPath = false;
  }

  get pathDone() {
    return !this.hasPath || this.pi >= this.path.count;
  }

  // ---------- Moving ----------

  // Follows the planned route at `speed` m/s. Returns false when there's nothing to follow.
  follow(dt, speed) {
    if (this.trav.type >= 0) {
      this.updateTrav(dt);
      return true;
    }
    const nav = this.nav;
    const p = this.path;
    if (!this.hasPath || this.pi >= p.count) {
      this.hasPath = false;
      this.brake(dt);
      return false;
    }
    this.lookT -= dt;
    if (this.lookT <= 0 && this.grounded) {
      this.lookT = 0.2;
      this.lookAhead();
    }
    const link = p.links[this.pi];
    if (link !== LINK.WALK) {
      // Get to the edge first, then do the move.
      const a = p.nodes[this.pi - 1];
      const ax = nav.nodeX(a);
      const az = nav.nodeZ(a);
      const dx = ax - this.x;
      const dz = az - this.z;
      if (this.grounded && dx * dx + dz * dz < 0.7 * 0.7) {
        this.startTrav(link, p.nodes[this.pi], p.data[this.pi]);
        this.updateTrav(dt);
        return true;
      }
      this.steer(dt, ax, az, Math.min(speed, 3 + Math.sqrt(dx * dx + dz * dz) * 3));
      return true;
    }
    const n = p.nodes[this.pi];
    const tx = nav.nodeX(n);
    const tz = nav.nodeZ(n);
    const dx = tx - this.x;
    const dz = tz - this.z;
    const reach = this.pi === p.count - 1 ? 0.45 : Math.max(0.6, Math.min(1.4, this.hSpeed * 0.1));
    if (dx * dx + dz * dz < reach * reach) {
      this.pi++;
      if (this.pi >= p.count) {
        this.hasPath = false;
        this.brake(dt);
        return false;
      }
    }
    const m = this.pi < p.count ? p.nodes[this.pi] : n;
    this.steer(dt, nav.nodeX(m), nav.nodeZ(m), speed);
    return true;
  }

  // Skips path nodes that can be walked to in a straight line (cuts the grid's corners).
  lookAhead() {
    const nav = this.nav;
    const p = this.path;
    const from = nav.nodeNear(this.x, this.y + 0.1, this.z, 0.7, 0);
    if (from < 0) return;
    let best = this.pi;
    const end = Math.min(p.count, this.pi + 7);
    for (let k = this.pi + 1; k < end; k++) {
      if (p.links[k] !== LINK.WALK) break;
      if (nav.straightWalk(from, p.nodes[k])) best = k;
      else break;
    }
    this.pi = best;
  }

  // Steers straight at (tx, tz) at `speed`.
  steer(dt, tx, tz, speed) {
    const dx = tx - this.x;
    const dz = tz - this.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 1e-4) {
      this.brake(dt);
      return;
    }
    // Ease in to a stop point (never overshoot it).
    const s = Math.min(speed, d / dt);
    this.walk(dt, (dx / d) * s, (dz / d) * s);
  }

  // Slows to a stop where it stands.
  brake(dt) {
    this.walk(dt, 0, 0);
  }

  // One step of ground (or falling) movement towards a wanted velocity.
  walk(dt, wantVX, wantVZ) {
    let ax = wantVX - this.vx;
    let az = wantVZ - this.vz;
    const al = Math.sqrt(ax * ax + az * az);
    const maxA = A.accel * dt;
    if (al > maxA) {
      ax *= maxA / al;
      az *= maxA / al;
    }
    this.vx += ax;
    this.vz += az;
    const w = this.world;
    const pos = this._pos;
    pos.x = this.x + this.vx * dt;
    pos.z = this.z + this.vz * dt;
    w.resolveCircle(pos, A.radius, this.y + G.stepHeight, this.y + A.height);
    const g = this._g;
    if (this.grounded) {
      if (w.groundAt(pos.x, pos.z, 0.18, this.y + G.stepHeight + 0.05, g) && g.height >= this.y - G.stepHeight - 0.05) {
        this.y = g.height;
      } else {
        this.grounded = false;
        this.vy = 0;
      }
    }
    if (!this.grounded) {
      this.vy = Math.max(-40, this.vy - A.gravity * dt);
      const ny = this.y + this.vy * dt;
      if (w.groundAt(pos.x, pos.z, 0.18, this.y + 0.05, g) && ny <= g.height) {
        this.y = g.height;
        this.vy = 0;
        this.grounded = true;
      } else {
        this.y = ny;
      }
      if (this.y < -30) this.y = 0.2;  // fell out of the world: back on the street
    }
    // Measure what actually happened (walls stop us).
    this.vx = (pos.x - this.x) / dt;
    this.vz = (pos.z - this.z) / dt;
    this.x = pos.x;
    this.z = pos.z;
    if (this.grounded) this.groundY = this.y;
    this.mode = this.grounded ? 'ground' : 'air';
    // Face the way we go.
    const sp = this.vx * this.vx + this.vz * this.vz;
    if (sp > 0.04) {
      const goal = headingOf(this.vx, this.vz);
      this.yaw = wrapAngle(this.yaw + wrapAngle(goal - this.yaw) * Math.min(1, A.turnRate * dt));
    }
    // Progress check (for getting unstuck).
    const want = wantVX * wantVX + wantVZ * wantVZ;
    this.progT += dt;
    if (this.progT >= 1) {
      const mx = this.x - this.progX;
      const mz = this.z - this.progZ;
      if (want > 1 && mx * mx + mz * mz < 0.25) this.stuck += this.progT;
      else this.stuck = 0;
      this.progX = this.x;
      this.progZ = this.z;
      this.progT = 0;
    }
  }

  // Turns to face a heading (standing still).
  face(yaw, dt) {
    this.yaw = wrapAngle(this.yaw + wrapAngle(yaw - this.yaw) * Math.min(1, A.turnRate * dt));
  }

  // Jumps to the next path node (used when stuck far from the camera).
  skipAhead() {
    const p = this.path;
    if (!this.hasPath || this.pi >= p.count) return false;
    const n = p.nodes[this.pi];
    const nav = this.nav;
    this.x = nav.nodeX(n);
    this.y = nav.nodeY[n];
    this.z = nav.nodeZ(n);
    this.grounded = true;
    this.vy = 0;
    this.pi++;
    this.stuck = 0;
    return true;
  }

  // ---------- Scripted moves along special links ----------

  startTrav(type, b, data) {
    const nav = this.nav;
    const t = this.trav;
    t.type = type;
    t.t = 0;
    t.phase = 0;
    t.x0 = this.x;
    t.y0 = this.y;
    t.z0 = this.z;
    t.x1 = nav.nodeX(b);
    t.y1 = nav.nodeY[b];
    t.z1 = nav.nodeZ(b);
    const dx = t.x1 - t.x0;
    const dz = t.z1 - t.z0;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > 0.05) this.yaw = headingOf(dx, dz);
    switch (type) {
      case LINK.VAULT:
        t.dur = A.vaultTime;
        this.mode = 'vault';
        break;
      case LINK.MANTLE:
        t.dur = A.mantleTime;
        this.mode = 'mantle';
        break;
      case LINK.DROP: {
        t.v0 = 2.5;
        const h = Math.max(0, t.y0 - t.y1);
        t.dur = Math.max(0.2, (t.v0 + Math.sqrt(t.v0 * t.v0 + 2 * A.gravity * h)) / A.gravity);
        this.mode = 'air';
        break;
      }
      case LINK.GAP:
        t.dur = Math.max(0.4, dist / A.gapSpeed);
        t.v0 = Math.max(t.y0, t.y1) + 1.1;   // apex
        this.mode = 'air';
        break;
      case LINK.CLIMB: {
        const c = this.world.climbables[data];
        t.c = c;
        t.up = t.y1 > t.y0;
        t.fx = c.x + c.nx * 0.42;
        t.fz = c.z + c.nz * 0.42;
        // Phase 0: to the ladder (bottom) or over the edge onto it (top).
        t.dur = t.up ? Math.max(0.12, Math.hypot(t.fx - t.x0, t.fz - t.z0) / 4) : 0.4;
        t.ly = t.up ? t.y0 : Math.max(c.minY, (c.topY === null ? c.maxY : c.topY) - 1.2);
        this.mode = t.up ? 'ground' : 'mantle';
        break;
      }
      default:
        t.dur = 0.3;
        break;
    }
    this.grounded = false;
  }

  updateTrav(dt) {
    const t = this.trav;
    t.t += dt;
    const k = Math.min(1, t.t / t.dur);
    let x = this.x;
    let y = this.y;
    let z = this.z;
    switch (t.type) {
      case LINK.VAULT:
        x = t.x0 + (t.x1 - t.x0) * k;
        z = t.z0 + (t.z1 - t.z0) * k;
        y = t.y0 + (t.y1 - t.y0) * smooth(Math.min(1, k * 1.6)) + 0.25 * Math.sin(Math.PI * k);
        break;
      case LINK.MANTLE: {
        const up = Math.min(1, k / 0.65);
        const fwd = smooth(clamp((k - 0.45) / 0.55, 0, 1));
        x = t.x0 + (t.x1 - t.x0) * fwd;
        z = t.z0 + (t.z1 - t.z0) * fwd;
        y = t.y0 + (t.y1 - t.y0) * (1 - (1 - up) * (1 - up));
        break;
      }
      case LINK.DROP: {
        x = t.x0 + (t.x1 - t.x0) * k;
        z = t.z0 + (t.z1 - t.z0) * k;
        const tt = Math.min(t.t, t.dur);
        y = Math.max(t.y1, t.y0 + t.v0 * tt - 0.5 * A.gravity * tt * tt);
        break;
      }
      case LINK.GAP: {
        x = t.x0 + (t.x1 - t.x0) * k;
        z = t.z0 + (t.z1 - t.z0) * k;
        const base = t.y0 + (t.y1 - t.y0) * k;
        y = base + 4 * (t.v0 - Math.max(t.y0, t.y1)) * k * (1 - k);
        break;
      }
      case LINK.CLIMB:
        this.updateClimb(dt, k);
        return;
      default:
        break;
    }
    this.setTravPos(x, y, z, dt);
    if (k >= 1) this.endTrav();
  }

  setTravPos(x, y, z, dt) {
    this.vx = (x - this.x) / dt;
    this.vy = (y - this.y) / dt;
    this.vz = (z - this.z) / dt;
    this.x = x;
    this.y = y;
    this.z = z;
  }

  updateClimb(dt, k) {
    const t = this.trav;
    const c = t.c;
    const top = c.topY === null ? c.maxY : c.topY;
    const faceWall = headingOf(-c.nx, -c.nz);
    if (t.phase === 0) {
      if (t.up) {
        this.setTravPos(t.x0 + (t.fx - t.x0) * k, t.y0, t.z0 + (t.fz - t.z0) * k, dt);
      } else {
        // Over the edge and onto the ladder, back first.
        this.setTravPos(t.x0 + (t.fx - t.x0) * smooth(k), t.y0 + (t.ly - t.y0) * k, t.z0 + (t.fz - t.z0) * smooth(k), dt);
        this.mode = 'mantle';
      }
      this.yaw = faceWall;
      if (k >= 1) {
        t.phase = 1;
        t.t = 0;
        const from = t.up ? t.y0 : t.ly;
        const to = t.up ? Math.max(t.y0, top - 1.2) : Math.max(c.minY, t.y1);
        t.dur = Math.max(0.1, Math.abs(to - from) / (c.speed || A.climbSpeed));
        t.ly = from;
        t.v0 = to;
      }
      return;
    }
    if (t.phase === 1) {
      const y = t.ly + (t.v0 - t.ly) * k;
      this.climbDist += Math.abs(y - this.y);
      this.setTravPos(t.fx, y, t.fz, dt);
      this.yaw = faceWall;
      this.mode = 'climb';
      if (k >= 1) {
        t.phase = 2;
        t.t = 0;
        t.dur = t.up ? 0.5 : 0.25;
        t.x0 = this.x;
        t.y0 = this.y;
        t.z0 = this.z;
        this.mode = t.up ? 'mantle' : 'ground';
      }
      return;
    }
    // Phase 2: pull up over the top, or step off the bottom.
    let x;
    let y;
    let z;
    if (t.up) {
      const up = Math.min(1, k / 0.6);
      const fwd = smooth(clamp((k - 0.35) / 0.65, 0, 1));
      x = t.x0 + (t.x1 - t.x0) * fwd;
      z = t.z0 + (t.z1 - t.z0) * fwd;
      y = t.y0 + (t.y1 - t.y0) * (1 - (1 - up) * (1 - up));
    } else {
      x = t.x0 + (t.x1 - t.x0) * k;
      z = t.z0 + (t.z1 - t.z0) * k;
      y = t.y0 + (t.y1 - t.y0) * k;
    }
    this.setTravPos(x, y, z, dt);
    if (k >= 1) this.endTrav();
  }

  endTrav() {
    const t = this.trav;
    this.x = t.x1;
    this.y = t.y1;
    this.z = t.z1;
    this.vy = 0;
    t.type = -1;
    t.c = null;
    this.grounded = true;
    this.groundY = this.y;
    this.mode = 'ground';
    this.pi++;
    this.lookT = 0;
  }

  // Stops any scripted move where it is (stuns): drops to the ground.
  cancelTrav() {
    if (this.trav.type < 0) return;
    this.trav.type = -1;
    this.trav.c = null;
    this.grounded = false;
    this.vy = 0;
    this.vx = this.vz = 0;
    this.hasPath = false;
    this.mode = 'air';
  }
}

// Pushes two agents apart if they're closer than min metres (and level with each other).
// Agents mid-move (vaults, climbs) aren't pushed.
export function separate(a, b, min) {
  if (a.trav.type >= 0 || b.trav.type >= 0 || Math.abs(a.y - b.y) > 1.5) return;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d2 = dx * dx + dz * dz;
  if (d2 >= min * min) return;
  let nx = 1;
  let nz = 0;
  let d = 0;
  if (d2 > 1e-8) {
    d = Math.sqrt(d2);
    nx = dx / d;
    nz = dz / d;
  }
  const push = (min - d) * 0.5;
  a.x -= nx * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.z += nz * push;
}

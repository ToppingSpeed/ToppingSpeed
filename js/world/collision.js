// Topping Speed: collision world.
// Static boxes (AABBs) and ramps (wedges) in a spatial grid, plus water volumes.
// Queries: ground under a footprint, ceilings, pushing a body out of walls, the
// nearest wall, sweeps, overlap tests and raycasts. Nothing here allocates per call.

import { CONFIG } from '../config.js';

const C = CONFIG.COLLISION;

export const BOX = 0;
export const RAMP = 1;

// Which way a ramp rises.
export const RISE = Object.freeze({ POS_X: 0, NEG_X: 1, POS_Z: 2, NEG_Z: 3 });

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Top surface height of a collider at (x, z) (clamped into its footprint).
export function topAt(c, x, z) {
  if (c.kind === BOX) return c.maxY;
  let t;
  switch (c.rise) {
    case RISE.POS_X: t = (x - c.minX) / (c.maxX - c.minX); break;
    case RISE.NEG_X: t = (c.maxX - x) / (c.maxX - c.minX); break;
    case RISE.POS_Z: t = (z - c.minZ) / (c.maxZ - c.minZ); break;
    default: t = (c.maxZ - z) / (c.maxZ - c.minZ); break;
  }
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return c.lowY + (c.maxY - c.lowY) * t;
}

// Slope of a collider's top as dh/dx and dh/dz.
export function slopeOf(c, out) {
  out.x = 0;
  out.z = 0;
  if (c.kind !== RAMP) return out;
  const rise = c.maxY - c.lowY;
  switch (c.rise) {
    case RISE.POS_X: out.x = rise / (c.maxX - c.minX); break;
    case RISE.NEG_X: out.x = -rise / (c.maxX - c.minX); break;
    case RISE.POS_Z: out.z = rise / (c.maxZ - c.minZ); break;
    default: out.z = -rise / (c.maxZ - c.minZ); break;
  }
  return out;
}

export class CollisionWorld {
  constructor() {
    this.colliders = [];
    this.large = [];          // colliders too big for the grid; always tested
    this.water = [];
    this.climbables = [];     // ladders and drainpipes (not solid)
    this.cells = new Map();
    this.cellSize = C.cellSize;
    this.stamp = 0;
    this.results = new Array(C.maxQueryResults).fill(null);
    this.resultCount = 0;
    this.built = false;

    this.contacts = [];
    for (let i = 0; i < C.maxContacts; i++) this.contacts.push({ nx: 0, nz: 0, collider: null });
    this.contactCount = 0;

    this._slope = { x: 0, z: 0 };
  }

  // ---------- Building ----------

  addBox(minX, minY, minZ, maxX, maxY, maxZ, tag) {
    return this._add({ kind: BOX, minX, minY, minZ, maxX, maxY, maxZ, lowY: maxY, rise: 0, tag: tag || '', id: 0, mark: 0 });
  }

  // A wedge: solid from minY up to a sloped top that rises from lowY to maxY in the `rise` direction.
  addRamp(minX, minY, minZ, maxX, maxY, maxZ, rise, lowY, tag) {
    return this._add({
      kind: RAMP, minX, minY, minZ, maxX, maxY, maxZ,
      lowY: lowY === undefined ? minY : lowY, rise, tag: tag || '', id: 0, mark: 0,
    });
  }

  // Water: not solid. respawns = [{ x, y, z, yaw }] on its banks.
  addWater(minX, minZ, maxX, maxZ, surfaceY, bottomY, respawns) {
    const w = { minX, minZ, maxX, maxZ, surfaceY, bottomY, respawns: respawns || [] };
    this.water.push(w);
    return w;
  }

  // A ladder or drainpipe. c: { x, z (centre of its front, on the wall face), nx, nz (unit
  // normal pointing away from the wall, axis-aligned), halfWidth, minY, maxY (feet range),
  // topY (the ledge to pull up onto at the top, or null), speed (m/s), kind, name }
  addClimbable(c) {
    c.id = this.climbables.length;
    if (c.topY === undefined) c.topY = null;
    this.climbables.push(c);
    return c;
  }

  _add(c) {
    c.id = this.colliders.length;
    this.colliders.push(c);
    if (this.built) this._insert(c);
    return c;
  }

  build() {
    this.cells.clear();
    this.large.length = 0;
    for (let i = 0; i < this.colliders.length; i++) this._insert(this.colliders[i]);
    this.built = true;
  }

  // Takes a collider out of the broad phase (parked police cars, roadblocks: Phase 5).
  // It stays in this.colliders (ids don't change) but is marked dead. Not for the game loop's
  // every step: it's for things that come and go every few seconds.
  removeCollider(c) {
    if (!c || c.dead) return;
    c.dead = true;
    const li = this.large.indexOf(c);
    if (li >= 0) {
      this.large.splice(li, 1);
      return;
    }
    const cs = this.cellSize;
    const ix0 = Math.floor(c.minX / cs);
    const ix1 = Math.floor(c.maxX / cs);
    const iz0 = Math.floor(c.minZ / cs);
    const iz1 = Math.floor(c.maxZ / cs);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const list = this.cells.get(this._key(ix, iz));
        if (!list) continue;
        const i = list.indexOf(c);
        if (i >= 0) list.splice(i, 1);
      }
    }
  }

  // Puts a removed collider back (same footprint).
  restoreCollider(c) {
    if (!c || !c.dead) return;
    c.dead = false;
    if (this.built) this._insert(c);
  }

  _key(ix, iz) {
    return (ix + 32768) * 65536 + (iz + 32768);
  }

  _insert(c) {
    const cs = this.cellSize;
    const ix0 = Math.floor(c.minX / cs);
    const ix1 = Math.floor(c.maxX / cs);
    const iz0 = Math.floor(c.minZ / cs);
    const iz1 = Math.floor(c.maxZ / cs);
    if ((ix1 - ix0 + 1) * (iz1 - iz0 + 1) > C.largeColliderCells) {
      this.large.push(c);
      return;
    }
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const key = this._key(ix, iz);
        let list = this.cells.get(key);
        if (!list) {
          list = [];
          this.cells.set(key, list);
        }
        list.push(c);
      }
    }
  }

  // ---------- Broad phase ----------

  // Collects colliders whose footprint overlaps the XZ rectangle into this.results.
  query(minX, minZ, maxX, maxZ) {
    const stamp = ++this.stamp;
    const res = this.results;
    const cap = res.length;
    let n = 0;
    for (let i = 0; i < this.large.length; i++) {
      const c = this.large[i];
      if (c.maxX < minX || c.minX > maxX || c.maxZ < minZ || c.minZ > maxZ) continue;
      c.mark = stamp;
      if (n < cap) res[n++] = c;
    }
    const cs = this.cellSize;
    const ix0 = Math.floor(minX / cs);
    const ix1 = Math.floor(maxX / cs);
    const iz0 = Math.floor(minZ / cs);
    const iz1 = Math.floor(maxZ / cs);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const list = this.cells.get(this._key(ix, iz));
        if (!list) continue;
        for (let j = 0; j < list.length; j++) {
          const c = list[j];
          if (c.mark === stamp) continue;
          c.mark = stamp;
          if (c.maxX < minX || c.minX > maxX || c.maxZ < minZ || c.minZ > maxZ) continue;
          if (n < cap) res[n++] = c;
        }
      }
    }
    this.resultCount = n;
    return n;
  }

  // ---------- Narrow phase ----------

  // Highest top at or below maxY under a circle footprint.
  // out: { found, height, collider, slopeX, slopeZ }
  groundAt(x, z, r, maxY, out) {
    out.found = false;
    out.height = -Infinity;
    out.collider = null;
    out.slopeX = 0;
    out.slopeZ = 0;
    const n = this.query(x - r, z - r, x + r, z + r);
    const r2 = r * r;
    for (let i = 0; i < n; i++) {
      const c = this.results[i];
      const cx = clamp(x, c.minX, c.maxX);
      const cz = clamp(z, c.minZ, c.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz > r2) continue;
      const top = topAt(c, cx, cz);
      if (top > maxY || top <= out.height) continue;
      out.height = top;
      out.collider = c;
      out.found = true;
    }
    if (out.found && out.collider.kind === RAMP) {
      slopeOf(out.collider, this._slope);
      out.slopeX = this._slope.x;
      out.slopeZ = this._slope.z;
    }
    return out.found;
  }

  // Lowest underside at or above minY over a circle footprint (Infinity if none).
  ceilingAt(x, z, r, minY) {
    let ceil = Infinity;
    const n = this.query(x - r, z - r, x + r, z + r);
    const r2 = r * r;
    for (let i = 0; i < n; i++) {
      const c = this.results[i];
      if (c.minY < minY || c.minY >= ceil) continue;
      const dx = x - clamp(x, c.minX, c.maxX);
      const dz = z - clamp(z, c.minZ, c.maxZ);
      if (dx * dx + dz * dz > r2) continue;
      ceil = c.minY;
    }
    return ceil;
  }

  // Does collider c block a body between stepY (feet + step allowance) and headY at (cx, cz)?
  _blocks(c, cx, cz, stepY, headY) {
    if (c.minY >= headY) return false;
    if (c.kind === BOX) return c.maxY > stepY;
    return topAt(c, cx, cz) > stepY;
  }

  // Pushes pos ({x, z}) out of every collider that blocks the body between stepY and headY.
  // Contacts (wall normals) go into this.contacts; returns how many.
  resolveCircle(pos, r, stepY, headY) {
    let count = 0;
    const r2 = r * r;
    for (let it = 0; it < C.resolveIterations; it++) {
      let moved = false;
      const n = this.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r);
      for (let i = 0; i < n; i++) {
        const c = this.results[i];
        if (c.minY >= headY) continue;
        if (c.kind === BOX && c.maxY <= stepY) continue;
        const cx = clamp(pos.x, c.minX, c.maxX);
        const cz = clamp(pos.z, c.minZ, c.maxZ);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        if (c.kind === RAMP && topAt(c, cx, cz) <= stepY) continue;
        let nx;
        let nz;
        let push;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          nx = dx / d;
          nz = dz / d;
          push = r - d;
        } else {
          // Centre inside the footprint: leave by the nearest side.
          let m = pos.x - c.minX;
          nx = -1;
          nz = 0;
          const right = c.maxX - pos.x;
          const back = pos.z - c.minZ;
          const front = c.maxZ - pos.z;
          if (right < m) { m = right; nx = 1; nz = 0; }
          if (back < m) { m = back; nx = 0; nz = -1; }
          if (front < m) { m = front; nx = 0; nz = 1; }
          push = m + r;
        }
        pos.x += nx * (push + 1e-4);
        pos.z += nz * (push + 1e-4);
        moved = true;
        if (count < this.contacts.length) {
          const k = this.contacts[count++];
          k.nx = nx;
          k.nz = nz;
          k.collider = c;
        }
      }
      if (!moved) break;
    }
    this.contactCount = count;
    return count;
  }

  // Nearest wall within `reach` of (x, z) that blocks the band [bandMinY, bandMaxY].
  // out: { found, nx, nz, dist, px, pz, collider }  (normal points away from the wall)
  nearestWall(x, z, reach, bandMinY, bandMaxY, out) {
    out.found = false;
    let best = reach;
    const n = this.query(x - reach, z - reach, x + reach, z + reach);
    for (let i = 0; i < n; i++) {
      const c = this.results[i];
      const cx = clamp(x, c.minX, c.maxX);
      const cz = clamp(z, c.minZ, c.maxZ);
      if (!this._blocks(c, cx, cz, bandMinY, bandMaxY)) continue;
      const dx = x - cx;
      const dz = z - cz;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > best || d < 1e-6) continue;
      best = d;
      out.found = true;
      out.nx = dx / d;
      out.nz = dz / d;
      out.dist = d;
      out.px = cx;
      out.pz = cz;
      out.collider = c;
    }
    return out.found;
  }

  // Slides a circle from (x, z) along a unit direction for up to dist and reports
  // the first collider that blocks the band. out: { found, dist, nx, nz, collider }
  sweepCircle(x, z, r, dirX, dirZ, dist, bandMinY, bandMaxY, out) {
    out.found = false;
    const steps = Math.max(1, Math.ceil(dist / 0.1));
    const r2 = r * r;
    for (let s = 1; s <= steps; s++) {
      const t = (dist * s) / steps;
      const px = x + dirX * t;
      const pz = z + dirZ * t;
      const n = this.query(px - r, pz - r, px + r, pz + r);
      for (let i = 0; i < n; i++) {
        const c = this.results[i];
        const cx = clamp(px, c.minX, c.maxX);
        const cz = clamp(pz, c.minZ, c.maxZ);
        const dx = px - cx;
        const dz = pz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        if (!this._blocks(c, cx, cz, bandMinY, bandMaxY)) continue;
        out.found = true;
        out.dist = t;
        out.collider = c;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          out.nx = dx / d;
          out.nz = dz / d;
        } else {
          out.nx = -dirX;
          out.nz = -dirZ;
        }
        return true;
      }
    }
    return false;
  }

  // True if anything solid overlaps the vertical column of a circle between minY and maxY.
  overlapsColumn(x, z, r, minY, maxY) {
    const n = this.query(x - r, z - r, x + r, z + r);
    const r2 = r * r;
    for (let i = 0; i < n; i++) {
      const c = this.results[i];
      if (c.minY >= maxY) continue;
      const cx = clamp(x, c.minX, c.maxX);
      const cz = clamp(z, c.minZ, c.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz >= r2) continue;
      if (topAt(c, cx, cz) <= minY) continue;
      return true;
    }
    return false;
  }

  // Casts a ray (unit direction). out: { distance, nx, ny, nz, collider }
  raycast(ox, oy, oz, dx, dy, dz, maxDist, out) {
    const ex = ox + dx * maxDist;
    const ez = oz + dz * maxDist;
    const n = this.query(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez));
    let best = maxDist;
    let found = false;
    for (let i = 0; i < n; i++) {
      const c = this.results[i];
      let tmin = 0;
      let tmax = best;
      let axis = -1;
      let sign = 0;
      let miss = false;
      for (let a = 0; a < 3 && !miss; a++) {
        const o = a === 0 ? ox : a === 1 ? oy : oz;
        const d = a === 0 ? dx : a === 1 ? dy : dz;
        const lo = a === 0 ? c.minX : a === 1 ? c.minY : c.minZ;
        const hi = a === 0 ? c.maxX : a === 1 ? c.maxY : c.maxZ;
        if (Math.abs(d) < 1e-9) {
          if (o < lo || o > hi) miss = true;
          continue;
        }
        let t1 = (lo - o) / d;
        let t2 = (hi - o) / d;
        let s = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          s = 1;
        }
        if (t1 > tmin) {
          tmin = t1;
          axis = a;
          sign = s;
        }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) miss = true;
      }
      if (miss) continue;
      // Starting inside a box: ignore it. Inside a ramp's bounds is fine if we're above the slope.
      if (axis === -1 && c.kind !== RAMP) continue;

      let t = tmin;
      let nx = axis === 0 ? sign : 0;
      let ny = axis === 1 ? sign : 0;
      let nz = axis === 2 ? sign : 0;

      if (c.kind === RAMP) {
        // Inside the wedge = below its sloped top. That's linear along the ray here.
        const f0 = topAt(c, ox + dx * tmin, oz + dz * tmin) - (oy + dy * tmin);
        if (axis === -1 && f0 >= 0) continue; // starts inside the wedge
        if (f0 < 0) {
          const f1 = topAt(c, ox + dx * tmax, oz + dz * tmax) - (oy + dy * tmax);
          if (f1 < 0) continue;
          t = tmin + ((tmax - tmin) * -f0) / (f1 - f0);
          slopeOf(c, this._slope);
          const len = Math.sqrt(this._slope.x * this._slope.x + 1 + this._slope.z * this._slope.z);
          nx = -this._slope.x / len;
          ny = 1 / len;
          nz = -this._slope.z / len;
        }
      }
      if (t < best) {
        best = t;
        found = true;
        out.nx = nx;
        out.ny = ny;
        out.nz = nz;
        out.collider = c;
      }
    }
    out.distance = best;
    return found;
  }

  // Water volume whose footprint contains (x, z), or null.
  waterAt(x, z) {
    for (let i = 0; i < this.water.length; i++) {
      const w = this.water[i];
      if (x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ) return w;
    }
    return null;
  }

  // Distance from (x, z) to the nearest water footprint (Infinity if none).
  distanceToWater(x, z) {
    let best = Infinity;
    for (let i = 0; i < this.water.length; i++) {
      const w = this.water[i];
      const dx = x - clamp(x, w.minX, w.maxX);
      const dz = z - clamp(z, w.minZ, w.maxZ);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < best) best = d;
    }
    return best;
  }
}

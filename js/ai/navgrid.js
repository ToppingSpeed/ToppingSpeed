// Topping Speed: the navigation grid (Phase 5).
// Thieves, cops and pedestrians path on a grid of 1 m cells built from the collision
// world when a map loads. Each cell keeps up to CONFIG.NAVGRID.maxLevels walkable
// layers ("nodes"): the street, a dumpster lid, fire-escape platforms, a roof. A node
// is walkable when nothing solid crowds its column (headroom, a body's radius) and
// nothing a step higher stands on it.
//
// Nodes connect implicitly to the nodes of the 8 neighbouring cells:
//   walk    up or down a step (diagonals only when both sides are clear)
//   vault   up 0.6 to 1.3 m (not bikes)
//   mantle  up 1.3 to 2.6 m (climbers)
//   drop    down, as far as the class allows
// plus explicit links: climbs (every ladder, drainpipe and fire-escape ladder in
// collision.climbables, bottom to top) and rooftop gap jumps (climbers). Thin walls
// (fences, railings) block the edges they cross instead of whole cells.
//
// Movement classes (NAV): STREET (Snatcher, Sprinter, cops, pedestrians), CLIMBER (the
// Rooftop Rat) and BIKE (the Bike Bandit). findPath() is A* with typed arrays, a
// binary heap and a bounded number of expansions; if the goal can't be reached it
// returns the way to the closest node it found. Nothing allocates per search.

import { CONFIG } from '../config.js';
import { BOX, topAt } from '../world/collision.js';

const G = CONFIG.NAVGRID;

export const NAV = Object.freeze({ STREET: 0, CLIMBER: 1, BIKE: 2 });
export const LINK = Object.freeze({ WALK: 0, VAULT: 1, MANTLE: 2, DROP: 3, CLIMB: 4, GAP: 5 });

// Node flags.
const BLOCK_E = 1;   // edge to +x blocked
const BLOCK_W = 2;   // edge to -x
const BLOCK_S = 4;   // edge to +z
const BLOCK_N = 8;   // edge to -z
export const NODE_PAVEMENT = 16;
export const NODE_ROOF = 32;

const SURF = 1;
const BLOCK = 2;
const ENTRIES_PER_CELL = 24;

// The 8 neighbours: dx, dz, the edge bit leaving this cell, the bit entering the other.
const DIRS = [
  [1, 0, BLOCK_E, BLOCK_W], [-1, 0, BLOCK_W, BLOCK_E], [0, 1, BLOCK_S, BLOCK_N], [0, -1, BLOCK_N, BLOCK_S],
  [1, 1, 0, 0], [1, -1, 0, 0], [-1, 1, 0, 0], [-1, -1, 0, 0],
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class NavGrid {
  // world: a CollisionWorld. bounds: { minX, maxX, minZ, maxZ } (m).
  constructor(world, bounds) {
    this.world = world;
    const m = G.margin;
    this.x0 = Math.floor(bounds.minX - m);
    this.z0 = Math.floor(bounds.minZ - m);
    this.w = Math.ceil(bounds.maxX + m) - this.x0;
    this.h = Math.ceil(bounds.maxZ + m) - this.z0;
    this.cells = this.w * this.h;
    this.nodeCount = 0;
    this.buildMs = 0;
    this.stats = { nodes: 0, climbLinks: 0, gapLinks: 0, roofNodes: 0 };
    this.build();
    this.allocSearch();
  }

  // ---------- Building ----------

  build() {
    const t0 = performance.now();
    const world = this.world;
    const T = G.tile;
    const tx = Math.ceil(this.w / T);
    const tz = Math.ceil(this.h / T);
    const r = G.bodyRadius;
    const thinW = G.thinWall;
    const x0 = this.x0;
    const z0 = this.z0;

    // 1. Colliders into build tiles (by their footprint grown by the body radius).
    const tiles = new Array(tx * tz);
    const thins = new Array(tx * tz);
    for (let i = 0; i < tiles.length; i++) {
      tiles[i] = [];
      thins[i] = [];
    }
    const cols = world.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.dead) continue;
      const thin = c.maxX - c.minX < thinW || c.maxZ - c.minZ < thinW;
      const ax = clamp(Math.floor((c.minX - r - 1 - x0) / T), 0, tx - 1);
      const bx = clamp(Math.floor((c.maxX + r + 1 - x0) / T), 0, tx - 1);
      const az = clamp(Math.floor((c.minZ - r - 1 - z0) / T), 0, tz - 1);
      const bz = clamp(Math.floor((c.maxZ + r + 1 - z0) / T), 0, tz - 1);
      for (let a = ax; a <= bx; a++) {
        for (let b = az; b <= bz; b++) (thin ? thins : tiles)[b * tx + a].push(c);
      }
    }

    // 2. Per tile: surfaces and blockers per cell, then the walkable levels.
    this.cellFirst = new Int32Array(this.cells);
    this.cellCount = new Uint8Array(this.cells);
    const nodeY = [];
    const nodeCell = [];
    const nodeFlags = [];
    const E = ENTRIES_PER_CELL;
    const eY0 = new Float32Array(T * T * E);
    const eY1 = new Float32Array(T * T * E);
    const eF = new Uint8Array(T * T * E);
    const eTag = new Uint8Array(T * T * E);    // 1 = pavement
    const eN = new Uint8Array(T * T);
    const levels = new Float32Array(16);
    const levelTag = new Uint8Array(16);
    const clearH = G.clearHeight;
    const stepH = G.stepHeight;
    const water = world.water;

    for (let tj = 0; tj < tz; tj++) {
      for (let ti = 0; ti < tx; ti++) {
        const list = tiles[tj * tx + ti];
        const cx0 = ti * T;
        const cz0 = tj * T;
        const cx1 = Math.min(this.w, cx0 + T);
        const cz1 = Math.min(this.h, cz0 + T);
        eN.fill(0);
        for (let k = 0; k < list.length; k++) {
          const c = list[k];
          const ia = Math.max(cx0, Math.ceil(c.minX - r - x0 - 0.5));
          const ib = Math.min(cx1 - 1, Math.floor(c.maxX + r - x0 - 0.5));
          const ja = Math.max(cz0, Math.ceil(c.minZ - r - z0 - 0.5));
          const jb = Math.min(cz1 - 1, Math.floor(c.maxZ + r - z0 - 0.5));
          if (ia > ib || ja > jb) continue;
          const isBox = c.kind === BOX;
          let surfOk = !c.bounce;
          if (!isBox) {
            // Ramps steeper than 45° aren't walked.
            const run = c.rise < 2 ? c.maxX - c.minX : c.maxZ - c.minZ;
            if ((c.maxY - c.lowY) > run) surfOk = false;
          }
          const pave = c.tag === 'pavement' ? 1 : 0;
          for (let i = ia; i <= ib; i++) {
            const cx = x0 + i + 0.5;
            for (let j = ja; j <= jb; j++) {
              const cz = z0 + j + 0.5;
              const px = clamp(cx, c.minX, c.maxX);
              const pz = clamp(cz, c.minZ, c.maxZ);
              const dx = cx - px;
              const dz = cz - pz;
              const inside = dx === 0 && dz === 0;
              if (!inside && dx * dx + dz * dz > r * r) continue;
              const li = (j - cz0) * T + (i - cx0);
              const n = eN[li];
              if (n >= E) continue;
              const q = li * E + n;
              eY0[q] = c.minY;
              eY1[q] = isBox ? c.maxY : topAt(c, px, pz);
              eF[q] = inside && surfOk ? SURF | BLOCK : BLOCK;
              eTag[q] = pave;
              eN[li] = n + 1;
            }
          }
        }
        // Levels.
        for (let j = cz0; j < cz1; j++) {
          for (let i = cx0; i < cx1; i++) {
            const li = (j - cz0) * T + (i - cx0);
            const n = eN[li];
            const cell = j * this.w + i;
            this.cellFirst[cell] = nodeY.length;
            if (n === 0) continue;
            const base = li * E;
            let lc = 0;
            for (let a = 0; a < n; a++) {
              if (!(eF[base + a] & SURF)) continue;
              const s = eY1[base + a];
              // Something standing a step or less above it covers it (kerbs over the ground).
              let ok = true;
              for (let b = 0; b < n && ok; b++) {
                if (b === a) continue;
                const y0 = eY0[base + b];
                const y1 = eY1[base + b];
                if ((eF[base + b] & SURF) && y1 > s && y1 <= s + stepH) ok = false;
                else if ((eF[base + b] & BLOCK) && y0 < s + clearH && y1 > s + stepH) ok = false;
              }
              if (!ok) continue;
              // Under water: not walkable.
              if (water.length) {
                const wx = x0 + i + 0.5;
                const wz = z0 + j + 0.5;
                for (let w = 0; w < water.length; w++) {
                  const v = water[w];
                  if (wx >= v.minX && wx <= v.maxX && wz >= v.minZ && wz <= v.maxZ && s < v.surfaceY - 0.05) ok = false;
                }
                if (!ok) continue;
              }
              // Insert sorted, merging near-equal heights.
              let dup = false;
              for (let b = 0; b < lc; b++) if (Math.abs(levels[b] - s) < 0.05) { dup = true; break; }
              if (dup || lc >= levels.length) continue;
              let p = lc++;
              while (p > 0 && levels[p - 1] > s) {
                levels[p] = levels[p - 1];
                levelTag[p] = levelTag[p - 1];
                p--;
              }
              levels[p] = s;
              levelTag[p] = eTag[base + a];
            }
            const keep = Math.min(lc, G.maxLevels);
            for (let b = 0; b < keep; b++) {
              nodeY.push(levels[b]);
              nodeCell.push(cell);
              nodeFlags.push((levelTag[b] ? NODE_PAVEMENT : 0) | (levels[b] > G.gapRoofMin ? NODE_ROOF : 0));
            }
            this.cellCount[cell] = keep;
          }
        }
      }
    }
    const nn = nodeY.length;
    this.nodeCount = nn;
    this.nodeY = Float32Array.from(nodeY);
    this.nodeCell = Int32Array.from(nodeCell);
    this.nodeFlags = Uint8Array.from(nodeFlags);

    // 3. Thin walls block the edges they cross.
    for (let tj = 0; tj < tz; tj++) {
      for (let ti = 0; ti < tx; ti++) {
        const list = thins[tj * tx + ti];
        if (!list.length) continue;
        const cx0 = ti * T;
        const cz0 = tj * T;
        const cx1 = Math.min(this.w, cx0 + T);
        const cz1 = Math.min(this.h, cz0 + T);
        for (let k = 0; k < list.length; k++) {
          const c = list[k];
          // Edges to +x: centres z inside the wall's z range, x span overlapping it.
          let ia = Math.max(cx0, Math.ceil(c.minX - x0 - 1.5));
          let ib = Math.min(cx1 - 1, Math.floor(c.maxX - x0 - 0.5), this.w - 2);
          let ja = Math.max(cz0, Math.ceil(c.minZ - z0 - 0.5));
          let jb = Math.min(cz1 - 1, Math.floor(c.maxZ - z0 - 0.5));
          for (let i = ia; i <= ib; i++) {
            for (let j = ja; j <= jb; j++) {
              this.blockEdge(c, j * this.w + i, j * this.w + i + 1, BLOCK_E, BLOCK_W);
            }
          }
          // Edges to +z.
          ia = Math.max(cx0, Math.ceil(c.minX - x0 - 0.5));
          ib = Math.min(cx1 - 1, Math.floor(c.maxX - x0 - 0.5));
          ja = Math.max(cz0, Math.ceil(c.minZ - z0 - 1.5));
          jb = Math.min(cz1 - 1, Math.floor(c.maxZ - z0 - 0.5), this.h - 2);
          for (let i = ia; i <= ib; i++) {
            for (let j = ja; j <= jb; j++) {
              this.blockEdge(c, j * this.w + i, (j + 1) * this.w + i, BLOCK_S, BLOCK_N);
            }
          }
        }
      }
    }

    // 4. Explicit links: climbs and rooftop gap jumps.
    const links = [];
    this.addClimbLinks(links);
    this.addGapLinks(links);
    links.sort((a, b) => a.from - b.from);
    this.linkStart = new Int32Array(nn + 1);
    this.linkTo = new Int32Array(links.length);
    this.linkType = new Uint8Array(links.length);
    this.linkCost = new Float32Array(links.length);
    this.linkData = new Int32Array(links.length);   // climbable id
    let li = 0;
    for (let n = 0; n <= nn; n++) {
      while (li < links.length && links[li].from < n) li++;
      this.linkStart[n] = li;
    }
    for (let i = 0; i < links.length; i++) {
      this.linkTo[i] = links[i].to;
      this.linkType[i] = links[i].type;
      this.linkCost[i] = links[i].cost;
      this.linkData[i] = links[i].data;
    }
    let roofs = 0;
    for (let n = 0; n < nn; n++) if (this.nodeFlags[n] & NODE_ROOF) roofs++;
    this.stats.nodes = nn;
    this.stats.roofNodes = roofs;
    this.buildMs = performance.now() - t0;
  }

  blockEdge(c, cellA, cellB, bitA, bitB) {
    const clearH = G.clearHeight;
    const stepH = G.stepHeight;
    const fa = this.cellFirst[cellA];
    for (let k = 0; k < this.cellCount[cellA]; k++) {
      const y = this.nodeY[fa + k];
      if (c.minY < y + clearH && c.maxY > y + stepH) this.nodeFlags[fa + k] |= bitA;
    }
    const fb = this.cellFirst[cellB];
    for (let k = 0; k < this.cellCount[cellB]; k++) {
      const y = this.nodeY[fb + k];
      if (c.minY < y + clearH && c.maxY > y + stepH) this.nodeFlags[fb + k] |= bitB;
    }
  }

  // Every ladder and drainpipe: its bottom cell (in front of it) to its top cell
  // (over the ledge it pulls up onto). Climbs both ways.
  addClimbLinks(links) {
    const cl = this.world.climbables;
    for (let i = 0; i < cl.length; i++) {
      const c = cl[i];
      if (c.topY === null || c.topY === undefined) continue;
      let bottom = -1;
      for (const out of [G.climbOut, 0.5, 1.4]) {
        bottom = this.nodeNear(c.x + c.nx * out, c.minY, c.z + c.nz * out, 0.9, 0);
        if (bottom >= 0) break;
      }
      let top = -1;
      for (const back of [G.climbOut, 0.5, 1.4, 1.9]) {
        top = this.nodeNear(c.x - c.nx * back, c.topY, c.z - c.nz * back, 1.0, 0);
        if (top >= 0) break;
      }
      if (bottom < 0 || top < 0 || bottom === top) continue;
      const h = Math.abs(this.nodeY[top] - this.nodeY[bottom]);
      const cost = 2 + h * G.cost.climbPerMetre;
      links.push({ from: bottom, to: top, type: LINK.CLIMB, cost, data: c.id });
      links.push({ from: top, to: bottom, type: LINK.CLIMB, cost, data: c.id });
      this.stats.climbLinks++;
    }
  }

  // Climbers jump straight across alleys from roof edges: 2 to 6 cells of real gap
  // (nothing near roof height in between) to a roof a little higher or lower.
  addGapLinks(links) {
    const w = this.w;
    const nn = this.nodeCount;
    for (let n = 0; n < nn; n++) {
      if (!(this.nodeFlags[n] & NODE_ROOF)) continue;
      const y = this.nodeY[n];
      const cell = this.nodeCell[n];
      const ix = cell % w;
      const iz = (cell - ix) / w;
      for (let d = 0; d < 4; d++) {
        const dx = DIRS[d][0];
        const dz = DIRS[d][1];
        // Only from an edge: the next cell has nothing near this height.
        if (this.levelBetween(ix + dx, iz + dz, y - 2, y + 0.7) >= 0) continue;
        for (let k = G.gapMin; k <= G.gapMax; k++) {
          const jx = ix + dx * k;
          const jz = iz + dz * k;
          if (jx < 0 || jz < 0 || jx >= w || jz >= this.h) break;
          const t = this.levelBetween(jx, jz, y - G.gapFall, y + G.gapRise);
          if (t >= 0) {
            // Everything between is a real drop.
            let clear = true;
            for (let m = 1; m < k && clear; m++) {
              if (this.levelBetween(ix + dx * m, iz + dz * m, y - 2.5, y + 2) >= 0) clear = false;
            }
            if (clear) {
              links.push({ from: n, to: t, type: LINK.GAP, cost: k + G.cost.gap, data: k });
              this.stats.gapLinks++;
            }
            break;
          }
          // Something tall in the way (a higher building): no jump this way.
          if (this.levelBetween(jx, jz, y + G.gapRise, y + 50) >= 0) break;
        }
      }
    }
  }

  // The node in a cell whose height is in [lo, hi] (the highest), or -1.
  levelBetween(ix, iz, lo, hi) {
    if (ix < 0 || iz < 0 || ix >= this.w || iz >= this.h) return -1;
    const cell = iz * this.w + ix;
    const f = this.cellFirst[cell];
    for (let k = this.cellCount[cell] - 1; k >= 0; k--) {
      const y = this.nodeY[f + k];
      if (y >= lo && y <= hi) return f + k;
    }
    return -1;
  }

  // ---------- Lookups ----------

  cellOf(x, z) {
    const ix = Math.floor(x - this.x0);
    const iz = Math.floor(z - this.z0);
    if (ix < 0 || iz < 0 || ix >= this.w || iz >= this.h) return -1;
    return iz * this.w + ix;
  }

  // The node in this cell closest to height y (within maxDy), or -1.
  nodeInCell(cell, y, maxDy) {
    if (cell < 0) return -1;
    const f = this.cellFirst[cell];
    let best = -1;
    let bestD = Infinity;
    for (let k = 0; k < this.cellCount[cell]; k++) {
      // Prefer the floor under the feet: being above it a little is better than below.
      const dy = this.nodeY[f + k] - y;
      if (dy > maxDy || dy < -maxDy) continue;
      const d = dy > 0 ? dy * 1.5 : -dy;
      if (d < bestD) {
        bestD = d;
        best = f + k;
      }
    }
    return best;
  }

  // The node for a body at (x, y, z): its own cell, or the nearest cell around it
  // (within `ring` cells) at about the same height. -1 if none.
  nodeNear(x, y, z, maxDy, ring) {
    const cell = this.cellOf(x, z);
    let n = this.nodeInCell(cell, y, maxDy);
    if (n >= 0 || !ring) return n;
    const ix = Math.floor(x - this.x0);
    const iz = Math.floor(z - this.z0);
    let best = -1;
    let bestD = Infinity;
    for (let rr = 1; rr <= ring; rr++) {
      for (let a = -rr; a <= rr; a++) {
        for (let b = -rr; b <= rr; b++) {
          if (Math.abs(a) !== rr && Math.abs(b) !== rr) continue;
          const jx = ix + a;
          const jz = iz + b;
          if (jx < 0 || jz < 0 || jx >= this.w || jz >= this.h) continue;
          n = this.nodeInCell(jz * this.w + jx, y, maxDy);
          if (n < 0) continue;
          const cx = this.x0 + jx + 0.5 - x;
          const cz = this.z0 + jz + 0.5 - z;
          const dy = this.nodeY[n] - y;
          const d = cx * cx + cz * cz + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = n;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  // The nearest street-level node (under 1.2 m up) within `ring` cells of (x, z).
  groundNodeNear(x, z, ring) {
    return this.nodeNear(x, 0.1, z, 1.1, ring);
  }

  nodeX(n) {
    return this.x0 + (this.nodeCell[n] % this.w) + 0.5;
  }

  nodeZ(n) {
    return this.z0 + Math.floor(this.nodeCell[n] / this.w) + 0.5;
  }

  isRoof(n) {
    return (this.nodeFlags[n] & NODE_ROOF) !== 0;
  }

  // ---------- Neighbours ----------

  // Calls visit(to, linkType, cost, data) for every move out of node a for a class.
  // (Used by A*; written out there for speed, kept here for tests and debugging.)
  forEachMove(a, cls, visit) {
    this._expand(a, cls, visit);
  }

  _expand(a, cls, visit) {
    const w = this.w;
    const cell = this.nodeCell[a];
    const ix = cell % w;
    const iz = (cell - ix) / w;
    const y = this.nodeY[a];
    const fa = this.nodeFlags[a];
    const stepH = G.stepHeight;
    const drop = cls === NAV.CLIMBER ? G.drop.climber : cls === NAV.BIKE ? G.drop.bike : G.drop.street;
    for (let d = 0; d < 8; d++) {
      const dx = DIRS[d][0];
      const dz = DIRS[d][1];
      const jx = ix + dx;
      const jz = iz + dz;
      if (jx < 0 || jz < 0 || jx >= w || jz >= this.h) continue;
      const nc = jz * w + jx;
      const cnt = this.cellCount[nc];
      if (!cnt) continue;
      const diag = d >= 4;
      if (!diag && (fa & DIRS[d][2])) continue;
      if (diag) {
        // No corner cutting: both orthogonal steps must be open at this height.
        const ox = this.nodeInCell(iz * w + jx, y, stepH);
        const oz = this.nodeInCell(jz * w + ix, y, stepH);
        if (ox < 0 || oz < 0) continue;
        const bx = dx > 0 ? BLOCK_E : BLOCK_W;
        const bz = dz > 0 ? BLOCK_S : BLOCK_N;
        if ((fa & bx) || (fa & bz) || (this.nodeFlags[ox] & bz) || (this.nodeFlags[oz] & bx)) continue;
      }
      const f = this.cellFirst[nc];
      for (let k = 0; k < cnt; k++) {
        const b = f + k;
        if (!diag && (this.nodeFlags[b] & DIRS[d][3])) continue;
        const dy = this.nodeY[b] - y;
        if (dy <= stepH && dy >= -stepH) {
          let c = diag ? G.cost.diag : 1;
          if (cls === NAV.BIKE && (this.nodeFlags[b] & NODE_PAVEMENT)) c += G.cost.bikePavement;
          visit(b, LINK.WALK, c, 0);
        } else if (diag) {
          continue;
        } else if (dy > stepH) {
          if (cls === NAV.BIKE) continue;
          if (dy <= G.vaultMax) visit(b, LINK.VAULT, 1 + G.cost.vault, 0);
          else if (cls === NAV.CLIMBER && dy <= G.mantleMax) visit(b, LINK.MANTLE, 1 + G.cost.mantle, 0);
        } else if (-dy <= drop) {
          visit(b, LINK.DROP, 1 + G.cost.drop, 0);
        }
      }
    }
    if (cls !== NAV.CLIMBER) return;
    for (let i = this.linkStart[a]; i < this.linkStart[a + 1]; i++) {
      visit(this.linkTo[i], this.linkType[i], this.linkCost[i], this.linkData[i]);
    }
  }

  // ---------- A* ----------

  allocSearch() {
    const n = this.nodeCount;
    this.sG = new Float32Array(n);
    this.sParent = new Int32Array(n);
    this.sVia = new Uint8Array(n);
    this.sData = new Int32Array(n);
    this.sStamp = new Uint32Array(n);
    this.sClosed = new Uint32Array(n);
    this.stamp = 0;
    const cap = Math.max(1024, G.maxExpansions * 4);
    this.heapNode = new Int32Array(cap);
    this.heapF = new Float32Array(cap);
    this.heapSize = 0;
    this.lastExpansions = 0;
    this.searches = 0;
    this.budget = G.searchesPerStep;   // path searches left this step (the AI manager refills it)
    this._visit = (b, type, cost, data) => this._relax(b, type, cost, data);
  }

  _push(node, f) {
    if (this.heapSize >= this.heapNode.length) return;
    let i = this.heapSize++;
    const hn = this.heapNode;
    const hf = this.heapF;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hf[p] <= f) break;
      hn[i] = hn[p];
      hf[i] = hf[p];
      i = p;
    }
    hn[i] = node;
    hf[i] = f;
  }

  _pop() {
    const hn = this.heapNode;
    const hf = this.heapF;
    const top = hn[0];
    const n = --this.heapSize;
    if (n > 0) {
      const ln = hn[n];
      const lf = hf[n];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && hf[c + 1] < hf[c]) c++;
        if (hf[c] >= lf) break;
        hn[i] = hn[c];
        hf[i] = hf[c];
        i = c;
      }
      hn[i] = ln;
      hf[i] = lf;
    }
    return top;
  }

  _h(n) {
    const w = this.w;
    const c = this.nodeCell[n];
    const dx = Math.abs((c % w) - this._gx);
    const dz = Math.abs(Math.floor(c / w) - this._gz);
    return dx > dz ? dx + 0.4142 * dz : dz + 0.4142 * dx;
  }

  _relax(b, type, cost, data) {
    const st = this.stamp;
    if (this.sClosed[b] === st) return;
    const g = this._curG + cost;
    if (this.sStamp[b] === st && this.sG[b] <= g) return;
    this.sStamp[b] = st;
    this.sG[b] = g;
    this.sParent[b] = this._cur;
    this.sVia[b] = type;
    this.sData[b] = data;
    this._push(b, g + this._h(b));
  }

  // A* from node `start` to node `goal` for a movement class. Writes the nodes (start
  // first) into path.nodes, how each was reached into path.links (LINK) and its link
  // data into path.data; returns the count (0 if start or goal is -1). path.reached
  // says whether the goal itself was reached (otherwise it's the closest node found).
  findPath(start, goal, cls, path) {
    path.count = 0;
    path.reached = false;
    if (start < 0 || goal < 0) return 0;
    this.searches++;
    const st = ++this.stamp;
    if (st === 0xffffffff) {
      this.sStamp.fill(0);
      this.sClosed.fill(0);
      this.stamp = 1;
    }
    const w = this.w;
    const gc = this.nodeCell[goal];
    this._gx = gc % w;
    this._gz = Math.floor(gc / w);
    this.heapSize = 0;
    this.sStamp[start] = this.stamp;
    this.sG[start] = 0;
    this.sParent[start] = -1;
    this.sVia[start] = LINK.WALK;
    this.sData[start] = 0;
    this._push(start, this._h(start));
    let best = start;
    let bestH = this._h(start) + Math.abs(this.nodeY[start] - this.nodeY[goal]) * 0.5;
    let expansions = 0;
    const max = G.maxExpansions;
    while (this.heapSize > 0 && expansions < max) {
      const a = this._pop();
      if (this.sClosed[a] === this.stamp) continue;
      this.sClosed[a] = this.stamp;
      expansions++;
      if (a === goal) {
        best = a;
        path.reached = true;
        break;
      }
      const h = this._h(a) + Math.abs(this.nodeY[a] - this.nodeY[goal]) * 0.5;
      if (h < bestH) {
        bestH = h;
        best = a;
      }
      this._cur = a;
      this._curG = this.sG[a];
      this._expand(a, cls, this._visit);
    }
    this.lastExpansions = expansions;
    // Walk back from the best node.
    let count = 0;
    for (let n = best; n >= 0; n = this.sParent[n]) count++;
    if (count > path.nodes.length) {
      // Too long for the buffer: keep the start of the route.
      let skip = count - path.nodes.length;
      let n = best;
      while (skip-- > 0) n = this.sParent[n];
      best = n;
      count = path.nodes.length;
      path.reached = false;
    }
    let i = count;
    for (let n = best; n >= 0; n = this.sParent[n]) {
      i--;
      path.nodes[i] = n;
      path.links[i] = this.sVia[n];
      path.data[i] = this.sData[n];
    }
    path.count = count;
    return count;
  }

  // Can a walker go straight from node a to node b without leaving the street level
  // it's on (steps only, no blocked edges)? Used to cut corners off paths.
  straightWalk(a, b) {
    const w = this.w;
    const ca = this.nodeCell[a];
    const cb = this.nodeCell[b];
    const ax = (ca % w) + 0.5;
    const az = Math.floor(ca / w) + 0.5;
    const bx = (cb % w) + 0.5;
    const bz = Math.floor(cb / w) + 0.5;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len < 0.01) return true;
    const steps = Math.ceil(len / 0.4);
    let cur = a;
    let curCell = ca;
    let y = this.nodeY[a];
    const stepH = G.stepHeight;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      // Sample with the body's width on both sides of the line.
      for (let side = -1; side <= 1; side++) {
        const ox = (-dz / len) * side * 0.3;
        const oz = (dx / len) * side * 0.3;
        const ix = Math.floor(ax + dx * t + ox);
        const iz = Math.floor(az + dz * t + oz);
        if (ix < 0 || iz < 0 || ix >= w || iz >= this.h) return false;
        const c = iz * w + ix;
        const n = this.nodeInCell(c, y, stepH);
        if (n < 0) return false;
        if (side === 0 && c !== curCell) {
          // Crossing into a neighbour: no wall on the edge.
          const px = curCell % w;
          const pz = Math.floor(curCell / w);
          if (ix !== px && iz !== pz) {
            if (this.nodeInCell(pz * w + ix, y, stepH) < 0 || this.nodeInCell(iz * w + px, y, stepH) < 0) return false;
          } else if (ix > px) {
            if ((this.nodeFlags[cur] & BLOCK_E) || (this.nodeFlags[n] & BLOCK_W)) return false;
          } else if (ix < px) {
            if ((this.nodeFlags[cur] & BLOCK_W) || (this.nodeFlags[n] & BLOCK_E)) return false;
          } else if (iz > pz) {
            if ((this.nodeFlags[cur] & BLOCK_S) || (this.nodeFlags[n] & BLOCK_N)) return false;
          } else if (iz < pz) {
            if ((this.nodeFlags[cur] & BLOCK_N) || (this.nodeFlags[n] & BLOCK_S)) return false;
          }
          cur = n;
          curCell = c;
          y = this.nodeY[n];
        }
      }
    }
    return curCell === cb && Math.abs(this.nodeY[b] - y) <= stepH;
  }

  // A random node with the given flags (0 = any) within [rMin, rMax] of (x, z), under
  // maxY, or -1. rand: a function returning [0, 1).
  randomNodeAround(x, z, rMin, rMax, maxY, rand, tries) {
    for (let t = 0; t < (tries || 24); t++) {
      const a = rand() * Math.PI * 2;
      const d = rMin + rand() * (rMax - rMin);
      const cell = this.cellOf(x + Math.sin(a) * d, z - Math.cos(a) * d);
      if (cell < 0 || !this.cellCount[cell]) continue;
      const n = this.cellFirst[cell];
      if (this.nodeY[n] > maxY) continue;
      return n;
    }
    return -1;
  }
}

// A path buffer for findPath().
export function makePath(max) {
  return { nodes: new Int32Array(max), links: new Uint8Array(max), data: new Int32Array(max), count: 0, reached: false };
}

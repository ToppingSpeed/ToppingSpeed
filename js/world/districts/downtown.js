// Topping Speed: Downtown Alleys (x -320..-40, z -320..-40).
// A 7 x 7 grid of 40 m blocks: 4-6 storey brick buildings split by 4 m alleys and
// narrow wall-kick chimneys, raised pavements, shops with bouncy awnings, fire
// escapes, drainpipes, AC units to climb, dumpsters, chain-link fences and water
// towers. Landmarks: the Night Owl Diner (neon), the subway entrance, the graffiti
// wall. 15 delivery doors: 10 street doors and 5 upstairs windows on fire escapes.
// Block layouts and heights come from the city's seeded generator.

import * as THREE from '../../../lib/three.module.js';
import { CONFIG } from '../../config.js';
import { faceOf, fx, fz, shade, faceBounds } from '../citykit.js';

const CC = CONFIG.CITY;
const COL = CC.colours;
const D = CC.downtown;
const OB = CONFIG.OBJECTS;
const K = CC.kerb;

// Street centres and the block slabs between them (kerb to kerb).
const STREETS = [-280, -240, -200, -160, -120, -80, -40];
const SLABS = [[-320, -284], [-276, -244], [-236, -204], [-196, -164], [-156, -124], [-116, -84], [-76, -44]];
const NS_NAMES = ['Anchovy Street', 'Calzone Street', 'Garlic Street', 'Olive Street', 'Provolone Street', 'Rocket Street', 'Mozzarella Way'];
const EW_NAMES = ['Fennel Street', 'Caper Street', 'Ricotta Row', 'Salami Street', 'Truffle Street', 'Chilli Street', 'Pepperoni Parkway'];
const SHOPS = ['BAKERY', 'COMICS', 'HARDWARE', 'FLOWERS', 'BARBER', 'RECORDS', 'NOODLES', 'GROCER'];

// Building styles and how often each turns up.
const STYLES = [['tenement', 4], ['terrace', 3], ['stepped', 2], ['warehouse', 1.4], ['office', 2], ['shop', 1.6]];
const PALETTE = {
  brick: D.colours,
  painted: [0xe9c46a, 0xf4a261, 0x8fb8de, 0xa8dadc, 0xcdb4db, 0xb5e48c, 0xffd6a5, 0xf1faee, 0xe5989b],
  concrete: [0xd8d3c8, 0xbfc5cc, 0xa3b1bf, 0xe0c9a6, 0xc9d6df, 0x9aa5b1],
  metal: [0x8d99ae, 0x6c7a89, 0xa3a59b, 0x7d8597, 0x5f7470],
};

// Street names for a building face, by the side it faces (null at the city wall).
function streetFor(f, slab) {
  if (f.side === 'n') return slab.j > 0 ? EW_NAMES[slab.j - 1] : null;
  if (f.side === 's') return EW_NAMES[slab.j];
  if (f.side === 'w') return slab.i > 0 ? NS_NAMES[slab.i - 1] : null;
  return NS_NAMES[slab.i];
}

// Splits a block's inside (r) into building rectangles. Returns { rects, fences, kind }.
function layoutBlock(r, kind, R) {
  const a = D.alley;
  const w = r.x1 - r.x0;
  const h = r.z1 - r.z0;
  const jit = () => (R() - 0.5) * 4;
  const rects = [];
  const fences = [];
  if (kind === 'quad') {
    const mx = r.x0 + w / 2 + jit();
    const mz = r.z0 + h / 2 + jit();
    rects.push({ x0: r.x0, z0: r.z0, x1: mx - a / 2, z1: mz - a / 2 });
    rects.push({ x0: mx + a / 2, z0: r.z0, x1: r.x1, z1: mz - a / 2 });
    rects.push({ x0: r.x0, z0: mz + a / 2, x1: mx - a / 2, z1: r.z1 });
    rects.push({ x0: mx + a / 2, z0: mz + a / 2, x1: r.x1, z1: r.z1 });
    if (R() < 0.4) fences.push([mx - a / 2, r.z0 + 0.5, mx + a / 2, r.z0 + 0.5]);
  } else if (kind === 'pairNS') {
    const mx = r.x0 + w / 2 + jit();
    rects.push({ x0: r.x0, z0: r.z0, x1: mx - a / 2, z1: r.z1 });
    rects.push({ x0: mx + a / 2, z0: r.z0, x1: r.x1, z1: r.z1 });
    if (R() < 0.5) fences.push([mx - a / 2, r.z0 + h * 0.5, mx + a / 2, r.z0 + h * 0.5]);
  } else if (kind === 'pairEW') {
    const mz = r.z0 + h / 2 + jit();
    rects.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: mz - a / 2 });
    rects.push({ x0: r.x0, z0: mz + a / 2, x1: r.x1, z1: r.z1 });
    if (R() < 0.5) fences.push([r.x0 + w * 0.5, mz - a / 2, r.x0 + w * 0.5, mz + a / 2]);
  } else if (kind === 'trio') {
    // A big building, an alley, then two smaller ones split by a wall-kick chimney.
    const mx = r.x0 + w * 0.55 + jit() * 0.5;
    const mz = r.z0 + h / 2 + jit() * 0.5;
    const c = D.chimney;
    rects.push({ x0: r.x0, z0: r.z0, x1: mx - a / 2, z1: r.z1 });
    rects.push({ x0: mx + a / 2, z0: r.z0, x1: r.x1, z1: mz - c / 2 });
    rects.push({ x0: mx + a / 2, z0: mz + c / 2, x1: r.x1, z1: r.z1 });
  } else if (kind === 'chimney') {
    const mx = r.x0 + w / 2 + jit() * 0.5;
    const c = D.chimney;
    rects.push({ x0: r.x0, z0: r.z0, x1: mx - c / 2, z1: r.z1 });
    rects.push({ x0: mx + c / 2, z0: r.z0, x1: r.x1, z1: r.z1 });
  } else {
    // courtyard: north and south strips, a west wing, a yard open to the east street
    const n = 9 + R() * 2;
    const s = 8 + R() * 2;
    rects.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z0 + n });
    rects.push({ x0: r.x0, z0: r.z1 - s, x1: r.x1, z1: r.z1 });
    rects.push({ x0: r.x0, z0: r.z0 + n + a, x1: r.x0 + w * 0.4, z1: r.z1 - s - a });
  }
  return { rects, fences, kind };
}

// How a face meets the world: 'street', 'party' (another building right against it),
// 'chimney' (a narrow gap), or 'alley'.
function classify(f, bld, others, inner) {
  const atEdge = (f.side === 'n' && bld.z0 <= inner.z0 + 0.01) || (f.side === 's' && bld.z1 >= inner.z1 - 0.01) ||
    (f.side === 'w' && bld.x0 <= inner.x0 + 0.01) || (f.side === 'e' && bld.x1 >= inner.x1 - 0.01);
  if (atEdge) return 'street';
  let gap = Infinity;
  for (const o of others) {
    if (o === bld) continue;
    if (f.axis === 'z') {
      if (o.x1 <= f.u0 + 0.5 || o.x0 >= f.u1 - 0.5) continue;
      const g = f.nz < 0 ? bld.z0 - o.z1 : o.z0 - bld.z1;
      if (g >= -0.01 && g < gap) gap = g;
    } else {
      if (o.z1 <= f.u0 + 0.5 || o.z0 >= f.u1 - 0.5) continue;
      const g = f.nx < 0 ? bld.x0 - o.x1 : o.x0 - bld.x1;
      if (g >= -0.01 && g < gap) gap = g;
    }
  }
  if (gap < 0.5) return 'party';
  if (gap < 3.5) return 'chimney';
  return 'alley';
}

// Landing heights for a fire escape on a building.
function escapeFloors(bld) {
  const out = [];
  for (let y = bld.y0 + D.groundFloor; y <= bld.roofY - 1.6; y += D.storey) out.push(y);
  return out;
}

export function buildDowntown(kit) {
  const b = kit.b;
  const R = kit.rand;

  // ---------- Streets ----------
  for (let i = 0; i < STREETS.length; i++) {
    const c = STREETS[i];
    // North-south (Mozzarella Way at x = -40 carries on south through the Neighbourhoods).
    kit.road(c - 4, -320, c + 4, -44);
    if (i < STREETS.length - 1) {
      // East-west, from the city wall to Mozzarella Way.
      kit.road(-320, c - 4, -36, c + 4);
    }
  }
  // Centre lines between the junctions (clear of the crossings).
  for (let i = 0; i < SLABS.length; i++) {
    const [a0, a1] = SLABS[i];
    for (const c of STREETS) {
      kit.centreLine(c, a0 + (i === 0 ? 0 : 3.6), c, a1 - 3.6);
      if (c !== -40) kit.centreLine(a0 + (i === 0 ? 0 : 3.6), c, a1 - 3.6, c);
    }
  }
  for (const cx of STREETS) for (const cz of STREETS) {
    if (cz === -40) continue;
    kit.crossing(cx, cz - 5.2, false, 8);
    kit.crossing(cx - 5.2, cz, true, 8);
  }

  // ---------- Blocks: slabs and building layouts ----------
  const kinds = ['quad', 'quad', 'quad', 'pairNS', 'pairNS', 'pairEW', 'pairEW', 'trio', 'trio', 'courtyard', 'chimney'];
  const blocks = [];
  for (let i = 0; i < SLABS.length; i++) {
    for (let j = 0; j < SLABS.length; j++) {
      const [sx0, sx1] = SLABS[i];
      const [sz0, sz1] = SLABS[j];
      kit.slab(sx0, sz0, sx1, sz1, K, COL.sidewalk);
      const inner = { x0: sx0 + 2, z0: sz0 + 2, x1: sx1 - 2, z1: sz1 - 2 };
      const slab = { i, j, x0: sx0, z0: sz0, x1: sx1, z1: sz1 };
      let special = null;
      if (i === 5 && j === 5) special = 'diner';
      else if (i === 3 && j === 3) special = 'subway';
      else if (i === 1 && j === 4) special = 'graffiti';
      blocks.push({ slab, inner, special, kind: special || kinds[Math.floor(R() * kinds.length)] });
    }
  }

  // ---------- Pass 1: buildings, in six styles ----------
  // Each block has its own typical height, so neighbours step up and down by a few
  // metres (a jump and a mantle) rather than towering over each other.
  const pick = (list) => list[Math.floor(R() * list.length)];
  const clampH = (v) => Math.min(24, Math.max(9, Math.round(v * 2) / 2));
  const styleOk = (st, rc) => {
    const w = rc.x1 - rc.x0, d = rc.z1 - rc.z0;
    if (st === 'terrace') return Math.max(w, d) >= 14 && Math.min(w, d) >= 6;
    if (st === 'stepped') return Math.min(w, d) >= 11;
    if (st === 'warehouse') return w * d >= 140;
    return true;
  };
  const pickStyle = (rc) => {
    let total = 0;
    for (const [st, wt] of STYLES) if (styleOk(st, rc)) total += wt;
    let x = R() * total;
    for (const [st, wt] of STYLES) {
      if (!styleOk(st, rc)) continue;
      x -= wt;
      if (x <= 0) return st;
    }
    return 'tenement';
  };
  const buildings = [];
  const faces = [];
  for (const bl of blocks) {
    const r = bl.inner;
    bl.base = 11 + R() * 9;
    let lay;
    if (bl.special === 'diner') {
      lay = { rects: [
        { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z0 + 12, h: 20 },
        { x0: r.x0, z0: r.z0 + 16, x1: r.x1 - 12, z1: r.z1, h: 6, diner: true },
        { x0: r.x1 - 8, z0: r.z0 + 16, x1: r.x1, z1: r.z1, h: 14 },
      ], fences: [] };
    } else if (bl.special === 'subway') {
      lay = { rects: [{ x0: r.x0, z0: r.z0, x1: r.x0 + 12, z1: r.z1 }], fences: [] };
    } else if (bl.special === 'graffiti') {
      lay = { rects: [
        { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z0 + 10, h: 18 },
        { x0: r.x0, z0: r.z0 + 14, x1: r.x1, z1: r.z1, h: 12, mural: true },
      ], fences: [] };
    } else {
      lay = layoutBlock(r, bl.kind, R);
    }
    bl.buildings = [];
    const add = (o, extra) => {
      const bld = kit.building(Object.assign({ y0: K, tag: 'downtown building' }, o));
      Object.assign(bld, { style: 'tenement', diner: false, mural: false }, extra);
      bl.buildings.push(bld);
      buildings.push(bld);
      return bld;
    };
    for (const rc of lay.rects) {
      if (rc.h) {
        // The landmarks' own buildings.
        const colour = rc.diner ? 0xe9e2d0 : rc.mural ? 0x7a5c58 : pick(D.colours);
        add({ x0: rc.x0, z0: rc.z0, x1: rc.x1, z1: rc.z1, h: rc.h, colour, parapet: rc.diner ? 0.35 : D.parapet,
          cornice: !rc.diner, baseBand: rc.diner ? 0xe63946 : shade(colour, 0.7) }, { diner: !!rc.diner, mural: !!rc.mural });
        continue;
      }
      const style = bl.special ? 'tenement' : pickStyle(rc);
      buildStyle(kit, style, rc, bl, add, R, pick, clampH);
    }
    for (const fe of lay.fences) kit.chainFence(fe[0], fe[1], fe[2], fe[3], K);
    for (const bld of bl.buildings) {
      for (const side of ['n', 's', 'e', 'w']) {
        const f = bld.faces[side];
        f.kind = bld.tower ? 'tower' : classify(f, bld, bl.buildings.filter((o) => !o.tower), r);
        f.slab = bl.slab;
        f.street = f.kind === 'street' ? streetFor(f, bl.slab) : null;
        faces.push(f);
      }
    }
  }

  // ---------- Pass 2: plan fire escapes and pick the delivery doors ----------
  const streetFaces = faces.filter((f) => f.kind === 'street' && f.street && !f.building.diner && f.building.y0 === K);
  for (const f of streetFaces) {
    const len = f.u1 - f.u0;
    const bld = f.building;
    const style = bld.style === 'tenement' || bld.style === 'terrace';
    if (style && len >= 11 && bld.roofY - bld.y0 >= 12 && !bld.mural && R() < D.fireEscapeChance) {
      f.escape = { u0: f.u0 + 1.2 + R() * (len - 2.4 - 8.4 - 0.4), floors: escapeFloors(bld) };
    }
  }
  // Spread doors out: shuffle, then keep faces far enough from the ones already taken.
  const shuffled = streetFaces.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const k = Math.floor(R() * (i + 1));
    [shuffled[i], shuffled[k]] = [shuffled[k], shuffled[i]];
  }
  const taken = [];
  const farFrom = (x, z, min) => taken.every((p) => (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) >= min * min);
  const doorFaces = [];
  for (const f of shuffled) {
    if (doorFaces.length >= 10) break;
    if (f.u1 - f.u0 < 8 || f.building.mural) continue;
    const u = (f.u0 + f.u1) / 2;
    const x = fx(f, u, 0), z = fz(f, u, 0);
    if (!farFrom(x, z, 52)) continue;
    taken.push({ x, z });
    doorFaces.push(f);
  }
  const windowFaces = [];
  for (const f of shuffled) {
    if (windowFaces.length >= 5) break;
    if (!f.escape || f.escape.floors.length < 2) continue;
    const x = fx(f, f.escape.u0, 0), z = fz(f, f.escape.u0, 0);
    if (!farFrom(x, z, 40)) continue;
    taken.push({ x, z });
    windowFaces.push(f);
  }

  // ---------- Rooftop routes: planks over alleys, catwalks over streets ----------
  buildRoutes(kit, blocks, R);

  // ---------- Pass 3: dress every face ----------
  let doorNo = 0;
  let flatNo = 0;
  let shopNo = 0;
  for (const f of faces) {
    const bld = f.building;
    const len = f.u1 - f.u0;
    const top = bld.roofY;
    if (f.kind === 'party') continue;

    if (f.kind === 'tower') {
      // The tower above a podium: windows all the way up, a door and a ladder from the terrace.
      const pod = bld.podium;
      const flush = (f.side === 'n' && bld.z0 <= pod.z0 + 0.01) || (f.side === 's' && bld.z1 >= pod.z1 - 0.01) ||
        (f.side === 'w' && bld.x0 <= pod.x0 + 0.01) || (f.side === 'e' && bld.x1 >= pod.x1 - 0.01);
      if (!flush && !bld.hasLadder) {
        bld.hasLadder = true;
        kit.staticDoor(f, f.u0 + 1.6, bld.y0, { colour: 0x264653 });
        kit.ladder(f, f.u1 - 1.2, bld.y0, top, bld.parapetTop, { name: 'terrace ladder' });
      }
      if (!flush && R() < 0.4) {
        let u = f.u0 + 3 + R() * Math.max(0.5, len - 6);
        let sg = 1;
        for (let y = bld.y0 + 2.7; y + 0.7 < top - 1.2; y += D.storey) {
          kit.acUnit(f, Math.max(f.u0 + 0.8, Math.min(f.u1 - 0.8, u)), y);
          u += sg * 1.6;
          sg = -sg;
        }
      }
      kit.windowGrid(f, { fromY: bld.y0 + 1.0, toY: top - 0.8, colGap: bld.office ? 1.85 : 3.2, w: bld.office ? 1.7 : 1.3, margin: bld.office ? 0.6 : 1.2 });
      continue;
    }

    if (f.kind === 'street') {
      // Delivery door.
      if (doorFaces.includes(f)) {
        doorNo++;
        const u = f.escape ? Math.min(f.u1 - 1.5, f.escape.u0 + 8.4 + 1.6) : (f.u0 + f.u1) / 2 + (R() - 0.5) * 2;
        const num = 10 + Math.floor(R() * 180);
        kit.addDoor(f, Math.max(f.u0 + 1.5, Math.min(f.u1 - 1.5, u)), bld.y0, {
          id: 'dt-' + String(doorNo).padStart(2, '0'), type: 'door', number: num, street: f.street,
          colour: [0x2a9d8f, 0xe63946, 0x264653, 0xffc93c, 0x6d597a][doorNo % 5], customers: [],
        });
      }
      // Fire escape (and an upstairs-window delivery on one of its landings).
      if (f.escape) {
        const fe = kit.fireEscape(f, f.escape.u0, f.escape.floors);
        if (windowFaces.includes(f)) {
          flatNo++;
          const L = fe.landings[1] || fe.landings[0];
          const num = 10 + Math.floor(R() * 180);
          kit.addDoor(f, L.u, L.y, {
            id: 'dt-w' + flatNo, type: 'window', number: num, street: f.street,
            name: 'Flat ' + (2 + flatNo) + ', ' + num + ' ' + f.street, customers: ['gamerKid'],
          });
        }
        if (flatNo > 0 && windowFaces[flatNo - 1] === f) {
          kit.tp('Downtown: fire escape window ' + flatNo, fx(f, f.escape.u0 - 2, 3), bld.y0, fz(f, f.escape.u0 - 2, 3), f.yaw + Math.PI);
        }
      }
      if (bld.style === 'warehouse') {
        // Roller shutters, a loading dock, high strip windows.
        const n = Math.max(1, Math.floor(len / 10));
        for (let k = 0; k < n; k++) {
          const u = f.u0 + (len / n) * (k + 0.5);
          if (f.used.some((q) => u + 2.4 > q[0] && u - 2.4 < q[1] && q[2] < bld.y0 + 3)) continue;
          kit.shutter(f, u, bld.y0, 4, 3.6);
          if (R() < 0.5) {
            const dk = faceBounds(f, u - 2.6, u + 2.6, 0, 1.6);
            kit.b.box(dk[0], bld.y0, dk[1], dk[2], bld.y0 + 1.0, dk[3], 'city', { colour: 0x8c8594, tag: 'loading dock', noBottom: true });
          }
        }
        kit.windowGrid(f, { fromY: top - 2.4, toY: top - 0.6, colGap: 2.6, w: 1.8, h: 1.1, margin: 1.0, tint: 0xdde6ee });
      } else if (!bld.mural && !bld.diner && bld.y0 === K) {
        // Shop fronts with doors, awnings and a few signs (offices: a glass entrance and a canopy).
        if (bld.style === 'office' && !bld.entrance) {
          bld.entrance = true;
          const u = (f.u0 + f.u1) / 2;
          kit.staticDoor(f, u - 0.6, bld.y0, { colour: 0x264653 });
          kit.staticDoor(f, u + 0.6, bld.y0, { colour: 0x264653, noStep: true });
          kit.canopy(f, u, bld.y0, 5);
        }
        const units = Math.max(1, Math.floor(len / 9));
        const uw = len / units;
        for (let k = 0; k < units; k++) {
          const uc = f.u0 + uw * (k + 0.5);
          const du = uc - uw / 2 + 1.4;
          if (bld.style !== 'office' && !f.used.some((q) => du + 0.8 > q[0] && du - 0.8 < q[1] && q[2] < bld.y0 + 2.5)) {
            kit.staticDoor(f, du, bld.y0, { colour: [0x2a9d8f, 0x264653, 0x6d597a, 0xe63946][Math.floor(R() * 4)], noStep: false });
          }
          const wu = uc + 0.9;
          const ww = Math.min(uw - 3.4, 5.5);
          if (ww > 1.8 && !f.used.some((q) => wu + ww / 2 > q[0] && wu - ww / 2 < q[1] && q[2] < bld.y0 + 3.4 && q[3] > bld.y0 + 0.6)) {
            kit.shopWindow(f, wu, ww, bld.y0 + 0.6, 2.6);
            // A fruit stand or a trash can out front (breakables, Phase 5).
            const r5 = kit.rand5();
            if (r5 < D.fruitStandChance) kit.breakable('fruitStand', fx(f, wu, 1.5), bld.y0, fz(f, wu, 1.5), f.yaw);
            else if (r5 < D.fruitStandChance + D.trashCanChance) kit.breakable('trashCan', fx(f, wu + ww / 2, 1.2), bld.y0, fz(f, wu + ww / 2, 1.2), f.yaw);
            const awnChance = bld.style === 'shop' ? 0.9 : bld.style === 'office' ? 0.15 : D.awningChance;
            if (R() < awnChance) {
              const aw = Math.min(ww + 0.6, 6);
              if (!f.used.some((q) => wu + aw / 2 > q[0] && wu - aw / 2 < q[1] && q[2] < bld.y0 + 3.6 && q[3] > bld.y0 + 2.4)) {
                kit.awning(f, wu, aw, bld.y0, [0xe63946, 0x2a9d8f, 0xffc93c, 0x264653, 0xf4a261, 0x6d597a][Math.floor(R() * 6)]);
              }
            }
            if (shopNo < SHOPS.length && R() < (bld.style === 'shop' ? 0.7 : 0.3) && len >= 8) {
              const su = wu;
              if (!f.used.some((q) => su + 2 > q[0] && su - 2 < q[1] && q[2] < bld.y0 + 4.4 && q[3] > bld.y0 + 3.4)) {
                kit.textSign(f, su, bld.y0 + 3.95, 4, 0.8, SHOPS[shopNo++], 'shop', 0.06);
              }
            }
          }
        }
      }
      // Balconies (footholds up the front).
      if (bld.balconies && bld.style === 'tenement' && len >= 9) {
        const cols = len >= 16 ? 2 : 1;
        for (let c = 0; c < cols; c++) {
          const u = f.u0 + (len / (cols + 1)) * (c + 1) + (R() - 0.5) * 1.5;
          for (let y = bld.y0 + D.groundFloor; y + 2.3 < top; y += D.storey) kit.balcony(f, u, y, 2.4, shade(bld.colour, 0.7));
        }
      }
      // Drainpipe on a corner.
      if (bld.style !== 'shop' && bld.style !== 'warehouse' && R() < D.drainpipeChance) {
        const u = R() < 0.5 ? f.u0 + 0.35 : f.u1 - 0.35;
        if (!f.used.some((q) => u + 0.4 > q[0] && u - 0.4 < q[1]) && pipeOk(bld, f, u)) kit.drainpipe(f, u, bld.y0, top, bld.parapetTop);
      }
      // Upper windows.
      if (bld.style === 'warehouse') {
        // (done above)
      } else if (bld.style === 'office') kit.windowGrid(f, { fromY: bld.y0 + D.groundFloor + 0.4, toY: top - 0.7, colGap: 1.85, w: 1.7, h: 1.8, margin: 0.6 });
      else if (!bld.mural) kit.windowGrid(f, { fromY: bld.y0 + D.groundFloor + 0.7, toY: top - 0.8 });
      else kit.windowGrid(f, { fromY: bld.y0 + 9.6, toY: top - 0.8 });
    } else {
      // Alleys and chimneys: back doors, AC units to climb, dumpsters, drainpipes.
      const narrow = f.kind === 'chimney';
      if (!narrow && len >= 8 && R() < 0.5) {
        const du = f.u0 + 2 + R() * (len - 4);
        // Some back doors are marked: thieves' hideouts (Phase 5).
        if (kit.rand5() < D.markedDoorChance) kit.markedDoor(f, du, bld.y0);
        else kit.staticDoor(f, du, bld.y0, { colour: 0x6c7086, noStep: true });
      }
      if (!narrow && bld.style !== 'shop' && R() < D.acUnitChance) {
        // A zig-zag column of AC units: each one a jump and a mantle above the last.
        let u = f.u0 + 2 + R() * Math.max(0.5, len - 6);
        let sg = 1;
        for (let y = bld.y0 + 2.7; y + 0.7 < top - 1.2; y += D.storey) {
          kit.acUnit(f, Math.max(f.u0 + 0.8, Math.min(f.u1 - 0.8, u)), y);
          u += sg * 1.6;
          sg = -sg;
        }
      }
      if (!narrow && R() < 0.55) {
        const u = f.u0 + 1.5 + R() * Math.max(0.1, len - 3);
        if (!f.used.some((q) => u + 1.2 > q[0] && u - 1.2 < q[1] && q[2] < bld.y0 + 1.3)) {
          kit.dumpster(fx(f, u, 0.62), bld.y0, fz(f, u, 0.62), f.yaw);
          f.used.push([u - 1.1, u + 1.1, bld.y0, bld.y0 + 1.3]);
          // Crates and trash cans by the dumpster (breakables, Phase 5).
          const R5 = kit.rand5;
          const bu = u + (R5() < 0.5 ? -1.75 : 1.75);
          if (bu > f.u0 + 0.6 && bu < f.u1 - 0.6 && !f.used.some((q) => bu + 0.5 > q[0] && bu - 0.5 < q[1] && q[2] < bld.y0 + 1)) {
            kit.breakable(R5() < 0.55 ? 'crate' : 'trashCan', fx(f, bu, 0.55), bld.y0, fz(f, bu, 0.55), f.yaw);
            f.used.push([bu - 0.5, bu + 0.5, bld.y0, bld.y0 + 1]);
          }
        }
      }
      if (bld.style !== 'shop' && bld.style !== 'warehouse' && R() < D.drainpipeChance * 0.6) {
        const u = R() < 0.5 ? f.u0 + 0.4 : f.u1 - 0.4;
        if (!f.used.some((q) => u + 0.4 > q[0] && u - 0.4 < q[1]) && pipeOk(bld, f, u)) kit.drainpipe(f, u, bld.y0, top, bld.parapetTop);
      }
      if (bld.style === 'warehouse') kit.windowGrid(f, { fromY: top - 2.4, toY: top - 0.6, colGap: 2.6, w: 1.8, h: 1.1, margin: 1.0, tint: 0xdde6ee });
      else if (bld.style === 'office') kit.windowGrid(f, { fromY: bld.y0 + D.groundFloor + 0.4, toY: top - 0.7, colGap: 1.85, w: 1.7, h: 1.8, margin: 0.6 });
      else kit.windowGrid(f, { fromY: bld.y0 + D.groundFloor + 0.7, toY: top - 0.8, colGap: narrow ? 5 : 3.4, w: 1.1, h: 1.5 });
    }
  }

  // ---------- Facade bands and corner strips ----------
  for (const bld of buildings) {
    if (bld.belts) kit.beltCourses(bld, bld.y0 + (bld.tower ? D.storey : D.groundFloor) - 0.15, bld.roofY, D.storey, bld.style === 'office' ? shade(bld.colour, 1.12) : shade(bld.colour, 0.78));
    if (bld.pilasters) kit.pilasters(bld, shade(bld.colour, 0.82));
  }

  // ---------- Roofs ----------
  for (const bld of buildings) buildRoof(kit, bld, R);

  // ---------- Landmarks ----------
  for (const bl of blocks) {
    if (bl.special === 'diner') buildDiner(kit, bl);
    if (bl.special === 'subway') buildSubway(kit, bl);
    if (bl.special === 'graffiti') buildGraffiti(kit, bl);
  }

  // ---------- Streetlights along the pavements ----------
  const S = OB.streetlight;
  for (const bl of blocks) {
    const s = bl.slab;
    const sides = [];
    if (s.j > 0) sides.push(['n']);
    sides.push(['s']);
    if (s.i > 0) sides.push(['w']);
    sides.push(['e']);
    for (const [side] of sides) {
      const alongX = side === 'n' || side === 's';
      const a0 = alongX ? s.x0 : s.z0;
      const a1 = alongX ? s.x1 : s.z1;
      for (let a = a0 + 6; a < a1 - 4; a += S.spacing) {
        if (side === 'n') kit.streetlight(a, K, s.z0 + 0.5, 0, -1);
        else if (side === 's') kit.streetlight(a, K, s.z1 - 0.5, 0, 1);
        else if (side === 'w') kit.streetlight(s.x0 + 0.5, K, a, -1, 0);
        else kit.streetlight(s.x1 - 0.5, K, a, 1, 0);
      }
    }
  }

  // ---------- Teleports ----------
  kit.tp('Downtown: centre', -160, K, -158, 0);
  kit.tp('Downtown: Night Owl Diner', -100, K, -80, 0);
  kit.tp('Downtown: subway', -172, K, -166, 0);
  kit.tp('Downtown: graffiti wall', -260, K, -118, 0);
  const chim = faces.find((f) => f.kind === 'chimney' && f.building.roofY > 15);
  if (chim) kit.tp('Downtown: wall-kick chimney', fx(chim, chim.u0 + 0.6, 1.3), K, fz(chim, chim.u0 + 0.6, 1.3), chim.yaw + Math.PI / 2);
  const tall = buildings.reduce((m, x) => (x.roofY > m.roofY ? x : m), buildings[0]);
  kit.tp('Downtown: tallest roof', (tall.x0 + tall.x1) / 2, tall.roofY, (tall.z0 + tall.z1) / 2, 0);
  return { buildings, faces };
}


// ---------- Building styles ----------
// tenement: brick, 4-6 storeys, fire escapes, balconies, cornices.
// terrace:  a row of 2-4 narrow units, each a few metres taller or shorter than the last.
// stepped:  a low podium with a roof terrace and a tower on one corner of it.
// warehouse: low, metal or brick, roller shutters, a sawtooth or a shed (ramp) roof.
// office:   concrete, ribbon windows, a canopy over the doors, billboards on the roof.
// shop:     a low corner shop (6-9 m) with a pitched or flat roof: an easy way up.
function buildStyle(kit, style, rc, bl, add, R, pick, clampH) {
  switch (style) {
    case 'terrace': {
      const alongX = rc.x1 - rc.x0 >= rc.z1 - rc.z0;
      const a0 = alongX ? rc.x0 : rc.z0, a1 = alongX ? rc.x1 : rc.z1;
      const len = a1 - a0;
      const n = Math.max(2, Math.min(4, Math.floor(len / (5 + R() * 3))));
      const cuts = [a0];
      for (let k = 1; k < n; k++) cuts.push(a0 + (len * k) / n + (R() - 0.5) * (len / n) * 0.4);
      cuts.push(a1);
      let h = clampH(bl.base + (R() - 0.5) * 4);
      for (let k = 0; k < n; k++) {
        if (k > 0) h = clampH(h + (R() < 0.5 ? -1 : 1) * (0.8 + R() * 2.6));
        const colour = R() < 0.6 ? pick(PALETTE.brick) : pick(PALETTE.painted);
        const box = alongX ? { x0: cuts[k], z0: rc.z0, x1: cuts[k + 1], z1: rc.z1 } : { x0: rc.x0, z0: cuts[k], x1: rc.x1, z1: cuts[k + 1] };
        add(Object.assign(box, { h, colour, parapet: R() < 0.8 ? D.parapet : 0, cornice: R() < 0.5, baseBand: shade(colour, 0.7) }), { style: 'terrace', belts: R() < 0.3 });
      }
      return;
    }
    case 'stepped': {
      const podH = 7.5 + R() * 2.5;
      const colour = pick(PALETTE.concrete);
      const pod = add({ x0: rc.x0, z0: rc.z0, x1: rc.x1, z1: rc.z1, h: podH, colour, parapet: D.parapet, cornice: true, baseBand: shade(colour, 0.7) }, { style: 'podium' });
      const w = rc.x1 - rc.x0, d = rc.z1 - rc.z0;
      const tw = w * (0.55 + R() * 0.15), td = d * (0.55 + R() * 0.15);
      const east = R() < 0.5, south = R() < 0.5;
      const tx0 = east ? rc.x1 - tw : rc.x0, tz0 = south ? rc.z1 - td : rc.z0;
      const total = Math.min(26, Math.max(pod.roofY + 7, bl.base + 4 + R() * 6));
      const office = R() < 0.5;
      const tcol = office ? pick(PALETTE.concrete) : shade(colour, 0.9);
      const tower = add({ x0: tx0, z0: tz0, x1: tx0 + tw, z1: tz0 + td, y0: pod.roofY, h: total - pod.roofY, colour: tcol, parapet: D.parapet, cornice: !office, baseBand: null },
        { style: 'tower', tower: true, podium: pod, office, belts: office });
      pod.towerRect = tower;
      return;
    }
    case 'warehouse': {
      const colour = R() < 0.6 ? pick(PALETTE.metal) : pick(PALETTE.brick);
      add({ x0: rc.x0, z0: rc.z0, x1: rc.x1, z1: rc.z1, h: 8 + R() * 2.5, colour, parapet: 0, cornice: false, baseBand: shade(colour, 0.65), roofColour: 0x6c7086 },
        { style: 'warehouse', roofKind: R() < 0.55 ? 'saw' : 'shed' });
      return;
    }
    case 'office': {
      const colour = pick(PALETTE.concrete);
      add({ x0: rc.x0, z0: rc.z0, x1: rc.x1, z1: rc.z1, h: clampH(bl.base + 2 + R() * 5), colour, parapet: D.parapet, cornice: false, baseBand: 0x3d405b }, { style: 'office', belts: true });
      return;
    }
    case 'shop': {
      const colour = pick(PALETTE.painted);
      const pitched = R() < 0.6;
      const o = { x0: rc.x0, z0: rc.z0, x1: rc.x1, z1: rc.z1, h: 6.2 + R() * 2.4, colour, parapet: pitched ? 0 : D.parapet, cornice: !pitched, baseBand: shade(colour, 0.7) };
      if (pitched) o.roofColour = null;
      add(o, { style: 'shop', pitched, roofTint: pick([0x8e3b2e, 0x6d597a, 0x3d405b, 0x4f6d7a, 0x7f5539]) });
      return;
    }
    default: {
      const colour = pick(PALETTE.brick);
      add({ x0: rc.x0, z0: rc.z0, x1: rc.x1, z1: rc.z1, h: clampH(bl.base + (R() - 0.5) * 6), colour, parapet: R() < 0.8 ? D.parapet : 0, cornice: R() < 0.6, baseBand: shade(colour, 0.7) },
        { style: 'tenement', belts: R() < 0.4, pilasters: R() < 0.3, balconies: R() < 0.35 });
    }
  }
}

// A drainpipe must top out on open roof, not under a podium's tower.
function pipeOk(bld, f, u) {
  const t = bld.towerRect;
  if (!t) return true;
  const x = fx(f, u, -1.2), z = fz(f, u, -1.2);
  return !(x > t.x0 - 1 && x < t.x1 + 1 && z > t.z0 - 1 && z < t.z1 + 1);
}

// Flat roofs you can land on and link up (not sawtooth, sheds, pitched roofs or podiums).
function flatRoof(b) {
  return !b.diner && b.style !== 'warehouse' && b.style !== 'podium' && !(b.style === 'shop' && b.pitched);
}

// ---------- Rooftop routes ----------
// Planks over alleys between roofs within a metre or so of each other, and steel
// catwalks over streets between blocks. Their ends are kept clear of roof clutter.
function buildRoutes(kit, blocks, R) {
  const N = SLABS.length;
  const at = (i, j) => blocks[i * N + j];
  const escapeAt = (f, u) => f.escape && u > f.escape.u0 - 1.2 && u < f.escape.u0 + 9.6;
  // Alleys inside blocks.
  for (const bl of blocks) {
    const L = bl.buildings.filter(flatRoof);
    for (let i = 0; i < L.length; i++) {
      for (let j = 0; j < L.length; j++) {
        if (i === j) continue;
        const a = L[i], b = L[j];
        if (Math.abs(a.parapetTop - b.parapetTop) > 1.2) continue;
        const gx = b.x0 - a.x1;
        const gz = b.z0 - a.z1;
        if (gx >= 2.2 && gx <= 4.8) {
          const o0 = Math.max(a.z0, b.z0) + 1, o1 = Math.min(a.z1, b.z1) - 1;
          if (o1 - o0 >= 1.5 && R() < 0.45) {
            const z = o0 + R() * (o1 - o0);
            kit.bridge(a.x1 - 0.3, z, a.parapetTop, b.x0 + 0.3, z, b.parapetTop, 0.8, 'plank');
            clear(a, a.x1 - 1.6, z);
            clear(b, b.x0 + 1.6, z);
          }
        }
        if (gz >= 2.2 && gz <= 4.8) {
          const o0 = Math.max(a.x0, b.x0) + 1, o1 = Math.min(a.x1, b.x1) - 1;
          if (o1 - o0 >= 1.5 && R() < 0.45) {
            const x = o0 + R() * (o1 - o0);
            kit.bridge(x, a.z1 - 0.3, a.parapetTop, x, b.z0 + 0.3, b.parapetTop, 0.8, 'plank');
            clear(a, x, a.z1 - 1.6);
            clear(b, x, b.z0 + 1.6);
          }
        }
      }
    }
  }
  // Streets between blocks.
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const A = at(i, j);
      for (const [di, dj] of [[1, 0], [0, 1]]) {
        if (i + di >= N || j + dj >= N) continue;
        if (R() > 0.75) continue;
        const B = at(i + di, j + dj);
        const alongX = di === 1;               // the catwalk runs along x (over a north-south street)
        const cands = [];
        for (const a of A.buildings) {
          if (!flatRoof(a) || a.tower && !a.office && a.roofY < 12) continue;
          if (alongX ? a.x1 < A.inner.x1 - 0.01 : a.z1 < A.inner.z1 - 0.01) continue;
          for (const b of B.buildings) {
            if (!flatRoof(b)) continue;
            if (alongX ? b.x0 > B.inner.x0 + 0.01 : b.z0 > B.inner.z0 + 0.01) continue;
            if (Math.abs(a.parapetTop - b.parapetTop) > 3.2) continue;
            const o0 = (alongX ? Math.max(a.z0, b.z0) : Math.max(a.x0, b.x0)) + 1.5;
            const o1 = (alongX ? Math.min(a.z1, b.z1) : Math.min(a.x1, b.x1)) - 1.5;
            if (o1 - o0 < 1) continue;
            cands.push([a, b, o0, o1]);
          }
        }
        if (!cands.length) continue;
        const [a, b, o0, o1] = cands[Math.floor(R() * cands.length)];
        const fa = alongX ? a.faces.e : a.faces.s;
        const fb = alongX ? b.faces.w : b.faces.n;
        let u = null;
        for (let k = 0; k < 6 && u === null; k++) {
          const t = o0 + R() * (o1 - o0);
          if (!escapeAt(fa, t) && !escapeAt(fb, t)) u = t;
        }
        if (u === null) continue;
        if (alongX) {
          kit.bridge(a.x1 - 0.3, u, a.parapetTop, b.x0 + 0.3, u, b.parapetTop, 1.6, 'catwalk');
          clear(a, a.x1 - 1.8, u);
          clear(b, b.x0 + 1.8, u);
        } else {
          kit.bridge(u, a.z1 - 0.3, a.parapetTop, u, b.z0 + 0.3, b.parapetTop, 1.6, 'catwalk');
          clear(a, u, a.z1 - 1.8);
          clear(b, u, b.z0 + 1.8);
        }
        fa.used.push([u - 1.2, u + 1.2, a.roofY - 1.2, a.parapetTop + 1]);
        fb.used.push([u - 1.2, u + 1.2, b.roofY - 1.2, b.parapetTop + 1]);
      }
    }
  }
  function clear(bld, x, z) {
    (bld.roofClear || (bld.roofClear = [])).push([x, z]);
  }
}

// ---------- Roofs ----------
function buildRoof(kit, bld, R) {
  const w = bld.x1 - bld.x0;
  const d = bld.z1 - bld.z0;
  const y = bld.roofY;
  if (bld.diner) return;
  const tr = bld.towerRect;
  const free = (x0, z0, x1, z1, m) => kit.roofFree(bld, x0, z0, x1, z1, m) &&
    !(tr && x1 > tr.x0 - 1 && x0 < tr.x1 + 1 && z1 > tr.z0 - 1 && z0 < tr.z1 + 1);
  const streetSides = ['n', 's', 'e', 'w'].filter((sd) => bld.faces[sd].kind === 'street');
  if (bld.style === 'warehouse') {
    if (bld.roofKind === 'saw') kit.sawtoothRoof(bld, w >= d, shade(bld.colour, 0.85));
    else kit.shedRoof(bld, streetSides.length ? streetSides[Math.floor(R() * streetSides.length)] : 'e', 2.2, shade(bld.colour, 0.85));
    return;
  }
  if (bld.style === 'shop' && bld.pitched) {
    const g = kit.gableRoof(bld.x0, bld.z0, bld.x1, bld.z1, y, 1.8 + R() * 0.8, w >= d, bld.colour, bld.roofTint);
    bld.parapetTop = g.ridgeY;
    return;
  }
  const planters = (n) => {
    for (let k = 0; k < n; k++) {
      const px = bld.x0 + 1 + R() * Math.max(0.1, w - 3.4);
      const pz = bld.z0 + 1 + R() * Math.max(0.1, d - 2.4);
      if (free(px, pz, px + 2.4, pz + 1.2)) kit.planter(px, pz, px + 2.4, pz + 1.2, y, R() < 0.6);
    }
  };
  if (bld.style === 'podium') {
    planters(4);
    if (w > 6) kit.bench(bld.x0 + w / 2, y, bld.z0 + 1.4, true);
    return;
  }
  if (bld.style === 'office' || bld.office) {
    const r = R();
    if (r < 0.5 && streetSides.length && w >= 9 && d >= 9) {
      const f = bld.faces[streetSides[Math.floor(R() * streetSides.length)]];
      const bw = Math.min(8, f.u1 - f.u0 - 2);
      const u = (f.u0 + f.u1) / 2;
      const bx = fx(f, u, -2.4), bz = fz(f, u, -2.4);
      if (free(bx - bw / 2, bz - bw / 2, bx + bw / 2, bz + bw / 2, 0.6)) kit.billboard(bx, y, bz, f.yaw, bw, Math.floor(R() * 8));
    } else if (r < 0.78) {
      planters(5);
    } else if (w >= 10 && d >= 10) {
      const cx = (bld.x0 + bld.x1) / 2, cz = (bld.z0 + bld.z1) / 2;
      if (free(cx - 4, cz - 4, cx + 4, cz + 4, 0.5)) {
        kit.b.disc(cx, cz, 3.8, y + 0.03, 'paint', 0xffc93c, { inner: 3.3, segments: 32 });
        kit.b.rect(cx - 1.2, cz - 1.4, cx - 0.8, cz + 1.4, y + 0.03, 'paint', 0xffc93c);
        kit.b.rect(cx + 0.8, cz - 1.4, cx + 1.2, cz + 1.4, y + 0.03, 'paint', 0xffc93c);
        kit.b.rect(cx - 0.8, cz - 0.2, cx + 0.8, cz + 0.2, y + 0.03, 'paint', 0xffc93c);
      }
    }
    if (R() < 0.5 && free(bld.x1 - 2, bld.z1 - 2, bld.x1 - 1, bld.z1 - 1, 0.5)) kit.antenna(bld.x1 - 1.5, y, bld.z1 - 1.5, 4 + R() * 3);
    return;
  }
  // Tenements, terraces, towers and flat-roofed shops.
  const wantTower = w >= 9 && d >= 9 && R() < D.waterTowerChance;
  const tx = bld.x0 + 2.6 + R() * Math.max(0.1, w - 5.2);
  const tz = bld.z0 + 2.6 + R() * Math.max(0.1, d - 5.2);
  if (wantTower && free(tx - 2.1, tz - 2.1, tx + 2.1, tz + 2.1)) {
    kit.waterTower(tx, y, tz);
  } else if (w >= 6 && d >= 6 && R() < 0.55) {
    const hx = bld.x0 + 1 + R() * (w - 4.5);
    const hz = bld.z0 + 1 + R() * (d - 4.5);
    if (free(hx, hz, hx + 2.6, hz + 2.6)) {
      kit.roofBox(hx, hz, hx + 2.6, hz + 2.6, y, 2.6, shade(bld.colour, 0.75), 'stair hut');
      kit.roofHatch(hx + 1.3, y, hz + 3.4, Math.PI);   // its door faces south (Rooftop Rats come out, Phase 5)
    }
  }
  if (w >= 6 && d >= 6 && R() < 0.3) {
    const sx = bld.x0 + 1.5 + R() * (w - 5), sz = bld.z0 + 1.5 + R() * (d - 4);
    if (free(sx, sz, sx + 2.4, sz + 1.6, 0.6)) kit.skylight(sx, sz, sx + 2.4, sz + 1.6, y);
  }
  if (R() < 0.3) {
    const ax = bld.x0 + 1 + R() * Math.max(0.1, w - 2), az = bld.z0 + 1 + R() * Math.max(0.1, d - 2);
    if (free(ax - 0.6, az - 0.6, ax + 0.6, az + 0.6, 0.5)) kit.antenna(ax, y, az, 3 + R() * 3);
  }
  const vents = Math.floor(R() * 3);
  for (let k = 0; k < vents; k++) {
    const vx = bld.x0 + 1 + R() * Math.max(0.1, w - 3);
    const vz = bld.z0 + 1 + R() * Math.max(0.1, d - 3);
    if (free(vx, vz, vx + 1.4, vz + 1.0, 1.4)) kit.roofBox(vx, vz, vx + 1.4, vz + 1.0, y, 0.9, 0xd7d3cc, 'roof vent');
  }
}

// ---------- Landmarks ----------

// The Night Owl Diner: a low chrome diner with a big neon sign on its roof.
function buildDiner(kit, bl) {
  const diner = bl.buildings.find((x) => x.diner);
  if (!diner) return;
  const f = diner.faces.s;
  const y = diner.y0;
  kit.staticDoor(f, f.u0 + 3, y, { colour: 0xe63946 });
  kit.shopWindow(f, (f.u0 + f.u1) / 2 + 2, f.u1 - f.u0 - 8, y + 0.9, 2.2);
  kit.awning(f, (f.u0 + f.u1) / 2 + 2, Math.min(6, f.u1 - f.u0 - 8), y, 0xe63946);
  kit.windowGrid(diner.faces.e, { fromY: y + 0.9, toY: y + 3.4, colGap: 2.4, w: 1.6, h: 1.8, tint: 0xfff4dc });
  kit.windowGrid(diner.faces.w, { fromY: y + 0.9, toY: y + 3.4, colGap: 2.4, w: 1.6, h: 1.8, tint: 0xfff4dc });
  // Stripe round the top.
  kit.b.box(diner.x0 - 0.05, diner.roofY - 1.0, diner.z0 - 0.05, diner.x1 + 0.05, diner.roofY - 0.6, diner.z1 + 0.05, 'city', { colour: 0xe63946, collide: false });
  // Neon sign on legs over the roof, facing the street.
  const sx0 = diner.x0 + 2, sx1 = diner.x1 - 2;
  const sz = diner.z1 - 2.5;
  const ry = diner.roofY;
  for (const lx of [sx0 + 1, sx1 - 1]) kit.b.box(lx - 0.15, ry, sz - 0.15, lx + 0.15, ry + 2.2, sz + 0.15, 'city', { colour: 0x2b2d42, tag: 'sign leg' });
  const board = faceOf({ x0: sx0, z0: sz - 0.2, x1: sx1, z1: sz, y0: ry, top: ry + 4.8 }, 's');
  kit.b.box(sx0, ry + 2.2, sz - 0.25, sx1, ry + 4.8, sz, 'city', { colour: 0x1a1423, tag: 'diner sign' });
  kit.textSign(board, (sx0 + sx1) / 2, ry + 3.5, sx1 - sx0 - 0.4, 2.3, 'NIGHT OWL DINER', 'neon', 0.06);
  kit.signs[kit.signs.length - 1].glow = '#FF5FA2';
  kit.mapRect(diner.x0, diner.z0, diner.x1, diner.z1, 0xff5fa2, 2);
}

// The subway entrance: a kiosk in a small square (the tunnel opens in Phase 7b).
function buildSubway(kit, bl) {
  const b = kit.b;
  const r = bl.inner;
  const cx = r.x0 + 20, cz = r.z0 + 14;
  const y = K;
  const green = 0x2a6f4f;
  // Walls on three sides, a glass roof you can stand on, a shutter at the back.
  b.box(cx - 3.2, y, cz - 4, cx - 2.8, y + 2.9, cz + 3, 'city', { colour: green, tag: 'subway kiosk' });
  b.box(cx + 2.8, y, cz - 4, cx + 3.2, y + 2.9, cz + 3, 'city', { colour: green, tag: 'subway kiosk' });
  b.box(cx - 3.2, y, cz - 4, cx + 3.2, y + 2.9, cz - 3.6, 'city', { colour: green, tag: 'subway kiosk' });
  b.box(cx - 3.4, y + 2.9, cz - 4.2, cx + 3.4, y + 3.2, cz + 3.2, 'city', { colour: 0x9fd4f5, tag: 'subway roof' });
  b.rect(cx - 2.8, cz - 3.6, cx + 2.8, cz + 3, y + 0.02, 'paint', 0x2b2238);
  for (let k = 0; k < 6; k++) b.rect(cx - 2.6, cz - 3.2 + k * 1.0, cx + 2.6, cz - 3.0 + k * 1.0, y + 0.03, 'paint', 0x6c7086);
  const front = faceOf({ x0: cx - 3.2, z0: cz - 4, x1: cx + 3.2, z1: cz + 3.2, y0: y, top: y + 3.2 }, 's');
  kit.textSign(front, cx, y + 3.8, 4.4, 1.0, 'SUBWAY', 'street', 0.1);
  kit.b.box(cx - 2.3, y + 3.2, cz + 3.1, cx + 2.3, y + 4.4, cz + 3.2, 'city', { colour: 0x1a1423, collide: false });
  kit.mapRect(cx - 3.2, cz - 4, cx + 3.2, cz + 3.2, 0x2a6f4f, 2);
  // The square round it.
  for (const [x, z] of [[r.x0 + 15, r.z0 + 3], [r.x1 - 2.5, r.z0 + 3], [r.x1 - 2.5, r.z1 - 3], [r.x0 + 15, r.z1 - 3]]) kit.tree(x, y, z, 0.9);
  kit.bench(r.x1 - 3, y, cz, false);
  kit.bench(cx, y, r.z1 - 2, true);
  kit.streetlight(r.x0 + 15, y, cz, 1, 0);
}

// The graffiti wall: a big mural on the warehouse's street side.
function buildGraffiti(kit, bl) {
  const wh = bl.buildings.find((x) => x.mural);
  if (!wh) return;
  const f = wh.faces.s;
  const W = f.u1 - f.u0 - 1.2;
  const H = 8.2;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#7A5C58';
  g.fillRect(0, 0, 1024, 320);
  const blob = (x, y, r, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  // Splats and stars.
  const splats = [[90, 80, 60, '#6EC6FF'], [960, 70, 50, '#2A9D8F'], [520, 280, 70, '#FF5FA2'], [300, 250, 40, '#FFC93C'], [780, 260, 45, '#E63946']];
  for (const [x, y, r, col] of splats) {
    blob(x, y, r, col);
    for (let k = 0; k < 7; k++) blob(x + Math.cos(k * 0.9) * r * 1.25, y + Math.sin(k * 0.9) * r * 1.25, r * 0.18, col);
  }
  // Bubble letters.
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = "700 150px 'Fredoka', ui-rounded, system-ui, sans-serif";
  g.lineWidth = 34;
  g.strokeStyle = '#1A1423';
  g.strokeText('TOPPING', 512, 110);
  g.lineWidth = 16;
  g.strokeStyle = '#FFFFFF';
  g.strokeText('TOPPING', 512, 110);
  g.fillStyle = '#FFC93C';
  g.fillText('TOPPING', 512, 110);
  g.font = "700 120px 'Fredoka', ui-rounded, system-ui, sans-serif";
  g.lineWidth = 30;
  g.strokeStyle = '#1A1423';
  g.strokeText('SPEED!', 560, 228);
  g.lineWidth = 14;
  g.strokeStyle = '#FFFFFF';
  g.strokeText('SPEED!', 560, 228);
  g.fillStyle = '#E63946';
  g.fillText('SPEED!', 560, 228);
  // A slice with sunglasses, zooming along.
  g.save();
  g.translate(170, 200);
  g.rotate(-0.3);
  g.fillStyle = '#FFD45E';
  g.strokeStyle = '#1A1423';
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(0, 90);
  g.lineTo(-60, -50);
  g.quadraticCurveTo(0, -80, 60, -50);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#1A1423';
  g.fillRect(-38, -20, 30, 14);
  g.fillRect(4, -20, 30, 14);
  g.fillRect(-8, -16, 12, 4);
  g.fillStyle = '#E63946';
  blob(-14, 30, 10, '#E63946');
  blob(18, 10, 9, '#E63946');
  g.restore();
  for (let k = 0; k < 3; k++) {
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(60 - k * 6, 150 + k * 30);
    g.lineTo(10 - k * 6, 160 + k * 30);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  const u = (f.u0 + f.u1) / 2;
  mesh.position.set(fx(f, u, 0.03), wh.y0 + 0.9 + H / 2, fz(f, u, 0.03));
  mesh.rotation.y = Math.PI - f.yaw;
  mesh.name = 'graffiti wall';
  kit.extraMeshes.push(mesh);
  f.used.push([f.u0, f.u1, wh.y0, wh.y0 + 9.4]);
}

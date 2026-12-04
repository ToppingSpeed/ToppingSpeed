// Topping Speed: Downtown Alleys (x -320..-40, z -320..-40).
// A 7 x 7 grid of 40 m blocks: 4-6 storey brick buildings split by 4 m alleys and
// narrow wall-kick chimneys, raised pavements, shops with bouncy awnings, fire
// escapes, drainpipes, AC units to climb, dumpsters, chain-link fences and water
// towers. Landmarks: the Night Owl Diner (neon), the subway entrance, the graffiti
// wall. 15 delivery doors: 10 street doors and 5 upstairs windows on fire escapes.
// Block layouts and heights come from the city's seeded generator.

import * as THREE from '../../../lib/three.module.js';
import { CONFIG } from '../../config.js';
import { faceOf, fx, fz, shade } from '../citykit.js';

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

  // ---------- Pass 1: buildings ----------
  const buildings = [];
  const faces = [];
  for (const bl of blocks) {
    const r = bl.inner;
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
    for (const rc of lay.rects) {
      let h = rc.h || Math.round((D.minHeight + R() * (D.maxHeight - D.minHeight)) * 2) / 2;
      const colour = rc.diner ? 0xe9e2d0 : rc.mural ? 0x7a5c58 : D.colours[Math.floor(R() * D.colours.length)];
      const bld = kit.building({
        x0: rc.x0, z0: rc.z0, x1: rc.x1, z1: rc.z1, y0: K, h, colour,
        parapet: rc.diner ? 0.4 : R() < 0.75 ? D.parapet : 0,
        cornice: !rc.diner && R() < 0.6,
        baseBand: rc.diner ? 0xe63946 : shade(colour, 0.7),
        tag: 'downtown building',
      });
      bld.diner = !!rc.diner;
      bld.mural = !!rc.mural;
      bl.buildings.push(bld);
      buildings.push(bld);
    }
    for (const fe of lay.fences) kit.chainFence(fe[0], fe[1], fe[2], fe[3], K);
    for (const bld of bl.buildings) {
      for (const side of ['n', 's', 'e', 'w']) {
        const f = bld.faces[side];
        f.kind = classify(f, bld, bl.buildings, r);
        f.slab = bl.slab;
        f.street = f.kind === 'street' ? streetFor(f, bl.slab) : null;
        faces.push(f);
      }
    }
  }

  // ---------- Pass 2: plan fire escapes and pick the delivery doors ----------
  const streetFaces = faces.filter((f) => f.kind === 'street' && f.street && !f.building.diner);
  for (const f of streetFaces) {
    const len = f.u1 - f.u0;
    const bld = f.building;
    if (len >= 11 && bld.roofY - bld.y0 >= 12 && !bld.mural && R() < D.fireEscapeChance) {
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

  // ---------- Pass 3: dress every face ----------
  let doorNo = 0;
  let flatNo = 0;
  let shopNo = 0;
  for (const f of faces) {
    const bld = f.building;
    const len = f.u1 - f.u0;
    const top = bld.roofY;
    if (f.kind === 'party') continue;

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
      // Ground floor: shop fronts with doors, awnings and a few signs.
      if (!bld.mural && !bld.diner) {
        const units = Math.max(1, Math.floor(len / 9));
        const uw = len / units;
        for (let k = 0; k < units; k++) {
          const uc = f.u0 + uw * (k + 0.5);
          const du = uc - uw / 2 + 1.4;
          if (!f.used.some((r) => du + 0.8 > r[0] && du - 0.8 < r[1] && r[2] < bld.y0 + 2.5)) {
            kit.staticDoor(f, du, bld.y0, { colour: [0x2a9d8f, 0x264653, 0x6d597a, 0xe63946][Math.floor(R() * 4)], noStep: false });
          }
          const wu = uc + 0.9;
          const ww = Math.min(uw - 3.4, 5.5);
          if (ww > 1.8 && !f.used.some((r) => wu + ww / 2 > r[0] && wu - ww / 2 < r[1] && r[2] < bld.y0 + 3.4 && r[3] > bld.y0 + 0.6)) {
            kit.shopWindow(f, wu, ww, bld.y0 + 0.6, 2.6);
            // A fruit stand or a trash can out front (breakables, Phase 5).
            const r5 = kit.rand5();
            if (r5 < D.fruitStandChance) kit.breakable('fruitStand', fx(f, wu, 1.5), bld.y0, fz(f, wu, 1.5), f.yaw);
            else if (r5 < D.fruitStandChance + D.trashCanChance) kit.breakable('trashCan', fx(f, wu + ww / 2, 1.2), bld.y0, fz(f, wu + ww / 2, 1.2), f.yaw);
            if (R() < D.awningChance) {
              const aw = Math.min(ww + 0.6, 6);
              if (!f.used.some((r) => wu + aw / 2 > r[0] && wu - aw / 2 < r[1] && r[2] < bld.y0 + 3.6 && r[3] > bld.y0 + 2.4)) {
                kit.awning(f, wu, aw, bld.y0, [0xe63946, 0x2a9d8f, 0xffc93c, 0x264653, 0xf4a261][Math.floor(R() * 5)]);
              }
            }
            if (shopNo < SHOPS.length && R() < 0.35 && len >= 10) {
              const su = wu;
              if (!f.used.some((r) => su + 2 > r[0] && su - 2 < r[1] && r[2] < bld.y0 + 4.4 && r[3] > bld.y0 + 3.4)) {
                kit.textSign(f, su, bld.y0 + 3.95, 4, 0.8, SHOPS[shopNo++], 'shop', 0.06);
              }
            }
          }
        }
      }
      // Drainpipe on a corner.
      if (R() < D.drainpipeChance) {
        const u = R() < 0.5 ? f.u0 + 0.35 : f.u1 - 0.35;
        if (!f.used.some((r) => u + 0.4 > r[0] && u - 0.4 < r[1])) kit.drainpipe(f, u, bld.y0, top, bld.parapetTop);
      }
      // Upper windows (none on the mural wall).
      if (!bld.mural) kit.windowGrid(f, { fromY: bld.y0 + D.groundFloor + 0.7, toY: top - 0.8 });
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
      if (!narrow && R() < D.acUnitChance) {
        // A zig-zag column of AC units: each one a jump and a mantle above the last.
        let u = f.u0 + 2 + R() * Math.max(0.5, len - 6);
        let s = 1;
        for (let y = bld.y0 + 2.7; y + 0.7 < top - 1.2; y += D.storey) {
          kit.acUnit(f, Math.max(f.u0 + 0.8, Math.min(f.u1 - 0.8, u)), y);
          u += s * 1.6;
          s = -s;
        }
      }
      if (!narrow && R() < 0.55) {
        const u = f.u0 + 1.5 + R() * Math.max(0.1, len - 3);
        if (!f.used.some((r) => u + 1.2 > r[0] && u - 1.2 < r[1] && r[2] < bld.y0 + 1.3)) {
          kit.dumpster(fx(f, u, 0.62), bld.y0, fz(f, u, 0.62), f.yaw);
          f.used.push([u - 1.1, u + 1.1, bld.y0, bld.y0 + 1.3]);
          // Crates and trash cans by the dumpster (breakables, Phase 5).
          const R5 = kit.rand5;
          const bu = u + (R5() < 0.5 ? -1.75 : 1.75);
          if (bu > f.u0 + 0.6 && bu < f.u1 - 0.6 && !f.used.some((r) => bu + 0.5 > r[0] && bu - 0.5 < r[1] && r[2] < bld.y0 + 1)) {
            kit.breakable(R5() < 0.55 ? 'crate' : 'trashCan', fx(f, bu, 0.55), bld.y0, fz(f, bu, 0.55), f.yaw);
            f.used.push([bu - 0.5, bu + 0.5, bld.y0, bld.y0 + 1]);
          }
        }
      }
      if (R() < D.drainpipeChance * 0.6) {
        const u = R() < 0.5 ? f.u0 + 0.4 : f.u1 - 0.4;
        if (!f.used.some((r) => u + 0.4 > r[0] && u - 0.4 < r[1])) kit.drainpipe(f, u, bld.y0, top, bld.parapetTop);
      }
      kit.windowGrid(f, { fromY: bld.y0 + D.groundFloor + 0.7, toY: top - 0.8, colGap: narrow ? 5 : 3.4, w: 1.1, h: 1.5 });
    }
  }

  // ---------- Roofs: water towers, stair huts, vents ----------
  for (const bld of buildings) {
    const w = bld.x1 - bld.x0;
    const d = bld.z1 - bld.z0;
    const y = bld.roofY;
    if (bld.diner) continue;
    // (Roof props keep clear of where ladders and drainpipes top out.)
    const wantTower = w >= 9 && d >= 9 && R() < D.waterTowerChance;
    const tx = bld.x0 + 2.6 + R() * (w - 5.2);
    const tz = bld.z0 + 2.6 + R() * (d - 5.2);
    if (wantTower && kit.roofFree(bld, tx - 2.1, tz - 2.1, tx + 2.1, tz + 2.1)) {
      kit.waterTower(tx, y, tz);
    } else if (w >= 6 && d >= 6 && R() < 0.6) {
      const hx = bld.x0 + 1 + R() * (w - 4.5);
      const hz = bld.z0 + 1 + R() * (d - 4.5);
      if (kit.roofFree(bld, hx, hz, hx + 2.6, hz + 2.6)) {
        kit.roofBox(hx, hz, hx + 2.6, hz + 2.6, y, 2.6, shade(bld.colour, 0.75), 'stair hut');
        kit.roofHatch(hx + 1.3, y, hz + 3.4, Math.PI);   // its door faces south
      }
    }
    const vents = Math.floor(R() * 3);
    for (let k = 0; k < vents; k++) {
      const vx = bld.x0 + 1 + R() * Math.max(0.1, w - 3);
      const vz = bld.z0 + 1 + R() * Math.max(0.1, d - 3);
      if (kit.roofFree(bld, vx, vz, vx + 1.4, vz + 1.0, 1.4)) kit.roofBox(vx, vz, vx + 1.4, vz + 1.0, y, 0.9, 0xd7d3cc, 'roof vent');
    }
  }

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

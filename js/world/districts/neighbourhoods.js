// Topping Speed: the Neighbourhoods (x -320..-40, z -40..200).
// Rows of two-storey houses with gable roofs you can run up, porches, garages,
// picket fences to vault and trampolines in the back gardens. Streets curve round
// their corners; two cul-de-sacs (Rosemary Close and Sage Close), the school and the
// community pool (on a raised deck: fall in and you're soggy). 30 delivery doors:
// porches (Grandma Rosa, Cat Lady Margo and others) and 3 upstairs windows over garages.

import { CONFIG } from '../../config.js';
import { RISE } from '../collision.js';
import { shade, faceOf } from '../citykit.js';

const CC = CONFIG.CITY;
const COL = CC.colours;
const NB = CC.neighbourhoods;

// Road network.
const NS_X = [-310, -180, -40];           // north-south roads
const NS_Z0 = -36;                         // they start at Pepperoni Parkway's south edge...
const NS_Z1 = 204;                         // ...and end at Harbour Road's far edge
const EW_Z = [0, 68, 136, 200];            // east-west roads
const EW_NAMES = ['Maple Row', 'Oregano Way', 'Basil Crescent', 'Harbour Road'];
const FILLET = 6;                          // m, radius of the curved road corners
const SIDEWALK = 0xb9b3bd;
const DRIVE = 0xcfc8c0;
const PATH = 0xd9cbb4;

// Lot rows: z range and which way the fronts face (towards their road).
const ROWS = [
  { z0: -34, z1: -6, face: 's', road: 0 },
  { z0: 6, z1: 34, face: 'n', road: 0 },
  { z0: 34, z1: 62, face: 's', road: 1 },
  { z0: 74, z1: 102, face: 'n', road: 1 },
  { z0: 102, z1: 130, face: 's', road: 2 },
  { z0: 142, z1: 170, face: 'n', road: 2 },
  { z0: 170, z1: 194, face: 's', road: 3 },
];
// Which x ranges of each row hold ordinary lots (the rest is school, pool, cul-de-sacs).
const ROW_RANGES = [
  [[-304, -186], [-174, -46]],
  [[-304, -186], [-174, -46]],
  [[-304, -186], [-174, -46]],
  [[-304, -276], [-204, -186]],
  [[-304, -276], [-204, -186]],
  [[-232, -186], [-174, -146], [-74, -46]],
  [[-232, -186], [-174, -146], [-74, -46]],
];

// A lot's local frame: a runs along the frontage, d goes from the front edge into the lot.
function lotFrame(lot) {
  const f = lot.face;
  const ns = f === 'n' || f === 's';
  const La = ns ? lot.x1 - lot.x0 : lot.z1 - lot.z0;
  const Ld = ns ? lot.z1 - lot.z0 : lot.x1 - lot.x0;
  const P = (a, d) => {
    switch (f) {
      case 's': return [lot.x0 + a, lot.z1 - d];
      case 'n': return [lot.x0 + a, lot.z0 + d];
      case 'e': return [lot.x1 - d, lot.z0 + a];
      default: return [lot.x0 + d, lot.z0 + a];
    }
  };
  const B = (a0, a1, d0, d1) => {
    const p = P(a0, d0);
    const q = P(a1, d1);
    return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
  };
  const A = { s: [1, 0], n: [1, 0], e: [0, 1], w: [0, 1] }[f];   // +a in world (x, z)
  const Dd = { s: [0, -1], n: [0, 1], e: [-1, 0], w: [1, 0] }[f]; // +d in world
  const riseIn = { s: RISE.NEG_Z, n: RISE.POS_Z, e: RISE.NEG_X, w: RISE.POS_X }[f];
  const riseOut = { s: RISE.POS_Z, n: RISE.NEG_Z, e: RISE.POS_X, w: RISE.NEG_X }[f];
  const yaw = { n: 0, e: Math.PI / 2, s: Math.PI, w: -Math.PI / 2 }[f];
  return { f, La, Ld, P, B, A, Dd, riseIn, riseOut, yaw };
}

// A gable roof: thin sloped slabs you see, solid wedges you collide with, and
// wall-coloured gable ends. Ridge runs along a.
function gableRoof(kit, F, a0, a1, dF, dB, yE, rise, wallColour, roofColour) {
  const b = kit.b;
  const ov = 0.45;
  const ovs = 0.3;
  const th = 0.16;
  const dm = (dF + dB) / 2;
  const yR = yE + rise;
  const slope = rise / (dm - dF);
  const yEo = yE - ov * slope;
  const df = dF - ov;
  const db = dB + ov;
  const A0 = a0 - ovs;
  const A1 = a1 + ovs;
  const W = (a, d, y) => {
    const p = F.P(a, d);
    return [p[0], y, p[1]];
  };
  const c = F.P((a0 + a1) / 2, dm);
  const batch = b._batch('city', c[0], c[1]);
  const fwd = [-F.Dd[0], 0, -F.Dd[1]];
  const back = [F.Dd[0], 0, F.Dd[1]];
  const left = [-F.A[0], 0, -F.A[1]];
  const right = [F.A[0], 0, F.A[1]];
  b._setColour(roofColour);
  // Front and back slopes (top, underside, edges).
  for (const [d0, d1, y0, y1, out] of [[df, dm, yEo, yR, fwd], [db, dm, yEo, yR, back]]) {
    const t0 = W(A0, d0, y0), t1 = W(A1, d0, y0), t2 = W(A1, d1, y1), t3 = W(A0, d1, y1);
    b._quad(batch, t0, t1, t2, t3, 0, 1, 0);
    const u0 = W(A0, d0, y0 - th), u1 = W(A1, d0, y0 - th), u2 = W(A1, d1, y1 - th), u3 = W(A0, d1, y1 - th);
    b._quad(batch, u0, u1, u2, u3, 0, -1, 0);
    b._quad(batch, t0, t1, u1, u0, out[0], 0, out[2]);
    b._quad(batch, t0, t3, u3, u0, left[0], 0, left[2]);
    b._quad(batch, t1, t2, u2, u1, right[0], 0, right[2]);
  }
  // Ridge cap.
  b._setColour(shade(roofColour, 0.75));
  const r0 = W(A0 - 0.05, dm, yR + 0.08), r1 = W(A1 + 0.05, dm, yR + 0.08);
  const rb = [Math.min(r0[0], r1[0]) - 0.12, Math.min(r0[2], r1[2]) - 0.12, Math.max(r0[0], r1[0]) + 0.12, Math.max(r0[2], r1[2]) + 0.12];
  b.box(rb[0], yR - 0.12, rb[1], rb[2], yR + 0.1, rb[3], 'city', { colour: shade(roofColour, 0.75), collide: false });
  // Gable ends.
  b._setColour(wallColour);
  b._tri(batch, W(a0, dF, yE), W(a0, dB, yE), W(a0, dm, yR - 0.05), left[0], 0, left[2]);
  b._tri(batch, W(a1, dF, yE), W(a1, dB, yE), W(a1, dm, yR - 0.05), right[0], 0, right[2]);
  // Colliders: two wedges meeting at the ridge.
  const fb = F.B(A0, A1, df, dm);
  b.ramp(fb[0], yEo - 0.35, fb[1], fb[2], yR, fb[3], F.riseIn, null, { lowY: yEo, tag: 'roof' });
  const bb = F.B(A0, A1, dm, db);
  b.ramp(bb[0], yEo - 0.35, bb[1], bb[2], yR, bb[3], F.riseOut, null, { lowY: yEo, tag: 'roof' });
  return { yR, yEo, dm };
}

export function buildNeighbourhoods(kit) {
  const b = kit.b;
  const R = kit.rand;
  const y0 = 0;

  // ---------- Roads, curved corners and pavements ----------
  for (const x of NS_X) {
    kit.road(x - 4, NS_Z0, x + 4, NS_Z1);
    kit.centreLine(x, NS_Z0, x, NS_Z1);
  }
  for (const z of EW_Z) {
    kit.road(-314, z - 4, -36, z + 4);
    kit.centreLine(-306, z, -44, z);
  }
  // Junction corners: (x, z, dx, dz) where the corner has a pavement on both legs.
  const corners = [];
  const junctionZ = [NS_Z0 - 0, ...EW_Z];
  for (const x of NS_X) {
    for (const z of junctionZ) {
      const top = z === NS_Z0;
      for (const dx of [-1, 1]) {
        if (x === -310 && dx < 0) continue;      // the city edge
        if (x === -40 && dx > 0) continue;       // HQ / Old Town side
        for (const dz of [-1, 1]) {
          if (top && dz < 0) continue;
          if (z === 200 && dz > 0) continue;     // Waterfront side (Phase 7a)
          const cx = x + dx * 4;
          const cz = top ? NS_Z0 : z + dz * 4;
          corners.push([cx, cz, dx, dz]);
        }
      }
    }
  }
  for (const [cx, cz, dx, dz] of corners) {
    kit.fillet(cx, cz, dx, dz, FILLET, y0, COL.asphalt);
    // The pavement follows the curve: a quarter ring just inside the fillet's circle.
    const ccx = cx + dx * FILLET;
    const ccz = cz + dz * FILLET;
    const a0 = Math.atan2(0, -dx);
    const a1 = Math.atan2(-dz, 0);
    let da = a1 - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    b.disc(ccx, ccz, FILLET, y0 + 0.01, 'paint', SIDEWALK, { inner: FILLET - 2, a0, a1: a0 + da, segments: 8 });
  }
  // Straight pavements between the corners (with gaps where the cul-de-sacs join).
  const gapsEW = { '68:s': [[-244 - FILLET, -236 + FILLET]], '136:s': [[-114 - FILLET, -106 + FILLET]] };
  const strip = (x0, z0, x1, z1) => {
    if (x1 - x0 > 0.1 && z1 - z0 > 0.1) {
      b.rect(x0, z0, x1, z1, y0 + 0.01, 'paint', SIDEWALK);
      kit.mapRect(x0, z0, x1, z1, SIDEWALK, 1);
    }
  };
  const segX = [[-306, -184], [-176, -44]];
  for (const z of EW_Z) {
    for (const side of [-1, 1]) {
      if (z === 200 && side > 0) continue;
      const za = side < 0 ? z - 6 : z + 4;
      for (const [sx0, sx1] of segX) {
        let pieces = [[sx0 + FILLET, sx1 - FILLET]];
        const gaps = gapsEW[z + ':' + (side > 0 ? 's' : 'n')] || [];
        for (const [g0, g1] of gaps) {
          const next = [];
          for (const [p0, p1] of pieces) {
            if (g1 <= p0 || g0 >= p1) next.push([p0, p1]);
            else {
              if (g0 > p0) next.push([p0, g0]);
              if (g1 < p1) next.push([g1, p1]);
            }
          }
          pieces = next;
        }
        for (const [p0, p1] of pieces) strip(p0, za, p1, za + 2);
      }
    }
  }
  const segZ = [[NS_Z0, -4], [4, 64], [72, 132], [140, 196]];
  for (const x of NS_X) {
    for (const side of [-1, 1]) {
      if (x === -310 && side < 0) continue;
      if (x === -40 && side > 0) continue;
      const xa = side < 0 ? x - 6 : x + 4;
      for (const [sz0, sz1] of segZ) strip(xa, sz0 + FILLET, xa + 2, sz1 - FILLET);
    }
  }
  // Grass strip at the city edge.
  kit.fence(-318, NS_Z0, -318, 196, y0, { height: 1.1 });

  // ---------- Lots ----------
  const lots = [];
  ROWS.forEach((row, ri) => {
    for (const [x0, x1] of ROW_RANGES[ri]) {
      const len = x1 - x0;
      const n = Math.max(1, Math.floor(len / NB.lotWidth));
      const w = len / n;
      for (let k = 0; k < n; k++) {
        lots.push({ x0: x0 + w * k, x1: x0 + w * (k + 1), z0: row.z0, z1: row.z1, face: row.face, street: EW_NAMES[row.road], row: ri, first: k === 0, last: k === n - 1 });
      }
    }
  });
  // The cul-de-sacs' lots.
  const closes = [
    { name: 'Rosemary Close', x0: -276, x1: -204, z0: 74, z1: 130, stubX: -240, roadZ: 72, circleZ: 104 },
    { name: 'Sage Close', x0: -146, x1: -74, z0: 142, z1: 194, stubX: -110, roadZ: 140, circleZ: 168 },
  ];
  for (const c of closes) {
    const midZ = (c.z0 + c.z1) / 2;
    lots.push({ x0: c.x0, x1: c.x0 + 24, z0: c.z0, z1: midZ, face: 'e', street: c.name, close: true, first: true, last: false });
    lots.push({ x0: c.x0, x1: c.x0 + 24, z0: midZ, z1: c.z1, face: 'e', street: c.name, close: true, first: false, last: true });
    lots.push({ x0: c.x1 - 24, x1: c.x1, z0: c.z0, z1: midZ, face: 'w', street: c.name, close: true, first: true, last: false });
    lots.push({ x0: c.x1 - 24, x1: c.x1, z0: midZ, z1: c.z1, face: 'w', street: c.name, close: true, first: false, last: true });
    lots.push({ x0: c.x0 + 24, x1: c.x1 - 24, z0: c.circleZ + 12, z1: c.z1, face: 'n', street: c.name, close: true, end: true, first: true, last: true });
    buildClose(kit, c);
  }

  // ---------- Pick the 30 delivery doors (spread out) ----------
  const order = lots.map((l, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const k = Math.floor(R() * (i + 1));
    [order[i], order[k]] = [order[k], order[i]];
  }
  const picked = [];
  for (const spread of [34, 26, 18, 0]) {
    for (const i of order) {
      if (picked.length >= 30) break;
      if (picked.includes(i)) continue;
      const l = lots[i];
      const cx = (l.x0 + l.x1) / 2;
      const cz = (l.z0 + l.z1) / 2;
      if (picked.some((j) => {
        const m = lots[j];
        const dx = (m.x0 + m.x1) / 2 - cx;
        const dz = (m.z0 + m.z1) / 2 - cz;
        return dx * dx + dz * dz < spread * spread;
      })) continue;
      picked.push(i);
    }
  }
  picked.sort((p, q) => p - q);
  const deliveries = new Map();
  let nRosa = 0, nMargo = 0, nWin = 0;
  for (let k = 0; k < picked.length; k++) {
    let customers = [];
    let type = 'door';
    const r = k % 6;
    if (r === 0 && nRosa < 5) { customers = ['rosa']; nRosa++; }
    else if (r === 3 && nMargo < 5) { customers = ['margo']; nMargo++; }
    else if (r === 5 && nWin < 3 && lots[picked[k]].x1 - lots[picked[k]].x0 >= 20 && !lots[picked[k]].end) { type = 'window'; customers = ['gamerKid']; nWin++; }
    deliveries.set(picked[k], { type, customers, n: k + 1 });
  }

  // ---------- Houses ----------
  const numbers = {};
  lots.forEach((lot, i) => buildHouse(kit, lot, deliveries.get(i), numbers, R));

  // ---------- Fences between back gardens ----------
  for (const lot of lots) {
    const F = lotFrame(lot);
    const front = lot.end ? 3 : 7;
    // The right-hand side fence (and the left one for the first lot in a run), from the
    // house front line to the back; the back fence along the whole lot.
    const fence = (a0, d0, a1, d1) => {
      const p = F.P(a0, d0);
      const q = F.P(a1, d1);
      kit.fence(p[0], p[1], q[0], q[1], y0);
    };
    if (!lot.end) {
      fence(F.La, front, F.La, F.Ld);
      if (lot.first) fence(0, front, 0, F.Ld);
    }
    // Rows back to back share one back fence (the north-facing row draws it).
    const backShared = lot.row === 2 || lot.row === 4 || lot.row === 6;
    if (!backShared) fence(0, F.Ld - 0.15, F.La, F.Ld - 0.15);
  }

  // ---------- Street trees and lights ----------
  for (const z of EW_Z) {
    for (const side of [-1, 1]) {
      if (z === 200 && side > 0) continue;
      const zl = side < 0 ? z - 5.4 : z + 5.4;
      for (const [sx0, sx1] of segX) {
        for (let x = sx0 + 14; x < sx1 - 10; x += 30) kit.streetlight(x, y0, zl, 0, -side);
        for (let x = sx0 + 28; x < sx1 - 10; x += 30) kit.tree(x, y0, side < 0 ? z - 7.2 : z + 7.2, 0.9);
      }
    }
  }
  for (const x of NS_X) {
    for (const side of [-1, 1]) {
      if (x === -310 && side < 0) continue;
      if (x === -40 && side > 0) continue;
      const xl = side < 0 ? x - 5.4 : x + 5.4;
      for (const [sz0, sz1] of segZ) for (let z = sz0 + 14; z < sz1 - 8; z += 30) kit.streetlight(xl, y0, z, -side, 0);
    }
  }

  // ---------- School and pool ----------
  buildSchool(kit);
  buildPool(kit);

  kit.tp('Neighbourhoods: Maple Row', -240, y0, 0, Math.PI / 2);
  kit.tp('Neighbourhoods: Rosemary Close', -240, y0, 78, Math.PI);
  kit.tp('Neighbourhoods: Sage Close', -110, y0, 146, Math.PI);
  kit.tp('Neighbourhoods: school', -130, y0, 76, Math.PI);
  kit.tp('Neighbourhoods: pool', -268, y0, 140, Math.PI);
  const tramp = kit.trampolines[Math.floor(kit.trampolines.length / 3)];
  if (tramp) kit.tp('Neighbourhoods: trampoline garden', tramp.x + 3, y0, tramp.z + 0.5, -Math.PI / 2);
  return { lots };
}

// ---------- One house on a lot ----------

function buildHouse(kit, lot, delivery, numbers, R) {
  const b = kit.b;
  const F = lotFrame(lot);
  const y0 = 0;
  const hw = NB.houseWidth[0] + R() * (NB.houseWidth[1] - NB.houseWidth[0]);
  const hd = NB.houseDepth[0] + R() * (NB.houseDepth[1] - NB.houseDepth[0]);
  const wallH = NB.wallHeight[0] + R() * (NB.wallHeight[1] - NB.wallHeight[0]);
  const rise = NB.roofRise[0] + R() * (NB.roofRise[1] - NB.roofRise[0]);
  const wall = NB.houseColours[Math.floor(R() * NB.houseColours.length)];
  const roof = NB.roofColours[Math.floor(R() * NB.roofColours.length)];
  const doorColour = NB.doorColours[Math.floor(R() * NB.doorColours.length)];
  const setback = lot.end ? 1.5 : NB.setback;
  const dF = 2 + setback;                        // front wall
  const dB = Math.min(dF + hd, F.Ld - 4);        // back wall (keep a garden)
  const garageW = 6;
  const wantsGarage = !lot.end && F.La >= 19.5 && (delivery && delivery.type === 'window' ? true : R() < 0.7);
  const garageLeft = R() < 0.5;
  const pad = (F.La - hw - (wantsGarage ? garageW + 0.6 : 0)) / 2;
  const a0 = Math.max(1.2, pad + (wantsGarage && garageLeft ? garageW + 0.6 : 0));
  const a1 = Math.min(F.La - 1.2, a0 + hw);

  // Walls.
  const box = F.B(a0, a1, dF, dB);
  const house = kit.building({ x0: box[0], z0: box[1], x1: box[2], z1: box[3], y0, h: wallH, colour: wall, roofColour: null, parapet: 0, tag: 'house', map: shade(wall, 0.78) });
  const frontFace = house.faces[F.f];
  gableRoof(kit, F, a0, a1, dF, dB, wallH, rise, wall, roof);
  // Chimney.
  const ca = R() < 0.5 ? a0 + 1.2 : a1 - 2.0;
  const cb = F.B(ca, ca + 0.8, dF + (dB - dF) * 0.6, dF + (dB - dF) * 0.6 + 0.8);
  b.box(cb[0], wallH, cb[1], cb[2], wallH + rise + 1.0, cb[3], 'city', { colour: 0x9c4f3f, tag: 'chimney' });

  // Porch with a roof on two posts.
  const am = (a0 + a1) / 2;
  const doorA = am + (R() - 0.5) * (hw * 0.35);
  const P = NB.porchHeight;
  const pa0 = Math.max(a0 + 0.3, doorA - 2.4);
  const pa1 = Math.min(a1 - 0.3, doorA + 2.4);
  const pb = F.B(pa0, pa1, dF - NB.porchDepth, dF);
  b.box(pb[0], y0, pb[1], pb[2], y0 + P, pb[3], 'city', { colour: 0xd9cbb4, noBottom: true, tag: 'porch' });
  const pr = F.B(pa0 - 0.2, pa1 + 0.2, dF - NB.porchDepth - 0.3, dF);
  b.box(pr[0], y0 + 2.95, pr[1], pr[2], y0 + 3.15, pr[3], 'city', { colour: shade(roof, 1.1), tag: 'porch roof' });
  for (const pa of [pa0 + 0.15, pa1 - 0.15]) {
    const pp = F.B(pa - 0.08, pa + 0.08, dF - NB.porchDepth + 0.1, dF - NB.porchDepth + 0.26);
    b.box(pp[0], y0 + P, pp[1], pp[2], y0 + 2.95, pp[3], 'city', { colour: 0xf4f1e8, collide: false });
  }
  // Path to the pavement.
  const pathB = F.B(doorA - 0.6, doorA + 0.6, lot.close ? 0 : 2, dF - NB.porchDepth);
  b.rect(pathB[0], pathB[1], pathB[2], pathB[3], y0 + 0.005, 'road', PATH);

  // Phase 5: a hedge to hide in beside the path, and a trash can out by the pavement.
  const R5 = kit.rand5;
  const ns = F.f === 'n' || F.f === 's';
  if (!lot.close && dF - NB.porchDepth > 4 && R5() < NB.hedgeChance) {
    const ha = doorA < F.La / 2 ? doorA + 2.4 : doorA - 2.4;
    if (ha > 1.6 && ha < F.La - 1.6) {
      const hp = F.P(ha, 3.1);
      kit.hedge(hp[0], y0, hp[1], ns, 2.2);
    }
  }
  if (R5() < NB.trashCanChance) {
    const ta = doorA + (R5() < 0.5 ? -1.4 : 1.4);
    const tp = F.P(ta, lot.close ? 0.8 : 2.6);
    kit.breakable('trashCan', tp[0], y0, tp[1], F.yaw);
  }

  // Front door (a delivery door if picked), with a house number on every house.
  const key = lot.street;
  numbers[key] = (numbers[key] || 0) + 1;
  const number = lot.close ? numbers[key] : numbers[key] * 2 - (F.f === 'n' || F.f === 'w' ? 0 : 1);
  const doorU = F.P(doorA, dF)[F.f === 'n' || F.f === 's' ? 0 : 1];
  const isWindow = delivery && delivery.type === 'window';
  if (delivery && !isWindow) {
    kit.addDoor(frontFace, doorU, y0 + P, {
      id: 'nb-' + String(delivery.n).padStart(2, '0'), type: 'door', number, street: lot.street,
      colour: doorColour, customers: delivery.customers, zoneOffset: 1.9,
    });
  } else {
    kit.staticDoor(frontFace, doorU, y0 + P, { colour: doorColour, number });
  }

  // Garage beside the house, with a flat roof to climb from.
  let garage = null;
  if (wantsGarage) {
    const ga0 = garageLeft ? a0 - garageW : a1;
    const ga1 = ga0 + garageW;
    const gd0 = dF + 1.0;
    const gd1 = Math.min(dF + 8, dB);
    const gb = F.B(ga0, ga1, gd0, gd1);
    const gh = NB.garageHeight;
    b.box(gb[0], y0, gb[1], gb[2], y0 + gh, gb[3], 'city', { colour: shade(wall, 0.92), noBottom: true, tag: 'garage' });
    b.rect(gb[0] + 0.02, gb[1] + 0.02, gb[2] - 0.02, gb[3] - 0.02, y0 + gh + 0.02, 'city', 0x6c7086);
    // Garage door (a ribbed panel) and the drive.
    const gdB = F.B(ga0 + 0.7, ga1 - 0.7, gd0 - 0.04, gd0);
    b.box(gdB[0], y0, gdB[1], gdB[2], y0 + 2.4, gdB[3], 'city', { colour: 0xe9e2d0, collide: false });
    for (let k = 1; k < 5; k++) {
      const rb = F.B(ga0 + 0.7, ga1 - 0.7, gd0 - 0.06, gd0 - 0.04);
      b.box(rb[0], y0 + k * 0.48 - 0.03, rb[1], rb[2], y0 + k * 0.48 + 0.03, rb[3], 'city', { colour: 0xb9b3bd, collide: false });
    }
    const dr = F.B(ga0 + 0.4, ga1 - 0.4, lot.close ? 0 : 2, gd0);
    b.rect(dr[0], dr[1], dr[2], dr[3], y0 + 0.005, 'road', DRIVE);
    garage = { a0: ga0, a1: ga1, d0: gd0, d1: gd1, top: y0 + gh };
  }

  // Upstairs window delivery: on the house side over the garage roof.
  if (isWindow && garage) {
    const sideFace = house.faces[garageLeft ? sideOf(F.f, 'left') : sideOf(F.f, 'right')];
    const dMid = (garage.d0 + garage.d1) / 2;
    const p = F.P(garageLeft ? a0 : a1, dMid);
    const u = sideFace.axis === 'z' ? p[0] : p[1];
    kit.addDoor(sideFace, u, garage.top, {
      id: 'nb-' + String(delivery.n).padStart(2, '0'), type: 'window', number, street: lot.street,
      name: 'Upstairs, ' + number + ' ' + lot.street, customers: delivery.customers, zoneOffset: 1.4,
    });
  } else if (isWindow) {
    // No garage after all: make it a front door.
    kit.addDoor(frontFace, doorU + 2.5, y0, { id: 'nb-' + String(delivery.n).padStart(2, '0'), type: 'door', number, street: lot.street, colour: doorColour, customers: delivery.customers });
  }

  // Windows: two floors front, back and sides.
  const lowY = y0 + 1.0;
  const upY = y0 + wallH * 0.55 + 0.45;
  for (const side of ['n', 's', 'e', 'w']) {
    const f = house.faces[side];
    const front = side === F.f;
    kit.windowGrid(f, { fromY: lowY, toY: lowY + 1.55, rowGap: 9, colGap: front ? 2.8 : 3.4, w: 1.2, h: 1.5, margin: 1.0 });
    kit.windowGrid(f, { fromY: upY, toY: upY + 1.45, rowGap: 9, colGap: front ? 2.8 : 3.4, w: 1.2, h: 1.4, margin: 1.0 });
  }

  // Back garden: a trampoline (often) and a tree.
  const gardenD0 = dB + 1.5;
  const gardenD1 = F.Ld - 1.5;
  if (gardenD1 - gardenD0 > 4 && !lot.end) {
    if (R() < NB.trampolineChance) {
      const tp = F.P(F.La * (0.3 + R() * 0.4), (gardenD0 + gardenD1) / 2);
      kit.trampoline(tp[0], y0, tp[1]);
    }
    if (R() < 0.6) {
      const tr = F.P(R() < 0.5 ? 1.8 : F.La - 1.8, gardenD1 - 0.6);
      kit.tree(tr[0], y0, tr[1], 0.8 + R() * 0.35);
    }
  }
  // A front-garden tree now and then.
  if (!lot.close && R() < 0.3) {
    const tr = F.P(a1 + 1.6 < F.La - 1 ? a1 + 1.6 : 1.5, 3.6);
    kit.tree(tr[0], y0, tr[1], 0.75);
  }
}

// The house side at a = 0 ('left') or at the far end of a ('right'). a runs along +x
// on north- and south-facing lots and along +z on east- and west-facing ones.
function sideOf(front, which) {
  const ns = front === 'n' || front === 's';
  if (which === 'left') return ns ? 'w' : 'n';
  return ns ? 'e' : 's';
}

// ---------- Cul-de-sacs ----------

function buildClose(kit, c) {
  const b = kit.b;
  // Stub road from the main road to the turning circle.
  kit.road(c.stubX - 4, c.roadZ, c.stubX + 4, c.circleZ);
  b.disc(c.stubX, c.circleZ, 10, 0.005, 'road', COL.asphalt, { segments: 36 });
  kit.mapDisc(c.stubX, c.circleZ, 10, COL.asphalt, 1);
  kit.fillet(c.stubX - 4, c.roadZ, -1, 1, 5, 0, COL.asphalt);
  kit.fillet(c.stubX + 4, c.roadZ, 1, 1, 5, 0, COL.asphalt);
  // A planted island in the middle of the circle.
  b.box(c.stubX - 2.5, 0, c.circleZ - 2.5, c.stubX + 2.5, 0.35, c.circleZ + 2.5, 'city', { colour: 0xb9b3bd, tag: 'island' });
  b.rect(c.stubX - 2.2, c.circleZ - 2.2, c.stubX + 2.2, c.circleZ + 2.2, 0.37, 'city', 0x5d9a4b);
  kit.tree(c.stubX, 0.35, c.circleZ, 1.1);
  // Street sign at the entrance.
  const sf = faceOf({ x0: c.stubX + 5, z0: c.roadZ + 1.5, x1: c.stubX + 7, z1: c.roadZ + 1.6, y0: 0, top: 3 }, 'n');
  b.box(c.stubX + 6 - 0.06, 0, c.roadZ + 1.5, c.stubX + 6 + 0.06, 2.6, c.roadZ + 1.62, 'city', { colour: 0x2b2d42, collide: false });
  kit.textSign(sf, c.stubX + 6, 2.6, 2.4, 0.5, c.name.toUpperCase(), 'street', 0.04);
  kit.streetlight(c.stubX - 5.5, 0, c.circleZ - 13, 1, 0);
}

// ---------- School ----------

function buildSchool(kit) {
  const b = kit.b;
  const y = 0;
  const school = kit.building({ x0: -160, z0: 82, x1: -100, z1: 100, y0: y, h: 8.5, colour: 0xe9c46a, parapet: 0.6, cornice: true, baseBand: 0xb5523b, tag: 'school', map: 0xd9a441 });
  const f = school.faces.n;
  kit.staticDoor(f, -130, y, { colour: 0xe63946 });
  kit.staticDoor(f, -128.4, y, { colour: 0xe63946, noStep: true });
  kit.textSign(f, -129.2, y + 3.4, 8, 1.2, 'CRUST CITY SCHOOL', 'shop', 0.08);
  kit.signs[kit.signs.length - 1].border = '#2A9D8F';
  kit.awning(f, -142, 6, y, 0x2a9d8f);
  kit.awning(f, -117, 6, y, 0x2a9d8f);
  for (const side of ['n', 's', 'e', 'w']) {
    kit.windowGrid(school.faces[side], { fromY: y + 1.0, toY: y + 7.4, rowGap: 3.8, colGap: 3.2, w: 2.0, h: 1.7 });
  }
  kit.drainpipe(school.faces.e, 84, y, school.roofY, school.parapetTop);
  kit.ladder(school.faces.s, -104, y, school.roofY, school.parapetTop, { name: 'school roof ladder' });
  kit.roofBox(-150, 86, -146, 90, school.roofY, 2.2, 0xb5523b, 'stair hut');
  // Playground: court lines, a climbing frame and goals.
  b.rect(-160, 104, -100, 128, 0.006, 'road', 0x8e6f5a);
  kit.mapRect(-160, 104, -100, 128, 0x8e6f5a, 1);
  const line = (x0, z0, x1, z1) => b.rect(x0, z0, x1, z1, 0.012, 'paint', 0xf4f1e8);
  line(-156, 107, -130, 107.2); line(-156, 124.8, -130, 125); line(-156, 107, -155.8, 125); line(-130.2, 107, -130, 125); line(-143.1, 107, -142.9, 125);
  b.disc(-143, 116, 3, 0.012, 'paint', 0xf4f1e8, { inner: 2.8, segments: 24 });
  // Climbing frame: platforms at 1.2 / 2.4 m and a bar to swing under.
  const cx = -116, cz = 116;
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) b.box(cx + dx - 0.1, 0, cz + dz - 0.1, cx + dx + 0.1, 3.2, cz + dz + 0.1, 'city', { colour: 0xe63946, collide: false });
  b.box(cx - 2.1, 1.1, cz - 2.1, cx, 1.25, cz + 2.1, 'city', { colour: 0xffc93c, tag: 'climbing frame' });
  b.box(cx, 2.3, cz - 2.1, cx + 2.1, 2.45, cz + 2.1, 'city', { colour: 0x2a9d8f, tag: 'climbing frame' });
  b.ramp(cx + 2.1, 0, cz - 1, cx + 5.6, 2.4, cz + 1, RISE.NEG_X, 'city', { colour: 0x6ec6ff, tag: 'slide' });
  // Chain-link fence round the playground's three outer sides.
  kit.chainFence(-172, 129.5, -48, 129.5, y);
  kit.chainFence(-172, 102, -172, 129.5, y);
  kit.chainFence(-48, 102, -48, 129.5, y);
  for (const [x, z] of [[-168, 80], [-92, 80], [-168, 96], [-92, 96]]) kit.tree(x, y, z, 1.0);
}

// ---------- Community pool (on a raised deck) ----------

function buildPool(kit) {
  const b = kit.b;
  const deckY = 1.15;                   // vault up onto it
  const X0 = -300, X1 = -238, Z0 = 146, Z1 = 190;
  const px0 = -290, px1 = -258, pz0 = 156, pz1 = 178;
  const tile = 0xe8e2d0;
  // Deck: four slabs round the basin.
  b.box(X0, 0, Z0, X1, deckY, pz0, 'city', { colour: tile, noBottom: true, tag: 'pool deck' });
  b.box(X0, 0, pz1, X1, deckY, Z1, 'city', { colour: tile, noBottom: true, tag: 'pool deck' });
  b.box(X0, 0, pz0, px0, deckY, pz1, 'city', { colour: tile, noBottom: true, tag: 'pool deck' });
  b.box(px1, 0, pz0, X1, deckY, pz1, 'city', { colour: tile, noBottom: true, tag: 'pool deck' });
  // Basin walls (inside faces), floor and water.
  b.box(px0, 0, pz0, px1, 0.05, pz1, 'city', { colour: 0x4fa3d1, tag: 'pool floor' });
  b.rect(px0, pz0, px1, pz1, deckY - 0.25, 'city', 0x3f8fc7);
  const respawns = [];
  for (let x = px0 + 4; x < px1; x += 8) {
    respawns.push({ x, y: deckY, z: pz0 - 1.6, yaw: Math.PI });
    respawns.push({ x, y: deckY, z: pz1 + 1.6, yaw: 0 });
  }
  respawns.push({ x: px0 - 1.6, y: deckY, z: (pz0 + pz1) / 2, yaw: Math.PI / 2 });
  respawns.push({ x: px1 + 1.6, y: deckY, z: (pz0 + pz1) / 2, yaw: -Math.PI / 2 });
  b.water(px0, pz0, px1, pz1, deckY - 0.25, 0, respawns, { colour: 0x5fc2ee, opacity: 0.7 });
  kit.mapRect(X0, Z0, X1, Z1, tile, 2);
  kit.mapRect(px0, pz0, px1, pz1, 0x5fc2ee, 3);
  // Lane ropes.
  for (let z = pz0 + 4.4; z < pz1 - 1; z += 4.4) b.box(px0, deckY - 0.27, z - 0.05, px1, deckY - 0.2, z + 0.05, 'city', { colour: 0xe63946, collide: false });
  // Steps up to the deck at the entrance (north side, from Basil Crescent).
  for (let k = 0; k < 3; k++) b.box(-276, 0, Z0 - 1.2 + k * 0.4, -262, (k + 1) * (deckY / 3), Z0 + 0.01, 'city', { colour: 0xd9cbb4, tag: 'pool steps' });
  // Diving board, lifeguard chair and the clubhouse.
  b.box(-275.5, deckY, pz1 - 0.2, -274.5, deckY + 0.6, pz1 + 1.2, 'city', { colour: 0xd7d3cc, tag: 'diving board base' });
  b.box(-275.4, deckY + 0.5, pz1 - 3.5, -274.6, deckY + 0.62, pz1, 'city', { colour: 0x6ec6ff, tag: 'diving board' });
  for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) b.box(-254 + dx - 0.06, deckY, 152 + dz - 0.06, -254 + dx + 0.06, deckY + 2.4, 152 + dz + 0.06, 'city', { colour: 0xf4f1e8, collide: false });
  b.box(-254.8, deckY + 2.4, 151.2, -253.2, deckY + 2.55, 152.8, 'city', { colour: 0xe63946, tag: 'lifeguard chair' });
  const club = kit.building({ x0: -300, z0: 180, x1: -284, z1: 190, y0: deckY, h: 4, colour: 0xa8dadc, parapet: 0.4, baseBand: 0x457b9d, tag: 'pool clubhouse' });
  kit.staticDoor(club.faces.n, -292, deckY, { colour: 0xffc93c });
  kit.windowGrid(club.faces.n, { fromY: deckY + 1.1, toY: deckY + 3.0, colGap: 3, w: 1.6, h: 1.3 });
  kit.textSign(club.faces.e, 185, deckY + 2.6, 4.6, 0.9, 'COMMUNITY POOL', 'shop', 0.06);
  // Fence round the deck (vault it), loungers.
  kit.fence(X0, Z0 + 0.1, -276.2, Z0 + 0.1, deckY);
  kit.fence(-261.8, Z0 + 0.1, X1, Z0 + 0.1, deckY);
  kit.fence(X1 - 0.1, Z0, X1 - 0.1, Z1, deckY);
  kit.fence(X0 + 0.1, Z0, X0 + 0.1, 180, deckY);
  for (let x = -256; x < -242; x += 3) b.box(x, deckY, 182, x + 1.6, deckY + 0.35, 186, 'city', { colour: 0xffc93c, tag: 'lounger' });
  for (const [x, z] of [[-244, 150], [-244, 186], [-298, 150]]) kit.tree(x, deckY, z, 0.9);
}

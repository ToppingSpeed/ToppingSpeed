// Topping Speed: HQ Plaza (x -40..40, z -40..40).
// Hot Slice HQ with its pick-up pad and the giant spinning pizza on the roof (seen
// from anywhere in the city), a fountain, a phone booth, the tutorial cones and a
// few shops with bouncy awnings round a paved square. No delivery doors here.

import { CONFIG } from '../../config.js';
import { shade } from '../citykit.js';
import { makePizzaSign } from '../objects.js';

const CC = CONFIG.CITY;
const COL = CC.colours;
const HQ = CC.hq;
const K = CC.kerb;

export function buildHqPlaza(kit) {
  const b = kit.b;

  // ---------- Streets on the east and south sides ----------
  kit.road(36, -44, 44, 44);         // east street (x = 40)
  kit.road(-44, 36, 44, 44);         // south street (z = 40)
  kit.centreLine(40, -36, 40, 36);
  kit.centreLine(-36, 40, 36, 40);
  kit.crossing(0, 40, true, 8);      // Crust Avenue meets the plaza
  kit.crossing(-40, 0, false, 8);

  // ---------- The square: one raised paved slab ----------
  kit.slab(-36, -36, 36, 36, K, COL.plaza);
  // Paving pattern: a darker cross of paths and a ring round the fountain.
  const y = K + 0.01;
  b.rect(-36, -1.5, 36, 1.5, y, 'paint', COL.plazaDark);
  b.rect(-1.5, -36, 1.5, 36, y, 'paint', COL.plazaDark);
  b.disc(6, 6, 11, y, 'paint', COL.plazaDark, { inner: 9.5, segments: 40 });

  // ---------- Hot Slice HQ ----------
  const H = HQ.buildingHeight;
  const hq = kit.building({
    x0: -32, z0: -32, x1: -6, z1: -14, y0: K, h: H, colour: CONFIG.COLOURS.tomato, roofColour: COL.roofTar,
    parapet: 0.6, cornice: true, baseBand: 0x8e2a33, tag: 'Hot Slice HQ', map: 0xe63946,
  });
  const front = hq.faces.s;
  // The front door (not a delivery door) between two big shop windows, with awnings.
  kit.staticDoor(front, -19, K, { colour: 0xffc93c, matColour: 0xffc93c });
  kit.shopWindow(front, -26, 7, K + 0.6, 3.0);
  kit.shopWindow(front, -12, 7, K + 0.6, 3.0);
  kit.awning(front, -26, 6, K, 0xffc93c);
  kit.awning(front, -12, 6, K, 0xffc93c);
  kit.textSign(front, -19, K + 4.4, 7, 1.5, 'HOT SLICE HQ', 'shop', 0.1);
  for (const side of ['n', 'e', 'w']) {
    kit.windowGrid(hq.faces[side], { fromY: K + 1.2, toY: K + H - 0.8, rowGap: 4.2, colGap: 3.4, w: 1.6, h: 1.9 });
  }
  kit.windowGrid(front, { fromY: K + 5.6, toY: K + H - 0.8, rowGap: 4.2, colGap: 3.4, w: 1.6, h: 1.9 });
  // Roof access: a ladder up the east side, and a drainpipe on the west corner.
  kit.ladder(hq.faces.e, -22, K, hq.roofY, hq.parapetTop, { name: 'HQ roof ladder' });
  kit.drainpipe(hq.faces.s, -31.4, K, hq.roofY, hq.parapetTop);
  kit.roofBox(-31, -31, -27, -27, hq.roofY, 2.6, 0x8e2a33, 'stair hut');
  kit.roofBox(-12, -30, -9, -27, hq.roofY, 1.2, 0xd7d3cc, 'roof vent');

  // The giant spinning pizza on a pole over the roof.
  const signX = -19;
  const signZ = -24;
  const poleTop = HQ.signHeight - HQ.signRadius;
  b.box(signX - 0.35, hq.roofY, signZ - 0.35, signX + 0.35, poleTop + 0.6, signZ + 0.35, 'city', { colour: 0x2b2d42, tag: 'sign pole' });
  b.box(signX - 1.2, hq.roofY, signZ - 1.2, signX + 1.2, hq.roofY + 0.5, signZ + 1.2, 'city', { colour: 0x2b2d42, tag: 'sign base' });
  const sign = makePizzaSign(signX, HQ.signHeight, signZ, HQ.signRadius, HQ.signSpin);
  kit.extraMeshes.push(sign.group);
  kit.updaters.push(sign);
  kit.landmark = { name: 'Hot Slice HQ', x: signX, z: signZ };

  // The pick-up pad in front of the door.
  kit.padSpecs = kit.padSpecs || [];
  kit.padSpecs.push({ x: -19, y: K, z: -8.5, label: 'Hot Slice HQ' });

  // ---------- Fountain (square basin, tiered column) ----------
  const fx = 6, fz = 6, fr = HQ.fountainRadius;
  const stone = 0xd9cbb4;
  const rimH = K + 0.6;
  b.box(fx - fr, K, fz - fr, fx + fr, rimH, fz - fr + 0.5, 'city', { colour: stone, tag: 'fountain rim' });
  b.box(fx - fr, K, fz + fr - 0.5, fx + fr, rimH, fz + fr, 'city', { colour: stone, tag: 'fountain rim' });
  b.box(fx - fr, K, fz - fr + 0.5, fx - fr + 0.5, rimH, fz + fr - 0.5, 'city', { colour: stone, tag: 'fountain rim' });
  b.box(fx + fr - 0.5, K, fz - fr + 0.5, fx + fr, rimH, fz + fr - 0.5, 'city', { colour: stone, tag: 'fountain rim' });
  b.rect(fx - fr + 0.5, fz - fr + 0.5, fx + fr - 0.5, fz + fr - 0.5, K + 0.42, 'city', 0x5fb3e0);
  b.box(fx - 1.6, K, fz - 1.6, fx + 1.6, K + 1.2, fz + 1.6, 'city', { colour: stone, tag: 'fountain tier' });
  b.box(fx - 1.0, K + 1.2, fz - 1.0, fx + 1.0, K + 2.4, fz + 1.0, 'city', { colour: shade(stone, 0.92), tag: 'fountain tier' });
  b.box(fx - 0.5, K + 2.4, fz - 0.5, fx + 0.5, K + 3.5, fz + 0.5, 'city', { colour: stone, tag: 'fountain tier' });
  b.box(fx - 0.7, K + 3.5, fz - 0.7, fx + 0.7, K + 3.8, fz + 0.7, 'city', { colour: 0xffc93c, tag: 'fountain top' });
  // Water spouts (visual).
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    b.box(fx + dx * 1.6 - 0.12 + (dx ? dx * 0.6 : 0), K + 0.42, fz + dz * 1.6 - 0.12 + (dz ? dz * 0.6 : 0),
      fx + dx * 1.6 + 0.12 + (dx ? dx * 0.6 : 0), K + 1.3, fz + dz * 1.6 + 0.12 + (dz ? dz * 0.6 : 0), 'city', { colour: 0xbfe6ff, collide: false });
  }
  kit.mapRect(fx - fr, fz - fr, fx + fr, fz + fr, 0x5fb3e0, 2);

  // ---------- Phone booth (a hide spot in Phase 5) ----------
  const pbx = 30, pbz = -6;
  b.box(pbx - 0.6, K, pbz - 0.6, pbx + 0.6, K + 2.5, pbz + 0.6, 'city', { colour: 0xe63946, tag: 'phone booth' });
  b.box(pbx - 0.66, K + 2.5, pbz - 0.66, pbx + 0.66, K + 2.7, pbz + 0.66, 'city', { colour: 0xb82a36, collide: false });
  for (const s of [-1, 1]) {
    b.box(pbx - 0.45, K + 0.9, pbz + s * 0.6 - 0.02, pbx + 0.45, K + 2.2, pbz + s * 0.6 + 0.02, 'city', { colour: 0xbfe6ff, collide: false });
  }
  kit.hideSpots.push({ x: pbx, y: K, z: pbz, kind: 'phone booth' });

  // ---------- Plaza shops ----------
  const cafe = kit.building({ x0: 12, z0: -32, x1: 32, z1: -18, y0: K, h: 9, colour: 0xf4a261, parapet: 0.5, cornice: true, baseBand: 0x9c5a2e });
  kit.staticDoor(cafe.faces.s, 17, K, { colour: 0x2a9d8f });
  kit.shopWindow(cafe.faces.s, 25, 8, K + 0.6, 2.8);
  kit.awning(cafe.faces.s, 25, 6, K, 0x2a9d8f);
  kit.textSign(cafe.faces.s, 22, K + 3.9, 6, 1.2, 'CRUST CAFE', 'shop', 0.1);
  kit.windowGrid(cafe.faces.s, { fromY: K + 5.0, toY: K + 8.4, colGap: 3.2 });
  kit.windowGrid(cafe.faces.w, { fromY: K + 5.0, toY: K + 8.4, colGap: 3.2 });
  kit.windowGrid(cafe.faces.e, { fromY: K + 5.0, toY: K + 8.4, colGap: 3.2 });
  kit.drainpipe(cafe.faces.w, -19.5 - 12.0, K, cafe.roofY, cafe.parapetTop);

  const books = kit.building({ x0: -32, z0: 16, x1: -14, z1: 32, y0: K, h: 11, colour: 0x8fb8de, parapet: 0.5, cornice: true, baseBand: 0x3d5a80 });
  kit.staticDoor(books.faces.n, -23, K, { colour: 0xe63946 });
  kit.shopWindow(books.faces.n, -28.5, 5, K + 0.6, 2.8);
  kit.shopWindow(books.faces.n, -17.5, 5, K + 0.6, 2.8);
  kit.awning(books.faces.n, -28.5, 5, K, 0xe63946);
  kit.awning(books.faces.n, -17.5, 5, K, 0xe63946);
  kit.textSign(books.faces.n, -23, K + 4.2, 6, 1.2, 'PAGE TURNERS', 'shop', 0.1);
  kit.windowGrid(books.faces.n, { fromY: K + 5.4, toY: K + 10.4, colGap: 3.0 });
  kit.windowGrid(books.faces.e, { fromY: K + 1.4, toY: K + 10.4, colGap: 3.0 });
  kit.windowGrid(books.faces.s, { fromY: K + 1.4, toY: K + 10.4, colGap: 3.0 });
  kit.acUnit(books.faces.e, 20, K + 2.7);
  kit.acUnit(books.faces.e, 26, K + 6.2);

  const laundry = kit.building({ x0: 18, z0: 18, x1: 32, z1: 32, y0: K, h: 8, colour: 0xa8dadc, parapet: 0.5, baseBand: 0x457b9d });
  kit.staticDoor(laundry.faces.w, 22, K, { colour: 0xf4a261 });
  kit.shopWindow(laundry.faces.w, 28, 5, K + 0.6, 2.6);
  kit.awning(laundry.faces.w, 28, 5, K, 0x457b9d);
  kit.textSign(laundry.faces.n, 25, K + 4.0, 6, 1.1, 'SPIN CITY LAUNDRY', 'shop', 0.06);
  kit.windowGrid(laundry.faces.n, { fromY: K + 5.2, toY: K + 7.6, colGap: 3.0 });
  kit.windowGrid(laundry.faces.w, { fromY: K + 5.2, toY: K + 7.6, colGap: 3.0 });
  kit.ladder(laundry.faces.n, 30.5, K, laundry.roofY, laundry.parapetTop);

  // ---------- Tutorial cones: a slalom and a jump line ----------
  for (let i = 0; i < 7; i++) kit.cone(-8 + i * 3, K, 20 + (i % 2) * 2.4);
  for (let i = 0; i < 5; i++) kit.cone(-8 + i * 4.5, K, 30);
  // A vault box and a slide bar to practise on.
  b.box(4, K, 24, 7, K + 0.8, 25, 'city', { colour: 0xffc93c, tag: 'practice box' });
  b.box(9, K + 1.0, 23.5, 9.4, K + 1.4, 26.5, 'city', { colour: 0xe63946, tag: 'practice bar' });
  b.box(9, K, 23.5, 9.4, K + 1.0, 23.9, 'city', { colour: 0x2b2d42, tag: 'practice bar post' });
  b.box(9, K, 26.1, 9.4, K + 1.0, 26.5, 'city', { colour: 0x2b2d42, tag: 'practice bar post' });

  // ---------- Street furniture ----------
  for (const [x, z, al] of [[-4, -10, true], [16, -6, false], [-6, 14, true], [16, 14, true], [-14, 4, false]]) kit.bench(x, K, z, al);
  for (const [x, z] of [[-34, -8], [-34, 10], [-2, -34], [20, -12], [34, 10], [34, -24], [-10, 34], [10, 34]]) {
    b.box(x - 1, K, z - 1, x + 1, K + 0.6, z + 1, 'city', { colour: 0xc9a978, tag: 'planter' });
    kit.tree(x, K + 0.6, z, 0.85);
  }
  for (const [x, z, dx, dz] of [[-35, -20, -1, 0], [-35, 22, -1, 0], [35, -12, 1, 0], [35, 14, 1, 0], [-20, 35, 0, 1], [20, 35, 0, 1], [10, -35, 0, -1], [-36.5, -36.5, -0.7, -0.7]]) {
    kit.streetlight(x, K, z, dx, dz);
  }

  kit.tp('HQ: pick-up pad', -19, K, -2, 0);
  kit.tp('HQ: roof', -14, hq.roofY, -20, Math.PI);
  kit.tp('HQ: fountain', 6, K, -4, Math.PI);
  kit.tp('HQ: tutorial cones', -10, K, 18, Math.PI / 2);
  return { spawn: { x: -19, y: K, z: -1, yaw: 0 } };
}

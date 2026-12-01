// Topping Speed: Parkour Playground, the Phase 1 movement test map.
// Stations around the spawn: vault runway (north), mantle ledges and stairs
// (north-west), slide gaps (west), ramps and the slide hill (south-west), pool
// (south), drop tower (south-east), wall kicks (east) and rooftop gaps (north-east).
// Key sizes live in CONFIG.PLAYGROUND. Phase 3 keeps it reachable from the debug panel.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { RISE } from './collision.js';
import { WorldBuilder } from './builder.js';
import { gridMaterial } from './materials.js';
import { makePickupPad, makeCustomerDoor, makeBell } from './objects.js';

const PG = CONFIG.PLAYGROUND;
const C = CONFIG.COLOURS;
const DEG = Math.PI / 180;
const N = 0;               // yaw: north (-Z)
const E = Math.PI / 2;     // east (+X)
const S = Math.PI;         // south (+Z)
const W = -Math.PI / 2;    // west (-X)

export function createPlayground(scene) {
  const b = new WorldBuilder();
  b.defineMaterial('concrete', C.concrete);
  b.defineMaterial('brick', C.brick);
  b.defineMaterial('crate', C.crust);
  b.defineMaterial('ramp', C.basil);
  b.defineMaterial('ledge', C.tomato);
  b.defineMaterial('tower', 0x5f8fb8);
  b.defineMaterial('board', C.cheese);
  b.defineMaterial('dark', 0x3b2f52);

  const teleports = [];
  const tp = (label, x, y, z, yaw) => teleports.push({ label, x, y, z, yaw });
  tp('Spawn', 0, 0, 6, N);

  // ---------- Ground with a hole for the pool ----------
  const half = CONFIG.GROUND.size / 2;
  const pool = PG.pool;
  const px0 = -pool.width / 2, px1 = pool.width / 2;
  const pz0 = 22, pz1 = 22 + pool.length;
  const floorY = -pool.depth;

  // Colliders: four slabs around the pool hole, plus the pool floor.
  b.box(-half, -3, -half, half, 0, pz0, null, { visible: false, tag: 'ground' });
  b.box(-half, -3, pz1, half, 0, half, null, { visible: false, tag: 'ground' });
  b.box(-half, -3, pz0, px0, 0, pz1, null, { visible: false, tag: 'ground' });
  b.box(px1, -3, pz0, half, 0, pz1, null, { visible: false, tag: 'ground' });
  b.box(px0, floorY - 0.5, pz0, px1, floorY, pz1, 'dark', { tag: 'pool floor' });
  // Pool walls (just the visible inside faces).
  b.box(px0 - 0.01, floorY, pz0 - 0.3, px1 + 0.01, 0, pz0, 'concrete', { collide: false });
  b.box(px0 - 0.01, floorY, pz1, px1 + 0.01, 0, pz1 + 0.3, 'concrete', { collide: false });
  b.box(px0 - 0.3, floorY, pz0, px0, 0, pz1, 'concrete', { collide: false });
  b.box(px1, floorY, pz0, px1 + 0.3, 0, pz1, 'concrete', { collide: false });

  // Visible ground: one big grid plane with the pool cut out.
  const shape = new THREE.Shape();
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(-half, half);
  shape.lineTo(-half, -half);
  const hole = new THREE.Path();
  // Shape is drawn in X/Y and turned flat, so Y here becomes -Z.
  hole.moveTo(px0, -pz0);
  hole.lineTo(px0, -pz1);
  hole.lineTo(px1, -pz1);
  hole.lineTo(px1, -pz0);
  hole.lineTo(px0, -pz0);
  shape.holes.push(hole);
  const groundGeo = new THREE.ShapeGeometry(shape);
  groundGeo.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(groundGeo, gridMaterial(CONFIG.GROUND.colour, { ground: true }));
  ground.name = 'ground';
  ground.receiveShadow = true;
  b.addMesh(ground);

  // Pool water and its banks.
  b.water(px0, pz0, px1, pz1, pool.waterLevel, floorY, [
    { x: 0, y: 0, z: pz1 + 1.5, yaw: N },
    { x: px0 - 1.5, y: 0, z: (pz0 + pz1) / 2, yaw: E },
    { x: px1 + 1.5, y: 0, z: (pz0 + pz1) / 2, yaw: W },
    { x: -5, y: 0, z: pz0 - 1.2, yaw: S },
    { x: 5, y: 0, z: pz0 - 1.2, yaw: S },
  ]);
  // Diving platform and board.
  const bh = pool.boardHeight;
  b.box(-2, 0, 16, 2, bh, 20, 'concrete');
  b.box(-0.6, bh - 0.2, 20, 0.6, bh, 26, 'board');
  b.sign('POOL', 'Fall in and you respawn on the bank', 6, 0, 17, N);
  tp('Pool board', 0, bh, 18, S);

  // ---------- Spawn ----------
  b.sign('PARKOUR PLAYGROUND', 'Three-finger tap: debug panel', -5, 0, -2, S, { width: 5 });

  // ---------- North: vault runway, then a 2 m mantle ledge ----------
  const vb = PG.vaultBoxHeight;
  for (const z of [-15, -23, -31]) b.box(-3, 0, z - 1, 3, vb, z, 'crate');
  b.box(-3, 0, -40, 3, PG.vaultMaxBoxHeight, -39, 'crate');
  b.box(-3, 0, -54, 3, 2.0, -48, 'ledge');
  b.sign('VAULT', vb + ' m boxes, then ' + PG.vaultMaxBoxHeight + ' m. Just run.', 5.5, 0, -8, S);
  b.sign('MANTLE', '2 m ledge: jump at it', 5.5, 0, -44, S);
  tp('Vault runway', 0, 0, -6, N);

  // ---------- North-west: mantle ledges and stairs ----------
  let lx = -34;
  for (const h of PG.mantleLedgeHeights) {
    b.box(lx, 0, -34, lx + 4, h, -28, 'ledge');
    b.sign(h.toFixed(1) + ' m', null, lx + 2, 0, -26.5, S, { width: 2, postHeight: 0.4 });
    lx += 6;
  }
  b.sign('MANTLE LEDGES', 'Jump at a ledge to pull up', -21, 0, -22, S);
  tp('Mantle ledges', -21, 0, -20, N);

  // Stairs going west, 0.45 m steps (the step-up limit), and a 0.6 m step beside them.
  const step = PG.stepHeights[1];
  for (let i = 0; i < 6; i++) b.box(-11 - 1.5 * (i + 1), 0, -6, -11 - 1.5 * i, step * (i + 1), -2, 'concrete');
  b.box(-26, 0, -6, -20, step * 6, -2, 'concrete');
  b.box(-12.5, 0, -11, -11, 0.6, -8, 'crate');
  b.box(-12.5, 0, -14.5, -11, PG.stepHeights[0], -12, 'crate');
  b.sign('STEPS', step + ' m steps walk up. ' + PG.stepHeights[0] + ' m and 0.6 m beside.', -9, 0, -13, E);

  // ---------- West: slide gaps ----------
  const gap = PG.slideGapHeight;
  const z0 = 6, z1 = 12;
  for (const x of [-18, -24]) {
    b.box(x - 0.4, gap, z0, x, gap + 0.4, z1, 'board');           // bar
    b.box(x - 0.4, 0, z0 - 0.4, x, gap + 0.4, z0, 'dark');        // posts
    b.box(x - 0.4, 0, z1, x, gap + 0.4, z1 + 0.4, 'dark');
  }
  b.box(-42, gap, z0, -30, gap + 1.6, z1, 'concrete');            // tunnel roof
  b.box(-42, 0, z0 - 0.6, -30, gap + 1.6, z0, 'concrete');        // tunnel sides
  b.box(-42, 0, z1, -30, gap + 1.6, z1 + 0.6, 'concrete');
  b.sign('SLIDE', 'Run, then hold Slide: ' + gap.toFixed(1) + ' m gaps', -11, 0, 3.5, E);
  tp('Slide gaps', -8, 0, 9, W);

  // ---------- South-west: ramps and the slide hill ----------
  const rTop = PG.rampTopHeight;
  let rz = 20;
  for (const a of PG.rampAngles) {
    const len = rTop / Math.tan(a * DEG);
    const x1 = -12;
    const x0 = x1 - len;
    b.ramp(x0, 0, rz, x1, rTop, rz + 6, RISE.NEG_X, 'ramp');
    b.box(x0 - 6, 0, rz, x0, rTop, rz + 6, 'concrete');
    b.sign(a + '° RAMP', null, x1 + 2.5, 0, rz + 3, E, { width: 2.4, postHeight: 0.6 });
    rz += 10;
  }
  tp('Ramps', -9, 0, 23, W);

  const hillH = PG.slideHillHeight;
  const hillL = PG.slideHillLength;
  b.ramp(-40 - hillL, 0, 52, -40, hillH, 60, RISE.NEG_X, 'ramp');
  b.box(-40 - hillL - 10, 0, 52, -40 - hillL, hillH, 60, 'concrete');
  b.sign('SLIDE HILL', 'Slide down to build speed', -36, 0, 50, E);
  tp('Slide hill top', -40 - hillL - 3, hillH, 56, E);

  // ---------- East: wall kicks ----------
  const kh = PG.wallKickHeight;
  const kg = PG.wallKickGap;
  const kx0 = 20;
  b.box(kx0, 0, -8, kx0 + 1, kh, 4, 'concrete');
  b.box(kx0 + 1 + kg, 0, -8, kx0 + 2 + kg, kh, 4, 'concrete');
  b.box(kx0, kh - 0.4, -12, kx0 + 2 + kg, kh, -8, 'board');      // roof slab at the end
  b.box(32, 0, -8, 33, kh * 2, 4, 'brick');                       // tall wall for wall slides
  b.box(38, 0, -8, 46, kh, -7, 'concrete');                       // corner
  b.box(45, 0, -7, 46, kh, 1, 'concrete');
  b.sign('WALL KICKS', kh + ' m walls, ' + kg + ' m apart', 16.5, 0, 2, W);
  tp('Wall kicks', kx0 + 1 + kg / 2, 0, 6, N);

  // ---------- South-east: drop tower ----------
  const th = PG.towerHeight;
  const tx0 = 40, tx1 = 48, tz0 = 30, tz1 = 38;
  b.box(tx0, 0, tz0, tx1, th, tz1, 'tower');
  b.box(tx1 + PG.towerChimneyGap, 0, tz0, tx1 + PG.towerChimneyGap + 1, th, tz1, 'tower'); // kick chimney
  const boards = PG.towerBoards;
  // North, west and south faces, one board each.
  b.box(42, boards[0] - 0.3, tz0 - 4, 46, boards[0], tz0, 'board');
  b.box(tx0 - 4, boards[1] - 0.3, 32, tx0, boards[1], 36, 'board');
  b.box(42, boards[2] - 0.3, tz1, 46, boards[2], tz1 + 4, 'board');
  b.sign('DROP TOWER', 'Tap Slide just before landing to roll', 44, 0, 23, N, { width: 4.6 });
  tp('Tower ' + boards[0] + ' m', 44, boards[0], tz0 - 1, N);
  tp('Tower ' + boards[1] + ' m', tx0 - 1, boards[1], 34, W);
  tp('Tower ' + boards[2] + ' m', 44, boards[2], tz1 + 1, S);
  tp('Tower top ' + th + ' m', 44, th, 34, N);

  // ---------- North-east: rooftop gaps ----------
  const roofH = PG.roofHeight;
  const roofL = PG.roofLength;
  const rz0 = -40, rz1 = -30;
  b.ramp(8, 0, rz0, 28, roofH, rz1, RISE.POS_X, 'ramp');
  let x = 28;
  b.box(x, 0, rz0, x + roofL, roofH, rz1, 'brick');
  for (const g of PG.roofGaps) {
    b.sign('GAP ' + g + ' m', null, x + roofL - 1.2, roofH, rz1 - 0.8, W, { width: 2.4, postHeight: 0.8 });
    x += roofL + g;
    b.box(x, 0, rz0, x + roofL, roofH, rz1, 'brick');
  }
  b.sign('ROOFTOPS', 'Gaps from ' + PG.roofGaps[0] + ' to ' + PG.roofGaps[PG.roofGaps.length - 1] + ' m', 6, 0, -27, S);
  tp('Rooftops', 33, roofH, -35, E);

  // ---------- Phase 2: the pizza ----------
  // Pick-up pad just ahead of the spawn, a bell to throw the box through, and a
  // delivery street south past the pool with two test customer doors.
  b.defineMaterial('house', 0xf2d7b6);
  b.defineMaterial('houseB', 0x8fb8de);
  b.defineMaterial('roof', 0x6d597a);
  const stops = [];
  const pp = PG.padPosition;
  const pad = makePickupPad({ x: pp.x, y: 0, z: pp.z, label: 'Playground pad' });
  stops.push(pad);
  b.sign('PICK-UP PAD', 'Run over it to grab a pizza', pp.x + 4, 0, pp.z - 1.5, S, { width: 3.6 });
  b.sign('PIZZA STEP', 'Throw, then jump on the box (about 4 m before it)', pp.x - 4, 0, pp.z - 9, S, { width: 4.4 });
  tp('Pick-up pad', pp.x, 0, pp.z + 5, N);

  const bl = PG.bell;
  const bell = makeBell({ x: bl.x, y: 0, z: bl.z, yaw: W, height: bl.height, name: 'Test bell' });
  stops.push(bell);
  b.box(bl.x - 0.07, 0, bl.z - 0.97, bl.x + 0.07, bl.height + 1, bl.z - 0.83, null, { visible: false, tag: 'bell post' });
  b.box(bl.x - 0.07, 0, bl.z + 0.83, bl.x + 0.07, bl.height + 1, bl.z + 0.97, null, { visible: false, tag: 'bell post' });
  b.sign('BELL', 'Throw the pizza through it', bl.x + 1.6, 0, bl.z + 2.2, W, { width: 2.6 });

  // House A: street door facing north.
  const ha = PG.houseA;
  b.box(ha.x0, 0, ha.z0, ha.x1, ha.height, ha.z1, 'house', { tag: 'house A' });
  b.box(ha.x0 - 0.4, ha.height, ha.z0 - 0.4, ha.x1 + 0.4, ha.height + 0.4, ha.z1 + 0.4, 'roof', { tag: 'house A roof' });
  const doorA = makeCustomerDoor({ x: (ha.x0 + ha.x1) / 2, y: 0, z: ha.z0, yaw: N, number: 12, name: 'No. 12 (street door)' });
  stops.push(doorA);

  // House B: door up on a porch.
  const hb = PG.houseB;
  b.box(hb.x0, 0, hb.z0, hb.x1, hb.height, hb.z1, 'houseB', { tag: 'house B' });
  b.box(hb.x0 - 0.4, hb.height, hb.z0 - 0.4, hb.x1 + 0.4, hb.height + 0.4, hb.z1 + 0.4, 'roof', { tag: 'house B roof' });
  b.box(hb.x0, 0, hb.z0 - hb.porchDepth, hb.x1, hb.porchHeight, hb.z0, 'concrete', { tag: 'house B porch' });
  const doorB = makeCustomerDoor({
    x: (hb.x0 + hb.x1) / 2, y: hb.porchHeight, z: hb.z0, yaw: N, number: '14A', colour: C.tomato,
    matColour: C.basil, zoneOffset: 1.8, name: 'No. 14A (porch door)',
  });
  stops.push(doorB);
  b.sign('DELIVERIES', 'Walk into the ring, or hold Throw to aim', 15, 0, 38, N, { width: 4.4 });
  tp('Delivery street (out of range)', 10, 0, 8, S);
  tp('Street door', 10, 0, 32, S);
  tp('Porch door', 22, 0, 36, S);

  const built = b.build(scene);
  for (const s of stops) scene.add(s.group);
  return {
    name: 'Parkour Playground',
    collision: built.collision,
    spawn: teleports[0],
    teleports,
    pads: [pad],
    doors: [doorA, doorB],
    targets: [bell],
    dispose() {
      for (const s of stops) {
        scene.remove(s.group);
        s.dispose();
      }
      built.dispose();
    },
  };
}

// Topping Speed: builds Crust City from seeded layout data.
// Phase 3 builds the ground, the main roads (Crust Avenue and Pepperoni Parkway), the
// harbour edge and three districts: HQ Plaza, Downtown Alleys and the Neighbourhoods.
// The rest of the city (Phase 7a) is flat ground with signs for now.
//
// Static geometry is merged into one vertex-coloured mesh per 80 m tile; windows,
// door panels, awnings, trampolines and trees are instanced (objects.js). Doors are
// data: { id, district, position, facing, type, customers, name, ... }. Only the
// current target door is a live, interactive door (makeCustomerDoor), moved there by
// setActiveDoor(); every other door is a static, instanced panel.
//
// createCity(scene) returns the map: { name, collision, spawn, teleports, pads, doors
// (the active door only, for the pizza), allDoors, targets, hideSpots, minimap,
// districts, setActiveDoor(door), update(dt, camera), dispose() }, and for Phase 5:
// hideouts, spawnPoints, breakableSpecs, intersections and navBounds (the area the
// navigation grid covers).

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { CityKit } from './citykit.js';
import { toonMaterial } from './materials.js';
import { buildHqPlaza } from './districts/hqPlaza.js';
import { buildDowntown } from './districts/downtown.js';
import { buildNeighbourhoods } from './districts/neighbourhoods.js';
import {
  makePickupPad, makeCustomerDoor, makeWindows, makeDoorPanels, makeTextBoards, makeAwnings,
  makeTrampolines, makeTrees, makeFences, makeBillboards,
} from './objects.js';

const CC = CONFIG.CITY;
const COL = CC.colours;

// Which district a point is in (by the layout table).
export function districtAt(x, z) {
  // Smaller areas first (HQ sits inside Old Town's rectangle).
  for (const d of CC.districts) {
    if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d;
  }
  if (z > CC.maxZ) return { id: 'harbour', name: 'Harbour' };
  return null;
}

// ---------- Ground, main roads, harbour and the city's edge ----------

function buildGround(kit) {
  const b = kit.b;
  const { minX, maxX, minZ, maxZ } = CC;
  // One big ground collider (the harbour lies beyond maxZ).
  b.box(minX - 12, -3, minZ - 12, maxX + 12, 0, maxZ, null, { tag: 'ground' });
  // District ground colours (they never overlap, so nothing fights for the same pixels).
  const groundColour = {
    hq: COL.plaza, downtown: COL.asphalt, neighbourhoods: COL.lawn, skyscrapers: 0x9aa5b1,
    construction: COL.dirt, oldtown: 0xd8c79a, park: COL.park, waterfront: COL.sand,
  };
  const fill = (x0, z0, x1, z1, c) => {
    b.rect(x0, z0, x1, z1, 0, 'ground', c);
    kit.mapRect(x0, z0, x1, z1, c, 0);
  };
  for (const d of CC.districts) {
    // Old Town's rectangle contains HQ Plaza: draw it as two pieces round HQ.
    if (d.id === 'oldtown') {
      fill(-40, 40, 140, 200, groundColour.oldtown);
      fill(40, -40, 140, 40, groundColour.oldtown);
      continue;
    }
    fill(d.x0, d.z0, d.x1, d.z1, groundColour[d.id]);
  }
  // The gaps: the strip round the edge and the corner east of the Skyscraper District.
  fill(minX - 12, minZ - 12, minX, maxZ, COL.ground);
  fill(maxX, minZ - 12, maxX + 12, maxZ, COL.ground);
  fill(minX, minZ - 12, maxX, minZ, COL.ground);
  fill(220, -180, maxX, -40, COL.ground);

  // Pepperoni Parkway (east-west at z = -40) and Crust Avenue (north-south at x = 0).
  const pz = CC.pepperoniParkwayZ;
  const ax = CC.crustAvenueX;
  kit.road(minX, pz - 4, maxX, pz + 4);
  kit.centreLine(minX, pz - 0.3, maxX, pz - 0.3, 0, COL.asphaltYellow);
  kit.centreLine(minX, pz + 0.3, maxX, pz + 0.3, 0, COL.asphaltYellow);
  kit.road(ax - 4, minZ, ax + 4, pz - 4);
  kit.road(ax - 4, 44, ax + 4, 200);
  kit.centreLine(ax - 0.3, minZ, ax - 0.3, pz - 4, 0, COL.asphaltYellow);
  kit.centreLine(ax + 0.3, minZ, ax + 0.3, pz - 4, 0, COL.asphaltYellow);
  kit.centreLine(ax, 44, ax, 200);
  kit.crossing(ax, pz - 5.2, false, 8);
  kit.crossing(-40, pz + 5.2, false, 8);
  // Pavement along the Parkway's south side outside the districts that draw their own.
  b.rect(40, pz + 4, maxX, pz + 6, 0.01, 'paint', COL.sidewalk);

  // The harbour (Phase 7a builds the docks and the waterfront).
  const hz0 = maxZ;
  const hz1 = maxZ + 160;
  const respawns = [];
  for (let x = minX + 20; x < maxX; x += 40) respawns.push({ x, y: 0, z: maxZ - 3, yaw: Math.PI });
  b.water(minX - 1400, hz0, maxX + 1400, hz1 + 900, CC.harbourLevel, CC.harbourLevel - CC.harbourDepth, respawns, { colour: COL.water, opacity: 0.85 });
  b.box(minX - 1400, CC.harbourLevel - CC.harbourDepth - 1, hz0, maxX + 1400, CC.harbourLevel - CC.harbourDepth, hz1 + 900, null, { tag: 'harbour floor' });
  b.box(minX - 12, -3, maxZ - 0.6, maxX + 12, 0.5, maxZ, 'city', { colour: 0x9aa5b1, tag: 'sea wall' });
  kit.mapRect(minX - 400, hz0, maxX + 400, hz1, COL.water, 0);

  // The city's edge: a low wall you see and a tall one you can't get past.
  const H = CC.edgeWallHeight;
  const wall = 0x8c8594;
  b.box(minX - 12, 0, minZ - 12, minX - 2, H, maxZ, null, { tag: 'city edge' });
  b.box(maxX + 2, 0, minZ - 12, maxX + 12, H, maxZ, null, { tag: 'city edge' });
  b.box(minX - 12, 0, minZ - 12, maxX + 12, H, minZ - 2, null, { tag: 'city edge' });
  b.box(minX - 2.6, 0, minZ - 2.6, minX - 2, 1.4, maxZ, 'city', { colour: wall, collide: false });
  b.box(maxX + 2, 0, minZ - 2.6, maxX + 2.6, 1.4, maxZ, 'city', { colour: wall, collide: false });
  b.box(minX - 2.6, 0, minZ - 2.6, maxX + 2.6, 1.4, minZ - 2, 'city', { colour: wall, collide: false });

  // Districts still to come: a sign at each, facing the way in.
  const soon = [
    ['SKYSCRAPER DISTRICT', 30, -52, Math.PI],
    ['OLD TOWN', 60, 30, -Math.PI / 2],
    ['CENTRAL PARK', 150, 20, -Math.PI / 2],
    ['CONSTRUCTION SITE', 230, -190, Math.PI],
    ['WATERFRONT', -20, 206, 0],
  ];
  for (const [name, x, z, yaw] of soon) b.sign(name, 'Opening in a later update', x, 0, z, yaw, { width: 5 });
}

// Everything outside the city out to the fog: flat land round three sides (with a
// hole where the city is) and the open sea to the south. Visual only.
function makeOuterWorld() {
  const group = new THREE.Group();
  group.name = 'outer world';
  const R = 1400;
  const shape = new THREE.Shape();
  // Drawn in x / -z, then laid flat.
  shape.moveTo(-R, R);
  shape.lineTo(-R, -CC.maxZ);
  shape.lineTo(R, -CC.maxZ);
  shape.lineTo(R, R);
  shape.lineTo(-R, R);
  const hole = new THREE.Path();
  const x0 = CC.minX - 12, x1 = CC.maxX + 12, z0 = CC.minZ - 12, z1 = CC.maxZ;
  hole.moveTo(x0, -z0);
  hole.lineTo(x1, -z0);
  hole.lineTo(x1, -z1);
  hole.lineTo(x0, -z1);
  hole.lineTo(x0, -z0);
  shape.holes.push(hole);
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  const land = new THREE.Mesh(geo, toonMaterial(0x7a6f86));
  land.receiveShadow = false;
  group.add(land);
  return group;
}

// ---------- The minimap's picture of the city ----------

function drawMap(kit) {
  const NV = CONFIG.NAV;
  const ppm = NV.minimapPxPerMetre;
  const x0 = CC.minX - 20, x1 = CC.maxX + 20;
  const z0 = CC.minZ - 20, z1 = CC.maxZ + 60;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((x1 - x0) * ppm);
  canvas.height = Math.round((z1 - z0) * ppm);
  const g = canvas.getContext('2d');
  g.fillStyle = '#3B2F52';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.save();
  g.scale(ppm, ppm);
  g.translate(-x0, -z0);
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  const shapes = [];
  for (const r of kit.map.rects) shapes.push({ kind: 'rect', layer: r.layer, s: r });
  for (const d of kit.map.discs) shapes.push({ kind: 'disc', layer: d.layer, s: d });
  for (const p of kit.map.polys) shapes.push({ kind: 'poly', layer: p.layer, s: p });
  shapes.sort((a, b) => a.layer - b.layer);
  for (const sh of shapes) {
    const s = sh.s;
    g.fillStyle = hex(s.colour);
    if (sh.kind === 'rect') g.fillRect(s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0);
    else if (sh.kind === 'disc') {
      g.beginPath();
      g.arc(s.x, s.z, s.r, 0, Math.PI * 2);
      g.fill();
    } else {
      g.beginPath();
      g.moveTo(s.points[0][0], s.points[0][1]);
      for (let i = 1; i < s.points.length; i++) g.lineTo(s.points[i][0], s.points[i][1]);
      g.closePath();
      g.fill();
    }
    // Buildings get a dark edge so they read as blocks.
    if (sh.kind === 'rect' && sh.layer === 2 && s.x1 - s.x0 > 3 && s.z1 - s.z0 > 3) {
      g.strokeStyle = 'rgba(26,20,35,0.55)';
      g.lineWidth = 0.6;
      g.strokeRect(s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0);
    }
  }
  g.restore();
  return { canvas, x0, z0, ppm };
}

// ---------- The city ----------

export function createCity(scene) {
  const kit = new CityKit();
  buildGround(kit);
  kit.district = 'hq';
  const hq = buildHqPlaza(kit);
  kit.district = 'downtown';
  buildDowntown(kit);
  kit.district = 'neighbourhoods';
  buildNeighbourhoods(kit);
  // Phase 5: manholes along the roads (thief hideouts), and the road junctions
  // (patrol cars park across them).
  kit.district = '';
  kit.placeManholes(CONFIG.THIEVES.manholeSpacing);
  const intersections = kit.intersections();

  const built = kit.b.build(scene);
  const parts = [];
  const add = (p) => {
    scene.add(p.group);
    parts.push(p);
    return p;
  };
  const outer = makeOuterWorld();
  scene.add(outer);

  add(makeWindows(kit.windows));
  const panels = add(makeDoorPanels(kit.doorPanels));
  add(makeTextBoards(kit.plates.map((p) => ({ ...p, w: 0.42, h: 0.3, style: 'plate' })), { cellW: 64, cellH: 42, size: 512, name: 'house numbers' }));
  const signs = add(makeTextBoards(kit.signs, { cellW: 512, cellH: 128, width: 1024, height: 1280, name: 'signs' }));
  if (signs.dropped > 0) console.warn('City: ' + signs.dropped + ' signs did not fit in the sign atlas');
  const awnings = add(makeAwnings(kit.awnings));
  const tramps = add(makeTrampolines(kit.trampolines));
  add(makeTrees(kit.trees));
  add(makeFences(kit.fencePanels));
  add(makeBillboards(kit.billboards));
  for (const a of kit.awnings) a.collider.bounce.onBounce = (v) => awnings.kick(a, v);
  for (const t of kit.trampolines) t.collider.bounce.onBounce = (v) => tramps.kick(t, v);
  for (const m of kit.extraMeshes) scene.add(m);

  // Pick-up pads.
  const pads = (kit.padSpecs || []).map((p) => {
    const pad = makePickupPad({ x: p.x, y: p.y, z: p.z, label: p.label });
    scene.add(pad.group);
    return pad;
  });

  // The two live doors (a front door and an upstairs window), moved to the target.
  const liveDoor = makeCustomerDoor({ frame: false, type: 'door', name: 'Delivery door' });
  const liveWindow = makeCustomerDoor({ frame: false, type: 'window', name: 'Delivery window' });
  liveDoor.group.visible = false;
  liveWindow.group.visible = false;
  scene.add(liveDoor.group);
  scene.add(liveWindow.group);

  const minimap = drawMap(kit);
  minimap.shops = pads.map((p) => ({ x: p.x, z: p.z, name: p.name }));

  let active = null;
  let activeObj = null;
  const doors = [];
  let time = 0;

  const city = {
    name: 'Crust City',
    collision: built.collision,
    spawn: hq.spawn,
    teleports: kit.teleports,
    pads,
    doors,                  // the live door while there's a target (what the pizza delivers to)
    allDoors: kit.doors,    // every delivery door, as data
    targets: [],
    hideSpots: kit.hideSpots,
    hideouts: kit.hideouts,           // where thieves escape with your pizza (Phase 5)
    spawnPoints: kit.spawnPoints,     // where thieves come from
    breakableSpecs: kit.breakables,   // crates, trash cans, fruit stands and cones
    intersections,                    // road junctions
    roads: kit.roads,                 // { x0, z0, x1, z1, y } road rectangles
    navBounds: { minX: CC.minX, maxX: CC.maxX, minZ: CC.minZ, maxZ: CC.maxZ },
    minimap,
    lampMaterial: kit.lampMaterial,
    landmark: kit.landmark,
    stats: {
      windows: kit.windows.length, doorPanels: kit.doorPanels.length, awnings: kit.awnings.length,
      trampolines: kit.trampolines.length, trees: kit.trees.length, fencePanels: kit.fencePanels.length,
      billboards: kit.billboards.length,
      colliders: built.collision.colliders.length,
      climbables: built.collision.climbables.length, signs: kit.signs.length, plates: kit.plates.length,
      meshes: built.meshes.length,
    },

    // Makes a door the live delivery door (null: none). Returns the live door object.
    setActiveDoor(d) {
      if (active === d) return activeObj;
      if (active) {
        panels.setHidden(active.panel, false);
        activeObj.group.visible = false;
      }
      active = d;
      activeObj = null;
      doors.length = 0;
      if (!d) return null;
      activeObj = d.type === 'window' ? liveWindow : liveDoor;
      activeObj.place({
        x: d.position.x, y: d.position.y, z: d.position.z, yaw: d.facing, zoneOffset: d.zoneOffset,
        colour: d.type === 'window' ? undefined : d.panel.colour, name: d.name, data: d,
      });
      activeObj.group.visible = true;
      panels.setHidden(d.panel, true);
      doors.push(activeObj);
      return activeObj;
    },

    get activeDoor() {
      return active;
    },

    update(dt) {
      time += dt;
      for (const p of parts) if (p.update) p.update(dt);
      for (const u of kit.updaters) u.update(dt, time);
    },

    dispose() {
      city.setActiveDoor(null);
      for (const p of parts) {
        scene.remove(p.group);
        p.dispose();
      }
      for (const p of pads) {
        scene.remove(p.group);
        p.dispose();
      }
      for (const d of [liveDoor, liveWindow]) {
        scene.remove(d.group);
        d.dispose();
      }
      for (const m of kit.extraMeshes) {
        scene.remove(m);
        m.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
          for (const mm of mats) {
            if (mm.map) mm.map.dispose();
            mm.dispose();
          }
        });
      }
      for (const u of kit.updaters) if (u.dispose) u.dispose();
      scene.remove(outer);
      outer.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      built.dispose();
      minimap.canvas.width = minimap.canvas.height = 1;
    },
  };
  return city;
}

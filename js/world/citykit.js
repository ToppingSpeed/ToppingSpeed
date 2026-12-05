// Topping Speed: the city kit. Shared building blocks for every district file:
// buildings, faces, windows, doors, fire escapes, ladders, drainpipes, awnings,
// fences, dumpsters, AC units, water towers, streetlights, trees and the shapes
// the minimap draws.
//
// Everything solid goes through the WorldBuilder (a collider plus geometry merged
// into one vertex-coloured mesh per 80 m tile). Things that repeat a lot or move
// (windows, door panels, awnings, trampolines, trees, number plates) are only
// recorded here; city.js hands the lists to the instancers in objects.js.
//
// Faces: every building side is a "face" with an outward normal and a tangent u.
// North and south faces run along x (u = x); east and west faces run along z (u = z).
// "out" is the distance in front of the wall. Yaw: 0 = north (-Z), clockwise.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { RISE } from './collision.js';
import { WorldBuilder } from './builder.js';
import { toonMaterial } from './materials.js';
import { rng } from '../anim/math.js';

const CC = CONFIG.CITY;
const COL = CC.colours;
const OB = CONFIG.OBJECTS;
const PL = CONFIG.PLAYER;

// Darkens or lightens a hex colour (k < 1 darker, > 1 lighter).
export function shade(hex, k) {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) * k));
  const b = Math.min(255, Math.round((hex & 255) * k));
  return (r << 16) | (g << 8) | b;
}

// ---------- Faces ----------

// side: 'n' | 's' | 'e' | 'w'. b: { x0, z0, x1, z1, y0, top }
export function faceOf(b, side) {
  let f;
  switch (side) {
    case 'n': f = { nx: 0, nz: -1, axis: 'z', coord: b.z0, u0: b.x0, u1: b.x1 }; break;
    case 's': f = { nx: 0, nz: 1, axis: 'z', coord: b.z1, u0: b.x0, u1: b.x1 }; break;
    case 'w': f = { nx: -1, nz: 0, axis: 'x', coord: b.x0, u0: b.z0, u1: b.z1 }; break;
    default: f = { nx: 1, nz: 0, axis: 'x', coord: b.x1, u0: b.z0, u1: b.z1 }; break;
  }
  f.side = side;
  f.yaw = Math.atan2(f.nx, -f.nz);
  f.y0 = b.y0;
  f.top = b.top;
  f.used = [];        // [u0, u1, yMin, yMax] taken by doors, fire escapes, signs...
  f.building = b;
  return f;
}

// World x / z of a point u along the face, `out` metres in front of it.
export function fx(f, u, out) {
  return f.axis === 'z' ? u : f.coord + f.nx * out;
}
export function fz(f, u, out) {
  return f.axis === 'z' ? f.coord + f.nz * out : u;
}

// Axis-aligned world box from face-local ranges.
export function faceBounds(f, ua, ub, oa, ob) {
  const xa = fx(f, ua, oa), xb = fx(f, ub, ob);
  const za = fz(f, ua, oa), zb = fz(f, ub, ob);
  return [Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb)];
}

// The side of a wall-mounted box that touches the wall (never seen), plus its bottom.
function hidden(f) {
  return ({ n: 's', s: 'n', e: 'w', w: 'e' })[f.side] + 'b';
}

function overlaps(list, u0, u1, y0, y1) {
  for (const r of list) if (u0 < r[1] && u1 > r[0] && y0 < r[3] && y1 > r[2]) return true;
  return false;
}

// ---------- The kit ----------

export class CityKit {
  constructor() {
    this.b = new WorldBuilder({ chunkSize: CC.chunkSize });
    this.rand = rng(CC.seed);
    // Phase 5 props draw from their own stream, so the Phase 3 layout stays the same.
    this.rand5 = rng(CC.seed ^ 0x5a5a5);

    const b = this.b;
    b.defineMaterial('city', 0xffffff, { vertexColours: true });
    // Flat layers on the ground: drawn over it with a depth offset, never cast shadows.
    const layer = (k) => toonMaterial(0xffffff, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 4 });
    b.defineMaterial('ground', 0xffffff, { vertexColours: true, castShadow: false });
    b.defineMaterial('road', 0xffffff, { vertexColours: true, material: layer(1), castShadow: false });
    b.defineMaterial('paint', 0xffffff, { vertexColours: true, material: layer(2), castShadow: false });
    // Lamp heads and neon (unlit colours; Phase 7a switches them on at sunset).
    this.lampMaterial = new THREE.MeshBasicMaterial({ color: OB.streetlight.offColour });
    b.defineMaterial('lamp', 0xffffff, { material: this.lampMaterial, castShadow: false });
    // Chain-link fence panels: see-through.
    b.defineMaterial('chain', 0xffffff, {
      material: new THREE.MeshBasicMaterial({ color: 0x8f96a3, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
      castShadow: false,
    });

    // Lists for the instancers and the game.
    this.windows = [];      // { x, y, z, yaw, w, h, tint }
    this.fencePanels = [];  // { x, y, z, yaw, len, h, colour } picket fence panels (instanced)
    this.doorPanels = [];   // { x, y, z, yaw, type, w, h, colour, doorId }
    this.plates = [];       // { x, y, z, yaw, text }
    this.signs = [];        // { x, y, z, yaw, w, h, text, style }
    this.awnings = [];      // { x, y, z, yaw, width, colour, collider }
    this.trampolines = [];  // { x, y, z, collider }
    this.trees = [];        // { x, y, z, scale, seed }
    this.billboards = [];   // { x, y, z, yaw, w, h, design } rooftop ads (objects.js makeBillboards)
    this.doors = [];        // delivery doors (data, see addDoor)
    this.hideSpots = [];    // { x, y, z, kind } where you can hide from the police (Phase 5)
    this.hideouts = [];     // { x, y, z, yaw, kind: 'door' | 'manhole' } where thieves escape to
    this.spawnPoints = [];  // { x, y, z, yaw, kind: 'door' | 'manhole' | 'hatch' } where thieves come from
    this.breakables = [];   // { kind, x, y, z, yaw } crates, trash cans, fruit stands, cones
    this.roads = [];        // { x0, z0, x1, z1, y } every road strip (manholes, intersections)
    this.teleports = [];    // debug panel
    this.map = { rects: [], discs: [], polys: [] }; // minimap shapes
    this.extraMeshes = [];  // landmarks with their own textures
    this.updaters = [];     // animated landmarks: fn(dt, time)
    this.district = '';
  }

  // ---------- Minimap shapes ----------

  mapRect(x0, z0, x1, z1, colour, layer) {
    this.map.rects.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), colour, layer: layer || 0 });
  }

  mapDisc(x, z, r, colour, layer) {
    this.map.discs.push({ x, z, r, colour, layer: layer || 0 });
  }

  mapPoly(points, colour, layer) {
    this.map.polys.push({ points, colour, layer: layer || 0 });
  }

  tp(label, x, y, z, yaw) {
    this.teleports.push({ label, x, y, z, yaw });
  }

  // ---------- Ground layers ----------

  // A road rectangle (asphalt), drawn on the ground. Also on the minimap.
  road(x0, z0, x1, z1, y) {
    this.roads.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), y: y || 0 });
    this.b.rect(x0, z0, x1, z1, (y || 0) + 0.005, 'road', COL.asphalt);
    this.mapRect(x0, z0, x1, z1, COL.asphalt, 1);
  }

  // Fills the inside of a corner between two road edges with a curve (radius r).
  // (px, pz) is the corner; (dx, dz) = ±1 point from the corner into the fillet square.
  fillet(px, pz, dx, dz, r, y, colour) {
    const cx = px + dx * r;
    const cz = pz + dz * r;
    // The arc faces the corner: from (cx - dx*r, cz) to (cx, cz - dz*r).
    const a0 = Math.atan2(0, -dx);
    const a1 = Math.atan2(-dz, 0);
    let da = a1 - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const seg = 8;
    const pts = [[px, pz]];
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (da * i) / seg;
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
    const bb = this.b._batch('road', px, pz);
    this.b._setColour(colour || COL.asphalt);
    const yy = (y || 0) + 0.005;
    for (let i = 1; i < pts.length - 1; i++) {
      this.b._tri(bb, [px, yy, pz], [pts[i][0], yy, pts[i][1]], [pts[i + 1][0], yy, pts[i + 1][1]], 0, 1, 0);
    }
    this.mapPoly(pts, colour || COL.asphalt, 1);
  }

  // Dashed centre line along a road (axis-aligned). horizontal: runs along x.
  centreLine(x0, z0, x1, z1, y, colour) {
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const len = along ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const dash = 3;
    const gap = 3;
    const w = 0.15;
    const yy = (y || 0) + 0.01;
    for (let t = gap / 2; t + dash <= len; t += dash + gap) {
      if (along) {
        const xa = Math.min(x0, x1) + t;
        this.b.rect(xa, z0 - w, xa + dash, z0 + w, yy, 'paint', colour || COL.asphaltLine);
      } else {
        const za = Math.min(z0, z1) + t;
        this.b.rect(x0 - w, za, x0 + w, za + dash, yy, 'paint', colour || COL.asphaltLine);
      }
    }
  }

  // Zebra crossing on a road at (cx, cz). roadAlongX: the road runs east-west, so the
  // stripes run east-west too, stacked across the road's width.
  crossing(cx, cz, roadAlongX, width, y) {
    const alongX = roadAlongX;
    const n = Math.floor(width / 1.0);
    const yy = (y || 0) + 0.01;
    for (let i = 0; i < n; i++) {
      const o = -width / 2 + 0.25 + i * 1.0;
      if (alongX) this.b.rect(cx - 1.2, cz + o, cx + 1.2, cz + o + 0.5, yy, 'paint', COL.asphaltLine);
      else this.b.rect(cx + o, cz - 1.2, cx + o + 0.5, cz + 1.2, yy, 'paint', COL.asphaltLine);
    }
  }

  // Raised sidewalk / paving slab (collider, kerb sides).
  slab(x0, z0, x1, z1, top, colour, kerbColour) {
    const h = top === undefined ? CC.kerb : top;
    this.b.box(x0, 0, z0, x1, h, z1, 'city', { colour: colour || COL.sidewalk, noBottom: true, tag: 'pavement' });
    this.mapRect(x0, z0, x1, z1, colour || COL.sidewalk, 1);
  }

  // ---------- Buildings ----------

  // A building block. opts: { x0, z0, x1, z1, y0 (base), h (wall height above base),
  // colour, roofColour, parapet (m, 0 = none), cornice (bool), baseBand (colour),
  // tag, map (minimap colour) }. Returns a building record with its faces.
  building(o) {
    const b = this.b;
    const y0 = o.y0 || 0;
    const top = y0 + o.h;
    const wall = o.colour;
    b.box(o.x0, y0, o.z0, o.x1, top, o.z1, 'city', { colour: wall, noBottom: true, tag: o.tag || 'building' });
    // Roof: a slightly different colour drawn just over the top face.
    const roof = o.roofColour === undefined ? COL.roofTar : o.roofColour;
    if (roof !== null) b.rect(o.x0 + 0.02, o.z0 + 0.02, o.x1 - 0.02, o.z1 - 0.02, top + 0.02, 'city', roof);
    const rec = { x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1, y0, top, roofY: top, parapetTop: top, colour: wall };
    // Base band: a darker plinth (visual only).
    if (o.baseBand !== undefined && o.baseBand !== null) {
      const t = 0.06;
      const bh = 0.8;
      b.box(o.x0 - t, y0, o.z0 - t, o.x1 + t, y0 + bh, o.z1 + t, 'city', { colour: o.baseBand, collide: false, noBottom: true, noTop: false });
    }
    // Cornice band near the top (visual only, it sticks out a little).
    if (o.cornice) {
      const t = 0.14;
      b.box(o.x0 - t, top - 0.55, o.z0 - t, o.x1 + t, top - 0.2, o.z1 + t, 'city', { colour: shade(wall, 0.72), collide: false });
    }
    // Parapet round the roof edge: a lip to vault and kick off.
    if (o.parapet > 0) {
      const p = Math.min(o.parapet, CC.parapetMax);
      const t = CC.downtown.parapetThickness;
      const cap = shade(wall, 0.8);
      b.box(o.x0, top, o.z0, o.x1, top + p, o.z0 + t, 'city', { colour: cap, tag: 'parapet' });
      b.box(o.x0, top, o.z1 - t, o.x1, top + p, o.z1, 'city', { colour: cap, tag: 'parapet' });
      b.box(o.x0, top, o.z0 + t, o.x0 + t, top + p, o.z1 - t, 'city', { colour: cap, tag: 'parapet' });
      b.box(o.x1 - t, top, o.z0 + t, o.x1, top + p, o.z1 - t, 'city', { colour: cap, tag: 'parapet' });
      rec.parapetTop = top + p;
    }
    rec.faces = { n: faceOf(rec, 'n'), s: faceOf(rec, 's'), e: faceOf(rec, 'e'), w: faceOf(rec, 'w') };
    this.mapRect(o.x0, o.z0, o.x1, o.z1, o.map === undefined ? shade(wall, 0.8) : o.map, 2);
    return rec;
  }

  // Windows in a grid on a face. opts: { fromY, toY, rowGap, colGap, w, h, margin, tint }
  windowGrid(f, opts) {
    const o = opts || {};
    const w = o.w || 1.3;
    const h = o.h || 1.7;
    const colGap = o.colGap || 3.0;
    const rowGap = o.rowGap || CC.downtown.storey;
    const margin = o.margin === undefined ? 1.2 : o.margin;
    const fromY = o.fromY;
    const toY = o.toY === undefined ? f.top - 0.9 : o.toY;
    const span = f.u1 - f.u0 - margin * 2;
    if (span < w) return;
    const cols = Math.max(1, Math.floor(span / colGap) + 1);
    const step = cols > 1 ? (span - w) / (cols - 1) : 0;
    const start = f.u0 + margin + w / 2;
    for (let y = fromY; y + h <= toY + 0.001; y += rowGap) {
      for (let i = 0; i < cols; i++) {
        const u = cols > 1 ? start + step * i : (f.u0 + f.u1) / 2;
        if (overlaps(f.used, u - w / 2 - 0.2, u + w / 2 + 0.2, y - 0.2, y + h + 0.2)) continue;
        this.addWindow(f, u, y, w, h, o.tint);
      }
    }
  }

  addWindow(f, u, y, w, h, tint) {
    const r = this.rand();
    const t = tint !== undefined ? tint : r < 0.12 ? 0xffe2b0 : r < 0.24 ? 0xd8e8ff : 0xffffff;
    this.windows.push({ x: fx(f, u, 0.03), y: y + h / 2, z: fz(f, u, 0.03), yaw: f.yaw, w, h, tint: t });
  }

  // A shop front: a wide display window (and the door beside it, if asked).
  shopWindow(f, u, w, y0, h) {
    this.windows.push({ x: fx(f, u, 0.03), y: y0 + h / 2, z: fz(f, u, 0.03), yaw: f.yaw, w, h, tint: 0xfff4dc });
    // Sill.
    const s = faceBounds(f, u - w / 2 - 0.1, u + w / 2 + 0.1, 0, 0.12);
    this.b.box(s[0], y0 - 0.12, s[1], s[2], y0, s[3], 'city', { colour: COL.metal, collide: false, skip: hidden(f) });
    f.used.push([u - w / 2, u + w / 2, y0, y0 + h]);
  }

  // ---------- Doors ----------

  // A static door (frame, step and a closed panel) on a face at u, floor y.
  // type: 'door' | 'window'. Returns its position data.
  staticDoor(f, u, y, opts) {
    const o = opts || {};
    const type = o.type || 'door';
    const b = this.b;
    const W = type === 'window' ? 1.05 : 1.15;
    const H = type === 'window' ? 1.15 : 2.15;
    const sill = type === 'window' ? 0.95 : 0;     // window bottom above the floor
    const y0 = y + sill;
    const ink = COL.doorFrame;
    // Frame (posts and lintel), 0.2 m deep from the wall.
    const post = (ua, ub, ya, yb) => {
      const r = faceBounds(f, ua, ub, 0, 0.16);
      b.box(r[0], ya, r[1], r[2], yb, r[3], 'city', { colour: ink, collide: false, skip: hidden(f) });
    };
    post(u - W / 2 - 0.14, u - W / 2, y0, y0 + H + 0.14);
    post(u + W / 2, u + W / 2 + 0.14, y0, y0 + H + 0.14);
    post(u - W / 2 - 0.14, u + W / 2 + 0.14, y0 + H, y0 + H + 0.14);
    if (type === 'window') post(u - W / 2 - 0.14, u + W / 2 + 0.14, y0 - 0.12, y0);
    // Step and mat (doors only).
    if (type === 'door' && !o.noStep) {
      const st = faceBounds(f, u - 0.85, u + 0.85, 0, 0.55);
      b.box(st[0], y, st[1], st[2], y + 0.14, st[3], 'city', { colour: COL.step, tag: 'door step', skip: hidden(f) });
      const mt = faceBounds(f, u - 0.6, u + 0.6, 0.6, 1.3);
      b.rect(mt[0], mt[1], mt[2], mt[3], y + 0.02, 'paint', o.matColour || 0xb5523b);
    }
    // The panel itself is instanced (objects.js), so the active delivery door can swap it out.
    const panel = { x: fx(f, u, 0), y: y0, z: fz(f, u, 0), yaw: f.yaw, type, w: W, h: H, colour: o.colour || 0x2a9d8f, doorId: null };
    this.doorPanels.push(panel);
    f.used.push([u - W / 2 - 0.5, u + W / 2 + 0.6, y0 - 0.3, y0 + H + 0.4]);
    // House number beside it.
    if (o.number !== undefined && o.number !== null) {
      const pu = u + W / 2 + 0.45;
      this.plates.push({ x: fx(f, pu, 0.035), y: y0 + Math.min(H * 0.75, 1.6), z: fz(f, pu, 0.035), yaw: f.yaw, text: String(o.number) });
    }
    return { x: panel.x, y, z: panel.z, yaw: f.yaw, panel, W, H };
  }

  // A delivery door: a static door plus its data. opts: { id, district, type, customers,
  // number, street, colour, zoneOffset, name }
  // Data: { id, district, position: {x, y, z}, facing (yaw), type, customers, ... }
  addDoor(f, u, y, opts) {
    const d = this.staticDoor(f, u, y, opts);
    const door = {
      id: opts.id,
      district: opts.district || this.district,
      position: { x: d.x, y, z: d.z },
      facing: f.yaw,
      type: opts.type || 'door',
      customers: opts.customers || [],
      number: opts.number,
      street: opts.street || '',
      name: opts.name || ((opts.number !== undefined ? opts.number + ' ' : '') + (opts.street || '')),
      colour: opts.colour,
      zoneOffset: opts.zoneOffset === undefined ? (opts.type === 'window' ? 0.95 : 1.9) : opts.zoneOffset,
      panel: d.panel,
    };
    d.panel.doorId = door.id;
    this.doors.push(door);
    return door;
  }

  // ---------- Facade extras ----------

  // A bouncy awning over a shop front (1.4x jump height). width along the face.
  awning(f, u, width, y, colour) {
    const A = OB.awning;
    const r = faceBounds(f, u - width / 2, u + width / 2, 0, A.depth);
    const c = this.b.box(r[0], y + A.colliderTop - 0.25, r[1], r[2], y + A.colliderTop, r[3], null, { tag: 'awning' });
    const rec = { x: fx(f, u, 0), y, z: fz(f, u, 0), yaw: f.yaw, width, colour: colour || CONFIG.COLOURS.tomato, collider: c };
    c.bounce = { speed: PL.jump.speed * Math.sqrt(A.heightMultiplier), kind: 'awning', rec };
    this.awnings.push(rec);
    // Two support arms.
    for (const s of [-1, 1]) {
      const ua = u + s * (width / 2 - 0.08);
      const ar = faceBounds(f, ua - 0.03, ua + 0.03, 0, A.depth * 0.95);
      this.b.box(ar[0], y + A.lowEdge - 0.05, ar[1], ar[2], y + A.lowEdge, ar[3], 'city', { colour: COL.metal, collide: false, skip: hidden(f) });
    }
    f.used.push([u - width / 2, u + width / 2, y + 2.4, y + 3.6]);
    return rec;
  }

  // A wall-mounted AC unit (a foothold): 1.0 m wide, 0.7 tall, 0.6 out.
  acUnit(f, u, y) {
    if (overlaps(f.used, u - 0.7, u + 0.7, y - 0.3, y + 1.0)) return false;
    const r = faceBounds(f, u - 0.5, u + 0.5, 0, 0.62);
    this.b.box(r[0], y, r[1], r[2], y + 0.7, r[3], 'city', { colour: 0xd7d3cc, tag: 'ac unit', skip: hidden(f) });
    const g = faceBounds(f, u - 0.36, u + 0.36, 0.62, 0.64);
    this.b.box(g[0], y + 0.12, g[1], g[2], y + 0.58, g[3], 'city', { colour: 0x8a8594, collide: false, skip: hidden(f) });
    f.used.push([u - 0.6, u + 0.6, y - 0.1, y + 0.8]);
    return true;
  }

  // A ladder on a face (or hanging from an edge) from y0 up to y1. topY: the ledge to
  // pull up onto at the top (null: none). out: how far in front of the face it hangs.
  ladder(f, u, y0, y1, topY, opts) {
    const o = opts || {};
    const L = OB.ladder;
    const out = o.out || 0;
    const half = L.width / 2;
    const ink = o.colour || COL.metal;
    const top = (topY === null || topY === undefined ? y1 : topY) + (o.railAbove === undefined ? 0.9 : o.railAbove);
    for (const s of [-1, 1]) {
      const r = faceBounds(f, u + s * half - 0.04, u + s * half + 0.04, out + 0.05, out + 0.15);
      this.b.box(r[0], y0, r[1], r[2], top, r[3], 'city', { colour: ink, collide: false, skip: 'b' });
    }
    // Rungs: only the faces you can see between the rails.
    const ends = f.axis === 'z' ? 'ewb' : 'nsb';
    for (let y = y0 + 0.3; y < top - 0.1; y += L.rungGap) {
      const r = faceBounds(f, u - half, u + half, out + 0.07, out + 0.13);
      this.b.box(r[0], y, r[1], r[2], y + 0.05, r[3], 'city', { colour: ink, collide: false, skip: ends });
    }
    this.keepClear(f, u, topY);
    const c = this.b.climbable({
      x: fx(f, u, out), z: fz(f, u, out), nx: f.nx, nz: f.nz, halfWidth: half,
      minY: y0, maxY: (topY === null || topY === undefined ? y1 : topY) - 0.4, topY: topY === undefined ? null : topY,
      speed: L.climbSpeed, kind: 'ladder', name: o.name || 'ladder',
    });
    f.used.push([u - half - 0.3, u + half + 0.3, y0, top]);
    this.mapDisc(fx(f, u, out + 0.3), fz(f, u, out + 0.3), 0.6, 0xffc93c, 3);
    return c;
  }

  // Remembers where a climb tops out on a roof, so roof props stay out of the way.
  keepClear(f, u, topY) {
    if (topY === null || topY === undefined || !f.building) return;
    const bld = f.building;
    if (topY < bld.roofY - 0.1) return;
    (bld.roofClear || (bld.roofClear = [])).push([fx(f, u, -1.2), fz(f, u, -1.2)]);
  }

  // True if a roof box (x0..x1, z0..z1) on this building keeps clear of climb tops.
  roofFree(bld, x0, z0, x1, z1, margin) {
    if (!bld.roofClear) return true;
    const m = margin === undefined ? 2.2 : margin;
    for (const [x, z] of bld.roofClear) if (x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m) return false;
    return true;
  }

  // A drainpipe from y0 to the roof (climb it at 3 m/s).
  drainpipe(f, u, y0, y1, topY) {
    const D = OB.drainpipe;
    const g = new THREE.CylinderGeometry(D.radius, D.radius, y1 - y0 + 0.4, 6, 1, true);
    g.translate(fx(f, u, D.radius + 0.06), (y0 + y1 + 0.4) / 2, fz(f, u, D.radius + 0.06));
    this.b.geometry(g, 'city', 0x6c7086);
    // Brackets every 2.5 m.
    for (let y = y0 + 1.6; y < y1 - 1; y += 3.5) {
      const r = faceBounds(f, u - 0.16, u + 0.16, 0, D.radius * 2 + 0.08);
      this.b.box(r[0], y, r[1], r[2], y + 0.1, r[3], 'city', { colour: 0x4a4e63, collide: false, skip: hidden(f) });
    }
    // A hopper at the top.
    const hr = faceBounds(f, u - 0.2, u + 0.2, 0, 0.36);
    this.b.box(hr[0], y1 - 0.1, hr[1], hr[2], y1 + 0.3, hr[3], 'city', { colour: 0x4a4e63, collide: false, skip: hidden(f) });
    f.used.push([u - 0.45, u + 0.45, y0, y1]);
    this.keepClear(f, u, topY);
    return this.b.climbable({
      x: fx(f, u, 0), z: fz(f, u, 0), nx: f.nx, nz: f.nz, halfWidth: 0.25,
      minY: y0, maxY: (topY === null || topY === undefined ? y1 : topY) - 0.4, topY: topY === undefined ? null : topY,
      speed: D.climbSpeed, kind: 'drainpipe', name: 'drainpipe',
    });
  }

  // A fire escape: landings at each storey with stairs between them (the inner and
  // outer halves take turns), a drop ladder from the street to the first landing and
  // a ladder from the top landing to the roof if it's too high to mantle.
  // u0: the left end along the face. floors: landing heights (ascending).
  // Returns { landings: [{ u, y }] } (window doors go on landings).
  fireEscape(f, u0, floors, opts) {
    const o = opts || {};
    const F = OB.fireEscape;
    const b = this.b;
    const D = F.depth;
    const L = F.landing;
    const R = F.stairRun;
    const S = F.slab;
    const metal = o.colour || 0x3d405b;
    const rail = 0x2b2d42;
    const uA0 = u0, uA1 = u0 + L;                  // left landings
    const uS0 = uA1, uS1 = uA1 + R;                 // stairs
    const uB0 = uS1, uB1 = uS1 + L;                 // right landings
    const half = D / 2;
    const landings = [];
    const horizontal = f.axis === 'z';
    for (let i = 0; i < floors.length; i++) {
      const y = floors[i];
      const left = i % 2 === 0;
      const ua = left ? uA0 : uB0;
      const ub = left ? uA1 : uB1;
      const r = faceBounds(f, ua, ub, 0, D);
      b.box(r[0], y - S, r[1], r[2], y, r[3], 'city', { colour: metal, tag: 'fire escape' });
      // Railing along the outer edge (a gap for the drop ladder on the first landing).
      if (i === 0) {
        const rr = faceBounds(f, ua + 1.0, ub, D - 0.08, D);
        b.box(rr[0], y, rr[1], rr[2], y + F.railHeight, rr[3], 'city', { colour: rail, tag: 'railing' });
      } else {
        const rr = faceBounds(f, ua, ub, D - 0.08, D);
        b.box(rr[0], y, rr[1], rr[2], y + F.railHeight, rr[3], 'city', { colour: rail, tag: 'railing' });
      }
      landings.push({ u: (ua + ub) / 2, y, left });
      // Stairs to the next landing.
      if (i + 1 < floors.length) {
        const y1 = floors[i + 1];
        const oa = left ? 0 : half;
        const ob = left ? half : D;
        const sr = faceBounds(f, uS0, uS1, oa, ob);
        const upPos = left; // left to right = +u
        const rise = horizontal ? (upPos ? RISE.POS_X : RISE.NEG_X) : (upPos ? RISE.POS_Z : RISE.NEG_Z);
        b.ramp(sr[0], y - 0.25, sr[1], sr[2], y1, sr[3], rise, 'city', { lowY: y, colour: shade(metal, 1.15), tag: 'fire escape stairs' });
        // A handrail on the outer stair's outside edge.
        if (!left) {
          const hr = faceBounds(f, uS0, uS1, D - 0.06, D);
          b.box(hr[0], Math.min(y, y1) + 0.9, hr[1], hr[2], Math.max(y, y1) + 0.98, hr[3], 'city', { colour: rail, collide: false });
        }
      }
    }
    // Drop ladder from the street to the first landing, at its outer edge.
    const first = floors[0];
    this.ladder(f, uA0 + 0.5, f.y0, first, first, { out: D, railAbove: 1.0, name: 'fire escape ladder' });
    // To the roof from the top landing.
    const last = floors[floors.length - 1];
    const lastLeft = (floors.length - 1) % 2 === 0;
    const roofLip = f.building.parapetTop;
    if (roofLip - last > PL.mantle.maxHeight - 0.2) {
      const lu = lastLeft ? uA0 + L / 2 : uB0 + L / 2;
      this.ladder(f, lu, last, f.building.roofY, roofLip, { name: 'roof ladder' });
    }
    this.mapRect(...faceBounds(f, uA0, uB1, 0, D), 0x3d405b, 3);
    return { landings, u0: uA0, u1: uB1 };
  }

  // ---------- Street furniture ----------

  // A streetlight on the pavement, its arm reaching over the road towards (dirX, dirZ).
  streetlight(x, y, z, dirX, dirZ) {
    const S = OB.streetlight;
    const b = this.b;
    const ink = 0x2b2d42;
    b.box(x - 0.1, y, z - 0.1, x + 0.1, y + S.height, z + 0.1, 'city', { colour: ink, collide: false, skip: 'b' });
    const ax = x + dirX * S.armLength;
    const az = z + dirZ * S.armLength;
    b.box(Math.min(x, ax) - 0.05, y + S.height - 0.1, Math.min(z, az) - 0.05, Math.max(x, ax) + 0.05, y + S.height, Math.max(z, az) + 0.05, 'city', { colour: ink, collide: false, skip: 'b' });
    b.box(ax - 0.28, y + S.height - 0.3, az - 0.28, ax + 0.28, y + S.height - 0.08, az + 0.28, 'city', { colour: ink, collide: false, skip: 'b' });
    b.box(ax - 0.22, y + S.height - 0.38, az - 0.22, ax + 0.22, y + S.height - 0.3, az + 0.22, 'lamp', { collide: false, skip: 't' });
  }

  // Picket fence (vaultable) from (x0, z0) to (x1, z1), axis-aligned. The collider is a
  // thin wall; the pickets are instanced, see-through panels (objects.js makeFences).
  fence(x0, z0, x1, z1, y, opts) {
    const o = opts || {};
    const H = o.height || OB.fence.picket;
    const colour = o.colour || 0xf4f1e8;
    const b = this.b;
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    if (alongX) b.box(ax, y, z0 - 0.08, bx, y + H, z0 + 0.08, null, { tag: 'fence' });
    else b.box(x0 - 0.08, y, az, x0 + 0.08, y + H, bz, null, { tag: 'fence' });
    const len = alongX ? bx - ax : bz - az;
    const n = Math.max(1, Math.round(len / 2));
    const seg = len / n;
    for (let i = 0; i < n; i++) {
      const c = (alongX ? ax : az) + seg * (i + 0.5);
      this.fencePanels.push({ x: alongX ? c : x0, y, z: alongX ? z0 : c, yaw: alongX ? 0 : Math.PI / 2, len: seg, h: H, colour });
    }
    // Posts at the ends.
    for (const [px, pz] of [[x0, z0], [x1, z1]]) b.box(px - 0.07, y, pz - 0.07, px + 0.07, y + H + 0.08, pz + 0.07, 'city', { colour: shade(colour, 0.85), collide: false, skip: 'b' });
    this.mapRect(alongX ? ax : x0 - 0.3, alongX ? z0 - 0.3 : az, alongX ? bx : x0 + 0.3, alongX ? z0 + 0.3 : bz, 0xf4f1e8, 2);
  }

  // Chain-link fence (2.2 m: mantle it). Axis-aligned.
  chainFence(x0, z0, x1, z1, y, opts) {
    const o = opts || {};
    const H = o.height || OB.fence.chainLink;
    const b = this.b;
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    const post = 0x8a8f99;
    if (alongX) {
      b.box(ax, y, z0 - 0.05, bx, y + H, z0 + 0.05, 'chain', { tag: 'chain fence' });
      b.box(ax, y + H - 0.06, z0 - 0.04, bx, y + H, z0 + 0.04, 'city', { colour: post, collide: false });
      for (let s = ax; s <= bx + 0.01; s += 2.5) b.box(Math.min(s, bx) - 0.05, y, z0 - 0.05, Math.min(s, bx) + 0.05, y + H + 0.05, z0 + 0.05, 'city', { colour: post, collide: false });
    } else {
      b.box(x0 - 0.05, y, az, x0 + 0.05, y + H, bz, 'chain', { tag: 'chain fence' });
      b.box(x0 - 0.04, y + H - 0.06, az, x0 + 0.04, y + H, bz, 'city', { colour: post, collide: false });
      for (let s = az; s <= bz + 0.01; s += 2.5) b.box(x0 - 0.05, y, Math.min(s, bz) - 0.05, x0 + 0.05, y + H + 0.05, Math.min(s, bz) + 0.05, 'city', { colour: post, collide: false });
    }
    this.mapRect(alongX ? ax : x0 - 0.3, alongX ? z0 - 0.3 : az, alongX ? bx : x0 + 0.3, alongX ? z0 + 0.3 : bz, 0x8f96a3, 2);
  }

  // A dumpster against a wall (vault it; Phase 5 makes it a hide spot). yaw: the way its front faces.
  dumpster(x, y, z, yaw) {
    const D = OB.dumpster;
    const along = Math.abs(Math.sin(yaw)) < 0.5; // front faces north or south: long side along x
    const hw = (along ? D.w : D.d) / 2;
    const hd = (along ? D.d : D.w) / 2;
    const green = 0x2a6f4f;
    this.b.box(x - hw, y + 0.12, z - hd, x + hw, y + D.h - 0.05, z + hd, 'city', { colour: green, tag: 'dumpster' });
    this.b.box(x - hw - 0.03, y + D.h - 0.08, z - hd - 0.03, x + hw + 0.03, y + D.h, z + hd + 0.03, 'city', { colour: 0x1f4d37, collide: false });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      this.b.box(x + sx * (hw - 0.2) - 0.07, y, z + sz * (hd - 0.15) - 0.07, x + sx * (hw - 0.2) + 0.07, y + 0.14, z + sz * (hd - 0.15) + 0.07, 'city', { colour: 0x1a1423, collide: false });
    }
    this.hideSpots.push({ x, y, z, kind: 'dumpster' });
    this.mapRect(x - hw, z - hd, x + hw, z + hd, 0x2a6f4f, 3);
  }

  // A water tower on a roof: legs, a deck, a round tank and a cone roof.
  waterTower(x, y, z) {
    const b = this.b;
    const wood = 0x8c5a3c;
    const legH = 3.2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.box(x + sx * 1.5 - 0.12, y, z + sz * 1.5 - 0.12, x + sx * 1.5 + 0.12, y + legH, z + sz * 1.5 + 0.12, 'city', { colour: 0x3d405b, collide: false });
    }
    b.box(x - 2.1, y + legH - 0.2, z - 2.1, x + 2.1, y + legH, z + 2.1, 'city', { colour: 0x5a4a42, tag: 'water tower deck' });
    const tank = new THREE.CylinderGeometry(1.9, 1.9, 4, 10, 1);
    tank.translate(x, y + legH + 2, z);
    b.geometry(tank, 'city', wood);
    const cone = new THREE.ConeGeometry(2.15, 1.5, 10, 1);
    cone.translate(x, y + legH + 4.75, z);
    b.geometry(cone, 'city', 0x5a3e2e);
    // Collider: a box inside the tank (stand on top of it).
    b.box(x - 1.45, y + legH, z - 1.45, x + 1.45, y + legH + 4, z + 1.45, null, { tag: 'water tower' });
    // Bands.
    for (const by of [1.0, 2.8]) {
      const band = new THREE.CylinderGeometry(1.95, 1.95, 0.12, 10, 1, true);
      band.translate(x, y + legH + by, z);
      b.geometry(band, 'city', 0x3d405b);
    }
  }

  // A rooftop box (stair hut, vent, AC block).
  roofBox(x0, z0, x1, z1, y, h, colour, tag) {
    this.b.box(x0, y, z0, x1, y + h, z1, 'city', { colour, tag: tag || 'roof box' });
  }

  tree(x, y, z, scale, seed) {
    this.trees.push({ x, y, z, scale: scale || 1, seed: seed || Math.floor(this.rand() * 1e6) });
    this.mapDisc(x, z, 1.8 * (scale || 1), 0x3f8f4f, 2);
  }

  // A bench (sit-height box, a step up).
  bench(x, y, z, alongX) {
    const b = this.b;
    const hw = alongX ? 0.9 : 0.25;
    const hd = alongX ? 0.25 : 0.9;
    b.box(x - hw, y + 0.4, z - hd, x + hw, y + 0.48, z + hd, 'city', { colour: 0x9c6b45, tag: 'bench' });
    for (const s of [-1, 1]) {
      const lx = alongX ? x + s * (hw - 0.12) : x;
      const lz = alongX ? z : z + s * (hd - 0.12);
      b.box(lx - 0.06, y, lz - 0.2, lx + 0.06, y + 0.4, lz + 0.2, 'city', { colour: 0x2b2d42, collide: false });
    }
  }

  // A traffic cone: a breakable (js/world/breakables.js draws and smashes it).
  cone(x, y, z) {
    this.breakable('cone', x, y, z, 0);
  }

  // ---------- Phase 5: breakables, hideouts and thief spawn points ----------

  // kind: 'crate' | 'trashCan' | 'fruitStand' | 'cone'. Drawn by js/world/breakables.js.
  breakable(kind, x, y, z, yaw) {
    this.breakables.push({ kind, x, y, z, yaw: yaw || 0 });
  }

  // A manhole cover in the road: thieves pop out of it and dive back in with your pizza.
  manhole(x, y, z) {
    const b = this.b;
    b.disc(x, z, 0.52, y + 0.012, 'paint', 0x2b2833);
    b.disc(x, z, 0.44, y + 0.014, 'paint', 0x4a4654);
    b.rect(x - 0.3, z - 0.03, x + 0.3, z + 0.03, y + 0.016, 'paint', 0x2b2833);
    b.rect(x - 0.03, z - 0.3, x + 0.03, z + 0.3, y + 0.016, 'paint', 0x2b2833);
    this.hideouts.push({ x, y, z, yaw: 0, kind: 'manhole' });
    this.spawnPoints.push({ x, y, z, yaw: 0, kind: 'manhole' });
    this.mapDisc(x, z, 0.8, 0x2b2833, 3);
  }

  // A marked alley door: a dark back door with a yellow spray-painted X over it.
  // Thieves run for these with your pizza (and come out of them).
  markedDoor(f, u, y) {
    this.staticDoor(f, u, y, { colour: 0x3a1f2b, noStep: true });
    const out = 0.04;
    const cx = fx(f, u, out);
    const cz = fz(f, u, out);
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const g = new THREE.BoxGeometry(0.12, 0.9, 0.02);
      g.rotateZ(a);
      g.rotateY(f.axis === 'x' ? Math.PI / 2 : 0);
      g.translate(cx, y + 2.75, cz);
      this.b.geometry(g, 'city', 0xffc93c);
    }
    f.used.push([u - 0.6, u + 0.6, y + 2.2, y + 3.3]);
    const ox = fx(f, u, 0.9);
    const oz = fz(f, u, 0.9);
    this.hideouts.push({ x: ox, y, z: oz, yaw: f.yaw, kind: 'door' });
    this.spawnPoints.push({ x: ox, y, z: oz, yaw: f.yaw, kind: 'door' });
    this.mapRect(ox - 0.7, oz - 0.7, ox + 0.7, oz + 0.7, 0xffc93c, 3);
  }

  // A roof hatch (a stair hut's door): Rooftop Rats come out of these.
  roofHatch(x, y, z, yaw) {
    this.spawnPoints.push({ x, y, z, yaw: yaw || 0, kind: 'hatch' });
  }

  // A hedge you can hide in (a low box of leaves; you crouch inside it).
  hedge(x, y, z, alongX, len) {
    const L = (len || 2.4) / 2;
    const hw = alongX ? L : 0.5;
    const hd = alongX ? 0.5 : L;
    this.b.box(x - hw, y, z - hd, x + hw, y + 1.25, z + hd, 'city', { colour: 0x3f8f4f, tag: 'hedge' });
    this.b.box(x - hw + 0.08, y + 1.25, z - hd + 0.08, x + hw - 0.08, y + 1.35, z + hd - 0.08, 'city', { colour: 0x4fa65c, collide: false });
    this.hideSpots.push({ x, y, z, kind: 'hedge' });
    this.mapRect(x - hw, z - hd, x + hw, z + hd, 0x3f8f4f, 3);
  }

  // Manholes along every road strip (every `spacing` m, in a lane), after the districts.
  placeManholes(spacing) {
    const R = this.rand5;
    for (const r of this.roads) {
      const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
      const len = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
      const n = Math.floor(len / spacing);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.3 + R() * 0.4) / Math.max(1, n);
        const a = (alongX ? r.x0 : r.z0) + t * len;
        const c = alongX ? (r.z0 + r.z1) / 2 + (R() < 0.5 ? -2 : 2) : (r.x0 + r.x1) / 2 + (R() < 0.5 ? -2 : 2);
        const x = alongX ? a : c;
        const z = alongX ? c : a;
        // Not in a junction (where another road crosses).
        let inJunction = false;
        for (const o of this.roads) {
          if (o === r) continue;
          if (x > o.x0 - 2 && x < o.x1 + 2 && z > o.z0 - 2 && z < o.z1 + 2) inJunction = true;
        }
        if (!inJunction) this.manhole(x, r.y, z);
      }
    }
  }

  // Road junctions: where a road along x meets one along z (crossings, T-junctions and
  // corners, where the two only touch). The point is the middle of the shared square.
  intersections() {
    const list = [];
    const tol = 1;
    for (const a of this.roads) {
      if (a.x1 - a.x0 < a.z1 - a.z0) continue;
      for (const b of this.roads) {
        if (b.x1 - b.x0 >= b.z1 - b.z0) continue;
        // b's width lies along a, and b reaches a.
        if (b.x0 < a.x0 - tol || b.x1 > a.x1 + tol) continue;
        if (b.z1 < a.z0 - tol || b.z0 > a.z1 + tol) continue;
        const x = (b.x0 + b.x1) / 2;
        const z = (a.z0 + a.z1) / 2;
        let dup = false;
        for (const o of list) if (Math.abs(o.x - x) < 2 && Math.abs(o.z - z) < 2) dup = true;
        if (!dup) list.push({ x, y: Math.max(a.y, b.y), z });
      }
    }
    return list;
  }

  // A sign with text drawn into the shared sign atlas. style: 'shop' | 'neon' | 'street'.
  textSign(f, u, y, w, h, text, style, out) {
    this.signs.push({ x: fx(f, u, out === undefined ? 0.06 : out), y, z: fz(f, u, out === undefined ? 0.06 : out), yaw: f.yaw, w, h, text, style: style || 'shop' });
    const r = faceBounds(f, u - w / 2 - 0.05, u + w / 2 + 0.05, 0, Math.max(0.04, (out === undefined ? 0.06 : out) - 0.01));
    this.b.box(r[0], y - h / 2 - 0.05, r[1], r[2], y + h / 2 + 0.05, r[3], 'city', { colour: 0x1a1423, collide: false });
    f.used.push([u - w / 2, u + w / 2, y - h / 2, y + h / 2]);
  }

  // A trampoline in a yard (2x jump height). Visual is instanced (objects.js).
  trampoline(x, y, z) {
    const T = OB.trampoline;
    const r = T.radius * 0.85;
    const c = this.b.box(x - r, y, z - r, x + r, y + T.colliderTop, z + r, null, { tag: 'trampoline' });
    const rec = { x, y, z, collider: c };
    c.bounce = { speed: PL.jump.speed * Math.sqrt(T.heightMultiplier), kind: 'trampoline', rec };
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const lx = x + Math.cos(a) * T.radius;
      const lz = z + Math.sin(a) * T.radius;
      this.b.box(lx - 0.04, y, lz - 0.04, lx + 0.04, y + T.matHeight, lz + 0.04, 'city', { colour: 0x3d405b, collide: false });
    }
    this.trampolines.push(rec);
    this.mapDisc(x, z, T.radius, 0x2a9d8f, 3);
    return rec;
  }

  // ---------- Phase 3 extras: building variety and rooftop routes ----------

  // A pitched (gable) roof over a world box, ridge along x (alongX) or z. You collide
  // with two wedges and see thin sloped slabs with wall-coloured gable ends.
  gableRoof(x0, z0, x1, z1, yE, rise, alongX, wallColour, roofColour, opts) {
    const o = opts || {};
    const b = this.b;
    const ov = o.overhang === undefined ? 0.45 : o.overhang;
    const ovs = o.sideOverhang === undefined ? 0.3 : o.sideOverhang;
    const th = 0.16;
    // Work in (a, d): a along the ridge, d across it.
    const a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1;
    const d0 = alongX ? z0 : x0, d1 = alongX ? z1 : x1;
    const W = (a, d, y) => (alongX ? [a, y, d] : [d, y, a]);
    const dm = (d0 + d1) / 2;
    const yR = yE + rise;
    const slope = rise / (dm - d0);
    const yEo = yE - ov * slope;
    const A0 = a0 - ovs, A1 = a1 + ovs;
    const D0 = d0 - ov, D1 = d1 + ov;
    const batch = b._batch('city', (x0 + x1) / 2, (z0 + z1) / 2);
    const across = (k) => (alongX ? [0, 0, k] : [k, 0, 0]);
    const lengthwise = (k) => (alongX ? [k, 0, 0] : [0, 0, k]);
    b._setColour(roofColour);
    for (const [dEdge, out] of [[D0, -1], [D1, 1]]) {
      const t0 = W(A0, dEdge, yEo), t1 = W(A1, dEdge, yEo), t2 = W(A1, dm, yR), t3 = W(A0, dm, yR);
      b._quad(batch, t0, t1, t2, t3, 0, 1, 0);
      const u0 = W(A0, dEdge, yEo - th), u1 = W(A1, dEdge, yEo - th), u2 = W(A1, dm, yR - th), u3 = W(A0, dm, yR - th);
      b._quad(batch, u0, u1, u2, u3, 0, -1, 0);
      const ac = across(out);
      b._quad(batch, t0, t1, u1, u0, ac[0], 0, ac[2]);
      const l0 = lengthwise(-1), l1 = lengthwise(1);
      b._quad(batch, t0, t3, u3, u0, l0[0], 0, l0[2]);
      b._quad(batch, t1, t2, u2, u1, l1[0], 0, l1[2]);
    }
    // Ridge cap.
    const rc = alongX ? [A0, dm - 0.13, A1, dm + 0.13] : [dm - 0.13, A0, dm + 0.13, A1];
    b.box(rc[0], yR - 0.12, rc[1], rc[2], yR + 0.1, rc[3], 'city', { colour: shade(roofColour, 0.75), collide: false });
    // Gable ends (wall colour).
    b._setColour(wallColour);
    const g0 = lengthwise(-1), g1 = lengthwise(1);
    b._tri(batch, W(a0, d0, yE), W(a0, d1, yE), W(a0, dm, yR - 0.05), g0[0], 0, g0[2]);
    b._tri(batch, W(a1, d0, yE), W(a1, d1, yE), W(a1, dm, yR - 0.05), g1[0], 0, g1[2]);
    // Colliders: two wedges meeting at the ridge.
    if (alongX) {
      b.ramp(A0, yEo - 0.35, D0, A1, yR, dm, RISE.POS_Z, null, { lowY: yEo, tag: 'roof' });
      b.ramp(A0, yEo - 0.35, dm, A1, yR, D1, RISE.NEG_Z, null, { lowY: yEo, tag: 'roof' });
    } else {
      b.ramp(D0, yEo - 0.35, A0, dm, yR, A1, RISE.POS_X, null, { lowY: yEo, tag: 'roof' });
      b.ramp(dm, yEo - 0.35, A0, D1, yR, A1, RISE.NEG_X, null, { lowY: yEo, tag: 'roof' });
    }
    return { ridgeY: yR, eaveY: yEo };
  }

  // Sawtooth roof (a warehouse): teeth that rise towards +a and drop back down behind
  // a glazed face. Run up them and launch off the top. alongX: teeth run along x.
  sawtoothRoof(bld, alongX, colour) {
    const b = this.b;
    const a0 = alongX ? bld.x0 : bld.z0, a1 = alongX ? bld.x1 : bld.z1;
    const c0 = alongX ? bld.z0 : bld.x0, c1 = alongX ? bld.z1 : bld.x1;
    const n = Math.max(2, Math.round((a1 - a0) / 4.5));
    const len = (a1 - a0) / n;
    const rise = 1.6;
    const y = bld.roofY;
    for (let k = 0; k < n; k++) {
      const s0 = a0 + len * k, s1 = s0 + len;
      if (alongX) b.ramp(s0, y, c0, s1, y + rise, c1, RISE.POS_X, 'city', { colour, tag: 'sawtooth roof' });
      else b.ramp(c0, y, s0, c1, y + rise, s1, RISE.POS_Z, 'city', { colour, tag: 'sawtooth roof' });
      // Glazing on the steep face.
      const f = alongX ? faceOf({ x0: s1 - 0.01, z0: c0, x1: s1, z1: c1, y0: y, top: y + rise }, 'e')
        : faceOf({ x0: c0, z0: s1 - 0.01, x1: c1, z1: s1, y0: y, top: y + rise }, 's');
      this.windows.push({ x: fx(f, (c0 + c1) / 2, 0.03), y: y + rise / 2, z: fz(f, (c0 + c1) / 2, 0.03), yaw: f.yaw, w: c1 - c0 - 0.6, h: rise - 0.3, tint: 0xcfe8ff });
    }
    bld.roofY = y + rise;
    bld.parapetTop = y + rise;
    bld.noRoofProps = true;
  }

  // Shed roof: one slope rising across the building towards a street (a launch ramp).
  // rise: towards 'n', 's', 'e' or 'w'.
  shedRoof(bld, towards, rise, colour) {
    const y = bld.roofY;
    const R = { e: RISE.POS_X, w: RISE.NEG_X, s: RISE.POS_Z, n: RISE.NEG_Z }[towards];
    this.b.ramp(bld.x0, y, bld.z0, bld.x1, y + rise, bld.z1, R, 'city', { colour, tag: 'shed roof' });
    bld.parapetTop = y + rise;
    bld.noRoofProps = true;
  }

  // A balcony on a face (a foothold): slab, front and side rails. floorY: its floor.
  balcony(f, u, floorY, width, colour) {
    if (overlaps(f.used, u - width / 2 - 0.2, u + width / 2 + 0.2, floorY - 0.3, floorY + 2.4)) return false;
    const b = this.b;
    const D = 1.1;
    const s = faceBounds(f, u - width / 2, u + width / 2, 0, D);
    b.box(s[0], floorY - 0.15, s[1], s[2], floorY, s[3], 'city', { colour: colour || 0x8a8594, tag: 'balcony', skip: hidden(f).replace('b', '') });
    const rail = 0x2b2d42;
    const fr = faceBounds(f, u - width / 2, u + width / 2, D - 0.06, D);
    b.box(fr[0], floorY, fr[1], fr[2], floorY + 0.95, fr[3], 'city', { colour: rail, tag: 'balcony rail', skip: 'b' });
    for (const side of [-1, 1]) {
      const sr = faceBounds(f, u + side * width / 2 - 0.03, u + side * width / 2 + 0.03, 0, D);
      b.box(sr[0], floorY, sr[1], sr[2], floorY + 0.95, sr[3], 'city', { colour: rail, collide: false, skip: 'b' + hidden(f)[0] });
    }
    // A door out onto it (a tall window).
    this.addWindow(f, u, floorY + 0.1, 1.1, 2.0, 0xe8f4ff);
    f.used.push([u - width / 2 - 0.1, u + width / 2 + 0.1, floorY - 0.2, floorY + 2.3]);
    return true;
  }

  // Horizontal bands at each storey (visual).
  beltCourses(bld, y0, y1, step, colour) {
    const t = 0.07;
    for (let y = y0; y < y1 - 0.5; y += step) {
      this.b.box(bld.x0 - t, y, bld.z0 - t, bld.x1 + t, y + 0.18, bld.z1 + t, 'city', { colour, collide: false });
    }
  }

  // Vertical strips at the corners (visual).
  pilasters(bld, colour) {
    const t = 0.1;
    const w = 0.5;
    const ya = bld.y0 + 0.8, yb = bld.roofY - 0.2;
    for (const [x, z] of [[bld.x0, bld.z0], [bld.x1, bld.z0], [bld.x0, bld.z1], [bld.x1, bld.z1]]) {
      const sx = x === bld.x0 ? 1 : -1;
      const sz = z === bld.z0 ? 1 : -1;
      this.b.box(Math.min(x - sx * t, x + sx * w), ya, Math.min(z - sz * t, z + sz * w), Math.max(x - sx * t, x + sx * w), yb, Math.max(z - sz * t, z + sz * w), 'city', { colour, collide: false, skip: 'b' });
    }
  }

  // A rooftop billboard on legs, with a catwalk along its foot (stand on it, wall-run the board).
  billboard(x, y, z, yaw, w, design) {
    const b = this.b;
    const H = 3.2;
    const legH = 2.2;
    const alongX = Math.abs(Math.sin(yaw)) < 0.5;           // facing north or south: runs along x
    const fxn = Math.sin(yaw), fzn = -Math.cos(yaw);
    const hw = w / 2;
    const bx0 = alongX ? x - hw : x - 0.15, bx1 = alongX ? x + hw : x + 0.15;
    const bz0 = alongX ? z - 0.15 : z - hw, bz1 = alongX ? z + 0.15 : z + hw;
    b.box(bx0, y + legH, bz0, bx1, y + legH + H, bz1, 'city', { colour: 0x2b2d42, tag: 'billboard' });
    for (const s of [-0.7, 0.7]) {
      const lx = alongX ? x + s * hw : x - fxn * 0.6;
      const lz = alongX ? z - fzn * 0.6 : z + s * hw;
      b.box(lx - 0.12, y, lz - 0.12, lx + 0.12, y + legH, lz + 0.12, 'city', { colour: 0x3d405b, collide: false });
    }
    // Catwalk in front of the board, at its foot.
    const cx0 = alongX ? x - hw : Math.min(x + fxn * 0.15, x + fxn * 1.1);
    const cx1 = alongX ? x + hw : Math.max(x + fxn * 0.15, x + fxn * 1.1);
    const cz0 = alongX ? Math.min(z + fzn * 0.15, z + fzn * 1.1) : z - hw;
    const cz1 = alongX ? Math.max(z + fzn * 0.15, z + fzn * 1.1) : z + hw;
    b.box(cx0, y + legH - 0.12, cz0, cx1, y + legH, cz1, 'city', { colour: 0x6c7086, tag: 'billboard catwalk' });
    this.billboards.push({ x: x + fxn * 0.17, y: y + legH + H / 2, z: z + fzn * 0.17, yaw, w: w - 0.2, h: H - 0.2, design });
    this.mapRect(Math.min(bx0, cx0), Math.min(bz0, cz0), Math.max(bx1, cx1), Math.max(bz1, cz1), 0xffc93c, 3);
  }

  // An antenna mast with a dish (visual).
  antenna(x, y, z, h) {
    const b = this.b;
    b.box(x - 0.06, y, z - 0.06, x + 0.06, y + h, z + 0.06, 'city', { colour: 0x8a8f99, collide: false, skip: 'b' });
    b.box(x - 0.6, y + h * 0.7, z - 0.03, x + 0.6, y + h * 0.7 + 0.05, z + 0.03, 'city', { colour: 0x8a8f99, collide: false });
    b.box(x - 0.03, y + h * 0.85, z - 0.45, x + 0.03, y + h * 0.85 + 0.05, z + 0.45, 'city', { colour: 0x8a8f99, collide: false });
    const dish = new THREE.ConeGeometry(0.45, 0.3, 8, 1, true);
    dish.rotateZ(Math.PI / 2 + 0.5);
    dish.translate(x + 0.4, y + 0.6, z);
    this.b.geometry(dish, 'city', 0xe8e2d0);
  }

  // A low glass skylight (step onto it).
  skylight(x0, z0, x1, z1, y) {
    this.b.box(x0, y, z0, x1, y + 0.32, z1, 'city', { colour: 0x9fd4f5, tag: 'skylight', noBottom: true });
    this.b.box(x0 - 0.06, y, z0 - 0.06, x1 + 0.06, y + 0.12, z1 + 0.06, 'city', { colour: 0x6c7086, collide: false, noBottom: true });
  }

  // Roof garden planters (0.4 m: step onto them) with a small tree.
  planter(x0, z0, x1, z1, y, withTree) {
    this.b.box(x0, y, z0, x1, y + 0.4, z1, 'city', { colour: 0x9c6b45, tag: 'planter', noBottom: true });
    this.b.rect(x0 + 0.08, z0 + 0.08, x1 - 0.08, z1 - 0.08, y + 0.42, 'city', 0x5d9a4b);
    if (withTree) this.tree((x0 + x1) / 2, y + 0.4, (z0 + z1) / 2, 0.55);
  }

  // A plank or steel catwalk between two roofs (a ramp if the ends differ in height).
  // Runs from (xa, za) at height ya to (xb, zb) at yb, axis-aligned. kind: 'plank' | 'catwalk'.
  bridge(xa, za, ya, xb, zb, yb, width, kind) {
    const b = this.b;
    const alongX = Math.abs(xb - xa) >= Math.abs(zb - za);
    const hw = width / 2;
    const lo = Math.min(ya, yb), hi = Math.max(ya, yb);
    const deck = kind === 'plank' ? 0x9c6b45 : 0x6c7086;
    const x0 = alongX ? Math.min(xa, xb) : xa - hw, x1 = alongX ? Math.max(xa, xb) : xa + hw;
    const z0 = alongX ? za - hw : Math.min(za, zb), z1 = alongX ? za + hw : Math.max(za, zb);
    const t = kind === 'plank' ? 0.12 : 0.18;
    if (hi - lo < 0.05) {
      b.box(x0, lo - t, z0, x1, lo, z1, 'city', { colour: deck, tag: kind });
    } else {
      // Rises towards the higher end.
      const highAtMax = alongX ? (xb > xa ? yb > ya : ya > yb) : (zb > za ? yb > ya : ya > yb);
      const rise = alongX ? (highAtMax ? RISE.POS_X : RISE.NEG_X) : (highAtMax ? RISE.POS_Z : RISE.NEG_Z);
      b.ramp(x0, lo - t, z0, x1, hi, z1, rise, 'city', { lowY: lo, colour: deck, tag: kind });
    }
    if (kind === 'catwalk') {
      // Thin side rails (visual; at waist height they'd only snag you).
      const rail = 0x2b2d42;
      for (const s of [-1, 1]) {
        if (alongX) {
          const zz = za + s * (hw - 0.03);
          const pa = [x0, zz], pb = [x1, zz];
          const g = new THREE.BufferGeometry();
          const ya0 = (xa < xb ? ya : yb) + 0.95, yb0 = (xa < xb ? yb : ya) + 0.95;
          g.setAttribute('position', new THREE.Float32BufferAttribute([pa[0], ya0, pa[1] - 0.03, pb[0], yb0, pb[1] - 0.03, pb[0], yb0 - 0.08, pb[1] - 0.03, pa[0], ya0 - 0.08, pa[1] - 0.03], 3));
          g.setIndex([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
          this.b.geometry(g, 'city', rail);
          for (let p = x0 + 0.5; p < x1; p += 2) {
            const k = (p - Math.min(xa, xb)) / Math.max(0.01, Math.abs(xb - xa));
            const yy = (xa < xb ? ya : yb) + ((xa < xb ? yb : ya) - (xa < xb ? ya : yb)) * k;
            b.box(p - 0.03, yy, zz - 0.03, p + 0.03, yy + 0.95, zz + 0.03, 'city', { colour: rail, collide: false, skip: 'b' });
          }
        } else {
          const xx = xa + s * (hw - 0.03);
          const ya0 = (za < zb ? ya : yb) + 0.95, yb0 = (za < zb ? yb : ya) + 0.95;
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute([xx - 0.03, ya0, z0, xx - 0.03, yb0, z1, xx - 0.03, yb0 - 0.08, z1, xx - 0.03, ya0 - 0.08, z0], 3));
          g.setIndex([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
          this.b.geometry(g, 'city', rail);
          for (let p = z0 + 0.5; p < z1; p += 2) {
            const k = (p - Math.min(za, zb)) / Math.max(0.01, Math.abs(zb - za));
            const yy = (za < zb ? ya : yb) + ((za < zb ? yb : ya) - (za < zb ? ya : yb)) * k;
            b.box(xx - 0.03, yy, p - 0.03, xx + 0.03, yy + 0.95, p + 0.03, 'city', { colour: rail, collide: false, skip: 'b' });
          }
        }
      }
    }
    this.mapRect(x0, z0, x1, z1, kind === 'plank' ? 0x9c6b45 : 0x8a8f99, 3);
  }

  // A roller-shutter door (warehouses), visual.
  shutter(f, u, y, w, h) {
    const r = faceBounds(f, u - w / 2, u + w / 2, 0, 0.06);
    this.b.box(r[0], y, r[1], r[2], y + h, r[3], 'city', { colour: 0xb9b3bd, collide: false, skip: hidden(f) });
    for (let yy = y + 0.3; yy < y + h; yy += 0.35) {
      const rr = faceBounds(f, u - w / 2, u + w / 2, 0.06, 0.08);
      this.b.box(rr[0], yy, rr[1], rr[2], yy + 0.04, rr[3], 'city', { colour: 0x8a8594, collide: false, skip: hidden(f) });
    }
    const hd = faceBounds(f, u - w / 2 - 0.15, u + w / 2 + 0.15, 0, 0.3);
    this.b.box(hd[0], y + h, hd[1], hd[2], y + h + 0.35, hd[3], 'city', { colour: 0x6c7086, collide: false, skip: hidden(f) });
    f.used.push([u - w / 2 - 0.3, u + w / 2 + 0.3, y, y + h + 0.4]);
  }

  // A flat entrance canopy (a step to the first floor), visual and solid.
  canopy(f, u, y, w) {
    const r = faceBounds(f, u - w / 2, u + w / 2, 0, 1.6);
    this.b.box(r[0], y + 2.9, r[1], r[2], y + 3.1, r[3], 'city', { colour: 0x3d405b, tag: 'canopy' });
    f.used.push([u - w / 2, u + w / 2, y + 2.7, y + 3.3]);
  }
}

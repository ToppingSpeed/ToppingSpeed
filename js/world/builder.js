// Topping Speed: world builder.
// Adds boxes, ramps, water and signs to a map: each solid piece gets a collider,
// and all static geometry is merged into one mesh per material, so a whole map
// draws in a handful of calls.
//
// Phase 3 additions for the city:
//   - vertex-coloured materials: many colours share one material and one draw call
//     (defineMaterial(key, 0xffffff, { vertexColours: true }) then box(..., { colour }))
//   - chunks: with { chunkSize } the merged geometry is split into square tiles, so
//     the camera only draws the tiles in view (frustum culling)
//   - geometry(): merges any ready-made BufferGeometry (pipes, discs, rounded props)
//   - box() and ramp() return their collider, so objects can tag it (bounce pads)

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { CollisionWorld, RISE } from './collision.js';
import { gridMaterial, toonMaterial } from './materials.js';

const SIGN_FONT = "700 64px 'Fredoka', ui-rounded, system-ui, sans-serif";
const _col = new THREE.Color();

export class WorldBuilder {
  // opts: { chunkSize (m, 0 = one mesh per material) }
  constructor(opts) {
    this.collision = new CollisionWorld();
    this.chunkSize = (opts && opts.chunkSize) || 0;
    this.batches = new Map();   // batch key -> { material, vc, pos: [], nrm: [], col: [] }
    this.materials = new Map(); // material key -> { material, vc, chunked }
    this.meshes = [];           // extra meshes (signs, water, ground)
    this.disposables = [];
    // Current colour for vertex-coloured boxes (r, g, b in linear space).
    this._r = 1;
    this._g = 1;
    this._b = 1;
  }

  // Registers a material under a key (grid-toon by default).
  // opts: { material, vertexColours, chunked (default true when the builder has chunks), shadows }
  defineMaterial(key, colour, opts) {
    const o = opts || {};
    let m = o.material;
    if (!m) m = o.vertexColours ? toonMaterial(0xffffff, { vertexColors: true }) : gridMaterial(colour, o);
    this.materials.set(key, {
      material: m,
      vc: !!o.vertexColours,
      chunked: o.chunked !== false,
      castShadow: o.castShadow !== false,
      receiveShadow: o.receiveShadow !== false,
    });
    this.disposables.push(m);
    return m;
  }

  _batch(key, cx, cz) {
    const def = this.materials.get(key);
    if (!def) throw new Error('Unknown material: ' + key);
    let bk = key;
    let ix = 0;
    let iz = 0;
    if (this.chunkSize > 0 && def.chunked) {
      ix = Math.floor(cx / this.chunkSize);
      iz = Math.floor(cz / this.chunkSize);
      bk = key + '@' + ix + ',' + iz;
    }
    let b = this.batches.get(bk);
    if (!b) {
      b = { key, material: def.material, vc: def.vc, castShadow: def.castShadow, receiveShadow: def.receiveShadow, pos: [], nrm: [], col: [] };
      this.batches.set(bk, b);
    }
    return b;
  }

  _setColour(hex) {
    if (hex === undefined || hex === null) {
      this._r = this._g = this._b = 1;
      return;
    }
    _col.set(hex);
    this._r = _col.r;
    this._g = _col.g;
    this._b = _col.b;
  }

  // Two triangles (a, b, c, d in order around the face), wound to face `ref`.
  _quad(batch, a, b, c, d, rx, ry, rz) {
    this._tri(batch, a, b, c, rx, ry, rz);
    this._tri(batch, a, c, d, rx, ry, rz);
  }

  _tri(batch, a, b, c, rx, ry, rz) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len < 1e-9) return; // degenerate
    nx /= len; ny /= len; nz /= len;
    let p0 = a, p1 = b, p2 = c;
    if (nx * rx + ny * ry + nz * rz < 0) {
      p1 = c;
      p2 = b;
      nx = -nx; ny = -ny; nz = -nz;
    }
    batch.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    batch.nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    if (batch.vc) batch.col.push(this._r, this._g, this._b, this._r, this._g, this._b, this._r, this._g, this._b);
  }

  // Solid box. opts: { collide (default true), visible (default true), tag, colour (vertex-coloured
  // materials), bottom (draw the bottom face even at ground level), noBottom, noTop, skip }
  // Returns the collider (or null).
  box(x0, y0, z0, x1, y1, z1, matKey, opts) {
    const o = opts || {};
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
    let collider = null;
    if (o.collide !== false) collider = this.collision.addBox(minX, minY, minZ, maxX, maxY, maxZ, o.tag);
    if (o.visible === false || !matKey) return collider;
    const b = this._batch(matKey, (minX + maxX) / 2, (minZ + maxZ) / 2);
    this._setColour(o.colour);
    const p000 = [minX, minY, minZ], p100 = [maxX, minY, minZ], p110 = [maxX, maxY, minZ], p010 = [minX, maxY, minZ];
    const p001 = [minX, minY, maxZ], p101 = [maxX, minY, maxZ], p111 = [maxX, maxY, maxZ], p011 = [minX, maxY, maxZ];
    // opts.skip: faces nobody sees, e.g. 'n' for the side against a north wall ('n', 's',
    // 'e', 'w', 't' top, 'b' bottom).
    const k = o.skip || '';
    if (!o.noTop && k.indexOf('t') < 0) this._quad(b, p010, p110, p111, p011, 0, 1, 0);
    if (!o.noBottom && k.indexOf('b') < 0 && (o.bottom || minY > 0.001)) this._quad(b, p000, p100, p101, p001, 0, -1, 0);
    if (k.indexOf('n') < 0) this._quad(b, p000, p100, p110, p010, 0, 0, -1);
    if (k.indexOf('s') < 0) this._quad(b, p001, p101, p111, p011, 0, 0, 1);
    if (k.indexOf('w') < 0) this._quad(b, p000, p001, p011, p010, -1, 0, 0);
    if (k.indexOf('e') < 0) this._quad(b, p100, p101, p111, p110, 1, 0, 0);
    return collider;
  }

  // A flat quad lying on y (no collider), e.g. road paint. Corners in order round the face.
  flat(points, y, matKey, colour) {
    const b = this._batch(matKey, (points[0][0] + points[2][0]) / 2, (points[0][1] + points[2][1]) / 2);
    this._setColour(colour);
    const p = points.map((q) => [q[0], y, q[1]]);
    this._quad(b, p[0], p[1], p[2], p[3], 0, 1, 0);
  }

  // A flat rectangle on y (no collider).
  rect(x0, z0, x1, z1, y, matKey, colour) {
    this.flat([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y, matKey, colour);
  }

  // A flat disc or ring on y (no collider). inner = 0 for a disc. a0..a1 for an arc (radians, 0 = +X).
  disc(cx, cz, radius, y, matKey, colour, opts) {
    const o = opts || {};
    const inner = o.inner || 0;
    const a0 = o.a0 === undefined ? 0 : o.a0;
    const a1 = o.a1 === undefined ? Math.PI * 2 : o.a1;
    const seg = o.segments || 32;
    const b = this._batch(matKey, cx, cz);
    this._setColour(colour);
    for (let i = 0; i < seg; i++) {
      const t0 = a0 + ((a1 - a0) * i) / seg;
      const t1 = a0 + ((a1 - a0) * (i + 1)) / seg;
      const o0 = [cx + Math.cos(t0) * radius, y, cz + Math.sin(t0) * radius];
      const o1 = [cx + Math.cos(t1) * radius, y, cz + Math.sin(t1) * radius];
      if (inner > 0) {
        const i0 = [cx + Math.cos(t0) * inner, y, cz + Math.sin(t0) * inner];
        const i1 = [cx + Math.cos(t1) * inner, y, cz + Math.sin(t1) * inner];
        this._quad(b, i0, o0, o1, i1, 0, 1, 0);
      } else {
        this._tri(b, [cx, y, cz], o0, o1, 0, 1, 0);
      }
    }
  }

  // Wedge rising from lowY (default y0) to y1 in the `rise` direction (RISE.*).
  // opts: { lowY, collide, visible, tag, colour }. Returns the collider (or null).
  ramp(x0, y0, z0, x1, y1, z1, rise, matKey, opts) {
    const o = opts || {};
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
    const lowY = o.lowY === undefined ? minY : o.lowY;
    let collider = null;
    if (o.collide !== false) collider = this.collision.addRamp(minX, minY, minZ, maxX, maxY, maxZ, rise, lowY, o.tag);
    if (o.visible === false || !matKey) return collider;
    const h = (x, z) => {
      let t;
      if (rise === RISE.POS_X) t = (x - minX) / (maxX - minX);
      else if (rise === RISE.NEG_X) t = (maxX - x) / (maxX - minX);
      else if (rise === RISE.POS_Z) t = (z - minZ) / (maxZ - minZ);
      else t = (maxZ - z) / (maxZ - minZ);
      return lowY + (maxY - lowY) * t;
    };
    const b = this._batch(matKey, (minX + maxX) / 2, (minZ + maxZ) / 2);
    this._setColour(o.colour);
    const t00 = [minX, h(minX, minZ), minZ], t10 = [maxX, h(maxX, minZ), minZ];
    const t11 = [maxX, h(maxX, maxZ), maxZ], t01 = [minX, h(minX, maxZ), maxZ];
    const b00 = [minX, minY, minZ], b10 = [maxX, minY, minZ], b11 = [maxX, minY, maxZ], b01 = [minX, minY, maxZ];
    const sx = rise === RISE.POS_X ? -1 : rise === RISE.NEG_X ? 1 : 0;
    const sz = rise === RISE.POS_Z ? -1 : rise === RISE.NEG_Z ? 1 : 0;
    this._quad(b, t00, t10, t11, t01, sx * 0.5, 1, sz * 0.5);   // slope
    if (minY > 0.001 && !o.noBottom) this._quad(b, b00, b10, b11, b01, 0, -1, 0);
    // Sides: skip the zero-height face at the low end.
    const lowSide = (isLowEnd) => minY === lowY && isLowEnd;
    if (!lowSide(rise === RISE.POS_Z)) this._quad(b, b00, b10, t10, t00, 0, 0, -1);
    if (!lowSide(rise === RISE.NEG_Z)) this._quad(b, b01, b11, t11, t01, 0, 0, 1);
    if (!lowSide(rise === RISE.POS_X)) this._quad(b, b00, b01, t01, t00, -1, 0, 0);
    if (!lowSide(rise === RISE.NEG_X)) this._quad(b, b10, b11, t11, t10, 1, 0, 0);
    return collider;
  }

  // Merges a ready-made geometry (already in world space) into a material batch.
  // Normals are taken from the geometry (computed if missing). No collider.
  geometry(geo, matKey, colour) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.boundingSphere) g.computeBoundingSphere();
    const c = g.boundingSphere.center;
    const b = this._batch(matKey, c.x, c.z);
    this._setColour(colour);
    const pos = g.attributes.position.array;
    const nrm = g.attributes.normal.array;
    for (let i = 0; i < pos.length; i++) {
      b.pos.push(pos[i]);
      b.nrm.push(nrm[i]);
    }
    if (b.vc) {
      const n = pos.length / 3;
      for (let i = 0; i < n; i++) b.col.push(this._r, this._g, this._b);
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }

  // Water surface. respawns: [{ x, y, z, yaw }] on its banks. opts: { colour, opacity, visible }
  water(minX, minZ, maxX, maxZ, surfaceY, bottomY, respawns, opts) {
    const o = opts || {};
    const w = this.collision.addWater(minX, minZ, maxX, maxZ, surfaceY, bottomY, respawns);
    if (o.visible === false) return w;
    const geo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ);
    geo.rotateX(-Math.PI / 2);
    const mat = toonMaterial(o.colour || CONFIG.COLOURS.glass, { transparent: true, opacity: o.opacity || 0.72 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((minX + maxX) / 2, surfaceY, (minZ + maxZ) / 2);
    mesh.receiveShadow = true;
    mesh.name = 'water';
    this.meshes.push(mesh);
    this.disposables.push(geo, mat);
    return w;
  }

  // A climbable ladder or drainpipe (no collider; it hangs on a solid wall or edge).
  climbable(c) {
    return this.collision.addClimbable(c);
  }

  // Any ready-made mesh (it's disposed with the map).
  addMesh(mesh) {
    this.meshes.push(mesh);
    mesh.traverse((o) => {
      if (o.geometry) this.disposables.push(o.geometry);
      if (o.material) {
        const list = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of list) {
          this.disposables.push(m);
          if (m.map) this.disposables.push(m.map);
        }
      }
    });
    return mesh;
  }

  // A sign board with one or two lines of text. Faces `yaw` (0 = north / -Z).
  // opts: { width, post (true = on a post at ground level), colour, postHeight }
  sign(title, subtitle, x, y, z, yaw, opts) {
    const o = opts || {};
    const width = o.width || 4;
    const height = width / 3;
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 256;
    const g = canvas.getContext('2d');
    g.fillStyle = o.colour || '#1A1423';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = '#FFC93C';
    g.lineWidth = 12;
    g.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const line = (text, size, cy, colour) => {
      g.font = SIGN_FONT.replace('64px', size + 'px');
      let s = size;
      while (g.measureText(text).width > canvas.width - 60 && s > 20) {
        s -= 4;
        g.font = SIGN_FONT.replace('64px', s + 'px');
      }
      g.lineWidth = s / 6;
      g.strokeStyle = '#1A1423';
      g.strokeText(text, canvas.width / 2, cy);
      g.fillStyle = colour;
      g.fillText(text, canvas.width / 2, cy);
    };
    if (subtitle) {
      line(title, 92, 96, '#FFFFFF');
      line(subtitle, 52, 184, '#FFC93C');
    } else {
      line(title, 110, 128, '#FFFFFF');
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    const group = new THREE.Group();
    const board = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: tex }));
    const back = new THREE.Mesh(new THREE.BoxGeometry(width + 0.12, height + 0.12, 0.08), toonMaterial(CONFIG.COLOURS.outline));
    back.position.z = -0.045; // behind the board (the board faces +Z)
    group.add(board);
    group.add(back);
    let baseY = 0;
    if (o.post !== false) {
      const postH = o.postHeight || 1.4;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, postH, 0.16), toonMaterial(CONFIG.COLOURS.outline));
      post.position.set(0, postH / 2, -0.1);
      group.add(post);
      baseY = postH + height / 2;
      this.disposables.push(post.geometry, post.material);
    }
    board.position.y = baseY;
    back.position.y = baseY;
    // A plane faces +Z; turn it to face `yaw`.
    group.rotation.y = Math.PI - yaw;
    group.position.set(x, y, z);
    group.name = 'sign: ' + title;
    this.meshes.push(group);
    this.disposables.push(tex, board.geometry, board.material, back.geometry, back.material);
    return group;
  }

  // Merges the batches, adds everything to the scene and builds the collision grid.
  build(scene) {
    this.collision.build();
    const added = [];
    for (const [key, b] of this.batches) {
      if (b.pos.length === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
      if (b.vc) geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, b.material);
      mesh.name = 'blocks: ' + key;
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      scene.add(mesh);
      added.push(mesh);
      this.disposables.push(geo);
      b.pos = null;
      b.nrm = null;
      b.col = null;
    }
    for (const m of this.meshes) {
      scene.add(m);
      added.push(m);
    }
    const disposables = this.disposables;
    return {
      collision: this.collision,
      meshes: added,
      dispose() {
        for (const m of added) scene.remove(m);
        for (const d of disposables) if (d && d.dispose) d.dispose();
      },
    };
  }
}

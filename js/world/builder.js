// Topping Speed: world builder.
// Adds boxes, ramps, water and signs to a map: each solid piece gets a collider,
// and all static geometry is merged into one mesh per material, so a whole map
// draws in a handful of calls. city.js (Phase 3) builds districts with this too.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { CollisionWorld, RISE } from './collision.js';
import { gridMaterial, toonMaterial } from './materials.js';

const SIGN_FONT = "700 64px 'Fredoka', ui-rounded, system-ui, sans-serif";

export class WorldBuilder {
  constructor() {
    this.collision = new CollisionWorld();
    this.batches = new Map();   // material key -> { material, pos: [], nrm: [] }
    this.materials = new Map(); // material key -> material
    this.meshes = [];           // extra meshes (signs, water, ground)
    this.disposables = [];
  }

  // Registers a material under a key (grid-toon by default).
  defineMaterial(key, colour, opts) {
    const m = opts && opts.material ? opts.material : gridMaterial(colour, opts);
    this.materials.set(key, m);
    this.disposables.push(m);
    return m;
  }

  _batch(key) {
    let b = this.batches.get(key);
    if (!b) {
      const material = this.materials.get(key);
      if (!material) throw new Error('Unknown material: ' + key);
      b = { material, pos: [], nrm: [] };
      this.batches.set(key, b);
    }
    return b;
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
    let p = [a, b, c];
    if (nx * rx + ny * ry + nz * rz < 0) {
      p = [a, c, b];
      nx = -nx; ny = -ny; nz = -nz;
    }
    for (const v of p) {
      batch.pos.push(v[0], v[1], v[2]);
      batch.nrm.push(nx, ny, nz);
    }
  }

  // Solid box. opts: { collide (default true), visible (default true), tag, bottom (draw bottom face) }
  box(x0, y0, z0, x1, y1, z1, matKey, opts) {
    const o = opts || {};
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
    if (o.collide !== false) this.collision.addBox(minX, minY, minZ, maxX, maxY, maxZ, o.tag);
    if (o.visible === false) return;
    const b = this._batch(matKey);
    const p000 = [minX, minY, minZ], p100 = [maxX, minY, minZ], p110 = [maxX, maxY, minZ], p010 = [minX, maxY, minZ];
    const p001 = [minX, minY, maxZ], p101 = [maxX, minY, maxZ], p111 = [maxX, maxY, maxZ], p011 = [minX, maxY, maxZ];
    this._quad(b, p010, p110, p111, p011, 0, 1, 0);                      // top
    if (o.bottom || minY > 0.001) this._quad(b, p000, p100, p101, p001, 0, -1, 0);
    this._quad(b, p000, p100, p110, p010, 0, 0, -1);                     // north
    this._quad(b, p001, p101, p111, p011, 0, 0, 1);                      // south
    this._quad(b, p000, p001, p011, p010, -1, 0, 0);                     // west
    this._quad(b, p100, p101, p111, p110, 1, 0, 0);                      // east
  }

  // Wedge rising from lowY (default y0) to y1 in the `rise` direction (RISE.*).
  ramp(x0, y0, z0, x1, y1, z1, rise, matKey, opts) {
    const o = opts || {};
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
    const lowY = o.lowY === undefined ? minY : o.lowY;
    if (o.collide !== false) this.collision.addRamp(minX, minY, minZ, maxX, maxY, maxZ, rise, lowY, o.tag);
    if (o.visible === false) return;
    const h = (x, z) => {
      let t;
      if (rise === RISE.POS_X) t = (x - minX) / (maxX - minX);
      else if (rise === RISE.NEG_X) t = (maxX - x) / (maxX - minX);
      else if (rise === RISE.POS_Z) t = (z - minZ) / (maxZ - minZ);
      else t = (maxZ - z) / (maxZ - minZ);
      return lowY + (maxY - lowY) * t;
    };
    const b = this._batch(matKey);
    const t00 = [minX, h(minX, minZ), minZ], t10 = [maxX, h(maxX, minZ), minZ];
    const t11 = [maxX, h(maxX, maxZ), maxZ], t01 = [minX, h(minX, maxZ), maxZ];
    const b00 = [minX, minY, minZ], b10 = [maxX, minY, minZ], b11 = [maxX, minY, maxZ], b01 = [minX, minY, maxZ];
    const sx = rise === RISE.POS_X ? -1 : rise === RISE.NEG_X ? 1 : 0;
    const sz = rise === RISE.POS_Z ? -1 : rise === RISE.NEG_Z ? 1 : 0;
    this._quad(b, t00, t10, t11, t01, sx * 0.5, 1, sz * 0.5);   // slope
    if (minY > 0.001) this._quad(b, b00, b10, b11, b01, 0, -1, 0);
    this._quad(b, b00, b10, t10, t00, 0, 0, -1);
    this._quad(b, b01, b11, t11, t01, 0, 0, 1);
    this._quad(b, b00, b01, t01, t00, -1, 0, 0);
    this._quad(b, b10, b11, t11, t10, 1, 0, 0);
  }

  // Water surface. respawns: [{ x, y, z, yaw }] on its banks.
  water(minX, minZ, maxX, maxZ, surfaceY, bottomY, respawns) {
    this.collision.addWater(minX, minZ, maxX, maxZ, surfaceY, bottomY, respawns);
    const geo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ);
    geo.rotateX(-Math.PI / 2);
    const mat = toonMaterial(CONFIG.COLOURS.glass, { transparent: true, opacity: 0.72 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((minX + maxX) / 2, surfaceY, (minZ + maxZ) / 2);
    mesh.receiveShadow = true;
    mesh.name = 'water';
    this.meshes.push(mesh);
    this.disposables.push(geo, mat);
  }

  // Any ready-made mesh (it's disposed with the map).
  addMesh(mesh) {
    this.meshes.push(mesh);
    mesh.traverse((o) => {
      if (o.geometry) this.disposables.push(o.geometry);
      if (o.material) this.disposables.push(o.material);
    });
  }

  // A sign board with one or two lines of text. Faces `yaw` (0 = north / -Z).
  // opts: { width, post (true = on a post at ground level), colour }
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
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, b.material);
      mesh.name = 'blocks: ' + key;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      added.push(mesh);
      this.disposables.push(geo);
      b.pos = null;
      b.nrm = null;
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

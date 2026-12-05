// Topping Speed: rigid skinning (docs/ANIMATION_GUIDE.md, "Performance on iPad").
// A character (or prop) built from code is a tree of joint Groups with part meshes
// hanging off them: about 40 draw calls with outlines. bakeRigid() merges every toon
// part into one SkinnedMesh whose vertices each follow their joint 100%, plus one
// outline SkinnedMesh on the same skeleton: 2 draw calls. The joints stay where they
// are and become the bones, so the animator poses them exactly as before.
//
// Kept as separate meshes: the face (its texture changes), decals, and anything that
// isn't a toon material (police lights). Colours become vertex colours.
// Outlines: inverted-normal hulls pushed out along the normals in the vertex shader
// by a per-vertex width (0.018 m, or 0 for the pre-scaled hulls of cylinders and balls).

import * as THREE from '../../lib/three.module.js';
import { mergeGeometries } from '../../lib/addons/utils/BufferGeometryUtils.js';
import { GRADIENT, OUTLINE, OUTLINE_WIDTH, OUTLINE_COLOUR } from './build.js';

// One shared material each for every baked body.
export const SKIN_MATERIAL = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: GRADIENT });

export const SKIN_OUTLINE = (() => {
  const m = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOUR, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float olw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * olw;');
  };
  m.customProgramCacheKey = () => 'ts-outline-skinned';
  return m;
})();

const _m = new THREE.Matrix4();
const _inv = new THREE.Matrix4();

// Lower-poly stand-ins for the part shapes (NPCs are smaller on screen than the courier):
// rounded boxes with one corner segment instead of two, coarser spheres, cylinders and rings.
const lowCache = new Map();
function lowPoly(g) {
  const p = g.parameters;
  if (!p) return g;
  let key = null;
  let make = null;
  switch (g.type) {
    case 'RoundedBoxGeometry':
      if (p.segments > 1) {
        key = 'rb|' + p.width + '|' + p.height + '|' + p.depth + '|' + p.radius;
        make = () => new g.constructor(p.width, p.height, p.depth, 1, p.radius);
      }
      break;
    case 'SphereGeometry':
      if (p.widthSegments > 10) {
        key = 'sp|' + p.radius;
        make = () => new THREE.SphereGeometry(p.radius, 10, 7);
      }
      break;
    case 'CylinderGeometry':
      if (p.radialSegments > 8) {
        key = 'cy|' + p.radiusTop + '|' + p.radiusBottom + '|' + p.height;
        make = () => new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, 8);
      }
      break;
    case 'TorusGeometry':
      if (p.tubularSegments > 12) {
        key = 'to|' + p.radius + '|' + p.tube + '|' + p.arc;
        make = () => new THREE.TorusGeometry(p.radius, p.tube, 5, 12, p.arc);
      }
      break;
    default:
      break;
  }
  if (!key) return g;
  let low = lowCache.get(key);
  if (!low) {
    low = make();
    lowCache.set(key, low);
  }
  return low;
}

function boneOf(o) {
  let p = o.parent;
  while (p && p.isMesh) p = p.parent;
  return p;
}

// Builds one geometry for a part: positions and normals in the root's space, a colour,
// its bone and (outlines) the extrusion width. Only position, normal and the added
// attributes are kept, and every part ends up indexed (so they all merge).
function partGeometry(mesh, rootInv, boneIndex, colour, olw, low) {
  const src = low ? lowPoly(mesh.geometry) : mesh.geometry;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position.clone());
  if (src.attributes.normal) g.setAttribute('normal', src.attributes.normal.clone());
  else {
    g.setAttribute('normal', src.attributes.position.clone());
  }
  if (src.index) g.setIndex(src.index.clone());
  else {
    const n = src.attributes.position.count;
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  _m.multiplyMatrices(rootInv, mesh.matrixWorld);
  g.applyMatrix4(_m);
  const n = g.attributes.position.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  const col = new Float32Array(n * 3);
  const ow = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    si[i * 4] = boneIndex;
    sw[i * 4] = 1;
    col[i * 3] = colour.r;
    col[i * 3 + 1] = colour.g;
    col[i * 3 + 2] = colour.b;
    ow[i] = olw;
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('olw', new THREE.Float32BufferAttribute(ow, 1));
  return g;
}

// root: the top Group of a character or prop, in its rest pose. Bakes in place: the part
// meshes leave the tree and two SkinnedMeshes join root. opts: { keep: Set of meshes to
// leave alone, outline: false to skip the outline, bounds: [cx, cy, cz, r], lowPoly: true
// for coarser shapes }.
// Returns { body, outline, bones, triangles }.
export function bakeRigid(root, opts = {}) {
  const keep = opts.keep || new Set();
  // Rest pose at the origin.
  const savedPos = root.position.clone();
  const savedQuat = root.quaternion.clone();
  const savedScale = root.scale.clone();
  const savedParent = root.parent;
  if (savedParent) savedParent.remove(root);
  root.position.set(0, 0, 0);
  root.quaternion.identity();
  root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();

  const bones = [];
  const boneIndex = new Map();
  root.traverse((o) => {
    if (o.isMesh) return;
    boneIndex.set(o, bones.length);
    bones.push(o);
  });

  const bodyGeos = [];
  const lineGeos = [];
  const remove = [];
  const reparent = [];
  root.traverse((o) => {
    if (!o.isMesh || keep.has(o) || o.isSkinnedMesh) return;
    if (o.userData.decal) {
      if (o.parent && o.parent.isMesh) reparent.push(o);
      return;
    }
    if (o.userData.outline) {
      const owner = o.parent;
      if (!owner || keep.has(owner) || owner.userData.keepOutline) return;
      const bone = boneOf(owner);
      if (opts.outline !== false) {
        lineGeos.push(partGeometry(o, _inv, boneIndex.get(bone), owner.material.color, o.material === OUTLINE ? OUTLINE_WIDTH : 0, opts.lowPoly));
      }
      return;
    }
    const mat = o.material;
    if (!mat || !mat.isMeshToonMaterial) return;     // unlit lights and the like stay as they are
    const bone = boneOf(o);
    bodyGeos.push(partGeometry(o, _inv, boneIndex.get(bone), mat.color, 0, opts.lowPoly));
    remove.push(o);
  });
  // Decals sitting on parts move onto the parts' joints, where they were.
  for (const d of reparent) {
    const bone = boneOf(d);
    bone.attach(d);
  }
  for (const o of remove) {
    // Kept children (a kept mesh parented to a removed one) move to the bone.
    for (const c of o.children.slice()) {
      if (c.userData.outline) continue;
      boneOf(o).attach(c);
    }
    o.parent.remove(o);
  }

  const skeleton = new THREE.Skeleton(bones);
  const make = (geos, material) => {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    const m = new THREE.SkinnedMesh(merged, material);
    m.castShadow = false;
    m.receiveShadow = false;
    root.add(m);
    m.bind(skeleton, new THREE.Matrix4());
    const b = opts.bounds || [0, 0.9, 0, 1.4];
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(b[0], b[1], b[2]), b[3]);
    return m;
  };
  const body = bodyGeos.length ? make(bodyGeos, SKIN_MATERIAL) : null;
  const outline = lineGeos.length ? make(lineGeos, SKIN_OUTLINE) : null;
  if (outline) outline.renderOrder = -1;

  root.position.copy(savedPos);
  root.quaternion.copy(savedQuat);
  root.scale.copy(savedScale);
  if (savedParent) savedParent.add(root);
  const triangles = (body ? body.geometry.index.count / 3 : 0) + (outline ? outline.geometry.index.count / 3 : 0);
  return { body, outline, bones, skeleton, triangles };
}

// Frees a baked mesh pair's geometry (the materials are shared).
export function disposeBaked(b) {
  if (b.body) b.body.geometry.dispose();
  if (b.outline) b.outline.geometry.dispose();
  if (b.skeleton) b.skeleton.dispose();
}

// Topping Speed: what can be seen (Phase 5). Shared by thieves, police and pedestrians.
// - onScreen / unseen: is a point inside the camera's view, and not behind a wall?
//   (thieves and cops only appear, and leave, where you can't see them pop)
// - lineClear: is there nothing solid between two points? (cops spotting you)
// Rays are cast in 10 m pieces so each broad-phase query stays small. Nothing allocates.

import * as THREE from '../../lib/three.module.js';

const SEG = 10;

export class Sight {
  constructor() {
    this.world = null;
    this.camera = null;
    this.frustum = new THREE.Frustum();
    this._m = new THREE.Matrix4();
    this._sphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
    this._hit = { distance: 0, nx: 0, ny: 0, nz: 0, collider: null };
    this.frame = -1;
    this.rays = 0;           // rays cast (debug panel)
  }

  setWorld(world) {
    this.world = world;
  }

  setCamera(camera) {
    this.camera = camera;
  }

  // Call once per step or frame before onScreen/unseen.
  update() {
    const cam = this.camera;
    if (!cam) return;
    cam.updateMatrixWorld();
    this._m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this._m);
  }

  // Inside the view (ignoring walls)? (x, y, z): feet; r: body radius.
  onScreen(x, y, z, r) {
    if (!this.camera) return false;
    this._sphere.center.set(x, y + 1, z);
    this._sphere.radius = r || 1.2;
    return this.frustum.intersectsSphere(this._sphere);
  }

  // Off screen, or on screen but behind something solid.
  unseen(x, y, z) {
    if (!this.onScreen(x, y, z, 1.2)) return true;
    const cp = this.camera.position;
    return !this.lineClear(cp.x, cp.y, cp.z, x, y + 1.2, z);
  }

  lineClear(ax, ay, az, bx, by, bz) {
    const w = this.world;
    if (!w) return true;
    let dx = bx - ax;
    let dy = by - ay;
    let dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.01) return true;
    dx /= len;
    dy /= len;
    dz /= len;
    for (let s = 0; s < len; s += SEG) {
      const d = Math.min(SEG, len - s);
      this.rays++;
      if (w.raycast(ax + dx * s, ay + dy * s, az + dz * s, dx, dy, dz, d, this._hit)) return false;
    }
    return true;
  }
}

// Topping Speed: third-person camera.
// 5.5 m behind, aimed 1.8 m above the feet. Drag on the right side to look;
// it re-centres behind you after 1.5 s without camera input, pulls in when a wall
// is in the way, and widens its FOV from 70° to 85° at top speed.
// Aim mode for the delivery throw arrives in Phase 2.

import { CONFIG } from '../config.js';
import { settings } from '../settings.js';
import { consumeLook } from '../input/touch.js';
import { headingOf } from './player.js';

const C = CONFIG.CAMERA;
const P = CONFIG.PLAYER;
const DEG = Math.PI / 180;

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class CameraController {
  constructor(camera) {
    this.camera = camera;
    this.world = null;
    this.yaw = 0;                       // rad, 0 = looking north (-Z)
    this.pitch = C.defaultPitch * DEG;  // rad, positive = looking down
    this.distance = C.distance;
    this.fov = C.fov;
    this.manualIdle = 99;               // s since the last camera drag
    this.aimX = 0;
    this.aimY = 0;
    this.aimZ = 0;
    this._look = { x: 0, y: 0 };
    this._hit = { distance: 0, nx: 0, ny: 0, nz: 0, collider: null };
  }

  setWorld(world) {
    this.world = world;
  }

  // Puts the camera straight behind a facing (after a spawn or teleport).
  snapBehind(yaw) {
    this.yaw = yaw;
    this.pitch = C.defaultPitch * DEG;
    this.distance = C.distance;
    this.manualIdle = 99;
  }

  // Runs every rendered frame with the interpolated feet position.
  update(dt, x, y, z, player) {
    // Manual drag.
    const look = consumeLook(this._look);
    if (look.x !== 0 || look.y !== 0) {
      const sens = C.sensitivity * settings.cameraSensitivity * DEG;
      this.yaw = wrapAngle(this.yaw + look.x * sens);
      this.pitch += look.y * sens * (settings.invertCameraY ? -1 : 1);
      this.manualIdle = 0;
    } else {
      this.manualIdle += dt;
    }

    // Re-centre behind the player while they move.
    const speed = player.hSpeed;
    if (settings.cameraAutoFollow && this.manualIdle > C.recentreDelay && speed > C.recentreMinSpeed) {
      const diff = wrapAngle(headingOf(player.vx, player.vz) - this.yaw);
      if (Math.abs(diff) < C.recentreMaxAngle * DEG) {
        this.yaw = wrapAngle(this.yaw + diff * (1 - Math.exp(-C.recentreRate * dt)));
      }
      this.pitch += (C.defaultPitch * DEG - this.pitch) * (1 - Math.exp(-C.pitchRecentreRate * dt));
    }
    if (this.pitch < C.pitchMin * DEG) this.pitch = C.pitchMin * DEG;
    if (this.pitch > C.pitchMax * DEG) this.pitch = C.pitchMax * DEG;

    // Aim point: 1.8 m above the feet (step-ups are smoothed by player.stepVisual).
    this.aimX = x;
    this.aimY = y + player.stepVisual + C.aimHeight;
    this.aimZ = z;

    // Direction from the aim point back to the camera.
    const cp = Math.cos(this.pitch);
    const bx = -Math.sin(this.yaw) * cp;
    const by = Math.sin(this.pitch);
    const bz = Math.cos(this.yaw) * cp;

    // Pull in when a wall blocks the view; ease back out.
    let allowed = C.distance;
    if (this.world && this.world.raycast(this.aimX, this.aimY, this.aimZ, bx, by, bz, C.distance + C.wallMargin, this._hit)) {
      allowed = Math.max(C.minDistance, this._hit.distance - C.wallMargin);
    }
    if (allowed < this.distance) this.distance = allowed;
    else this.distance += (allowed - this.distance) * (1 - Math.exp(-C.pushOutRate * dt));

    // FOV widens with speed.
    const t = Math.min(1, Math.max(0, (speed - P.runSpeed) / (P.sprint.topSpeed - P.runSpeed)));
    const targetFov = C.fov + (C.fovTopSpeed - C.fov) * t;
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-C.fovSmoothing * dt));
    const cam = this.camera;
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }

    cam.position.set(this.aimX + bx * this.distance, this.aimY + by * this.distance, this.aimZ + bz * this.distance);
    cam.lookAt(this.aimX, this.aimY, this.aimZ);
  }
}

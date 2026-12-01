// Topping Speed: third-person camera.
// 5.5 m behind, aimed 1.8 m above the feet. Drag on the right side to look;
// it re-centres behind you after 1.5 s without camera input, pulls in when a wall
// is in the way, and widens its FOV from 70° to 85° at top speed.
// Aim mode (delivery throw): over the right shoulder at 3 m, FOV 60°, facing the aim
// point. setAim(active, yaw) each frame; it blends in and out smoothly.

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
    this.aimActive = false;
    this.aimYaw = 0;
    this.aimBlend = 0;                  // 0 = normal follow camera, 1 = over the shoulder
  }

  // Delivery aim: look along `yaw` (towards the aim point) over the right shoulder.
  setAim(active, yaw) {
    this.aimActive = active;
    if (active) this.aimYaw = yaw;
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
    // Aim mode blend.
    const wasAiming = this.aimBlend > 0.5;
    const ab = 1 - Math.exp(-C.aimBlendRate * dt);
    this.aimBlend += ((this.aimActive ? 1 : 0) - this.aimBlend) * ab;
    if (this.aimBlend < 0.001) this.aimBlend = 0;
    const aim = this.aimBlend;

    // Manual drag. While aiming it's ignored (the thumb on Throw aims instead) and the
    // camera turns to face the aim point. Afterwards it waits before re-centring.
    const look = consumeLook(this._look);
    if (this.aimActive) {
      const k = 1 - Math.exp(-C.aimYawRate * dt);
      this.yaw = wrapAngle(this.yaw + wrapAngle(this.aimYaw - this.yaw) * k);
      this.pitch += (C.aimPitch * DEG - this.pitch) * k;
      this.manualIdle = 0;
    } else if (wasAiming) {
      this.manualIdle = 0;
    } else if (look.x !== 0 || look.y !== 0) {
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

    // Aim point: 1.8 m above the feet (step-ups are smoothed by player.stepVisual);
    // over the right shoulder while aiming.
    this.aimX = x;
    this.aimY = y + player.stepVisual + C.aimHeight;
    this.aimZ = z;
    if (aim > 0) {
      this.aimY = y + player.stepVisual + C.aimHeight + (C.aimShoulderHeight - C.aimHeight) * aim;
      // Right of the view: (cos yaw, sin yaw). Keep the shoulder point out of walls.
      let side = C.aimShoulder * aim;
      const rx = Math.cos(this.yaw);
      const rz = Math.sin(this.yaw);
      if (this.world && this.world.raycast(this.aimX, this.aimY, this.aimZ, rx, 0, rz, side + C.wallMargin, this._hit)) {
        side = Math.max(0, this._hit.distance - C.wallMargin);
      }
      this.aimX += rx * side;
      this.aimZ += rz * side;
    }

    // Direction from the aim point back to the camera.
    const cp = Math.cos(this.pitch);
    const bx = -Math.sin(this.yaw) * cp;
    const by = Math.sin(this.pitch);
    const bz = Math.cos(this.yaw) * cp;

    // Pull in when a wall blocks the view; ease back out.
    const want = C.distance + (C.aimDistance - C.distance) * aim;
    let allowed = want;
    if (this.world && this.world.raycast(this.aimX, this.aimY, this.aimZ, bx, by, bz, want + C.wallMargin, this._hit)) {
      allowed = Math.max(C.minDistance, this._hit.distance - C.wallMargin);
    }
    if (allowed < this.distance) this.distance = allowed;
    else this.distance += (allowed - this.distance) * (1 - Math.exp(-C.pushOutRate * dt));

    // FOV widens with speed.
    const t = Math.min(1, Math.max(0, (speed - P.runSpeed) / (P.sprint.topSpeed - P.runSpeed)));
    const targetFov = C.fov + (C.fovTopSpeed - C.fov) * t + (C.aimFov - C.fov - (C.fovTopSpeed - C.fov) * t) * aim;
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

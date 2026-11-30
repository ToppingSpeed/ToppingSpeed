// Topping Speed: inverse kinematics (docs/ANIMATION_GUIDE.md, "Two-bone IK").
// limbIK2D solves a leg or arm in its side view; armIK3 solves an arm in 3D with
// an elbow pole (used to put the hands on the pizza box). Both return pose values
// in the same anatomical degrees as pose.js, so their results blend like any pose.

import { DEG } from './pose.js';
import { clamp } from './math.js';

// fwd: target distance in front of the joint (m, +Z); down: distance below the joint (m, positive = lower)
// a, b: upper and lower segment lengths. bendBack: true for knees, false for elbows.
export function limbIK2D(fwd, down, a, b, bendBack, out = {}, soft = 0.04) {
  // Soft IK: near full stretch the knee would snap straight (its angle changes ever
  // faster as the leg straightens), so the reach eases off over the last few cm.
  let d = Math.max(1e-4, Math.hypot(fwd, down));
  const dSoft = a + b - soft;
  if (soft > 0 && d > dSoft) d = dSoft + soft * (1 - Math.exp(-(d - dSoft) / soft));
  d = Math.min(d, a + b - 1e-4);
  const inner = Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  const off = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const toTarget = Math.atan2(fwd, down);                    // 0 = straight down, + = forward
  const upper = bendBack ? toTarget + off : toTarget - off;  // knee points forward; elbow points back/down
  out.upperFwd = upper / DEG;
  out.flex = (Math.PI - inner) / DEG;
  return out;
}
// Legs: limbIK2D(dz, dy, 0.33, 0.31, true)  -> hipFwd, knee   (then ankleUp = -(hipFwd - knee))
// Arms: limbIK2D(dz, dy, 0.28, 0.26, false) -> shoulderFwd, elbow
// Sideways reach: shoulderOut = atan2(sideways distance, down) in degrees.

// Where the ankle ends up for a leg pose, relative to the hip joint, in the side view.
// Returns { z: forward, y: up } (y is negative: the ankle is below the hip).
export function legFK2D(hipFwdDeg, kneeDeg, a, b, out = {}) {
  const h = hipFwdDeg * DEG, s = (hipFwdDeg - kneeDeg) * DEG;
  out.z = a * Math.sin(h) + b * Math.sin(s);
  out.y = -(a * Math.cos(h) + b * Math.cos(s));
  return out;
}

// Full 3D arm solve for the LEFT arm, in the chest's space (the shoulder joint's
// parent). For the right arm, pass x values mirrored (negated); the returned pose
// values are then the right arm's, because poses are mirror-symmetric.
//   sx, sy, sz: shoulder joint position. tx, ty, tz: where the wrist should go.
//   px, py, pz: pole direction (which way the elbow points).
//   a, b: upper arm and forearm lengths.
// out: { fwd, out, twist, elbow } in degrees, ready for shoulderFwd/Out/Twist and elbow.
export function armIK3(sx, sy, sz, tx, ty, tz, px, py, pz, a, b, out = {}) {
  let dx = tx - sx, dy = ty - sy, dz = tz - sz;
  let dist = Math.hypot(dx, dy, dz);
  const minD = Math.abs(a - b) + 1e-3, maxD = a + b - 1e-3;
  if (dist < 1e-5) { dx = 0; dy = -1; dz = 0; dist = 1; }
  const nx = dx / dist, ny = dy / dist, nz = dz / dist;
  const d = clamp(dist, minD, maxD);

  // Pole direction made perpendicular to the shoulder-to-wrist line.
  const pd = px * nx + py * ny + pz * nz;
  let qx = px - nx * pd, qy = py - ny * pd, qz = pz - nz * pd;
  let ql = Math.hypot(qx, qy, qz);
  if (ql < 1e-5) { qx = 0; qy = -1; qz = 0; ql = 1; }
  qx /= ql; qy /= ql; qz /= ql;

  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  // Upper arm direction.
  const ux = nx * cosA + qx * sinA, uy = ny * cosA + qy * sinA, uz = nz * cosA + qz * sinA;
  // Elbow, then forearm direction towards the (reachable) wrist.
  const ex = ux * a, ey = uy * a, ez = uz * a;
  let fx = nx * d - ex, fy = ny * d - ey, fz = nz * d - ez;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;

  // Upper arm = Rx(-fwd) · Rz(o) · (0,-1,0)  (shoulder Euler order XZY, twist innermost)
  //           = (sin o, -cos o · cos fwd, cos o · sin fwd).
  const o = Math.asin(clamp(ux, -1, 1));
  const fwd = Math.atan2(uz, -uy);
  // Forearm back into the upper arm's frame: Rz(-o) · Rx(fwd) · f.
  const cf = Math.cos(fwd), sf = Math.sin(fwd);
  const x1 = fx, y1 = fy * cf - fz * sf, z1 = fy * sf + fz * cf;
  const co = Math.cos(o), so = Math.sin(o);
  const lx = x1 * co + y1 * so, ly = -x1 * so + y1 * co, lz = z1;
  // That equals Ry(tw) · (0, -cos flex, sin flex).
  const flex = Math.acos(clamp(-ly, -1, 1));
  const tw = Math.atan2(lx, lz);

  out.fwd = fwd / DEG;
  out.out = o / DEG;
  // A straight arm has no twist to find: fade it out rather than let it flip.
  out.twist = (-tw / DEG) * clamp(flex / DEG / 10, 0, 1);   // pose.js: left arm rotation.y = -twist
  out.elbow = flex / DEG;
  return out;
}

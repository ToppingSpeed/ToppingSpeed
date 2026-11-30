// Topping Speed: sign-safe poses (docs/ANIMATION_GUIDE.md, "The rig").
// Poses are plain objects of anatomical degrees (plus metres for hipsY / hipsZ).
// applyPose() is the only code that writes limb rotations, so nobody has to
// remember which way rotation.x goes.
//
// One addition to the guide's joint list: shoulderTwistL/R, the upper arm turning
// about its own length (positive = forearm swings in across the body). Without it a
// bent forearm can only point straight ahead, and the hands can't reach the edges
// of a box held in front of the chest without the elbows digging into the belly.

export const DEG = Math.PI / 180;

export const JOINTS = [
  'hipsY', 'hipsZ', 'bodyPitch', 'bodyRoll',
  'spineFwd', 'spineSide', 'spineTwist', 'chestFwd', 'chestTwist',
  'headDown', 'headYaw', 'headTilt',
  'shoulderFwdL', 'shoulderOutL', 'shoulderTwistL', 'elbowL',
  'shoulderFwdR', 'shoulderOutR', 'shoulderTwistR', 'elbowR',
  'hipFwdL', 'hipOutL', 'kneeL', 'ankleUpL', 'hipFwdR', 'hipOutR', 'kneeR', 'ankleUpR',
];
const N = JOINTS.length;

export const makePose = (p = {}) => {
  const o = {};
  for (let i = 0; i < N; i++) o[JOINTS[i]] = p[JOINTS[i]] ?? 0;
  return o;
};

export function copyPose(out, src) {
  for (let i = 0; i < N; i++) out[JOINTS[i]] = src[JOINTS[i]];
  return out;
}

export function zeroPose(out) {
  for (let i = 0; i < N; i++) out[JOINTS[i]] = 0;
  return out;
}

export function applyPose(r, p) {
  r.hips.position.set(0, r.hipsRestY + p.hipsY, p.hipsZ);
  r.hips.rotation.set(p.bodyPitch * DEG, 0, p.bodyRoll * DEG);
  r.spine.rotation.set(p.spineFwd * DEG, p.spineTwist * DEG, p.spineSide * DEG);
  r.chest.rotation.set(p.chestFwd * DEG, p.chestTwist * DEG, 0);
  r.head.rotation.set(p.headDown * DEG, p.headYaw * DEG, p.headTilt * DEG);
  limb(r.shoulderL, r.elbowL, p.shoulderFwdL, p.shoulderOutL, p.shoulderTwistL, p.elbowL, +1, true);
  limb(r.shoulderR, r.elbowR, p.shoulderFwdR, p.shoulderOutR, p.shoulderTwistR, p.elbowR, -1, true);
  limb(r.thighL, r.kneeL, p.hipFwdL, p.hipOutL, 0, p.kneeL, +1, false);
  limb(r.thighR, r.kneeR, p.hipFwdR, p.hipOutR, 0, p.kneeR, -1, false);
  r.ankleL.rotation.set(-ankle(p.ankleUpL) * DEG, 0, 0);   // set all three: never inherit stray y/z
  r.ankleR.rotation.set(-ankle(p.ankleUpR) * DEG, 0, 0);
}

// Ankles have limits too: toes up 50° at most (a deep crouch), toes down 60°. A folded
// sprinting leg then lets the foot follow the shin instead of staying absurdly level.
export const ankle = (v) => Math.min(50, Math.max(-60, v));

// Shoulders use Euler order 'XZY' (spread, then swing), thighs 'ZXY' (see build.js).
function limb(upper, lower, fwd, out, twist, flex, side, isArm) {
  upper.rotation.set(-fwd * DEG, -side * twist * DEG, side * out * DEG);
  const f = Math.min(150, Math.max(0, flex));   // joint limits
  lower.rotation.set((isArm ? -f : f) * DEG, 0, 0);   // elbows bend forward, knees bend back
}

export function lerpPose(out, a, b, t) {
  for (let i = 0; i < N; i++) {
    const j = JOINTS[i];
    out[j] = a[j] + (b[j] - a[j]) * t;
  }
  return out;
}

export function dampPose(cur, target, lambda, dt) {
  const k = 1 - Math.exp(-lambda * dt);
  for (let i = 0; i < N; i++) {
    const j = JOINTS[i];
    cur[j] += (target[j] - cur[j]) * k;
  }
}

const SIGNED = ['spineTwist', 'chestTwist', 'headYaw', 'spineSide', 'bodyRoll', 'headTilt'];

export function mirrorPose(p, out = makePose()) {
  for (let i = 0; i < N; i++) {
    const j = JOINTS[i];
    const last = j[j.length - 1];
    if (last === 'L') out[j] = p[j.slice(0, -1) + 'R'];
    else if (last === 'R') out[j] = p[j.slice(0, -1) + 'L'];
    else out[j] = p[j];
  }
  for (const j of SIGNED) out[j] = -p[j];
  return out;
}

// Pretty-prints only the non-zero joints, for "Copy as JS" in the Anim Lab.
export function poseToJS(name, p) {
  const parts = [];
  for (const j of JOINTS) {
    const v = p[j];
    if (Math.abs(v) < 1e-6) continue;
    const metres = j === 'hipsY' || j === 'hipsZ';
    parts.push(j + ': ' + (metres ? +v.toFixed(3) : Math.round(v * 10) / 10));
  }
  return name + ': { ' + parts.join(', ') + ' },';
}

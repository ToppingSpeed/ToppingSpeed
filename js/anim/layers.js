// Topping Speed: pose layering (docs/ANIMATION_GUIDE.md, "Layering, blending and transitions").
// Each frame builds one final pose in four layers: base (locomotion or a recipe),
// upper-body override, additive details, then fix-ups applied to the rig.

import { JOINTS } from './pose.js';

export const UPPER_MASK = { spineTwist: 0.5, chestFwd: 1, chestTwist: 1, headDown: 0.5, headYaw: 0.5, headTilt: 0.5,
  shoulderFwdL: 1, shoulderOutL: 1, shoulderTwistL: 1, elbowL: 1, shoulderFwdR: 1, shoulderOutR: 1, shoulderTwistR: 1, elbowR: 1 };
export const ARMS_MASK = { shoulderFwdL: 1, shoulderOutL: 1, shoulderTwistL: 1, elbowL: 1,
  shoulderFwdR: 1, shoulderOutR: 1, shoulderTwistR: 1, elbowR: 1 };
export const RIGHT_ARM_MASK = { shoulderFwdR: 1, shoulderOutR: 1, shoulderTwistR: 1, elbowR: 1, headTilt: 0.5 }; // waiter carry
export const LEFT_ARM_MASK = { shoulderFwdL: 1, shoulderOutL: 1, shoulderTwistL: 1, elbowL: 1 };
export const LOWER_MASK = { hipsY: 1, hipsZ: 1, bodyPitch: 1, hipFwdL: 1, hipOutL: 1, kneeL: 1, ankleUpL: 1,
  hipFwdR: 1, hipOutR: 1, kneeR: 1, ankleUpR: 1, spineFwd: 0.5 };
export const HEAD_MASK = { headDown: 1, headYaw: 1, headTilt: 1 };
export const FULL_MASK = Object.fromEntries(JOINTS.map((j) => [j, 1]));

export function blendMasked(out, base, over, weight, mask) {
  for (let i = 0; i < JOINTS.length; i++) {
    const j = JOINTS[i];
    out[j] = base[j] + (over[j] - base[j]) * (mask[j] ?? 0) * weight;
  }
  return out;
}

export function addPose(out, add, weight = 1) {
  for (let i = 0; i < JOINTS.length; i++) out[JOINTS[i]] += add[JOINTS[i]] * weight;
  return out;
}

// Overlap: how quickly each joint follows its target (1/s). The hips and legs follow
// instantly (feet must match the ground), the chest a frame behind, the head and
// arms two or three, so parts never all move at once.
export const FOLLOW = {
  hipsY: 0, hipsZ: 0, bodyPitch: 0, bodyRoll: 0,
  spineFwd: 45, spineSide: 45, spineTwist: 45, chestFwd: 38, chestTwist: 38,
  headDown: 26, headYaw: 26, headTilt: 26,
  shoulderFwdL: 30, shoulderOutL: 30, shoulderTwistL: 30, elbowL: 24,
  shoulderFwdR: 28, shoulderOutR: 28, shoulderTwistR: 28, elbowR: 22,
  hipFwdL: 0, hipOutL: 0, kneeL: 0, ankleUpL: 0, hipFwdR: 0, hipOutR: 0, kneeR: 0, ankleUpR: 0,
};

// Damps cur towards target per joint with the FOLLOW rates (0 = copy).
export function followPose(cur, target, dt, scale = 1) {
  for (let i = 0; i < JOINTS.length; i++) {
    const j = JOINTS[i];
    const l = FOLLOW[j] * scale;
    if (l <= 0) cur[j] = target[j];
    else cur[j] += (target[j] - cur[j]) * (1 - Math.exp(-l * dt));
  }
}

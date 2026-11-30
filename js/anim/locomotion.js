// Topping Speed: procedural locomotion (docs/ANIMATION_GUIDE.md, "Procedural locomotion").
// Walk, jog, run, sprint and anime run are a handful of numbers each, blended by
// speed. The cycle advances with distance travelled, never with time, so the feet
// don't slide. One phase value drives every gait.

import { clamp, lerp, smoothRange, TAU } from './math.js';

// cycle = metres travelled per full cycle (two steps). Angles in degrees, bob in metres.
// Walk tuned in the Anim Lab from the guide's 1.5 m / 24°: with 0.64 m legs a planted
// foot can only reach about ±0.3 m, so a 0.75 m step made the feet slide or hover.
// The cycle's own foot travel (thigh swing x leg length) now matches the stride.
export const GAITS = [
  { name: 'walk',   speed: 2,  cycle: 1.1, thigh: 26, thighBias: 0, kneeMin: 5,  kneeMax: 45,  arm: 20, elbow: 15, elbowAmp: 10, bob: 0.03, lean: 3,  twist: 6,  sway: 3, anime: 0 },
  { name: 'jog',    speed: 5,  cycle: 2.4, thigh: 36, thighBias: 3, kneeMin: 12, kneeMax: 85,  arm: 35, elbow: 70, elbowAmp: 10, bob: 0.06, lean: 8,  twist: 10, sway: 2, anime: 0 },
  { name: 'run',    speed: 9,  cycle: 3.2, thigh: 46, thighBias: 5, kneeMin: 15, kneeMax: 110, arm: 50, elbow: 85, elbowAmp: 10, bob: 0.08, lean: 12, twist: 14, sway: 2, anime: 0 },
  { name: 'sprint', speed: 12, cycle: 3.8, thigh: 55, thighBias: 6, kneeMin: 18, kneeMax: 120, arm: 62, elbow: 90, elbowAmp: 8,  bob: 0.09, lean: 18, twist: 16, sway: 1, anime: 0 },
  { name: 'anime',  speed: 15, cycle: 4.4, thigh: 60, thighBias: 8, kneeMin: 20, kneeMax: 125, arm: 0,  elbow: 10, elbowAmp: 0,  bob: 0.06, lean: 28, twist: 6,  sway: 0, anime: 1 },
];
const KEYS = Object.keys(GAITS[0]).filter((k) => typeof GAITS[0][k] === 'number');

export function gaitAt(speed, out = {}) {
  const first = GAITS[0], last = GAITS[GAITS.length - 1];
  if (speed <= first.speed) {                       // fade in from standing
    const t = Math.max(0, speed) / first.speed;
    for (const k of KEYS) out[k] = (k === 'cycle' || k === 'speed') ? first[k] : first[k] * t;
    return out;
  }
  for (let i = 0; i < GAITS.length - 1; i++) {
    const a = GAITS[i], b = GAITS[i + 1];
    if (speed <= b.speed) {
      const t = (speed - a.speed) / (b.speed - a.speed);
      for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
      return out;
    }
  }
  for (const k of KEYS) out[k] = last[k];
  return out;
}

// Locomotion state, one per character. mods tweak a whole cast member's gait
// (pedestrians walk with shorter steps, thieves hunch, cops stay upright).
export function makeLocoState(mods) {
  return {
    speed: 0, phase: 0, accelFwd: 0, yawRateDeg: 0, slopeDeg: 0,
    shuffle: 0,              // 0..1: turning on the spot (feet shuffle round)
    animeAllowed: true,      // NPCs never break into the anime run
    stanceL: 0, stanceR: 0,  // 0..1, how planted each foot is (for foot IK)
    footZL: 0, footZR: 0,    // m: where a planted foot is, ahead (+) of the hips; moves back at exactly the ground speed
    reach: 0.30,             // m: how far ahead / behind the hips a foot can stay planted (set from the rig)
    g: {},
    mods: Object.assign({ cycleMul: 1, armMul: 1, lean: 0, armsOut: 0, bobMul: 1, kneeMul: 1 }, mods || {}),
  };
}

// st: { speed (m/s), phase, accelFwd (m/s²), yawRateDeg (deg/s, + = turning left), slopeDeg, shuffle }
export function locomotionPose(out, st, dt) {
  const m = st.mods;
  const ampSpeed = Math.max(st.speed, st.shuffle);         // shuffling turns use half-walk amplitudes
  let sp = ampSpeed;
  if (!st.animeAllowed && sp > 12) sp = 12;
  const g = gaitAt(sp, st.g);
  const cycle = g.cycle * m.cycleMul;
  st.cycleLen = cycle;
  st.phase = (st.phase + st.speed * dt / cycle) % 1;      // distance-driven: no foot sliding
  const p = st.phase;
  const sL = Math.sin(TAU * p), cL = Math.cos(TAU * p), sR = -sL, cR = -cL;

  // legs
  const kneeMax = g.kneeMin + (g.kneeMax - g.kneeMin) * m.kneeMul;
  out.hipFwdL = g.thigh * sL + g.thighBias;
  out.hipFwdR = g.thigh * sR + g.thighBias;
  out.kneeL = g.kneeMin + (kneeMax - g.kneeMin) * Math.pow(Math.max(0, cL), 1.5); // most bend while swinging forward
  out.kneeR = g.kneeMin + (kneeMax - g.kneeMin) * Math.pow(Math.max(0, cR), 1.5);
  // Running: the planted leg compresses at mid-stance (knee flexes, thigh comes forward
  // to keep the foot under the hips), so the foot meets the ground as the hips dip.
  const comp = 34 * smoothRange(ampSpeed, 5, 9);
  const sLc = Math.max(0, -cL) ** 2, sRc = Math.max(0, -cR) ** 2;
  out.kneeL += comp * sLc;
  out.kneeR += comp * sRc;
  out.hipFwdL += comp * 0.5 * sLc;
  out.hipFwdR += comp * 0.5 * sRc;
  // Flat when planted, toes pointing down in the swing (eased in so it never pops).
  out.ankleUpL = -(out.hipFwdL - out.kneeL) - 15 * smoothRange(cL, 0, 0.35) * Math.min(1, ampSpeed / 2);
  out.ankleUpR = -(out.hipFwdR - out.kneeR) - 15 * smoothRange(cR, 0, 0.35) * Math.min(1, ampSpeed / 2);
  out.hipOutL = 3;
  out.hipOutR = 5;                                         // small asymmetry: never a mirrored run
  // Stance: each foot is planted round its mid-stance (leg phase 0.5) for as long as the
  // leg can reach: most of the half-cycle when walking, a short contact when sprinting.
  // While planted, the foot moves back at exactly the ground speed (foot IK does the rest).
  const hw = clamp(st.reach / cycle, 0.07, 0.25);
  const pR = (p + 0.5) % 1;
  st.stanceL = stanceWindow(p, hw);
  st.stanceR = stanceWindow(pR, hw);
  st.footZL = (0.5 - p) * cycle;
  st.footZR = (0.5 - pR) * cycle;

  // arms: swing against the legs, or held straight back in the anime run
  const arm = g.arm * m.armMul;
  out.shoulderFwdL = lerp(-arm * sL, -70, g.anime);
  out.shoulderFwdR = lerp(-arm * sR * 0.92, -70, g.anime);
  out.elbowL = lerp(g.elbow + g.elbowAmp * Math.max(0, -sL), 10, g.anime);
  out.elbowR = lerp(g.elbow + g.elbowAmp * Math.max(0, -sR), 10, g.anime);
  out.shoulderOutL = 10 + m.armsOut;
  out.shoulderOutR = 11 + m.armsOut;
  out.shoulderTwistL = out.shoulderTwistR = 0;

  // body
  // Lowest just after each contact when walking ("down" pose); when running the body
  // is lowest at mid-stance, as the planted leg compresses, and highest in the flight.
  const lowAt = lerp(0.30, 0.50, smoothRange(ampSpeed, 2.5, 6));
  out.hipsY = -g.bob * m.bobMul * (0.5 + 0.5 * Math.cos(2 * TAU * (p - lowAt)));
  out.hipsZ = 0;
  out.bodyPitch = 0;
  out.spineTwist = 0;
  out.spineSide = 0;
  out.chestFwd = 0;
  out.chestTwist = g.twist * sL;                                         // shoulders counter the hips
  out.bodyRoll = -g.sway * Math.sin(TAU * (p - 0.25))                    // weight over the planted foot
               - clamp(st.yawRateDeg * st.speed / 40, -20, 20);          // bank into turns
  out.spineFwd = g.lean + m.lean * Math.min(1, ampSpeed / 2)
               + clamp(st.accelFwd * 1.5, -10, 15)                       // lean into acceleration
               + st.slopeDeg * 0.5;                                      // lean into hills
  out.headDown = -0.6 * out.spineFwd;                                    // keep the eyes on the road
  out.headYaw = -0.7 * out.chestTwist;
  out.headTilt = 0;
  return out;
}

// 1 in the middle of a foot's stance (leg phase 0.5 ± hw), easing to 0 at its edges.
function stanceWindow(p, hw) {
  const d = Math.abs(p - 0.5);
  return 1 - smoothRange(d, hw * 0.55, hw);
}

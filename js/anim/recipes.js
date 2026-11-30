// Topping Speed: action recipes (docs/ANIMATION_GUIDE.md, "Action recipes").
// Each move is a short list of timed keys from the pose library plus the extras
// that sell it (flip, squash, stretch). One small sampler plays them all.

import { POSES } from './poses.js';
import { makePose, lerpPose } from './pose.js';
import { ease, clamp } from './math.js';

export const P = Object.fromEntries(Object.entries(POSES).map(([k, v]) => [k, makePose(v)]));

// keys: [{ at: ms, pose, ease }]. The pose is reached at `at`, eased from the previous key.
// startPose = a snapshot of the pose when the action began, so every move blends from wherever you were.
// A key with the same `at` as the previous one snaps (deliberate impact frames).
export function sampleRecipe(keys, tMs, out, startPose) {
  let prev = startPose, prevAt = 0;
  for (const k of keys) {
    if (tMs <= k.at) {
      const t = k.at === prevAt ? 1 : (tMs - prevAt) / (k.at - prevAt);
      return lerpPose(out, prev, P[k.pose], ease[k.ease || 'inOutQuad'](clamp(t, 0, 1)));
    }
    prev = P[k.pose]; prevAt = k.at;
  }
  return lerpPose(out, prev, prev, 1);                // hold the last key; the state machine blends out
}

// impact: true marks a deliberately explosive key (the spring up after a crouch); the
// Anim Lab treats its first frames like a snap.
export const RECIPES = {
  doubleJump: { dur: 350, keys: [{ at: 60, pose: 'flipTuck', ease: 'outQuad' }, { at: 260, pose: 'flipTuck' },
                                 { at: 350, pose: 'apex', ease: 'inOutQuad' }],
                flip: { turns: 1, pivotY: 0.9, ease: 'inOutQuad' }, stretch: { y: 1.10, ms: 60 } },
  roll:       { dur: 450, keys: [{ at: 80, pose: 'rollTuck', ease: 'outQuad' }, { at: 380, pose: 'rollTuck' },
                                 { at: 450, pose: 'land', ease: 'outCubic' }],
                flip: { turns: 1, pivotY: 0.5, ease: 'inOutQuad' } },
  wallKick:   { dur: 300, keys: [{ at: 0, pose: 'wallKick' }, { at: 180, pose: 'wallKick' },
                                 { at: 300, pose: 'rise', ease: 'outCubic' }], yawTurnMs: 180 },
  dash:       { dur: 200, keys: [{ at: 0, pose: 'dash' }, { at: 200, pose: 'dash' }],
                stretch: { z: 1.3, ms: 120 }, afterimagesAt: [0, 60, 120] },
  vault:      { dur: 250, keys: [{ at: 60, pose: 'vault', ease: 'outQuad' }, { at: 250, pose: 'vault' }] },
  mantle:     { dur: 350, keys: [{ at: 80, pose: 'mantleHang', ease: 'outQuad' }, { at: 220, pose: 'mantlePull', ease: 'inOutQuad' },
                                 { at: 350, pose: 'mantlePush', ease: 'outCubic' }] },
  throw:      { dur: 290, upper: true, releaseAt: 110,
                keys: [{ at: 80, pose: 'throwWindup', ease: 'outQuad' }, { at: 140, pose: 'throwRelease', ease: 'inQuad' },
                       { at: 290, pose: 'throwFollow', ease: 'outCubic' }] },
  lobRelease: { dur: 320, upper: true, releaseAt: 90,
                keys: [{ at: 120, pose: 'lobRelease', ease: 'inQuad' }, { at: 320, pose: 'lobRelease' }] },
  stumble:    { dur: 500, keys: [{ at: 0, pose: 'stumble' }, { at: 120, pose: 'stumble' },
                                 { at: 500, pose: 'idle', ease: 'outBack' }], squash: { y: 0.88, ms: 80 } },
  fired:      { dur: 1200, keys: [{ at: 1200, pose: 'fired', ease: 'outCubic' }] },
  victory:    { dur: 900, keys: [{ at: 150, pose: 'jumpCrouch', ease: 'outQuad' }, { at: 300, pose: 'victory', ease: 'outBack', impact: true },
                                 { at: 900, pose: 'victory' }] },

  // ── added in the build: emotes, results reactions and NPC moves (Anim Lab + later phases) ──
  backflip:   { dur: 900, keys: [{ at: 140, pose: 'jumpCrouch', ease: 'outQuad' }, { at: 220, pose: 'takeoff', ease: 'inQuad', impact: true },
                                 { at: 330, pose: 'flipTuck', ease: 'outQuad' }, { at: 620, pose: 'flipTuck' },
                                 { at: 720, pose: 'land', ease: 'outQuad' }, { at: 900, pose: 'victory', ease: 'outBack' }],
                flip: { turns: -1, pivotY: 0.9, ease: 'inOutQuad', from: 220, to: 680, lift: 0.9 } },
  fistPump:   { dur: 700, keys: [{ at: 120, pose: 'fistPump', ease: 'outBack' }, { at: 700, pose: 'fistPump' }] },
  thumbsUp:   { dur: 1200, keys: [{ at: 160, pose: 'thumbsUp', ease: 'outBack' }, { at: 1050, pose: 'thumbsUp' },
                                  { at: 1200, pose: 'idle', ease: 'inOutQuad' }] },
  shrug:      { dur: 900, keys: [{ at: 180, pose: 'shrug', ease: 'outBack' }, { at: 700, pose: 'shrug' },
                                 { at: 900, pose: 'idle', ease: 'inOutQuad' }] },
  wave:       { dur: 1500, keys: [{ at: 180, pose: 'wave', ease: 'outBack' }, { at: 1320, pose: 'wave' },
                                  { at: 1500, pose: 'idle', ease: 'inOutQuad' }], wave: { joint: 'elbowR', amp: 25, hz: 3 } },
  laugh:      { dur: 1500, keys: [{ at: 150, pose: 'laugh', ease: 'outQuad' }, { at: 1350, pose: 'laugh' },
                                  { at: 1500, pose: 'idle', ease: 'inOutQuad' }], bounce: { hz: 6, amp: 0.025 } },
  bow:        { dur: 1000, keys: [{ at: 300, pose: 'bow', ease: 'inOutQuad' }, { at: 650, pose: 'bow' },
                                  { at: 1000, pose: 'idle', ease: 'inOutQuad' }] },
  busted:     { dur: 400, keys: [{ at: 0, pose: 'busted' }, { at: 400, pose: 'busted' }] },
  thiefLunge: { dur: 700, keys: [{ at: 250, pose: 'jumpCrouch', ease: 'outQuad' }, { at: 330, pose: 'thiefLunge', ease: 'outCubic', impact: true },
                                 { at: 520, pose: 'thiefLunge' }, { at: 700, pose: 'thiefStalk', ease: 'inOutQuad' }],
                stretch: { z: 1.15, ms: 120, at: 250 } },
};

// Each key remembers when the previous one ended (used to spot impact keys starting).
for (const r of Object.values(RECIPES)) {
  let prev = 0;
  for (const k of r.keys) { k.prevAt = prev; prev = k.at; }
}

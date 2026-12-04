// Topping Speed: the pose library (docs/ANIMATION_GUIDE.md, "Pose library").
// Every key pose in the game, as data. Degrees use the sign conventions in pose.js;
// hipsY / hipsZ are metres. Anything left out is 0. Tune values in the Anim Lab
// (tools/animlab.html: pose editor + "Copy as JS"), never in gameplay code.
//
// Wall poses are for a wall on the character's LEFT; use mirrorPose for the right.
// Planted feet keep ankleUp = -(hipFwd - knee) so the soles stay flat.

export const POSES = {
  // ── standing & carrying ──
  idle:        { spineFwd: 2, headDown: -2, shoulderOutL: 8, shoulderOutR: 9, elbowL: 12, elbowR: 14,
                 hipOutL: 3, hipOutR: 4, kneeL: 4, kneeR: 6, ankleUpR: 2 },
  carryLow:    { chestFwd: -3, shoulderFwdL: 38, shoulderOutL: 14, elbowL: 62,
                 shoulderFwdR: 38, shoulderOutR: 14, elbowR: 62 },          // forearms level, box at chest height (hands are IK'd onto the box)
  carryWaiter: { shoulderFwdR: 25, shoulderOutR: 35, elbowR: 135, headTilt: -3 }, // right hand up, box on the palm
  brake:       { spineFwd: -14, hipsZ: -0.05, hipFwdL: 35, kneeL: 15, ankleUpL: 20, hipFwdR: -10, kneeR: 35,
                 shoulderFwdL: 25, shoulderFwdR: 30, shoulderOutL: 20, shoulderOutR: 20, elbowL: 30, elbowR: 30 },

  // ── jumping ──
  jumpCrouch:  { hipsY: -0.20, hipsZ: -0.07, spineFwd: 22, headDown: -12,
                 hipFwdL: 55, kneeL: 95, ankleUpL: 40, hipFwdR: 55, kneeR: 95, ankleUpR: 40,
                 shoulderFwdL: -35, shoulderFwdR: -35, elbowL: 20, elbowR: 20 },
  takeoff:     { hipsY: 0.04, spineFwd: -6, headDown: -8,
                 hipFwdL: 12, kneeL: 6, ankleUpL: -35, hipFwdR: -8, kneeR: 10, ankleUpR: -35,
                 shoulderFwdL: 150, shoulderOutL: 15, elbowL: 10, shoulderFwdR: 150, shoulderOutR: 15, elbowR: 10 },
  rise:        { spineFwd: 4, headDown: -6,
                 hipFwdL: 50, kneeL: 85, ankleUpL: -10, hipFwdR: -12, kneeR: 45, ankleUpR: -25,
                 shoulderFwdL: 70, shoulderOutL: 25, elbowL: 40, shoulderFwdR: 40, shoulderOutR: 30, elbowR: 30 },
  apex:        { spineFwd: 6, hipFwdL: 45, kneeL: 75, ankleUpL: -15, hipFwdR: 30, kneeR: 70, ankleUpR: -15,
                 shoulderFwdL: 20, shoulderOutL: 45, elbowL: 35, shoulderFwdR: 20, shoulderOutR: 45, elbowR: 35 },
  fall:        { spineFwd: -4, headDown: 6, hipFwdL: 22, kneeL: 28, ankleUpL: 5, hipFwdR: -6, kneeR: 18,
                 shoulderFwdL: 15, shoulderOutL: 70, elbowL: 25, shoulderFwdR: 25, shoulderOutR: 65, elbowR: 30 },
  land:        { hipsY: -0.16, hipsZ: -0.05, spineFwd: 28, headDown: -14,
                 hipFwdL: 48, kneeL: 85, ankleUpL: 37, hipFwdR: 48, kneeR: 85, ankleUpR: 37,
                 shoulderFwdL: 30, shoulderOutL: 25, elbowL: 30, shoulderFwdR: 30, shoulderOutR: 25, elbowR: 30 },
  flipTuck:    { spineFwd: 40, headDown: 30,
                 hipFwdL: 105, kneeL: 130, ankleUpL: -20, hipFwdR: 100, kneeR: 125, ankleUpR: -20,
                 shoulderFwdL: 70, elbowL: 90, shoulderFwdR: 70, elbowR: 90 },

  // ── walls, slides, ledges ──  (wall poses are for a wall on the character's LEFT; use mirrorPose for the right)
  wallKick:    { spineFwd: 10, spineSide: 12, headYaw: -20,
                 hipFwdL: -25, kneeL: 5, ankleUpL: -20, hipFwdR: 60, kneeR: 95,
                 shoulderFwdL: 20, shoulderOutL: 80, elbowL: 20, shoulderFwdR: -10, shoulderOutR: 80, elbowR: 25 },
  wallSlide:   { spineFwd: -8, headDown: -20, hipFwdL: 35, kneeL: 60, ankleUpL: 20, hipFwdR: 15, kneeR: 40, ankleUpR: 10,
                 shoulderFwdL: 110, shoulderOutL: 20, elbowL: 25, shoulderFwdR: 95, shoulderOutR: 25, elbowR: 30 },
  slide:       { hipsY: -0.44, bodyPitch: -62, spineFwd: 30, headDown: 28,
                 hipFwdL: 2, kneeL: 4, ankleUpL: -10, hipFwdR: 45, kneeR: 105, ankleUpR: -20,
                 shoulderFwdL: -20, shoulderOutL: 35, elbowL: 20, shoulderFwdR: -35, shoulderOutR: 40, elbowR: 15 },
  vault:       { bodyRoll: -20, spineFwd: 20, hipOutL: 35, hipOutR: 20, hipFwdL: 60, kneeL: 40, hipFwdR: 55, kneeR: 60,
                 shoulderFwdL: 85, elbowL: 5, shoulderOutR: 60, elbowR: 30 },   // left hand planted on the obstacle
  mantleHang:  { spineFwd: 5, headDown: -25, shoulderFwdL: 165, elbowL: 15, shoulderFwdR: 165, elbowR: 15,
                 hipFwdL: 20, kneeL: 30, hipFwdR: 5, kneeR: 15 },
  mantlePull:  { hipsY: 0.10, spineFwd: 35, shoulderFwdL: 60, elbowL: 120, shoulderFwdR: 60, elbowR: 120,
                 hipFwdL: 85, kneeL: 110, hipFwdR: 40, kneeR: 70 },
  mantlePush:  { spineFwd: 45, shoulderFwdL: -20, elbowL: 10, shoulderFwdR: -20, elbowR: 10,
                 hipFwdL: 95, kneeL: 115, ankleUpL: 20, hipFwdR: 10, kneeR: 30 },
  dash:        { spineFwd: 30, headDown: -20, hipFwdL: 35, kneeL: 40, hipFwdR: -35, kneeR: 70, ankleUpR: -30,
                 shoulderFwdL: -55, shoulderOutL: 12, elbowL: 10, shoulderFwdR: -60, shoulderOutR: 12, elbowR: 10 },

  // ── throwing & catching (upper body; right-handed) ──
  throwWindup:  { chestTwist: 40, spineTwist: 10, headYaw: -32,
                  shoulderFwdR: 60, shoulderOutR: -25, elbowR: 100, shoulderFwdL: 25, shoulderOutL: 30, elbowL: 35 },
  // (release and follow-through right arms retuned for the XZY shoulders: with the guide's
  //  out 70 / 95 the arm swung out behind the courier; this points it forward, then right)
  throwRelease: { chestTwist: -35, spineTwist: -10, headYaw: 28,
                  shoulderFwdR: 90, shoulderOutR: -25, elbowR: 10, shoulderFwdL: -15, shoulderOutL: 25, elbowL: 30 },
  throwFollow:  { chestTwist: -50, spineTwist: -12, headYaw: 38,
                  shoulderFwdR: 78, shoulderOutR: -5, elbowR: 20, shoulderFwdL: -25, elbowL: 35 },
  lobWindup:    { hipsY: -0.08, spineFwd: 15, hipFwdL: 15, kneeL: 25, ankleUpL: 10, hipFwdR: 15, kneeR: 25, ankleUpR: 10,
                  shoulderFwdL: -35, elbowL: 15, shoulderFwdR: -35, elbowR: 15 },
  lobRelease:   { hipsY: 0.03, spineFwd: -8, headDown: -15, ankleUpL: -20, ankleUpR: -20,
                  shoulderFwdL: 120, elbowL: 10, shoulderFwdR: 120, elbowR: 10 },
  catch:        { spineFwd: 6, shoulderFwdL: 75, shoulderOutL: 15, elbowL: 30, shoulderFwdR: 75, shoulderOutR: 15, elbowR: 30 },

  // ── hits & failures ──
  stumble:     { hipsY: -0.10, spineFwd: 45, headDown: 20, hipFwdL: 60, kneeL: 100, ankleUpL: 40, hipFwdR: -20, kneeR: 30,
                 shoulderFwdL: 70, shoulderOutL: 40, elbowL: 20, shoulderFwdR: 20, shoulderOutR: 60, elbowR: 40 },
  hitFlinch:   { spineFwd: -8, headDown: -10, chestTwist: 12, shoulderOutL: 10, shoulderOutR: 10 },   // additive
  busted:      { spineFwd: -4, headDown: -6, shoulderFwdL: 160, shoulderOutL: 30, elbowL: 20,
                 shoulderFwdR: 160, shoulderOutR: 30, elbowR: 20 },
  fired:       { hipsY: -0.03, spineFwd: 28, chestFwd: 12, headDown: 35, hipFwdL: 6, kneeL: 12, hipFwdR: 6, kneeR: 12,
                 shoulderFwdL: 8, shoulderOutL: 4, elbowL: 5, shoulderFwdR: 8, shoulderOutR: 4, elbowR: 5 },

  // ── celebrations & emotes ──
  victory:     { hipsY: 0.02, spineFwd: -10, headDown: -20,
                 shoulderFwdL: 160, shoulderOutL: 25, elbowL: 15, shoulderFwdR: 160, shoulderOutR: 25, elbowR: 15 },
  fistPump:    { spineFwd: -4, headDown: -10, shoulderFwdR: 120, shoulderOutR: 20, elbowR: 110, shoulderOutL: 10, elbowL: 20 },
  thumbsUp:    { headTilt: 8, shoulderFwdR: 80, shoulderOutR: 10, elbowR: 95 },
  wave:        { spineSide: -4, headTilt: 6, shoulderFwdR: 10, shoulderOutR: 150, elbowR: 35 },   // + elbowR ±25° at 3 Hz
  shrug:       { headTilt: 12, shoulderOutL: 20, elbowL: 90, shoulderOutR: 20, elbowR: 90, hipsY: 0.01 },
  bow:         { spineFwd: 40, headDown: 20, shoulderFwdL: 5, shoulderFwdR: 5 },
  armsCrossed: { shoulderFwdL: 50, shoulderOutL: -10, elbowL: 120, shoulderFwdR: 50, shoulderOutR: -10, elbowR: 120 },

  // ── NPC flavour ──
  thiefStalk:  { hipsY: -0.08, spineFwd: 28, headDown: -20, hipFwdL: 20, kneeL: 30, ankleUpL: 10, hipFwdR: 20, kneeR: 30, ankleUpR: 10,
                 shoulderFwdL: 20, shoulderOutL: 30, elbowL: 70, shoulderFwdR: 20, shoulderOutR: 30, elbowR: 70 },
  thiefLunge:  { hipsY: -0.12, spineFwd: 40, headDown: -25, hipFwdL: 60, kneeL: 80, hipFwdR: -30, kneeR: 20,
                 shoulderFwdL: 100, shoulderOutL: 20, elbowL: 15, shoulderFwdR: 100, shoulderOutR: 20, elbowR: 15 },
  sitDazed:    { hipsY: -0.6, spineFwd: -14, headDown: 10, hipFwdL: 82, kneeL: 22, ankleUpL: 15, hipOutL: 10,
                 hipFwdR: 70, kneeR: 40, ankleUpR: 10, hipOutR: 12,
                 shoulderFwdL: -35, shoulderOutL: 25, elbowL: 10, shoulderFwdR: -30, shoulderOutR: 25, elbowR: 12 }, // stunned thief, sat on the ground (Phase 5)
  copHatHold:  { shoulderFwdL: 140, shoulderOutL: 35, elbowL: 110 },   // arm override while running
  phoneCheck:  { headDown: 25, shoulderFwdL: 60, elbowL: 110 },
  clap:        { shoulderFwdL: 60, shoulderOutL: -5, elbowL: 70, shoulderFwdR: 60, shoulderOutR: -5, elbowR: 70 }, // + shoulderOut ±8° at 5 Hz

  // ── added in the build (same conventions; checked in the Anim Lab) ──
  // Roll: the flip pivot is 0.5 m up, so the tuck sits low enough to roll round it without touching the ground.
  rollTuck:    { hipsY: -0.26, spineFwd: 48, headDown: 34,
                 hipFwdL: 112, kneeL: 138, ankleUpL: -20, hipFwdR: 106, kneeR: 132, ankleUpR: -20,
                 shoulderFwdL: 62, elbowL: 105, shoulderFwdR: 62, elbowR: 105 },
  // Crouch walk base (legs are re-solved by foot IK, so only the body numbers matter).
  crouch:      { hipsY: -0.24, hipsZ: -0.03, spineFwd: 30, headDown: -20 },
  // Low lip pop: legs tucked up while the body catches up with the feet.
  ledgeTuck:   { spineFwd: 14, headDown: -8, hipFwdL: 95, kneeL: 120, ankleUpL: -10, hipFwdR: 80, kneeR: 110, ankleUpR: -15 },
  // Water: arm flailing on top of this (the box is held up out of the water).
  swim:        { spineFwd: -12, headDown: -28, hipFwdL: 30, kneeL: 55, hipFwdR: -12, kneeR: 35,
                 shoulderFwdL: 140, shoulderOutL: 35, elbowL: 30 },
  // Idle fidgets (the box is moved by the fidget itself).
  checkWatch:  { headDown: 24, headYaw: 14, headTilt: 4, chestTwist: 6,
                 shoulderFwdL: 68, shoulderOutL: 8, shoulderTwistL: 62, elbowL: 118 },
  boxSpin:     { headDown: -18, headTilt: -6, spineSide: -3,
                 shoulderFwdL: -8, shoulderOutL: 38, shoulderTwistL: -30, elbowL: 105 },  // left hand on the hip
  stretch:     { hipsY: 0.02, spineFwd: -12, spineSide: 6, chestFwd: -6, headDown: -24, headTilt: -6,
                 ankleUpL: -14, ankleUpR: -14 },
  laugh:       { spineFwd: -8, chestFwd: -6, headDown: -15,
                 shoulderFwdL: 20, shoulderOutL: 25, elbowL: 90, shoulderFwdR: 20, shoulderOutR: 25, elbowR: 90 },
};

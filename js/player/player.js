// Topping Speed: player movement controller.
// A hand-written kinematic controller (a vertical capsule against boxes and ramps)
// run as a state machine at the fixed 60 Hz step. Every number is in CONFIG.PLAYER.
//
// States: ground (run, idle, crouch walk), air (jumps, wall slide), slide, dash,
// vault, mantle, roll, stumble (hard landing), splat, water, climb (ladders and
// drainpipes) and wallRun. Colliders with a `bounce` (awnings, trampolines) launch you.
// Phase 5: held (a thief's tug-of-war or a cop's arrest: you can't move) and hide (in
// a dumpster, phone booth or hedge, out of sight), and a slow-down from tasers.
// Other systems listen with player.on((type, value) => ...); see PEVENT.

import { CONFIG } from '../config.js';
import { settings } from '../settings.js';
import { topAt, BOX } from '../world/collision.js';

const P = CONFIG.PLAYER;
const DEG = Math.PI / 180;

export const PSTATE = Object.freeze({
  GROUND: 'ground',
  AIR: 'air',
  SLIDE: 'slide',
  DASH: 'dash',
  VAULT: 'vault',
  MANTLE: 'mantle',
  ROLL: 'roll',
  STUMBLE: 'stumble',
  SPLAT: 'splat',
  WATER: 'water',
  CLIMB: 'climb',           // on a ladder or drainpipe
  WALL_RUN: 'wallRun',      // running along a wall
  HELD: 'held',             // grabbed by a thief (tug-of-war) or a cop (Busted): no moving (Phase 5)
  HIDE: 'hide',             // hiding in a hide spot (Phase 5)
});

export const PEVENT = Object.freeze({
  JUMP: 'jump',
  DOUBLE_JUMP: 'doubleJump',
  SLIDE_JUMP: 'slideJump',
  WALL_KICK: 'wallKick',
  DASH: 'dash',
  SLIDE: 'slide',
  VAULT: 'vault',
  MANTLE: 'mantle',
  LEDGE_POP: 'ledgePop',    // popped up onto a low lip; value: height (m)
  LAND: 'land',             // value: impact speed (m/s)
  ROLL: 'roll',
  HARD_LANDING: 'hardLanding', // value: pizza condition lost
  SPLAT: 'splat',           // value: pizza condition lost
  WATER: 'water',           // value: pizza heat lost ("soggy")
  RESPAWN: 'respawn',
  ANIME_RUN: 'animeRun',    // the lean-forward sprint kicked in
  SPRINT_LOST: 'sprintLost',
  WALL_HIT: 'wallHit',      // ran or flew into a wall; value: speed into it (m/s)
  PIZZA_BOUNCE: 'pizzaBounce', // launched off the thrown pizza box
  BOUNCE_PAD: 'bouncePad',  // launched by an awning or trampoline; value: launch speed (m/s)
  CLIMB: 'climb',           // grabbed a ladder or drainpipe; value: its kind
  CLIMB_END: 'climbEnd',    // let go of it (value: 'top', 'jump', 'drop' or 'bottom')
  WALL_RUN: 'wallRun',      // started running along a wall (value: +1 wall on the left, -1 on the right)
  WALL_RUN_JUMP: 'wallRunJump', // jumped off a wall run
  WALL_RUN_END: 'wallRunEnd',// left it (value: 'edge', 'time', 'drop', 'land', 'blocked' or 'dash')
  HIDE: 'hide',             // went into a hide spot; value: the spot
  UNHIDE: 'unhide',         // came out of it
  TASED: 'tased',           // hit by a taser; value: seconds slowed
  STOMP: 'stomp',           // bounced off a thief's head; value: launch speed
});

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}
function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
}
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
// Yaw of a direction: 0 = north (-Z), clockwise positive.
export function headingOf(x, z) {
  return Math.atan2(x, -z);
}

// Where a climb's pull-up can land: [extra metres past the edge, metres sideways].
const CLIMB_EXITS = [[0, 0], [0.35, 0], [0, 0.45], [0, -0.45], [0.35, 0.6], [0.35, -0.6], [0.7, 0.9], [0.7, -0.9]];

export class Player {
  constructor(world) {
    this.world = world;

    // Feet position, velocity, facing.
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = 0;
    this.prevX = 0;
    this.prevY = 0;
    this.prevZ = 0;
    this.prevYaw = 0;
    this.height = P.height;

    this.state = PSTATE.AIR;
    this.stateTime = 0;
    this.time = 0;

    this.grounded = false;
    this.ground = { found: false, height: 0, collider: null, slopeX: 0, slopeZ: 0 };

    // Abilities and timers.
    this.canDoubleJump = true;
    this.airDashes = P.dash.airDashes;
    this.dashCooldown = 0;
    this.slideBoostCooldown = 0;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpHeld = false;
    this.jumpCutArmed = false;
    this.jumpCutPending = false;
    this.jumpTime = 0;
    this.doubleJumpTime = -10;

    // Momentum sprint.
    this.sprintTime = 0;
    this.sprintLevel = 0;
    this.topSpeed = P.runSpeed;
    this.animeRun = false;

    // Walls.
    this.wallNx = 0;
    this.wallNz = 0;
    this.wallTime = 99;
    this.wallSlideTime = 0;
    this.wallSliding = false;
    this.hasLastKick = false;
    this.lastKickNx = 0;
    this.lastKickNz = 0;
    this.kickLock = 0;           // s left when the stick can't pull you back to the wall
    this.kickWait = 0;           // s left waiting for a wall just ahead before double jumping
    this.kickWaitActive = false;
    this.wallImpactTime = 99;    // s since you last ran or jumped into a wall
    this.approachSpeed = 0;      // horizontal speed just before that impact
    this.jumpQueued = false;     // Jump pressed during a mantle or vault

    // Slide, crouch, roll.
    this.slideWanted = false;
    this.slideToggled = false;
    this.slideSpeed = 0;
    this.slideDirX = 0;
    this.slideDirZ = 0;
    this.crouching = false;
    this.rollArmTime = 99;
    this.rollWarning = false;

    // Per-step results from move().
    this.landedThisStep = false;
    this.impactSpeed = 0;
    this.hitWallThisStep = false;

    // Dash, vault and mantle data.
    this.dashDirX = 0;
    this.dashDirZ = 0;
    this.dashEntrySpeed = 0;
    this.dashFromGround = false;
    this.dashHitWall = false;
    this.moveFromX = 0;
    this.moveFromY = 0;
    this.moveFromZ = 0;
    this.moveToX = 0;
    this.moveToY = 0;
    this.moveToZ = 0;
    this.moveDirX = 0;
    this.moveDirZ = 0;
    this.moveSpeed = 0;
    this.vaultTop = 0;
    this.vaultFarY = 0;
    this.mantleTime = P.mantle.time;

    // Respawning.
    this.safeX = 0;
    this.safeY = 0;
    this.safeZ = 0;
    this.safeYaw = 0;
    this.safeTimer = 0;
    this.respawnX = 0;
    this.respawnY = 0;
    this.respawnZ = 0;
    this.respawnYaw = 0;
    this.waterVolume = null;

    // Visual helpers for the rig.
    this.stepVisual = 0;     // m, eases out after step-ups

    // Wall run.
    this.wallRunTime = 0;
    this.wallRunNx = 0;          // the wall's normal (points away from it)
    this.wallRunNz = 0;
    this.wallRunDirX = 0;        // the way you run along it
    this.wallRunDirZ = 0;
    this.wallRunSpeed = 0;
    this.wallRunSide = 1;        // +1: wall on your left, -1: on your right
    this.lastRunCollider = null; // can't run the same wall twice in one airtime
    this.canWallRun = P.wallRun.enabled; // Phase 6 can make it an unlock

    // Ladders and drainpipes (Phase 3).
    this.climb = null;           // the climbable you're on
    this.climbCooldown = 0;      // s before climbIgnore can be grabbed again
    this.climbIgnore = null;
    this.climbDist = 0;          // m climbed (drives the climbing animation)
    this.climbSpeed = 0;         // m/s up (negative = down)

    // Hooks for the pizza (Phase 2): run faster while the box is out.
    this.speedMul = 1;
    // Phase 5: tasers slow you (slowMul for slowTime seconds); hide spots.
    this.slowMul = 1;
    this.slowTime = 0;
    this.hideSpot = null;
    this.hideFromX = 0;
    this.hideFromZ = 0;
    this.lastLandTime = -99;     // when you last touched down (thieves grab you mid-landing)
    this.wallHitSpeed = 0;   // fastest hit into a wall during the last move()

    this.listeners = [];

    // Scratch objects for queries.
    this._wall = { found: false, nx: 0, nz: 0, dist: 0, px: 0, pz: 0, collider: null };
    this._sweep = { found: false, dist: 0, nx: 0, nz: 0, collider: null };
    this._probe = { found: false, height: 0, collider: null, slopeX: 0, slopeZ: 0 };
  }

  // ---------- Events ----------

  on(fn) {
    this.listeners.push(fn);
  }

  emit(type, value) {
    for (let i = 0; i < this.listeners.length; i++) this.listeners[i](type, value === undefined ? 0 : value, this);
  }

  // ---------- Helpers ----------

  get hSpeed() {
    return Math.sqrt(this.vx * this.vx + this.vz * this.vz);
  }

  setState(s) {
    if (this.state === s) return;
    this.state = s;
    this.stateTime = 0;
    if (s !== PSTATE.GROUND) this.animeRun = false;
  }

  // Turn rate (deg/s) for a ground speed.
  turnRate(speed) {
    if (speed <= P.runSpeed) return lerp(P.turnRateLowSpeed, P.turnRateRun, speed / P.runSpeed);
    const t = clamp((speed - P.runSpeed) / (P.sprint.topSpeed - P.runSpeed), 0, 1);
    return lerp(P.turnRateRun, P.turnRateSprint, t);
  }

  hasHeadroom(h) {
    return this.world.ceilingAt(this.x, this.z, P.radius * 0.95, this.y + 0.05) >= this.y + h;
  }

  // Stand up if there's room. Returns true when standing.
  tryStand() {
    if (this.height >= P.height) return true;
    if (!this.hasHeadroom(P.height)) return false;
    this.height = P.height;
    this.crouching = false;
    return true;
  }

  updateTopSpeed() {
    const S = P.sprint;
    this.sprintLevel = clamp((this.sprintTime - S.delay) / S.rampTime, 0, 1);
    this.topSpeed = P.runSpeed + (S.topSpeed - P.runSpeed) * this.sprintLevel;
  }

  loseSprint() {
    if (this.sprintTime > P.sprint.delay) this.emit(PEVENT.SPRINT_LOST);
    this.sprintTime = 0;
    this.updateTopSpeed();
  }

  // Refreshes double jump and air dash (landing, wall kicks, pizza bounces).
  refreshAirMoves() {
    this.canDoubleJump = true;
    this.airDashes = P.dash.airDashes;
  }

  // Pizza bounce: launched straight up off the box top (feet at topY).
  // Called by the pizza before this step's update, so the jump happens this step.
  pizzaBounce(topY, speed) {
    this.launchUp(topY, speed);
    this.emit(PEVENT.PIZZA_BOUNCE, speed);
  }

  // Off a thief's head (Phase 5): the same launch as a pizza step.
  stompBounce(topY, speed) {
    this.launchUp(topY, speed);
    this.emit(PEVENT.STOMP, speed);
  }

  launchUp(topY, speed) {
    if (this.y < topY) this.y = topY;
    this.vy = speed;
    this.grounded = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpCutArmed = false;
    this.kickWaitActive = false;
    this.wallSliding = false;
    this.wallSlideTime = 0;
    this.refreshAirMoves();
    if (this.height < P.height) this.tryStand();
    this.setState(PSTATE.AIR);
  }

  // ---------- Spawning ----------

  spawn(x, y, z, yaw) {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = z;
    this.yaw = this.prevYaw = yaw;
    this.vx = this.vy = this.vz = 0;
    this.height = P.height;
    this.crouching = false;
    this.grounded = false;
    this.slideToggled = false;
    this.jumpBuffer = 0;
    this.jumpCutArmed = false;
    this.wallTime = 99;
    this.wallSlideTime = 0;
    this.wallSliding = false;
    this.hasLastKick = false;
    this.rollWarning = false;
    this.stepVisual = 0;
    this.climb = null;
    this.climbSpeed = 0;
    this.lastRunCollider = null;
    this.slowMul = 1;
    this.slowTime = 0;
    this.hideSpot = null;
    this.refreshAirMoves();
    this.loseSprint();
    this.safeX = x;
    this.safeY = y;
    this.safeZ = z;
    this.safeYaw = yaw;
    this.state = PSTATE.AIR;
    this.stateTime = 0;
    this.emit(PEVENT.RESPAWN);
  }

  respawnAtSafeGround() {
    this.spawn(this.safeX, this.safeY + 0.05, this.safeZ, this.safeYaw);
  }

  // ---------- Phase 5: held, hiding and tasers ----------

  // A thief's grab or a cop's arrest: you stop dead until release().
  hold() {
    if (this.state === PSTATE.HELD) return;
    if (this.state === PSTATE.CLIMB) this.leaveClimb('drop');
    this.vx = this.vz = 0;
    if (this.grounded) this.vy = 0;
    this.slideToggled = false;
    this.loseSprint();
    this.setState(PSTATE.HELD);
  }

  release() {
    if (this.state !== PSTATE.HELD) return;
    this.setState(this.grounded ? PSTATE.GROUND : PSTATE.AIR);
  }

  // Into a hide spot ({ x, y, z, kind }): out of sight and still.
  enterHide(spot) {
    if (this.state === PSTATE.HIDE) return;
    this.hideFromX = this.x;
    this.hideFromZ = this.z;
    this.hideSpot = spot;
    this.vx = this.vy = this.vz = 0;
    this.loseSprint();
    this.x = this.prevX = spot.x;
    this.z = this.prevZ = spot.z;
    this.setState(PSTATE.HIDE);
    this.emit(PEVENT.HIDE, spot);
  }

  // Back out where you went in.
  exitHide() {
    if (this.state !== PSTATE.HIDE) return;
    const s = this.hideSpot;
    this.x = this.prevX = this.hideFromX;
    this.z = this.prevZ = this.hideFromZ;
    if (s) this.yaw = this.prevYaw = headingOf(this.x - s.x, this.z - s.z);
    this.y += 0.05;
    this.hideSpot = null;
    this.grounded = false;
    this.setState(PSTATE.AIR);
    this.emit(PEVENT.UNHIDE);
  }

  // A taser hit: slower for a while (a dash dodges it: the caller checks).
  tase(seconds, mul) {
    this.slowTime = seconds;
    this.slowMul = mul;
    this.loseSprint();
    this.emit(PEVENT.TASED, seconds);
  }

  // ---------- Fixed step ----------

  update(dt, a) {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.prevYaw = this.yaw;
    this.time += dt;
    this.stateTime += dt;
    this.landedThisStep = false;
    this.hitWallThisStep = false;

    this.dashCooldown -= dt;
    this.slideBoostCooldown -= dt;
    this.coyote -= dt;
    this.jumpBuffer -= dt;
    this.wallTime += dt;
    this.rollArmTime += dt;
    this.kickLock -= dt;
    this.kickWait -= dt;
    this.wallImpactTime += dt;
    this.climbCooldown -= dt;
    if (this.slowTime > 0) {
      this.slowTime -= dt;
      if (this.slowTime <= 0) this.slowMul = 1;
    }
    if (this.stepVisual !== 0) {
      this.stepVisual *= Math.exp(-dt * 18);
      if (Math.abs(this.stepVisual) < 0.002) this.stepVisual = 0;
    }

    // Inputs.
    this.jumpHeld = a.jump.held;
    if (a.jump.pressed) {
      this.jumpBuffer = P.jump.bufferTime;
      // Pressed mid-mantle or mid-vault: jump the moment it finishes.
      if (this.state === PSTATE.MANTLE || this.state === PSTATE.VAULT) this.jumpQueued = true;
    }
    if (a.jump.released) this.jumpCutPending = true;
    if (a.slide.pressed) {
      this.rollArmTime = 0;
      if (settings.slideMode === 'toggle') this.slideToggled = !this.slideToggled;
    }
    this.slideWanted = settings.slideMode === 'toggle' ? this.slideToggled : a.slide.held;

    // Letting go of Jump early halves upward speed (never sooner than minRiseTime).
    if (this.jumpCutArmed) {
      if (this.vy <= 0) this.jumpCutArmed = false;
      else if (this.jumpCutPending && this.time - this.jumpTime >= P.jump.minRiseTime) {
        this.vy *= P.jump.releaseCut;
        this.jumpCutArmed = false;
      }
    }

    switch (this.state) {
      case PSTATE.GROUND: this.updateGround(dt, a); break;
      case PSTATE.AIR: this.updateAir(dt, a); break;
      case PSTATE.SLIDE: this.updateSlide(dt, a); break;
      case PSTATE.DASH: this.updateDash(dt, a); break;
      case PSTATE.VAULT: this.updateVault(dt, a); break;
      case PSTATE.MANTLE: this.updateMantle(dt); break;
      case PSTATE.ROLL: this.updateRoll(dt, a); break;
      case PSTATE.STUMBLE: this.updateStumble(dt); break;
      case PSTATE.SPLAT: this.updateSplat(); break;
      case PSTATE.WATER: this.updateWater(dt); break;
      case PSTATE.CLIMB: this.updateClimb(dt, a); break;
      case PSTATE.WALL_RUN: this.updateWallRun(dt, a); break;
      case PSTATE.HELD: this.updateHeld(dt); break;
      case PSTATE.HIDE:
        this.vx = this.vy = this.vz = 0;
        if (a.jump.pressed) this.exitHide();
        this.jumpBuffer = 0;
        return;
    }

    // Walked, slid or rolled onto a trampoline: up you go.
    if (this.grounded && this.ground.collider && this.ground.collider.bounce &&
      (this.state === PSTATE.GROUND || this.state === PSTATE.SLIDE || this.state === PSTATE.ROLL || this.state === PSTATE.STUMBLE)) {
      this.bounceOff(this.ground.collider, 0);
    }

    if (this.state !== PSTATE.SPLAT && this.state !== PSTATE.WATER) {
      const w = this.world.waterAt(this.x, this.z);
      if (w && this.y < w.surfaceY - P.water.enterDepth) this.enterWater(w);
      else if (this.y < P.fallOutY) this.respawnAtSafeGround();
    }

    this.trackSafeGround(dt);
    this.updateRollWarning();
  }

  // Held: no moving (falls to the ground if grabbed in the air).
  updateHeld(dt) {
    this.vx = 0;
    this.vz = 0;
    this.jumpBuffer = 0;
    if (this.grounded) {
      this.vy = 0;
      return;
    }
    this.vy = Math.max(-P.maxFallSpeed, this.vy - P.gravity * dt);
    this.move(dt, -Infinity);
  }

  // ---------- Ground: run, idle, crouch walk ----------

  updateGround(dt, a) {
    if (this.jumpBuffer > 0) {
      this.groundJump();
      this.updateAir(dt, a);
      return;
    }
    if (a.dash.pressed && this.dashCooldown <= 0) {
      this.startDash(a, false);
      this.updateDash(dt, a);
      return;
    }
    if (this.slideWanted && !this.crouching && this.hSpeed >= P.slide.minSpeed) {
      this.startSlide();
      this.updateSlide(dt, a);
      return;
    }

    // Crouch walk: Slide held below slide speed (or no room to stand).
    if (this.slideWanted) {
      this.crouching = true;
      this.height = P.slideHeight;
    } else if (this.crouching) {
      this.tryStand();
    }

    if (!this.crouching && this.tryClimb(a)) {
      this.updateClimb(dt, a);
      return;
    }

    if (!this.crouching && this.tryVault(a)) {
      this.updateVault(dt, a);
      return;
    }

    this.groundMove(dt, a);
    this.move(dt, -Infinity);
    if (this.hitWallThisStep) this.loseSprint();
    this.updateSprint(dt, a);

    if (!this.grounded) {
      this.setState(PSTATE.AIR);
      this.coyote = P.jump.coyoteTime;
    }
  }

  groundMove(dt, a) {
    let speed = this.hSpeed;
    let dirX;
    let dirZ;
    if (speed > 1e-4) {
      dirX = this.vx / speed;
      dirZ = this.vz / speed;
    } else {
      dirX = Math.sin(this.yaw);
      dirZ = -Math.cos(this.yaw);
    }
    const top = this.crouching ? P.crouch.speed : this.topSpeed * this.speedMul * this.slowMul;
    const mag = a.moveMag;

    if (mag < P.moveDeadInput) {
      speed = Math.max(0, speed - P.groundBrake * dt);
    } else {
      const ix = a.moveX;
      const iz = a.moveZ;
      let skidding = false;
      if (speed < P.snapTurnBelowSpeed) {
        dirX = ix;
        dirZ = iz;
      } else {
        const cur = headingOf(dirX, dirZ);
        const diff = wrapAngle(headingOf(ix, iz) - cur);
        if (Math.abs(diff) > P.skidAngle * DEG) {
          // Sharp turn: skid to a stop, then go the new way. Loses the sprint.
          skidding = true;
          if (this.sprintTime > 0) this.loseSprint();
          speed = Math.max(0, speed - P.skidBrake * dt);
          if (speed < P.snapTurnBelowSpeed) {
            dirX = ix;
            dirZ = iz;
          }
        } else {
          const maxTurn = this.turnRate(speed) * DEG * dt;
          const h = cur + clamp(diff, -maxTurn, maxTurn);
          dirX = Math.sin(h);
          dirZ = -Math.cos(h);
        }
      }
      if (!skidding) {
        const target = top * mag;
        if (speed < target) speed = Math.min(target, speed + P.groundAccel * dt);
        else if (speed > target) {
          const decay = speed > top + 0.01 ? P.groundOverSpeedDecay : P.groundBrake;
          speed = Math.max(target, speed - decay * dt);
        }
      }
    }

    this.vx = dirX * speed;
    this.vz = dirZ * speed;
    this.vy = 0;

    // Face where you're going; when standing, turn towards the stick.
    if (speed > 0.5) {
      this.yaw = headingOf(dirX, dirZ);
    } else if (mag >= P.moveDeadInput) {
      const diff = wrapAngle(headingOf(a.moveX, a.moveZ) - this.yaw);
      this.yaw = wrapAngle(this.yaw + diff * Math.min(1, P.facingTurnRate * dt));
    }
  }

  updateSprint(dt, a) {
    const S = P.sprint;
    const speed = this.hSpeed;
    const running = !this.crouching && a.moveMag >= S.minStick && speed >= P.runSpeed * S.minSpeedFraction;
    if (running) this.sprintTime += dt;
    else if (a.moveMag < P.moveDeadInput || speed < P.runSpeed * 0.5) {
      if (this.sprintTime > 0) this.loseSprint();
    }
    this.updateTopSpeed();
    const anime = speed > S.animeRunSpeed;
    if (anime && !this.animeRun) this.emit(PEVENT.ANIME_RUN);
    this.animeRun = anime;
  }

  // ---------- Jumps ----------

  groundJump() {
    this.vy = P.jump.speed;
    this.grounded = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpCutArmed = true;
    this.jumpTime = this.time;
    this.jumpCutPending = !this.jumpHeld; // a tap already over still gets minRiseTime of full speed
    this.setState(PSTATE.AIR);
    this.emit(PEVENT.JUMP);
  }

  doubleJump(a) {
    this.vy = P.doubleJump.speed;
    this.canDoubleJump = false;
    this.jumpBuffer = 0;
    this.jumpCutArmed = false;
    this.kickWaitActive = false;
    this.doubleJumpTime = this.time;
    if (P.doubleJump.redirect && a.moveMag > 0.2) {
      const sp = this.hSpeed;
      this.vx = a.moveX * sp;
      this.vz = a.moveZ * sp;
    }
    this.emit(PEVENT.DOUBLE_JUMP);
  }

  tryWallKick() {
    const K = P.wallKick;
    let nx;
    let nz;
    if (this.wallTime <= K.graceTime) {
      nx = this.wallNx;
      nz = this.wallNz;
    } else if (this.world.nearestWall(this.x, this.z, P.radius + K.reach, this.y + K.minWallHeight, this.y + this.height, this._wall)) {
      nx = this._wall.nx;
      nz = this._wall.nz;
    } else {
      return false;
    }
    // Can't kick the same wall direction twice in a row.
    if (this.sameWallAsLastKick(nx, nz)) return false;

    const tx = -nz;
    const tz = nx;
    const along = (this.vx * tx + this.vz * tz) * K.keepAlongWall;
    this.vx = nx * K.pushSpeed + tx * along;
    this.vz = nz * K.pushSpeed + tz * along;
    this.vy = K.upSpeed;
    this.refreshAirMoves();
    this.hasLastKick = true;
    this.lastKickNx = nx;
    this.lastKickNz = nz;
    this.jumpBuffer = 0;
    this.jumpCutArmed = false;
    this.coyote = 0;
    this.wallTime = 99;
    this.wallImpactTime = 99;
    this.wallSlideTime = 0;
    this.wallSliding = false;
    this.kickLock = K.controlLockTime;
    this.kickWaitActive = false;
    this.yaw = headingOf(this.vx, this.vz);
    this.emit(PEVENT.WALL_KICK);
    return true;
  }

  // Would a kick off this wall normal be refused (same wall as last time)?
  sameWallAsLastKick(nx, nz) {
    return this.hasLastKick && nx * this.lastKickNx + nz * this.lastKickNz > Math.cos(P.wallKick.sameWallAngle * DEG);
  }

  // Is a kickable wall just ahead (Jump pressed a moment too early)?
  wallAhead(a) {
    const K = P.wallKick;
    let dx;
    let dz;
    const sp = this.hSpeed;
    if (sp > 2) {
      dx = this.vx / sp;
      dz = this.vz / sp;
    } else if (a.moveMag > 0.3) {
      dx = a.moveX;
      dz = a.moveZ;
    } else {
      return false;
    }
    const s = this._sweep;
    if (!this.world.sweepCircle(this.x, this.z, P.radius, dx, dz, K.lookAhead, this.y + K.minWallHeight, this.y + this.height, s)) return false;
    return !this.sameWallAsLastKick(s.nx, s.nz);
  }

  // Pushing into a wall whose ledge is just out of mantle reach? Then Jump should
  // take you up (double jump, then mantle), not kick you away from it.
  wantsClimb(a) {
    const K = P.wallKick;
    const M = P.mantle;
    if (a.moveMag < P.moveDeadInput) return false;
    const w = this._wall;
    if (!this.world.nearestWall(this.x, this.z, P.radius + K.reach, this.y + K.minWallHeight, this.y + this.height, w)) return false;
    if (-(a.moveX * w.nx + a.moveZ * w.nz) < K.climbPush) return false;
    const tx = w.px - w.nx * (P.radius + M.inset);
    const tz = w.pz - w.nz * (P.radius + M.inset);
    if (!this.world.groundAt(tx, tz, 0.05, this.y + M.maxHeight + K.climbExtra, this._probe)) return false;
    const top = this._probe.height;
    if (top - this.y <= M.maxHeight) return false; // already in mantle reach
    return !this.world.overlapsColumn(tx, tz, P.radius * 0.9, top + 0.02, top + P.height);
  }

  // ---------- Air ----------

  updateAir(dt, a) {
    if (this.crouching || this.height < P.height) this.tryStand();

    if (this.tryLedge(a) && this.state === PSTATE.MANTLE) {
      this.updateMantle(dt);
      return;
    }
    // (A ledge pop carries on through the air onto the ledge this same step.)

    if (this.tryClimb(a)) {
      this.updateClimb(dt, a);
      return;
    }

    if (this.jumpBuffer <= 0 && this.tryWallRun(a)) {
      this.updateWallRun(dt, a);
      return;
    }

    // Holding the stick forward in the air still builds the sprint.
    if (P.sprint.airCounts && a.moveMag >= P.sprint.minStick && this.hSpeed >= P.runSpeed * P.sprint.minSpeedFraction) {
      this.sprintTime += dt;
      this.updateTopSpeed();
    }

    if (this.jumpBuffer > 0) {
      if (this.coyote > 0) {
        this.groundJump();
      } else if (this.canDoubleJump && this.wantsClimb(a)) {
        this.doubleJump(a);
      } else if (this.tryWallKick()) {
        // kicked
      } else if (!this.kickWaitActive && this.wallAhead(a)) {
        // A wall is just ahead: hold the press briefly so it becomes a kick.
        this.kickWaitActive = true;
        this.kickWait = P.wallKick.waitTime;
        this.jumpBuffer = P.wallKick.waitTime + dt * 2;
      } else if (!this.kickWaitActive || this.kickWait <= 0) {
        this.kickWaitActive = false;
        if (this.canDoubleJump) this.doubleJump(a);
        // Otherwise the press stays buffered for landing.
      }
    }

    if (a.dash.pressed && this.airDashes > 0) {
      this.startDash(a, true);
      this.updateDash(dt, a);
      return;
    }

    this.airMove(dt, a);

    // Gravity, integrated with the average of this step's start and end speeds
    // so jump heights match the numbers (10 m/s up = 1.67 m).
    const vy0 = this.vy;
    let vy1 = vy0 - P.gravity * dt;

    // Wall slide: push the stick into a wall while falling.
    this.wallSliding = false;
    if (vy1 < 0 && this.wallTime < 0.05 && this.wallSlideTime < P.wallSlide.maxTime && a.moveMag > P.moveDeadInput) {
      const push = -(a.moveX * this.wallNx + a.moveZ * this.wallNz);
      if (push >= P.wallSlide.minPush) {
        if (vy1 < -P.wallSlide.maxFallSpeed) vy1 = -P.wallSlide.maxFallSpeed;
        this.wallSlideTime += dt;
        this.wallSliding = true;
        this.yaw = headingOf(-this.wallNx, -this.wallNz);
      }
    }
    if (vy1 < -P.maxFallSpeed) vy1 = -P.maxFallSpeed;

    const mid = (vy0 + vy1) * 0.5;
    this.vy = mid;
    this.move(dt, -Infinity);
    if (this.vy === mid) this.vy = vy1; // unless the ground or a ceiling stopped us
    if (this.hitWallThisStep) this.loseSprint();

    if (!this.wallSliding) {
      const sp = this.hSpeed;
      if (sp > 2) this.yaw = headingOf(this.vx, this.vz);
    }

    if (this.landedThisStep) this.land();
  }

  // Air control. Speed above the cap only decays slowly, so momentum carries.
  airMove(dt, a) {
    const speed = this.hSpeed;
    const cap = P.runSpeed;
    const allowed = speed > cap ? Math.max(cap, speed - P.airOverCapDecay * dt) : cap;
    if (a.moveMag >= P.moveDeadInput && this.kickLock <= 0) {
      this.vx += a.moveX * a.moveMag * P.airAccel * dt;
      this.vz += a.moveZ * a.moveMag * P.airAccel * dt;
    }
    const s2 = this.hSpeed;
    if (s2 > allowed && s2 > 0) {
      this.vx *= allowed / s2;
      this.vz *= allowed / s2;
    }
  }

  land() {
    const impact = this.impactSpeed;
    this.lastLandTime = this.time;
    const gc = this.ground.collider;
    if (gc && gc.bounce) {
      // Awnings and trampolines catch any fall and fire you back up.
      this.bounceOff(gc, impact);
      return;
    }
    this.refreshAirMoves();
    this.kickWaitActive = false;
    this.kickLock = 0;
    this.hasLastKick = false;
    this.wallSlideTime = 0;
    this.wallSliding = false;
    this.jumpCutArmed = false;

    this.lastRunCollider = null;

    const moving = this.hSpeed >= P.roll.autoMinSpeed;
    if (impact > (moving ? P.roll.movingNeededAbove : P.roll.neededAbove)) {
      const R = P.roll;
      const timed = this.rollArmTime <= R.window;
      // Moving fast, you roll out of a big drop by yourself (a timed roll keeps more).
      const speedRoll = !timed && this.hSpeed >= R.autoMinSpeed && impact <= R.autoMaxImpact;
      if (timed || speedRoll) {
        const keep = timed ? R.keepSpeed : R.autoKeepSpeed;
        this.vx *= keep;
        this.vz *= keep;
        this.height = P.slideHeight;
        this.setState(PSTATE.ROLL);
        this.emit(PEVENT.ROLL, timed ? 'timed' : 'speed');
        return;
      }
      if (impact > P.splat.speed) {
        this.splat();
        return;
      }
      this.vx *= P.hardLanding.speedMultiplier;
      this.vz *= P.hardLanding.speedMultiplier;
      this.loseSprint();
      this.setState(PSTATE.STUMBLE);
      this.emit(PEVENT.HARD_LANDING, P.hardLanding.conditionLoss);
      return;
    }

    this.emit(PEVENT.LAND, impact);
    if (this.hSpeed < this.topSpeed * P.sprint.keepOnLandingFraction) this.loseSprint();
    if (this.slideWanted && this.hSpeed >= P.slide.minSpeed && this.jumpBuffer <= 0) {
      this.startSlide();
      return;
    }
    this.setState(PSTATE.GROUND);
  }

  // ---------- Dash ----------

  startDash(a, inAir) {
    let dx = a.moveX;
    let dz = a.moveZ;
    if (a.moveMag < 0.1) {
      dx = Math.sin(this.yaw);
      dz = -Math.cos(this.yaw);
    }
    const speed = this.hSpeed;
    if (speed > 1 && this.sprintTime > 0) {
      const turn = Math.abs(wrapAngle(headingOf(dx, dz) - headingOf(this.vx, this.vz)));
      if (turn > P.skidAngle * DEG) this.loseSprint();
    }
    this.dashDirX = dx;
    this.dashDirZ = dz;
    this.dashEntrySpeed = speed;
    this.dashFromGround = !inAir;
    this.dashHitWall = false;
    if (inAir) this.airDashes--;
    else this.dashCooldown = P.dash.groundCooldown;
    this.jumpCutArmed = false;
    this.wallSliding = false;
    this.yaw = headingOf(dx, dz);
    this.setState(PSTATE.DASH);
    this.emit(PEVENT.DASH);
  }

  updateDash(dt, a) {
    if (this.height < P.height) this.tryStand();

    // Jumping cuts the dash short and keeps its speed.
    if (this.jumpBuffer > 0 && this.stateTime > 0) {
      this.endDash();
      if (this.state === PSTATE.GROUND) this.updateGround(dt, a);
      else this.updateAir(dt, a);
      return;
    }

    this.vx = this.dashDirX * P.dash.speed;
    this.vz = this.dashDirZ * P.dash.speed;
    this.vy = 0;
    this.move(dt, -Infinity);
    if (this.hitWallThisStep) {
      this.dashHitWall = true;
      this.loseSprint();
      this.endDash();
      return;
    }
    if (this.stateTime + dt + 1e-6 >= P.dash.duration) this.endDash();
  }

  endDash() {
    // You leave a dash at 12 m/s minimum, unless a wall stopped you
    // (then you keep whatever speed slid along it).
    if (!this.dashHitWall) {
      const sp = Math.max(P.dash.exitMinSpeed, Math.min(this.dashEntrySpeed, P.slide.maxSpeed));
      this.vx = this.dashDirX * sp;
      this.vz = this.dashDirZ * sp;
    }
    this.vy = 0;
    this.setState(this.grounded ? PSTATE.GROUND : PSTATE.AIR);
  }

  // ---------- Slide ----------

  startSlide() {
    const sp = this.hSpeed;
    this.slideDirX = sp > 0 ? this.vx / sp : Math.sin(this.yaw);
    this.slideDirZ = sp > 0 ? this.vz / sp : -Math.cos(this.yaw);
    this.slideSpeed = sp;
    if (this.slideBoostCooldown <= 0) {
      this.slideSpeed += P.slide.entryBoost;
      this.slideBoostCooldown = P.slide.boostCooldown;
    }
    this.height = P.slideHeight;
    this.crouching = false;
    this.setState(PSTATE.SLIDE);
    this.emit(PEVENT.SLIDE);
  }

  updateSlide(dt, a) {
    const S = P.slide;

    // Slide jump: keeps slide speed plus a little extra.
    if (this.jumpBuffer > 0) {
      const sp = this.slideSpeed + S.jumpBoost;
      this.vx = this.slideDirX * sp;
      this.vz = this.slideDirZ * sp;
      this.tryStand();
      this.slideToggled = false;
      this.groundJump();
      this.emit(PEVENT.SLIDE_JUMP);
      this.updateAir(dt, a);
      return;
    }
    if (a.dash.pressed && this.dashCooldown <= 0) {
      this.slideToggled = false;
      this.vx = this.slideDirX * this.slideSpeed;
      this.vz = this.slideDirZ * this.slideSpeed;
      this.startDash(a, false);
      this.updateDash(dt, a);
      return;
    }

    // Friction on the flat; gravity pulls you faster downhill (and slows you uphill).
    let accel = -S.flatFriction;
    const g = this.ground;
    if (g.collider && (g.slopeX !== 0 || g.slopeZ !== 0)) {
      const m = Math.sqrt(g.slopeX * g.slopeX + g.slopeZ * g.slopeZ);
      const sinT = m / Math.sqrt(1 + m * m);
      const along = -(this.slideDirX * g.slopeX + this.slideDirZ * g.slopeZ) / m;
      accel += P.gravity * sinT * along;
    }
    if (accel > S.maxDownhillAccel) accel = S.maxDownhillAccel;
    this.slideSpeed = clamp(this.slideSpeed + accel * dt, 0, S.maxSpeed);

    // A little steering.
    if (a.moveMag > 0.2) {
      const cur = headingOf(this.slideDirX, this.slideDirZ);
      const diff = wrapAngle(headingOf(a.moveX, a.moveZ) - cur);
      const maxTurn = S.turnRate * DEG * dt;
      const h = cur + clamp(diff, -maxTurn, maxTurn);
      this.slideDirX = Math.sin(h);
      this.slideDirZ = -Math.cos(h);
    }

    this.vx = this.slideDirX * this.slideSpeed;
    this.vz = this.slideDirZ * this.slideSpeed;
    this.vy = 0;
    this.move(dt, -Infinity);
    this.yaw = headingOf(this.slideDirX, this.slideDirZ);

    if (this.hitWallThisStep) {
      // Slide along the wall with whatever speed is left.
      const sp = this.hSpeed;
      this.slideSpeed = sp;
      if (sp > 0.1) {
        this.slideDirX = this.vx / sp;
        this.slideDirZ = this.vz / sp;
      }
      this.loseSprint();
    }

    if (!this.grounded) {
      this.tryStand();
      this.slideToggled = false;
      this.setState(PSTATE.AIR);
      this.coyote = P.jump.coyoteTime;
      return;
    }

    // Ends below 4 m/s or on release, if there's headroom.
    const slow = this.slideSpeed < S.endSpeed;
    if (slow || !this.slideWanted) {
      if (this.tryStand()) {
        this.slideToggled = false;
        this.setState(PSTATE.GROUND);
      } else if (slow) {
        // No room to stand: crouch-walk out.
        this.crouching = true;
        this.slideToggled = false;
        this.setState(PSTATE.GROUND);
      }
    }
  }

  // ---------- Vault ----------

  tryVault(a) {
    const V = P.vault;
    const speed = this.hSpeed;
    if (speed < V.minSpeed || a.moveMag < 0.3) return false;
    const dirX = this.vx / speed;
    const dirZ = this.vz / speed;
    if (a.moveX * dirX + a.moveZ * dirZ < V.minFacing) return false;

    const dist = V.lookAhead + speed * V.lookAheadPerSpeed;
    const s = this._sweep;
    if (!this.world.sweepCircle(this.x, this.z, P.radius, dirX, dirZ, dist, this.y + P.stepHeight, this.y + this.height, s)) return false;
    if (s.nx * dirX + s.nz * dirZ > -V.minFacing) return false; // must be head-on

    const c = s.collider;
    if (c.bounce) return false; // run onto trampolines, don't hop over them
    const hx = this.x + dirX * s.dist;
    const hz = this.z + dirZ * s.dist;
    const top = topAt(c, clamp(hx, c.minX, c.maxX), clamp(hz, c.minZ, c.maxZ));
    const rel = top - this.y;
    if (rel < V.minHeight || rel > V.maxHeight) return false;

    // Room over the top: nothing stacked on it along our path.
    const reach = s.dist + P.radius * 2;
    for (let i = 1; i <= 3; i++) {
      const t = (reach * i) / 3;
      if (this.world.overlapsColumn(this.x + dirX * t, this.z + dirZ * t, P.radius * 0.8, top + 0.02, top + V.headroom)) return false;
    }

    // Where we'd come down: the ground just past the hop.
    const farX = this.x + dirX * speed * V.time;
    const farZ = this.z + dirZ * speed * V.time;
    this.world.groundAt(farX, farZ, 0.05, top + 0.01, this._probe);
    this.vaultFarY = this._probe.found ? this._probe.height : this.y;
    // A drop behind it (a roof edge, a railing): hop over and fly on.
    this.vaultDrop = !this._probe.found || this.vaultFarY < this.y - V.dropAbove;

    this.moveFromY = this.y;
    this.vaultTop = top;
    this.moveDirX = dirX;
    this.moveDirZ = dirZ;
    this.moveSpeed = speed;
    this.jumpQueued = false;
    this.setState(PSTATE.VAULT);
    this.emit(PEVENT.VAULT);
    return true;
  }

  updateVault(dt) {
    const V = P.vault;
    const t = clamp((this.stateTime + dt + 1e-6) / V.time, 0, 1);
    const peak = this.vaultTop + V.clearance;
    // Hop up to just over the top, then drop towards the ground on the far side.
    // (While still over the obstacle, the ground check keeps you on its top.)
    let targetY;
    if (t < 0.4) targetY = lerp(this.moveFromY, peak, easeOut(t / 0.4));
    else {
      const k = (t - 0.4) / 0.6;
      targetY = lerp(peak, this.vaultFarY, k * k);
    }
    this.vx = this.moveDirX * this.moveSpeed;
    this.vz = this.moveDirZ * this.moveSpeed;
    this.vy = (targetY - this.y) / dt;
    this.move(dt, peak - 0.01);
    this.yaw = headingOf(this.moveDirX, this.moveDirZ);
    if (this.vaultDrop && t >= 0.4) {
      // Over the top with a drop beyond: leave it at full speed with a little hop.
      this.vy = V.edgeHop;
      this.grounded = false;
      this.coyote = P.jump.coyoteTime;
      this.setState(PSTATE.AIR);
      this.releaseQueuedJump();
      return;
    }
    if (t >= 1) {
      this.vy = this.grounded ? 0 : -2;
      if (this.grounded) this.setState(PSTATE.GROUND);
      else this.setState(PSTATE.AIR);
      this.releaseQueuedJump();
    }
  }

  // ---------- Mantle ----------

  // Grabs a ledge in front while airborne and moving into it. Tall ledges
  // (mantle.minHeight to maxHeight above the feet) get the 0.35 s mantle; lower
  // lips pop you straight up onto them. Either way you keep your speed.
  tryLedge(a) {
    const M = P.mantle;
    const w = this._wall;
    if (!this.world.nearestWall(this.x, this.z, P.radius + M.reach, this.y + P.airStepHeight, this.y + this.height, w)) return false;
    const nx = w.nx;
    const nz = w.nz;
    const push = a.moveMag >= P.moveDeadInput ? -(a.moveX * nx + a.moveZ * nz) : 0;
    const into = -(this.vx * nx + this.vz * nz);
    const recent = this.wallImpactTime < M.recentImpact && into > -1;
    if (push < M.minPush && into < 1 && !recent) return false;

    const tx = w.px - nx * (P.radius + M.inset);
    const tz = w.pz - nz * (P.radius + M.inset);
    if (!this.world.groundAt(tx, tz, 0.05, this.y + M.maxHeight + 0.01, this._probe)) return false;
    const top = this._probe.height;
    const rel = top - this.y;
    if (rel <= P.airStepHeight || rel > M.maxHeight) return false;
    if (this.world.overlapsColumn(tx, tz, P.radius * 0.9, top + 0.02, top + P.height)) return false;

    // Leave at the speed you hit the wall with.
    const approach = this.wallImpactTime < M.recentImpact ? Math.max(this.approachSpeed, this.hSpeed) : this.hSpeed;

    if (rel < M.minHeight) return this.ledgePop(nx, nz, top, rel, approach);

    this.mantleTime = M.time;
    this.moveFromX = this.x;
    this.moveFromY = this.y;
    this.moveFromZ = this.z;
    this.moveToX = tx;
    this.moveToY = top;
    this.moveToZ = tz;
    this.moveDirX = -nx;
    this.moveDirZ = -nz;
    this.moveSpeed = clamp(approach, M.exitMinSpeed, P.sprint.topSpeed);
    this.vx = this.vy = this.vz = 0;
    this.yaw = headingOf(-nx, -nz);
    this.wallSliding = false;
    this.jumpBuffer = 0;
    this.jumpCutArmed = false;
    this.jumpQueued = false;
    this.kickWaitActive = false;
    this.setState(PSTATE.MANTLE);
    this.emit(PEVENT.MANTLE);
    return true;
  }

  // Low lip: lift the feet onto it at once (the rig and camera smooth it out)
  // and keep moving onto the ledge.
  ledgePop(nx, nz, top, rel, approach) {
    if (this.world.overlapsColumn(this.x, this.z, P.radius * 0.9, top + 0.02, top + this.height)) return false;
    this.stepVisual -= rel;
    this.y = top + 0.01;
    const speed = clamp(approach, P.ledgePop.minSpeed, P.sprint.topSpeed);
    const tx = -nz;
    const tz = nx;
    const along = this.vx * tx + this.vz * tz;
    this.vx = -nx * speed + tx * along;
    this.vz = -nz * speed + tz * along;
    if (this.vy < 0) this.vy = 0;
    this.wallSliding = false;
    this.wallImpactTime = 99;
    this.kickWaitActive = false;
    this.yaw = headingOf(this.vx, this.vz);
    this.emit(PEVENT.LEDGE_POP, rel);
    return true;
  }

  updateMantle(dt) {
    const M = P.mantle;
    const t = clamp((this.stateTime + dt + 1e-6) / this.mantleTime, 0, 1);
    const rf = M.riseFraction;
    // Pull up first, then over the edge.
    const midX = lerp(this.moveFromX, this.moveToX, 0.15);
    const midZ = lerp(this.moveFromZ, this.moveToZ, 0.15);
    if (t < rf) {
      const k = easeOut(t / rf);
      this.y = lerp(this.moveFromY, this.moveToY + 0.02, k);
      this.x = lerp(this.moveFromX, midX, k);
      this.z = lerp(this.moveFromZ, midZ, k);
    } else {
      const k = easeInOut((t - rf) / (1 - rf));
      this.y = this.moveToY + 0.02;
      this.x = lerp(midX, this.moveToX, k);
      this.z = lerp(midZ, this.moveToZ, k);
    }
    if (t >= 1) {
      this.x = this.moveToX;
      this.y = this.moveToY;
      this.z = this.moveToZ;
      this.vx = this.moveDirX * this.moveSpeed;
      this.vz = this.moveDirZ * this.moveSpeed;
      this.vy = 0;
      this.grounded = true;
      this.refreshAirMoves();
      this.hasLastKick = false;
      this.wallSlideTime = 0;
      this.setState(PSTATE.GROUND);
      this.releaseQueuedJump();
    }
  }

  // A Jump pressed during a mantle or vault fires as soon as it ends.
  releaseQueuedJump() {
    if (!this.jumpQueued) return;
    this.jumpQueued = false;
    this.jumpBuffer = P.jump.bufferTime;
  }

  // ---------- Roll, stumble, splat ----------

  updateRoll(dt, a) {
    if (this.jumpBuffer > 0 && this.stateTime > P.roll.time * 0.4) {
      this.tryStand();
      this.groundJump();
      this.updateAir(dt, a);
      return;
    }
    // Keep rolling at the kept speed, steering gently.
    const sp = this.hSpeed;
    if (sp > 0.1 && a.moveMag > 0.2) {
      const cur = headingOf(this.vx, this.vz);
      const diff = wrapAngle(headingOf(a.moveX, a.moveZ) - cur);
      const maxTurn = P.slide.turnRate * DEG * dt;
      const h = cur + clamp(diff, -maxTurn, maxTurn);
      this.vx = Math.sin(h) * sp;
      this.vz = -Math.cos(h) * sp;
    }
    this.vy = 0;
    this.move(dt, -Infinity);
    if (sp > 0.5) this.yaw = headingOf(this.vx, this.vz);
    if (!this.grounded) {
      this.tryStand();
      this.setState(PSTATE.AIR);
      return;
    }
    if (this.stateTime + dt + 1e-6 >= P.roll.time) {
      if (this.slideWanted && this.hSpeed >= P.slide.minSpeed) {
        this.startSlide();
        return;
      }
      if (!this.tryStand()) this.crouching = true;
      this.setState(PSTATE.GROUND);
    }
  }

  updateStumble(dt) {
    const sp = this.hSpeed;
    if (sp > 0) {
      const ns = Math.max(0, sp - P.groundBrake * dt);
      this.vx *= ns / sp;
      this.vz *= ns / sp;
    }
    this.vy = 0;
    this.move(dt, -Infinity);
    if (!this.grounded) {
      this.setState(PSTATE.AIR);
      return;
    }
    if (this.stateTime + dt + 1e-6 >= P.hardLanding.stumbleTime) this.setState(PSTATE.GROUND);
  }

  splat() {
    this.vx = this.vy = this.vz = 0;
    this.loseSprint();
    this.setState(PSTATE.SPLAT);
    this.emit(PEVENT.SPLAT, P.splat.conditionLoss);
  }

  updateSplat() {
    if (this.stateTime >= P.splat.respawnDelay) this.respawnAtSafeGround();
  }

  // ---------- Bounce pads: awnings and trampolines ----------

  // Launched straight up by a bouncy collider (keeps your run speed).
  bounceOff(c, impact) {
    const B = c.bounce;
    this.vy = B.speed;
    this.grounded = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpCutArmed = false;
    this.kickWaitActive = false;
    this.hasLastKick = false;
    this.wallSlideTime = 0;
    this.wallSliding = false;
    this.y += 0.02;
    this.refreshAirMoves();
    if (this.height < P.height) {
      this.height = P.height;
      this.crouching = false;
    }
    this.setState(PSTATE.AIR);
    if (B.onBounce) B.onBounce(Math.max(impact, this.hSpeed * 0.3));
    this.emit(PEVENT.BOUNCE_PAD, B.speed);
  }

  // ---------- Wall run ----------

  // Jumped along a wall fast enough: start running on it.
  tryWallRun(a) {
    const WR = P.wallRun;
    if (!this.canWallRun || this.kickLock > 0 || this.vy < WR.minEntryFall) return false;
    const speed = this.hSpeed;
    if (speed < WR.minSpeed) return false;
    const w = this._wall;
    if (!this.world.nearestWall(this.x, this.z, P.radius + WR.reach, this.y + 0.3, this.y + this.height - 0.1, w)) return false;
    const nx = w.nx;
    const nz = w.nz;
    if (Math.abs(nx) < 0.97 && Math.abs(nz) < 0.97) return false;   // a corner, not a face
    if (w.collider === this.lastRunCollider) return false;
    if (topAt(w.collider, w.px, w.pz) < this.y + WR.minWallAbove) return false;
    // Travelling along it (not into it, not away from it).
    const tx = -nz;
    const tz = nx;
    const along = this.vx * tx + this.vz * tz;
    const into = -(this.vx * nx + this.vz * nz);
    if (Math.abs(along) < WR.minSpeed || into < -1) return false;
    if (Math.atan2(Math.max(0, into), Math.abs(along)) > WR.maxAngle * DEG) return false;
    // The stick mustn't be pulling away from it.
    if (a.moveMag > 0.3 && a.moveX * nx + a.moveZ * nz > WR.pullAway) return false;
    const dir = along >= 0 ? 1 : -1;
    this.wallRunDirX = tx * dir;
    this.wallRunDirZ = tz * dir;
    this.wallRunNx = nx;
    this.wallRunNz = nz;
    this.wallRunSpeed = speed;
    this.wallRunTime = 0;
    this.lastRunCollider = w.collider;
    // Which side is it on? Your left is (-cos yaw, -sin yaw) for the way you run.
    const yaw = headingOf(this.wallRunDirX, this.wallRunDirZ);
    const lx = -Math.cos(yaw);
    const lz = -Math.sin(yaw);
    this.wallRunSide = -(nx * lx + nz * lz) > 0 ? 1 : -1;
    this.vy = clamp(this.vy, WR.entryUpMin, WR.entryUpMax);
    this.wallSliding = false;
    this.kickWaitActive = false;
    this.jumpCutArmed = false;
    this.yaw = yaw;
    this.setState(PSTATE.WALL_RUN);
    this.emit(PEVENT.WALL_RUN, this.wallRunSide);
    return true;
  }

  updateWallRun(dt, a) {
    const WR = P.wallRun;
    const nx = this.wallRunNx;
    const nz = this.wallRunNz;
    const tx = this.wallRunDirX;
    const tz = this.wallRunDirZ;
    this.wallRunTime += dt;

    // Jump: off the wall, keeping your speed along it. Double jump and air dash come back.
    if (this.jumpBuffer > 0) {
      const along = this.wallRunSpeed * WR.jumpKeepAlong;
      this.vx = nx * WR.jumpAway + tx * along;
      this.vz = nz * WR.jumpAway + tz * along;
      this.vy = WR.jumpUp;
      this.refreshAirMoves();
      this.hasLastKick = true;
      this.lastKickNx = nx;
      this.lastKickNz = nz;
      this.jumpBuffer = 0;
      this.jumpCutArmed = false;
      this.coyote = 0;
      this.kickLock = WR.jumpLock;
      this.wallTime = 99;
      this.yaw = headingOf(this.vx, this.vz);
      this.setState(PSTATE.AIR);
      this.emit(PEVENT.WALL_RUN_JUMP);
      return;
    }
    if (a.slide.pressed || (a.moveMag > 0.3 && a.moveX * nx + a.moveZ * nz > WR.pullAway)) {
      this.endWallRun('drop', 1);
      return;
    }
    if (a.dash.pressed && this.airDashes > 0) {
      this.endWallRun('dash', 0);
      this.startDash(a, true);
      this.updateDash(dt, a);
      return;
    }

    // Still a wall beside you? (Checked before moving; you're pulled in to it at first.)
    const w = this.world;
    const wall = this._wall;
    const near = w.nearestWall(this.x, this.z, P.radius + WR.reach + 0.2, this.y + 0.3, this.y + this.height - 0.1, wall) &&
      wall.nx * nx + wall.nz * nz > 0.9 && topAt(wall.collider, wall.px, wall.pz) >= this.y + 0.9;
    if (!near) {
      this.endWallRun('edge', 0);
      return;
    }
    if (wall.collider !== this.lastRunCollider) this.lastRunCollider = wall.collider;
    const gap = Math.max(0, wall.dist - P.radius);
    const inSpeed = clamp(gap / 0.08, WR.stick, 14);

    // 20% gravity, at your speed along the wall, pressed into it.
    const vy0 = this.vy;
    let vy1 = vy0 - P.gravity * WR.gravityScale * dt;
    if (vy1 < -WR.maxFall) vy1 = -WR.maxFall;
    const mid = (vy0 + vy1) * 0.5;
    this.vy = mid;
    this.vx = tx * this.wallRunSpeed - nx * inSpeed;
    this.vz = tz * this.wallRunSpeed - nz * inSpeed;
    this.move(dt, -Infinity);
    if (this.vy === mid) this.vy = vy1;
    this.yaw = headingOf(tx, tz);

    if (this.landedThisStep || this.grounded) {
      this.vx = tx * this.wallRunSpeed;
      this.vz = tz * this.wallRunSpeed;
      this.emit(PEVENT.WALL_RUN_END, 'land');
      this.setState(PSTATE.AIR);
      this.land();
      return;
    }
    // Ran into something ahead (a corner)?
    for (let i = 0; i < w.contactCount; i++) {
      const c = w.contacts[i];
      if (c.nx * tx + c.nz * tz < -0.5) {
        this.endWallRun('blocked', 0);
        return;
      }
    }
    if (this.wallRunTime >= WR.time) this.endWallRun('time', 1);
  }

  // Leaves a wall run into the air, keeping your speed (push: m/s out from the wall).
  endWallRun(how, push) {
    this.vx = this.wallRunDirX * this.wallRunSpeed + this.wallRunNx * push;
    this.vz = this.wallRunDirZ * this.wallRunSpeed + this.wallRunNz * push;
    this.setState(PSTATE.AIR);
    this.emit(PEVENT.WALL_RUN_END, how);
  }

  // ---------- Climbing: ladders and drainpipes ----------

  // The climbable you could grab right now (close, in front of it, pushing into it).
  findClimbable(a) {
    const CL = P.climb;
    if (a.moveMag < CL.grabMinStick) return null;
    const list = this.world.climbables;
    const reach = P.radius + CL.reach;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c === this.climbIgnore && this.climbCooldown > 0) continue;
      const dx = this.x - c.x;
      const dz = this.z - c.z;
      if (dx > 3 || dx < -3 || dz > 3 || dz < -3) continue;
      const out = dx * c.nx + dz * c.nz;              // in front of the wall
      if (out < -0.05 || out > reach) continue;
      const along = dx * -c.nz + dz * c.nx;           // sideways along it
      if (along > c.halfWidth + CL.sideReach || along < -c.halfWidth - CL.sideReach) continue;
      if (this.y < c.minY + CL.minAboveBottom || this.y > c.maxY) continue;
      const push = -(a.moveX * c.nx + a.moveZ * c.nz);
      if (push < CL.grabPush) continue;
      return c;
    }
    return null;
  }

  tryClimb(a) {
    const c = this.findClimbable(a);
    if (!c) return false;
    this.climb = c;
    this.climbSpeed = 0;
    this.vx = this.vz = 0;
    this.vy = 0;
    this.grounded = false;
    this.wallSliding = false;
    this.jumpBuffer = 0;
    this.jumpCutArmed = false;
    this.kickWaitActive = false;
    this.refreshAirMoves();
    this.loseSprint();
    if (this.height < P.height) {
      this.height = P.height;
      this.crouching = false;
    }
    if (this.y < c.minY) this.y = c.minY;
    this.yaw = headingOf(-c.nx, -c.nz);
    this.setState(PSTATE.CLIMB);
    this.emit(PEVENT.CLIMB, c.kind);
    return true;
  }

  // Stick into the wall climbs up, away from it climbs down, nothing hangs still.
  // Jump kicks off, Slide lets go, and at the top you pull up onto the ledge.
  updateClimb(dt, a) {
    const CL = P.climb;
    const c = this.climb;
    if (!c) {
      this.setState(PSTATE.AIR);
      return;
    }
    // Jump off: away from the wall (or where the stick points, if it points away).
    if (this.jumpBuffer > 0) {
      let dx = c.nx;
      let dz = c.nz;
      if (a.moveMag > 0.3 && a.moveX * c.nx + a.moveZ * c.nz > 0.2) {
        dx = a.moveX;
        dz = a.moveZ;
      }
      this.leaveClimb('jump');
      this.vx = dx * CL.jumpOffSpeed;
      this.vz = dz * CL.jumpOffSpeed;
      this.vy = CL.jumpOffUp;
      this.jumpBuffer = 0;
      this.jumpTime = this.time;
      this.jumpCutArmed = true;
      this.jumpCutPending = !this.jumpHeld;
      this.yaw = headingOf(dx, dz);
      this.emit(PEVENT.JUMP);
      return;
    }
    if (a.slide.pressed) {
      this.leaveClimb('drop');
      this.vx = c.nx * CL.dropPush;
      this.vz = c.nz * CL.dropPush;
      return;
    }

    let input = 0;
    if (a.moveMag >= P.moveDeadInput) input = -(a.moveX * c.nx + a.moveZ * c.nz) * a.moveMag;
    let v = 0;
    if (input > CL.deadInput) v = c.speed * Math.min(1, (input - CL.deadInput) / (CL.fullInput - CL.deadInput));
    else if (input < -CL.deadInput) v = -c.speed * Math.min(1, (-input - CL.deadInput) / (CL.fullInput - CL.deadInput));
    this.climbSpeed = v;
    this.y += v * dt;
    this.climbDist += Math.abs(v) * dt;
    this.vx = this.vz = 0;
    this.vy = v;

    // Stay on the ladder's line.
    const off = P.radius + CL.gap;
    const tx = -c.nz;
    const tz = c.nx;
    let along = (this.x - c.x) * tx + (this.z - c.z) * tz;
    along = clamp(along, -c.halfWidth * 0.5, c.halfWidth * 0.5) * 0.9;
    this.x = c.x + c.nx * off + tx * along;
    this.z = c.z + c.nz * off + tz * along;
    this.yaw = headingOf(-c.nx, -c.nz);

    // At the top: pull up onto the ledge, or stop where the hands reach.
    if (c.topY !== null && v > 0 && this.y >= c.topY - CL.exitBelowTop && this.climbOut(c)) return;
    if (this.y > c.maxY) {
      this.y = c.maxY;
      this.vy = 0;
    }
    // At the bottom: step off onto the ground.
    if (v <= 0) {
      const g = this.ground;
      if (this.world.groundAt(this.x, this.z, P.supportRadius, this.y + 0.05, g) && this.y <= g.height + 0.02) {
        this.y = g.height;
        this.leaveClimb('bottom');
        this.grounded = true;
        this.vy = 0;
        this.setState(PSTATE.GROUND);
      }
    }
  }

  // Pulls up off the top of a climb onto the ledge (as a mantle). Tries a few spots past
  // the edge (a parapet or a roof corner can be in the way). False if there's no room.
  climbOut(c) {
    const CL = P.climb;
    const M = P.mantle;
    const sx = -c.nz;
    const sz = c.nx;
    let tx = 0;
    let tz = 0;
    let top = 0;
    let found = false;
    for (let i = 0; i < CLIMB_EXITS.length && !found; i++) {
      const d = P.radius + CL.exitInset + CLIMB_EXITS[i][0];
      const side = CLIMB_EXITS[i][1];
      tx = c.x - c.nx * d + sx * side;
      tz = c.z - c.nz * d + sz * side;
      if (!this.world.groundAt(tx, tz, 0.05, c.topY + 0.6, this._probe)) continue;
      top = this._probe.height;
      if (top < c.topY - 1.5) continue;
      if (this.world.overlapsColumn(tx, tz, P.radius * 0.9, top + 0.02, top + P.height)) continue;
      found = true;
    }
    if (!found) return false;
    this.leaveClimb('top');
    this.mantleTime = M.time;
    this.moveFromX = this.x;
    this.moveFromY = this.y;
    this.moveFromZ = this.z;
    this.moveToX = tx;
    this.moveToY = top;
    this.moveToZ = tz;
    this.moveDirX = -c.nx;
    this.moveDirZ = -c.nz;
    this.moveSpeed = M.exitMinSpeed;
    this.vx = this.vy = this.vz = 0;
    this.yaw = headingOf(-c.nx, -c.nz);
    this.jumpQueued = false;
    this.setState(PSTATE.MANTLE);
    this.emit(PEVENT.MANTLE);
    return true;
  }

  leaveClimb(how) {
    this.climbIgnore = this.climb;
    this.climbCooldown = P.climb.regrabDelay;
    this.climb = null;
    this.climbSpeed = 0;
    this.grounded = false;
    this.coyote = 0;
    this.setState(PSTATE.AIR);
    this.emit(PEVENT.CLIMB_END, how);
  }

  // ---------- Water ----------

  enterWater(w) {
    // Respawn on the nearest bank.
    let best = Infinity;
    this.respawnX = this.safeX;
    this.respawnY = this.safeY;
    this.respawnZ = this.safeZ;
    this.respawnYaw = this.safeYaw;
    for (let i = 0; i < w.respawns.length; i++) {
      const r = w.respawns[i];
      const d = (r.x - this.x) * (r.x - this.x) + (r.z - this.z) * (r.z - this.z);
      if (d < best) {
        best = d;
        this.respawnX = r.x;
        this.respawnY = r.y;
        this.respawnZ = r.z;
        this.respawnYaw = r.yaw;
      }
    }
    this.waterVolume = w;
    this.vx *= 0.3;
    this.vz *= 0.3;
    this.vy = Math.max(this.vy, -3);
    this.loseSprint();
    this.height = P.height;
    this.crouching = false;
    this.setState(PSTATE.WATER);
    this.emit(PEVENT.WATER, P.water.heatLoss);
  }

  updateWater(dt) {
    const W = P.water;
    const w = this.waterVolume;
    const k = Math.exp(-W.drag * dt);
    this.vx *= k;
    this.vz *= k;
    this.vy = lerp(this.vy, -W.sinkSpeed, 1 - k);
    this.x = clamp(this.x + this.vx * dt, w.minX + P.radius, w.maxX - P.radius);
    this.z = clamp(this.z + this.vz * dt, w.minZ + P.radius, w.maxZ - P.radius);
    this.y = Math.max(w.bottomY, this.y + this.vy * dt);
    if (this.stateTime >= W.respawnDelay) this.spawn(this.respawnX, this.respawnY, this.respawnZ, this.respawnYaw);
  }

  // ---------- Bookkeeping ----------

  trackSafeGround(dt) {
    this.safeTimer += dt;
    if (this.safeTimer < P.safeGround.interval) return;
    this.safeTimer = 0;
    if (this.state !== PSTATE.GROUND || !this.grounded) return;
    if (this.world.distanceToWater(this.x, this.z) < P.safeGround.waterMargin) return;
    // Only spots where the centre is properly supported.
    const p = this._probe;
    if (!this.world.groundAt(this.x, this.z, 0.05, this.y + 0.05, p) || Math.abs(p.height - this.y) > 0.05) return;
    this.safeX = this.x;
    this.safeY = this.y;
    this.safeZ = this.z;
    this.safeYaw = this.yaw;
  }

  // Lights the ring around Slide when this landing will need a roll.
  updateRollWarning() {
    this.rollWarning = false;
    if (this.state !== PSTATE.AIR) return;
    const p = this._probe;
    if (!this.world.groundAt(this.x, this.z, 0.05, this.y + 0.01, p)) return;
    const h = this.y - p.height;
    if (h <= 0) return;
    const g = P.gravity;
    const v2 = this.vy * this.vy + 2 * g * h;
    const impact = Math.min(Math.sqrt(v2), P.maxFallSpeed);
    const R = P.roll;
    // Moving fast, small drops are fine and big ones roll by themselves: the ring only
    // lights when a timed roll would actually save you.
    const moving = this.hSpeed >= R.autoMinSpeed;
    if (impact <= (moving ? Math.max(R.movingNeededAbove, R.autoMaxImpact) : R.neededAbove)) return;
    const tImpact = (this.vy + Math.sqrt(v2)) / g;
    this.rollWarning = tImpact <= P.roll.ringLeadTime;
  }

  // ---------- Collision ----------

  // Moves by the current velocity in substeps of at most P.substep metres,
  // resolving walls, ceilings and the ground. stepOverride raises how tall an
  // obstacle can be and still be stepped over (used while vaulting).
  move(dt, stepOverride) {
    const w = this.world;
    const travel = Math.max(Math.abs(this.vx), Math.abs(this.vy), Math.abs(this.vz)) * dt;
    const n = Math.max(1, Math.ceil(travel / P.substep));
    const sdt = dt / n;
    const r = P.radius;
    let hitSpeed = 0;

    for (let i = 0; i < n; i++) {
      const prevFeet = this.y;
      const stepAllow = this.grounded ? P.stepHeight : P.airStepHeight;
      const preVx = this.vx;
      const preVz = this.vz;
      const preSpeed = Math.sqrt(preVx * preVx + preVz * preVz);

      // Horizontal.
      this.x += this.vx * sdt;
      this.z += this.vz * sdt;
      const stepY = Math.max(this.y + stepAllow, stepOverride);
      const k = w.resolveCircle(this, r, stepY, this.y + this.height);
      for (let j = 0; j < k; j++) {
        const c = w.contacts[j];
        const dot = this.vx * c.nx + this.vz * c.nz;
        if (dot < 0) {
          if (preSpeed > 1 && -dot / preSpeed > P.sprint.wallHitDot) this.hitWallThisStep = true;
          if (-dot > 1) {
            this.wallImpactTime = 0;
            this.approachSpeed = preSpeed;
          }
          if (-dot > hitSpeed) hitSpeed = -dot;
          this.vx -= dot * c.nx;
          this.vz -= dot * c.nz;
        }
        this.wallNx = c.nx;
        this.wallNz = c.nz;
        this.wallTime = 0;
      }

      // Vertical.
      this.y += this.vy * sdt;

      const ceil = w.ceilingAt(this.x, this.z, r * 0.9, prevFeet + this.height - 0.05);
      if (this.y + this.height > ceil) {
        this.y = ceil - this.height;
        if (this.vy > 0) this.vy = 0;
      }

      const maxTop = Math.max(Math.max(prevFeet, this.y) + stepAllow, stepOverride);
      const g = this.ground;
      if (w.groundAt(this.x, this.z, P.supportRadius, maxTop, g)) {
        const gh = g.height;
        if (this.y <= gh + 1e-4) {
          if (this.vy <= 0) {
            if (!this.grounded) {
              this.landedThisStep = true;
              this.impactSpeed = -this.vy;
            } else if (gh - this.y > 0.05 && g.collider.kind === BOX) {
              this.stepVisual -= gh - this.y; // smooth step-ups on screen
            }
            this.y = gh;
            this.vy = 0;
            this.grounded = true;
          } else {
            this.y = gh; // rising through a lip: lift onto it
          }
        } else if (this.grounded && this.vy <= 0 && this.y - gh <= P.groundSnap + preSpeed * sdt * 0.75) {
          this.y = gh; // stick to slopes and steps going down
          this.vy = 0;
        } else {
          this.grounded = false;
        }
      } else {
        this.grounded = false;
      }
    }

    this.wallHitSpeed = hitSpeed;
    if (hitSpeed >= P.wallHitEventSpeed) this.emit(PEVENT.WALL_HIT, hitSpeed);
  }
}

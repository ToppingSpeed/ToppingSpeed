// Topping Speed: every tunable number lives here.
// Units are metres and seconds; Y is up; north is -Z. Colours are hex. Angles are degrees.

export const CONFIG = {
  VERSION: '0.5.0 (Phase 5)',

  // Fixed-step game loop.
  LOOP: {
    physicsHz: 60,           // physics steps per second
    maxStepsPerFrame: 5,     // stops a slow frame turning into a death spiral
    maxFrameTime: 0.25,      // s; longer gaps (tab hidden, hitch) are clamped
    renderCapFps: 60,        // never draw faster than this, even on 120 Hz iPads
    capToleranceMs: 3,       // early-frame allowance so 60 Hz screens never skip
  },

  // Renderer.
  RENDER: {
    antialias: true,
    maxPixelRatio: 1.5,      // pixel ratio = min(devicePixelRatio, this)
    renderScale: 1.0,        // 0.5 to 1.0; set from Settings in Phase 8
    defaultQuality: 'medium',
    maxTextureSize: 2048,
    fov: 70,                 // starting FOV; the camera controller takes over
    near: 0.1,
    far: 1400,
    clearColour: 0x6a4c93,
  },

  // Quality presets (Low / Medium / High).
  QUALITY: {
    low:    { pixelRatio: 1.0, shadowMapSize: 0 },
    medium: { pixelRatio: 1.5, shadowMapSize: 1024 },
    high:   { pixelRatio: 1.5, shadowMapSize: 2048 },
  },

  // Art palette from SPEC.md.
  COLOURS: {
    tomato: 0xe63946,
    cheese: 0xffc93c,
    basil: 0x2a9d8f,
    crust: 0xe9c46a,
    brick: 0xb5523b,
    concrete: 0x9aa5b1,
    glass: 0x6ec6ff,
    skyHorizon: 0xff9f68,
    skyTop: 0x6a4c93,
    outline: 0x1a1423,
  },

  // Sunset sky dome.
  SKY: {
    radius: 1000,            // m; must stay inside RENDER.far
    topColour: 0x6a4c93,
    horizonColour: 0xff9f68,
    belowColour: 0x3b2f52,   // seen only if the camera dips under the horizon
    sunColour: 0xffe3a3,
    sunAzimuthDeg: 270,      // 0 = north (-Z), 90 = east (+X), 270 = west (-X)
    sunElevationDeg: 12,     // low golden-hour sun
    sunDiscSize: 0.9994,     // cosine of the disc's angular radius
    sunGlowStrength: 0.55,
    sunGlowPower: 9,
    gradientExponent: 0.6,   // < 1 keeps the warm band low and wide
  },

  // Lights.
  LIGHT: {
    sunColour: 0xffd2a1,
    sunIntensity: 2.4,
    sunDistance: 80,         // m from the focus point
    shadowExtent: 34,        // m half-width of the shadow camera box
    shadowBias: -0.0005,
    shadowNormalBias: 0.02,
    hemiSkyColour: 0xb79ad8,
    hemiGroundColour: 0x8a5a44,
    hemiIntensity: 1.6,
  },

  FOG: {
    colour: 0xff9f68,        // matches the sky horizon so the ground fades into it
    near: 70,                // Phase 3: pushed out for the city's longer views
    far: 360,
  },

  // Measuring grid drawn on the ground and on playground blocks.
  GROUND: {
    size: 1000,              // m square
    colour: 0x4a3d63,
    minorSpacing: 1,         // m
    majorSpacing: 10,        // m
    minorColour: 0x6b5a8a,
    majorColour: 0xffc93c,
    minorLineWidthPx: 1.0,
    majorLineWidthPx: 1.6,
    axisXColour: 0xe63946,   // line along X (z = 0)
    axisZColour: 0x2a9d8f,   // line along Z (x = 0)
    minorFadeStart: 0.12,    // minor lines fade once cells get this small on screen
    minorFadeEnd: 0.35,
  },
  BLOCK_GRID: {
    minorSpacing: 1,         // m: one line per metre, so heights can be counted
    majorSpacing: 5,
    minorStrength: 0.18,
    majorStrength: 0.35,
    lineColour: 0x1a1423,
  },

  // Toon shading.
  TOON: {
    gradientSteps: [0.45, 0.75, 1.0], // 3-step gradient map
    outlineThickness: 0.025,         // m, inverted hull on character parts
  },

  // Collision world.
  COLLISION: {
    cellSize: 4,             // m, spatial grid cell
    largeColliderCells: 400, // colliders covering more cells than this are always tested
    maxQueryResults: 1024,
    maxContacts: 8,
    resolveIterations: 2,
  },

  // Player movement (SPEC.md "Player character and movement").
  PLAYER: {
    height: 1.8,
    slideHeight: 0.9,
    radius: 0.4,
    supportRadius: 0.32,     // footprint used for standing on edges
    substep: 0.2,            // m; longest move per collision pass, so nothing tunnels

    gravity: 30,
    maxFallSpeed: 45,
    groundAccel: 50,
    groundBrake: 40,         // with no input
    groundOverSpeedDecay: 12,// extra speed (from dashes, slides, landings) bleeds off this fast with the stick held
    airAccel: 18,
    airOverCapDecay: 2,      // in the air, speed above the cap only decays this much per second
    moveDeadInput: 0.05,

    runSpeed: 9,
    turnRateLowSpeed: 720,   // deg/s when nearly stopped
    turnRateRun: 360,        // deg/s at runSpeed
    turnRateSprint: 220,     // deg/s at sprint top speed
    snapTurnBelowSpeed: 1.5, // m/s; below this the direction follows the stick instantly
    skidAngle: 100,          // a turn sharper than this skids (and loses the sprint)
    skidBrake: 90,           // m/s² while skidding
    facingTurnRate: 14,      // how fast the body turns to face the stick when standing still (1/s)

    sprint: {
      delay: 0.5,            // s of unbroken running (SPEC.md: 1.2; shortened for rooftop runs)
      topSpeed: 15,
      rampTime: 1.2,         // s from 9 to 15 m/s (SPEC.md: 2)
      airCounts: true,       // time in the air with the stick pushed counts as running
      animeRunSpeed: 13,     // lean-forward, arms-back run above this
      minStick: 0.95,        // "keep the stick pushed"
      minSpeedFraction: 0.85,// of runSpeed, to count as running
      wallHitDot: 0.5,       // hitting a wall this head-on loses the sprint
      keepOnLandingFraction: 0.75, // land slower than this fraction of top speed and the sprint resets
    },

    jump: {
      speed: 10,             // about 1.7 m
      releaseCut: 0.5,       // letting go early halves upward speed
      minRiseTime: 0.08,     // the cut never happens sooner than this after take-off
      coyoteTime: 0.12,
      bufferTime: 0.12,
    },

    doubleJump: {
      speed: 9,
      flipTime: 0.35,
      redirect: true,        // aims your speed where the stick points
    },

    dash: {
      duration: 0.2,
      speed: 20,
      groundCooldown: 0.8,
      airDashes: 1,
      exitMinSpeed: 12,
    },

    slide: {
      minSpeed: 6,
      entryBoost: 2,
      boostCooldown: 1,
      flatFriction: 4,       // m/s² lost on flat ground
      maxDownhillAccel: 12,  // m/s² gained at most downhill
      endSpeed: 4,
      jumpBoost: 1.5,        // slide jump: extra forward speed
      turnRate: 90,          // deg/s of steering while sliding
      maxSpeed: 32,
    },

    crouch: {
      speed: 3,
    },

    wallKick: {
      pushSpeed: 9,
      upSpeed: 10,
      sameWallAngle: 20,     // can't kick a wall facing within this angle of the last one
      reach: 0.55,           // m beyond the body that still counts as touching
      graceTime: 0.15,       // s after leaving a wall that a kick still works
      keepAlongWall: 0.5,    // fraction of speed along the wall that is kept
      minWallHeight: 0.6,    // wall must reach this far above your feet
      controlLockTime: 0.2,  // s after a kick when the stick can't pull you back to the wall
      waitTime: 0.15,        // Jump pressed just before reaching a wall waits this long for it
      lookAhead: 1.2,        // m ahead that counts as "just before reaching a wall"
      climbPush: 0.5,        // pushing into a wall this hard...
      climbExtra: 1.6,       // ...with a ledge up to mantle height + this above: Jump goes up, not away
    },

    wallSlide: {
      maxFallSpeed: 4,
      maxTime: 1,
      minPush: 0.75,         // stick firmly into the wall
    },

    stepHeight: 0.45,        // step up automatically
    airStepHeight: 0.2,      // catch a lip while airborne
    groundSnap: 0.3,         // m; stay stuck to slopes and steps going down

    vault: {
      minHeight: 0.45,
      maxHeight: 1.2,
      time: 0.25,
      minSpeed: 3,
      lookAhead: 0.3,        // m beyond the body
      lookAheadPerSpeed: 0.05,// extra m per m/s
      clearance: 0.15,       // m above the obstacle top
      headroom: 1.0,         // m of free space needed above the top
      minFacing: 0.6,        // stick and movement must point at the obstacle
      // Vaulting something with a drop behind it (a roof edge, a railing): you hop over
      // and fly on at full speed instead of being pulled down to the ground below.
      dropAbove: 0.6,        // m lower than where you started = a drop
      edgeHop: 2.5,          // m/s upward as you leave the top
    },

    mantle: {
      minHeight: 1.2,
      maxHeight: 2.4,
      time: 0.35,
      riseFraction: 0.6,     // first part of the mantle goes up, the rest goes forward
      inset: 0.2,            // m onto the ledge past your radius
      reach: 0.3,            // m beyond the body: grab the ledge before bumping the wall
      minPush: 0.3,          // stick (or movement) into the wall
      recentImpact: 0.2,     // s: hitting the wall this recently also counts as "into it"
      exitMinSpeed: 3,       // you leave a mantle at the speed you hit the wall, at least this
    },

    // Lower lips in the air (above airStepHeight, below mantle.minHeight) pop you
    // straight up onto them, keeping your speed: no animation, no lock.
    ledgePop: {
      minSpeed: 4,           // m/s onto the ledge, at least
    },

    // Wall run (SPEC.md lists it as an unlockable move; on for everyone for now).
    // Jump along a wall: you run along it at your speed with 20% gravity for 1.2 s.
    // Jump off it (away, up, keeping your speed); pull the stick away or Slide to drop.
    wallRun: {
      enabled: true,
      minSpeed: 6,           // m/s along the wall to start
      maxAngle: 45,          // deg between your travel and the wall
      reach: 0.85,           // m beyond the body (you get pulled in to the wall)
      minWallAbove: 1.7,     // the wall must reach this far above your feet
      time: 1.2,
      gravityScale: 0.2,
      entryUpMin: 2.5,       // m/s upward as you start...
      entryUpMax: 5.5,       // ...but not more (or you'd climb the wall)
      minEntryFall: -7,      // can't start falling faster than this
      maxFall: 6,            // m/s down at most while running
      stick: 1.5,            // m/s pressed into the wall
      pullAway: 0.6,         // stick this far away from the wall: let go
      jumpAway: 7,           // wall-run jump: out from the wall...
      jumpUp: 10,            // ...up...
      jumpKeepAlong: 1.0,    // ...and all your speed along it
      jumpLock: 0.15,        // s the stick can't pull you back to the wall
    },

    // Ladders and drainpipes (Phase 3): push the stick into one to grab it.
    climb: {
      reach: 0.45,           // m beyond the body: how close you must be to grab
      sideReach: 0.35,       // m past either side of the ladder that still grabs it
      grabPush: 0.5,         // stick this firmly into the wall to grab
      grabMinStick: 0.3,
      deadInput: 0.2,        // stick into the wall: up; away: down; less than this: hang still
      fullInput: 0.7,        // full climbing speed from here
      gap: 0.06,             // m between your body and the wall while climbing
      handReach: 1.9,        // m above the feet that the hands reach (top of the climb)
      exitBelowTop: 1.35,    // feet this far under the top: pull up onto the ledge
      exitInset: 0.55,       // m past the wall face the pull-up lands
      jumpOffSpeed: 6,       // Jump: push off the wall this fast...
      jumpOffUp: 9.5,        // ...and this fast upwards
      dropPush: 1.2,         // Slide: let go with a small push away
      regrabDelay: 0.4,      // s before the same ladder can be grabbed again
      minAboveBottom: -0.6,  // feet may be this far under the bottom and still grab
    },

    roll: {
      window: 0.25,          // tap Slide this long before landing
      neededAbove: 16,       // landing faster than this needs a roll
      keepSpeed: 1.0,        // a timed roll keeps all your speed (SPEC.md: 80%)
      // Moving fast, landings are kinder: up to movingNeededAbove you just land and run on;
      // up to autoMaxImpact you roll by yourself (a speed roll).
      autoMinSpeed: 6,       // m/s across the ground counts as moving fast
      movingNeededAbove: 20, // m/s down (about a 5 m drop after a jump) needs no roll when moving fast
      autoMaxImpact: 29,     // m/s down at most for a speed roll (about 14 m); only a splat is worse
      autoKeepSpeed: 0.9,
      time: 0.45,
      ringLeadTime: 0.7,     // s before impact that the Slide button starts flashing
    },

    hardLanding: {
      stumbleTime: 0.5,
      speedMultiplier: 0.3,
      conditionLoss: 10,     // pizza condition (Phase 2)
    },

    splat: {
      speed: 30,
      respawnDelay: 2,
      conditionLoss: 35,     // pizza condition (Phase 2)
    },

    water: {
      enterDepth: 0.25,      // feet this far under the surface = in the water
      respawnDelay: 1.5,
      heatLoss: 30,          // pizza heat (Phase 2): "soggy"
      sinkSpeed: 1.2,
      drag: 4,
    },

    safeGround: {
      interval: 0.25,        // s between "last safe ground" saves
      waterMargin: 2,        // m; don't save spots this close to water
    },

    fallOutY: -60,
    wallHitEventSpeed: 4,    // m/s into a wall before WALL_HIT is sent (pizza wall slams, Phase 9 thuds)
  },

  // The pizza (SPEC.md "The pizza"). Heat and condition run 0-100; either at 0 ruins it.
  PIZZA: {
    heatStart: 100,
    conditionStart: 100,
    heatDrain: 1.2,          // per second while you have a pizza (water: PLAYER.water.heatLoss)
    wallSlamSpeed: 12,       // m/s into a wall while carrying...
    wallSlamLoss: 5,         // ...costs this much condition
    bounceLoss: 3,           // each pizza bounce
    // (hard landing and splat losses are PLAYER.hardLanding / PLAYER.splat .conditionLoss)
    hotAbove: 70,            // HUD box steams at this heat or more
    crackedBelow: 30,        // HUD box cracks under this condition
    lowWarning: 20,          // HUD bars flash under this

    // Cappy-style throw (tap Throw).
    throw: {
      speed: 16,             // m/s out, standing (faster when you are: it always flies for distance / speed s)
      distance: 10,          // m out at least
      // Momentum: moving fast, it flies further, landing where you'll be this long
      // after it starts hovering (so you can always catch up and jump on it).
      reachIn: 0.3,          // s into the hover
      maxDistance: 26,       // m out at most
      airPitch: 20,          // deg down when thrown in the air (hovers ~1.5 m below your feet)
      releaseDelay: 0.11,    // s: the box leaves the hand 110 ms into the throw (recipe 'throw')
      hoverTime: 0.6,
      returnSpeed: 20,       // m/s faster than you (it catches you at any speed)
      returnSpeedFar: 30,    // when you're further than farDistance
      farDistance: 25,
      wallDropTime: 0.3,     // hits a wall: drops this long, then returns
      catchCooldown: 0.4,
      runBoost: 1.1,         // you run 10% faster while the box is out
      stickAim: 0.5,         // stick pushed this far: throw where it points; otherwise where you face
      handHeight: 1.25,      // m above the feet where the box leaves the hand
      groundHoverHeight: 0.9,// thrown from the ground it glides down to this (waist height), easy to jump on
      handForward: 0.35,
      catchHeight: 1.2,      // m above the feet the box homes to
      catchRadius: 0.55,
      catchPoseLead: 0.1,    // s before arrival that the arms reach for it
      radius: 0.21,          // half the box width, for collisions
      halfHeight: 0.04,
      clearance: 0.35,       // m kept above floors while flying (it skims up slopes)
      skimUp: 0.35,          // m a flying box can lift per substep to skim a slope
      substep: 0.15,         // m, longest move per collision check
      dropGravity: 30,
      wallBounce: 0.25,      // fraction of speed bounced back off a wall
      spin: 25,              // rad/s, spinning flat like a frisbee
      hoverSpin: 14,
      hoverBobHeight: 0.05,  // m (visual)
      hoverBobHz: 2,
      viewScale: 1.3,        // the box in the air is drawn this much bigger (collisions unchanged)
      viewTilt: 0.35,        // rad its top tips towards the camera, so it reads from afar
      maxTargetsPerThrow: 4, // bells, buttons, breakables (thieves from Phase 5)
    },

    // Landing on the hovering box (or the one still flying out).
    bounce: {
      speed: 12,             // m/s upward
      perAirtime: 2,         // 3 with the Bouncy Box perk (Phase 6: pizza.extraBounces)
      radius: 1.15,          // m from your centre to the box centre
      below: 0.35,           // feet this far under the box top still count (a late landing)
      maxRise: 2,            // m/s: rising slower than this (near the top of a jump) still bounces
      // Landing assist (touch screens): falling towards the box from close by, you
      // drift gently over it so a near miss still lands.
      assistRadius: 3.2,     // m sideways from the box
      assistHeight: 3.5,     // m above its top
      assistSpeed: 7,        // m/s of drift at most
    },

    // Delivery throw and hand delivery.
    delivery: {
      range: 30,             // m to the door, with line of sight: Throw becomes Deliver
      losHeight: 1.0,        // line of sight is checked to this height above the zone floor
      zoneRadius: 2.5,
      zoneAbove: 2.6,        // the zone counts this far above its floor...
      zoneBelow: 0.6,        // ...and this far below it
      handMaxSpeed: 12,      // m/s; hand deliveries need you under this
      handoffTime: 0.3,      // the customer grabs the box
      tapTime: 0.2,          // s; a shorter press lobs straight at the door (auto-aim)
      releaseDelay: 0.09,    // s: lobRelease lets go 90 ms in
      releaseHeight: 1.7,    // m above the feet (arms overhead)
      gravity: 25,           // m/s² on a lobbed box (floatier than you)
      flightTimeBase: 0.55,  // s; flight time = base + metres x perMetre
      flightTimePerMetre: 0.026,
      maxDistance: 32,       // m from you to the aim point
      minDistance: 1.5,
      aimMetresPerPx: 0.06,  // thumb slide on Throw moves the aim point (per CSS px at UI scale 1)
      arcDots: 28,
      arcMaxTime: 3,         // s of arc preview at most
      styleMetre: 5,         // style = metres thrown x this
      styleBonus: 1.5,       // thrown mid-air or right after a wall kick
      afterKickTime: 0.6,    // s that still counts as "right after a wall kick"
      missReturnTime: 3,     // a missed lob lies this long, then flies back...
      missReturnLoss: 10,    // ...costing this much condition
      groundGrabRadius: 1.1, // m: run over a lying box to grab it
      restBounce: 0.3,       // a lob that hits a wall bounces back this much
    },

    // Pick-up pads.
    pad: {
      radius: 1.6,
      reachAbove: 1.2,       // m above the pad your feet can be and still grab it
    },
  },

  // Pizza-related world objects: pick-up pads, customer doors, test bells.
  STOPS: {
    padGlowColour: 0xffc93c,
    padRimColour: 0xe63946,
    padPulseHz: 1.2,
    padIconHeight: 1.5,      // m, the spinning box over the pad
    padIconScale: 1.8,
    padIconSpin: 2.2,        // rad/s
    doorGlowColour: 0xffc93c,
    doorGlowPulseHz: 2,
    zoneColour: 0xffc93c,
    zoneIdleOpacity: 0.22,
    zoneActiveOpacity: 0.75,
    zoneDoneColour: 0x2a9d8f,
    doorOpenTime: 1.2,       // s the door stays open after a delivery
    windowSashColour: 0x9fd4f5, // window-type delivery doors (upstairs windows)
    bellRadius: 0.55,        // m, how close the box must pass
    bellRingTime: 1.5,
    arcDotColour: 0xffffff,
    arcDotSize: 0.07,
    ringHitColour: 0x2a9d8f, // landing ring inside the zone
    ringMissColour: 0xffffff,
    burstColour: 0xffc93c,
    burstTime: 0.35,
    burstSize: 1.6,          // m radius at the end of a bounce ring burst
    worldBoxShadow: 0.35,    // blob shadow radius under a thrown box
  },

  // Third-person camera.
  CAMERA: {
    distance: 5.5,
    aimHeight: 1.8,          // above the feet
    fov: 70,
    fovTopSpeed: 85,         // at sprint top speed
    fovSmoothing: 6,         // 1/s
    defaultPitch: 12,
    pitchMin: -35,
    pitchMax: 70,
    sensitivity: 0.28,       // deg per CSS px, times the Settings sensitivity
    recentreDelay: 1.5,      // s without manual camera input
    recentreRate: 2.5,       // 1/s
    recentreMinSpeed: 1.5,   // m/s; only follows while you move
    recentreMaxAngle: 120,   // don't swing round when you run at the camera
    pitchRecentreRate: 1.2,
    wallMargin: 0.25,        // m kept between the camera and a wall
    minDistance: 0.8,
    pushOutRate: 5,          // 1/s easing back out after a wall

    // Aim mode (delivery throw): over the shoulder.
    aimDistance: 3,
    aimFov: 60,
    aimShoulder: 0.65,       // m to the right of the player
    aimShoulderHeight: 1.65, // above the feet
    aimPitch: 14,            // deg, looking down a little at the arc
    aimBlendRate: 10,        // 1/s in and out of aim mode
    aimYawRate: 14,          // 1/s turning to face the aim point
  },

  // The courier's model and animation live in js/anim (see docs/ANIMATION_GUIDE.md);
  // poses and gaits are tuned in the Anim Lab (tools/animlab.html). These are the
  // game-side extras around it.
  RIG: {
    afterImages: 3,          // dash after-images, spawned at 0, 60 and 120 ms
    afterImageGap: 0.06,     // s between them
    afterImageLife: 0.25,    // s to fade out
    afterImageOpacity: 0.4,
    afterImageColour: 0xe63946,
    blobRadius: 0.5,         // m, soft shadow under the feet
    splatGravity: 25,
    splatBounce: 0.35,
    splatSpeed: 9,
    splatFade: 1.5,          // s before the flying parts fade out
  },

  // Touch buttons. Positions are px from the bottom-right corner of the safe area
  // (bottom-left when left-handed) to the button centre; sizes are diameters.
  // Both are multiplied by the UI scale and the Settings button size.
  BUTTONS: {
    hitScale: 1.15,          // touch area is a little bigger than the drawn button
    pressedOpacity: 0.95,
    widePresetMinShortSide: 1000, // "Auto" picks Wide on 13" iPads
    presets: {
      standard: {
        jump:     { x: 100, y: 105, size: 120 },
        throw:    { x: 100, y: 250, size: 96 },
        dash:     { x: 215, y: 160, size: 88 },
        slide:    { x: 255, y: 58,  size: 88 },
        tool1:    { x: 210, y: 272, size: 72 },
        tool2:    { x: 300, y: 228, size: 72 },
        interact: { x: 335, y: 110, size: 88 },
      },
      wide: {
        jump:     { x: 115, y: 120, size: 120 },
        throw:    { x: 115, y: 290, size: 96 },
        dash:     { x: 255, y: 185, size: 88 },
        slide:    { x: 305, y: 66,  size: 88 },
        tool1:    { x: 250, y: 318, size: 72 },
        tool2:    { x: 355, y: 262, size: 72 },
        interact: { x: 395, y: 128, size: 88 },
      },
    },
    // Top corner buttons: px from the top-right corner (top-left when left-handed).
    top: {
      pause: { x: 44, y: 44, size: 56 },
      emote: { x: 112, y: 44, size: 56 },
    },
  },

  // Player settings and their defaults (the Settings screen arrives in Phase 8).
  SETTINGS_DEFAULTS: {
    cameraSensitivity: 1.0,
    invertCameraY: false,
    cameraAutoFollow: true,
    buttonSize: 1.0,
    buttonOpacity: 0.45,     // buttons sit at 45% opacity
    layoutPreset: 'auto',    // 'auto' | 'standard' | 'wide'
    leftHanded: false,
    slideMode: 'hold',       // 'hold' | 'toggle'
  },

  // Parkour Playground test map (Phase 1).
  PLAYGROUND: {
    wallKickHeight: 6,
    wallKickGap: 3.5,
    slideGapHeight: 1.0,
    vaultBoxHeight: 0.8,
    vaultMaxBoxHeight: 1.2,
    mantleLedgeHeights: [1.5, 2.0, 2.4, 3.0],
    stepHeights: [0.3, 0.45],
    towerHeight: 40,
    towerBoards: [5, 10, 20], // diving-board heights for roll and splat tests
    towerChimneyGap: 3.2,
    roofHeight: 8,
    roofLength: 12,
    roofGaps: [4, 6, 8, 10],
    rampAngles: [15, 25, 35],
    rampTopHeight: 4,
    slideHillHeight: 10,
    slideHillLength: 40,
    pool: { width: 16, length: 12, waterLevel: -0.4, depth: 2.5, boardHeight: 3 },
    // Phase 2: the pizza stops.
    padPosition: { x: 0, z: 0 },
    bell: { x: 9, z: 2, height: 1.4 },
    // Delivery street, south past the pool: a house with a street door, and one with
    // its door up on a porch (throw it up there).
    houseA: { x0: 4, x1: 12, z0: 46, z1: 52, height: 4.5 },
    houseB: { x0: 18, x1: 26, z0: 48, z1: 54, height: 7, porchDepth: 4, porchHeight: 3 },
  },

  // Crust City (Phase 3: HQ Plaza, Downtown Alleys, Neighbourhoods; Phase 7a adds the
  // rest). The layout is fixed data plus a seeded random generator, so the city is the
  // same every time and players can learn routes.
  CITY: {
    seed: 20261130,
    minX: -320, maxX: 320,   // land; the harbour lies south of maxZ
    minZ: -320, maxZ: 280,
    block: 40,               // m, grid spacing (street centre to street centre)
    road: 8,                 // m of asphalt
    sidewalk: 2,             // m each side (a 12 m street)
    kerb: 0.15,              // m, raised sidewalks and plaza paving
    parapetMax: 0.38,        // m: roof lips are never taller, so you can run off a roof at full speed
    chunkSize: 80,           // m: static geometry is merged per district in tiles this big (frustum culling)
    edgeWallHeight: 80,      // invisible wall round the city
    harbourLevel: -1.4,      // water surface (Phase 7a builds the waterfront)
    harbourDepth: 8,
    // Main roads.
    crustAvenueX: 0,         // north-south
    pepperoniParkwayZ: -40,  // east-west
    spawn: { x: -18, z: -5, yaw: Math.PI }, // on the HQ pick-up pad, facing the plaza

    colours: {
      asphalt: 0x3b3646,
      asphaltLine: 0xf4f1e8,
      asphaltYellow: 0xffc93c,
      sidewalk: 0xb9b3bd,
      kerb: 0x8c8594,
      plaza: 0xe2c79b,
      plazaDark: 0xc9a978,
      lawn: 0x6fae5a,
      lawnDark: 0x5d9a4b,
      dirt: 0x9c7a55,
      ground: 0x8a8394,      // unbuilt districts
      park: 0x6fae5a,
      sand: 0xe6cf98,
      roofTar: 0x4a4453,
      roofTarLight: 0x5a5363,
      metal: 0x3d405b,
      metalLight: 0x6c7086,
      window: 0x6ec6ff,
      windowFrame: 0x2b2238,
      doorFrame: 0x1a1423,
      step: 0xb9b3bd,
      water: 0x3f8fc7,
    },

    // Districts on the minimap (and on the city map in Phase 8).
    districts: [
      { id: 'hq', name: 'HQ Plaza', x0: -40, z0: -40, x1: 40, z1: 40, colour: 0xe2c79b, built: true },
      { id: 'downtown', name: 'Downtown Alleys', x0: -320, z0: -320, x1: -40, z1: -40, colour: 0xb5523b, built: true },
      { id: 'neighbourhoods', name: 'Neighbourhoods', x0: -320, z0: -40, x1: -40, z1: 200, colour: 0x6fae5a, built: true },
      { id: 'skyscrapers', name: 'Skyscraper District', x0: -40, z0: -320, x1: 220, z1: -40, colour: 0x9aa5b1, built: false },
      { id: 'construction', name: 'Construction Site', x0: 220, z0: -320, x1: 320, z1: -180, colour: 0xd9a441, built: false },
      { id: 'oldtown', name: 'Old Town', x0: -40, z0: -40, x1: 140, z1: 200, colour: 0xe9c46a, built: false },
      { id: 'park', name: 'Central Park', x0: 140, z0: -40, x1: 320, z1: 200, colour: 0x2a9d8f, built: false },
      { id: 'waterfront', name: 'Waterfront', x0: -320, z0: 200, x1: 320, z1: 280, colour: 0xe6cf98, built: false },
    ],

    hq: {
      buildingHeight: 10,
      signHeight: 25,        // m, centre of the giant spinning pizza
      signRadius: 5.5,
      signSpin: 0.9,         // rad/s
      fountainRadius: 6,
    },

    downtown: {
      minHeight: 12,
      maxHeight: 22,
      groundFloor: 4.5,      // m, shop height
      storey: 3.5,
      alley: 4,              // m wide
      chimney: 2.6,          // m: the narrow gap between some buildings (wall-kick chimney)
      parapet: 0.35,         // a lip you run straight over (under the 0.45 m step-up)
      parapetThickness: 0.3,
      fireEscapeChance: 0.24,
      waterTowerChance: 0.16,
      drainpipeChance: 0.32,
      awningChance: 0.55,
      acUnitChance: 0.6,
      markedDoorChance: 0.45, // alley back doors marked as thieves' hideouts (Phase 5)
      fruitStandChance: 0.14, // per shop window: a fruit stand out front...
      trashCanChance: 0.18,   // ...or a trash can
      colours: [0xb5523b, 0xa0472f, 0xc46a4b, 0x8e3b2e, 0xc98b5b, 0x7a5c58, 0xd9a066, 0x6d6875, 0x9c4f3f],
    },

    neighbourhoods: {
      hedgeChance: 0.3,      // front gardens with a hedge to hide in (Phase 5)
      trashCanChance: 0.3,   // a trash can out by the path (a breakable)
      lotDepth: 28,
      lotWidth: 20,          // target frontage
      wallHeight: [5.2, 6.2],// m, two storeys
      roofRise: [2.0, 3.0],  // m, gable roof
      houseWidth: [10, 12],
      houseDepth: [8.5, 10],
      setback: 5.5,          // m from the sidewalk to the front wall
      porchDepth: 2,
      porchHeight: 0.45,     // one step up (the step-up limit)
      garageHeight: 3.0,
      fenceHeight: 1.1,      // vaultable
      trampolineChance: 0.45,
      bungalowChance: 0.22,  // single-storey houses
      gableFrontChance: 0.35,// roof ridge running back from the street (a gable facing it)
      houseColours: [0xf2d7b6, 0x8fb8de, 0xf4a261, 0xe9c46a, 0xa8dadc, 0xf1faee, 0xcdb4db, 0xb5e48c, 0xffd6a5],
      roofColours: [0x6d597a, 0x8e3b2e, 0x3d405b, 0x4f6d7a, 0x7f5539],
      doorColours: [0x2a9d8f, 0xe63946, 0x264653, 0xf4a261, 0x6d597a, 0x1d3557],
    },
  },

  // Interactive world objects (SPEC.md "Interactive world objects").
  OBJECTS: {
    awning: {
      heightMultiplier: 1.4, // bounces you 1.4x jump height
      depth: 1.7,            // m out from the wall
      lowEdge: 2.75,         // m above the pavement at the front edge
      highEdge: 3.35,        // m at the wall
      colliderTop: 3.05,
      squash: 0.55,          // visual dip on a bounce
    },
    trampoline: {
      heightMultiplier: 2,   // bounces you 2x jump height
      radius: 1.1,
      matHeight: 0.5,        // visual
      colliderTop: 0.42,     // just under the step-up limit, so running onto it bounces you
      dip: 0.25,             // m the mat dips
    },
    ladder: {
      climbSpeed: 4,
      width: 0.62,
      rungGap: 0.3,
    },
    drainpipe: {
      climbSpeed: 3,
      radius: 0.11,
    },
    fireEscape: {
      depth: 2.4,            // m out from the wall: inner stair band + outer stair band
      landing: 1.7,          // m along the wall at each end
      stairRun: 5,           // m along the wall per storey
      railHeight: 1.0,       // vault it
      slab: 0.2,
    },
    streetlight: {
      spacing: 26,           // m along a street
      height: 6.2,
      armLength: 1.4,
      litColour: 0xfff1b8,
      offColour: 0xe8e2d0,
    },
    fence: {
      picket: 1.1,           // m, vaultable
      chainLink: 2.2,        // m, mantle it
    },
    dumpster: { w: 1.9, h: 1.15, d: 1.15 },  // vaultable (under 1.2 m)
    springHz: 3,             // awning and trampoline wobble (guide: 3 Hz, zeta 0.25)
    springZeta: 0.25,
  },

  // Navigation HUD: compass bar, minimap and waypoint beam (Phase 3).
  NAV: {
    compassSpanDeg: 180,     // the strip shows 180° (90° either side of the view)
    compassWidth: 520,       // CSS px at UI scale 1
    compassTickDeg: 15,
    verticalArrowAbove: 6,   // m: show up/down arrows when the target is this far above or below
    minimapSize: 160,        // CSS px at UI scale 1
    minimapRadius: 120,      // m from the centre to the rim
    minimapRefreshHz: 30,
    minimapPxPerMetre: 2,    // resolution of the pre-drawn city map
    beamRadius: 1.4,
    beamHeight: 160,
    beamColour: 0xffc93c,    // standard order; Phase 4 colours by order type
    beamPulseHz: 1.2,
    padIconHeight: 14,       // m: the waypoint's spinning pizza over a pick-up pad
    padIconScale: 5,
  },

  // A shift (SPEC.md "Shifts, orders, ranks and pay"): the in-game pizza hour from
  // 6:00 to 7:00 PM, which lasts 8 real minutes (1 in-game minute = 8 s).
  SHIFT: {
    startHour: 18,           // 6:00 PM
    gameMinutes: 60,         // to 7:00 PM
    realSeconds: 480,        // 8 real minutes
    strikes: 3,              // 3 strikes = FIRED (Thick Skin makes it 4 in Phase 8)
    warnMinutesLeft: 5,      // the clock turns red and "5 MINUTES LEFT!" shows
    firedKeep: 0.75,         // FIRED banks 75% of the run's cash
    clockOutKeep: 1.0,       // Clock Out banks all of it
    overtimePayMul: 1.25,    // pay x1.25 per extra shift
    firstOrderDelay: 2.5,    // s after clocking in before the first phone buzz
    nextOrderDelay: 3,       // s after the results (Phase 6: after the card pick)
    failedOrderDelay: 3,     // s after a strike before the next order
    firingDelay: 1.4,        // s between the third strike and the FIRED screen
    resultTime: 2.5,         // s the delivery result stays up once it has counted up
    resultCountTime: 1.1,    // s the panel takes to count up
    distanceTeleport: 6,     // m in one step: a respawn or teleport, not running (shift stats)
  },

  // Orders (Standard, Rush and Hot and Fresh in Phase 4; the rest in Phase 7b).
  ORDERS: {
    parSpeed: 11,            // par = route metres / 11 m/s + 10 s
    parExtra: 10,
    maxMul: 2.2,             // max time = par x 2.2, then the customer cancels
    routeFactor: 1.2,        // route metres = straight-line distance x this (streets aren't straight)
    phoneTime: 3,            // s the new-order phone shows before shrinking into the order card
    recentDoors: 8,          // the last few doors aren't picked again
    minDoorDistance: 35,     // m from you (or the pad) that a new door must be, at least
    regularChance: 1.0,      // a door with named regulars always gets one of them
    // Share of special order types (Rush, Hot and Fresh): rises with the shift number.
    specialShareBase: 0.34,
    specialSharePerShift: 0.08,
    specialShareMax: 0.7,
    types: {
      standard: { label: 'STANDARD', pay: 1.0, parMul: 1.0, colour: 0xffc93c, from: 1 },
      rush:     { label: 'RUSH', pay: 1.5, parMul: 0.7, colour: 0xff5a3d, from: 1 },
      hot:      { label: 'HOT AND FRESH', pay: 1.5, parMul: 1.0, colour: 0xff8a3d, from: 1, minHeat: 70 },
    },
    // How often each special type is picked once an order is special.
    specialWeights: { rush: 1, hot: 1 },
    pickupColour: 0xffffff,  // the waypoint, compass and minimap colour while you fetch the pizza
  },

  // Delivery score, ranks, pay, stars, rating, combo and style.
  SCORING: {
    speedMax: 60,            // full 60 at or under 0.6 x par...
    speedFullAt: 0.6,
    conditionDiv: 5,         // condition / 5 (up to 20)
    heatDiv: 10,             // heat / 10 (up to 10)
    styleDiv: 100,           // style points this delivery / 100...
    styleMax: 20,            // ...capped at 20
    // Best first. min = lowest score for the rank.
    ranks: [
      { id: 'SSS', name: 'SSScrumptious', min: 100, pay: 3.0, colour: '#FFC93C' },
      { id: 'SS', name: 'Super Scrumptious', min: 92, pay: 2.5, colour: '#FF8A3D' },
      { id: 'S', name: 'Scrumptious', min: 84, pay: 2.0, colour: '#E63946' },
      { id: 'A', name: 'Appetizing', min: 72, pay: 1.6, colour: '#B565D8' },
      { id: 'B', name: 'Baked', min: 58, pay: 1.3, colour: '#4FA3E0' },
      { id: 'C', name: 'Crusty', min: 42, pay: 1.1, colour: '#2A9D8F' },
      { id: 'D', name: 'Doughy', min: -Infinity, pay: 1.0, colour: '#9AA5B1' },
    ],
    basePay: 25,             // pay = ($25 + route metres x $0.08) x rank multiplier + tip
    payPerMetre: 0.08,
    tipPerStar: 5,           // tip = customer stars x $5
    starDiv: 40,             // stars = (heat + condition) / 40, rounded, 1 to 5
    ratingWindow: 10,        // pizza rating = average of the last 10 customer stars
    ratingStart: 3,          // shown until there's a delivery
    failedStars: 1,          // a cancelled, cold or ruined order counts as a 1-star review
    ratingVipAt: 4.5,        // VIP orders twice as often (Phase 7b)
    ratingLowAt: 2.5,        // under this, all order pay drops 20%
    ratingLowPayMul: 0.8,
    rosaTipMul: 2,           // Grandma Rosa tips double for S rank or better
    rosaTipRank: 'S',

    combo: {
      window: 2.5,           // s: a move within this of the last adds to the combo
      step: 0.1,             // +0.1 per move
      max: 5,
      words: [               // [multiplier, word]
        [1.5, 'Nice!'], [2, 'Saucy!'], [3, 'Spicy!'], [4, 'Extra Cheese!'], [5, 'PIZZAZZ!'],
      ],
    },

    // Style points per move (SPEC.md table). They count x the combo multiplier.
    style: {
      dash: 10,
      slide: 10,
      slidePerTenth: 1,      // +1 per 0.1 s of sliding
      slideMinTime: 0.15,    // s; shorter slides (tap spam) don't count
      doubleJump: 15,
      vault: 15,
      mantle: 10,
      wallKick: 25,
      wallKickChain: 1.5,    // x1.5 per chained kick (no landing in between)
      roll: 30,
      bigRoll: 50,           // roll after a 15 m+ fall
      bigRollFall: 15,
      rooftopGap: 40,        // rooftop gap over 8 m
      rooftopGapMin: 8,      // m across
      rooftopMinHeight: 2.8, // m: take-off and landing both at least this high (garage roofs count)
      rooftopGapDrop: 2.5,   // m: the ground under the middle of the jump is at least this far below
      pizzaBounce: 40,       // "Pizza Step"
      nearMiss: 30,          // Phase 7b (cars)
      stun: 50,              // stun a thief (pizza throw, dash tackle)
      stomp: 60,             // land on a thief
      bump: 20,              // knock over a pedestrian (adds police heat too)
      smash: 5,              // smash a crate, trash can, fruit stand or cone
      shakeFree: 30,         // win a tug-of-war with a thief
      recovered: 40,         // grab your stolen pizza back
    },
    feedLength: 3,           // moves in the move feed
    feedTime: 2.5,           // s a move stays in the feed
  },

  // ---------- Phase 5: thieves, police, pedestrians and breakables ----------

  // The navigation grid thieves, cops and pedestrians path on (js/ai/navgrid.js): 1 m
  // cells, each with up to maxLevels walkable layers (street, dumpster top, fire escape
  // platforms, roof), linked by steps, vaults, drops, climbs and rooftop gap jumps.
  NAVGRID: {
    cell: 1,                 // m
    tile: 32,                // cells per build tile
    margin: 4,               // m of grid past the city's edge
    maxLevels: 6,            // walkable layers kept per cell
    clearHeight: 1.7,        // m of headroom a walker needs
    stepHeight: 0.6,         // m a walker steps up without vaulting
    bodyRadius: 0.32,        // m: cell centres closer than this to a wall are blocked
    thinWall: 0.6,           // m: colliders thinner than this block edges instead of cells
    vaultMax: 1.3,           // m: higher than a step, up to this, is a vault
    mantleMax: 2.6,          // m: climbers mantle up to this
    drop: { street: 2.2, climber: 7, bike: 0.9 }, // m each movement class jumps down
    gapMin: 2,               // rooftop gap jumps (climbers only), in cells across
    gapMax: 6,
    gapRise: 0.6,            // m a gap jump may land above its take-off...
    gapFall: 3.5,            // ...or below it
    gapRoofMin: 3,           // m: only from surfaces this high
    climbOut: 0.9,           // m from a ladder's wall to its bottom and top cells
    maxExpansions: 22000,    // A* node expansions per search (bounded: never a long frame)
    searchesPerStep: 1,      // path requests served per physics step
    cost: { vault: 1.5, mantle: 3, drop: 1.5, climbPerMetre: 2.2, gap: 2.5, diag: 1.4142, bikePavement: 0.6 },
  },

  // NPC bodies (js/ai/npcview.js): every part baked into one skinned mesh plus one
  // outline, with animation level of detail by distance from the camera.
  NPC: {
    lodNear: 15,             // m: under this, everything every frame
    lodMid: 40,              // m: 30 Hz, no outline past here
    lodFar: 80,              // m: 10 Hz up to here; hidden beyond
    radius: 0.35,            // m: body radius against walls
    height: 1.7,
    gravity: 30,
    turnRate: 10,            // facing follows the velocity this fast (1/s)
    accel: 30,               // m/s² towards the wanted speed
    vaultTime: 0.35,         // s for each traversal
    mantleTime: 0.55,
    dropSpeed: 7,            // m/s across while dropping down
    gapSpeed: 9,             // m/s across a rooftop gap jump
    climbSpeed: 4,           // m/s up ladders and pipes
    starColour: 0xffc93c,
    markColour: '#FF3B3B',
  },

  // Pizza thieves (SPEC.md "Enemies: thieves and police").
  THIEVES: {
    spawnEvery: [20, 40],    // s between spawns while you carry an order's pizza
    spawnDist: [40, 70],     // m from you, out of camera view
    maxBase: 1,              // max active = 1 + shift / 2 (rounded down), capped at 5
    maxPerShift: 0.5,
    maxCap: 5,
    giveUpDist: 60,          // m: more than this away...
    giveUpTime: 15,          // ...for this long, and they give up
    repath: 0.6,             // s between path updates while chasing
    // The snatch rule.
    snatchRadius: 1.2,       // m
    snatchMaxSpeed: 8,       // m/s: above this you break free automatically
    landingWindow: 0.3,      // s after landing that counts as "mid-landing"
    lungeTime: 0.25,         // s of telegraphed lunge before the grab
    lungeReach: 1.9,         // m: still in reach when the lunge lands
    lungeMissStun: 0.6,      // s a thief stumbles after a missed lunge
    tugTime: 0.4,            // s of tug-of-war
    tugTaps: 2,              // taps of Jump or Dash to shake free (taps during the lunge count)
    tugLoss: 15,             // pizza condition lost shaking free
    regrabCooldown: 2.5,     // s before a thief can lunge again
    // Stuns.
    stunShake: 1,            // s: you shook them off
    stunThrow: 1.5,          // s: hit by the thrown pizza
    stunTackle: 2,           // s: dashed into
    stunStomp: 2,            // s: landed on
    tackleRadius: 1.4,       // m: a dash that passes this close
    stompRadius: 0.95,       // m across...
    stompHeight: 0.9,        // ...with your feet at least this far above their feet
    stompBounce: 11,         // m/s up off their head
    throwHitRadius: 0.6,     // m: a flying box this close to their chest
    afterStunFlee: 3,        // s a stunned thief (without your pizza) runs away for, then despawns
    // Running off with your pizza.
    escapeTime: 20,          // s to catch them
    hideoutMinDist: 30,      // m: they run for the nearest hideout at least this far away
    manholeSpacing: 45,      // m between manholes along the roads
    carrySpeedMul: 0.92,     // a little slower with the box
    recoverRadius: 1.3,      // m: grab the dropped box
    droppedReturnTime: 12,   // s a dropped box waits before flying back to you by itself
    grabLooseRadius: 1.0,    // m: a thief touching the box while it hovers or lies about steals it
    directChase: 4,          // m: this close (and level) a thief runs straight at you
    runOffDist: [25, 40],    // m: where a stunned or bored thief runs off to
    runOffMax: 10,           // s: gone by then whatever happens
    despawnUnseen: 35,       // m: a thief leaving vanishes once out of view and this far
    weights: { snatcher: 3, sprinter: 2, rat: 2, bikeBandit: 2 },
    handOut: 0.38,           // m in front of the chest where a thief holds your box
    handHeight: 1.0,
    // The four Phase 5 types. from: first shift they appear.
    types: {
      snatcher: { name: 'Snatcher', cast: 'snatcher', speed: 10, nav: 'street', from: 1 },
      sprinter: { name: 'Sprinter', cast: 'sprinter', speed: 8, burstSpeed: 14, burstTime: 2, cruiseTime: 3, nav: 'street', from: 1 },
      rat: { name: 'Rooftop Rat', cast: 'rat', speed: 11, nav: 'climber', from: 2 },
      bikeBandit: { name: 'Bike Bandit', cast: 'bikeBandit', speed: 16, nav: 'bike', from: 3 },
    },
    // Threat arrows and the red edge (HUD).
    arrowRange: 50,
    edgeRange: 10,
    markRange: 60,           // "!" over their heads within this
  },

  // Police heat and the cops (SPEC.md "Police heat").
  POLICE: {
    perStar: 100,            // heat points per star
    maxHeat: 300,
    chaos: { pedestrian: 15, tackleSeen: 20, breakable: 5, trespassPerSecond: 2, carHit: 10 },
    drainDelay: 10,          // s with no chaos and no cop seeing you...
    drainRate: 5,            // ...then heat drains this fast (points per second)
    sightRange: 45,          // m: a cop with line of sight sees you within this
    eyeHeight: 1.6,
    footSpeed: 11,           // m/s
    spawnDist: [35, 60],     // m from you, out of camera view
    repath: 0.5,
    // Busted: touching you this long while you're slow.
    bustRadius: 1.1,
    bustTime: 1,
    bustMaxSpeed: 6,
    bustedHold: 1.8,         // s of the Busted pose before you're back at HQ
    // Losing them.
    hideRadius: 2.4,         // m: the Hide button shows this close to a hide spot
    hideUnseenTime: 3,       // s hidden and unseen to lose them
    losLoseTime: 12,         // s out of sight to lose them
    searchTime: 20,          // s cops look around where they last saw you before leaving
    // 2 stars: a patrol car parks across an intersection ahead of you.
    car: { speed: 22, ahead: [30, 70], parkTime: 14, length: 4.6, width: 2.0, height: 1.5 },
    // 3 stars.
    taser: { range: 9, minRange: 2.5, windup: 0.6, cooldown: 4, slowTime: 2, slowMul: 0.5, conditionLoss: 10, boltSpeed: 30 },
    drone: { height: 14, speed: 12, range: 70, lightRadius: 4 },
    roadblock: { ahead: [45, 90], life: 25, barriers: 2 },
    foot: [0, 1, 2, 2],      // foot cops at 0, 1, 2 and 3 stars
    taserCops: [0, 0, 0, 1],
    // Details.
    risingFlash: 1,          // s the heat badges flash after heat goes up
    sightEvery: 0.1,         // s between each cop's line-of-sight checks
    pullOutRadius: 1.5,      // m: a cop who saw you hide pulls you out from this close
    standOff: 0.85,          // m: a cop stops this close to you (inside the Busted reach)
    copSpacing: 0.8,         // m: cops keep this far apart
    hiddenSeeRadius: 1.2,    // m: even hidden, a cop this close sees you
    searchWander: 8,         // m: cops look around this far from where they lost you
    leaveDist: 35,           // m: cops leaving vanish once out of view and this far
    leaveMax: 12,            // s: gone by then whatever happens
    spawnEvery: 1.2,         // s between cops arriving while more are due
    carTurnTime: 0.6,        // s to swing across the junction
    carBrake: 9,             // m before the junction it starts braking
    carStopAhead: 7,         // m: a patrol car stops for you this close in front
    carLeaveDist: 60,        // m it drives on after parking, then vanishes
    barrier: { length: 2.4, height: 1.0, depth: 0.35 },
    boltHitRadius: 0.9,      // m: a taser bolt this close hits (unless you're dashing)
    boltMaxRange: 14,        // m a bolt flies before it fizzles
    whistleRange: 30,        // m: a cop who spots you this close blows the whistle
  },

  // Simple pedestrians to bump into (Phase 7b brings the full city crowds).
  PEDESTRIANS: {
    count: 16,               // around you at once
    spawnDist: [22, 70],     // m from you
    despawnDist: 95,
    walkSpeed: 1.35,
    panicSpeed: 4.2,
    bumpSpeed: 10,           // m/s: run into one this fast and they go flying
    bumpRadius: 0.75,
    knockUp: 5.5,            // m/s up when bumped
    knockAway: 7,            // m/s away from you
    downTime: 1.6,           // s on the ground before they get up and run
    panicTime: 6,
    idleChance: 0.35,        // chance a pedestrian stops for a while at each waypoint
    idleTime: [1.5, 5],      // s they stand about
    wanderDist: [6, 20],     // m to the next place they stroll to
    spawnPerStep: 1,         // at most this many appear per physics step
    tumbleSpin: 9,           // rad/s head over heels while flying
    getUpTime: 0.45,
    seeds: 24,               // different looks to pick from
  },

  // Crates, trash cans, fruit stands and traffic cones (js/world/breakables.js).
  BREAKABLES: {
    smashSpeed: 6,           // m/s: run into one this fast (dashes and slides always smash)
    respawnTime: 60,         // s until it's back
    debrisPieces: 48,        // pooled debris
    debrisLife: 1.4,
    perBlock: [1, 3],        // Downtown and Neighbourhoods blocks get a few each
    kinds: {
      crate: { w: 0.8, h: 0.8, colour: 0xb07d48, radius: 0.55 },
      trashCan: { w: 0.6, h: 0.95, colour: 0x7d8597, radius: 0.45 },
      fruitStand: { w: 1.6, h: 1.0, colour: 0x8c5a3c, radius: 0.95 },
      cone: { w: 0.44, h: 0.7, colour: 0xff7b29, radius: 0.35 },
    },
  },

  // In-game HUD extras (Phase 4).
  HUD: {
    cashFlyTime: 0.7,        // s a "+$85" takes to fly into the cash counter
    cashCountTime: 0.6,      // s the counter takes to count up
    toastTime: 2.8,          // s a toast stays on the right edge
    maxToasts: 3,
    speedLinesFrom: 12,      // m/s: speed lines fade in above this...
    speedLinesFull: 16,      // ...and are fully in here
    speedLinesOpacity: 0.55,
    orderParColour: '#7BD389',   // timer bar: green to par...
    orderLateColour: '#FFC93C',  // ...yellow to 1.6 x par...
    orderLateAt: 1.6,
    orderMaxColour: '#FF6B6B',   // ...red to max
    speechRange: 45,         // m: the customer's speech bubble shows within this
    speechHeight: 0.55,      // m above the customer's head
    // Phase 5: threats.
    arrowInset: 0.86,        // threat arrows sit on an ellipse this far out to the screen edge (0-1)
    markHeight: 0.45,        // m above a thief's head for the "!"
    thiefDotColour: '#FF3B3B',
    copDotColour: '#4D8BFF',
  },

  // The customer waiting at the door (js/world/customer.js).
  CUSTOMER: {
    doorOut: 0.55,           // m out from the door
    windowOut: 0.25,         // m out from an upstairs window (leaning out)
    windowDrop: 0.95,        // m the feet sit under the window's floor (legs hidden)
    reactTime: 2.6,          // s of clapping, waving or arm-folding after a delivery
    hopHeight: 0.22,         // m, the happy hop for A rank or better
    hopHz: 2.2,
    turnRate: 6,             // 1/s turning to face you
    lookRange: 25,           // m: turns to watch you inside this
  },

  // Interface scale and screen rules.
  UI: {
    referenceShortSide: 810, // CSS px; 10.2" iPad in landscape = scale 1.0
    minScale: 1.0,
    maxScale: 1.4,
    narrowWindowWidth: 900,  // narrower than this = "Make Topping Speed full screen"
    gameplayButtonMin: 72,   // px
    menuButtonMin: 56,       // px
    resizeSettleMs: 300,     // re-check layout this long after a rotation
  },

  // Touch input.
  TOUCH: {
    joystickZone: 0.4,       // left 40% of the screen (right 40% when left-handed)
    joystickRadius: 80,      // px (scaled by the UI scale)
    knobRadius: 34,          // px (scaled by the UI scale)
    deadZone: 0.10,          // fraction of the radius
    fullSpeedAt: 0.85,       // fraction of the radius
    followThumb: false,      // if true, the base slides along when you pass the rim
    maxTouches: 10,
  },

  // Three-finger tap (opens the debug panel).
  GESTURE: {
    threeFingerMaxSpreadMs: 250, // all three fingers must land within this time
    threeFingerMaxTimeMs: 500,   // and all lift within this time of the first landing
    threeFingerMaxMovePx: 30,    // and none may move further than this
  },

  DEBUG: {
    showFps: true,           // FPS counter, top-left (moves to Settings in Phase 8)
    showInfoBar: false,      // state and speed line under the order card, for movement testing (debug panel)
    panelRefreshHz: 8,
    infoBarRefreshHz: 10,
    fpsSampleMs: 500,
    fpsGood: 58,
    fpsOkay: 45,
    showTouchMarkers: false,
    maxErrors: 20,
    moveLogLength: 6,
  },

  AUDIO: {
    masterVolume: 0.8,
    testBeepHz: 880,
    testBeepSeconds: 0.12,
    testBeepVolume: 0.25,
  },
};

// Derived value used by the loop.
CONFIG.LOOP.fixedDt = 1 / CONFIG.LOOP.physicsHz;

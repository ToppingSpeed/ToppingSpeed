// Topping Speed: every tunable number lives here.
// Units are metres and seconds; Y is up; north is -Z. Colours are hex. Angles are degrees.

export const CONFIG = {
  VERSION: '0.1.0 (Phase 1)',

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
    shadowExtent: 30,        // m half-width of the shadow camera box
    shadowBias: -0.0005,
    shadowNormalBias: 0.02,
    hemiSkyColour: 0xb79ad8,
    hemiGroundColour: 0x8a5a44,
    hemiIntensity: 1.6,
  },

  FOG: {
    colour: 0xff9f68,        // matches the sky horizon so the ground fades into it
    near: 30,
    far: 260,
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
    maxQueryResults: 512,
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
      delay: 1.2,            // s of unbroken ground running
      topSpeed: 15,
      rampTime: 2,           // s from 9 to 15 m/s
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

    roll: {
      window: 0.25,          // tap Slide this long before landing
      neededAbove: 16,       // landing faster than this needs a roll
      keepSpeed: 0.8,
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
  },

  // Blocky courier (SPEC.md "Art, audio and game feel").
  RIG: {
    headSize: 0.45,
    torsoHeight: 0.7,
    torsoWidth: 0.5,
    torsoDepth: 0.3,
    legLength: 0.65,
    legWidth: 0.22,
    armLength: 0.7,
    armWidth: 0.18,
    shirtColour: 0xe63946,
    capColour: 0xe63946,
    trouserColour: 0x2b2d42,
    shoeColour: 0x1a1423,
    skinColour: 0xe0a878,
    boxColour: 0xe9c46a,
    boxSize: [0.55, 0.1, 0.55],
    carryArmAngle: 70,       // deg, arms up holding the box
    strideLength: 1.1,       // m per leg swing
    runLegSwing: 55,         // deg at run speed
    animeLean: 25,           // deg above 13 m/s
    runLeanPerSpeed: 1.2,    // deg per m/s
    poseSmoothing: 16,       // 1/s
    yawSmoothing: 16,        // 1/s
    slideLean: 70,           // deg, lying back
    stretch: 1.3,            // dash stretch
    afterImages: 3,
    afterImageLife: 0.3,     // s
    afterImageOpacity: 0.35,
    landSquashPerSpeed: 0.012,
    landSquashMax: 0.3,
    landSquashTime: 0.15,
    splatGravity: 25,
    splatBounce: 0.35,
    splatSpeed: 9,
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
    showInfoBar: true,       // state and speed line at the top, for movement testing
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

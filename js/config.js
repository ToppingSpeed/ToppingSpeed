// Topping Speed: every tunable number lives here.
// Units are metres and seconds; Y is up; north is -Z. Colours are hex.

export const CONFIG = {
  VERSION: '0.0.1 (Phase 0)',

  // Fixed-step game loop.
  LOOP: {
    physicsHz: 60,           // physics steps per second
    maxStepsPerFrame: 5,     // stops a slow frame turning into a death spiral
    maxFrameTime: 0.25,      // s; longer gaps (tab hidden, hitch) are clamped
    renderCapFps: 60,        // never draw faster than this, even on 120 Hz iPads
    capToleranceMs: 3,       // early-frame allowance so 60 Hz screens never skip
  },

  // Renderer and camera.
  RENDER: {
    antialias: true,
    maxPixelRatio: 1.5,      // pixel ratio = min(devicePixelRatio, this)
    renderScale: 1.0,        // 0.5 to 1.0; set from Settings in Phase 8
    defaultQuality: 'medium',
    maxTextureSize: 2048,
    fov: 75,                 // degrees; Settings allows 60 to 100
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
    sunDistance: 60,         // m from the focus point
    shadowExtent: 30,        // m half-width of the shadow camera box
    shadowBias: -0.0005,
    shadowNormalBias: 0.02,
    hemiSkyColour: 0xb79ad8,
    hemiGroundColour: 0x8a5a44,
    hemiIntensity: 1.6,
  },

  FOG: {
    colour: 0xff9f68,      // matches the sky horizon so the ground fades into it
    near: 15,
    far: 150,
  },

  // Ground grid for the test scene.
  GROUND: {
    size: 800,               // m square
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

  // Toon shading.
  TOON: {
    gradientSteps: [0.45, 0.75, 1.0], // 3-step gradient map
    outlineScale: 1.05,              // inverted-hull thickness
  },

  // Phase 0 test scene. Replaced by the Parkour Playground in Phase 1.
  TEST_SCENE: {
    cubeSize: 1.5,           // m
    cubeHover: 1.2,          // m above the ground (centre height = size/2 + hover)
    bobHeight: 0.15,         // m
    bobSpeed: 2.2,           // rad/s
    spinSpeedY: 1.6,         // rad/s
    spinSpeedX: 0.7,         // rad/s
    moveSpeed: 7,            // m/s at full joystick
    moveAreaHalf: 60,        // m; cube is kept inside this square
    cameraDistance: 9,       // m behind the cube
    cameraHeight: 1.0,       // m above the cube's centre (look target)
    startYawDeg: 245,        // facing west-south-west, so the low sun is in view
    startPitchDeg: 14,
    pitchMinDeg: -5,
    pitchMaxDeg: 70,
    lookSensitivity: 0.25,   // degrees per CSS px of camera drag
  },

  // iPad screen rules.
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
    joystickZone: 0.4,       // left 40% of the screen
    joystickRadius: 80,      // px (scaled by the UI scale)
    knobRadius: 34,          // px (scaled by the UI scale)
    deadZone: 0.10,          // fraction of the radius
    fullSpeedAt: 0.85,       // fraction of the radius
    followThumb: false,      // if true, the base slides along when you pass the rim
    idleOpacity: 0.45,       // buttons sit at 45% opacity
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
    panelRefreshHz: 8,
    fpsSampleMs: 500,
    fpsGood: 58,
    fpsOkay: 45,
    showTouchMarkers: false,
    maxErrors: 20,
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

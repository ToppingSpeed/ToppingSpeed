# Changelog

Each build phase from SPEC.md adds an entry here, so a new chat knows what's done.

## Animation and characters (docs/ANIMATION_GUIDE.md)

Every model and animation rebuilt to the animation guide, which now lives in the repo at `docs/ANIMATION_GUIDE.md`. Test everything in the new **Anim Lab** (`tools/animlab.html`) before it goes into the game.

### What's new

- `js/anim/`: the shared animation system, used by both the game and the Anim Lab.
  - `math.js`: damping, easing, springs, angle helpers and noise.
  - `pose.js`: sign-safe poses and `applyPose`.
  - `poses.js`: the pose library.
  - `locomotion.js`: distance-driven gaits.
  - `recipes.js`: moves as timed keys.
  - `layers.js`: masks and overlap.
  - `ik.js`: soft two-bone IK, plus a 3D arm solver with an elbow pole.
  - `face.js`: canvas faces.
  - `build.js`: rounded toon parts with constant-width outlines, the guide's joint hierarchy and body builds.
  - `cast.js`: the courier, the whole cast list and a seeded pedestrian generator.
  - `props.js`: the guide's props, each with its own animation.
  - `animator.js`: the character animator.
- **The courier** (`js/player/rig.js`) is the guide's jointed rig: two-part arms and legs that bend at real knees and elbows, a red cap whose brim flaps on a spring, a chest logo, white soles and an expressive face. The face focuses when running, grits its teeth at sprint, flashes shock on hard landings, goes dizzy after a splat and blinks. The pizza box has a hinged lid that flaps open on hard landings.
- **Carrying:** below 6 m/s the box is held in front with both hands IK'd onto its edges. Faster, in the air, wall sliding, vaulting, mantling and swimming, it rides up on the right palm (waiter carry), lagging and tilting on springs.
- **Locomotion** blends walk, jog, run, sprint and anime run by speed, driven by distance so the feet never slide. Under ~5 m/s the feet follow designed paths: planted at exactly the ground speed, rolling heel to toe, then a swing arc, with leg IK and a hips drop. Faster, it uses the guide's cycle with stance compression. On top: lean into acceleration and slopes, bank into turns, counter-swinging shoulders, a head that looks into turns, a brake pose for hard stops, and shuffling feet when turning on the spot.
- **Moves:**
  - **Jumps:** a take-off stretch, then air poses driven by vertical speed, arm windmills on long falls, and a squash plus springy recovery on landing.
  - **Double jump and roll:** a front flip around the hips; the roll is a forward roll around a lower pivot.
  - **Walls:** the wall kick (turning away over 180 ms, mirrored for walls on either side) and the wall slide (with a 12 Hz scrape jitter).
  - **Dash:** a stretch plus three fading after-images.
  - **Ground moves:** the slide (with steering lean), the vault (left hand planted on the obstacle top) and the mantle (hand on the ledge).
  - **Trouble:** the stumble; water (flailing with the pizza held up out of the water); ledge pops (legs tuck); step-ups (each foot keeps the step it stands on).
  - **Splat:** parts fly apart, bounce once and fade, a bone pile pops up, and the respawn pops in (scale 0 to 1.1 to 1).
- **Idle:** breathing, weight shifts, blinks and random fidgets every 6–10 s: look around, check the watch, spin the box on one finger, and stretch with the box overhead. Any input cancels them.
- **Transitions** use the guide's blend table and never pop. Chest, head and arms trail the hips by a frame or three (overlap), and impacts snap on purpose.
- **Blob shadow** under the courier on whatever is below.
- **Anim Lab** (`tools/animlab.html`, not linked from the game):
  - **Views and playback:** orbit, side, front, game camera and top views; 0.1x to 1x playback with frame stepping both ways.
  - **Moves and poses:** 21 scripted game moves (with obstacles), every recipe and every pose (mirror and carry options), and the idle fidgets.
  - **Treadmill:** speed, turn-rate, slope, carry and crouch controls.
  - **Overlays:** onion skin (2 and 4 frames either side), hand, foot and head trails, silhouette mode and a 40 px preview.
  - **Pose editor:** sliders for every joint, with Copy as JS.
  - **Model viewer:** every cast member, a whole-cast line-up, random pedestrians, faces, signature moves and props.
  - **Automatic checks:** joint ranges, sinking, foot sliding, hands in the torso, pose pops, squash volume and frame rate.
  - Screenshot button. Everything works by touch.

### Choices that fill gaps in, or differ from, the guide

Each of these was found by testing in the Anim Lab.

- **Shoulders use Euler order `XZY`, not `ZXY`.** With `ZXY`, `shoulderOut` turns inwards once an arm is above horizontal, so `victory`, `busted` and `takeoff` brought the hands together over (and through) the head instead of making a V. With `XZY` the guide's own numbers give the poses they describe. Thighs keep `ZXY`.
- **New joints `shoulderTwistL/R`** (upper arm twist). Without them a bent forearm can only point straight ahead.
- **Two-hand carry IKs the hands onto the box.** The `carryLow` numbers left the hands 0.16 m outside the box's edges.
- **No whole-pose damping.** The guide's final `dampPose(λ 20)` cut the sprint's leg swing to about 62% and lagged it by about 50°, which made the feet slide. State changes ease out the offset from the old pose instead (inertialization), and only the chest, head and arms lag, for overlap.
- **Walk cycle 1.1 m, thigh 26°** (was 1.5 m, 24°). Standing, these legs are fully straight, so a planted foot can only reach about ±0.27 m. A 0.75 m step made the feet slide or hover. The jog numbers already matched.
- **Running bob** is lowest at mid-stance (the walk keeps "just after contact"), and runs add a stance-knee compression, so the feet meet the ground without a hard clamp.
- **Ankle limits** of −60° (toes down) to +50° (toes up), soft. In the sprint's folded swing the "keep the foot level" formula asked for over 100°.
- **Roll** uses a lower tuck (`rollTuck`): around the 0.5 m pivot the standard tuck swept the body through the floor.
- **Landing squash** lasts 0.12 s (rule 10); the landing pose still recovers over 150 ms. Fast landings recover the legs smoothly so the stride isn't kicked.
- **Pose pops** are measured as a joint leaving its own path by more than 30° in a frame (excluding snaps). A smooth sprint knee turns 25–30° a frame.
- **Faces** are drawn 20% bigger than the guide's 36 × 56 px eyes; they read better on the big head.
- **Added poses:** `rollTuck`, `crouch`, `ledgeTuck`, `swim`, `checkWatch`, `boxSpin`, `stretch`, `laugh`. **Added recipes:** backflip, fist pump, thumbs up, shrug, wave, laugh, bow, busted and thief lunge (results screens, emotes and NPCs).

### Notes for later phases

- Phase 2 (pizza): `anim.box` holds the box springs; the throw and lob recipes are in `recipes.js` (`releaseAt` marks when the box leaves the hand). Hide the box with `anim.box.visible = false` (and `anim.opts.carry = false`) while it's thrown.
- Phase 5 (thieves, cops): build NPCs with `buildCastMember(entry)` and `new CharacterAnimator(rig, entry.anim)`. Feed it the same snapshot the courier gets (see the header of `animator.js`). Thieves and cops are separate meshes (about 50 draw calls each). Use the guide's rigid skinning before there are many of them.
- Phase 7b (pedestrians, traffic): `pedestrianEntry(seed)`, `makeCar`, `makePoliceCar` and `makeBMX`. Crowds need the guide's instanced crowd path.
- Phase 9: dust, sparks and speed trails are not in yet. The events they need (land, slide, wall kick, dash) are already sent.

## Fix: wall kicks and mantling feel

Playtest feedback: wall kicks and mantles felt sticky and often did something else. The changes below are in `player.js`, with the numbers in `CONFIG.PLAYER`.

- **Forgiving kick window:** a wall counts for a kick up to 0.55 m from your body (was 0.2 m), and for 0.15 s after you leave it. If you press Jump with a wall up to 1.2 m ahead, the press waits up to 0.15 s for you to reach it rather than spending your double jump (`wallKick.reach`, `graceTime`, `lookAhead`, `waitTime`).
- **Climb assist:** if you're pushing into a wall whose ledge is just out of mantle reach (up to 4 m above your feet), Jump does the double jump up so you can mantle, not a kick away. Push away from the wall, or let go of the stick, to kick (`wallKick.climbPush`, `climbExtra`).
- **Kick lock:** for 0.2 s after a kick, the stick can't pull you back towards the wall (`wallKick.controlLockTime`).
- **Ledge pop:** in the air, lips between 0.2 m and 1.2 m above your feet pop you straight up onto them at full speed, with no animation lock. This replaces the earlier 0.2 s low-ledge climb. The courier tucks its legs while the body catches up (`ledgePop`).
- **Mantles keep momentum:** a mantle remembers how fast you hit the wall and sends you on at that speed (3 m/s up to 15 m/s). It also grabs the ledge 0.3 m before you'd bump the wall, and a recent hit counts as pushing into it, so letting go of the stick on impact doesn't cancel it (`mantle.reach`, `recentImpact`, `exitMinSpeed`).
- **Queued jump:** Jump pressed during a mantle or vault now fires the moment it ends.
- **Firmer wall slide:** it needs the stick pushed more firmly into the wall (`wallSlide.minPush` 0.5 → 0.75), so brushing past a wall while falling doesn't slow you down.
- New event `PEVENT.LEDGE_POP` (value: height popped).

## Fix: loading after updates

- **Problem:** GitHub Pages lets browsers reuse files for 10 minutes. An iPad could mix old and new game files after an update (for example an old `touch.js` with a new `main.js`), and the game stopped before it started. `?v=2` didn't help, because it only refreshes the page, not the scripts.
- **`sw.js`:** a network-first service worker. Every load asks GitHub for each file (cheap when nothing changed). It keeps a copy of each file so the game also starts offline. `?nosw` in the link turns it off.
- **Loading screen:** it now stays up until the world is built. If anything fails, it shows the error, a hint and a Reload button instead of a blank screen.

## Phase 1: Player movement

**Status:** built. Test it on an iPad against the Phase 1 "Done when" list.

### What works

- `js/world/collision.js`: static boxes and ramps (wedges) in a 4 m spatial grid, plus water volumes. Ground, ceiling and nearest-wall checks, pushing a body out of walls, circle sweeps, overlap tests and raycasts, all without allocating.
- `js/player/player.js`: a kinematic controller run as a state machine (`ground`, `air`, `slide`, `dash`, `vault`, `mantle`, `roll`, `stumble`, `splat`, `water`) with every move in the SPEC.md table:
  - run, momentum sprint and anime run
  - jump with coyote time, jump buffer and early-release cut
  - double jump with a front flip; ground and air dash
  - slide (with downhill gain), slide jump and crouch walk
  - wall kick (no same wall twice in a row) and wall slide
  - step up, vault and mantle
  - roll, hard landing, splat with respawn at the last safe ground, and water with respawn on the nearest bank
  - movement moves in substeps of 0.2 m at most, so nothing tunnels at any speed
  - events (`player.on`) for the pizza, scoring and sound phases: hard landing and splat pass the pizza condition lost; water passes the heat lost
- `js/player/camera.js`: 5.5 m behind, aimed 1.8 m above the feet, drag to look (sensitivity and invert from settings), pitch -35° to 70°, re-centres behind you after 1.5 s, pulls in when a wall blocks it, FOV 70° widening to 85° at top speed.
- `js/player/rig.js`: blocky courier (red cap, red shirt with a pizza logo, dark trousers, pizza box carried at chest height) with toon shading and outlines. Procedural run, anime run, idle bob, front flip, wall-kick spin, slide, roll, dash stretch with 3 after-images, vault, mantle, wall slide, stumble, water flail, landing squash, and the splat gag (limbs fly off, bone pile).
- Touch button cluster (`js/input/touch.js`): Jump 120 px, Dash 88, Slide 88, Throw 96, Tool 1 and 2 (72, empty slots), a context Hide button (hidden until Phase 5), Pause 56 (top corner) and Emote (hidden until Phase 10). Buttons are hit-tested when a finger lands, so camera drags never press them. Standard and Wide presets ("auto" picks Wide on 13" iPads), the left-handed option mirrors everything, and the Slide button flashes a ring when a roll is needed. Dash greys out while unavailable.
- `js/input/actions.js`: button presses and releases are latched until a physics step has seen them; the stick becomes a camera-relative direction.
- Parkour Playground (`js/world/playground.js`) with signs at every station: vault runway (0.8 m and 1.2 m boxes), a 2 m mantle ledge, mantle ledges at 1.5, 2.0, 2.4 and 3.0 m, stairs with 0.45 m steps, slide bars and a tunnel with 1.0 m clearance, 15°, 25° and 35° ramps, a 10 m slide hill, 6 m wall-kick walls (plus a 12 m wall and a corner), a 40 m drop tower with boards at 5, 10 and 20 m and a kick chimney, rooftop gaps of 4, 6, 8 and 10 m, and a pool.
- Debug panel: Player section (state, speed, sprint, moves left, recent moves), teleports to every station, and Controls (layout preset, left-handed, slide hold or toggle, invert camera, camera follow, info bar). A movement info bar at the top shows state, speed in m/s and km/h, sprint level and moves left.
- Pause button pauses the game.

### Choices that fill gaps in SPEC.md

- **Early jump release:** the cut never happens sooner than 0.08 s after take-off, so a quick tap is a short hop (about 1 m) and holding gives the full 1.7 m.
- **Low ledges in the air:** a quick 0.2 s climb for lips 0.25 to 1.2 m above your feet. Without it you'd hang against a wall at chest height until enough of the ledge was above your feet for the 1.2 to 2.4 m mantle.
- **Over-speed on the ground:** extra speed (after a dash, slide or landing) bleeds off at 12 m/s² with the stick held, instead of the 40 m/s² braking used with no input.
- **Sharp turns:** turning more than 100° skids to a stop first (90 m/s²) and loses the sprint. Below 9 m/s the turn rate rises towards 720°/s.
- **Double jump steering:** the double jump points your speed where the stick points (`CONFIG.PLAYER.doubleJump.redirect`).
- **Sprint through the air:** jumping doesn't reset the sprint; landing below 75% of top speed does.
- **Gravity integration:** jumps use the average of each step's start and end speed, so the heights match SPEC.md exactly (10 m/s up = 1.67 m).

### Files added beyond the SPEC.md file list

| File | Why |
| --- | --- |
| `js/settings.js` | Live player settings with change listeners. Phase 8 saves them and adds the Settings screen. |
| `js/world/materials.js` | Toon gradient, outlines and the world-space measuring grid. |
| `js/world/builder.js` | Builds maps: colliders plus geometry merged per material. `city.js` can use it in Phase 3. |
| `js/world/playground.js` | The Parkour Playground. |

`js/world/testScene.js` from Phase 0 is deleted.

### Notes for later phases

- Phase 2: listen to `PEVENT.HARD_LANDING`, `SPLAT` and `WATER` for pizza condition and heat; call `player.refreshAirMoves()` on a pizza bounce. The Throw button already sends `actions.throw` (press, hold, release), and `setButtonLabel('throw', 'DELIVER')` changes its label.
- Phase 3: keep the playground reachable from the debug panel (`createPlayground(scene)` returns `{ collision, spawn, teleports, dispose }`).
- Phase 6: the tool buttons are drawn as empty dashed slots (`.btn-tool1`, `.btn-tool2` in `style.css`); give them icons and charges.
- Phase 8: the Settings screen writes to `settings` with `setSetting`, and the layout editor overrides button positions in `layoutButtons()`.

## Phase 0: Project setup

**Status:** built. Test it on an iPad against the Phase 0 "Done when" list.

### What works

- `index.html` with the iPad viewport (`viewport-fit=cover`, `user-scalable=no`), Apple Home Screen web-app tags, theme colour and icons.
- `manifest.json` with `"display": "fullscreen"`, landscape orientation and 180 px / 512 px placeholder icons.
- Three.js r187 saved in `/lib` (no CDN).
- `js/main.js`: boot, a fixed 60 Hz physics step with render interpolation, a 60 fps render cap (also on 120 Hz iPads), and the game-state machine (`boot`, `loading`, `playing`, `paused`).
- `js/config.js`: every tunable number for this phase.
- `js/input/touch.js`: floating joystick on the left 40% of the screen (80 px radius scaled by the UI scale, 10% dead zone, full speed past 85%), camera drag on the rest, every finger tracked by its touch ID, a three-finger tap gesture, and `bindTap()` for HTML buttons.
- Rotate-your-iPad screen (portrait) and the "Make Topping Speed full screen" screen (window narrower than 900 px). Both pause the game.
- Pauses on `visibilitychange` and `pagehide`, with a placeholder pause screen and Resume button.
- FPS counter (top-left) and a debug panel opened and closed with a three-finger tap. It shows frame rate, physics rate, game state, joystick direction, every tracked finger, screen and safe-area values, wake lock and audio state, and any errors.
- Browser gestures blocked: double-tap zoom, pinch zoom, scrolling, pull-to-refresh, text selection and long-press menus.
- UI scales from the window's shorter side (1.0 on a 10.2" iPad, 1.03 on 11", 1.26 on 13").
- Audio unlocks on the first tap and suspends while the app is hidden. Screen Wake Lock is requested on the first tap.
- Test scene: sunset sky dome (#FF9F68 to #6A4C93) with a low western sun, hemisphere light, distance fog, an anti-aliased ground grid, and a spinning toon-shaded test cube with an outline. The joystick slides the cube and dragging on the right orbits the camera.

### Files added beyond the SPEC.md file list

| File | Why |
| --- | --- |
| `lib/three.core.js` | Since r171, `three.module.js` imports this file, so both must sit in `/lib`. |
| `lib/three-LICENSE.txt` | Three.js MIT licence. |
| `fonts/` | Fredoka (SIL Open Font Licence), bundled as SPEC.md asks. |
| `js/platform.js` | iPad glue: orientation, narrow window, UI scale, safe areas, gesture blocking, visibility, wake lock. |
| `js/ui/fps.js` | FPS counter and frame stats. |
| `js/ui/debug.js` | Debug panel and on-screen error capture. Later phases add sections with `addSection()`. |
| `js/ui/screens/rotate.js`, `narrow.js` | The two system screens. |
| `js/world/sky.js` | Sky dome, sun, hemisphere light and fog. Phase 7a animates it over the shift. |
| `js/world/testScene.js` | Phase 0 test scene. Delete it when Phase 1 adds the Parkour Playground. |
| `.nojekyll` | Tells GitHub Pages to serve files as they are. |

Every other file in the SPEC.md list exists as an empty module, marked with the phase that builds it.

### Notes for later phases

- `js/ui/screens/pause.js` is a placeholder; Phase 8 replaces it with the full pause menu.
- `js/audio/sfx.js` only holds the audio unlock and a test beep; Phase 9 adds the sounds.
- Phase 1 hit-tests the button cluster in `touch.js` `onStart()` before the joystick and camera zones.
- `window.ToppingSpeed` exposes the config, state, input and Three.js objects for Safari's Web Inspector.

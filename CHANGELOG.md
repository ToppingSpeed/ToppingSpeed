# Changelog

Each build phase from SPEC.md adds an entry here, so a new chat knows what's done.

## Fix: Phase 2 playtest feedback

- **Throws keep your momentum.** At a full sprint the box only landed about 12 m out. You ran past it while it hovered, then it took almost 3 s to chase you down.
  - **Distance:** the box still flies for the same 0.625 s, but moving fast it goes further. It lands where you'll be 0.3 s after it starts hovering, so you can always catch it and jump on it. That's about 17 m at a full sprint (`throw.reachIn`, `throw.maxDistance` 26 m). Standing and running it's the spec's 10 m, as before.
  - **Return:** the box flies back 20 m/s (30 m/s far away) faster than you're running, so it catches you at any speed.
- **More leniency on the Pizza Step:**
  - **Radius:** the bounce counts within 1.15 m of the box (was 0.95).
  - **Late landings:** feet up to 0.35 m under its top still bounce (was 0.12).
  - **Top of a jump:** you bounce while rising slowly (under 2 m/s), so a jump that only just reaches the box counts.
  - **Landing assist:** reaches further (3.2 m, was 2.4) and drifts you up to 7 m/s (was 4).
  - **Result:** the timing window for a running Pizza Step is about 0.37 s (was 0.3 s), and about 0.35 s at a sprint (was 0.1 s). In scripted tests, a double bounce in one airtime worked with 19 of 27 input timings (was 12).
- **Pop-ups stack.** "PIZZA STEP!" and "−3 CONDITION" arrive together on every bounce and used to cover each other. Pop-ups that arrive together now take separate lanes (`hud.js`).

## Phase 2: The pizza

**Status:** built. Test it on an iPad against the Phase 2 "Done when" list.

### What works

- `js/pizza/pizza.js`: the pizza as a state machine (`none`, `carried`, `windup`, `out`, `hover`, `drop`, `return`, `lobWindup`, `lob`, `ground`, `handoff`), run in the fixed 60 Hz step. Every number is in `CONFIG.PIZZA`.
  - **Pick-up:** run over a pick-up pad at any speed. You get a fresh pizza (heat 100, condition 100) when you don't already have one.
  - **Throw (tap Throw):** the box leaves the hand 110 ms into the throw (the guide's `throw` recipe), spins flat at 16 m/s for 10 m (further when you're moving fast; see the fix above) and hovers for 0.6 s. It then homes back at 20 m/s (30 m/s if you're over 25 m away) and catches with a squash. Thrown in the air it aims 20° down, so it hovers below your feet. If it hits a wall it drops for 0.3 s, then returns. You run 10% faster while it's out. There's a 0.4 s cooldown after a catch. It skims up slopes and over water.
  - **Pizza bounce:** land on the box while it's flying out or hovering. You launch at 12 m/s, your double jump and air dash come back, and it costs 3 condition ("PIZZA STEP!"). There's a maximum of 2 bounces per airtime, and the box then flies back to your hands.
  - **Targets:** bells, buttons and breakables register as `pizza.targets` (`{ x, y, z, radius, hit() }`). A flying box triggers each one once per throw. The playground has a test bell.
  - **Delivery throw:** within 30 m of a customer's door, with line of sight, the door outline glows, its delivery ring brightens and Throw turns into a green, glowing **DELIVER**.
    - **Aim:** hold it to aim. The camera goes over the shoulder (3 m, FOV 60°), the courier holds the lob wind-up and turns to the target, and a dotted arc and landing ring show where it'll land. The ring turns green when the lob will deliver. Slide your thumb to aim: up is further, sideways is across.
    - **Lob:** let go and the box lobs along the arc (it leaves the hands 90 ms into `lobRelease`). Landing in, or dropping into, the 2.5 m zone completes the delivery. Style is metres thrown × 5, ×1.5 if thrown mid-air or within 0.6 s of a wall kick.
    - **Miss:** a miss lies on the ground. Run over it to grab it, or after 3 s it flies back with −10 condition.
  - **Hand delivery:** walk or run into the zone under 12 m/s. The customer takes it in 0.3 s, the door swings open and the ring flashes green.
  - **Heat and condition:**
    - **Heat:** drops 1.2 per second while you have a pizza, and falling in water costs 30 (thrown boxes too).
    - **Condition:** a hard landing costs 10, a splat 35, a wall slam above 12 m/s 5, and each bounce 3. Damage only counts while it's in your hands.
    - **Zero:** either reaching 0 shows "PIZZA RUINED!" or "PIZZA WENT COLD!" and the pizza is gone. Phase 4 makes this a strike.
  - Events for later phases: `pizza.on((type, value) => ...)`, see `PZEVENT`.
- `PizzaView` (same file) draws it:
  - **Thrown box:** the box out in the world, with a blob shadow. It's drawn 1.3× bigger and tipped towards the camera so it reads from 10 m; collisions are unchanged.
  - **Aim preview:** the arc dots (one `InstancedMesh`) and the landing ring.
  - **Bounces:** a placeholder ring burst on each bounce.
  - **Courier:** it drives the throw, lob, aim and catch animations.
- **Courier animation** (`js/anim/animator.js`), following the guide's action table:
  - `setHolding(on)`: while the box is out, the carry blends to locomotion arms over 0.15 s, and back on a catch or pick-up.
  - `playUpper('throw' | 'lobRelease')`: an upper-body recipe layer. The legs keep running; standing still, the lob also dips the hips and rises onto the toes.
  - `setAim(on, point)`: holds `lobWindup` with a 1 Hz bob, the head and body turning to the aim point.
  - `setCatchReady(on)` and `catchBox()`: the `catch` pose 100 ms before the box arrives, then the box squashes 1.2 / 0.8 and springs back while the arms dip.
  - The box rides in the throwing hand through the wind-up, and between both hands while aiming.
  - The pizza bounce snaps into the rising pose with a stretch.
  - Faces: focused while throwing and aiming, happy on a delivery, sad when it's ruined.
- **HUD** (`js/ui/hud.js`):
  - **Pizza status widget:** bottom-centre. A box icon with a condition bar and a heat thermometer, steam above 70 heat and cracks under 30 condition. An "OUT" tag shows while it's thrown, a bar flashes under 20, and a hint line sits above it.
  - **Messages:** big centre text ("DELIVERED!", "PIZZA RUINED!") and small rising pop-ups ("PIZZA STEP!", "9.8 m THROW +49", "−10 CONDITION").
- **Camera** (`js/player/camera.js`): aim mode with `setAim(active, yaw)`. It blends in and out, turns to the aim point, and keeps the shoulder offset out of walls.
- **World objects** (`js/world/objects.js`): `makePickupPad` (glowing disc with a spinning box over it), `makeCustomerDoor` (door on a hinge, house number, glowing outline, delivery ring, `celebrate()`) and `makeBell`.
- **Parkour Playground:**
  - **Pad:** a pick-up pad just ahead of the spawn.
  - **Bell:** a test bell to its east.
  - **Pizza Step sign:** explains the bounce.
  - **Delivery street:** south past the pool. It has a street door (No. 12) and a porch door 3 m up (No. 14A), to throw up to.
  - **Teleports:** Pick-up pad, Delivery street (out of range), Street door and Porch door.
- **Debug panel:**
  - **Pizza section:** state, heat, condition, bounces this jump, the door in range, and deliveries with the last throw's metres and style.
  - **Pizza tools:** New pizza, Remove pizza, Heat −25 and Condition −25.
  - **Recent moves:** the list shows pizza events.
- **Anim Lab:** five new moves: Pizza throw (running) + catch, Pizza throw (standing) + catch, Pizza throw (in the air) + bounce, Delivery throw (aim, lob) and Delivery throw (running).

### Choices that fill gaps in, or differ from, SPEC.md

Each was found by scripted play-testing in a browser.

- **Ground throws glide down to waist height** (0.9 m) over their 10 m (about 2°), instead of flying level at chest height. At 1.25 m the box top sat only 0.4 m under the jump's apex, and a Pizza Step needed near frame-perfect timing.
- **Landing assist:** falling onto the box from close by, you drift towards it if you'd otherwise just miss. Nothing changes when you're on target. (Numbers in the fix above.)
- **After a bounce the box flies straight back** (like a cap after a cap jump). A second bounce in the same airtime is a combo: bounce, throw again at the top, double jump, dash onto it.
- **Recall:** tap Throw while the box is out to call it straight back.
- **The returning box flies through walls** (it homes straight in), so it can't get stuck.
- **Throw direction:** where the stick points if it's pushed past halfway, otherwise the way you face.
- **Quick tap of Deliver** (under 0.2 s) lobs straight at the door, so you can deliver mid-air (and get the ×1.5) with one thumb.
- **The delivery zone is a cylinder:** 2.5 m across the floor, from 0.6 m below it to 2.6 m above. A lob that drops into it on the way down counts (the customer catches it), and so does one that bounces off the house into it.
- **Lob flight:** gravity 25 m/s² (a little floatier than you), flight time 0.55 s + 0.026 s per metre.
- **The guide's `throwRelease` and `throwFollow` right arms are retuned** for the rig's XZY shoulders (fwd 90 / out −25 and fwd 78 / out −5). With the guide's out 70 / 95, the arm swung out behind the courier.
- **Standing aim and lob only dip the hips and roll the ankles;** the foot IK bends the knees. Taking the whole `lobWindup` lower body made planted feet slide (1.3 m/s in the Anim Lab).
- **A throw starts from the arms as they're seen** (hands IK'd onto the box). Starting from the un-IK'd pose made a 58° elbow pop.

### Hooks added to earlier files

| File | Hook |
| --- | --- |
| `js/player/player.js` | `speedMul` (run top speed multiplier), `pizzaBounce(topY, speed)`, `PEVENT.WALL_HIT` (value: speed into the wall, sent from 4 m/s; Phase 9 can thud and shake on it), `PEVENT.PIZZA_BOUNCE` |
| `js/input/touch.js`, `js/input/actions.js` | `dragX` / `dragY` on a held button: how far the thumb has slid since it landed |
| `js/player/camera.js` | `setAim(active, yaw)` |
| `js/anim/animator.js` | `setHolding`, `playUpper`, `setAim`, `setCatchReady`, `catchBox`, and pizza events for the Anim Lab |
| `js/anim/poses.js` | `throwRelease`, `throwFollow` right arms (see above) |

### Notes for later phases

- **Phase 3:**
  - **Stops:** build pick-up pads and doors with `makePickupPad` and `makeCustomerDoor` (`js/world/objects.js`), and hand them over with `pizza.setStops(pads, doors, targets)`. A door object has `x, y, z` (the zone centre on the floor), `radius`, `handX/Y/Z` and `celebrate()`.
  - **Door checks:** `updateDoors()` checks line of sight to every door each step. With 45+ doors, pass only the current order's door (Phase 4).
- **Phase 4:**
  - **Events to score:** `DELIVERED` (`{ method, metres, style, bonus, midAir, afterKick, heat, condition, door }`), `RUINED` (a strike), `BOUNCE` (+40 style "Pizza Step"), `DAMAGE`, `SOGGY`.
  - **HUD:** `hud.js` has the pizza status, `showBigText` and `showPop`.
  - **Hot and Fresh:** read `pizza.heat` on delivery.
- **Phase 5:**
  - **Thief stuns:** a thief can register as a target (`hit()` stuns it for 1.5 s).
  - **Stealing:** stealing a hovering box (`state` `hover` or `out`) needs a `steal()` (not built yet).
  - **Tug:** a tug costs `pizza.damage(15)`.
- **Phase 6:** Bouncy Box sets `pizza.extraBounces = 1`.
- **Phase 7b:** Fragile sets `pizza.allowThrow = false` (no throws or bounces) and `pizza.damageMul = 2`. The Big Order stack (`makeBoxStack` in `js/anim/props.js`) isn't wired in yet.
- **Phase 9:**
  - **Sounds:** `THROW`, `RELEASE`, `CATCH`, `BOUNCE`, `DELIVERED` and `PEVENT.WALL_HIT`; a whirr loop while `pizza.isOut`.
  - **Effects:** the cheese-yellow ribbon trail and steam off a hot box. The ring burst in `PizzaView` is a placeholder to restyle.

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

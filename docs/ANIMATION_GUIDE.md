# Topping Speed: Animation & Character Guide for Claude

Nov 30, 2026 · @Harry Greenhalgh

## How to use this guide

You can't permanently train Claude, but it learns from whatever is in the conversation. Attaching this guide every time it touches characters or animation works like training: it gets the rig, the numbers, the poses and the rules instead of guessing.

1. Export this doc as Markdown and save it as `ANIMATION_GUIDE.md`. Also keep a copy in the repo at `/docs/ANIMATION_GUIDE.md`.
2. Attach it together with `SPEC.md` for Phases 1, 2, 5, 7b and 9, and for any fix to a character, model or animation. In a Claude Project, put both files in the project's knowledge so they're always there.
3. Ask for the Anim Lab page first (see "The Anim Lab") and test every animation there at 0.25x speed before it goes into the game.
4. Give feedback with a screenshot or a short iPad screen recording plus words from the feedback table below. Claude can look at images.
5. Fix one animation per message. Big "make it all better" requests get vague results.

**Prompt: new or reworked animation**

```
Read ANIMATION_GUIDE.md fully before writing any code. Follow its rig, sign conventions, pose library and golden rules exactly.
Task: build <animation name> for Topping Speed.
Before coding, write a short plan: (1) the key poses with times in ms, (2) which joints move in each, (3) the easing between them, (4) what overlaps or follows through, (5) what snaps on purpose.
Then implement it with applyPose / the pose library, add it to the Anim Lab, and tell me exactly what to look for when I test it at 0.25x.
```

**Prompt: new character or prop model**

```
Read ANIMATION_GUIDE.md. Build <character or prop> with the model helpers and style rules.
Before coding, list every part: name, size in metres, rounded radius, colour (hex), parent joint and offset.
The silhouette must read clearly at 40 px tall. Add it to the Anim Lab model viewer with a turntable.
```

**Prompt: fixing something that looks wrong**

```
Here is a screenshot/recording of <animation> at 0.25x. Problem: <words from the feedback table>.
Compare it with the guide's pose library and recipe for this move, list which joint values or timings are wrong, then change only those.
```

**Feedback words** (say these instead of "it looks bad"):

| What you see | Say |
| --- | --- |
| Stiff, robotic | "Needs easing and overlap: parts shouldn't all move at once" |
| Floaty, slow-motion feel | "Timing too slow: shorten it and add weight" |
| Pose suddenly jumps | "Pose pop: blend this transition over 0.1 s" |
| Feet skate along the ground | "Foot sliding: stride doesn't match speed" |
| No weight on jumps and landings | "Needs anticipation, stretch on takeoff and squash on landing" |
| Knees or elbows bend the wrong way | "Sign error on the knee/elbow: use the sign-safe pose helper" |
| Arms go through the body or the box | "Interpenetration: spread the arms" |
| Limbs spin around their middle | "Pivot error: rotate at the joint, not the mesh centre" |
| Twitching or shaking | "Jitter: damp the targets with dt" |
| Same every time, lifeless | "Add variation and secondary motion" |
| Can't tell what's happening at speed | "Silhouette unclear: exaggerate the pose" |

## The 25 golden rules

Claude: read these before every character or animation task, and check your work against them before saying it's done.

1. **Rotate at the joint.** Every limb is a Group placed at its joint; the mesh hangs off it, offset by half its length. Never rotate a mesh around its own centre.
2. **Use the sign-safe pose helper.** Set poses in anatomical degrees with `applyPose`; never type raw `rotation.x` values for limbs.
3. **Everything uses `dt`.** No motion may depend on frame rate. Use exponential damping, never `lerp(x, target, 0.1)` per frame.
4. **Never pop.** Every pose change blends over 0.05-0.2 s, except deliberate one-frame snaps on impacts (landing, dash, wall kick, hits).
5. **Ease everything.** No linear motion on bodies. Use the easing and spring functions in the math toolbox.
6. **Responsiveness beats realism.** The player's character reacts on the first frame of input. Player anticipation lives inside the first 50-80 ms, or only in the pose, never as a delay.
7. **Telegraph enemies.** Thieves and cops wind up for 150-300 ms before lunging, so players can react.
8. **Hips lead, limbs follow.** Move the hips and body first; chest, head and arms follow 1-3 frames later (overlap).
9. **Arcs, not straight lines.** Hands, feet and head travel on curves.
10. **Squash and stretch keep volume.** Scale x times y times z stays about 1. Keep squash under 18% and shorter than 0.12 s.
11. **Exaggerate 25%.** Real-life angles look weak on a small screen behind a chase camera.
12. **Contrast in timing.** Fast actions, then brief holds (2-4 frames) on extreme poses.
13. **Break symmetry.** Arms and legs never mirror exactly; vary by 5-10% and tilt the head slightly.
14. **Silhouette test.** Every key pose must read as a solid black shape 40 px tall.
15. **Stride matches speed.** The run cycle advances with distance travelled, never with time, so feet don't slide.
16. **Joints have limits.** Knees bend backwards only (0-150°), elbows forwards only (0-150°). Clamp them.
17. **Counter-motion.** Arms swing against the legs; shoulders twist against the hips.
18. **Lean into it.** Lean forward when accelerating, back when braking, and bank into turns.
19. **Loose parts lag.** Cap brim, hood, pizza box and hair use springs (secondary motion).
20. **Layer, don't replace.** Locomotion base, then upper-body override (carry, throw), then additive details (breathing, flinches), then IK fix-ups.
21. **Poses are data.** Keep poses in the pose library tables, not scattered through code.
22. **Test in the Anim Lab first**, at 0.25x speed, with onion skin and the treadmill, before wiring it into gameplay.
23. **No allocations in the loop.** Reuse vectors, quaternions, geometries and materials.
24. **Faces carry life.** Eyes, blinks and expression swaps add more life than extra polygons.
25. **Use the numbers in this guide.** If unsure, copy the guide's values instead of inventing new ones, then tune in the Anim Lab.

## Why AI-made animation looks bad

Almost every problem comes from a short list of mistakes. Check this table first when something looks wrong.

| Symptom | Cause | Fix |
| --- | --- | --- |
| Limbs spin around their middle | The mesh was rotated instead of a joint group | Put a Group at the joint, offset the mesh by half its length, rotate the Group |
| Knees bend forwards like a bird's | Sign error on `rotation.x` | Use `applyPose`; knees are flex angles 0-150° |
| Robotic, stiff movement | Linear interpolation, everything moving in sync | Easing, springs, and 1-3 frame offsets between body parts |
| Floaty jumps | Slow timing, symmetric arcs, no squash | Gravity 30 m/s², faster falls, takeoff stretch and landing squash |
| Feet slide on the ground | Cycle driven by time instead of distance | Advance the phase by `speed * dt / cycleLength` |
| Poses pop when states change | Instant pose swap | Blend 0.05-0.2 s; damp the final pose |
| Different feel at 60 vs 120 fps | Fixed per-frame lerp factor | `THREE.MathUtils.damp(x, y, lambda, dt)` |
| Character spins the long way round when turning | Raw angle subtraction | Shortest-angle wrap (`angleDelta`), quaternion slerp |
| Arms pass through the torso or box | Zero abduction, no spacing | 8-15° shoulder abduction; carry pose numbers from the library |
| Character floats or sinks | Pivot at body centre | Root pivot at the soles of the feet (y = 0 = ground) |
| Front flip rotates around the feet | Wrong pivot | Flip pivot at the centre of mass, 0.9 m up |
| Lifeless when standing still | No idle motion | Breathing, weight shifts, blinks, glances, idle fidgets |
| Body looks sheared or skewed | Non-uniform scale on a parent of rotated limbs | Squash only on the dedicated squash group, small and brief |
| Gaps or cracks at joints when bending | Parts end exactly at the joint | Overlap every part 0.02 m past its joint; rounded ends |
| Pizza box floats in front of the hands | Box not attached to the rig | Box on a socket in the chest; hands posed or IK'd onto its edges |
| Camera shakes with every step | Camera parented to a bone | Camera follows the root with damping, never a bone |
| Can't read the action at speed | Small, realistic poses | Exaggerate 25%, check the silhouette |

## The rig: coordinates, hierarchy and poses

The courier is a 1.8 m blocky character with two-part arms and legs (upper, lower, hand/foot), built from joint Groups so every bend happens at a real joint.

**Coordinate rules:**

- Units are metres; +Y is up.
- The character faces its local **+Z**. Its left hand is on local **+X**.
- Turn the character with `character.rotation.y = Math.atan2(dir.x, dir.z)`, damped with `dampAngle`.
- Root origin = between the soles of the feet, so y = 0 is exactly the ground.
- Set `rotation.order = 'YXZ'` on the root, hips, spine, chest and head, and `'ZXY'` on shoulders and thighs. The pose numbers in this guide assume these orders.

**Hierarchy** (every name is a Group, or a Bone when rigid-skinned; meshes hang off them):

```
character            world position + yaw only (driven by gameplay)
└─ squash            squash & stretch scale (pivot at the feet)
   └─ flip           position.y = 0.9 (centre of mass): flips and rolls rotate here
      └─ body        position.y = -0.9 (cancels flip offset)
         └─ hips     y 0.72: bob, sway, bodyPitch, bodyRoll
            ├─ spine            y +0.08: lean, side bend, twist
            │  └─ chest         y +0.30: counter-twist, breathing
            │     ├─ neck       y +0.22
            │     │  └─ head    y +0.04: look-at, nods  (head mesh, face, cap, capBrim spring)
            │     ├─ shoulderL  x +0.33, y +0.18
            │     │  └─ elbowL  y -0.28
            │     │     └─ wristL  y -0.26  (hand)
            │     ├─ shoulderR  x -0.33, y +0.18  (mirror)
            │     └─ boxAnchor  z +0.34, y +0.02: the pizza box lives here (damped to carry targets)
            ├─ thighL   x +0.12, y -0.02
            │  └─ kneeL    y -0.33
            │     └─ ankleL  y -0.31  (foot)
            └─ thighR   x -0.12, y -0.02  (mirror)
```

Resulting heights when standing: hip joints 0.70 m, knees 0.37 m, ankles 0.06 m, shoulders 1.28 m, elbows 1.00 m, wrists 0.74 m, head base 1.36 m, top of cap about 1.83 m.

**Part sizes** (rounded boxes; every limb part overlaps 0.02 m past its joint so bends never show a gap):

| Part | Size w x h x d (m) | Corner radius | Parent | Mesh offset |
| --- | --- | --- | --- | --- |
| Pelvis | 0.40 x 0.18 x 0.26 | 0.05 | hips | y +0.02 |
| Belly | 0.44 x 0.30 x 0.27 | 0.06 | spine | y +0.15 |
| Chest | 0.50 x 0.26 x 0.29 | 0.07 | chest | y +0.10 |
| Neck | 0.12 x 0.10 x 0.12 | 0.03 | neck | y +0.05 |
| Head | 0.42 x 0.42 x 0.40 | 0.09 | head | y +0.21 |
| Upper arm | 0.15 x 0.30 x 0.15 | 0.05 | shoulder | y -0.13 |
| Forearm | 0.14 x 0.28 x 0.14 | 0.05 | elbow | y -0.12 |
| Hand | 0.13 x 0.12 x 0.13 | 0.04 | wrist | y -0.05 |
| Thigh | 0.19 x 0.35 x 0.19 | 0.06 | thigh | y -0.155 |
| Shin | 0.17 x 0.33 x 0.17 | 0.05 | knee | y -0.145 |
| Foot | 0.17 x 0.08 x 0.27 | 0.03 | ankle | y -0.02, z +0.05 |
| Cap crown | 0.44 x 0.12 x 0.42 | 0.06 | head | y +0.42 |
| Cap brim | 0.30 x 0.03 x 0.18 | 0.015 | capBrim (spring, at head z +0.20, y +0.38) | z +0.08 |

**Sign conventions.** Poses use anatomical degrees, so nobody has to remember which way `rotation.x` goes:

| Pose value | Positive means | Applied as |
| --- | --- | --- |
| `hipFwdL/R`, `shoulderFwdL/R` | Limb swings forward (towards +Z) | `rotation.x = -deg` |
| `hipOutL/R`, `shoulderOutL/R` | Limb moves out, away from the body | Left `rotation.z = +deg`, right `rotation.z = -deg` |
| `kneeL/R` | Knee bends (shin goes back); never negative | `rotation.x = +deg` |
| `elbowL/R` | Elbow bends (forearm comes forward); never negative | `rotation.x = -deg` |
| `ankleUpL/R` | Toes lift | `rotation.x = -deg` |
| `spineFwd`, `chestFwd`, `bodyPitch` | Lean forward | `rotation.x = +deg` |
| `headDown` | Chin down | `rotation.x = +deg` |
| `spineTwist`, `chestTwist`, `headYaw` | Turn to the character's left | `rotation.y = +deg` |
| `spineSide`, `bodyRoll`, `headTilt` | Lean to the character's right | `rotation.z = +deg` |
| `hipsY`, `hipsZ` | Hips move up / forward (metres) | added to hips position |

Foot-flat rule: to keep a planted foot level, `ankleUp = -(hipFwd - knee)`.

**Pose code** (`/js/anim/pose.js`):

```js
export const DEG = Math.PI / 180;
export const JOINTS = [
  'hipsY','hipsZ','bodyPitch','bodyRoll',
  'spineFwd','spineSide','spineTwist','chestFwd','chestTwist',
  'headDown','headYaw','headTilt',
  'shoulderFwdL','shoulderOutL','elbowL','shoulderFwdR','shoulderOutR','elbowR',
  'hipFwdL','hipOutL','kneeL','ankleUpL','hipFwdR','hipOutR','kneeR','ankleUpR',
];
export const makePose = (p = {}) => { const o = {}; for (const j of JOINTS) o[j] = p[j] ?? 0; return o; };

export function applyPose(r, p) {
  r.hips.position.set(0, 0.72 + p.hipsY, p.hipsZ);
  r.hips.rotation.set(p.bodyPitch * DEG, 0, p.bodyRoll * DEG);
  r.spine.rotation.set(p.spineFwd * DEG, p.spineTwist * DEG, p.spineSide * DEG);
  r.chest.rotation.set(p.chestFwd * DEG, p.chestTwist * DEG, 0);
  r.head.rotation.set(p.headDown * DEG, p.headYaw * DEG, p.headTilt * DEG);
  limb(r.shoulderL, r.elbowL, p.shoulderFwdL, p.shoulderOutL, p.elbowL, +1, true);
  limb(r.shoulderR, r.elbowR, p.shoulderFwdR, p.shoulderOutR, p.elbowR, -1, true);
  limb(r.thighL, r.kneeL, p.hipFwdL, p.hipOutL, p.kneeL, +1, false);
  limb(r.thighR, r.kneeR, p.hipFwdR, p.hipOutR, p.kneeR, -1, false);
  r.ankleL.rotation.x = -p.ankleUpL * DEG;
  r.ankleR.rotation.x = -p.ankleUpR * DEG;
}

function limb(upper, lower, fwd, out, flex, side, isArm) {
  upper.rotation.x = -fwd * DEG;
  upper.rotation.z = side * out * DEG;
  const f = Math.min(150, Math.max(0, flex));   // joint limits
  lower.rotation.x = (isArm ? -f : f) * DEG;    // elbows bend forward, knees bend back
}

export function lerpPose(out, a, b, t) { for (const j of JOINTS) out[j] = a[j] + (b[j] - a[j]) * t; return out; }
export function dampPose(cur, target, lambda, dt) {
  const k = 1 - Math.exp(-lambda * dt);
  for (const j of JOINTS) cur[j] += (target[j] - cur[j]) * k;
}
export function mirrorPose(p) {
  const m = makePose(p);
  for (const j of JOINTS) {
    if (j.endsWith('L')) { m[j] = p[j.slice(0, -1) + 'R']; m[j.slice(0, -1) + 'R'] = p[j]; }
  }
  for (const j of ['spineTwist','chestTwist','headYaw','spineSide','bodyRoll','headTilt']) m[j] = -p[j];
  return m;
}
```

## Building good-looking characters and props from code

Chunky, rounded, toy-like shapes with toon shading, dark outlines and expressive faces look far better than detailed geometry, and they're cheap on an iPad.

**Style rules:**

- Rounded boxes everywhere (`RoundedBoxGeometry`, 2 segments, corner radius 15-25% of the smallest side). Sharp boxes only for buildings.
- Big head: about 23% of body height (0.42 of 1.8 m). Big hands and feet read better than realistic ones.
- 3-4 colours per character plus skin, with one strong accent colour.
- Each role gets a unique silhouette: courier = cap + box; thieves = hoods and hunched backs; cops = peaked hat and broad shoulders.
- Toon shading: `MeshToonMaterial` with a 3-step gradient map. Never pure black in the shade; the darkest band stays around 35-40% brightness.
- Dark outlines (inverted hull, colour #1B1420, 0.018 m thick) on characters, the pizza box and pickups only, not on buildings.
- Faces: a decal with eyes, brows and a mouth; blink every 2-5 s; swap expressions with gameplay events.
- Renderer: `outputColorSpace = THREE.SRGBColorSpace`, `toneMapping = THREE.NoToneMapping` (keeps toon colours punchy). Canvas textures use `colorSpace = THREE.SRGBColorSpace`.
- Lighting: one `HemisphereLight` (sky #FFE8D6, ground #6A4C93, intensity 0.9) plus one `DirectionalLight` sun (#FFD6A5, intensity 1.6) for shadows.
- Blob shadow under every character: a soft dark circle on the ground that shrinks and fades with height (scale 1.0 at 0 m to 0.5 at 6 m; opacity 0.35 to 0.15). It makes jumps readable even when real shadows are off.
- Decals sit 0.002 m in front of their surface with `polygonOffset` to avoid z-fighting.
- Cache every geometry and material; never create them per character or per frame.

**Helper code** (`/js/anim/build.js`; save the `RoundedBoxGeometry` and `BufferGeometryUtils` addons from the same Three.js version into `/lib/addons/`):

```js
import * as THREE from '../../lib/three.module.js';
import { RoundedBoxGeometry } from '../../lib/addons/geometries/RoundedBoxGeometry.js';

const geoCache = new Map(), matCache = new Map();
const GRADIENT = (() => {
  const t = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x1b1420, side: THREE.BackSide });

export function toon(hex) {
  if (!matCache.has(hex)) matCache.set(hex, new THREE.MeshToonMaterial({ color: hex, gradientMap: GRADIENT }));
  return matCache.get(hex);
}
export function joint(parent, name, x = 0, y = 0, z = 0, order = 'YXZ') {
  const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); g.rotation.order = order;
  parent.add(g); return g;
}
export function part(parent, w, h, d, hex, { x = 0, y = 0, z = 0, r = 0.05, outline = true } = {}) {
  const key = `${w}|${h}|${d}|${r}`;
  if (!geoCache.has(key)) geoCache.set(key, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)));
  const geo = geoCache.get(key);
  const mesh = new THREE.Mesh(geo, toon(hex));
  mesh.position.set(x, y, z); mesh.castShadow = true; parent.add(mesh);
  if (outline) {                                   // inverted hull: same shape, slightly bigger, back faces only
    const t = 0.018, o = new THREE.Mesh(geo, OUTLINE);
    o.scale.set((w + 2 * t) / w, (h + 2 * t) / h, (d + 2 * t) / d);
    mesh.add(o);
  }
  return mesh;
}

export function buildCharacter(look = {}) {
  const L = { skin: 0xf2c79e, shirt: 0xe63946, sleeve: 0xe63946, pants: 0x2b2d42, shoes: 0x1d1d1d,
              cap: 0xe63946, width: 1, ...look };
  const r = {};
  r.character = new THREE.Group();
  r.squash = joint(r.character, 'squash');
  r.flip = joint(r.squash, 'flip', 0, 0.9, 0);
  r.body = joint(r.flip, 'body', 0, -0.9, 0);
  r.hips = joint(r.body, 'hips', 0, 0.72, 0);
  part(r.hips, 0.40 * L.width, 0.18, 0.26, L.pants, { y: 0.02 });
  r.spine = joint(r.hips, 'spine', 0, 0.08, 0);
  part(r.spine, 0.44 * L.width, 0.30, 0.27, L.shirt, { y: 0.15, r: 0.06 });
  r.chest = joint(r.spine, 'chest', 0, 0.30, 0);
  part(r.chest, 0.50 * L.width, 0.26, 0.29, L.shirt, { y: 0.10, r: 0.07 });
  r.neck = joint(r.chest, 'neck', 0, 0.22, 0);
  part(r.neck, 0.12, 0.10, 0.12, L.skin, { y: 0.05, r: 0.03, outline: false });
  r.head = joint(r.neck, 'head', 0, 0.04, 0);
  part(r.head, 0.42, 0.42, 0.40, L.skin, { y: 0.21, r: 0.09 });
  r.face = addFace(r.head);
  if (L.cap !== null) {
    part(r.head, 0.44, 0.12, 0.42, L.cap, { y: 0.42, r: 0.06 });
    r.capBrim = joint(r.head, 'capBrim', 0, 0.38, 0.20);
    part(r.capBrim, 0.30, 0.03, 0.18, L.cap, { z: 0.08, r: 0.015 });
  }
  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R', sx = 0.33 * L.width;
    const sh = r['shoulder' + k] = joint(r.chest, 'shoulder' + k, sx * s, 0.18, 0, 'ZXY');
    part(sh, 0.15, 0.30, 0.15, L.sleeve, { y: -0.13 });
    const el = r['elbow' + k] = joint(sh, 'elbow' + k, 0, -0.28, 0);
    part(el, 0.14, 0.28, 0.14, L.skin, { y: -0.12 });
    const wr = r['wrist' + k] = joint(el, 'wrist' + k, 0, -0.26, 0);
    part(wr, 0.13, 0.12, 0.13, L.skin, { y: -0.05, r: 0.04 });
    const th = r['thigh' + k] = joint(r.hips, 'thigh' + k, 0.12 * s, -0.02, 0, 'ZXY');
    part(th, 0.19, 0.35, 0.19, L.pants, { y: -0.155, r: 0.06 });
    const kn = r['knee' + k] = joint(th, 'knee' + k, 0, -0.33, 0);
    part(kn, 0.17, 0.33, 0.17, L.pants, { y: -0.145 });
    const an = r['ankle' + k] = joint(kn, 'ankle' + k, 0, -0.31, 0);
    part(an, 0.17, 0.08, 0.27, L.shoes, { y: -0.02, z: 0.05, r: 0.03 });
  }
  r.boxAnchor = joint(r.chest, 'boxAnchor', 0, 0.02, 0.34);
  return r;
}
```

**Face decal.** A 256 x 256 canvas texture on a 0.30 m plane, 0.002 m in front of the head's front face (`z = 0.202`, `y = 0.20` inside the head joint), using `MeshBasicMaterial` with `alphaTest: 0.5`. Draw: two tall rounded black eyes (36 x 56 px) with a white highlight dot, short brows, and a mouth line. For crowds, use one shared expression atlas (4 x 2 faces) and change UV offsets instead of redrawing.

| Expression | Eyes | Brows | Mouth | When |
| --- | --- | --- | --- | --- |
| Neutral | Tall ovals | Flat | Small line | Idle, walking |
| Focused | Slightly narrowed | Angled down to the centre | Flat, firm | Running, aiming |
| Determined | Narrowed | Strongly angled | Grit-teeth rectangle | Sprinting, anime run |
| Happy | Upside-down U arcs | Raised | Big open smile | A rank or better, catches, emotes |
| Shocked | Small dots, wide whites | High | Small O | Snatched, falling over 1 s, near misses |
| Sad | Droopy | Tilted up in the middle | Down curve | Fired, D rank |
| Dizzy | Spirals | None | Wavy line | Stunned, splat |
| Blink | Horizontal lines | Unchanged | Unchanged | 100 ms, every 2-5 s at random |

**Body builds** (multipliers on the courier): slim = limbs 0.85 thick, width 0.9; normal = 1; stocky = width 1.15, height 0.95; kid = height 0.75, head 1.1. Apply height by scaling joint offsets and part heights, never the whole character non-uniformly.

**Cast list:**

| Character | Build | Colours | Signature parts |
| --- | --- | --- | --- |
| Courier (player) | Normal | Shirt #E63946, trousers #2B2D42, shoes #1D1D1D, cap #E63946 | Cap with springy brim, pizza logo on chest (canvas decal), pizza box |
| Snatcher | Slim | Hoodie #3A7D44, trousers #22223B | Hood (rounded box over the head, open front), face mask band #222222 |
| Sprinter | Slim | Tracksuit #D62828 with white side stripes | Headband, stripes as thin boxes on the limbs |
| Rooftop Rat | Slim, hunched | Grey #6C757D, beanie #343A40 | Scarf over the mouth, fingerless-glove hands #343A40 |
| Bike Bandit | Normal | Jacket #8D99AE, helmet #FFC93C | Round helmet, riding a BMX |
| Cop | Stocky | Uniform #1D3557, hat #14213D | Peaked hat with a yellow badge, belt #111111 |
| Grandma Rosa | Slim, short | Cardigan #B392AC | Grey bun, round glasses |
| Gamer Kid | Kid | Hoodie #7209B7 | Headset with a mic |
| Office Worker Dee | Normal | White shirt, tie #264653 | Lanyard badge |
| Party Host Max | Normal | Hawaiian shirt #F4A261 | Party hat, sunglasses |
| Gym Bro Brad | Stocky, chest 1.25 wide | Tank top #F1FAEE | Wristbands |
| Dock Worker Sal | Stocky | Hi-vis vest #FF9F1C | Hard hat |
| Lifeguard Kai | Normal | Red shorts #E63946 | Whistle, sun visor |
| The Twins | Kid x2 | Matching striped tops | Identical, mirrored animations |
| Cat Lady Margo | Slim | Dress #84A59D | A cat sitting on her shoulder (springy tail) |
| Mayor Cheddar | Stocky | Suit #6D597A | Top hat, sash, gold chain |
| Pedestrians | Random build | Random from the city palette | 6 hair styles, random hats and bags |

**Props:**

| Prop | Build | Animation |
| --- | --- | --- |
| Pizza box | Base 0.42 x 0.045 x 0.42 (#F4F1E8) with a red logo decal; lid on a hinge group at the back edge | Lid flaps open slightly on hard landings; opens fully as glider wings; steam puffs when hot |
| Box stack (Big Order) | 3 boxes, 0.065 m apart, each yawed a random ±2° | Each box on its own spring, so the stack wobbles |
| Car | Body 1.8 x 0.6 x 4.0, cabin 1.6 x 0.55 x 2.0, wheels radius 0.32 (cylinders turned 90°) | Wheels spin by distance / radius; body bobs on a spring |
| BMX | Two thin wheels, frame from thin boxes | Pedals rotate with speed |
| Drone | Body 0.4 x 0.12 x 0.4, four rotors | Rotors spin fast; body tilts toward travel |
| Tree | Cylinder trunk + 2-3 flat-shaded icosahedron canopies | Gentle sway in the vertex shader |
| Dumpster | Box with a hinged lid | Lid pops open when a player hides inside |
| Awning | Curved strip on a spring | Squashes down and bounces back when landed on |
| Trampoline | Ring + mat | Mat dips 0.25 m and springs back |
| Police car | Car + light bar | Light bar alternates red/blue at 4 Hz |

## Animation principles for games

Disney's twelve principles of animation still apply, but a game adds one rule above all of them: the player's input must never wait for an animation.

| Principle | What it means | In Topping Speed |
| --- | --- | --- |
| Squash and stretch | Shapes compress on impact and stretch at speed, keeping their volume | Takeoff: y 1.12, x/z 0.94 for 100 ms. Landing: y 0.85, x/z 1.08 for 80 ms. Dash: stretch 1.3 along travel |
| Anticipation | A small opposite move before the big one | Player: only inside the first 50-80 ms, never delaying the action. Enemies: 150-300 ms wind-ups so players can react |
| Staging | Make the action readable from the viewer's angle | The camera is behind and above, so exaggerate up-down and side-to-side motion; turn characters to face the camera on results screens |
| Pose to pose | Strong key poses, interpolated between | Every move is built from the pose library, blended with easing |
| Follow-through and overlapping action | Parts keep moving after the body stops, at different rates | Chest, head and arms trail the hips by 1-3 frames; cap brim, hood and box on springs |
| Slow in, slow out | Movement accelerates and decelerates | Easing functions on every blend; springs for anything reactive |
| Arcs | Natural motion follows curves | Hands and feet swing on arcs; the hips bob on a wave; jumps follow real parabolas |
| Secondary action | Smaller actions that support the main one | Breathing, blinking, steam from the box, the brim flapping |
| Timing | Speed of an action conveys weight and mood | Use the timing chart below; fast and snappy for the player |
| Exaggeration | Push poses past reality | +25% on every key pose angle |
| Solid drawing | Shapes have believable volume | No paper-thin parts; every part at least 0.03 m thick |
| Appeal | Characters are pleasing to look at | Big head, clear face, confident poses, readable silhouette |

**Game-specific rules:**

- Every player animation can be cancelled by a new input, except the 2 s splat gag and being busted.
- Physics moves first, animation follows: the body leaves the ground on frame 1 even if the pose is still blending.
- Blend air poses by vertical velocity, not time, so they always match the actual jump.
- Locomotion stays in sync with real speed (distance-based phase).

**Timing chart (60 fps, 1 frame = 16.7 ms):**

| Action | Frames | Time |
| --- | --- | --- |
| Blink | 6 | 100 ms |
| Impact snap (landing, dash, hit) | 1 | 17 ms |
| Landing squash hold | 3 | 50 ms |
| Landing recovery | 9 | 150 ms |
| Dash | 12 | 200 ms |
| Wall-kick turn | 11 | 180 ms |
| Double-jump flip | 21 | 350 ms |
| Roll | 27 | 450 ms |
| Vault | 15 | 250 ms |
| Mantle | 21 | 350 ms |
| Throw (wind-up, release, follow-through) | 5 + 4 + 9 | 80 + 60 + 150 ms |
| Enemy lunge wind-up | 9-18 | 150-300 ms |
| Idle breath cycle | 210 | 3.5 s |

## Math toolbox

Five small tools cover almost all game animation: exponential damping, easing curves, springs, shortest-angle turning and smooth noise. Put them in `/js/anim/math.js`.

**Damping.** Never use `x = lerp(x, target, 0.1)` per frame: it moves faster at higher frame rates. Use the frame-rate-independent version, which is exactly what `THREE.MathUtils.damp(x, y, lambda, dt)` does. Higher `lambda` = snappier: 5 is gentle, 10 is quick, 20 is almost instant.

**Springs.** A critically damped spring reaches its target as fast as possible without overshoot; an underdamped one wobbles (great for brims, boxes and awnings). Keep a velocity in the spring's state, so changing the target mid-motion stays smooth.

```js
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (x, target, lambda, dt) => lerp(x, target, 1 - Math.exp(-lambda * dt));
export const smoothstep = t => t * t * (3 - 2 * t);
export const remap01 = (x, a, b) => clamp((x - a) / (b - a), 0, 1);

export const ease = {
  linear: t => t,
  inQuad: t => t * t,
  outQuad: t => 1 - (1 - t) * (1 - t),
  inOutQuad: t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  outBack: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outElastic: t => t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1,
};

// Shortest signed difference between two angles (radians)
export function angleDelta(a, b) {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
export const dampAngle = (a, b, lambda, dt) => a + angleDelta(a, b) * (1 - Math.exp(-lambda * dt));

// Critically damped spring (no overshoot). s = { x, v }. halflife in seconds.
export function springCritical(s, goal, halflife, dt) {
  const y = (2 * Math.LN2) / halflife;
  const j0 = s.x - goal, j1 = s.v + j0 * y, e = Math.exp(-y * dt);
  s.x = e * (j0 + j1 * dt) + goal;
  s.v = e * (s.v - j1 * y * dt);
}

// Bouncy spring (overshoots and settles). freqHz = wobble speed, zeta < 1 = bouncier.
export function springBouncy(s, goal, freqHz, zeta, dt) {
  const w = 2 * Math.PI * freqHz, k = w * w, c = 2 * zeta * w;
  const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;   // substep for stability
  for (let i = 0; i < steps; i++) { s.v += (k * (goal - s.x) - c * s.v) * h; s.x += s.v * h; }
}

// Smooth wandering noise for idles (no library needed)
export const wobble = (t, seed = 0) =>
  0.5 * Math.sin(t * 1.3 + seed) + 0.3 * Math.sin(t * 2.7 + 1.7 + seed * 2) + 0.2 * Math.sin(t * 4.1 + 0.4 + seed * 3);

// Rotations: damp quaternions with slerp, never by damping Euler angles one by one
// q.slerp(targetQ, 1 - Math.exp(-lambda * dt));
```

**Spring presets:**

| Use | Type | Settings |
| --- | --- | --- |
| Cap brim flap | Bouncy | 4 Hz, zeta 0.3 |
| Pizza box lag in the hands | Bouncy | 3 Hz, zeta 0.45 |
| Box stack wobble | Bouncy | 2.5 Hz, zeta 0.35 |
| Hood, scarf, cat tail | Bouncy | 2.5 Hz, zeta 0.35 |
| Hips after a landing | Bouncy | 6 Hz, zeta 0.5 |
| Head steadying | Critical | halflife 0.06 s |
| Character yaw turning | Critical | halflife 0.05 s (0.12 s while sliding) |
| Camera follow | Critical | halflife 0.08 s horizontal, 0.15 s vertical |
| Awning / trampoline bounce | Bouncy | 3 Hz, zeta 0.25 |

## Procedural locomotion

Walking and running are generated from a handful of numbers per gait, blended by speed, with the cycle driven by distance so the feet never slide. This is the classic four-pose walk (contact, down, passing, up) expressed as formulas.

**Gaits** (blend between neighbours by speed):

```js
// cycle = metres travelled per full cycle (two steps). Angles in degrees, bob in metres.
export const GAITS = [
  { name: 'walk',   speed: 2,  cycle: 1.5, thigh: 24, thighBias: 0, kneeMin: 5,  kneeMax: 45,  arm: 20, elbow: 15, elbowAmp: 10, bob: 0.03, lean: 3,  twist: 6,  sway: 3, anime: 0 },
  { name: 'jog',    speed: 5,  cycle: 2.4, thigh: 36, thighBias: 3, kneeMin: 12, kneeMax: 85,  arm: 35, elbow: 70, elbowAmp: 10, bob: 0.06, lean: 8,  twist: 10, sway: 2, anime: 0 },
  { name: 'run',    speed: 9,  cycle: 3.2, thigh: 46, thighBias: 5, kneeMin: 15, kneeMax: 110, arm: 50, elbow: 85, elbowAmp: 10, bob: 0.08, lean: 12, twist: 14, sway: 2, anime: 0 },
  { name: 'sprint', speed: 12, cycle: 3.8, thigh: 55, thighBias: 6, kneeMin: 18, kneeMax: 120, arm: 62, elbow: 90, elbowAmp: 8,  bob: 0.09, lean: 18, twist: 16, sway: 1, anime: 0 },
  { name: 'anime',  speed: 15, cycle: 4.4, thigh: 60, thighBias: 8, kneeMin: 20, kneeMax: 125, arm: 0,  elbow: 10, elbowAmp: 0,  bob: 0.06, lean: 28, twist: 6,  sway: 0, anime: 1 },
];

export function gaitAt(speed, out = {}) {
  const first = GAITS[0], last = GAITS[GAITS.length - 1];
  if (speed <= first.speed) {                       // fade in from standing
    const t = speed / first.speed;
    for (const k in first) if (typeof first[k] === 'number') out[k] = (k === 'cycle' || k === 'speed') ? first[k] : first[k] * t;
    return out;
  }
  for (let i = 0; i < GAITS.length - 1; i++) {
    const a = GAITS[i], b = GAITS[i + 1];
    if (speed <= b.speed) {
      const t = (speed - a.speed) / (b.speed - a.speed);
      for (const k in a) if (typeof a[k] === 'number') out[k] = a[k] + (b[k] - a[k]) * t;
      return out;
    }
  }
  for (const k in last) if (typeof last[k] === 'number') out[k] = last[k];
  return out;
}
```

**The cycle.** One phase value `p` (0 to 1) drives everything. The left leg uses `p`, the right leg `p + 0.5`. Left foot contact (forward) happens at `p = 0.25`, the left leg passes under the body at `p = 0`.

```js
import { makePose } from './pose.js';
import { clamp, lerp } from './math.js';
const TAU = Math.PI * 2;

// st = { speed (m/s), phase, accelFwd (m/s²), yawRateDeg (deg/s, + = turning left), g: {} }
export function locomotionPose(out, st, dt) {
  const g = gaitAt(st.speed, st.g);
  st.phase = (st.phase + st.speed * dt / g.cycle) % 1;     // distance-driven: no foot sliding
  const p = st.phase;
  const sL = Math.sin(TAU * p), cL = Math.cos(TAU * p), sR = -sL, cR = -cL;

  // legs
  out.hipFwdL = g.thigh * sL + g.thighBias;
  out.hipFwdR = g.thigh * sR + g.thighBias;
  out.kneeL = g.kneeMin + (g.kneeMax - g.kneeMin) * Math.pow(Math.max(0, cL), 1.5); // most bend while swinging forward
  out.kneeR = g.kneeMin + (g.kneeMax - g.kneeMin) * Math.pow(Math.max(0, cR), 1.5);
  out.ankleUpL = -(out.hipFwdL - out.kneeL) - (cL > 0 ? 15 : 0); // flat when planted, toes down in swing
  out.ankleUpR = -(out.hipFwdR - out.kneeR) - (cR > 0 ? 15 : 0);
  out.hipOutL = out.hipOutR = 3;

  // arms: swing against the legs, or held straight back in the anime run
  out.shoulderFwdL = lerp(-g.arm * sL, -70, g.anime);
  out.shoulderFwdR = lerp(-g.arm * sR, -70, g.anime);
  out.elbowL = lerp(g.elbow + g.elbowAmp * Math.max(0, -sL), 10, g.anime);
  out.elbowR = lerp(g.elbow + g.elbowAmp * Math.max(0, -sR), 10, g.anime);
  out.shoulderOutL = out.shoulderOutR = 10;

  // body
  out.hipsY = -g.bob * (0.5 + 0.5 * Math.cos(2 * TAU * (p - 0.30)));   // lowest just after each contact
  out.hipsZ = 0;
  out.chestTwist = g.twist * sL;                                         // shoulders counter the hips
  out.bodyRoll = -g.sway * Math.sin(TAU * (p - 0.25))                    // weight over the planted foot
               - clamp(st.yawRateDeg * st.speed / 40, -20, 20);          // bank into turns
  out.spineFwd = g.lean + clamp(st.accelFwd * 1.5, -10, 15);            // lean into acceleration
  out.headDown = -0.6 * out.spineFwd;                                    // keep the eyes on the road
  out.headYaw = -0.7 * out.chestTwist;
  return out;
}
```

Create `out` once with `makePose()` and reuse it every frame. Small asymmetry: add `+2` to `hipOutR` and multiply the right arm swing by 0.92 so the run never looks mirrored.

**Carrying the pizza** (an upper-body override on top of locomotion; poses in the library):

| Mode | When | Arms | Box anchor target (chest-local) |
| --- | --- | --- | --- |
| Two-hand carry (`carryLow`) | Idle and under 6 m/s | Both arms from `carryLow`; legs and body from locomotion | (0, 0.02, 0.34) |
| Waiter carry (`carryWaiter`) | 6 m/s and faster, in the air, during the anime run | Right arm from `carryWaiter` (box on the palm, above the shoulder); left arm keeps its locomotion swing | (-0.30, 0.42, 0.10) |
| No box | After delivering, while the box is thrown | Locomotion arms | - |

Switch modes with a 0.15 s blend. Move the box anchor with `damp` (lambda 14) towards the mode's target and add a bouncy spring offset driven by the character's acceleration (3 Hz, zeta 0.45), so the box lags and wobbles slightly instead of being glued to the body.

**Idle:**

- Breathing: `chestFwd = -1.5 + 1.5 * sin(TAU * t / 3.5)`, and shoulders rise 1° on each inhale.
- Weight shift: every 4-8 s pick a new `bodyRoll` target of ±2° and a `hipsZ` of ±0.02 m; damp towards it with lambda 3.
- Blink every 2-5 s at random (100 ms).
- Fidget every 6-10 s, chosen at random and cancelled instantly by input: look around (head yaw ±40° over 2 s), check watch (1.5 s), spin the pizza box on one finger (1.5 s, box yaw 6 rad/s), stretch (2 s).

**Starting, stopping and turning:**

- Starting: the acceleration lean does the work; the first step begins immediately because the phase starts moving with speed.
- Stopping from 6 m/s or more: blend into the `brake` pose (60 ms in), hold until speed drops below 2 m/s, then blend to idle over 150 ms. Puff skid dust from the front foot.
- Turning on the spot (speed under 1 m/s, yaw change over 30°): advance the phase by `|yaw change| / π * 0.5` with walk amplitudes at 50%, so the feet shuffle round.
- Slopes: add `slope angle x 0.5` to `spineFwd` when running uphill, subtract when running downhill.

## Pose library

Every key pose in the game, as data. Values use the sign conventions from the rig section (degrees, plus metres for `hipsY`/`hipsZ`); anything left out is 0. Copy this into `/js/anim/poses.js`, wrap each entry with `makePose`, and tune values in the Anim Lab rather than in gameplay code.

When the courier is carrying the pizza, the arm values of these poses are replaced by the active carry pose (see locomotion), except where a recipe says otherwise.

```js
export const POSES = {
  // ── standing & carrying ──
  idle:        { spineFwd: 2, headDown: -2, shoulderOutL: 8, shoulderOutR: 9, elbowL: 12, elbowR: 14,
                 hipOutL: 3, hipOutR: 4, kneeL: 4, kneeR: 6, ankleUpR: 2 },
  carryLow:    { chestFwd: -3, shoulderFwdL: 38, shoulderOutL: 14, elbowL: 62,
                 shoulderFwdR: 38, shoulderOutR: 14, elbowR: 62 },          // forearms level, box at chest height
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
  throwRelease: { chestTwist: -35, spineTwist: -10, headYaw: 28,
                  shoulderFwdR: 85, shoulderOutR: 70, elbowR: 10, shoulderFwdL: -15, shoulderOutL: 25, elbowL: 30 },
  throwFollow:  { chestTwist: -50, spineTwist: -12, headYaw: 38,
                  shoulderFwdR: 60, shoulderOutR: 95, elbowR: 20, shoulderFwdL: -25, elbowL: 35 },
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
  copHatHold:  { shoulderFwdL: 140, shoulderOutL: 35, elbowL: 110 },   // arm override while running
  phoneCheck:  { headDown: 25, shoulderFwdL: 60, elbowL: 110 },
  clap:        { shoulderFwdL: 60, shoulderOutL: -5, elbowL: 70, shoulderFwdR: 60, shoulderOutR: -5, elbowR: 70 }, // + shoulderOut ±8° at 5 Hz
};
```

**Checks built into these numbers:** planted feet use `ankleUp = -(hipFwd - knee)` (for example `jumpCrouch`: -(55 - 95) = 40), and crouched poses shift `hipsZ` back so the feet stay under the body. If you add a pose, keep both rules, then confirm in the Anim Lab that the soles stay within 1 cm of the ground.

## Action recipes

Each move is a short list of timed keys from the pose library, plus the extras that sell it (squash, effects, face, sound). Recipes are data; one small sampler plays them all.

**Recipe sampler** (`/js/anim/recipes.js`):

```js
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

export const RECIPES = {
  doubleJump: { dur: 350, keys: [{ at: 60, pose: 'flipTuck', ease: 'outQuad' }, { at: 260, pose: 'flipTuck' },
                                 { at: 350, pose: 'apex', ease: 'inOutQuad' }],
                flip: { turns: 1, pivotY: 0.9, ease: 'inOutQuad' }, stretch: { y: 1.10, ms: 60 } },
  roll:       { dur: 450, keys: [{ at: 80, pose: 'flipTuck', ease: 'outQuad' }, { at: 380, pose: 'flipTuck' },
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
  victory:    { dur: 900, keys: [{ at: 150, pose: 'jumpCrouch', ease: 'outQuad' }, { at: 300, pose: 'victory', ease: 'outBack' },
                                 { at: 900, pose: 'victory' }] },
};
```

**Flips and rolls** rotate the `flip` group (pivot at `pivotY`): `flip.rotation.x = TAU * turns * ease(t)`. Positive x tips the top of the body forward, so this is a front flip. Reset to exactly 0 at the end.

**Air poses follow vertical velocity, not time:**

```js
const t = clamp((vy + 4) / 10, 0, 1);       // vy = -4 m/s -> 0 (fall), vy = +6 m/s -> 1 (rise)
if (t > 0.5) lerpPose(air, P.apex, P.rise, (t - 0.5) * 2);
else         lerpPose(air, P.fall, P.apex, t * 2);
// For the first 100 ms after a jump, blend from P.takeoff into `air` with outQuad.
// After 0.8 s of falling, add arm windmills: shoulderFwd ±60° at 3 Hz, left and right in opposite phase.
```

**Landing:**

```js
const impact = clamp(-vyAtImpact / 30, 0.05, 0.18);  // harder landing = bigger squash
squash.scale.set(1 / Math.sqrt(1 - impact), 1 - impact, 1 / Math.sqrt(1 - impact)); // volume stays ~1
// Snap to P.land weighted by impact / 0.18, hold 50 ms, then spring back over 150 ms (outBack).
// Running faster than 6 m/s: apply the landing to hips and legs only, for 80 ms, so the run isn't interrupted.
```

**Every move:**

| Move | Timeline | Extras |
| --- | --- | --- |
| Jump | Takeoff on frame 1 with stretch (y 1.12 for 100 ms); air poses from vertical velocity | Dust ring at the feet; whoosh; face: focused |
| Double jump | 350 ms front flip around the hips (recipe) | Stretch at start; cheese-yellow spin trail; flip whoosh |
| Landing | Snap, 50 ms hold, 150 ms springy recovery | Dust puff; thump scaled by impact; hips spring (6 Hz) |
| Hard landing | Stumble recipe (500 ms) | Bigger dust; camera trauma 0.4; face: shocked then neutral |
| Roll | 450 ms forward roll, pivot 0.5 m | Dust at 150 ms; keeps 80% speed |
| Wall slide | Blend to `wallSlide` in 100 ms (mirror for a wall on the right) | Dust from hands and feet every 60 ms; scrape loop; ±1° jitter at 12 Hz |
| Wall kick | Snap to `wallKick`; body turns to the new direction over 180 ms (outCubic) | Spark ring at the foot; refresh face to determined |
| Dash | Snap to `dash`, hold 200 ms | Stretch 1.3 along travel; 3 after-images (pooled, unlit, fade over 250 ms); FOV kick |
| Slide | Blend to `slide` in 100 ms; exit over 150 ms | Dust and sparks from the heel; slide-jump goes straight to takeoff |
| Vault | 250 ms (recipe), left hand planted with IK on the obstacle top | Hand-plant thud |
| Mantle | 350 ms (recipe); the root follows a curve: up with outQuad, then forward with inQuad | Grunt sound; hands IK'd to the ledge |
| Pizza throw | Upper-body recipe; the box leaves the hand at 110 ms; legs keep running | Whirr loop while the box flies; face: focused |
| Catch | `catch` pose 100 ms before the box arrives; on catch, the box squashes 1.2/0.8 then springs | Pop sound; arms dip 5° on a spring |
| Delivery throw | Hold `lobWindup` while aiming (with a slow 1 Hz bob); release recipe; follow-through | Arc preview; ding on success; face: happy |
| Snatch tug | Chest twist ±15° at 8 Hz for 0.4 s, arms clamped on the box | Rip sound; face: shocked; thief lunges with a 250 ms wind-up first |
| Splat | Parts fly apart (pooled clones with random spin and velocity), bounce once, fade at 1.5 s; respawn pops in with scale 0 to 1.1 to 1 (outBack, 250 ms) | Bones gag; camera trauma 0.8 |
| Stunned (enemies) | Spine circles: `spineSide = 8 sin(TAU 1.5 t)`, `spineFwd = 8 cos(TAU 1.5 t)` | Stars orbit the head; dizzy face |
| Busted | Snap to `busted`, hold | Siren; face: shocked |
| Fired screen | `fired` recipe (1.2 s); the box drops at 0.3 s; a sigh at 1.5 s (chest lifts then settles over 1 s) | Spotlight; face: sad; breathing loop |
| Shift complete | `victory` recipe, then a fist-pump loop | Confetti; face: happy |
| Results reaction | SSS: backflip. S: fist pump. A-B: thumbs up. C-D: shrug | Character turns to face the camera |
| Emotes | Wave 1.5 s, thumbs up 1.2 s, laugh (spine bounce 6 Hz, head back 15°, 1.5 s), bow (GG, 1 s) | Cancelled by any movement input |
| Idle fidgets | Look around, check watch, spin the box, stretch (see locomotion) | Cancelled by any input |

**NPCs:**

| Character | Animation |
| --- | --- |
| Snatcher, Sprinter | Run gait plus `spineFwd` +10 and arms out 25°; `thiefStalk` when closing in; `thiefLunge` after a 250 ms crouch wind-up |
| Rooftop Rat | Run gait with `spineFwd` +15; uses the same vault, mantle and wall-kick recipes as the player |
| Bike Bandit | Seated pose on the BMX: legs pedal with `hipFwd = 30 + 35 sin`, knees `60 + 40 cos`; leans into turns |
| Cop | Run gait, upright (`spineFwd` 6), left arm `copHatHold` |
| Pedestrians | Walk gait with cycle 1.3 and arm swing 15°; `phoneCheck` on some; panic run (arms up, swinging wildly) when bumped |
| Joggers (park) | Jog gait, small headphones |
| Customers | Wait at the door with idle fidgets; `clap` and a happy hop for A+ ranks; `armsCrossed` and head shake for D ranks |

## Layering, blending and transitions

Each frame builds one final pose in four layers, smooths it, and applies it to the rig once. Nothing else writes to joint rotations.

| Layer | What it does | Examples |
| --- | --- | --- |
| 1. Base | Locomotion, or the current action recipe | Run cycle, slide, flip, mantle |
| 2. Upper-body override | Replaces upper-body joints, weighted by a mask | Carry, throw, catch, emotes, cop hat hold |
| 3. Additive | Added on top of the result | Breathing, hit flinch, aiming bob, spring offsets |
| 4. Fix-ups | Applied to the rig after `applyPose` | Head look-at, foot IK, hand IK, box anchor |

```js
import { JOINTS, lerpPose, dampPose, applyPose } from './pose.js';

export const UPPER_MASK = { spineTwist: 0.5, chestFwd: 1, chestTwist: 1, headDown: 0.5, headYaw: 0.5, headTilt: 0.5,
  shoulderFwdL: 1, shoulderOutL: 1, elbowL: 1, shoulderFwdR: 1, shoulderOutR: 1, elbowR: 1 };
export const RIGHT_ARM_MASK = { shoulderFwdR: 1, shoulderOutR: 1, elbowR: 1 };   // waiter carry

export function blendMasked(out, base, over, weight, mask) {
  for (const j of JOINTS) out[j] = base[j] + (over[j] - base[j]) * (mask[j] ?? 0) * weight;
  return out;
}
export function addPose(out, add, weight = 1) { for (const j of JOINTS) out[j] += add[j] * weight; return out; }

// Every frame, per character (all poses are pre-allocated):
// 1. base = state.locomotion ? locomotionPose(A, loco, dt) : sampleRecipe(rec.keys, tMs, A, rec.startPose)
// 2. if a transition is running: lerpPose(base, fadeFrom, base, ease.inOutQuad(fadeT / fadeDur))
// 3. blendMasked(B, base, upperPose, upperWeight, mask)
// 4. addPose(B, additive)
// 5. snapThisFrame ? copy B into current : dampPose(current, B, 20, dt)
// 6. applyPose(rig, current); then the layer-4 fix-ups
```

**How a transition works:** when the state changes, copy the current pose into `fadeFrom`, set `fadeT = 0` and `fadeDur` from the table below, and blend from that frozen snapshot into the live pose of the new state. Recipes also take this snapshot as their `startPose`. For even smoother results later, record the offset between the two poses and decay it with a critical spring instead ("inertialization").

| From | To | Blend | Curve | Notes |
| --- | --- | --- | --- | --- |
| Idle | Moving | Continuous | - | Gait weights follow speed |
| Ground | Jump | 0.05 s | outQuad | With takeoff stretch |
| Ground | Walking off a ledge | 0.15 s | inOutQuad | No stretch |
| Air | Landing | Snap | - | Squash, then 0.15 s recovery with outBack |
| Anything | Dash | Snap | - | Stretch and after-images |
| Dash | Run or air | 0.12 s | outCubic |  |
| Run | Slide | 0.10 s | outCubic |  |
| Slide | Run | 0.15 s | inOutQuad |  |
| Air | Wall slide | 0.10 s | outQuad |  |
| Wall slide | Wall kick | Snap | - |  |
| Anything | Double jump or roll | 0.06 s into the tuck | outQuad |  |
| Anything | Throw (upper body) | 0.03 s | - |  |
| Throw | Carry | 0.15 s | inOutQuad |  |
| Anything | Stumble or hit | Snap | - |  |
| Vault or mantle | Run or idle | 0.10 s | inOutQuad |  |
| Emote | Anything | 0.10 s | outQuad | Any input cancels an emote |

**Rules:**

- Player input always wins: any move can interrupt any other, except the splat gag and being busted.
- Never blend two looping cycles with separate phases; locomotion uses one shared phase for every gait.
- Pivot changes (the roll uses 0.5 m instead of 0.9 m): set `flip.position.y = pivot` and `body.position.y = -pivot` together at the start, and restore both together at the end, so nothing visibly jumps.
- Reset `flip.rotation` and `squash.scale` exactly at the end of each move.

## Secondary motion, IK, look-at and faces

These are the details that make a character feel alive: loose parts that lag, feet that land on the real ground, hands that hold the box, and eyes that look where they're going.

**Secondary motion from acceleration.** Measure the character's acceleration each frame, turn it into the character's local space (forward = +Z), and feed it to bouncy springs on loose parts.

```js
// once per frame, per character (reuse the temp vectors)
accel.copy(vel).sub(prevVel).divideScalar(dt);
accel.applyAxisAngle(UP, -character.rotation.y);   // world -> character space
prevVel.copy(vel);

// Cap brim: flips up when accelerating forward or falling fast, then wobbles back
springBouncy(brim, clamp(accel.z * 0.02 - vel.y * 0.01, -0.5, 0.6), 4, 0.3, dt);
rig.capBrim.rotation.x = -brim.x;                   // negative x tips the brim up

// Pizza box: lags behind the hands and tilts against acceleration
springBouncy(boxLagZ, clamp(-accel.z * 0.004, -0.06, 0.06), 3, 0.45, dt);
springBouncy(boxTilt, clamp(accel.z * 0.01, -0.3, 0.3), 3, 0.45, dt);
rig.boxAnchor.position.z = anchorTarget.z + boxLagZ.x;
rig.boxAnchor.rotation.x = boxTilt.x;

// Landing: kick the hips spring downward by the impact
hipsSpring.v -= impact * 3;     // springBouncy(hipsSpring, 0, 6, 0.5, dt); add hipsSpring.x to hipsY
```

The same pattern drives the hood, scarf, the cat's tail, a box stack (one spring per box, each slightly slower), drone tilt, and car body bob.

**Two-bone IK** (side view, good enough for feet and hands in this game):

```js
import { DEG } from './pose.js';
import { clamp } from './math.js';
// fwd: target distance in front of the joint (m, +Z); down: distance below the joint (m, positive = lower)
// a, b: upper and lower segment lengths. bendBack: true for knees, false for elbows.
export function limbIK2D(fwd, down, a, b, bendBack) {
  const d = Math.min(Math.hypot(fwd, down), a + b - 1e-4);
  const inner = Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  const off = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const toTarget = Math.atan2(fwd, down);                    // 0 = straight down, + = forward
  const upper = bendBack ? toTarget + off : toTarget - off;  // knee points forward; elbow points back/down
  return { upperFwd: upper / DEG, flex: (Math.PI - inner) / DEG };
}
// Legs: limbIK2D(dz, dy, 0.33, 0.31, true)  -> hipFwd, knee   (then ankleUp = -(hipFwd - knee))
// Arms: limbIK2D(dz, dy, 0.28, 0.26, false) -> shoulderFwd, elbow
// Sideways reach: shoulderOut = atan2(sideways distance, down) in degrees.
```

**Foot planting on stairs, kerbs and slopes** (only when grounded and slower than 6 m/s):

1. For each foot that is planted, cast a ray straight down from 0.5 m above the foot to find the ground height.
2. `offset = groundY - characterY` for each foot.
3. Lower the hips by the most negative offset, clamped to 0.25 m.
4. Re-solve each leg with `limbIK2D` so its ankle lands 0.06 m above its own ground point.
5. Optionally tilt the foot to the ground normal, up to 20°.

**Other IK uses:** hands onto the box edges in `carryLow` (targets 0.2 m left and right of the box centre), the planted hand in a vault, both hands on the ledge during a mantle, and hands on the BMX handlebars.

**Look-at.** The head (70%) and chest (30%) turn towards a target, with limits, damped with lambda 8. Eyes move first; the head follows about 100 ms later.

| Situation | Look target |
| --- | --- |
| Running | 6 m ahead along the velocity |
| Within 30 m of the delivery door | The door |
| A thief within 10 m | The thief (quick glances, 0.4 s, then back) |
| Wall slide | Up the wall |
| Emotes, results, game over | The camera |

Limits: yaw ±70° (positive = left), pitch -35° to +35° (`headDown` positive = looking down). Yaw = `atan2(x, z)` of the target in chest space.

**Faces.** Shift the drawn pupils up to 6 px towards the look direction. Hold each expression at least 0.4 s so it doesn't flicker, and skip blinks while shocked. Expression list and triggers are in the modelling section.

## Camera and game feel

The camera and screen effects are half of what makes movement feel fast and weighty; they're animation too.

| Effect | How | Numbers |
| --- | --- | --- |
| Follow | Damp camera position towards the target behind the player; never parent it to a bone | Horizontal halflife 0.08 s, vertical 0.15 s (so step bobs don't shake it) |
| Look-ahead | Aim at the hips plus velocity x 0.15 s | Clamp to 2 m |
| Speed FOV | FOV follows speed | 70° at rest to 85° at 15 m/s, damp lambda 4 |
| Dash kick | FOV +8° for 0.2 s, back with outQuad |  |
| Screen shake | Trauma model: add trauma on impacts; shake = trauma²; offset and roll from `wobble(t x 25)`; trauma decays 1.5 per second | Hard landing 0.4, tackle 0.5, wall slam 0.3, splat 0.8. Max offset 0.25 m, max roll 3°. Off switch in Settings |
| Hit-stop | Freeze the world (time scale 0) briefly; the camera keeps updating | Tackle or stomp 60 ms, catching the pizza 30 ms |
| Slow motion | Time scale 0.3 | 0.3 s on an SSS rank stamp |
| Squash camera | Camera dips with the hips on a hard landing | 0.08 m, spring 6 Hz |
| Speed lines | Screen overlay | Fade in above 12 m/s |
| Facing the camera | On results, emotes and the game-over screen, turn the character towards the camera over 0.3 s | So the face and pose read clearly |

Because the camera is behind the player, the up-down and side-to-side parts of every pose are what the player actually sees. When a move looks weak in game but fine in the Anim Lab's side view, exaggerate it from the back view.

## Plan B: free animated characters (CC0)

If the code-built animation still isn't good enough after a few rounds in the Anim Lab, use real animation data: Quaternius's Universal Animation Library packs are free CC0 glTF animations on one shared humanoid rig, usable in commercial projects.

| Pack | Contents | Notes |
| --- | --- | --- |
| Universal Animation Library | 120+ animations: locomotion in 8 directions, jog, sprint, jumps, combat, emotes, swimming, climbing, deaths | Free Standard version; OBJ, FBX and glTF |
| Universal Animation Library 2 | 130+ more, including parkour moves, melee combos and zombie locomotion | Free Standard version has about 70% of the clips |
| Universal Base Characters | Rigged humanoid bodies made for these animations | About 13k triangles each: use for the player only on iPad |

**How to use them:**

1. Download the free Standard packs (GLB/glTF) from quaternius.com or itch.io, and put the files in `/assets/anim/`.
2. Save `GLTFLoader.js` and `SkeletonUtils.js` from the same Three.js version into `/lib/addons/`.
3. Load once, then print `gltf.animations.map(a => a.name)`. Map clip names to game states in a table in `config.js`. Never guess clip names.
4. One `AnimationMixer` per character. Create actions with `mixer.clipAction(clip)`, switch with `current.crossFadeTo(next, seconds, true)` using the transition table times, and call `mixer.update(dt)` every frame.
5. Match the run cycle to real speed: measure how far a clip travels per loop in the Anim Lab, then set `action.timeScale = speed / clipSpeed`. Blend jog and sprint by speed, keeping their times in sync.
6. Keep the procedural layers: after `mixer.update(dt)`, overwrite the arm bones for carrying, then apply head look-at, springs and squash. Additive clips (breathing, flinches) need `THREE.AnimationUtils.makeClipAdditive(clip)` and `AdditiveAnimationBlendMode`.
7. Restyle: swap materials for the toon material, and add an outline as a second skinned mesh sharing the same skeleton.
8. Clone characters with `SkeletonUtils.clone()`, never `object.clone()`, or the skeletons get shared and break.

**Recommended hybrid:** the player courier (and optionally thieves) uses the CC0 animations on a Universal Base Character dressed in the courier's colours; crowds and customers keep the code-built rig, which is much cheaper.

**Licence:** CC0 means no permission or credit is required, but put Quaternius in the credits as thanks.

## Performance on iPad

Separate meshes per body part cost one draw call each (about 40 per character with outlines): fine for the player, far too many for 30 NPCs. Three techniques fix it.

**1. Rigid skinning for hero characters** (player, active thieves, cops). Build the rig with `THREE.Bone` instead of `Group` (same names, so `applyPose` works unchanged), then merge every part into one skinned mesh where each part follows its bone 100%. Result: 1 draw call, plus 1 for the outline.

```js
import * as THREE from '../../lib/three.module.js';
import { mergeGeometries } from '../../lib/addons/utils/BufferGeometryUtils.js';

// rootBone: the rig root (a Bone) at the origin in the standing pose. parts: [{ mesh, bone }]
export function bakeRigidSkinned(rootBone, parts, material) {     // material.vertexColors = true
  rootBone.updateMatrixWorld(true);
  const bones = []; rootBone.traverse(o => { if (o.isBone) bones.push(o); });
  const geos = parts.map(({ mesh, bone }) => {
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);   // into model space
    const n = g.attributes.position.count, bi = bones.indexOf(bone), c = mesh.material.color;
    const idx = new Uint16Array(n * 4), w = new Float32Array(n * 4), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { idx[i * 4] = bi; w[i * 4] = 1; col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  });
  const skinned = new THREE.SkinnedMesh(mergeGeometries(geos), material);
  skinned.add(rootBone);
  skinned.bind(new THREE.Skeleton(bones));
  return skinned;
}
```

`mergeGeometries` only works when every geometry has the same attributes, so give every part a `color` attribute (and keep all of them indexed). For the outline, make a second `SkinnedMesh` from the same geometry, bound to the same skeleton, with a back-face material that pushes vertices out along their normals by 0.018 m in the vertex shader.

**2. Instanced crowds.** Pedestrians and waiting customers use one `InstancedMesh` per part type (head, torso, upper arm, and so on). Each frame, compute every instance's matrix from a simplified walk (hips bob, legs and arms swing). About 12 draw calls for the whole crowd.

**3. Animation level of detail:**

| Distance from camera | Update rate | What runs |
| --- | --- | --- |
| Under 15 m | Every frame | Everything: springs, IK, look-at, face |
| 15-40 m | 30 Hz | Pose and blinks only; no IK or springs |
| 40-80 m | 10 Hz | Locomotion only; no outline |
| Over 80 m | Hidden | - |

**Budgets and habits:**

- Characters in total: 120 draw calls or fewer and about 60k triangles. Show `renderer.info.render.calls` in the debug panel.
- Only the player casts a real shadow; everyone else gets a blob shadow.
- Pool after-images, splat pieces, dust and stars; never create them during play.
- Pre-allocate every pose object, vector and quaternion; zero allocations per frame.

## The Anim Lab

A separate test page where every character, pose and move can be inspected slowly from any angle. It's the single biggest quality boost: Claude can't see the game, so this is how both of you check the work.

**Build it at `/tools/animlab.html`** (not linked from the game; uses the game's own rig, pose and recipe modules):

- **Views:** orbit, side, front and top (orthographic), a ground grid with 0.5 m lines, and a 1.8 m height bar.
- **Playback:** a list of every pose and recipe; play/pause; speeds 0.1x, 0.25x, 0.5x and 1x; step one frame forward or back; loop on/off.
- **Treadmill:** a speed slider (0-16 m/s) runs locomotion while the floor scrolls under the feet, which shows foot sliding instantly. Also a turn-rate slider, a carrying switch and a carry-mode switch.
- **Overlays:** joint axes and pivot dots; onion skin (ghosts 2 and 4 frames before and after); motion trails for hands, feet and head over the last 0.5 s (to check arcs); silhouette mode (everything flat black); a 40 px preview.
- **Pose editor:** sliders for every joint of the selected pose, and a "Copy as JS" button to paste the result into the pose library.
- **Model viewer:** every character from the cast list and every prop on a turntable, with the face expressions.
- **Automatic checks** (shown as a list, red when failing): knee and elbow ranges; soles more than 1 cm below the ground; planted feet moving faster than 0.2 m/s (sliding); hands inside the torso; any joint jumping more than 30° in one frame without a snap; frame rate.
- **Screenshot button:** saves a PNG to send back to Claude. Everything works by touch on the iPad.

**Claude's self-check before saying an animation is done:**

- [ ] Built from the pose library and recipes, with `applyPose` (no raw limb rotations)
- [ ] Every joint pivots at its joint; nothing spins around a mesh centre
- [ ] Uses `dt` everywhere; looks the same at 30, 60 and 120 fps
- [ ] No pose pops: every change blends, except deliberate impact snaps
- [ ] Easing on all body motion; at least one overlapping part (chest, head, arms or a spring)
- [ ] Reacts on the first frame of input; can be cancelled by new input
- [ ] Feet don't slide or sink on the treadmill at 2, 5, 9, 12 and 15 m/s
- [ ] Knees and elbows stay in range; no limbs through the body or the box
- [ ] Squash keeps volume and resets exactly to 1
- [ ] Key poses read as clear silhouettes at 40 px
- [ ] Looks good from behind (the game camera), not just from the side
- [ ] All automatic Anim Lab checks pass
- [ ] No allocations in the update loop; character draw calls within budget
- [ ] Told the user exactly what to look for at 0.25x speed

**The feedback loop:** Claude can't watch the game, but it can look at pictures. Test at 0.25x in the Anim Lab, take a screenshot (or an iPad screen recording from Control Centre), and send it with words from the feedback table. If Claude is working somewhere it can open a browser and take its own screenshots, it should do that after every change and compare against the pose tables before reporting back.

## Sources

Accessed 30 Nov 2026. The pose angles, gait numbers and timings in this guide are original values designed for Topping Speed, not taken from these sources.

- [Twelve basic principles of animation (Wikipedia)](https://en.wikipedia.org/wiki/Twelve_basic_principles_of_animation)
- [Walk cycle: contact, down, passing and up poses (Wikipedia)](https://en.wikipedia.org/wiki/Walk_cycle)
- [The "contact method" walk cycle, from Richard Williams' Animator's Survival Kit (University of Washington course)](https://courses.cs.washington.edu/courses/cse464/12wi/assignments/assignment_4/index.html)
- [David Rosen: An Indie Approach to Procedural Animation (GDC 2014)](https://gdcvault.com/play/1020049/Animation-Bootcamp-An-Indie-Approach)
- [Daniel Holden: Spring-It-On, the game developer's spring-roll-call](https://theorangeduck.com/page/spring-roll-call)
- [Three.js MathUtils.damp source](https://app.unpkg.com/three@0.184.0/files/src/math/MathUtils.js)
- [Three.js AnimationAction docs](https://threejs.org/docs/pages/AnimationAction.html)
- [Three.js RoundedBoxGeometry docs](https://threejs.org/docs/pages/RoundedBoxGeometry.html)
- [Three.js BufferGeometryUtils docs](https://threejs.org/docs/pages/module-BufferGeometryUtils.html)
- [Inverted-hull outlines in Three.js (Three.js forum)](https://discourse.threejs.org/t/how-to-show-the-outline-for-a-cylinder-without-any-post-processing/58202)
- [Quaternius: Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html)
- [Quaternius: Universal Animation Library 2](https://quaternius.com/packs/universalanimationlibrary2.html)
- [Quaternius: Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html)
- [Claude Code best practices: give Claude a way to verify its work](https://code.claude.com/docs/en/best-practices)
- [Claude prompting best practices: use examples](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices)

// Topping Speed: Phase 0 test scene.
// A ground grid and a spinning toon-shaded test cube. The joystick slides the cube
// (relative to the camera) and dragging on the right orbits the camera, so touch
// input, the fixed 60 Hz step and render interpolation can all be checked on an iPad.
// Replaced by the Parkour Playground in Phase 1.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';
import { consumeLook } from '../input/touch.js';

const C = CONFIG.TEST_SCENE;
const G = CONFIG.GROUND;
const DEG = Math.PI / 180;

// ---------- Shared toon look ----------

export function createToonGradient() {
  const steps = CONFIG.TOON.gradientSteps;
  const data = new Uint8Array(steps.length);
  for (let i = 0; i < steps.length; i++) data[i] = Math.round(steps[i] * 255);
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ---------- Ground grid ----------

function createGround() {
  const mat = new THREE.MeshLambertMaterial({ color: G.colour });
  const gridUniforms = {
    uMinorColour: { value: new THREE.Color(G.minorColour) },
    uMajorColour: { value: new THREE.Color(G.majorColour) },
    uAxisXColour: { value: new THREE.Color(G.axisXColour) },
    uAxisZColour: { value: new THREE.Color(G.axisZColour) },
    uMinorSpacing: { value: G.minorSpacing },
    uMajorSpacing: { value: G.majorSpacing },
    uMinorWidth: { value: G.minorLineWidthPx },
    uMajorWidth: { value: G.majorLineWidthPx },
    uMinorFade: { value: new THREE.Vector2(G.minorFadeStart, G.minorFadeEnd) },
  };

  // Anti-aliased grid lines drawn in the material, so the ground still gets light, fog and shadows.
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, gridUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGridWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGridWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vGridWorld;
        uniform vec3 uMinorColour;
        uniform vec3 uMajorColour;
        uniform vec3 uAxisXColour;
        uniform vec3 uAxisZColour;
        uniform float uMinorSpacing;
        uniform float uMajorSpacing;
        uniform float uMinorWidth;
        uniform float uMajorWidth;
        uniform vec2 uMinorFade;
        // Returns line coverage; cellsPerPx says how small the cells are on screen.
        float tsGrid(vec2 p, float spacing, float widthPx, out float cellsPerPx) {
          vec2 c = p / spacing;
          vec2 fw = max(fwidth(c), vec2(1e-5));
          vec2 g = abs(fract(c - 0.5) - 0.5) / fw;
          cellsPerPx = max(fw.x, fw.y);
          return 1.0 - min(min(g.x, g.y) / widthPx, 1.0);
        }
        float tsAxis(float v, float widthPx) {
          return 1.0 - min(abs(v) / max(fwidth(v), 1e-5) / widthPx, 1.0);
        }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          vec2 gp = vGridWorld.xz;
          float minorCells;
          float majorCells;
          float minorLine = tsGrid(gp, uMinorSpacing, uMinorWidth, minorCells);
          float majorLine = tsGrid(gp, uMajorSpacing, uMajorWidth, majorCells);
          minorLine *= 1.0 - smoothstep(uMinorFade.x, uMinorFade.y, minorCells);
          majorLine *= 1.0 - smoothstep(uMinorFade.x, uMinorFade.y, majorCells);
          vec3 col = diffuseColor.rgb;
          col = mix(col, uMinorColour, minorLine * 0.7);
          col = mix(col, uMajorColour, majorLine * 0.55);
          col = mix(col, uAxisXColour, tsAxis(gp.y, uMajorWidth * 1.6));
          col = mix(col, uAxisZColour, tsAxis(gp.x, uMajorWidth * 1.6));
          diffuseColor.rgb = col;
        }`);
  };

  const geo = new THREE.PlaneGeometry(G.size, G.size);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground';
  mesh.receiveShadow = true;
  return mesh;
}

// ---------- Test cube ----------

function createCube(gradientMap) {
  const geo = new THREE.BoxGeometry(C.cubeSize, C.cubeSize, C.cubeSize);
  const cube = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ color: CONFIG.COLOURS.tomato, gradientMap }));
  cube.name = 'test cube';
  cube.castShadow = true;

  // Inverted-hull outline.
  const outline = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: CONFIG.COLOURS.outline, side: THREE.BackSide }));
  outline.scale.setScalar(CONFIG.TOON.outlineScale);
  cube.add(outline);

  // Cheese-yellow stripe so the spin is easy to see.
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(C.cubeSize * 1.02, C.cubeSize * 0.22, C.cubeSize * 1.02),
    new THREE.MeshToonMaterial({ color: CONFIG.COLOURS.cheese, gradientMap }),
  );
  cube.add(stripe);
  return cube;
}

// ---------- Scene ----------

export function createTestScene(scene, camera) {
  const gradientMap = createToonGradient();
  const ground = createGround();
  const cube = createCube(gradientMap);
  scene.add(ground);
  scene.add(cube);

  const centreY = C.cubeSize / 2 + C.cubeHover;

  // Simulation state (current and previous step, for interpolation).
  const pos = new THREE.Vector3(0, centreY, 0);
  const prevPos = pos.clone();
  let spinY = 0;
  let spinX = 0;
  let prevSpinY = 0;
  let prevSpinX = 0;
  let bobT = 0;
  let prevBob = 0;
  let bob = 0;
  let yaw = C.startYawDeg * DEG;
  let pitch = C.startPitchDeg * DEG;
  let prevYaw = yaw;
  let prevPitch = pitch;

  // Scratch objects, reused every frame.
  const look = { x: 0, y: 0 };
  const focus = new THREE.Vector3();
  const tmp = new THREE.Vector3();

  return {
    // Point the sun's shadow box follows.
    focus,

    update(dt, input) {
      prevPos.copy(pos);
      prevSpinY = spinY;
      prevSpinX = spinX;
      prevBob = bob;
      prevYaw = yaw;
      prevPitch = pitch;

      // Camera drag: right turns right, up looks up.
      consumeLook(look);
      yaw += look.x * C.lookSensitivity * DEG;
      pitch += look.y * C.lookSensitivity * DEG;
      if (pitch < C.pitchMinDeg * DEG) pitch = C.pitchMinDeg * DEG;
      if (pitch > C.pitchMaxDeg * DEG) pitch = C.pitchMaxDeg * DEG;

      // Joystick slides the cube relative to where the camera faces.
      const mv = input.move;
      if (mv.magnitude > 0) {
        const fx = Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const rx = Math.cos(yaw);
        const rz = Math.sin(yaw);
        pos.x += (fx * mv.y + rx * mv.x) * C.moveSpeed * dt;
        pos.z += (fz * mv.y + rz * mv.x) * C.moveSpeed * dt;
        const lim = C.moveAreaHalf;
        if (pos.x < -lim) pos.x = -lim;
        if (pos.x > lim) pos.x = lim;
        if (pos.z < -lim) pos.z = -lim;
        if (pos.z > lim) pos.z = lim;
      }

      spinY += C.spinSpeedY * dt;
      spinX += C.spinSpeedX * dt;
      bobT += C.bobSpeed * dt;
      bob = Math.sin(bobT) * C.bobHeight;
    },

    render(alpha) {
      const b = prevBob + (bob - prevBob) * alpha;
      cube.position.lerpVectors(prevPos, pos, alpha);
      cube.position.y = centreY + b;
      cube.rotation.set(prevSpinX + (spinX - prevSpinX) * alpha, prevSpinY + (spinY - prevSpinY) * alpha, 0);

      // Orbit camera around the cube.
      const y = prevYaw + (yaw - prevYaw) * alpha;
      const p = prevPitch + (pitch - prevPitch) * alpha;
      focus.copy(cube.position);
      focus.y = centreY + C.cameraHeight;
      const flat = Math.cos(p) * C.cameraDistance;
      tmp.set(-Math.sin(y) * flat, Math.sin(p) * C.cameraDistance, Math.cos(y) * flat);
      camera.position.copy(focus).add(tmp);
      camera.lookAt(focus);
    },

    getDebugInfo() {
      return 'x ' + pos.x.toFixed(1) + '  z ' + pos.z.toFixed(1) + '  yaw ' + ((((yaw / DEG) % 360) + 360) % 360).toFixed(0) + '°';
    },
  };
}

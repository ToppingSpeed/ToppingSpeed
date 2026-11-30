// Topping Speed: shared materials.
// Toon shading with a 3-step gradient, inverted-hull outlines, and a world-space
// measuring grid (one line per metre) for the ground and test blocks.

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';

let gradient = null;
let outline = null;

export function toonGradient() {
  if (gradient) return gradient;
  const steps = CONFIG.TOON.gradientSteps;
  const data = new Uint8Array(steps.length);
  for (let i = 0; i < steps.length; i++) data[i] = Math.round(steps[i] * 255);
  gradient = new THREE.DataTexture(data, steps.length, 1, THREE.RedFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

export function toonMaterial(colour, extra) {
  return new THREE.MeshToonMaterial(Object.assign({ color: colour, gradientMap: toonGradient() }, extra || {}));
}

// Shared black inverted-hull material for outlines.
export function outlineMaterial() {
  if (!outline) outline = new THREE.MeshBasicMaterial({ color: CONFIG.COLOURS.outline, side: THREE.BackSide });
  return outline;
}

// Toon material with a measuring grid in world space. The grid is drawn on
// whichever plane a face lies in, so walls show their height in metres too.
// opts.ground: the big ground style (coloured lines and the X/Z axis lines).
export function gridMaterial(colour, opts) {
  const ground = !!(opts && opts.ground);
  const G = CONFIG.GROUND;
  const BG = CONFIG.BLOCK_GRID;
  const mat = toonMaterial(colour);
  const uniforms = {
    uMinorSpacing: { value: ground ? G.minorSpacing : BG.minorSpacing },
    uMajorSpacing: { value: ground ? G.majorSpacing : BG.majorSpacing },
    uMinorWidth: { value: G.minorLineWidthPx },
    uMajorWidth: { value: G.majorLineWidthPx },
    uFade: { value: new THREE.Vector2(G.minorFadeStart, G.minorFadeEnd) },
    uMinorColour: { value: new THREE.Color(ground ? G.minorColour : BG.lineColour) },
    uMajorColour: { value: new THREE.Color(ground ? G.majorColour : BG.lineColour) },
    uMinorStrength: { value: ground ? 0.7 : BG.minorStrength },
    uMajorStrength: { value: ground ? 0.55 : BG.majorStrength },
    uAxisXColour: { value: new THREE.Color(G.axisXColour) },
    uAxisZColour: { value: new THREE.Color(G.axisZColour) },
    uAxes: { value: ground ? 1 : 0 },
  };

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGridWorld;\nvarying vec3 vGridNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
        'vGridWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\n' +
        'vGridNormal = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vGridWorld;
        varying vec3 vGridNormal;
        uniform float uMinorSpacing;
        uniform float uMajorSpacing;
        uniform float uMinorWidth;
        uniform float uMajorWidth;
        uniform vec2 uFade;
        uniform vec3 uMinorColour;
        uniform vec3 uMajorColour;
        uniform float uMinorStrength;
        uniform float uMajorStrength;
        uniform vec3 uAxisXColour;
        uniform vec3 uAxisZColour;
        uniform float uAxes;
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
          vec3 an = abs(vGridNormal);
          vec2 gp = an.y > 0.5 ? vGridWorld.xz : (an.x > 0.5 ? vGridWorld.zy : vGridWorld.xy);
          float minorCells;
          float majorCells;
          float minorLine = tsGrid(gp, uMinorSpacing, uMinorWidth, minorCells);
          float majorLine = tsGrid(gp, uMajorSpacing, uMajorWidth, majorCells);
          minorLine *= 1.0 - smoothstep(uFade.x, uFade.y, minorCells);
          majorLine *= 1.0 - smoothstep(uFade.x, uFade.y, majorCells);
          vec3 col = diffuseColor.rgb;
          col = mix(col, uMinorColour, minorLine * uMinorStrength);
          col = mix(col, uMajorColour, majorLine * uMajorStrength);
          float onFloor = uAxes * step(0.5, an.y);
          col = mix(col, uAxisXColour, tsAxis(vGridWorld.z, uMajorWidth * 1.6) * onFloor);
          col = mix(col, uAxisZColour, tsAxis(vGridWorld.x, uMajorWidth * 1.6) * onFloor);
          diffuseColor.rgb = col;
        }`);
  };
  mat.customProgramCacheKey = () => 'ts-grid';
  return mat;
}

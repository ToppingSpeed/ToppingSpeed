// Topping Speed: sky, sun and fog.
// A gradient sky dome (#FF9F68 at the horizon to #6A4C93 overhead) with a low sun,
// one directional sun light with shadows, a hemisphere light and distance fog.
// Phase 7a animates these over the shift (golden hour, sunset, purple dusk).

import * as THREE from '../../lib/three.module.js';
import { CONFIG } from '../config.js';

const S = CONFIG.SKY;
const L = CONFIG.LIGHT;
const F = CONFIG.FOG;

const DEG = Math.PI / 180;

const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uBelow;
  uniform vec3 uSun;
  uniform vec3 uSunDir;
  uniform float uExponent;
  uniform float uGlowStrength;
  uniform float uGlowPower;
  uniform float uDisc;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = h >= 0.0
      ? mix(uHorizon, uTop, pow(h, uExponent))
      : mix(uHorizon, uBelow, pow(min(-h * 4.0, 1.0), 0.7));
    float s = max(dot(d, uSunDir), 0.0);
    col += uSun * pow(s, uGlowPower) * uGlowStrength;
    col = mix(col, uSun, smoothstep(uDisc, uDisc + 0.0003, s));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export function sunDirectionFrom(azimuthDeg, elevationDeg, out) {
  const az = azimuthDeg * DEG;
  const el = elevationDeg * DEG;
  // 0 = north (-Z), 90 = east (+X).
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}

export function createSky(scene) {
  const sunDir = sunDirectionFrom(S.sunAzimuthDeg, S.sunElevationDeg, new THREE.Vector3());

  const uniforms = {
    uTop: { value: new THREE.Color(S.topColour) },
    uHorizon: { value: new THREE.Color(S.horizonColour) },
    uBelow: { value: new THREE.Color(S.belowColour) },
    uSun: { value: new THREE.Color(S.sunColour) },
    uSunDir: { value: sunDir.clone() },
    uExponent: { value: S.gradientExponent },
    uGlowStrength: { value: S.sunGlowStrength },
    uGlowPower: { value: S.sunGlowPower },
    uDisc: { value: S.sunDiscSize },
  };

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(S.radius, 32, 16),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: false,
    }),
  );
  dome.name = 'sky';
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  scene.add(dome);

  scene.fog = new THREE.Fog(F.colour, F.near, F.far);

  const hemi = new THREE.HemisphereLight(L.hemiSkyColour, L.hemiGroundColour, L.hemiIntensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(L.sunColour, L.sunIntensity);
  sun.castShadow = false;
  sun.shadow.bias = L.shadowBias;
  sun.shadow.normalBias = L.shadowNormalBias;
  const cam = sun.shadow.camera;
  cam.left = -L.shadowExtent;
  cam.right = L.shadowExtent;
  cam.top = L.shadowExtent;
  cam.bottom = -L.shadowExtent;
  cam.near = 1;
  cam.far = L.sunDistance * 2 + L.shadowExtent;
  scene.add(sun);
  scene.add(sun.target);

  return {
    dome,
    sun,
    hemi,
    sunDir,

    // Keeps the dome around the camera and the sun's shadow box around the focus point.
    update(camera, focus) {
      dome.position.copy(camera.position);
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(sunDir, L.sunDistance);
    },

    // Shadow map size 0 turns shadows off.
    setShadowMapSize(size) {
      const on = size > 0;
      sun.castShadow = on;
      if (on && sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        if (sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
      }
    },
  };
}

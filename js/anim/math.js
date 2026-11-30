// Topping Speed: animation math toolbox (docs/ANIMATION_GUIDE.md, "Math toolbox").
// Damping, easing, springs, shortest-angle turning and smooth noise.
// Everything is frame-rate independent: pass the real dt in seconds.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (x, target, lambda, dt) => lerp(x, target, 1 - Math.exp(-lambda * dt));
export const smoothstep = (t) => t * t * (3 - 2 * t);
export const remap01 = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
export const smoothRange = (x, a, b) => smoothstep(remap01(x, a, b));

export const ease = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t) => (t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
};

// Shortest signed difference between two angles (radians).
export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
export const dampAngle = (a, b, lambda, dt) => a + angleDelta(a, b) * (1 - Math.exp(-lambda * dt));
export const wrapAngle = (a) => angleDelta(0, a);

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
  const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps; // substep for stability
  for (let i = 0; i < steps; i++) {
    s.v += (k * (goal - s.x) - c * s.v) * h;
    s.x += s.v * h;
  }
}

export const spring = (x = 0) => ({ x, v: 0 });

// Smooth wandering noise for idles (no library needed).
export const wobble = (t, seed = 0) =>
  0.5 * Math.sin(t * 1.3 + seed) + 0.3 * Math.sin(t * 2.7 + 1.7 + seed * 2) + 0.2 * Math.sin(t * 4.1 + 0.4 + seed * 3);

// Small seeded random generator, so every character varies the same way each load.
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Rotations: damp quaternions with slerp, never by damping Euler angles one by one.
// q.slerp(targetQ, 1 - Math.exp(-lambda * dt));

// Topping Speed: the cast (docs/ANIMATION_GUIDE.md, "Cast list").
// Each entry is a look for buildCharacter() plus how its animator behaves.
// Every role has its own silhouette: courier = cap + box; thieves = hoods and
// hunched backs; cops = peaked hat and broad shoulders.

import { part, ball, cyl, ring, joint, decal, canvasTexture, buildCharacter } from './build.js';
import { spring, rng } from './math.js';

const WHITE = 0xf8f9fa;
const INK = 0x1b1420;

function dangler(r, node, o = {}) {
  r.danglers.push(Object.assign({ node, kind: 'swing', s: spring(), gain: 1, freq: 2.5, zeta: 0.35 }, o));
  return node;
}

// ---------- Hair, hats and bags (shared by the named cast and pedestrians) ----------

export const HAIR_STYLES = ['short', 'spiky', 'bob', 'ponytail', 'bun', 'afro'];

export function addHair(r, style, c) {
  const h = r.head;
  if (style === 'afro') {
    part(h, 0.56, 0.34, 0.52, c, { y: 0.40, z: -0.03, r: 0.15 });
    return;
  }
  part(h, 0.45, 0.12, 0.43, c, { y: 0.41, r: 0.05 });                 // top
  part(h, 0.44, 0.16, 0.10, c, { y: 0.31, z: -0.165, r: 0.04 });      // back
  switch (style) {
    case 'spiky':
      for (let i = 0; i < 5; i++) {
        part(h, 0.10, 0.12, 0.10, c, { x: -0.16 + i * 0.08, y: 0.48 + (i % 2) * 0.02, z: 0.06 - (i % 2) * 0.1, rz: (i - 2) * 0.25, rx: 0.3, r: 0.03 });
      }
      part(h, 0.44, 0.06, 0.06, c, { y: 0.36, z: 0.19, r: 0.025 });   // fringe
      break;
    case 'bob':
      part(h, 0.45, 0.30, 0.10, c, { y: 0.24, z: -0.17, r: 0.04 });
      for (const s of [-1, 1]) part(h, 0.06, 0.28, 0.36, c, { x: s * 0.215, y: 0.26, z: -0.02, r: 0.025 });
      part(h, 0.44, 0.07, 0.07, c, { y: 0.355, z: 0.19, r: 0.03 });
      break;
    case 'ponytail': {
      const pt = joint(h, 'ponytail', 0, 0.36, -0.21);
      part(pt, 0.11, 0.26, 0.10, c, { y: -0.12, z: -0.02, r: 0.045 });
      ball(pt, 0.04, 0.03, 0.04, 0xe63946, { y: 0.0, outline: false });
      dangler(r, pt, { gain: 1.4, freq: 2.2, zeta: 0.3, baseX: -0.15 });
      break;
    }
    case 'bun':
      ball(h, 0.10, 0.09, 0.10, c, { y: 0.52, z: -0.10 });
      break;
    default:
      part(h, 0.44, 0.05, 0.06, c, { y: 0.37, z: 0.19, r: 0.02 });
      break;
  }
}

export const HATS = ['none', 'beanie', 'cap', 'bucket'];

export function addHat(r, kind, c) {
  const h = r.head;
  switch (kind) {
    case 'beanie':
      part(h, 0.46, 0.17, 0.44, c, { y: 0.43, r: 0.07 });
      part(h, 0.47, 0.07, 0.45, c, { y: 0.35, r: 0.03 });
      ball(h, 0.05, 0.05, 0.05, WHITE, { y: 0.53 });
      break;
    case 'cap':
      part(h, 0.45, 0.13, 0.43, c, { y: 0.42, r: 0.06 });
      part(h, 0.30, 0.03, 0.17, c, { y: 0.38, z: 0.28, r: 0.015 });
      break;
    case 'bucket':
      cyl(h, 0.21, 0.24, 0.16, c, { y: 0.44 });
      cyl(h, 0.33, 0.33, 0.02, c, { y: 0.37 });
      break;
    default:
      break;
  }
}

export const BAGS = ['none', 'backpack', 'shoulder'];

export function addBag(r, kind, c) {
  if (kind === 'backpack') {
    const bp = joint(r.chest, 'backpack', 0, 0.06, -0.15);
    part(bp, 0.36, 0.40, 0.16, c, { y: -0.02, z: -0.08, r: 0.06 });
    part(bp, 0.26, 0.14, 0.05, c, { y: -0.12, z: -0.18, r: 0.03 });
    for (const s of [-1, 1]) part(r.chest, 0.05, 0.30, 0.05, INK, { x: s * 0.16, y: 0.12, z: 0.13, r: 0.02, outline: false });
    dangler(r, bp, { gain: 0.25, freq: 3, zeta: 0.4, limit: 0.15 });
  } else if (kind === 'shoulder') {
    part(r.chest, 0.05, 0.62, 0.03, INK, { y: 0.02, z: 0.15, rz: 0.75, r: 0.015, outline: false });
    const bag = joint(r.hips, 'bag', -0.26, 0.02, 0.02);
    part(bag, 0.10, 0.24, 0.28, c, { y: -0.06, r: 0.04 });
    dangler(r, bag, { gain: 0.8, freq: 2.2, zeta: 0.3, limit: 0.5 });
  }
}

// Stripes along a limb part's outer side (tracksuits).
function limbStripes(r, colour, T, H) {
  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R';
    part(r['shoulder' + k], 0.02, 0.27 * H, 0.04, colour, { x: s * 0.077 * T, y: -0.13 * H, r: 0.008, outline: false });
    part(r['elbow' + k], 0.02, 0.25 * H, 0.04, colour, { x: s * 0.072 * T, y: -0.12 * H, r: 0.008, outline: false });
    part(r['thigh' + k], 0.02, 0.32 * H, 0.05, colour, { x: s * 0.097 * T, y: -0.155 * H, r: 0.008, outline: false });
    part(r['knee' + k], 0.02, 0.30 * H, 0.05, colour, { x: s * 0.087 * T, y: -0.145 * H, r: 0.008, outline: false });
  }
}

// ---------- Patterned fabrics ----------

function stripeTexture(a, b, n) {
  return canvasTexture('stripes|' + a + '|' + b + '|' + n, [64, 64], (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h);
    g.fillStyle = b;
    for (let i = 0; i < n; i++) g.fillRect(0, (i + 0.5) * h / n, w, h / n / 2);
  });
}

function hawaiianTexture() {
  return canvasTexture('hawaiian', [128, 128], (g) => {
    g.fillStyle = '#F4A261'; g.fillRect(0, 0, 128, 128);
    const leaf = (x, y, a) => {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = '#2A9D8F';
      g.beginPath(); g.ellipse(0, 0, 16, 6, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    };
    const flower = (x, y, c) => {
      g.fillStyle = c;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        g.beginPath(); g.ellipse(x + Math.cos(a) * 8, y + Math.sin(a) * 8, 7, 5, a, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#FFC93C';
      g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
    };
    leaf(30, 46, 0.6); leaf(96, 100, -0.5); leaf(100, 30, 2.2); leaf(20, 104, 2.6);
    flower(30, 28, '#E63946'); flower(92, 72, '#FFFFFF'); flower(48, 96, '#E63946'); flower(110, 120, '#FFFFFF');
  });
}

function hiVisTexture() {
  return stripeTexture('#FF9F1C', '#E8E8E8', 2);
}

// ---------- The courier ----------

export const COURIER = {
  id: 'courier', name: 'Courier', role: 'Player',
  look: { name: 'courier', skin: 0xf2c79e, shirt: 0xe63946, pants: 0x2b2d42, shoes: 0x1d1d1d, soles: 0xf4f1e8,
    cap: 0xe63946, capButton: 0xf4f1e8, hair: 0x4a2c1d, logo: true, box: true },
  anim: { carry: true, anime: true },
};

// ---------- Named cast ----------

export const CAST = [
  COURIER,
  {
    id: 'snatcher', name: 'Snatcher', role: 'Thief',
    look: { build: 'slim', skin: 0xd9a066, shirt: 0x3a7d44, forearm: 0x3a7d44, pants: 0x22223b, shoes: 0x2b2d42, soles: 0xf8f9fa,
      extras(r, L) {
        const h = r.head;
        // Hood: an open-front shell over the head.
        part(h, 0.52, 0.09, 0.48, L.shirt, { y: 0.465, z: -0.01, r: 0.04 });
        part(h, 0.52, 0.44, 0.09, L.shirt, { y: 0.25, z: -0.24, r: 0.04 });
        for (const s of [-1, 1]) part(h, 0.07, 0.42, 0.46, L.shirt, { x: s * 0.245, y: 0.26, z: -0.01, r: 0.03 });
        part(h, 0.52, 0.05, 0.06, 0x2c5e34, { y: 0.425, z: 0.21, r: 0.02, outline: false });
        part(h, 0.43, 0.11, 0.41, 0x222222, { y: 0.115, r: 0.04 });          // mask band
        const flap = joint(r.chest, 'hoodFlap', 0, 0.25, -0.15);
        part(flap, 0.30, 0.16, 0.06, L.shirt, { y: -0.07, r: 0.03 });
        dangler(r, flap, { gain: 1.2, baseX: 0.25 });
        part(r.chest, 0.22, 0.10, 0.03, 0x2c5e34, { y: -0.02, z: 0.145, r: 0.015, outline: false }); // pouch pocket
      } },
    anim: { posture: { spineFwd: 10, headDown: -8, shoulderOutL: 15, shoulderOutR: 15 }, gait: { armsOut: 15 }, anime: false },
    signature: 'thiefLunge',
  },
  {
    id: 'sprinter', name: 'Sprinter', role: 'Thief',
    look: { build: 'slim', skin: 0x8d5524, shirt: 0xd62828, forearm: 0xd62828, pants: 0xd62828, shoes: WHITE, soles: 0xd62828,
      extras(r, L) {
        limbStripes(r, WHITE, r.dims.T, r.dims.H);
        part(r.head, 0.45, 0.06, 0.43, WHITE, { y: 0.32, r: 0.025 });            // headband
        addHair(r, 'short', 0x1b1420);
        part(r.chest, 0.06, 0.24, 0.02, WHITE, { y: 0.10, z: 0.147, r: 0.01, outline: false }); // zip
      } },
    anim: { posture: { spineFwd: 10, shoulderOutL: 10, shoulderOutR: 10 }, gait: { armsOut: 25 }, anime: false },
    signature: 'thiefLunge',
  },
  {
    id: 'rat', name: 'Rooftop Rat', role: 'Thief',
    look: { build: 'slim', skin: 0xe8b98a, shirt: 0x6c757d, forearm: 0x6c757d, pants: 0x495057, hands: 0x343a40, shoes: 0x343a40,
      extras(r) {
        const h = r.head;
        part(h, 0.46, 0.17, 0.44, 0x343a40, { y: 0.43, r: 0.07 });               // beanie
        part(h, 0.47, 0.07, 0.45, 0x2b2f33, { y: 0.35, r: 0.03 });
        part(h, 0.45, 0.13, 0.43, 0xb5523b, { y: 0.10, r: 0.05 });               // scarf over the mouth
        part(r.chest, 0.30, 0.08, 0.30, 0xb5523b, { y: 0.24, r: 0.035 });
        const tail = joint(r.chest, 'scarfTail', 0.08, 0.24, -0.15);
        part(tail, 0.09, 0.30, 0.04, 0xb5523b, { y: -0.14, r: 0.02 });
        dangler(r, tail, { gain: 1.5, freq: 2.5, zeta: 0.35, baseX: 0.3 });
      } },
    anim: { posture: { spineFwd: 15, chestFwd: 8, headDown: -16, shoulderOutL: 6, shoulderOutR: 6 }, anime: false },
    signature: 'thiefLunge',
  },
  {
    id: 'bikeBandit', name: 'Bike Bandit', role: 'Thief',
    look: { skin: 0xc68642, shirt: 0x8d99ae, pants: 0x2b2d42, shoes: 0x1d1d1d,
      extras(r) {
        const h = r.head;
        ball(h, 0.255, 0.2, 0.245, 0xffc93c, { y: 0.38, z: -0.01 });             // round helmet
        part(h, 0.40, 0.04, 0.08, 0x1b1420, { y: 0.33, z: 0.2, r: 0.015, outline: false });
        part(h, 0.04, 0.12, 0.04, 0x1b1420, { x: 0.2, y: 0.22, z: 0.02, r: 0.015, outline: false });  // chin strap
        part(h, 0.04, 0.12, 0.04, 0x1b1420, { x: -0.2, y: 0.22, z: 0.02, r: 0.015, outline: false });
        part(r.chest, 0.04, 0.24, 0.02, 0xedf2f4, { y: 0.10, z: 0.147, r: 0.01, outline: false });
      } },
    anim: { anime: false },
    signature: 'bike',
  },
  {
    id: 'cop', name: 'Cop', role: 'Police',
    look: { build: 'stocky', width: 1.18, skin: 0xf1c27d, shirt: 0x1d3557, pants: 0x1d3557, shoes: 0x111111,
      extras(r) {
        const h = r.head;
        part(h, 0.45, 0.10, 0.43, 0x14213d, { y: 0.41, r: 0.03 });               // peaked hat: band
        part(h, 0.52, 0.07, 0.52, 0x14213d, { y: 0.48, z: 0.01, r: 0.03 });      // top
        part(h, 0.34, 0.025, 0.15, 0x111111, { y: 0.375, z: 0.265, rx: 0.25, r: 0.01 }); // visor
        part(h, 0.08, 0.08, 0.02, 0xffc93c, { y: 0.43, z: 0.222, r: 0.012, outline: false }); // badge
        const W = r.dims.W;
        part(r.hips, 0.42 * W, 0.06, 0.28 * W, 0x111111, { y: 0.09, r: 0.02 });  // belt
        part(r.hips, 0.07, 0.05, 0.02, 0xffc93c, { y: 0.09, z: 0.143 * W, r: 0.01, outline: false });
        part(r.chest, 0.06, 0.07, 0.02, 0xffc93c, { x: 0.12, y: 0.15, z: 0.152, r: 0.01, outline: false });
        for (const s of [-1, 1]) part(r.chest, 0.16, 0.04, 0.29, 0x14213d, { x: s * 0.2 * W, y: 0.22, r: 0.015, outline: false }); // epaulettes
      } },
    anim: { posture: { spineFwd: -2 }, leanOverride: 6, armOverride: { pose: 'copHatHold' }, anime: false },
    signature: 'copRun',
  },
  {
    id: 'rosa', name: 'Grandma Rosa', role: 'Customer',
    look: { build: 'slim', height: 0.88, skin: 0xf1d0b5, shirt: 0xb392ac, forearm: 0xb392ac, pants: 0x6d597a, shin: 0xf1d0b5, shoes: 0x6b4226,
      face: { lashes: true },
      extras(r) {
        const h = r.head;
        part(h, 0.45, 0.12, 0.43, 0xc9c9c9, { y: 0.41, r: 0.05 });               // grey hair
        part(h, 0.44, 0.22, 0.10, 0xc9c9c9, { y: 0.28, z: -0.165, r: 0.04 });
        ball(h, 0.11, 0.10, 0.11, 0xc9c9c9, { y: 0.52, z: -0.09 });              // bun
        for (const s of [-1, 1]) ring(h, 0.052, 0.011, 0x8a6a3a, { x: s * 0.07, y: 0.245, z: 0.212, outline: false }); // glasses
        part(h, 0.05, 0.012, 0.012, 0x8a6a3a, { y: 0.255, z: 0.212, outline: false });
        part(r.hips, 0.44, 0.34, 0.32, 0x6d597a, { y: -0.12, r: 0.06 });         // skirt
        for (const y of [0.17, 0.08, -0.01]) part(r.chest, 0.03, 0.03, 0.02, 0xf4f1e8, { y, z: 0.148, r: 0.01, outline: false }); // buttons
      } },
    anim: { posture: { spineFwd: 8, headDown: -6 }, gait: { cycleMul: 0.8, armMul: 0.6 }, anime: false },
    signature: 'clap',
  },
  {
    id: 'gamer', name: 'Gamer Kid', role: 'Customer',
    look: { build: 'kid', skin: 0xf2c79e, shirt: 0x7209b7, forearm: 0x7209b7, pants: 0x3a0ca3, shoes: WHITE, soles: 0x7209b7,
      extras(r) {
        const h = r.head;
        addHair(r, 'spiky', 0x6b4226);
        ring(h, 0.245, 0.022, 0x222222, { y: 0.22, rz: 0, arc: Math.PI, outline: true });   // headset band
        for (const s of [-1, 1]) cyl(h, 0.075, 0.075, 0.06, 0x222222, { x: s * 0.235, y: 0.22, rz: Math.PI / 2 });
        for (const s of [-1, 1]) cyl(h, 0.05, 0.05, 0.062, 0x4cc9f0, { x: s * 0.236, y: 0.22, rz: Math.PI / 2, outline: false });
        part(h, 0.025, 0.025, 0.2, 0x222222, { x: 0.23, y: 0.15, z: 0.1, ry: -0.3, r: 0.01, outline: false }); // mic boom
        ball(h, 0.025, 0.025, 0.025, 0x4cc9f0, { x: 0.17, y: 0.13, z: 0.2, outline: false });
        part(r.chest, 0.18, 0.14, 0.02, 0x4cc9f0, { y: 0.11, z: 0.147, r: 0.02, outline: false });
      } },
    anim: { gait: { cycleMul: 0.8 }, anime: false },
    signature: 'fistPump',
  },
  {
    id: 'dee', name: 'Office Worker Dee', role: 'Customer',
    look: { skin: 0xe0ac69, shirt: WHITE, forearm: WHITE, pants: 0x495057, shoes: 0x1d1d1d,
      face: { lashes: true },
      extras(r) {
        addHair(r, 'bob', 0x2b1d14);
        const tie = joint(r.chest, 'tie', 0, 0.21, 0.152);
        part(tie, 0.07, 0.05, 0.03, 0x264653, { y: -0.01, r: 0.01 });
        part(tie, 0.07, 0.22, 0.02, 0x264653, { y: -0.14, r: 0.012 });
        dangler(r, tie, { gain: 0.9, freq: 2.8, zeta: 0.35, limit: 0.6 });
        for (const s of [-1, 1]) part(r.chest, 0.025, 0.22, 0.02, 0xe63946, { x: s * 0.09, y: 0.12, z: 0.15, rz: s * 0.35, r: 0.008, outline: false });
        const badge = joint(r.chest, 'badge', 0.05, 0.02, 0.155);
        part(badge, 0.08, 0.10, 0.012, WHITE, { y: -0.05, r: 0.01 });
        part(badge, 0.06, 0.025, 0.014, 0x264653, { y: -0.03, r: 0.005, outline: false });
        dangler(r, badge, { gain: 1.2, freq: 3, zeta: 0.3, limit: 0.7 });
      } },
    anim: {},
    signature: 'phoneCheck',
  },
  {
    id: 'max', name: 'Party Host Max', role: 'Customer',
    look: { skin: 0xc68642, shirt: 0xffffff, pants: 0xc9a66b, shoes: 0x6b4226,
      extras(r) {
        const h = r.head;
        addHair(r, 'short', 0x1b1420);
        const hat = joint(h, 'partyHat', 0.06, 0.46, -0.02);
        hat.rotation.z = -0.25;
        const stripes = canvasTexture('partyHat', [64, 64], (g) => {
          g.fillStyle = '#4CC9F0'; g.fillRect(0, 0, 64, 64);
          g.fillStyle = '#FFC93C';
          for (let i = 0; i < 4; i++) g.fillRect(0, i * 16, 64, 8);
        });
        cyl(hat, 0.012, 0.12, 0.30, 0xffffff, { y: 0.15, map: stripes });
        ball(hat, 0.04, 0.04, 0.04, 0xe63946, { y: 0.31 });
        dangler(r, hat, { gain: 0.6, freq: 3.5, zeta: 0.25, limit: 0.35, baseZ: -0.25 });
        part(h, 0.36, 0.07, 0.02, INK, { y: 0.24, z: 0.212, r: 0.01, outline: false });    // sunglasses
        for (const s of [-1, 1]) part(h, 0.13, 0.09, 0.025, 0x222244, { x: s * 0.075, y: 0.235, z: 0.213, r: 0.025 });
        part(r.chest, 0.14, 0.06, 0.02, 0xf4a261, { y: 0.21, z: 0.148, r: 0.01, outline: false });
      },
      shirtMap: hawaiianTexture },
    anim: {},
    signature: 'laugh',
  },
  {
    id: 'brad', name: 'Gym Bro Brad', role: 'Customer',
    look: { build: 'stocky', chest: 1.25, limb: 1.2, skin: 0xe0ac69, shirt: 0xf1faee, sleeve: 0xe0ac69, pants: 0x457b9d, shin: 0xe0ac69, shoes: 0xe63946, soles: WHITE,
      extras(r) {
        addHair(r, 'short', 0x3b2418);
        for (const s of [1, -1]) {
          const k = s > 0 ? 'L' : 'R';
          part(r['elbow' + k], 0.17 * r.dims.T, 0.06, 0.17 * r.dims.T, 0xe63946, { y: -0.21 * r.dims.H, r: 0.025 });
        }
      } },
    anim: { posture: { chestFwd: -6, shoulderOutL: 14, shoulderOutR: 14 } },
    signature: 'fistPump',
  },
  {
    id: 'sal', name: 'Dock Worker Sal', role: 'Customer',
    look: { build: 'stocky', skin: 0xd9a066, shirt: 0x3d405b, forearm: 0x3d405b, pants: 0x34568b, shoes: 0x6b4226,
      face: { moustache: 0x5c4033 },
      extras(r) {
        const h = r.head;
        ball(h, 0.235, 0.17, 0.225, 0xffc93c, { y: 0.40 });                        // hard hat
        cyl(h, 0.26, 0.26, 0.025, 0xffc93c, { y: 0.375 });
        part(h, 0.06, 0.05, 0.40, 0xf0b429, { y: 0.55, r: 0.02, outline: false });
        const W = r.dims.W, H = r.dims.H;
        const vis = hiVisTexture();
        part(r.chest, 0.52 * W, 0.25 * H, 0.31 * (1 + (W - 1) * 0.7), 0xffffff, { y: 0.10 * H, r: 0.07, map: vis });   // hi-vis vest
        part(r.spine, 0.46 * W, 0.22 * H, 0.29 * (1 + (W - 1) * 0.7), 0xff9f1c, { y: 0.19 * H, r: 0.06 });
      } },
    anim: { posture: { shoulderOutL: 6, shoulderOutR: 6 } },
    signature: 'armsCrossed',
  },
  {
    id: 'kai', name: 'Lifeguard Kai', role: 'Customer',
    look: { skin: 0x8d5524, shirt: 0x8d5524, pants: 0xe63946, shin: 0x8d5524, shoes: 0xffc93c, soles: WHITE,
      extras(r) {
        const h = r.head;
        addHair(r, 'short', 0x1b1420);
        part(h, 0.46, 0.06, 0.44, WHITE, { y: 0.34, r: 0.025 });                 // sun visor
        part(h, 0.32, 0.025, 0.18, 0x2a9d8f, { y: 0.335, z: 0.28, rx: 0.12, r: 0.01 });
        part(r.chest, 0.27, 0.02, 0.27, 0xffc93c, { y: 0.21, r: 0.01, outline: false });   // whistle cord
        const w = joint(r.chest, 'whistle', 0, 0.2, 0.152);
        part(w, 0.015, 0.14, 0.012, 0xffc93c, { y: -0.07, r: 0.005, outline: false });
        part(w, 0.06, 0.04, 0.05, 0xe63946, { y: -0.15, r: 0.012 });
        dangler(r, w, { gain: 1.2, freq: 3, zeta: 0.3, limit: 0.6 });
        part(r.hips, 0.42, 0.05, 0.28, WHITE, { y: 0.09, r: 0.02, outline: false });
      } },
    anim: {},
    signature: 'thumbsUp',
  },
  {
    id: 'twinA', name: 'Twin (left)', role: 'Customer',
    look: twinLook(), anim: {}, signature: 'wave',
  },
  {
    id: 'twinB', name: 'Twin (right)', role: 'Customer',
    look: twinLook(), anim: { mirror: true }, signature: 'wave', mirror: true,
  },
  {
    id: 'margo', name: 'Cat Lady Margo', role: 'Customer',
    look: { build: 'slim', skin: 0xf2c79e, shirt: 0x84a59d, pants: 0x84a59d, shin: 0xf2c79e, shoes: 0x6d597a,
      face: { lashes: true },
      extras(r) {
        addHair(r, 'bob', 0xd4a373);
        part(r.hips, 0.46, 0.46, 0.34, 0x84a59d, { y: -0.16, r: 0.07 });          // dress skirt
        // The cat, sitting on her right shoulder.
        const cat = joint(r.chest, 'cat', -0.20, 0.30, -0.02);
        const orange = 0xf4a261;
        ball(cat, 0.10, 0.08, 0.13, orange, { y: 0.05 });
        const head = joint(cat, 'catHead', 0, 0.13, 0.1);
        ball(head, 0.075, 0.065, 0.07, orange, {});
        for (const s of [-1, 1]) cyl(head, 0.002, 0.03, 0.05, orange, { x: s * 0.045, y: 0.07, segments: 4 });
        for (const s of [-1, 1]) ball(head, 0.012, 0.016, 0.01, INK, { x: s * 0.03, y: 0.01, z: 0.065, outline: false });
        let seg = joint(cat, 'tail0', 0, 0.06, -0.12);
        seg.rotation.x = -0.6;
        for (let i = 0; i < 3; i++) {
          part(seg, 0.035, 0.035, 0.1, orange, { z: -0.05, r: 0.015 });
          dangler(r, seg, { gain: 1.6 - i * 0.2, freq: 2.5 - i * 0.3, zeta: 0.35, baseX: i === 0 ? -0.6 : 0.3, limit: 0.8 });
          if (i < 2) {
            const next = joint(seg, 'tail' + (i + 1), 0, 0, -0.095);
            seg = next;
          }
        }
        r.cat = { group: cat, head };
      } },
    anim: { gait: { armMul: 0.7 } },
    signature: 'wave',
  },
  {
    id: 'mayor', name: 'Mayor Cheddar', role: 'Customer',
    look: { build: 'stocky', width: 1.2, skin: 0xf2c79e, shirt: 0x6d597a, pants: 0x6d597a, shoes: 0x1b1420,
      face: { moustache: 0xe9e3d5 },
      extras(r) {
        const h = r.head;
        cyl(h, 0.165, 0.165, 0.30, 0x1b1420, { y: 0.57 });                          // top hat
        cyl(h, 0.255, 0.255, 0.025, 0x1b1420, { y: 0.42 });
        cyl(h, 0.168, 0.168, 0.06, 0xffc93c, { y: 0.46, outline: false });
        const W = r.dims.W;
        part(r.chest, 0.09, 0.62, 0.02, 0xe63946, { y: 0.06, z: 0.152 * W, rz: 0.72, r: 0.01, outline: false }); // sash
        part(r.spine, 0.09, 0.40, 0.02, 0xe63946, { x: 0.1, y: 0.18, z: 0.142 * W, rz: 0.72, r: 0.01, outline: false });
        ring(r.chest, 0.17, 0.016, 0xffc93c, { y: 0.17, z: 0.07, rx: -1.25, outline: false });   // mayoral chain
        cyl(r.chest, 0.045, 0.045, 0.02, 0xffc93c, { y: 0.06, z: 0.158 * W, rx: Math.PI / 2 });
        part(r.chest, 0.05, 0.05, 0.02, WHITE, { y: 0.21, z: 0.152 * W, r: 0.01, outline: false });
      } },
    anim: { posture: { chestFwd: -5, spineFwd: -3 } },
    signature: 'wave',
  },
];

function twinLook() {
  return { build: 'kid', skin: 0xf2c79e, shirt: 0xffffff, forearm: 0xf2c79e, pants: 0x264653, shoes: 0xe63946, soles: WHITE,
    shirtMap: () => stripeTexture('#2A9D8F', '#F4F1E8', 4),
    extras(r) {
      addHair(r, 'bob', 0xc1440e);
    } };
}

// ---------- Pedestrians ----------

const SKINS = [0xf2c79e, 0xe0ac69, 0xc68642, 0x8d5524, 0xf1d0b5, 0xd9a066];
const PALETTE = [0xe63946, 0xffc93c, 0x2a9d8f, 0xe9c46a, 0xb5523b, 0x9aa5b1, 0x6ec6ff, 0x6a4c93, 0xf4a261, 0x457b9d, 0x84a59d, 0xb392ac];
const DARKS = [0x2b2d42, 0x3d405b, 0x495057, 0x264653, 0x6d597a, 0x34568b, 0x22223b];
const HAIRS = [0x1b1420, 0x3b2418, 0x6b4226, 0xc1440e, 0xd4a373, 0xc9c9c9];

export function pedestrianLook(seed) {
  const R = rng(seed * 2654435761);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const build = pick(['normal', 'normal', 'slim', 'stocky', 'kid']);
  const hat = R() < 0.4 ? pick(HATS.slice(1)) : 'none';
  const style = pick(HAIR_STYLES);
  const hair = pick(HAIRS);
  const bag = pick(BAGS);
  const top = pick(PALETTE), bagC = pick(PALETTE);
  const longSleeves = R() < 0.5;
  return {
    name: 'pedestrian' + seed, build, skin: pick(SKINS), shirt: top, forearm: longSleeves ? top : undefined,
    pants: pick(DARKS), shoes: pick([0x1d1d1d, 0xf8f9fa, 0x6b4226, 0xe63946]),
    face: { lashes: R() < 0.4 },
    extras(r) {
      if (hat === 'none' || style === 'ponytail' || style === 'bob') addHair(r, style === 'afro' && hat !== 'none' ? 'short' : style, hair);
      if (hat !== 'none') addHat(r, hat, pick(PALETTE));
      addBag(r, bag, bagC);
    },
  };
}

export function pedestrianEntry(seed) {
  return { id: 'ped' + seed, name: 'Pedestrian #' + seed, role: 'Pedestrian', look: pedestrianLook(seed),
    anim: { gait: { cycleMul: 1.3 / 1.5, armMul: 0.75 }, anime: false }, signature: 'walk' };
}

// Builds a cast member (resolving lazily-made textures).
export function buildCastMember(entry) {
  const look = Object.assign({}, entry.look);
  if (typeof look.shirtMap === 'function') look.shirtMap = look.shirtMap();
  return buildCharacter(look);
}

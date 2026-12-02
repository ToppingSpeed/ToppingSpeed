// Topping Speed Anim Lab: scripted moves.
// Each move is a tiny deterministic simulation (60 Hz) that produces the same
// movement snapshot and events the real player sends, so the animator plays
// exactly what it would in game. Characters travel along +Z (game yaw = π).

const G = 30;
const FACE_Z = Math.PI;      // game yaw facing +Z

function approach(x, t, step) {
  return x < t ? Math.min(t, x + step) : Math.max(t, x - step);
}

// Shared helpers on the move state s.
function ground(s, dt, target, accel = 50) {
  s.state = 'ground';
  s.vy = 0;
  s.speed = approach(s.speed, target, accel * dt);
  s.y = s.groundY;
}
function fly(s, dt) {
  s.state = 'air';
  const vy0 = s.vy;
  s.vy = Math.max(s.vy - G * dt, -45);
  s.y += (vy0 + s.vy) * 0.5 * dt;
}
function landed(s, emit, opts = {}) {
  if (s.state !== 'air' || s.y > s.groundY || s.vy > 0) return false;
  const impact = -s.vy;
  s.y = s.groundY;
  s.vy = 0;
  if (opts.roll && impact > 16) {
    s.speed *= 0.8;
    emit('roll', 0);
    s.state = 'roll';
  } else if (impact > 16) {
    s.speed *= 0.3;
    emit('hardLanding', 10);
    s.state = 'stumble';
  } else {
    emit('land', impact);
    s.state = 'ground';
  }
  s.stateStart = s.t;
  return true;
}
function move(s, dt) {
  s.x += Math.sin(s.yaw) * s.speed * dt;
  s.z += -Math.cos(s.yaw) * s.speed * dt;
}
function jump(s, emit, v = 10) {
  s.vy = v;
  s.state = 'air';
  emit('jump', 0);
}

export const MOVES = [
  {
    id: 'runJump', name: 'Jump (running)', dur: 1.7,
    step(s, dt, emit) {
      if (s.t < 0.45) ground(s, dt, 6);
      else if (!s.jumped) { s.jumped = true; jump(s, emit); }
      if (s.state === 'air') { fly(s, dt); landed(s, emit); }
      else if (s.t >= 0.45) ground(s, dt, 6);
      move(s, dt);
    },
  },
  {
    id: 'standJump', name: 'Jump (standing)', dur: 1.6,
    step(s, dt, emit) {
      if (s.t >= 0.5 && !s.jumped) { s.jumped = true; jump(s, emit); }
      if (s.state === 'air') { fly(s, dt); landed(s, emit); } else ground(s, dt, 0);
    },
  },
  {
    id: 'doubleJump', name: 'Double jump (flip)', dur: 2.1,
    step(s, dt, emit) {
      if (s.t >= 0.3 && !s.jumped) { s.jumped = true; jump(s, emit); }
      if (s.state === 'air' && s.t >= 0.78 && !s.dj) { s.dj = true; s.vy = 9; emit('doubleJump', 0); }
      if (s.state === 'air') { fly(s, dt); landed(s, emit); } else ground(s, dt, 7);
      move(s, dt);
    },
  },
  {
    id: 'wallKick', name: 'Wall kick', dur: 1.9,
    obstacles: [{ min: [1.0, 0, 1.5], max: [1.4, 6, 7], colour: 0xb5523b }],
    step(s, dt, emit) {
      if (s.t >= 0.15 && !s.jumped) { s.jumped = true; s.speed = 6; jump(s, emit); }
      if (s.state === 'air' && s.t >= 0.6 && !s.kicked) {
        // Wall on the left (+X): its normal points -X. Kick away and keep some speed along it.
        s.kicked = true;
        const nx = -1, nz = 0;
        const vx = nx * 9, vz = 3;
        s.speed = Math.hypot(vx, vz);
        s.yaw = Math.atan2(vx, -vz);
        s.vy = 10;
        s.kickNx = nx;
        s.kickNz = nz;
        emit('wallKick', 0);
      }
      if (s.state === 'air') { fly(s, dt); landed(s, emit); } else if (s.t > 0.15) ground(s, dt, 4, 30);
      move(s, dt);
    },
  },
  {
    id: 'wallSlide', name: 'Wall slide + kick', dur: 2.2,
    obstacles: [{ min: [-1.5, 0, 0.55], max: [1.5, 6, 0.95], colour: 0xb5523b }],
    init(s) { s.y = s.groundY = 0; s.state = 'air'; s.y = 3.2; s.vy = 0; },
    step(s, dt, emit) {
      if (s.t < 1.1) {
        s.state = 'air';
        s.wallSliding = s.t > 0.12;
        s.vy = s.wallSliding ? Math.max(s.vy - G * dt, -4) : s.vy - G * dt;
        s.y += s.vy * dt;
      } else if (!s.kicked) {
        s.kicked = true;
        s.wallSliding = false;
        s.kickNx = 0;
        s.kickNz = -1;
        s.yaw = 0;          // turns round to face -Z
        s.speed = 9;
        s.vy = 10;
        emit('wallKick', 0);
      } else if (s.state === 'air') { fly(s, dt); landed(s, emit); } else ground(s, dt, 3, 30);
      move(s, dt);
    },
  },
  {
    id: 'dash', name: 'Dash', dur: 1.5,
    step(s, dt, emit) {
      if (s.t < 0.45) ground(s, dt, 8);
      else if (s.t < 0.65) {
        if (s.state !== 'dash') { emit('dash', 0); s.state = 'dash'; }
        s.speed = 20;
      } else {
        if (s.state === 'dash') { s.state = 'ground'; s.speed = 12; }
        ground(s, dt, 8, 12);
      }
      move(s, dt);
    },
  },
  {
    id: 'airDash', name: 'Air dash', dur: 1.8,
    step(s, dt, emit) {
      if (s.t >= 0.2 && !s.jumped) { s.jumped = true; jump(s, emit); }
      if (s.t >= 0.55 && s.t < 0.75) {
        if (s.state !== 'dash') { emit('dash', 0); s.state = 'dash'; }
        s.speed = 20;
        s.vy = 0;
      } else if (s.state === 'dash') { s.state = 'air'; s.speed = 12; }
      else if (s.state === 'air') { fly(s, dt); landed(s, emit); } else ground(s, dt, s.t < 0.2 ? 6 : 9, 15);
      move(s, dt);
    },
  },
  {
    id: 'slide', name: 'Slide', dur: 2.0,
    step(s, dt, emit) {
      if (s.t < 0.5) ground(s, dt, 9);
      else if (s.t < 1.4) {
        if (s.state !== 'slide') { emit('slide', 0); s.state = 'slide'; s.speed += 2; }
        s.speed = Math.max(4, s.speed - 4 * dt);
        s.y = s.groundY;
      } else ground(s, dt, 6);
      move(s, dt);
    },
  },
  {
    id: 'slideJump', name: 'Slide jump', dur: 1.9,
    step(s, dt, emit) {
      if (s.t < 0.4) ground(s, dt, 9);
      else if (s.t < 0.8) {
        if (s.state !== 'slide') { emit('slide', 0); s.state = 'slide'; s.speed += 2; }
        s.speed -= 4 * dt;
      } else if (!s.jumped) { s.jumped = true; s.speed += 1.5; jump(s, emit); emit('slideJump', 0); }
      if (s.state === 'air') { fly(s, dt); landed(s, emit); } else if (s.t >= 0.8 && s.state !== 'slide') ground(s, dt, 9);
      move(s, dt);
    },
  },
  {
    id: 'vault', name: 'Vault', dur: 1.6,
    obstacles: [{ min: [-0.6, 0, 4.0], max: [0.6, 0.9, 4.6], colour: 0xe9c46a }],
    step(s, dt, emit) {
      const start = 0.55;
      if (s.t < start) ground(s, dt, 7);
      else if (s.t < start + 0.25) {
        if (s.state !== 'vault') {
          s.state = 'vault';
          s.vaultY = s.y;
          s.plantX = 0.18; s.plantY = 0.9; s.plantZ = 4.15;
          emit('vault', 0);
        }
        const u = (s.t - start) / 0.25;
        const peak = 0.9 + 0.15;
        s.y = u < 0.4 ? s.vaultY + (peak - s.vaultY) * (1 - (1 - u / 0.4) ** 2) : peak + (0 - peak) * ((u - 0.4) / 0.6) ** 2;
        s.vy = 0;
      } else ground(s, dt, 7);
      move(s, dt);
    },
  },
  {
    id: 'mantle', name: 'Mantle (2 m ledge)', dur: 1.8,
    obstacles: [{ min: [-1.5, 0, 3.0], max: [1.5, 2.0, 12], colour: 0xe63946 }],
    step(s, dt, emit) {
      if (s.t < 0.15) ground(s, dt, 6);
      else if (!s.jumped) { s.jumped = true; jump(s, emit); }
      if (s.state === 'air') {
        fly(s, dt);
        if (s.z >= 3.0 - 0.7) {
          s.state = 'mantle';
          s.fromY = s.y; s.fromZ = s.z;
          s.mantleStart = s.t;
          s.plantX = 0.15; s.plantY = 2.0; s.plantZ = 3.05;
          s.speed = 0; s.vy = 0;
          emit('mantle', 0);
        }
      }
      if (s.state === 'mantle') {
        const u = Math.min(1, (s.t - s.mantleStart) / 0.35);
        const toZ = 3.0 + 0.6, midZ = s.fromZ + (toZ - s.fromZ) * 0.15;
        if (u < 0.6) {
          const k = 1 - (1 - u / 0.6) ** 2;
          s.y = s.fromY + (2.02 - s.fromY) * k;
          s.z = s.fromZ + (midZ - s.fromZ) * k;
        } else {
          const v = (u - 0.6) / 0.4, k = v < 0.5 ? 2 * v * v : 1 - 2 * (1 - v) ** 2;
          s.y = 2.02;
          s.z = midZ + (toZ - midZ) * k;
        }
        if (u >= 1) { s.state = 'ground'; s.groundY = 2.0; s.y = 2.0; s.speed = 6; }
        return;
      }
      if (s.state === 'ground' && s.t > 0.15) ground(s, dt, 6);
      move(s, dt);
    },
  },
  {
    id: 'roll', name: 'Roll (high landing)', dur: 1.9,
    obstacles: [{ min: [-1, 0, -6], max: [1, 5.2, -1.2], colour: 0x5f8fb8 }],
    init(s) { s.y = 5.2; s.groundY = 0; s.z = -1.6; s.speed = 6; s.state = 'ground'; },
    step(s, dt, emit) {
      if (s.state === 'ground' && s.z < -1.2) { s.y = 5.2; s.speed = 6; }
      else if (s.state === 'ground' && s.y > 0.01) { s.state = 'air'; s.vy = 0; s.walkOff = true; }
      if (s.state === 'air') { fly(s, dt); landed(s, emit, { roll: true }); }
      else if (s.state === 'roll') {
        if (s.t - s.stateStart >= 0.45) s.state = 'ground';
      } else if (s.y <= 0.01) ground(s, dt, 6);
      move(s, dt);
    },
  },
  {
    id: 'hardLanding', name: 'Hard landing (stumble)', dur: 2.0,
    obstacles: [{ min: [-1, 0, -6], max: [1, 5.2, -1.2], colour: 0x5f8fb8 }],
    init(s) { s.y = 5.2; s.groundY = 0; s.z = -1.6; s.speed = 6; s.state = 'ground'; },
    step(s, dt, emit) {
      if (s.state === 'ground' && s.z < -1.2) { s.y = 5.2; s.speed = 6; }
      else if (s.state === 'ground' && s.y > 0.01) { s.state = 'air'; s.vy = 0; }
      if (s.state === 'air') { fly(s, dt); landed(s, emit); }
      else if (s.state === 'stumble') {
        s.speed = Math.max(0, s.speed - 40 * dt);
        if (s.t - s.stateStart >= 0.5) s.state = 'ground';
      } else if (s.y <= 0.01) ground(s, dt, 0);
      move(s, dt);
    },
  },
  {
    id: 'longFall', name: 'Long fall (windmill)', dur: 2.0,
    init(s) { s.y = 40; s.state = 'air'; s.vy = 2; s.speed = 3; },
    step(s, dt) { fly(s, dt); move(s, dt); },
  },
  {
    id: 'ledgePop', name: 'Ledge pop (low lip)', dur: 1.6,
    obstacles: [{ min: [-1.5, 0, 2.6], max: [1.5, 0.9, 12], colour: 0xe9c46a }],
    step(s, dt, emit) {
      if (s.t < 0.2) ground(s, dt, 6);
      else if (!s.jumped) { s.jumped = true; jump(s, emit, 8); }
      if (s.state === 'air') {
        fly(s, dt);
        if (s.z >= 2.6 - 0.45 && !s.popped && s.y < 0.9) {
          s.popped = true;
          s.stepVisual -= 0.9 - s.y;
          s.y = 0.9;
          s.groundY = 0.9;
          s.vy = Math.max(0, s.vy);
          emit('ledgePop', 0.5);
        }
        landed(s, emit);
      } else if (s.t >= 0.2) ground(s, dt, 6);
      move(s, dt);
    },
  },
  {
    id: 'stairs', name: 'Stairs (step-ups)', dur: 2.4,
    obstacles: [0, 1, 2, 3, 4, 5].map((i) => ({ min: [-1, 0, 1.5 + i * 0.7], max: [1, 0.3 * (i + 1), 12], colour: 0x9aa5b1 })),
    step(s, dt) {
      ground(s, dt, 4);
      move(s, dt);
      const i = Math.floor((s.z - 1.5 + 0.25) / 0.7);
      const h = Math.max(0, Math.min(6, i + 1)) * 0.3;
      if (h > s.groundY + 0.01) { s.stepVisual -= h - s.groundY; s.groundY = h; s.y = h; }
    },
  },
  {
    id: 'brake', name: 'Run and brake', dur: 2.4,
    step(s, dt) {
      if (s.t < 1.1) ground(s, dt, 10);
      else ground(s, dt, 0, 40);
      move(s, dt);
    },
  },
  {
    id: 'skid', name: 'Skid turn (180°)', dur: 2.4,
    step(s, dt) {
      if (s.t < 0.9) ground(s, dt, 9);
      else if (!s.turned) {
        s.speed = Math.max(0, s.speed - 90 * dt);
        s.state = 'ground';
        if (s.speed < 1.5) { s.turned = true; s.yaw = 0; }
      } else ground(s, dt, 9);
      move(s, dt);
    },
  },
  {
    id: 'turnSpot', name: 'Turn on the spot', dur: 3.0,
    step(s, dt) {
      ground(s, dt, 0);
      const target = s.t < 1.5 ? FACE_Z + Math.PI / 2 : FACE_Z - Math.PI / 4;
      s.yaw += (target - s.yaw) * Math.min(1, 14 * dt);
    },
  },
  {
    id: 'crouch', name: 'Crouch walk', dur: 2.0,
    step(s, dt) {
      s.crouching = true;
      ground(s, dt, 3);
      move(s, dt);
    },
  },
  {
    id: 'water', name: 'Water (soggy pizza)', dur: 2.2,
    water: true,
    init(s) { s.state = 'air'; s.y = 1.0; s.vy = 0; s.speed = 4; },
    step(s, dt, emit) {
      if (s.state === 'air') {
        fly(s, dt);
        move(s, dt);
        if (s.y < -0.25) { s.state = 'water'; s.vy = Math.max(s.vy, -3); s.speed *= 0.3; emit('water', 30); }
        return;
      }
      const k = Math.exp(-4 * dt);
      s.speed *= k;
      s.vy += (-1.2 - s.vy) * (1 - k);
      s.y = Math.max(-1.7, s.y + s.vy * dt);
      move(s, dt);
    },
  },

  // ── City (Phase 3): ladders, drainpipes and bounce pads ──
  {
    id: 'ladder', name: 'Ladder climb, pull up at the top', dur: 2.8,
    init(s) { s.z = 1.54; },
    obstacles: [
      { min: [-1.5, 0, 2.0], max: [1.5, 4.0, 6], colour: 0xb5523b },
      { min: [-0.31, 0, 1.86], max: [0.31, 4.9, 1.94], colour: 0x3d405b },
    ],
    step(s, dt, emit) {
      if (s.state === 'ground' && s.t < 0.5) {
        // Standing at the foot of the ladder (0.46 m from the wall: radius + gap), then grab it.
        ground(s, dt, 0);
        if (s.t >= 0.4) {
          s.state = 'climb';
          s.climbDist = 0;
          emit('climb', 'ladder');
        }
        return;
      }
      if (s.state === 'climb') {
        // 4 m/s up; hang for a moment half way.
        const v = s.t > 0.8 && s.t < 1.1 ? 0 : 4;
        s.vy = v;
        s.y += v * dt;
        s.climbDist += v * dt;
        if (s.y >= 4.0 - 1.35) {
          s.state = 'mantle';
          s.fromY = s.y; s.fromZ = s.z;
          s.mantleStart = s.t;
          s.plantX = 0.15; s.plantY = 4.0; s.plantZ = 2.05;
          s.vy = 0;
          emit('climbEnd', 'top');
          emit('mantle', 0);
        }
        return;
      }
      if (s.state === 'mantle') {
        const u = Math.min(1, (s.t - s.mantleStart) / 0.35);
        const toZ = 2.95, midZ = s.fromZ + (toZ - s.fromZ) * 0.15;
        if (u < 0.6) {
          const k = 1 - (1 - u / 0.6) ** 2;
          s.y = s.fromY + (4.02 - s.fromY) * k;
          s.z = s.fromZ + (midZ - s.fromZ) * k;
        } else {
          const v = (u - 0.6) / 0.4, k = v < 0.5 ? 2 * v * v : 1 - 2 * (1 - v) ** 2;
          s.y = 4.02;
          s.z = midZ + (toZ - midZ) * k;
        }
        if (u >= 1) { s.state = 'ground'; s.groundY = 4.0; s.y = 4.0; s.speed = 3; }
        return;
      }
      ground(s, dt, 0, 20);
      move(s, dt);
    },
  },
  {
    id: 'wallRun', name: 'Wall run (wall on the left), jump off', dur: 2.6,
    obstacles: [{ min: [0.45, 0, 1.5], max: [0.85, 5, 14], colour: 0xb5523b }],
    step(s, dt, emit) {
      if (s.state === 'ground' && !s.jumped) {
        ground(s, dt, 10);
        move(s, dt);
        if (s.t > 0.35) { s.jumped = true; jump(s, emit); }
        return;
      }
      if (s.state === 'air' && !s.ran && s.z > 2.2) {
        s.ran = true;
        s.state = 'wallRun';
        s.wallRunSide = 1;
        s.runStart = s.t;
        s.vy = Math.min(5.5, Math.max(2.5, s.vy));
        emit('wallRun', 1);
      }
      if (s.state === 'wallRun') {
        const vy0 = s.vy;
        s.vy -= 6 * dt;
        s.y += (vy0 + s.vy) * 0.5 * dt;
        move(s, dt);
        if (s.t - s.runStart > 1.0) {
          // Jump off: away from the wall (-x), keeping the speed along it.
          s.state = 'air';
          s.vy = 10;
          s.offX = -7;
          emit('wallRunJump', 0);
        }
        return;
      }
      if (s.state === 'air') {
        fly(s, dt);
        move(s, dt);
        if (s.offX) s.x += s.offX * dt;
        landed(s, emit);
        return;
      }
      ground(s, dt, 6);
      move(s, dt);
    },
  },
  {
    id: 'trampoline', name: 'Trampoline bounce (2x jump height)', dur: 2.4,
    obstacles: [{ min: [-1.0, 0, 2.0], max: [1.0, 0.42, 4.0], colour: 0x2a9d8f }],
    step(s, dt, emit) {
      if (s.state === 'ground') {
        ground(s, dt, 6);
        move(s, dt);
        if (s.z >= 2.0 && !s.bounced) {
          s.bounced = true;
          s.y = 0.42;
          s.vy = 14.14;
          s.state = 'air';
          emit('bouncePad', 14.14);
        }
        return;
      }
      fly(s, dt);
      move(s, dt);
      landed(s, emit);
      if (s.state === 'ground') s.groundY = 0;
    },
  },

  // ── Pizza (Phase 2): the same events pizza.js sends the animator in game ──
  {
    id: 'pizzaThrowRun', name: 'Pizza throw (running) + catch', dur: 2.4,
    step(s, dt, emit) {
      ground(s, dt, 7);
      move(s, dt);
      once(s, 'a', s.t >= 0.5, () => emit('throwStart', 0));
      once(s, 'b', s.t >= 0.61, () => emit('throwRelease', 0));     // leaves the hand 110 ms in
      once(s, 'c', s.t >= 1.6, () => emit('catchReady', 0));        // 100 ms before it arrives
      once(s, 'd', s.t >= 1.7, () => emit('catch', 0));
    },
  },
  {
    id: 'pizzaThrowStand', name: 'Pizza throw (standing) + catch', dur: 2.4,
    step(s, dt, emit) {
      ground(s, dt, 0);
      once(s, 'a', s.t >= 0.5, () => emit('throwStart', 0));
      once(s, 'b', s.t >= 0.61, () => emit('throwRelease', 0));
      once(s, 'c', s.t >= 1.6, () => emit('catchReady', 0));
      once(s, 'd', s.t >= 1.7, () => emit('catch', 0));
    },
  },
  {
    id: 'pizzaThrowAir', name: 'Pizza throw (in the air) + bounce', dur: 2.6,
    step(s, dt, emit) {
      if (s.t >= 0.25 && !s.jumped) { s.jumped = true; s.speed = 8; jump(s, emit); }
      once(s, 'a', s.t >= 0.45, () => emit('throwStart', 0));
      once(s, 'b', s.t >= 0.56, () => emit('throwRelease', 0));
      if (s.state === 'air' && s.t >= 0.78 && !s.bounced) {
        s.bounced = true;
        s.vy = 12;
        emit('pizzaBounce', 12);
      }
      once(s, 'c', s.bounced && s.t >= 0.82, () => emit('catchReady', 0));
      once(s, 'd', s.bounced && s.t >= 0.9, () => emit('catch', 0));
      if (s.state === 'air') { fly(s, dt); landed(s, emit); } else if (s.t > 0.25) ground(s, dt, 6);
      else ground(s, dt, 8);
      move(s, dt);
    },
  },
  {
    id: 'deliveryStand', name: 'Delivery throw (aim, lob)', dur: 2.8,
    step(s, dt, emit) {
      ground(s, dt, 0);
      once(s, 'a', s.t >= 0.3, () => emit('aimStart', 0));
      once(s, 'b', s.t >= 1.6, () => emit('lob', 0));
      once(s, 'c', s.t >= 1.69, () => emit('lobLetGo', 0));          // leaves the hands 90 ms in
      once(s, 'd', s.t >= 2.1, () => emit('delivered', 0));
      once(s, 'e', s.t >= 2.7, () => emit('catch', 0));               // next pizza, for the loop
    },
  },
  {
    id: 'deliveryRun', name: 'Delivery throw (running)', dur: 2.6,
    step(s, dt, emit) {
      ground(s, dt, 5);
      move(s, dt);
      once(s, 'a', s.t >= 0.3, () => emit('aimStart', 0));
      once(s, 'b', s.t >= 1.4, () => emit('lob', 0));
      once(s, 'c', s.t >= 1.49, () => emit('lobLetGo', 0));
      once(s, 'd', s.t >= 1.9, () => emit('delivered', 0));
      once(s, 'e', s.t >= 2.5, () => emit('catch', 0));
    },
  },
];

// Runs fn the first time cond is true for this move run.
function once(s, key, cond, fn) {
  if (!cond) return;
  if (!s.done) s.done = {};
  if (s.done[key]) return;
  s.done[key] = true;
  fn();
}

export function makeMoveState() {
  return { t: 0, x: 0, y: 0, z: 0, yaw: FACE_Z, speed: 0, vy: 0, state: 'ground', groundY: 0, stepVisual: 0,
    crouching: false, wallSliding: false, kickNx: 0, kickNz: 0, stateStart: 0 };
}

// Fills the animator's driver snapshot from a move state.
export function driverFrom(s, d) {
  d.state = s.state;
  d.speed = s.speed;
  d.vx = Math.sin(s.yaw) * s.speed;
  d.vz = -Math.cos(s.yaw) * s.speed;
  d.vy = s.vy;
  d.yaw = s.yaw;
  d.crouching = s.crouching;
  d.animeRun = s.speed > 13;
  d.wallSliding = s.wallSliding;
  d.stepVisual = s.stepVisual;
  d.y = s.y;
  d.slopeDeg = s.slopeDeg || 0;
  d.mantleTime = 0.35;
  d.kickNx = s.kickNx;
  d.kickNz = s.kickNz;
  d.plantX = s.plantX;
  d.plantY = s.plantY;
  d.plantZ = s.plantZ;
  d.climbDist = s.climbDist || 0;
  d.wallRunSide = s.wallRunSide || 1;
  return d;
}

export function stepVisualDecay(s, dt) {
  if (s.stepVisual !== 0) {
    s.stepVisual *= Math.exp(-dt * 18);
    if (Math.abs(s.stepVisual) < 0.002) s.stepVisual = 0;
  }
}

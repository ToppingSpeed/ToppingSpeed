// Topping Speed: turns touches into game actions.
// Buttons latch "pressed" and "released" until the next fixed physics step has seen
// them, so a quick tap is never lost between steps. The stick is turned into a
// camera-relative world direction.

export const ACTION_IDS = ['jump', 'dash', 'slide', 'throw', 'tool1', 'tool2', 'interact', 'pause', 'emote'];

export const actions = {
  // Stick on screen: x right, y up (forward). Magnitude after dead zone, 0..1.
  stickX: 0,
  stickY: 0,
  moveMag: 0,
  // Unit world direction the stick points (camera-relative). Zero when the stick is idle.
  moveX: 0,
  moveZ: 0,
  cameraYaw: 0, // rad; 0 = looking north (-Z), clockwise positive
};

// dragX / dragY: how far (CSS px) the finger holding the button has slid since it
// landed (the delivery throw aims with it). They keep their last value after release.
for (const id of ACTION_IDS) {
  actions[id] = { held: false, pressed: false, released: false, dragX: 0, dragY: 0 };
}

export function pressAction(id) {
  const a = actions[id];
  if (!a) return;
  a.held = true;
  a.pressed = true;
  a.dragX = 0;
  a.dragY = 0;
}

export function dragAction(id, dx, dy) {
  const a = actions[id];
  if (!a || !a.held) return;
  a.dragX = dx;
  a.dragY = dy;
}

export function releaseAction(id) {
  const a = actions[id];
  if (!a || !a.held) return;
  a.held = false;
  a.released = true;
}

// Lets go of every button (pause, lost touches).
export function releaseAllActions() {
  for (let i = 0; i < ACTION_IDS.length; i++) {
    const a = actions[ACTION_IDS[i]];
    if (a.held) {
      a.held = false;
      a.released = true;
    }
  }
}

export function setCameraYaw(yaw) {
  actions.cameraYaw = yaw;
}

// Called at the start of each fixed step with touch.js's input.move.
export function readStick(move) {
  actions.stickX = move.x;
  actions.stickY = move.y;
  actions.moveMag = move.magnitude;
  if (move.magnitude <= 0) {
    actions.moveX = 0;
    actions.moveZ = 0;
    return;
  }
  const yaw = actions.cameraYaw;
  const fx = Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = Math.sin(yaw);
  let wx = fx * move.y + rx * move.x;
  let wz = fz * move.y + rz * move.x;
  const len = Math.sqrt(wx * wx + wz * wz);
  if (len > 1e-6) {
    wx /= len;
    wz /= len;
  }
  actions.moveX = wx;
  actions.moveZ = wz;
}

// Called after each fixed step: clears one-shot presses and releases.
export function consumeActions() {
  for (let i = 0; i < ACTION_IDS.length; i++) {
    const a = actions[ACTION_IDS[i]];
    a.pressed = false;
    a.released = false;
  }
}

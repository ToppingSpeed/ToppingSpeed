// Topping Speed: the customer waiting at the order's door (Phase 4).
// The named regulars use their cast models (js/anim/cast.js); locals get a seeded
// pedestrian look, the same every time for the same door. Only one customer is out at
// a time. They wait in the doorway with idle fidgets and watch you come, wave when
// you're close with the pizza, then react to the rank (docs/ANIMATION_GUIDE.md, NPCs):
// a clap and a happy hop for A or better, a wave for B and C, arms crossed and a head
// shake for D or a failed order. At upstairs windows they lean out (legs hidden).
// Models are cached (the last few customers), and their parts share the cast's
// geometry and materials.

import { CONFIG } from '../config.js';
import { CAST, pedestrianEntry, buildCastMember } from '../anim/cast.js';
import { CharacterAnimator } from '../anim/animator.js';
import { angleDelta } from '../anim/math.js';

const C = CONFIG.CUSTOMER;
const MAX_CACHED = 8;

function castEntry(customer) {
  if (customer.cast) {
    for (const e of CAST) if (e.id === customer.cast) return e;
  }
  return pedestrianEntry(customer.seed || 1);
}

export class CustomerView {
  constructor(scene) {
    this.scene = scene;
    this.cache = new Map();    // customer id -> { rig, anim, entry }
    this.cur = null;
    this.order = null;
    this.window = false;
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.outYaw = 0;           // facing out of the door
    this.yaw = 0;
    this.reactKind = null;
    this.reactTime = 0;
    this.waved = false;
    this.hop = 0;
    // What the animator reads (see the header of animator.js): standing still.
    this.d = {
      state: 'ground', speed: 0, vx: 0, vy: 0, vz: 0, yaw: 0, crouching: false, animeRun: false,
      wallSliding: false, stepVisual: 0, slopeDeg: 0, mantleTime: 0.35, kickNx: 0, kickNz: 0, climbDist: 0, y: 0,
    };
  }

  get visible() {
    return !!this.cur;
  }

  // Where the speech bubble goes (the top of the head).
  get headY() {
    return this.y + (this.cur ? this.cur.height : 1.8);
  }

  model(customer) {
    let m = this.cache.get(customer.id);
    if (m) {
      // Most recently used goes last.
      this.cache.delete(customer.id);
      this.cache.set(customer.id, m);
      return m;
    }
    const entry = castEntry(customer);
    const rig = buildCastMember(entry);
    rig.character.name = 'customer: ' + customer.name;
    rig.character.traverse((o) => {
      if (o.isMesh && !o.userData.outline) o.castShadow = true;
    });
    const anim = new CharacterAnimator(rig, Object.assign({ seed: (customer.seed || 3) * 13 + 5 }, entry.anim, { carry: false }));
    const legs = [rig.thighL, rig.thighR].filter(Boolean);
    m = { rig, anim, entry, legs, height: (rig.dims && rig.dims.H ? rig.dims.H : 1) * 1.8 };
    this.cache.set(customer.id, m);
    // Forget the oldest.
    while (this.cache.size > MAX_CACHED) {
      const [id, old] = this.cache.entries().next().value;
      if (old === this.cur) break;
      this.cache.delete(id);
      this.scene.remove(old.rig.character);
      if (old.rig.face) old.rig.face.dispose();
    }
    return m;
  }

  // The order's customer appears at its door.
  show(order) {
    this.hide();
    this.order = order;
    const m = this.model(order.customer);
    this.cur = m;
    const door = order.door;
    this.window = door.type === 'window';
    const fx = Math.sin(door.facing);
    const fz = -Math.cos(door.facing);
    const out = this.window ? C.windowOut : C.doorOut;
    this.x = door.position.x + fx * out;
    this.z = door.position.z + fz * out;
    this.y = door.position.y - (this.window ? C.windowDrop : 0);
    this.outYaw = door.facing;
    this.yaw = door.facing;
    for (const l of m.legs) l.visible = !this.window;
    m.anim.setLabMode(null);
    m.anim.first = true;
    m.anim.snapNext = true;
    this.reactKind = null;
    this.reactTime = 0;
    this.waved = false;
    this.hop = 0;
    m.rig.character.position.set(this.x, this.y, this.z);
    m.rig.character.scale.setScalar(1);
    this.scene.add(m.rig.character);
    m.rig.character.visible = true;
  }

  hide() {
    if (this.cur) {
      this.cur.anim.setLabMode(null);
      for (const l of this.cur.legs) l.visible = true;
      this.scene.remove(this.cur.rig.character);
    }
    this.cur = null;
    this.order = null;
  }

  // After the delivery. kind: 'great' | 'good' | 'meh' | 'bad' | 'fail' (rank id for the hop).
  react(kind, rankId) {
    const m = this.cur;
    if (!m) return;
    this.reactKind = kind;
    this.reactTime = 0;
    this.hop = 0;
    const happy = rankId === 'SSS' || rankId === 'SS' || rankId === 'S' || rankId === 'A';
    if (happy) {
      m.anim.setLabMode({ kind: 'pose', name: 'clap', ground: !this.window,
        osc: [{ joint: 'shoulderOutL', amp: 8, hz: 5 }, { joint: 'shoulderOutR', amp: 8, hz: 5 }] });
      m.anim.react('happy', C.reactTime + 1);
      this.hop = this.window ? 0 : 1;
    } else if (kind === 'good' || kind === 'meh') {
      m.anim.setLabMode({ kind: 'recipe', name: 'wave', loop: false });
      m.anim.react('happy', 1.5);
    } else {
      m.anim.setLabMode({ kind: 'pose', name: 'armsCrossed', ground: !this.window,
        osc: [{ joint: 'headYaw', amp: 16, hz: 2.4 }] });
      m.anim.react('sad', C.reactTime + 1);
    }
  }

  // Every rendered frame. px, pz: you. hasPizza: wave when you come close with it.
  update(dt, px, pz, hasPizza) {
    const m = this.cur;
    if (!m) return;
    const dx = px - this.x;
    const dz = pz - this.z;
    const dist = Math.sqrt(dx * dx + dz * dz);

    // Face you while you're near (never further than 80° from straight out).
    let goal = this.outYaw;
    if (dist < C.lookRange && dist > 0.5) {
      const toYou = Math.atan2(dx, -dz);
      const off = angleDelta(this.outYaw, toYou);
      const lim = 80 * Math.PI / 180;
      goal = this.outYaw + Math.max(-lim, Math.min(lim, off));
    }
    this.yaw += angleDelta(this.yaw, goal) * Math.min(1, dt * C.turnRate);

    // A wave as you arrive with the pizza.
    if (!this.reactKind && !this.waved && hasPizza && dist < 20) {
      this.waved = true;
      m.anim.setLabMode({ kind: 'recipe', name: 'wave', loop: false });
      m.anim.react('happy', 1.5);
    }
    if (!this.reactKind && this.waved && m.anim.labMode && m.anim.modeT > 1.6) m.anim.setLabMode(null);

    // Reactions settle back to standing after a while.
    let lift = 0;
    if (this.reactKind) {
      this.reactTime += dt;
      if (this.hop > 0 && this.reactTime < C.reactTime) {
        lift = Math.abs(Math.sin(Math.PI * C.hopHz * this.reactTime)) * C.hopHeight;
      }
      if (this.reactTime > C.reactTime && m.anim.labMode) m.anim.setLabMode(null);
    }

    this.d.yaw = this.yaw;
    this.d.y = this.y;
    m.rig.character.position.set(this.x, this.y, this.z);
    m.anim.update(dt, this.d);
    m.rig.character.position.y += m.anim.rootLift + lift;
  }

  dispose() {
    this.hide();
    for (const m of this.cache.values()) {
      if (m.rig.face) m.rig.face.dispose();
    }
    this.cache.clear();
  }
}

// Topping Speed: combo, style, delivery score, rank, pay, customer stars and the
// pizza rating (SPEC.md "Shifts, orders, ranks and pay"). Every number is in
// CONFIG.SCORING.
//
// Style and combo: moves earn style points (the SPEC.md table) times the combo
// multiplier. Each move within 2.5 s of the last adds +0.1 to the multiplier (x1 to
// x5). The combo drops after 2.5 s with no move, on a hard landing or a splat (and,
// from Phase 5, when a thief grabs you). Points already earned are kept.
// Scoring listens to the player and the pizza and runs in the fixed step (update()).
// Others listen with scoring.on((type, value) => ...); see SCEVENT.
//
// The delivery maths (deliveryScore, rankFor, customerStars, deliveryPay) are plain
// functions so the results screen, the debug panel and later phases can share them.

import { CONFIG } from '../config.js';
import { PSTATE, PEVENT } from '../player/player.js';
import { PZEVENT } from '../pizza/pizza.js';

const SC = CONFIG.SCORING;
const ST = SC.style;
const CB = SC.combo;

export const SCEVENT = Object.freeze({
  MOVE: 'move',             // value: { id, label, points (after the multiplier), mult }
  COMBO_WORD: 'comboWord',  // the multiplier passed a word; value: the word
  COMBO_END: 'comboEnd',    // value: { points, mult, reason: 'timeout' | 'hardLanding' | 'splat' | 'grabbed' | 'reset' }
});

// Move labels for the move feed.
const LABELS = {
  dash: 'DASH',
  slide: 'SLIDE',
  doubleJump: 'DOUBLE JUMP',
  vault: 'VAULT',
  mantle: 'MANTLE',
  wallKick: 'WALL KICK',
  roll: 'ROLL',
  bigRoll: 'BIG ROLL',
  rooftopGap: 'ROOFTOP GAP',
  pizzaBounce: 'PIZZA STEP',
  deliveryThrow: 'DELIVERY THROW',
  nearMiss: 'NEAR MISS',
  stun: 'THIEF STUNNED',
  stomp: 'STOMP',
  shakeFree: 'SHAKE FREE',
  recovered: 'RECOVERED',
  bump: 'BUMP',
  smash: 'SMASH',
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// ---------- Combo and style ----------

export class Scoring {
  constructor(player, pizza) {
    this.player = player;
    this.pizza = pizza;
    this.listeners = [];

    // Combo.
    this.mult = 1;              // x1 to x5
    this.chain = 0;             // moves in the current combo
    this.chainPoints = 0;       // points earned in the current combo
    this.sinceMove = 99;        // s since the last move
    this.wordIndex = -1;        // the last combo word reached

    // Style.
    this.deliveryStyle = 0;     // style points earned towards the current delivery
    this.totalStyle = 0;        // all style this session (debug)
    this.bestMult = 1;          // highest multiplier since resetShiftStats()

    // Move feed: the last few moves, newest last. { label, points, time }
    this.feed = [];
    this.time = 0;

    // Tracking for moves the player doesn't announce.
    this.prevState = player.state;
    this.slideTime = 0;
    this.kickChain = 0;         // wall kicks since the last landing
    this.airborne = false;
    this.takeoffX = 0;
    this.takeoffY = 0;
    this.takeoffZ = 0;
    this.peakY = 0;
    this._g = { found: false, height: 0, collider: null, slopeX: 0, slopeZ: 0 };

    player.on((type, value) => this.onPlayerEvent(type, value));
    pizza.on((type, value) => this.onPizzaEvent(type, value));
  }

  on(fn) {
    this.listeners.push(fn);
  }

  emit(type, value) {
    for (let i = 0; i < this.listeners.length; i++) this.listeners[i](type, value, this);
  }

  // The current combo word ('' below x1.5).
  get word() {
    return this.wordIndex >= 0 ? CB.words[this.wordIndex][1] : '';
  }

  // Seconds left before the combo drops (0 when there isn't one).
  get comboTimeLeft() {
    return this.chain > 0 ? Math.max(0, this.window - this.sinceMove) : 0;
  }

  get window() {
    return CB.window + (this.windowBonus || 0);  // Combo Keeper perk (Phase 6): windowBonus = 1
  }

  // A move: base style points, counted x the multiplier. Returns the points earned.
  addMove(id, base, label) {
    if (base <= 0) return 0;
    if (this.chain > 0 && this.sinceMove <= this.window) {
      this.mult = Math.min(CB.max, Math.round((this.mult + CB.step) * 10) / 10);
    } else {
      this.mult = 1;
      this.chainPoints = 0;
      this.chain = 0;
      this.wordIndex = -1;
    }
    this.chain++;
    this.sinceMove = 0;
    const points = Math.round(base * this.mult);
    this.chainPoints += points;
    this.deliveryStyle += points;
    this.totalStyle += points;
    if (this.mult > this.bestMult) this.bestMult = this.mult;

    // A new combo word?
    let wi = -1;
    for (let i = 0; i < CB.words.length; i++) if (this.mult >= CB.words[i][0] - 1e-6) wi = i;
    if (wi > this.wordIndex) {
      this.wordIndex = wi;
      this.emit(SCEVENT.COMBO_WORD, CB.words[wi][1]);
    }

    const text = label || LABELS[id] || id.toUpperCase();
    this.feed.push({ label: text, points, time: this.time });
    if (this.feed.length > SC.feedLength) this.feed.shift();
    this.emit(SCEVENT.MOVE, { id, label: text, points, mult: this.mult });
    return points;
  }

  // The combo drops (points earned are kept).
  breakCombo(reason) {
    if (this.chain === 0) return;
    const info = { points: this.chainPoints, mult: this.mult, reason };
    this.mult = 1;
    this.chain = 0;
    this.chainPoints = 0;
    this.wordIndex = -1;
    this.sinceMove = 99;
    this.emit(SCEVENT.COMBO_END, info);
  }

  // A new order: its style starts from 0.
  resetDeliveryStyle() {
    this.deliveryStyle = 0;
  }

  resetShiftStats() {
    this.bestMult = this.mult;
  }

  // Everything back to the start (new shift, map change).
  reset() {
    this.breakCombo('reset');
    this.feed.length = 0;
    this.deliveryStyle = 0;
    this.kickChain = 0;
    this.slideTime = 0;
    this.airborne = false;
    this.prevState = this.player.state;
  }

  // ---------- Fixed step ----------

  update(dt) {
    const p = this.player;
    this.time += dt;
    if (this.chain > 0) {
      // A long slide is a move in progress: it keeps the combo alive.
      if (p.state !== PSTATE.SLIDE) this.sinceMove += dt;
      if (this.sinceMove > this.window) this.breakCombo('timeout');
    }
    // Old feed entries fade out.
    while (this.feed.length && this.time - this.feed[0].time > SC.feedTime) this.feed.shift();

    // Slides: 10, +1 per 0.1 s, counted when the slide ends.
    if (p.state === PSTATE.SLIDE) this.slideTime += dt;
    if (this.prevState === PSTATE.SLIDE && p.state !== PSTATE.SLIDE) {
      if (this.slideTime >= ST.slideMinTime) {
        this.addMove('slide', ST.slide + Math.floor(this.slideTime * 10 + 1e-6) * ST.slidePerTenth);
      }
      this.slideTime = 0;
    }
    this.prevState = p.state;

    // Airtime: where you took off and how high you got (rooftop gaps, big rolls).
    const inAir = !p.grounded && (p.state === PSTATE.AIR || p.state === PSTATE.DASH);
    if (inAir && !this.airborne) {
      this.airborne = true;
      this.takeoffX = p.prevX;
      this.takeoffY = p.prevY;
      this.takeoffZ = p.prevZ;
      this.peakY = p.y;
    }
    if (this.airborne) {
      if (p.y > this.peakY) this.peakY = p.y;
      // Climbing, swimming or a splat ends the airtime without a landing.
      if (p.state === PSTATE.CLIMB || p.state === PSTATE.WATER || p.state === PSTATE.SPLAT) this.airborne = false;
    }
  }

  // A landing (or a mantle onto a ledge) at x, y, z: was it a rooftop gap?
  checkGap(x, y, z) {
    if (!this.airborne) return;
    this.airborne = false;
    const dx = x - this.takeoffX;
    const dz = z - this.takeoffZ;
    const across = Math.sqrt(dx * dx + dz * dz);
    if (across < ST.rooftopGapMin) return;
    const low = Math.min(this.takeoffY, y);
    if (low < ST.rooftopMinHeight) return;
    // Something to fall into under the middle of the jump.
    const world = this.player.world;
    for (const k of [0.35, 0.5, 0.65]) {
      world.groundAt(this.takeoffX + dx * k, this.takeoffZ + dz * k, 0.2, low + 0.5, this._g);
      if (this._g.found && this._g.height > low - ST.rooftopGapDrop) return;
    }
    this.addMove('rooftopGap', ST.rooftopGap, 'ROOFTOP GAP ' + Math.round(across) + ' m');
  }

  // ---------- Events ----------

  onPlayerEvent(type) {
    const p = this.player;
    switch (type) {
      case PEVENT.DASH: this.addMove('dash', ST.dash); break;
      case PEVENT.DOUBLE_JUMP: this.addMove('doubleJump', ST.doubleJump); break;
      case PEVENT.VAULT: this.addMove('vault', ST.vault); break;
      case PEVENT.MANTLE:
        this.addMove('mantle', ST.mantle);
        this.checkGap(p.moveToX, p.moveToY, p.moveToZ);
        break;
      case PEVENT.WALL_KICK:
        this.kickChain++;
        this.addMove('wallKick', ST.wallKick * Math.pow(ST.wallKickChain, this.kickChain - 1),
          this.kickChain > 1 ? 'WALL KICK x' + this.kickChain : 'WALL KICK');
        break;
      case PEVENT.ROLL: {
        const fall = this.airborne ? this.peakY - p.y : 0;
        this.checkGap(p.x, p.y, p.z);
        this.kickChain = 0;
        if (fall >= ST.bigRollFall) this.addMove('bigRoll', ST.bigRoll, 'BIG ROLL ' + Math.round(fall) + ' m');
        else this.addMove('roll', ST.roll);
        break;
      }
      case PEVENT.LAND:
        this.kickChain = 0;
        this.checkGap(p.x, p.y, p.z);
        break;
      case PEVENT.HARD_LANDING:
        this.kickChain = 0;
        this.airborne = false;
        this.breakCombo('hardLanding');
        break;
      case PEVENT.SPLAT:
        this.kickChain = 0;
        this.airborne = false;
        this.breakCombo('splat');
        break;
      case PEVENT.RESPAWN:
        this.airborne = false;
        this.kickChain = 0;
        this.slideTime = 0;
        this.prevState = p.state;
        break;
      case PEVENT.BOUNCE_PAD:
        // Awnings and trampolines start a new airtime from up here.
        this.kickChain = 0;
        this.airborne = false;
        break;
      default:
        break;
    }
  }

  onPizzaEvent(type, value) {
    switch (type) {
      case PZEVENT.BOUNCE:
        this.addMove('pizzaBounce', ST.pizzaBounce);
        break;
      case PZEVENT.DELIVERED:
        // The delivery throw is a move: metres x 5 (x1.5 mid-air or after a wall kick).
        if (value && value.method === 'throw' && value.style > 0) {
          this.addMove('deliveryThrow', value.style, value.metres.toFixed(1) + ' m DELIVERY THROW');
        }
        break;
      default:
        break;
    }
  }
}

// ---------- Delivery maths ----------

// The delivery score (0 to 110) and its parts.
// o: { elapsed, par, max, condition, heat, style }. out (optional) is reused.
export function deliveryScore(o, out) {
  const r = out || {};
  const fullAt = o.par * SC.speedFullAt;
  let speed;
  if (o.elapsed <= fullAt) speed = SC.speedMax;
  else if (o.elapsed >= o.max) speed = 0;
  else speed = SC.speedMax * (1 - (o.elapsed - fullAt) / (o.max - fullAt));
  r.speed = clamp(speed, 0, SC.speedMax);
  r.condition = clamp(o.condition / SC.conditionDiv, 0, 100 / SC.conditionDiv);
  r.heat = clamp(o.heat / SC.heatDiv, 0, 100 / SC.heatDiv);
  r.style = Math.min(SC.styleMax, Math.max(0, o.style) / SC.styleDiv);
  r.total = r.speed + r.condition + r.heat + r.style;
  return r;
}

// The rank for a score. steps: ranks higher (Golden Crust perk, Phase 6).
export function rankFor(score, steps) {
  const list = SC.ranks;
  let i = list.length - 1;
  for (let k = 0; k < list.length; k++) {
    if (score >= list[k].min) {
      i = k;
      break;
    }
  }
  if (steps) i = clamp(i - steps, 0, list.length - 1);
  return list[i];
}

export function rankIndex(id) {
  for (let i = 0; i < SC.ranks.length; i++) if (SC.ranks[i].id === id) return i;
  return SC.ranks.length - 1;
}

// Is rank a at least as good as rank b? (ids)
export function rankAtLeast(a, b) {
  return rankIndex(a) <= rankIndex(b);
}

// The score needed for the next rank up (null at SSS).
export function nextRank(rank) {
  const i = rankIndex(rank.id);
  return i > 0 ? SC.ranks[i - 1] : null;
}

// Customer stars, 1 to 5: (heat + condition) / 40, rounded.
export function customerStars(heat, condition) {
  return clamp(Math.round((heat + condition) / SC.starDiv), 1, 5);
}

// Pay for a delivery. o: { routeMetres, rank, typePay, shiftPay, rating, stars, tipMul }.
// pay = ($25 + route metres x $0.08) x rank x order type x overtime (x0.8 under a 2.5
// rating) + tip, tip = stars x $5 (x tipMul).
export function deliveryPay(o, out) {
  const r = out || {};
  const low = o.rating < SC.ratingLowAt;
  r.route = SC.basePay + o.routeMetres * SC.payPerMetre;
  r.base = Math.round(r.route * o.rank.pay * (o.typePay || 1) * (o.shiftPay || 1) * (low ? SC.ratingLowPayMul : 1));
  r.lowRating = low;
  r.tip = Math.round(o.stars * SC.tipPerStar * (o.tipMul || 1));
  r.total = r.base + r.tip;
  return r;
}

// ---------- Pizza rating ----------

// The average of the last 10 customer stars, shown as a 5-star meter. It lives for
// the session for now; Phase 8 saves it.
export class PizzaRating {
  constructor() {
    this.history = [];
  }

  add(stars) {
    this.history.push(clamp(stars, 1, 5));
    if (this.history.length > SC.ratingWindow) this.history.shift();
  }

  get value() {
    if (this.history.length === 0) return SC.ratingStart;
    let s = 0;
    for (let i = 0; i < this.history.length; i++) s += this.history[i];
    return s / this.history.length;
  }
}

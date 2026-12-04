// Topping Speed: the shift clock, strikes, orders in progress and the run's state
// (SPEC.md "Shifts, orders, ranks and pay"). Numbers are in CONFIG.SHIFT.
//
// A run is one or more shifts. A shift is the in-game pizza hour, 6:00 to 7:00 PM,
// which lasts 8 real minutes. It runs in the fixed 60 Hz step as a small state
// machine (phase below):
//   waiting -> order (phone buzz; fetch the pizza; deliver it) -> result -> waiting ...
//   order -> failed (a strike: too late, too cold or ruined) -> waiting ...
//   3 strikes -> fired (after a beat, so you see the third slice crack)
//   7:00 PM -> complete (Clock Out banks 100% of the run's cash; Overtime starts the
//              next shift at once, pay x1.25 per shift)
// The clock only runs while the game is playing (pause stops it), and Phase 6 pauses
// it during the card pick (clockPaused).
// Others listen with shift.on((type, value) => ...); see SHEVENT.

import { CONFIG } from '../config.js';
import { PZEVENT } from '../pizza/pizza.js';
import { OrderBook, lineKindForRank } from './orders.js';
import {
  deliveryScore, rankFor, rankAtLeast, customerStars, deliveryPay, rankIndex, nextRank,
} from './scoring.js';

const SH = CONFIG.SHIFT;
const SC = CONFIG.SCORING;

export const SHEVENT = Object.freeze({
  SHIFT_START: 'shiftStart',   // value: { shiftNum, overtime }
  ORDER: 'order',              // a new order (phone buzz); value: the order
  PICKUP: 'pickup',            // got the pizza for the order; value: the order
  DELIVERED: 'delivered',      // value: the result (see deliver())
  RESULT_DONE: 'resultDone',   // the results have been shown; value: the order
  FAILED: 'failed',            // value: { order, reason: 'late' | 'cold' | 'ruined', line }
  STRIKE: 'strike',            // value: { strikes, max, reason }
  WARNING: 'warning',          // 5 in-game minutes left
  COMPLETE: 'complete',        // 7:00 PM; value: the shift's stats
  FIRED: 'fired',              // 3 strikes; value: the run's stats
  CASH: 'cash',                // value: { amount, total }
});

export class Shift {
  constructor(pizza, player, scoring, rating) {
    this.pizza = pizza;
    this.player = player;
    this.scoring = scoring;
    this.rating = rating;
    this.orders = new OrderBook();
    this.listeners = [];

    this.active = false;         // a shift is running
    this.phase = 'off';          // 'off' | 'waiting' | 'order' | 'result' | 'failed' | 'firing' | 'complete' | 'fired'
    this.phaseTime = 0;
    this.wait = 0;               // s until the next order
    this.clock = 0;              // s since 6:00 PM
    this.clockPaused = false;    // Phase 6: the card pick pauses the clock
    this.warned = false;
    this.strikes = 0;
    this.maxStrikes = SH.strikes;
    this.order = null;
    this.result = null;          // the last delivery result
    this.bank = 0;               // cash banked this session (Phase 8 saves it)
    this.lastBanked = 0;

    this.run = null;
    this.stats = null;

    // Where the map's doors and pads are (set by main.js for each map).
    this.doors = [];
    this.pads = [];

    // Distance run (shift stats).
    this.lastX = player.x;
    this.lastZ = player.z;

    this._score = {};
    this._pay = {};

    pizza.on((type, value) => this.onPizzaEvent(type, value));
  }

  on(fn) {
    this.listeners.push(fn);
  }

  emit(type, value) {
    for (let i = 0; i < this.listeners.length; i++) this.listeners[i](type, value, this);
  }

  // ---------- Queries ----------

  // In-game minutes since 6:00 PM (0 to 60).
  get gameMinutes() {
    return Math.min(SH.gameMinutes, (this.clock / SH.realSeconds) * SH.gameMinutes);
  }

  // "6:24 PM"
  get clockText() {
    const total = Math.floor(this.gameMinutes);
    const h = SH.startHour + Math.floor(total / 60);
    const m = total % 60;
    const h12 = ((h + 11) % 12) + 1;
    return h12 + ':' + String(m).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM');
  }

  get progress() {
    return Math.min(1, this.clock / SH.realSeconds);
  }

  get minutesLeft() {
    return SH.gameMinutes - this.gameMinutes;
  }

  // Overtime pays x1.25 per shift after the first.
  get shiftPay() {
    return Math.pow(SH.overtimePayMul, (this.run ? this.run.shiftNum : 1) - 1);
  }

  get shiftNum() {
    return this.run ? this.run.shiftNum : 0;
  }

  get cash() {
    return this.run ? this.run.cash : 0;
  }

  // ---------- Runs and shifts ----------

  // The map's delivery doors and pick-up pads (null doors: no orders on this map).
  setMap(doors, pads) {
    this.doors = doors || [];
    this.pads = pads || [];
  }

  // A new run, from shift 1. seed: the order generator's seed (optional).
  startRun(seed) {
    this.run = {
      shiftNum: 1, cash: 0, deliveries: 0, sssCount: 0, bestRank: null, strikesTotal: 0,
      distance: 0, shifts: 0, failed: 0,
    };
    this.orders.reset(seed);
    this.startShift(false);
  }

  // Overtime: the next shift starts at once, with everything you carry.
  overtime() {
    if (!this.run) return;
    this.run.shiftNum++;
    this.startShift(true);
  }

  startShift(overtime) {
    this.active = true;
    this.clock = 0;
    this.clockPaused = false;
    this.warned = false;
    this.strikes = 0;
    this.maxStrikes = SH.strikes;
    this.order = null;
    this.result = null;
    this.stats = {
      shiftNum: this.run.shiftNum, deliveries: 0, sssCount: 0, bestRank: null, cash: 0, distance: 0,
      failed: 0, style: 0, bestCombo: 1, thievesStomped: 0,
    };
    this.lastX = this.player.x;
    this.lastZ = this.player.z;
    this.scoring.resetDeliveryStyle();
    this.scoring.resetShiftStats();
    this.setPhase('waiting');
    this.wait = SH.firstOrderDelay;
    this.emit(SHEVENT.SHIFT_START, { shiftNum: this.run.shiftNum, overtime: !!overtime });
  }

  // Ends the run with no screen (map changes, debug).
  stop() {
    this.active = false;
    this.order = null;
    this.setPhase('off');
  }

  // Clock Out: bank 100% of the run's cash.
  clockOut() {
    const banked = Math.round(this.cash * SH.clockOutKeep);
    this.bank += banked;
    this.lastBanked = banked;
    this.stop();
    this.run = null;
    return banked;
  }

  setPhase(p) {
    this.phase = p;
    this.phaseTime = 0;
  }

  // ---------- Fixed step ----------

  update(dt) {
    if (!this.active) return;
    this.phaseTime += dt;

    // Distance run (respawns and teleports don't count).
    const p = this.player;
    const dx = p.x - this.lastX;
    const dz = p.z - this.lastZ;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < SH.distanceTeleport) {
      this.stats.distance += d;
      this.run.distance += d;
    }
    this.lastX = p.x;
    this.lastZ = p.z;

    if (this.phase === 'firing') {
      if (this.phaseTime >= SH.firingDelay) this.fire();
      return;
    }

    // The clock.
    if (!this.clockPaused) this.clock += dt;
    if (!this.warned && this.minutesLeft <= SH.warnMinutesLeft) {
      this.warned = true;
      this.emit(SHEVENT.WARNING, SH.warnMinutesLeft);
    }
    if (this.clock >= SH.realSeconds) {
      this.complete();
      return;
    }

    switch (this.phase) {
      case 'waiting':
        this.wait -= dt;
        if (this.wait <= 0 && this.doors.length) this.newOrder();
        break;
      case 'order': {
        const o = this.order;
        if (!this.clockPaused) o.elapsed += dt;
        if (o.elapsed >= o.max) this.fail('late');
        break;
      }
      case 'result':
        if (this.phaseTime >= SH.resultCountTime + SH.resultTime) {
          const o = this.order;
          this.order = null;
          // Phase 6: the card pick goes here (and pauses the clock).
          this.setPhase('waiting');
          this.wait = SH.nextOrderDelay;
          this.emit(SHEVENT.RESULT_DONE, o);
        }
        break;
      case 'failed':
        if (this.phaseTime >= SH.failedOrderDelay) {
          this.order = null;
          this.setPhase('waiting');
          this.wait = 0;
        }
        break;
      default:
        break;
    }
  }

  // ---------- Orders ----------

  // A new order (phone buzz). opts: { door, type } to force them (debug).
  newOrder(opts) {
    if (!this.active || !this.doors.length) return null;
    const p = this.player;
    const o = this.orders.next({
      shiftNum: this.run.shiftNum, doors: this.doors, pads: this.pads,
      x: p.x, y: p.y, z: p.z, hasPizza: this.pizza.hasPizza,
      door: opts && opts.door, type: opts && opts.type,
    });
    this.order = o;
    this.scoring.resetDeliveryStyle();
    this.setPhase('order');
    this.emit(SHEVENT.ORDER, o);
    return o;
  }

  // Drops the order in progress with no strike (debug panel).
  dropOrder() {
    if (this.order && this.order.status === 'active') this.order.status = 'dropped';
    this.order = null;
    if (this.active && this.phase !== 'firing') {
      this.setPhase('waiting');
      this.wait = SH.nextOrderDelay;
    }
  }

  // A strike, and the order is gone. reason: 'late' | 'cold' | 'ruined'.
  fail(reason) {
    const o = this.order;
    if (!o || o.status !== 'active') return;
    o.status = 'failed';
    this.stats.failed++;
    this.run.failed++;
    this.rating.add(SC.failedStars);
    const line = this.orders.line(o, reason === 'cold' ? 'cold' : 'fail');
    this.setPhase('failed');
    this.emit(SHEVENT.FAILED, { order: o, reason, line });
    this.strike(reason);
  }

  strike(reason) {
    this.strikes++;
    this.run.strikesTotal++;
    this.emit(SHEVENT.STRIKE, { strikes: this.strikes, max: this.maxStrikes, reason });
    if (this.strikes >= this.maxStrikes) this.setPhase('firing');
  }

  // A delivery to the order's door: score, rank, pay. Returns the result.
  deliver(info) {
    const o = this.order;
    o.status = 'delivered';
    const heat = info.heat;
    const condition = info.condition;
    const style = this.scoring.deliveryStyle;
    const sc = deliveryScore({ elapsed: o.elapsed, par: o.par, max: o.max, condition, heat, style }, this._score);
    const rank = rankFor(sc.total, 0);
    const stars = customerStars(heat, condition);
    const rosa = o.customer.id === 'rosa' && rankAtLeast(rank.id, SC.rosaTipRank);
    const ratingBefore = this.rating.value;
    const pay = deliveryPay({
      routeMetres: o.routeMetres, rank, typePay: o.type.pay, shiftPay: this.shiftPay,
      rating: ratingBefore, stars, tipMul: rosa ? SC.rosaTipMul : 1,
    }, this._pay);
    this.rating.add(stars);

    // How far from the next rank up (near-miss messages, Phase 11).
    const up = nextRank(rank);
    const result = {
      order: o,
      method: info.method,
      metres: info.metres,
      time: o.elapsed,
      par: o.par,
      max: o.max,
      heat,
      condition,
      style,
      score: { speed: sc.speed, condition: sc.condition, heat: sc.heat, style: sc.style, total: sc.total },
      rank,
      stars,
      pay: pay.base,
      tip: pay.tip,
      total: pay.total,
      tipDoubled: rosa,
      lowRating: pay.lowRating,
      shiftPay: this.shiftPay,
      typePay: o.type.pay,
      rating: this.rating.value,
      toNext: up ? up.min - sc.total : 0,
      nextRank: up,
      line: this.orders.line(o, lineKindForRank(rank.id)),
    };
    this.result = result;

    const s = this.stats;
    const r = this.run;
    s.deliveries++;
    r.deliveries++;
    s.cash += pay.total;
    r.cash += pay.total;
    s.style += style;
    if (this.scoring.bestMult > s.bestCombo) s.bestCombo = this.scoring.bestMult;
    if (rank.id === 'SSS') {
      s.sssCount++;
      r.sssCount++;
    }
    if (!s.bestRank || rankIndex(rank.id) < rankIndex(s.bestRank.id)) s.bestRank = rank;
    if (!r.bestRank || rankIndex(rank.id) < rankIndex(r.bestRank.id)) r.bestRank = rank;

    this.setPhase('result');
    this.emit(SHEVENT.DELIVERED, result);
    this.emit(SHEVENT.CASH, { amount: pay.total, total: r.cash });
    return result;
  }

  // 7:00 PM: shift complete (an order still going is dropped, with no strike).
  complete() {
    if (this.order && this.order.status === 'active') this.order.status = 'dropped';
    this.order = null;
    this.active = false;
    this.clock = SH.realSeconds;
    if (this.scoring.bestMult > this.stats.bestCombo) this.stats.bestCombo = this.scoring.bestMult;
    this.setPhase('complete');
    this.run.shifts++;
    this.emit(SHEVENT.COMPLETE, { stats: this.stats, run: this.run });
  }

  // 3 strikes: FIRED. 75% of the run's cash is banked.
  fire() {
    this.active = false;
    this.order = null;
    const banked = Math.round(this.run.cash * SH.firedKeep);
    this.bank += banked;
    this.lastBanked = banked;
    this.setPhase('fired');
    this.emit(SHEVENT.FIRED, { stats: this.stats, run: this.run, banked });
  }

  // ---------- Pizza events ----------

  onPizzaEvent(type, value) {
    if (!this.active || this.phase === 'firing') return;
    const o = this.order;
    switch (type) {
      case PZEVENT.PICKED_UP:
        if (o && o.status === 'active' && !o.pickedUp) {
          o.pickedUp = true;
          this.emit(SHEVENT.PICKUP, o);
        }
        break;
      case PZEVENT.DELIVERED:
        if (!o || o.status !== 'active' || !value || !value.door || value.door.data !== o.door) break;
        if (o.minHeat && value.heat < o.minHeat) this.fail('cold');
        else this.deliver(value);
        break;
      case PZEVENT.RUINED:
        if (o && o.status === 'active') this.fail('ruined');
        break;
      default:
        break;
    }
  }
}

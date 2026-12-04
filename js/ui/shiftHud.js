// Topping Speed: the shift parts of the HUD (Phase 4).
//   Top-left, above the minimap: the shift clock ("6:24 PM" with a thin 6-to-7 bar
//     that turns red in the last 5 in-game minutes), the strikes (3 pizza slices; a
//     lost one cracks and greys out) and the shift number ("SHIFT 2").
//   Under the compass: the order card (customer, address and district, tag pills, and
//     a timer bar: green to par, yellow to 1.6 x par, red to max).
//   Top-right: cash ("$1,240", with "+$85" pops flying into it) and the pizza rating
//     (5 stars, partly filled). Police heat goes under the rating in Phase 5.
//   Right edge: toasts ("Overtime: pay x1.25").
// DOM is only touched when a shown value changes.

import { CONFIG } from '../config.js';

const H = CONFIG.HUD;

const SLICE =
  '<svg viewBox="0 0 40 40" aria-hidden="true">' +
  '<path class="crust" d="M4 9 Q20 1 36 9 L20 37 Z" />' +
  '<path class="cheese" d="M8 12 Q20 6 32 12 L20 33 Z" />' +
  '<circle class="pep" cx="15" cy="15" r="3" /><circle class="pep" cx="24" cy="16" r="3" /><circle class="pep" cx="20" cy="24" r="2.6" />' +
  '<polyline class="crack" points="9,9 16,16 13,21 20,27 19,34" />' +
  '<polyline class="crack" points="31,10 25,17 28,21" />' +
  '</svg>';

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3 1.7 9.3l7.2-.9z"/></svg>';

let root = null;
const el = {};
const shown = {
  clock: '', progress: -1, late: false, strikes: -1, maxStrikes: -1, shiftNum: -1, visible: null,
  cash: -1, rating: -1, order: null, orderTime: '', orderFill: -1, orderColour: '', orderStep: '',
};
let cashShown = 0;          // the counter's value (it counts up to the real cash)
let cashTarget = 0;
let cashFrom = 0;
let cashT = 1;
const flyers = [];
let nextFlyer = 0;

export function formatCash(n) {
  return '$' + Math.round(n).toLocaleString('en-GB');
}

export function formatTime(s) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return m + ':' + String(ss).padStart(2, '0');
}

export function initShiftHud(hudRoot, topEl, tlEl) {
  root = hudRoot;

  // Clock, strikes, shift number: top-left, above the minimap.
  const box = document.createElement('div');
  box.id = 'shift-box';
  box.innerHTML =
    '<div class="sh-clock"><span class="sh-time">6:00 PM</span><div class="sh-bar"><div class="fill"></div></div></div>' +
    '<div class="sh-row"><div class="sh-strikes"></div><div class="sh-num">SHIFT 1</div></div>';
  tlEl.insertBefore(box, tlEl.firstChild);
  el.box = box;
  el.clock = box.querySelector('.sh-clock');
  el.time = box.querySelector('.sh-time');
  el.bar = box.querySelector('.sh-bar .fill');
  el.strikes = box.querySelector('.sh-strikes');
  el.num = box.querySelector('.sh-num');

  // Order card: under the compass.
  const card = document.createElement('div');
  card.id = 'order-card';
  card.className = 'hidden';
  card.innerHTML =
    '<div class="oc-avatar"></div>' +
    '<div class="oc-main"><div class="oc-name"></div><div class="oc-where"></div><div class="oc-tags"></div></div>' +
    '<div class="oc-timer"><span class="oc-time">0:00</span>' +
      '<div class="oc-bar"><div class="fill"></div><i class="mk late"></i><i class="mk par"></i></div>' +
      '<span class="oc-step"></span></div>';
  topEl.appendChild(card);
  el.card = card;
  el.avatar = card.querySelector('.oc-avatar');
  el.name = card.querySelector('.oc-name');
  el.where = card.querySelector('.oc-where');
  el.tags = card.querySelector('.oc-tags');
  el.otime = card.querySelector('.oc-time');
  el.ofill = card.querySelector('.oc-bar .fill');
  el.mkPar = card.querySelector('.mk.par');
  el.mkLate = card.querySelector('.mk.late');
  el.step = card.querySelector('.oc-step');

  // Cash and rating: top-right.
  const tr = document.createElement('div');
  tr.id = 'hud-tr';
  tr.innerHTML =
    '<div class="cash"><span class="cash-num">$0</span></div>' +
    '<div class="rating"><div class="stars bg">' + STAR.repeat(5) + '</div><div class="stars fill">' + STAR.repeat(5) + '</div></div>';
  root.appendChild(tr);
  el.tr = tr;
  el.cash = tr.querySelector('.cash');
  el.cashNum = tr.querySelector('.cash-num');
  el.ratingFill = tr.querySelector('.stars.fill');
  el.rating = tr.querySelector('.rating');

  // "+$85" flyers.
  for (let i = 0; i < 4; i++) {
    const f = document.createElement('div');
    f.className = 'cash-fly hidden';
    root.appendChild(f);
    flyers.push({ el: f, timer: null });
  }

  // Toasts: right edge (left when left-handed).
  const toasts = document.createElement('div');
  toasts.id = 'toasts';
  root.appendChild(toasts);
  el.toasts = toasts;
}

function buildStrikes(max) {
  let html = '';
  for (let i = 0; i < max; i++) html += '<i class="slice">' + SLICE + '</i>';
  el.strikes.innerHTML = html;
}

// Called every rendered frame. shift: the Shift (js/game/shift.js); rating: 0-5; dt: s.
export function updateShiftHud(shift, rating, dt) {
  if (!root) return;
  const on = !!(shift && shift.run);
  if (on !== shown.visible) {
    el.box.classList.toggle('hidden', !on);
    shown.visible = on;
  }
  if (on) {
    const t = shift.clockText;
    if (t !== shown.clock) {
      el.time.textContent = t;
      shown.clock = t;
    }
    const pr = Math.round(shift.progress * 400) / 400;
    if (pr !== shown.progress) {
      el.bar.style.transform = 'scaleX(' + pr + ')';
      shown.progress = pr;
    }
    const late = shift.minutesLeft <= CONFIG.SHIFT.warnMinutesLeft;
    if (late !== shown.late) {
      el.clock.classList.toggle('late', late);
      shown.late = late;
    }
    if (shift.maxStrikes !== shown.maxStrikes) {
      buildStrikes(shift.maxStrikes);
      shown.maxStrikes = shift.maxStrikes;
      shown.strikes = -1;
    }
    if (shift.strikes !== shown.strikes) {
      const slices = el.strikes.children;
      for (let i = 0; i < slices.length; i++) {
        // Strikes crack slices from the right.
        const lost = i >= slices.length - shift.strikes;
        const was = slices[i].classList.contains('lost');
        slices[i].classList.toggle('lost', lost);
        if (lost && !was && shown.strikes >= 0) {
          slices[i].classList.remove('crack-now');
          void slices[i].offsetWidth;
          slices[i].classList.add('crack-now');
        }
      }
      shown.strikes = shift.strikes;
    }
    if (shift.shiftNum !== shown.shiftNum) {
      el.num.textContent = 'SHIFT ' + shift.shiftNum;
      shown.shiftNum = shift.shiftNum;
    }
  }

  // Cash: counts up to the real value after the "+$85" lands.
  const cash = shift && shift.run ? shift.cash : 0;
  if (cash !== cashTarget) {
    if (cash < cashTarget) {
      cashShown = cash;
      cashT = 1;
    }
    cashTarget = cash;
  }
  if (cashT < 1) {
    cashT = Math.min(1, cashT + (dt || 1 / 60) / H.cashCountTime);
    cashShown = cashFrom + (cashTarget - cashFrom) * cashT;
  }
  const c = Math.round(cashShown);
  if (c !== shown.cash) {
    el.cashNum.textContent = formatCash(c);
    shown.cash = c;
  }

  const rt = Math.round(rating * 20) / 20;
  if (rt !== shown.rating) {
    el.ratingFill.style.clipPath = 'inset(0 ' + (100 - rt * 20).toFixed(1) + '% 0 0)';
    el.ratingFill.style.webkitClipPath = el.ratingFill.style.clipPath;
    el.rating.dataset.value = rt.toFixed(1);
    shown.rating = rt;
  }

  updateOrderCard(shift && shift.active ? shift.order : null, shift && shift.phase);
}

// Starts the counter climbing to the new total (after the flyer lands).
function countUp() {
  cashFrom = cashShown;
  cashT = 0;
  el.cash.classList.remove('bump');
  void el.cash.offsetWidth;
  el.cash.classList.add('bump');
}

// "+$85" flies from (x, y) (CSS px; default: the middle of the screen) into the cash.
export function flyCash(amount, x, y) {
  if (!root) return;
  const f = flyers[nextFlyer];
  nextFlyer = (nextFlyer + 1) % flyers.length;
  if (f.timer) clearTimeout(f.timer);
  const r = el.cash.getBoundingClientRect();
  const sx = x === undefined ? window.innerWidth / 2 : x;
  const sy = y === undefined ? window.innerHeight * 0.55 : y;
  const tx = r.left + r.width / 2;
  const ty = r.top + r.height / 2;
  f.el.textContent = '+' + formatCash(amount);
  f.el.className = 'cash-fly';
  f.el.style.transition = 'none';
  f.el.style.transform = 'translate(' + sx + 'px,' + sy + 'px) translate(-50%,-50%) scale(1.25)';
  f.el.style.opacity = '1';
  void f.el.offsetWidth;
  f.el.style.transition = 'transform ' + H.cashFlyTime + 's cubic-bezier(0.5, 0, 0.75, 0.4), opacity 0.15s linear ' + (H.cashFlyTime - 0.1) + 's';
  f.el.style.transform = 'translate(' + tx + 'px,' + ty + 'px) translate(-50%,-50%) scale(0.7)';
  f.el.style.opacity = '0';
  f.timer = setTimeout(() => {
    f.el.className = 'cash-fly hidden';
    f.timer = null;
    countUp();
  }, H.cashFlyTime * 1000);
}

// Counts up to the real cash if it hasn't yet (no flyer on the way).
export function settleCash() {
  if (cashT >= 1 && Math.round(cashShown) !== Math.round(cashTarget)) countUp();
}

// The cash counter jumps straight to the value (new run).
export function resetCash() {
  cashShown = cashTarget = cashFrom = 0;
  cashT = 1;
}

function initials(name) {
  const parts = name.replace(/^The /, '').split(' ');
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

// The order card. order: the current order or null.
function updateOrderCard(order, phase) {
  const showCard = !!order && (phase === 'order' || phase === 'failed' || phase === 'result');
  if (order !== shown.order) {
    shown.order = order;
    if (order) {
      el.avatar.textContent = initials(order.customer.name);
      el.avatar.style.background = order.customer.colour;
      el.name.textContent = order.customer.name;
      el.where.textContent = order.address + ' · ' + order.district;
      el.tags.innerHTML = order.tags.map((t) => '<span class="tag tag-' + t.toLowerCase().replace(/[^a-z]+/g, '-') + '">' + t + '</span>').join('');
      el.card.style.setProperty('--order-colour', order.colourCss);
      el.mkPar.style.left = ((1 - order.par / order.max) * 100).toFixed(1) + '%';
      el.mkLate.style.left = ((1 - Math.min(1, order.par * H.orderLateAt / order.max)) * 100).toFixed(1) + '%';
      el.card.classList.remove('pop-in');
      void el.card.offsetWidth;
      el.card.classList.add('pop-in');
    }
    shown.orderTime = '';
    shown.orderFill = -1;
    shown.orderColour = '';
    shown.orderStep = '';
  }
  const vis = showCard && !el.card.dataset.held;
  if (vis === el.card.classList.contains('hidden')) el.card.classList.toggle('hidden', !vis);
  if (!order) return;

  const left = order.max - order.elapsed;
  const t = order.status === 'active' ? formatTime(Math.ceil(left)) : order.status === 'delivered' ? 'DONE' : 'FAILED';
  if (t !== shown.orderTime) {
    el.otime.textContent = t;
    shown.orderTime = t;
  }
  const fill = Math.round(Math.max(0, left / order.max) * 300) / 300;
  if (fill !== shown.orderFill) {
    el.ofill.style.transform = 'scaleX(' + fill + ')';
    shown.orderFill = fill;
  }
  // Green to par, yellow to 1.6x par, red to max (and red once it's failed).
  const colour = order.status === 'failed' ? H.orderMaxColour
    : order.elapsed <= order.par ? H.orderParColour : order.elapsed <= order.par * H.orderLateAt ? H.orderLateColour : H.orderMaxColour;
  const key = colour + order.status;
  if (key !== shown.orderColour) {
    el.ofill.style.background = colour;
    el.otime.style.color = colour;
    el.card.classList.toggle('urgent', colour === H.orderMaxColour && order.status === 'active');
    shown.orderColour = key;
  }
  const step = order.status !== 'active' ? '' : order.pickedUp ? 'DELIVER' : 'GRAB THE PIZZA';
  if (step !== shown.orderStep) {
    el.step.textContent = step;
    el.step.classList.toggle('hidden', step === '');
    el.card.classList.toggle('need-pizza', !order.pickedUp);
    shown.orderStep = step;
  }
}

// Hides the order card while the new-order phone shows it (on: hide).
export function holdOrderCard(on) {
  if (!el.card) return;
  if (on) el.card.dataset.held = '1';
  else delete el.card.dataset.held;
}

// Where the order card sits (the phone shrinks into it).
export function orderCardRect() {
  if (!el.card) return null;
  const hidden = el.card.classList.contains('hidden');
  if (hidden) el.card.classList.remove('hidden');
  const r = el.card.getBoundingClientRect();
  if (hidden) el.card.classList.add('hidden');
  return r;
}

// A toast on the right edge, e.g. "Overtime: pay x1.25". kind: '' | 'good' | 'bad'.
export function showToast(text, kind) {
  if (!el.toasts) return;
  const t = document.createElement('div');
  t.className = 'toast ' + (kind || '');
  t.textContent = text;
  el.toasts.appendChild(t);
  while (el.toasts.children.length > H.maxToasts) el.toasts.removeChild(el.toasts.firstChild);
  setTimeout(() => t.classList.add('out'), H.toastTime * 1000);
  setTimeout(() => { if (t.parentNode) t.parentNode.removeChild(t); }, H.toastTime * 1000 + 400);
}

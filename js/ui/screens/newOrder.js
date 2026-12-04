// Topping Speed: New order phone (screen 8).
// A phone slides in from the right with a buzz, showing the order for 3 s (customer,
// their message, address, district, tags, route and par time), then shrinks into the
// order card under the compass. It never takes touches, so you keep playing.

import { CONFIG } from '../../config.js';
import { formatTime, formatCash } from '../shiftHud.js';

const O = CONFIG.ORDERS;

let el = null;
let phone = null;
let timers = [];

function build() {
  el = document.createElement('div');
  el.id = 'new-order';
  el.className = 'hidden';
  el.innerHTML =
    '<div class="phone">' +
      '<div class="ph-notch"></div>' +
      '<div class="ph-head">NEW ORDER <span class="ph-type"></span></div>' +
      '<div class="ph-who"><div class="ph-avatar"></div><div class="ph-name"></div></div>' +
      '<div class="ph-msg"></div>' +
      '<div class="ph-where"></div>' +
      '<div class="ph-tags"></div>' +
      '<div class="ph-meta"><span class="ph-dist"></span><span class="ph-par"></span></div>' +
      '<div class="ph-pay"></div>' +
    '</div>';
  document.getElementById('screens').appendChild(el);
  phone = el.querySelector('.phone');
}

function clearTimers() {
  for (const t of timers) clearTimeout(t);
  timers = [];
}

function initials(name) {
  const parts = name.replace(/^The /, '').split(' ');
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

// order: from js/game/orders.js. getTarget(): the order card's rect (to shrink into).
// onDone(): the phone has gone (show the order card).
export function showNewOrder(order, getTarget, onDone, payHint) {
  if (!el) build();
  clearTimers();
  el.querySelector('.ph-type').textContent = order.typeId === 'standard' ? '' : order.type.label;
  const av = el.querySelector('.ph-avatar');
  av.textContent = initials(order.customer.name);
  av.style.background = order.customer.colour;
  el.querySelector('.ph-name').textContent = order.customer.name;
  el.querySelector('.ph-msg').textContent = order.line;
  el.querySelector('.ph-where').textContent = order.address + ', ' + order.district;
  el.querySelector('.ph-tags').innerHTML = order.tags.map((t) => '<span class="tag tag-' + t.toLowerCase().replace(/[^a-z]+/g, '-') + '">' + t + '</span>').join('');
  el.querySelector('.ph-dist').textContent = order.routeMetres + ' m';
  el.querySelector('.ph-par').textContent = 'PAR ' + formatTime(order.par);
  const payEl = el.querySelector('.ph-pay');
  payEl.textContent = payHint ? 'About ' + formatCash(payHint) + (order.type.pay > 1 ? '  ·  pay x' + order.type.pay : '') : '';
  phone.style.setProperty('--order-colour', order.colourCss);

  el.className = '';
  phone.style.transition = 'none';
  phone.style.transform = '';
  phone.style.opacity = '';
  phone.className = 'phone slide-in';
  void phone.offsetWidth;

  // After the show time, shrink into the order card.
  timers.push(setTimeout(() => {
    const from = phone.getBoundingClientRect();
    const to = getTarget ? getTarget() : null;
    phone.className = 'phone';
    if (to && to.width > 0) {
      const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
      const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
      const s = Math.max(0.15, to.width / from.width);
      phone.style.transition = 'transform 0.35s cubic-bezier(0.5, 0, 0.6, 1), opacity 0.35s ease-in';
      phone.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')';
      phone.style.opacity = '0';
    } else {
      phone.style.transition = 'opacity 0.25s';
      phone.style.opacity = '0';
    }
    timers.push(setTimeout(() => {
      el.className = 'hidden';
      if (onDone) onDone();
    }, 330));
  }, O.phoneTime * 1000));
}

// Gone at once (a new shift, a map change).
export function hideNewOrder() {
  clearTimers();
  if (el) el.className = 'hidden';
}

export function isNewOrderShowing() {
  return !!el && el.className !== 'hidden';
}

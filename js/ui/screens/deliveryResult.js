// Topping Speed: Delivery result screen (screen 11).
// The rank letter stamps down mid-screen with a shake, then shrinks into a panel that
// counts up: time vs par, style, condition, heat, customer stars, pay, tip and the
// total, with the customer's speech bubble underneath. When the total lands, "+$98"
// flies into the cash counter. It goes by itself (CONFIG.SHIFT.resultTime after the
// count-up) and never takes touches, so you can keep moving.

import { CONFIG } from '../../config.js';
import { formatTime, formatCash, flyCash, settleCash } from '../shiftHud.js';

const SH = CONFIG.SHIFT;

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3 1.7 9.3l7.2-.9z"/></svg>';

let el = null;
let stamp = null;
let panel = null;
let rows = null;
let bubble = null;
let timers = [];
let raf = 0;

function build() {
  el = document.createElement('div');
  el.id = 'delivery-result';
  el.className = 'hidden';
  el.innerHTML =
    '<div class="dr-stamp"><span class="dr-letter"></span><span class="dr-name"></span></div>' +
    '<div class="dr-col">' +
      '<div class="dr-panel">' +
        '<div class="dr-head"><span class="dr-mini"></span><span class="dr-title"></span><span class="dr-score"></span></div>' +
        '<div class="dr-rows"></div>' +
        '<div class="dr-total"><span>TOTAL</span><b>$0</b></div>' +
      '</div>' +
      '<div class="dr-bubble"><div class="dr-who"></div><div class="dr-line"></div></div>' +
    '</div>';
  document.getElementById('screens').appendChild(el);
  stamp = el.querySelector('.dr-stamp');
  panel = el.querySelector('.dr-panel');
  rows = el.querySelector('.dr-rows');
  bubble = el.querySelector('.dr-bubble');
}

function clearTimers() {
  for (const t of timers) clearTimeout(t);
  timers = [];
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

function row(label, valueHtml, cls) {
  return '<div class="dr-row ' + (cls || '') + '"><span class="l">' + label + '</span><span class="v">' + valueHtml + '</span></div>';
}

function stars(n) {
  let s = '';
  for (let i = 0; i < 5; i++) s += '<i class="' + (i < n ? 'on' : '') + '">' + STAR + '</i>';
  return '<span class="dr-stars">' + s + '</span>';
}

// result: from Shift.deliver() (js/game/shift.js).
export function showDeliveryResult(result) {
  if (!el) build();
  clearTimers();
  const rank = result.rank;
  const o = result.order;
  el.className = 'rank-' + rank.id.toLowerCase();
  el.style.setProperty('--rank-colour', rank.colour);

  stamp.querySelector('.dr-letter').textContent = rank.id;
  stamp.querySelector('.dr-name').textContent = rank.name;
  panel.querySelector('.dr-mini').textContent = rank.id;
  panel.querySelector('.dr-title').textContent = rank.name.toUpperCase();
  panel.querySelector('.dr-score').textContent = Math.round(result.score.total) + ' / 110';

  const timeCls = result.time <= result.par ? 'good' : result.time <= result.par * CONFIG.HUD.orderLateAt ? 'ok' : 'bad';
  const lines = [
    row('Time', '<b class="' + timeCls + '">' + formatTime(result.time) + '</b> <small>par ' + formatTime(result.par) + '</small>', 'r-time'),
    row('Style', '<b data-n="' + result.style + '">0</b>', 'r-style'),
    row('Condition', '<b data-n="' + result.condition + '">0</b>', 'r-cond'),
    row('Heat', '<b data-n="' + result.heat + '" data-suffix="°">0°</b>', 'r-heat'),
    row('Customer', stars(result.stars), 'r-stars'),
    row('Pay', '<b data-n="' + result.pay + '" data-cash="1">$0</b>' +
      (result.typePay > 1 ? ' <small>' + o.type.label + ' x' + result.typePay + '</small>' : '') +
      (result.shiftPay > 1 ? ' <small>overtime x' + result.shiftPay.toFixed(2) + '</small>' : '') +
      (result.lowRating ? ' <small class="bad">low rating -20%</small>' : ''), 'r-pay'),
    row('Tip', '<b data-n="' + result.tip + '" data-cash="1">$0</b>' + (result.tipDoubled ? ' <small class="good">doubled!</small>' : ''), 'r-tip'),
  ];
  rows.innerHTML = lines.join('');
  const totalEl = panel.querySelector('.dr-total b');
  totalEl.textContent = '$0';
  panel.querySelector('.dr-total').classList.remove('landed');

  bubble.querySelector('.dr-who').textContent = o.customer.name;
  bubble.querySelector('.dr-line').textContent = result.line;
  bubble.className = 'dr-bubble ' + (rank.id === 'D' || rank.id === 'C' ? 'meh' : 'good');

  // Stamp, then the panel.
  stamp.className = 'dr-stamp slam';
  panel.className = 'dr-panel';
  bubble.classList.remove('in');
  void el.offsetWidth;
  timers.push(setTimeout(() => {
    stamp.className = 'dr-stamp gone';
    panel.className = 'dr-panel in';
    bubble.classList.add('in');
    countUp(result, totalEl);
  }, 650));
  const total = 650 + SH.resultCountTime * 1000 + SH.resultTime * 1000;
  timers.push(setTimeout(() => {
    panel.className = 'dr-panel out';
    bubble.classList.remove('in');
  }, total - 250));
  timers.push(setTimeout(hideDeliveryResult, total));
}

// Rows tick up one after another over CONFIG.SHIFT.resultCountTime.
function countUp(result, totalEl) {
  const items = Array.from(rows.querySelectorAll('.dr-row'));
  const nums = items.map((r) => r.querySelector('b[data-n]'));
  const start = performance.now();
  const dur = SH.resultCountTime * 1000;
  const per = dur / (items.length + 1);
  let flew = false;
  const step = (now) => {
    const t = now - start;
    for (let i = 0; i < items.length; i++) {
      const k = Math.max(0, Math.min(1, (t - i * per * 0.8) / per));
      if (k > 0) items[i].classList.add('in');
      const b = nums[i];
      if (!b) continue;
      const n = Math.round(Number(b.dataset.n) * k);
      b.textContent = b.dataset.cash ? formatCash(n) : n + (b.dataset.suffix || '');
    }
    const kt = Math.max(0, Math.min(1, (t - items.length * per * 0.8) / per));
    totalEl.textContent = formatCash(Math.round(result.total * kt));
    if (kt >= 1 && !flew) {
      flew = true;
      totalEl.parentNode.classList.add('landed');
      const r = totalEl.getBoundingClientRect();
      flyCash(result.total, r.left + r.width / 2, r.top + r.height / 2);
    }
    if (t < dur + per) raf = requestAnimationFrame(step);
    else raf = 0;
  };
  raf = requestAnimationFrame(step);
}

export function hideDeliveryResult() {
  clearTimers();
  if (el) el.className = 'hidden';
  settleCash();
}

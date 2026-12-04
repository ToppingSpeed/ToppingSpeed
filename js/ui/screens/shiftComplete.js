// Topping Speed: Shift complete screen (screen 13).
// Phase 4 placeholder: "SHIFT COMPLETE!", the shift's stats, and the choice:
//   Clock Out: bank 100% of the run's cash and go back to HQ.
//   Overtime:  the next shift starts straight away (pay x1.25 per shift).
// Phase 8 restyles it with the rest of the menus.

import { CONFIG } from '../../config.js';
import { bindTap } from '../../input/touch.js';
import { formatCash } from '../shiftHud.js';

const SH = CONFIG.SHIFT;

let el = null;
let handlers = null;

function build() {
  el = document.createElement('div');
  el.className = 'screen end-screen shift-complete hidden';
  el.innerHTML =
    '<div class="end-card">' +
      '<div class="end-kicker"></div>' +
      '<h1 class="end-title">SHIFT COMPLETE!</h1>' +
      '<div class="end-stats"></div>' +
      '<div class="end-buttons">' +
        '<div class="btn green big overtime"><span class="b-main">OVERTIME</span><span class="b-sub"></span></div>' +
        '<div class="btn yellow big clockout"><span class="b-main">CLOCK OUT</span><span class="b-sub"></span></div>' +
      '</div>' +
    '</div>';
  document.getElementById('screens').appendChild(el);
  bindTap(el.querySelector('.overtime'), () => handlers && handlers.onOvertime());
  bindTap(el.querySelector('.clockout'), () => handlers && handlers.onClockOut());
}

function stat(label, value) {
  return '<div class="end-stat"><span class="l">' + label + '</span><b>' + value + '</b></div>';
}

// info: { stats, run } from the shift's COMPLETE event. h: { onOvertime, onClockOut }.
export function showShiftComplete(info, h) {
  if (!el) build();
  handlers = h;
  const s = info.stats;
  const r = info.run;
  el.querySelector('.end-kicker').textContent = 'SHIFT ' + s.shiftNum + '  ·  7:00 PM';
  el.querySelector('.end-stats').innerHTML =
    stat('Deliveries', s.deliveries) +
    stat('Best rank', s.bestRank ? s.bestRank.id : '-') +
    stat('SSS ranks', s.sssCount) +
    stat('Cash this shift', formatCash(s.cash)) +
    stat('Distance', (s.distance / 1000).toFixed(2) + ' km') +
    stat('Best combo', 'x' + s.bestCombo.toFixed(1)) +
    stat('Failed orders', s.failed) +
    stat('Run cash', formatCash(r.cash));
  const nextPay = Math.pow(SH.overtimePayMul, s.shiftNum);
  el.querySelector('.overtime .b-sub').textContent = 'Shift ' + (s.shiftNum + 1) + ', pay x' + nextPay.toFixed(2);
  el.querySelector('.clockout .b-sub').textContent = 'Bank ' + formatCash(r.cash * SH.clockOutKeep);
  el.classList.remove('hidden');
  const card = el.querySelector('.end-card');
  card.classList.remove('pop-in');
  void card.offsetWidth;
  card.classList.add('pop-in');
}

export function hideShiftComplete() {
  if (el) el.classList.add('hidden');
}

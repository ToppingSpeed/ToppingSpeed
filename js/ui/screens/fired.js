// Topping Speed: FIRED! game over screen (screen 14).
// Phase 4 placeholder: everything goes dark except a spotlight on the courier (who
// slumps, see the 'fired' recipe), "FIRED!" slams on in big red letters with a line
// from the boss, a stats strip, and a big Try Again. 75% of the run's cash is banked.
// Phase 8 builds the full screen (moody beat, "Hold JUMP to try again").

import { bindTap } from '../../input/touch.js';
import { formatCash } from '../shiftHud.js';

const BOSS_LINES = [
  'Don\'t come back tomorrow!',
  'Clear out your locker!',
  'Three strikes! You\'re toast!',
  'You\'re fired! And so is that pizza!',
  'Hand in your hat!',
];

let el = null;
let handlers = null;

function build() {
  el = document.createElement('div');
  el.className = 'screen end-screen fired hidden';
  el.innerHTML =
    '<div class="fired-title">FIRED!</div>' +
    '<div class="fired-boss"><span class="who">THE BOSS:</span> <span class="line"></span></div>' +
    '<div class="fired-strip"></div>' +
    '<div class="end-buttons">' +
      '<div class="btn big tryagain"><span class="b-main">TRY AGAIN</span><span class="b-sub">New shift from 6:00 PM</span></div>' +
    '</div>';
  document.getElementById('screens').appendChild(el);
  bindTap(el.querySelector('.tryagain'), () => handlers && handlers.onRetry());
}

function stat(label, value) {
  return '<div class="end-stat"><span class="l">' + label + '</span><b>' + value + '</b></div>';
}

// info: { stats, run, banked } from the shift's FIRED event. spot: { x, y } (CSS px) of
// the courier on screen. h: { onRetry }.
export function showFired(info, spot, h) {
  if (!el) build();
  handlers = h;
  const r = info.run;
  el.querySelector('.fired-boss .line').textContent = BOSS_LINES[Math.floor(Math.random() * BOSS_LINES.length)];
  el.querySelector('.fired-strip').innerHTML =
    stat('Shift', r.shiftNum) +
    stat('Deliveries', r.deliveries) +
    stat('Best rank', r.bestRank ? r.bestRank.id : '-') +
    stat('Run cash', formatCash(r.cash)) +
    stat('Banked (75%)', formatCash(info.banked));
  if (spot) {
    el.style.setProperty('--spot-x', Math.round(spot.x) + 'px');
    el.style.setProperty('--spot-y', Math.round(spot.y) + 'px');
  }
  el.classList.remove('hidden');
  el.classList.remove('go');
  void el.offsetWidth;
  el.classList.add('go');
}

export function hideFired() {
  if (el) el.classList.add('hidden');
}

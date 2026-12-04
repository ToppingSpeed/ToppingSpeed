// Topping Speed: Shift intro (screen 5).
// Phase 4 placeholder, so a shift can start (until Phase 8 adds the title, main menu
// and the full shift intro): the shift number, the rules, what you've banked, and a big
// Start Shift button. After clocking out it also says what you banked.

import { bindTap } from '../../input/touch.js';
import { formatCash } from '../shiftHud.js';

let el = null;
let handler = null;

function build() {
  el = document.createElement('div');
  el.className = 'screen end-screen shift-intro hidden';
  el.innerHTML =
    '<div class="end-card">' +
      '<div class="intro-banner hidden"></div>' +
      '<div class="end-kicker">HOT SLICE HQ  ·  6:00 TO 7:00 PM</div>' +
      '<h1 class="end-title">SHIFT 1</h1>' +
      '<ul class="intro-rules">' +
        '<li><b>Grab</b> a pizza from the glowing pad at Hot Slice HQ.</li>' +
        '<li><b>Deliver</b> it to the customer\'s door: walk in, or hold Throw near the door.</li>' +
        '<li><b>Faster</b> and fancier deliveries earn better ranks and more pay.</li>' +
        '<li><b>3 strikes</b> (late, cold or ruined) and you\'re FIRED.</li>' +
      '</ul>' +
      '<div class="intro-bank"></div>' +
      '<div class="end-buttons"><div class="btn green big start"><span class="b-main">START SHIFT</span></div></div>' +
    '</div>';
  document.getElementById('screens').appendChild(el);
  bindTap(el.querySelector('.start'), () => handler && handler());
}

// opts: { bank, banner } (banner: e.g. "CLOCKED OUT! +$1,240 banked"). onStart().
export function showShiftIntro(opts, onStart) {
  if (!el) build();
  handler = onStart;
  const banner = el.querySelector('.intro-banner');
  banner.textContent = opts.banner || '';
  banner.classList.toggle('hidden', !opts.banner);
  el.querySelector('.intro-bank').textContent = 'Banked so far: ' + formatCash(opts.bank || 0);
  el.classList.remove('hidden');
  const card = el.querySelector('.end-card');
  card.classList.remove('pop-in');
  void card.offsetWidth;
  card.classList.add('pop-in');
}

export function hideShiftIntro() {
  if (el) el.classList.add('hidden');
}

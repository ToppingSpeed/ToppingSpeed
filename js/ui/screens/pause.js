// Topping Speed: pause screen (screen 9).
// Phase 0 placeholder: "Paused" and a Resume button, so pausing on app switch,
// rotation and narrow windows can be tested. Phase 8 builds the full pause menu.

import { bindTap } from '../../input/touch.js';

let el = null;
let card = null;
let resumeHandler = null;

function build() {
  el = document.createElement('div');
  el.className = 'screen pause hidden';
  card = document.createElement('div');
  card.className = 'pause-card';
  card.innerHTML = '<h1>Paused</h1><p>Tap Resume to carry on.</p>';
  const btn = document.createElement('div');
  btn.className = 'btn green';
  btn.textContent = 'Resume';
  bindTap(btn, () => {
    if (resumeHandler) resumeHandler();
  });
  card.appendChild(btn);
  el.appendChild(card);
  document.getElementById('screens').appendChild(el);
}

export function showPauseScreen(onResume) {
  if (!el) build();
  resumeHandler = onResume;
  el.classList.remove('hidden');
  card.classList.remove('pop-in');
  void card.offsetWidth; // restart the pop-in animation
  card.classList.add('pop-in');
}

export function hidePauseScreen() {
  if (el) el.classList.add('hidden');
}

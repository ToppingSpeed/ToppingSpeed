// Topping Speed: window-too-narrow screen.
// Shown when Split View, Slide Over or Stage Manager makes the window narrower
// than CONFIG.UI.narrowWindowWidth. The game pauses until it's wide again.

let el = null;

function build() {
  el = document.createElement('div');
  el.className = 'screen system narrow hidden';
  el.setAttribute('role', 'alert');
  el.innerHTML =
    '<div class="narrow-icon"><div class="fill"></div></div>' +
    '<h1>Make Topping Speed full screen</h1>' +
    '<p>Close Split View or Slide Over, or make this window bigger in Stage Manager. The game is paused until then.</p>';
  document.body.appendChild(el);
}

export function showNarrowScreen(on) {
  if (!el) build();
  el.classList.toggle('hidden', !on);
}

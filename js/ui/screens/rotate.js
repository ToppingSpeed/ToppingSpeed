// Topping Speed: "Turn your iPad sideways" screen (screen 2).
// Shown whenever the iPad is held in portrait. Sits above everything else.

let el = null;

function build() {
  el = document.createElement('div');
  el.className = 'screen system rotate hidden';
  el.setAttribute('role', 'alert');
  el.innerHTML =
    '<div class="rotate-icon"><div class="slice"></div></div>' +
    '<h1>Turn your iPad sideways</h1>' +
    '<p>Topping Speed plays in landscape.</p>';
  document.body.appendChild(el);
}

export function showRotateScreen(on) {
  if (!el) build();
  el.classList.toggle('hidden', !on);
}

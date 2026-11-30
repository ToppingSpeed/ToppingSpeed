// Topping Speed: debug panel, opened and closed with a three-finger tap.
// Other modules add sections with rows (live values), buttons and toggles.
// It also collects errors, because an iPad has no console to read.

import { CONFIG } from '../config.js';
import { bindTap } from '../input/touch.js';

const D = CONFIG.DEBUG;

let panel = null;
let body = null;
let badge = null;
let open = false;
let lastRefresh = 0;

const rows = [];      // { el, get, last }
const toggles = [];   // { el, isOn, last }
const customs = [];   // update functions
const errors = [];
let errorsEl = null;

// ---------- Errors ----------

// Install as early as possible so start-up errors are caught too.
export function initErrorCapture(badgeEl) {
  badge = badgeEl;
  const boot = window.__tsBootErrors || [];
  for (let i = 0; i < boot.length; i++) logError(boot[i]);

  window.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t !== window && (t.src || t.href)) {
      logError('Could not load ' + String(t.src || t.href).split('/').slice(-2).join('/'));
    } else {
      logError((e.message || 'Error') + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
    }
  }, true);
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    logError('Promise: ' + (r && r.message ? r.message : r));
  });

  // console.error too (Three.js reports shader problems this way).
  const original = console.error.bind(console);
  console.error = (...args) => {
    logError(args.map((a) => (a && a.message ? a.message : String(a))).join(' '));
    original(...args);
  };
}

export function logError(message) {
  if (errors.length >= D.maxErrors) errors.shift();
  errors.push(String(message).slice(0, 400));
  if (badge) {
    badge.textContent = errors.length + (errors.length === 1 ? ' error' : ' errors') + ' · three-finger tap';
    badge.classList.remove('hidden');
  }
  if (errorsEl) renderErrors();
}

function renderErrors() {
  errorsEl.textContent = errors.length ? errors.join('\n\n') : 'None';
}

// ---------- Panel ----------

export function initDebugPanel(panelEl) {
  panel = panelEl;
  panel.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'debug-head';
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = 'Debug';
  const close = document.createElement('div');
  close.className = 'btn';
  close.textContent = 'Close';
  bindTap(close, closeDebug);
  head.appendChild(title);
  head.appendChild(close);

  body = document.createElement('div');
  body.className = 'debug-body scrollable';

  panel.appendChild(head);
  panel.appendChild(body);
}

// Adds a titled section. Returns a small builder.
export function addSection(titleText) {
  const sec = document.createElement('div');
  sec.className = 'debug-section';
  const h = document.createElement('h2');
  h.textContent = titleText;
  sec.appendChild(h);
  body.appendChild(sec);

  const api = {
    element: sec,

    // A label with a live value. get() returns a string.
    row(label, get) {
      const r = document.createElement('div');
      r.className = 'debug-row';
      const l = document.createElement('span');
      l.className = 'label';
      l.textContent = label;
      const v = document.createElement('span');
      v.className = 'value';
      r.appendChild(l);
      r.appendChild(v);
      sec.appendChild(r);
      rows.push({ el: v, get, last: null });
      return api;
    },

    // Buttons: [{ label, onTap, isOn? }]. With isOn, the button shows on/off.
    buttons(defs) {
      const wrap = document.createElement('div');
      wrap.className = 'debug-buttons';
      for (const def of defs) {
        const b = document.createElement('div');
        b.className = 'btn';
        b.textContent = typeof def.label === 'function' ? def.label() : def.label;
        bindTap(b, () => {
          def.onTap();
          if (typeof def.label === 'function') b.textContent = def.label();
          refresh(true);
        });
        wrap.appendChild(b);
        if (def.isOn) toggles.push({ el: b, isOn: def.isOn, last: null });
        if (typeof def.label === 'function') customs.push(() => {
          const t = def.label();
          if (b.textContent !== t) b.textContent = t;
        });
      }
      sec.appendChild(wrap);
      return api;
    },

    // Any element with its own update function.
    custom(el, update) {
      sec.appendChild(el);
      if (update) customs.push(update);
      return api;
    },

    // The error list.
    errorList() {
      errorsEl = document.createElement('pre');
      errorsEl.className = 'debug-errors';
      sec.appendChild(errorsEl);
      renderErrors();
      return api;
    },
  };
  return api;
}

export function isDebugOpen() {
  return open;
}

export function openDebug() {
  open = true;
  panel.classList.remove('hidden');
  panel.classList.remove('pop-in');
  void panel.offsetWidth; // restart the pop-in animation
  panel.classList.add('pop-in');
  refresh(true);
}

export function closeDebug() {
  open = false;
  panel.classList.add('hidden');
}

export function toggleDebug() {
  if (open) closeDebug();
  else openDebug();
}

// Called every frame; only touches the DOM while open, a few times a second.
export function tickDebug(now) {
  if (!open) return;
  if (now - lastRefresh < 1000 / D.panelRefreshHz) return;
  lastRefresh = now;
  refresh(false);
}

function refresh() {
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const v = r.get();
    if (v !== r.last) {
      r.el.textContent = v;
      r.last = v;
    }
  }
  for (let i = 0; i < toggles.length; i++) {
    const t = toggles[i];
    const on = !!t.isOn();
    if (on !== t.last) {
      t.el.classList.toggle('on', on);
      t.last = on;
    }
  }
  for (let i = 0; i < customs.length; i++) customs[i]();
}

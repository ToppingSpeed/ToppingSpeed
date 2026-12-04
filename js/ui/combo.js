// Topping Speed: the combo meter and move feed (left-middle of the HUD; right-middle
// when left-handed).
//   Combo meter: the combo word ("Saucy!"), the multiplier ("x2.4"), a draining timer
//   bar and the combo's points ticking up. Hidden when there's no combo.
//   Move feed: the last 3 moves, e.g. "+25 WALL KICK".
// DOM is only touched when a shown value changes.

import { CONFIG } from '../config.js';

const SC = CONFIG.SCORING;

let root = null;
let comboEl = null;
let wordEl = null;
let multEl = null;
let fillEl = null;
let pointsEl = null;
let feedEl = null;
const feedRows = [];
const shown = { on: null, word: null, mult: -1, fill: -1, points: -1, feed: '', level: -1 };
let ticking = 0;        // the points shown, ticking up to the real value
let lastFeedTime = -1;

export function initCombo(hudRoot) {
  root = document.createElement('div');
  root.id = 'combo-wrap';
  root.innerHTML =
    '<div id="combo" class="hidden">' +
      '<div class="cb-word"></div>' +
      '<div class="cb-line"><span class="cb-mult">x1.0</span><span class="cb-points">0</span></div>' +
      '<div class="cb-bar"><div class="fill"></div></div>' +
    '</div>' +
    '<div id="move-feed"></div>';
  hudRoot.appendChild(root);
  comboEl = root.querySelector('#combo');
  wordEl = root.querySelector('.cb-word');
  multEl = root.querySelector('.cb-mult');
  fillEl = root.querySelector('.cb-bar .fill');
  pointsEl = root.querySelector('.cb-points');
  feedEl = root.querySelector('#move-feed');
  for (let i = 0; i < SC.feedLength; i++) {
    const r = document.createElement('div');
    r.className = 'mf hidden';
    feedEl.appendChild(r);
    feedRows.push(r);
  }
}

// Called every rendered frame. scoring: the Scoring (js/game/scoring.js).
export function updateCombo(scoring, dt) {
  if (!root) return;
  const on = scoring.chain > 0;
  if (on !== shown.on) {
    comboEl.classList.toggle('hidden', !on);
    if (on) {
      comboEl.classList.remove('pop-in');
      void comboEl.offsetWidth;
      comboEl.classList.add('pop-in');
      ticking = 0;
    }
    shown.on = on;
  }
  if (on) {
    const word = scoring.word;
    if (word !== shown.word) {
      wordEl.textContent = word;
      wordEl.classList.toggle('hidden', word === '');
      if (word) {
        wordEl.classList.remove('word-in');
        void wordEl.offsetWidth;
        wordEl.classList.add('word-in');
      }
      shown.word = word;
    }
    const mult = scoring.mult;
    if (mult !== shown.mult) {
      multEl.textContent = 'x' + mult.toFixed(1);
      // Colour steps with the combo words.
      let level = 0;
      for (let i = 0; i < SC.combo.words.length; i++) if (mult >= SC.combo.words[i][0] - 1e-6) level = i + 1;
      if (level !== shown.level) {
        comboEl.dataset.level = String(level);
        shown.level = level;
      }
      shown.mult = mult;
    }
    const fill = Math.round((scoring.comboTimeLeft / scoring.window) * 200) / 200;
    if (fill !== shown.fill) {
      fillEl.style.transform = 'scaleX(' + fill + ')';
      shown.fill = fill;
    }
    // Points tick up quickly to the real value.
    const target = scoring.chainPoints;
    if (ticking < target) ticking = Math.min(target, ticking + Math.max(1, (target - ticking) * Math.min(1, dt * 12)));
    else ticking = target;
    const p = Math.round(ticking);
    if (p !== shown.points) {
      pointsEl.textContent = p.toLocaleString('en-GB');
      shown.points = p;
    }
  }

  // Move feed: newest at the top.
  const f = scoring.feed;
  const newest = f.length ? f[f.length - 1].time : -1;
  const key = f.length + ':' + newest;
  if (key !== shown.feed) {
    for (let i = 0; i < feedRows.length; i++) {
      const m = f[f.length - 1 - i];
      const row = feedRows[i];
      if (!m) {
        row.className = 'mf hidden';
        continue;
      }
      row.textContent = '+' + m.points + ' ' + m.label;
      row.className = 'mf' + (i === 0 && newest !== lastFeedTime ? ' fresh' : '');
    }
    lastFeedTime = newest;
    shown.feed = key;
  }
}

// Topping Speed: live player settings.
// Starts from CONFIG.SETTINGS_DEFAULTS. Phase 8 adds the Settings screen and saves
// these with save.js; for now the debug panel changes them.

import { CONFIG } from './config.js';

export const settings = { ...CONFIG.SETTINGS_DEFAULTS };

const listeners = [];

export function setSetting(key, value) {
  if (!(key in settings) || settings[key] === value) return;
  settings[key] = value;
  for (let i = 0; i < listeners.length; i++) listeners[i](key, value);
}

// fn(key, value) runs after any setting changes.
export function onSettingsChange(fn) {
  listeners.push(fn);
}

# Changelog

Each build phase from SPEC.md adds an entry here, so a new chat knows what's done.

## Phase 0: Project setup

**Status:** built. Test it on an iPad against the Phase 0 "Done when" list.

### What works

- `index.html` with the iPad viewport (`viewport-fit=cover`, `user-scalable=no`), Apple Home Screen web-app tags, theme colour and icons.
- `manifest.json` with `"display": "fullscreen"`, landscape orientation and 180 px / 512 px placeholder icons.
- Three.js r187 saved in `/lib` (no CDN).
- `js/main.js`: boot, a fixed 60 Hz physics step with render interpolation, a 60 fps render cap (also on 120 Hz iPads), and the game-state machine (`boot`, `loading`, `playing`, `paused`).
- `js/config.js`: every tunable number for this phase.
- `js/input/touch.js`: floating joystick on the left 40% of the screen (80 px radius scaled by the UI scale, 10% dead zone, full speed past 85%), camera drag on the rest, every finger tracked by its touch ID, a three-finger tap gesture, and `bindTap()` for HTML buttons.
- Rotate-your-iPad screen (portrait) and the "Make Topping Speed full screen" screen (window narrower than 900 px). Both pause the game.
- Pauses on `visibilitychange` and `pagehide`, with a placeholder pause screen and Resume button.
- FPS counter (top-left) and a debug panel opened and closed with a three-finger tap. It shows frame rate, physics rate, game state, joystick direction, every tracked finger, screen and safe-area values, wake lock and audio state, and any errors.
- Browser gestures blocked: double-tap zoom, pinch zoom, scrolling, pull-to-refresh, text selection and long-press menus.
- UI scales from the window's shorter side (1.0 on a 10.2" iPad, 1.03 on 11", 1.26 on 13").
- Audio unlocks on the first tap and suspends while the app is hidden. Screen Wake Lock is requested on the first tap.
- Test scene: sunset sky dome (#FF9F68 to #6A4C93) with a low western sun, hemisphere light, distance fog, an anti-aliased ground grid, and a spinning toon-shaded test cube with an outline. The joystick slides the cube and dragging on the right orbits the camera.

### Files added beyond the SPEC.md file list

| File | Why |
| --- | --- |
| `lib/three.core.js` | Since r171, `three.module.js` imports this file, so both must sit in `/lib`. |
| `lib/three-LICENSE.txt` | Three.js MIT licence. |
| `fonts/` | Fredoka (SIL Open Font Licence), bundled as SPEC.md asks. |
| `js/platform.js` | iPad glue: orientation, narrow window, UI scale, safe areas, gesture blocking, visibility, wake lock. |
| `js/ui/fps.js` | FPS counter and frame stats. |
| `js/ui/debug.js` | Debug panel and on-screen error capture. Later phases add sections with `addSection()`. |
| `js/ui/screens/rotate.js`, `narrow.js` | The two system screens. |
| `js/world/sky.js` | Sky dome, sun, hemisphere light and fog. Phase 7a animates it over the shift. |
| `js/world/testScene.js` | Phase 0 test scene. Delete it when Phase 1 adds the Parkour Playground. |
| `.nojekyll` | Tells GitHub Pages to serve files as they are. |

Every other file in the SPEC.md list exists as an empty module, marked with the phase that builds it.

### Notes for later phases

- `js/ui/screens/pause.js` is a placeholder; Phase 8 replaces it with the full pause menu.
- `js/audio/sfx.js` only holds the audio unlock and a test beep; Phase 9 adds the sounds.
- Phase 1 hit-tests the button cluster in `touch.js` `onStart()` before the joystick and camera zones.
- `window.ToppingSpeed` exposes the config, state, input and Three.js objects for Safari's Web Inspector.

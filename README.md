# Topping Speed

A fast third-person parkour pizza-delivery game for iPad, built with plain JavaScript modules and Three.js. No build step: it runs straight from GitHub Pages.

The game is built in phases from SPEC.md. See `CHANGELOG.md` for what's done so far.

## Play on an iPad

1. Push to the `main` branch and turn on GitHub Pages: Settings > Pages > Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
2. Open the github.io link in Safari on the iPad.
3. Tap Share > Add to Home Screen, then always play from the Home Screen icon. It runs full screen and keeps your save safe.
4. The game asks GitHub for the newest files every time it starts (`sw.js`), so a normal reload picks up updates. If it still shows an old version or won't start, close Safari completely (swipe it away) and open the link again. Adding `?nosw` to the link turns this off for one load.

## Run it on a computer

ES modules don't load from `file://`, so serve the folder:

```
python3 -m http.server 8000
```

Then open `http://localhost:8000`. The game only takes touch input. To try it on a computer, turn on touch emulation in the browser's developer tools (an iPad in landscape).

## Debugging on an iPad

- Tap with three fingers at once to open or close the debug panel. It has:
  - **Map:** switch between Crust City (the default) and the Parkour Playground. Adding `?map=playground` to the link also starts in the playground.
  - **Delivery doors:** the target door, Previous / Next / Random / Nearest, Go to door, and a button for every one of the 45 doors.
  - **Teleport:** every district, landmark and test station.
  - **Live stats and options:** player and pizza stats, pizza tools (New pizza, Remove pizza, Heat −25, Condition −25) and control options.
- The bar at the top shows the player's state, speed and sprint level while testing movement (turn it off in the debug panel).
- Errors show as a red badge under the FPS counter and are listed at the bottom of the debug panel.
- For the full console, connect the iPad to a Mac and use Safari > Develop.

## Anim Lab

Open `tools/animlab.html` from the same place as the game (for example `http://localhost:8000/tools/animlab.html`). It plays every move, pose and character slowly from any angle, with the treadmill, onion skin, motion trails, a 40 px silhouette preview, a pose editor (Copy as JS) and automatic checks. It also opens straight on one move with `?move=` (for example `?move=ladder`). Test animation changes there first, at 0.25x. The rules and numbers are in `docs/ANIMATION_GUIDE.md`.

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
  - **Shift:** the clock, strikes, order, last result (with every part of the score), cash, rating and combo. Buttons start a new run, make a Standard, Rush or Hot and Fresh order, deliver it now, drop or fail it, add a strike, ruin the pizza, move the clock on (+1 min, to 6:54, or to 7:00), and take you to the order's door.
  - **All doors:** a button for every one of the 45 doors: an order there, a pizza, and a trip to it.
  - **Thieves and police:** the nav grid, thieves, police heat and street life. Buttons spawn a Snatcher, Sprinter, Rooftop Rat or Bike Bandit near you (they only come for you while you hold a pizza), clear thieves, turn thief spawning or pedestrians off, add 100 heat (one police star) and clear it.
  - **Teleport:** every district, landmark and test station.
  - **Live stats and options:** player and pizza stats, pizza tools (New pizza, Remove pizza, Heat −25, Condition −25) and control options.
- **Info bar** (debug panel, Controls): a bar under the order card with the player's state, speed and sprint level, for testing movement. It's off by default.
- Errors show as a red badge under the FPS counter and are listed at the bottom of the debug panel.
- For the full console, connect the iPad to a Mac and use Safari > Develop. `ToppingSpeed.thieves`, `.police`, `.peds` and `.debugThief('snatcher')` are there for testing the AI.

## Anim Lab

Open `tools/animlab.html` from the same place as the game (for example `http://localhost:8000/tools/animlab.html`). It plays every move, pose and character slowly from any angle, with the treadmill, onion skin, motion trails, a 40 px silhouette preview, a pose editor (Copy as JS) and automatic checks. It also opens straight on one move with `?move=` (for example `?move=ladder`). Test animation changes there first, at 0.25x. The rules and numbers are in `docs/ANIMATION_GUIDE.md`.

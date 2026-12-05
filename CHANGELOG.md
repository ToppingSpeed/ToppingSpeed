# Changelog

Each build phase from SPEC.md adds an entry here, so a new chat knows what's done.

## Phase 5: Thieves and police

**Status:** built. Test it on an iPad against the Phase 5 "Done when" list.

### What works

- **Navigation grid** (`js/ai/navgrid.js`): built from the collision world when a map loads (about 0.13 s for Crust City).
  - **Cells:** 1 m, each with up to 6 walkable layers (street, dumpster lids, fire-escape platforms, roofs). About 390,000 nodes in the city.
  - **Links:** walking, steps, vaults, mantles, drops, 226 climbs (every ladder, drainpipe and fire-escape ladder) and about 4,100 rooftop gap jumps. Fences and railings block the edges they cross.
  - **Movement classes:** street (Snatcher, Sprinter, cops, pedestrians), climber (Rooftop Rat: mantles, climbs and gap jumps) and bike (Bike Bandit: no vaults, small drops only, prefers the road).
  - **A\*** with typed arrays and a bounded search. At most one search per physics step, and nothing allocates. If the goal can't be reached, it goes to the closest node it found.
- **NPC bodies** (`js/ai/npcview.js`, `js/anim/skin.js`, `js/ai/agent.js`):
  - **Rigid skinning:** every character's parts are baked into one skinned mesh and one outline (2 draw calls instead of about 40). Cast members are pooled and built while the map loads, so nothing is built mid-chase.
  - **Animation level of detail:** under 15 m every frame, to 40 m at 30 Hz, to 80 m at 10 Hz with no outline, hidden past 80 m.
  - **Movement:** kinematic agents that follow paths, play every traversal (vault, mantle, climb, drop, gap jump) and keep apart from each other.
- **Thieves** (`js/ai/thief.js`):
  - **Spawning:** every 20 to 40 s while you carry a pizza, 40 to 70 m away and out of view, from a marked alley door, a manhole, or (Rooftop Rats) a roof hatch. Max active = 1 + shift ÷ 2 (rounded down), up to 5. They give up after 15 s more than 60 m away.
  - **The snatch rule:** a thief within 1.2 m lunges (0.25 s, telegraphed) only if you're under 8 m/s, stumbling or within 0.3 s of landing. Faster than that and it misses.
  - **Tug-of-war:** you're held for 0.4 s with "SHAKE FREE!" and a filling ring. Two taps of Jump or Dash (taps during the lunge count) shake them off: the thief is stunned 1 s, the pizza loses 15 condition, and you get +30 style.
  - **Stolen:** "PIZZA STOLEN!", the combo breaks, and the thief runs for the nearest hideout at least 30 m away (a marked alley door or a manhole). "CATCH THE THIEF! 0:20" counts down, and the compass and minimap point at them.
  - **Getting it back:** a dash tackle or a stomp stuns them for 2 s (60 ms hit-stop) and the box drops. Grab it for "RECOVERED!" (+40 style). A dropped box you leave flies back to you by itself after 12 s.
  - **Escapes:** a thief reaching a hideout (or the timer running out) loses the pizza, with a strike ("THIEF GOT AWAY!").
  - **Stuns:** thrown pizza 1.5 s, tackle 2 s, stomp 2 s (you bounce off their head). Stunned thieves sit dazed with spinning stars, then run off and vanish out of view. Stun +50 style, stomp +60.
  - **Types:** Snatcher (10 m/s), Sprinter (2 s bursts at 14 m/s, then 3 s at 8), Rooftop Rat (11 m/s, climbs and jumps roof gaps, from shift 2) and Bike Bandit (16 m/s on a BMX, from shift 3).
  - **A thief touching a loose box** (hovering after a throw, or on the ground) steals it too.
- **Police** (`js/ai/police.js`):
  - **Heat:** 0 to 300 (100 a star). Chaos adds it: knocking over a pedestrian +15, a tackle a cop sees +20, smashing a breakable +5, trespassing on the construction site +2 a second (when Phase 7a builds it). After 10 s with no chaos and no cop seeing you, it drains at 5 a second.
  - **1 star:** a foot cop (11 m/s) who blows the whistle when they spot you.
  - **2 stars:** two foot cops, and a patrol car that drives in along the roads and parks across a junction ahead of you.
  - **3 stars:** a taser cop as well (a 0.6 s wind-up, then a bolt you can dodge by dashing; a hit slows you to half speed for 2 s and costs 10 condition), a drone with a searchlight that keeps seeing you, and a roadblock (a car and 2 barriers) on a junction further ahead.
  - **Busted:** a cop touching you for 1 s while you're under 6 m/s. "BUSTED!", the pizza is confiscated, a strike (it fails the order if that was its pizza), heat back to 0, and you're back at HQ.
  - **Losing them:** hide in a hide spot (phone booth, dumpster or hedge) for 3 s unseen, or stay out of every cop's (and the drone's) sight for 12 s. "Heat lost" shows as a toast. Hide while a cop is watching and they pull you out.
  - **Sight:** cops see you within 45 m with a clear line (rays through the collision world, 10 times a second each).
- **Hiding:** near a hide spot the Interact button shows as HIDE, with "HIDE: PHONE BOOTH" above the pizza status. Tap it (or Jump) to come out again.
- **Pedestrians** (`js/ai/pedestrians.js`): 16 people with their own looks stroll the pavements around you (appearing 22 to 70 m away out of view). Run into one at 10 m/s or more and they fly head over heels (+20 style, +15 heat), lie dazed, then get up and run off. Slower, they just panic.
- **Breakables** (`js/world/breakables.js`): crates and trash cans in the alleys, fruit stands and trash cans outside shops, trash cans in front gardens, and cones. Run, dash, slide or roll into one at 6 m/s or more, or hit it with the pizza, and it smashes into debris (+5 style, +5 heat). They come back after 60 s. One InstancedMesh per kind.
- **New city bits:** marked alley back doors and manholes (hideouts), roof hatches on stair huts, front-garden hedges (hide spots), and the road junctions (where cars park).
- **HUD** (`js/ui/threat.js`, `js/ui/hud.js`):
  - **Threat arrows** at the screen edge for thieves within 50 m you can't see (yellow for the one with your pizza), and a red pulsing edge while one is within 10 m.
  - **"!"** over every thief's head within 60 m.
  - **Heat badges** under the pizza rating, filling as heat builds and flashing while it rises.
  - **Minimap dots:** thieves red, cops blue.
  - **Pizza status:** a red STOLEN tag and "A thief has it: catch them!" while a thief has it.
  - **Big texts:** "PIZZA STOLEN!", "RECOVERED!" and "BUSTED!".
- **The courier:** flinches while tugged, does the Busted pose, and shows a shocked face when the pizza's taken.
- **Shift stats:** thieves stomped.
- **Debug panel, "Thieves and police":** live rows (nav grid, thieves, police, street life) and buttons to spawn each thief type near you, clear thieves, turn spawning off, Heat +100, Clear heat and turn pedestrians off.

### Tested (scripted, in a headless browser)

- **Thieves:** a Snatcher chased a slow courier, lunged, held them and stole the pizza; it ran for a hideout with the timer counting. Two taps shook one off (−15 condition). A dash tackle and a stomp each stunned the carrier and dropped the box, and picking it up gave "RECOVERED!". All four types spawned and moved (the Rat over roofs, the Bandit on the road).
- **Police:** at 1 star a cop arrived, whistled and busted a courier standing still: pizza gone, heat 0, back at HQ. Hiding in the phone booth lost them after 3 s. At 3 stars the taser cop fired and hit, the drone flew and the roadblock went down. The patrol car drove in, turned and parked across a junction.
- **Chaos:** knocking over a pedestrian added 15 heat.
- **Cost:** the AI step took about 0.09 ms with 4 thieves, cops and 16 pedestrians. No console errors. The frame rate still needs checking on an iPad.

### Choices that fill gaps in, or differ from, SPEC.md

- **A snatch is a short lunge** (0.25 s) before the tug, so you can see it coming. Taps during the lunge count towards shaking free.
- **Shake free = 2 taps** in the 0.4 s tug.
- **A thief reaching a hideout gives a strike** only while an order is active (as SPEC.md says). Without an order it just takes the pizza.
- **A thief escaping also ends the order** (`shift.fail('stolen')`): there's no pizza left to deliver.
- **The 20 s chase** ends the same way as reaching the hideout.
- **Being Busted** during a shift always gives a strike. If you had the order's pizza, the order fails too (one strike, not two).
- **Dropped boxes** fly back to you after 12 s if you don't grab them, so a box can't be lost in an alley for good.
- **Cops only see you through clear lines**, and the 12 s "break line of sight" timer needs every cop and the drone to have lost you.
- **"Being hit by a car" (+10)** is in the config but waits for Phase 7b's traffic.
- **Pedestrians live in `js/ai/pedestrians.js`** for now. Phase 7b's `traffic.js` can take them over or build on them.
- **Breakables are pizza targets too,** so a thrown pizza smashes them (no Ding).
- **The Parkour Playground has no thieves, cops or pedestrians** (it has no nav grid). They're in Crust City only.

### Hooks added to earlier files

| File | Hook |
| --- | --- |
| `js/player/player.js` | New states `HELD` (tug-of-war, Busted) and `HIDE`. `hold()`, `release()`, `enterHide(spot)`, `exitHide()`, `tase(seconds, mul)`, `stompBounce()` and `lastLandTime`. Events `HIDE`, `UNHIDE`, `TASED` and `STOMP`. |
| `js/player/rig.js` | The courier is hidden while in a hide spot. |
| `js/pizza/pizza.js` | New state `STOLEN`. `steal()`, `dropAt(x, y, z)` and `lose(why)`, with events `STOLEN`, `DROPPED`, `RECOVERED` and `LOST`. Broken targets are skipped. |
| `js/world/collision.js` | `removeCollider()` and `restoreCollider()` for things that come and go (the patrol car, roadblocks, breakables). |
| `js/world/citykit.js` | `breakable()`, `manhole()`, `markedDoor()`, `roofHatch()`, `hedge()`, `placeManholes()` and `intersections()`. |
| `js/world/city.js` | The map now has `hideouts`, `spawnPoints`, `breakableSpecs`, `intersections`, `roads` and `navBounds`. |
| `js/world/districts/*.js` | Marked doors, roof hatches, hedges and breakables. |
| `js/anim/poses.js` | `sitDazed` (a stunned thief). |
| `js/game/scoring.js` | Move names for shake free, recovered, bump and smash. |
| `js/ui/hud.js` | Sets up `threat.js`, and the STOLEN tag. |
| `js/main.js` | Builds the nav grid, thieves, police, pedestrians and breakables per map, and runs them each step (with hit-stop). The HIDE button, the courier's tug and Busted poses, minimap dots, the debug section, and `ToppingSpeed.thieves`, `.police`, `.peds`, `.navGrid` and `.debugThief(type)` for the Web Inspector. |
| `js/config.js` | `NAVGRID`, `NPC`, `THIEVES`, `POLICE`, `PEDESTRIANS` and `BREAKABLES`, style for the new moves, and HUD threat settings. |
| `css/style.css` | The threat HUD, the heat badges, the hide prompt and the STOLEN tag. |

### Files added beyond the SPEC.md file list

| File | Why |
| --- | --- |
| `js/ai/navgrid.js` | The navigation grid and A*. |
| `js/ai/agent.js` | Kinematic movement along paths. |
| `js/ai/npcview.js` | Baked NPC bodies, the pool and animation level of detail. |
| `js/ai/sight.js` | What the camera and the cops can see. |
| `js/ai/pedestrians.js` | Simple pedestrians (see above). |
| `js/anim/skin.js` | Rigid skinning. |
| `js/world/breakables.js` | Crates, trash cans, fruit stands and cones. |
| `js/ui/threat.js` | The threat HUD and heat badges. |

### Notes for later phases

- **Bosses** (not built yet) can reuse `Thieves`' agents, nav classes and stuns.
- **Phase 6:** tools that stun (or slow) thieves can call `thieves.stun(t, seconds, how)`. Perks that change heat can scale `police.chaos()`.
- **Phase 7a:** the construction site's trespass heat turns on when its district has `built: true`. New districts need marked doors, manholes and hide spots, and the nav grid covers `map.navBounds`.
- **Phase 7b:** traffic cars should call `police.chaos(CONFIG.POLICE.chaos.carHit)` when they hit you, and `scoring.addMove('nearMiss', ...)` for near misses. The patrol car could join the traffic.
- **Phase 9:** sounds for the snatch rip, thief laugh, whistle, siren, taser, heat-star alarm and pedestrian yelp. The events are in `TEVENT`, `POEVENT` and `PEDEVENT`.

## Phase 4: The delivery loop

**Status:** built. Test it on an iPad against the Phase 4 "Done when" list.

### What works

- **Shifts** (`js/game/shift.js`): the pizza hour, 6:00 to 7:00 PM, lasts 8 real minutes (1 in-game minute = 8 s).
  - **The clock** runs in the fixed 60 Hz step, so pausing stops it. It turns red in the last 5 in-game minutes, and "5 MINUTES LEFT!" shows at 6:55.
  - **The order flow:** the first order comes 2.5 s into the shift. Grab a pizza from a pad, deliver it, watch the results, and the next order comes 3 s after they go.
  - **Strikes:** 3 per shift, shown as pizza slices that crack and grey out from the right. You get one when an order runs out of time ("ORDER CANCELLED!"), when a Hot and Fresh pizza arrives under 70 heat ("TOO COLD!"), or when the pizza's heat or condition hits 0. The next order comes 3 s after a failed one.
  - **3 strikes:** a 1.4 s beat (so you see the third slice crack), then FIRED. You keep 75% of the run's cash.
  - **7:00 PM:** SHIFT COMPLETE. An order still going is dropped with no strike.
  - **Clock Out:** banks 100% of the run's cash and takes you back to HQ.
  - **Overtime:** the next shift starts at once, where you stand and with the pizza you carry. Shift number +1, pay x1.25 per shift (x1.25, x1.56, x1.95 ...).
  - **Banked cash** is kept for the session (`shift.bank`). Phase 8 saves it.
- **Orders** (`js/game/orders.js`): Standard, Rush and Hot and Fresh.
  - **Rush:** par x0.7, pay x1.5.
  - **Hot and Fresh:** heat must be 70+ on arrival, pay x1.5.
  - **Mix:** 34% special orders in shift 1, +8% a shift, up to 70%.
  - **Doors:** any of the 45, but not one of the last 8, and at least 35 m from where the pizza starts.
  - **Par time:** the route (you to the nearest pad to the door, or you to the door if you hold a pizza) x 1.2, ÷ 11 m/s, + 10 s. Max time = par x 2.2.
  - **Tags:** RUSH, HOT AND FRESH and WINDOW.
- **Scoring** (`js/game/scoring.js`):
  - **Delivery score (0 to 110):**
    - Speed, up to 60: full at 0.6 x par or under, falling to 0 at max time.
    - Condition, up to 20: condition ÷ 5.
    - Heat, up to 10: heat ÷ 10.
    - Style, up to 20: the delivery's style points ÷ 100.
  - **Ranks:** D (Doughy) to SSS (SSScrumptious) at the spec's scores, with pay x1.0 to x3.0.
  - **Pay:** ($25 + route metres x $0.08) x rank x order type x overtime, x0.8 when the pizza rating is under 2.5. Tip = customer stars x $5. Grandma Rosa doubles it for S or better.
  - **Customer stars (1 to 5):** (heat + condition) ÷ 40, rounded.
  - **Pizza rating:** the average of the last 10 customers' stars, shown as 5 part-filled stars. It starts at 3.
  - **Combo and style:** every move in the spec's style table that exists so far scores.
    - Moves: dash, slide (+1 per 0.1 s), double jump, vault, mantle, wall kick (x1.5 per chained kick), roll, big roll after a 15 m+ fall, rooftop gap over 8 m, Pizza Step and the delivery throw.
    - A move within 2.5 s of the last adds +0.1 to the multiplier (x1 to x5). Points = style x multiplier.
    - The combo drops after 2.5 s with no move (it stays up while you slide), a hard landing or a splat.
    - Words: x1.5 "Nice!", x2 "Saucy!", x3 "Spicy!", x4 "Extra Cheese!", x5 "PIZZAZZ!".
    - Style earned since the order arrived counts towards the delivery.
- **Customers:**
  - **The cast:** the 10 named regulars from SPEC.md, each with lines for the order, waiting, great, good, meh and bad deliveries, and failing.
  - **Who orders:** today's doors have Grandma Rosa, Cat Lady Margo and Gamer Kid. Every other door has a local with a seeded name and look (the same person every time) and lines picked from a list.
  - **At the door** (`js/world/customer.js`): they wait in the doorway, or lean out of an upstairs window. They watch you come, wave when you're within 20 m with the pizza, then react:
    - A or better: claps and hops.
    - B or C: waves.
    - D, or a failed order: arms crossed and a head shake.
  - **Speech bubble** (`js/ui/speech.js`): pinned over their head while you're within 45 m ("Is that my pizza?"). After a failed order it shows their line. After a delivery, the results panel's bubble has their line.
- **The courier reacts** to the rank if you're stood still: a backflip for SSS, a fist pump for S and SS, a thumbs up for A and B, a shrug for C and D. Moving cancels it.
- **HUD** (`js/ui/shiftHud.js`, `js/ui/combo.js`, `js/ui/hud.js`): every element in the HUD table except tool slots, police heat and the thief ones (threat arrows, snatch prompt, Hide prompt).
  - **Top-left:** the shift clock with a thin 6-to-7 bar, the strike slices and "SHIFT 2", above the minimap.
  - **Order card** (under the compass): customer, address, district, tag pills, the time left and a timer bar (green to par, yellow to 1.6x par, red to max, flashing red near the end), and "GRAB THE PIZZA" or "DELIVER".
  - **Top-right:** cash ("$1,240", with "+$85" flying into it and counting up) and the pizza rating stars.
  - **Left-middle:** the combo meter (word, multiplier, draining bar, ticking points; hidden at no combo) and the move feed (the last 3 moves, "+25 WALL KICK").
  - **Bottom-centre:** the ability pips above the pizza status (double jump, air dash, throw ready) and the speed in km/h beside it, on the joystick side.
  - **Speed lines** over the screen from 12 m/s, full at 16 m/s.
  - **Toasts** (right edge): strikes and overtime pay.
  - **Left-handed:** everything that sits by a corner mirrors.
- **Screens:**
  - **New order** (`js/ui/screens/newOrder.js`): a phone slides in from the right with a buzz, shows the order for 3 s (customer, their message, address, tags, distance, par, rough pay), then shrinks into the order card. It never takes touches.
  - **Delivery result** (`js/ui/screens/deliveryResult.js`): the rank letter stamps down with a shake (SSS shimmers gold). Then a panel counts up time vs par, style, condition, heat, stars, pay and tip to the total, with the customer's bubble under it. "+$98" flies into the cash, and it goes after 2.5 s. Play carries on underneath.
  - **Shift Complete** (placeholder, `js/ui/screens/shiftComplete.js`): the shift's stats and big Overtime and Clock Out buttons. The courier strikes the victory pose.
  - **FIRED** (placeholder, `js/ui/screens/fired.js`): everything goes dark but a spotlight on the slumped courier. "FIRED!" slams on with a line from the boss, a stats strip shows, and a big Try Again starts a new run.
  - **Shift intro** (placeholder, `js/ui/screens/shiftIntro.js`): the game now opens on it, with the rules, what you've banked and Start Shift. After clocking out it says what you banked.
- **Waypoint:** with no pizza it points at the nearest pad (white). With a pizza and an order, it points at the door, with the beam and the minimap diamond in the order type's colour (yellow Standard, red Rush, orange Hot and Fresh).
- **Debug panel:**
  - **Shift:** the clock, phase, strikes, order, last result (every part of the score), cash, banked, rating and combo.
  - **Buttons:** Start new run, Order: Standard / Rush / Hot and Fresh, Deliver now, Drop order, Fail order, Strike, Ruin pizza, Clock +1 min, Clock to 6:54, End shift, Go to door, Go 38 m back and Nearest door.
  - **All doors:** tap one for an order there, a pizza and a trip to it.

### Tested (scripted, in a headless browser, at 1080 × 810, 1194 × 834 and 1366 × 1024)

- **The whole loop:** Start Shift, the phone, the order card, the customer and bubble at the door, the delivery result, the cash counting up, failed orders, FIRED, Try Again, Shift Complete, Overtime (shift 2, pay x1.25) and Clock Out (banks 100%, back to the shift intro).
- **Faster deliveries get better ranks and more pay:** the same 728 m order (par 1:16) at 0.3, 0.8, 1.2, 1.6 and 2.0 x par (with no style) scored 90, 83, 68, 53 and 38: ranks S, A, B, C and D, paying $191, $158, $133, $117 and $108.
- **Strikes:** a late order, a cold Hot and Fresh and a ruined pizza each give one, and the third goes to FIRED with 75% of the cash banked.
- **Real time:** with a shortened clock, orders kept coming, deliveries and a late order ran through on their own, with left-handed mode on.
- **The Playground** has no shift (deliveries work as in Phase 2), and switching back to the city starts a new run. Pausing stops the clock.
- **No console errors.** As before, there's no GPU in the test browser, so the frame rate needs checking on an iPad.

### Choices that fill gaps in, or differ from, SPEC.md

- **The results don't stop play.** The panel takes no touches and the clock keeps going, so you can run for the pad while it counts up. Only Phase 6's card pick stops the clock (`shift.clockPaused`).
- **The door stays lit during the results** so its celebration shows, but it takes no second pizza. It goes dark when the results do.
- **Pads always give a pizza** when you have none, even before the order comes. A pizza you hold when an order is cancelled stays with you.
- **The par route** goes through the nearest pad unless you already hold a pizza. Straight lines x 1.2 stand in for real paths.
- **A failed order counts as 1 star** in the pizza rating.
- **SSS needs style:** a perfect, instant delivery with no style scores 90 (S). SS needs 200 style points and SSS 1,000, as the spec's table works out.
- **The game opens on a placeholder Shift intro** (screen 5), so there's a moment before the clock starts. Phase 8 puts the title and menus in front of it.
- **Cash and rating** sit left of the Pause button. Phase 10's Emote button will need them to move left when it shows.
- **No blur behind the end screens,** because the world keeps drawing behind them (the blur costs a lot on an iPad).
- **Speed lines** are two pre-drawn layers that flicker in turn, so only opacity changes.
- **The Throw pip** only shows while you have a pizza. Jump and Dash always show, greyed out while they're used up.

### Hooks added to earlier files

| File | Hook |
| --- | --- |
| `js/anim/animator.js` | Lab pose mode takes `osc: [{ joint, amp, hz }]` to wobble joints (clapping, head shakes). |
| `js/ui/hud.js` | `updateHud(pizza, player)` (the player adds the speed, pips and speed lines). It sets up `shiftHud.js` and `combo.js`. |
| `js/main.js` | New states `SHIFT_INTRO`, `SHIFT_COMPLETE` and `FIRED`. It creates `Scoring`, `PizzaRating`, `Shift` and `CustomerView`. The practice route is gone. New debug sections, and `ToppingSpeed.shift`, `.scoring`, `.rating`, `.debugOrder()` and `.deliverNow()` for the Web Inspector. |
| `js/config.js` | `SHIFT`, `ORDERS`, `SCORING`, `HUD` and `CUSTOMER`. `DEBUG.showInfoBar` is now off. |
| `css/style.css` | Everything above. The pop-ups and the pizza status note moved up for the pips, and the info bar moved under the order card. |

### Files added beyond the SPEC.md file list

| File | Why |
| --- | --- |
| `js/ui/shiftHud.js` | The clock, strikes, shift number, order card, cash, rating and toasts. |
| `js/ui/combo.js` | The combo meter and move feed. |
| `js/ui/speech.js` | The customer's speech bubble, pinned in the world. |
| `js/world/customer.js` | The customer at the order's door. |

### Notes for later phases

- **Phase 5:**
  - **Strikes:** a thief escaping and "Busted" call `shift.fail('stolen')` or `shift.fail('busted')` (add the words to the FAILED text in `main.js`).
  - **Combo:** getting grabbed calls `scoring.breakCombo('grabbed')`.
  - **Style:** `scoring.addMove('stun', CONFIG.SCORING.style.stun)`, `'stomp'` and `'nearMiss'` (cars) are ready.
  - **HUD:** police heat goes under the rating in `#hud-tr`. Threat arrows and the snatch prompt go in `#hud`. The run stats have `thievesStomped`.
  - **Difficulty:** `shift.shiftNum` drives the thief numbers.
- **Phase 6:**
  - **Card pick:** it goes where `shift.update()` moves from `result` to `waiting` (see the comment), with `shift.clockPaused = true` while it shows.
  - **Card rarity:** use `shift.result.rank`.
  - **Perks:** Combo Keeper sets `scoring.windowBonus = 1`. Golden Crust passes 1 as `rankFor(score, steps)`'s `steps`. Extra strikes raise `shift.maxStrikes` (the slices redraw).
  - **Tool slots** go above the touch buttons. The HUD already leaves that space.
- **Phase 7a:**
  - **New order types:** Fragile (Margo), Rooftop Party (Max), Big Order (the Twins), VIP (Mayor Cheddar, with a rating of 4.5+ making them twice as common: `CONFIG.SCORING.ratingVipAt`), Mystery and Moving Target. Add each to `CONFIG.ORDERS.types` and `specialWeights`.
  - **Customers:** Dee should usually be Rush and Kai Hot and Fresh.
  - **Doors:** new districts' doors need their `customers` lists.
- **Phase 8:**
  - **Saving:** save `shift.bank` and the rating's `history`.
  - **Screens:** the real Shift intro, Shift Complete and FIRED ("Hold JUMP to try again" and a Menu button) replace the placeholders. Pause gets Restart Shift and Quit.
- **Phase 9:** sounds for the phone buzz, rank stamps, cash register, strike buzzer, combo ticks, combo-lost thunk, fired sting and shift-complete fanfare. SSS confetti and slow motion go on the stamp, whose shake is CSS for now.
- **Phase 11:** near-miss messages can use `result.toNext` and `result.nextRank` ("SSS was 0.8 s away!").

## Fix: rooftop flow, building variety and wall running

Playtest feedback:
- Running off a building either got you stuck on the lip or teleported you to the ground.
- It was far too easy to lose momentum.
- Downtown needed to be a dense city you can hop across, with lots of different buildings.
- Add wall running.

### Momentum (`js/player/player.js`, numbers in `CONFIG.PLAYER`)

- **No more teleport off roofs:**
  - **The bug:** vaulting a parapet aimed the landing at "the ground just past the obstacle". At a roof edge that's the street 15 m down, and the vault dragged you there in 0.15 s.
  - **The fix:** a vault with a drop behind it (`vault.dropAbove`) now hops you over the top and lets you fly on at full speed, with a little lift (`edgeHop`). It also gives you coyote time, so you can jump straight off.
- **No more sticking on roof lips:**
  - **Parapets:** at 0.5 m they were just over the 0.45 m step-up, so anything but a head-on run at speed stopped you dead. Every roof lip is now 0.35-0.38 m (`CITY.parapetMax`), so you run straight over it and off the edge.
- **Landings keep your speed when you're moving** (6 m/s or more across the ground, `roll.autoMinSpeed`):
  - **Small drops:** up to 20 m/s down (about a 5 m drop after a jump) you just land and keep running (`roll.movingNeededAbove`).
  - **Bigger drops:** up to 29 m/s (about 14 m) you roll by yourself and keep 90% of your speed (`autoMaxImpact`, `autoKeepSpeed`). Only a splat (over 30 m/s) stops you now.
  - **Timed rolls:** tap Slide for a timed roll and you keep 100% (was 80%).
  - **The Slide ring:** it only flashes when a timed roll would actually save you.
- **The sprint builds faster:** it starts after 0.5 s and reaches 15 m/s 1.2 s later (was 1.2 s and 2 s). Time in the air with the stick pushed counts too, so you're at full speed after a couple of rooftops.

### Wall run (new)

- **How:** jump along a wall at 6 m/s or more, within 45° of it, and you run along it. It keeps your speed, with 20% gravity, for up to 1.2 s (SPEC.md's numbers). You're pulled in to the wall from up to 1.25 m away.
- **Jump:** springs you off the wall (7 m/s out, 10 m/s up) keeping all your speed along it, with your double jump and air dash back.
- **Leaving:**
  - **Let go:** pull the stick away or tap Slide.
  - **Dash:** Dash takes you straight off into an air dash.
  - **The wall ends:** you fly on.
  - **Something ahead:** the run stops.
- **One run per wall per airtime.** In an alley you can zig-zag up: wall run, jump to the opposite wall, wall run again.
- **SPEC.md** lists the wall run as an unlockable. It's on for everyone for now (`CONFIG.PLAYER.wallRun.enabled`, `player.canWallRun`), so Phase 6 can make it a card or upgrade.
- **Animation** (`js/anim/animator.js`): a `wallRun` mode. It's the run cycle with the whole body tilted 34° away from the wall, so the feet press on it, and the arm on the wall side reaching out. The pizza rides on the right palm. Jumping off snaps into the take-off pose.
- **Anim Lab:** a new move, "Wall run (wall on the left), jump off".
- **New events:** `PEVENT.WALL_RUN` (value: +1 for a wall on your left, -1 for your right), `WALL_RUN_JUMP` and `WALL_RUN_END`.

### Downtown: six building styles and rooftop routes (`js/world/districts/downtown.js`)

- **Heights by block:** each block has its own typical height (11-20 m), and its buildings sit within a few metres of it. Neighbours step up by a jump and a mantle instead of towering over each other.
- **Styles:**
  - **Tenement:** brick, 4-6 storeys, cornices, belt courses and corner strips. Fire escapes, and columns of balconies up the front (footholds).
  - **Terrace:** a row of 2-4 narrow units in brick or paint, each 0.8-3.4 m taller or shorter than the last. A staircase of rooftops.
  - **Stepped:** a low podium with a roof garden and a tower on one corner. A ladder goes from the terrace up the tower.
  - **Warehouse:** metal or brick, with roller shutters, loading docks and high strip windows. The roof is either a sawtooth (ramps to run up and launch from, with glazed faces) or a shed roof (one big ramp rising towards a street).
  - **Office:** concrete with ribbon windows and a glass entrance under a canopy. On the roof: a billboard on legs with a catwalk, a roof garden, or a helipad, sometimes with an aerial.
  - **Corner shop:** low (6-9 m), with a pitched or flat roof and an awning. The easy way up: awning, double jump, roof.
- **Rooftop routes:**
  - **Planks:** wooden planks cross alleys between roofs within about a metre of each other's height.
  - **Catwalks:** steel catwalks with rails cross streets between blocks, sloping when the roofs differ (by up to 3.2 m). About three in five pairs of facing blocks get one.
  - **Ends kept clear:** no roof props near the ends of planks and catwalks, or where ladders and drainpipes top out.
- **More roof clutter, all of it parkour-friendly:**
  - **Low things you step onto:** skylights and roof-garden planters.
  - **Billboards:** eight made-up ads, all in one atlas (`objects.js` `makeBillboards`), with a catwalk to stand on and a board to wall-run.
  - **Visual only:** aerials and satellite dishes.
- **No drainpipes** on ramp roofs (warehouses, pitched shops), or where a podium's tower stands above.

### Neighbourhoods

- **Bungalows:** about one house in five is a single storey.
- **Gable-fronted houses:** about a third turn their roof so the gable faces the street.
- **Shared code:** pitched roofs are now one helper in the city kit (`citykit.gableRoof`), used by the houses and Downtown's corner shops.

### Tested (scripted, in a headless browser)

- **Roof edges:** running off 10 roofs gives no teleports. You leave at 9-12 m/s.
  - **Next roof or a drop:** the landing keeps your speed or speed-rolls.
  - **The street:** only drops from 16 m or more splat.
- **Rooftop run:** a straight-line bot covered about 50% more distance on the roofs than before the fixes. It averaged about 10 m/s and used its double jump and air dash. Small drops (2 m) no longer cost speed.
- **Wall run:** it starts from a jump beside a long wall, runs 1.17 s at 11.7 m/s, and jumps off at 10 m/s up with the double jump back.
- **Doors:** all 45 still deliver and are all reachable from HQ.
- **Climbs:** all 146 ladders and drainpipes still climb and pull up.
- **Unchanged:** bounces, map switching and window lobs from the fire escapes.
- **Cost:** about the same as before, with 150-240 draw calls and about 175,000-220,000 triangles a frame including shadows.

### Choices that differ from SPEC.md

All of these are tunable in `js/config.js`.

- **Sprint:** delay 0.5 s and ramp 1.2 s (SPEC.md: 1.2 s and 2 s).
- **Timed roll:** keeps 100% (SPEC.md: 80%).
- **Landing at speed:** you don't need a roll until 20 m/s, and up to 29 m/s you roll by yourself (SPEC.md: a roll is needed above 16 m/s). Slow or standing landings still follow SPEC.md.
- **Wall run:** available from the start (SPEC.md: an unlockable move).

## Phase 3: The city, part 1

**Status:** built. Test it on an iPad against the Phase 3 "Done when" list.

### What works

- **Crust City** (`js/world/city.js`) replaces the Parkour Playground as the starting map. You start in front of Hot Slice HQ, facing its pick-up pad.
  - **Same city every time:** it's built from fixed layout data plus a seeded generator (`CONFIG.CITY.seed`).
  - **Main roads:** the ground, Pepperoni Parkway (east-west at z = -40) and Crust Avenue (north-south at x = 0).
  - **Edges:** the harbour edge (fall in and you respawn on the sea wall) and the city wall, low where you see it and tall where you collide with it.
  - **Phase 7a districts:** Skyscrapers, Old Town, Central Park, the Construction Site and the Waterfront are flat ground for now, each with an "Opening in a later update" sign.
- **HQ Plaza** (`js/world/districts/hqPlaza.js`): a raised paved square.
  - **Hot Slice HQ:** the pick-up pad at its door, bouncy awnings, a roof ladder and a drainpipe.
  - **The giant spinning pizza:** on a pole over HQ's roof. It ignores fog, so you can see it from anywhere in the city.
  - **Around the square:** a tiered fountain to climb, a phone booth (a hide spot in Phase 5), tutorial cones (a slalom, a vault box and a slide bar) and three shops with awnings.
- **Downtown Alleys** (`js/world/districts/downtown.js`): a 7 × 7 grid of 40 m blocks with raised pavements, zebra crossings and streetlights.
  - **Block layouts:** each block is seeded from six layouts: four buildings round a cross alley, pairs split by an alley, a courtyard, and two with a 2.6 m wall-kick chimney.
  - **Buildings:** brick, 12-22 m tall, with parapets, cornices and windows.
  - **Shop fronts:** display windows, doors, bouncy awnings and a few shop signs.
  - **Climbing:** fire escapes, drainpipes, and zig-zag columns of AC units (each one a jump and a mantle above the last).
  - **Alley clutter:** dumpsters to vault, chain-link fences to mantle, water towers and stair huts on the roofs.
  - **Landmarks:** the Night Owl Diner with a neon sign on its roof, the subway entrance in a little square, and the graffiti wall.
- **Neighbourhoods** (`js/world/districts/neighbourhoods.js`): rows of two-storey houses (5.2-6.2 m walls) along Maple Row, Oregano Way, Basil Crescent and Harbour Road.
  - **Houses:** gable roofs you can run up, porches with roofs (a step to the eaves), garages with flat roofs, and house numbers on every door.
  - **Gardens:** picket fences to vault, trampolines in about half the back gardens, and trees.
  - **Streets:** they curve round every corner, with pavements following the curve.
  - **Cul-de-sacs:** Rosemary Close and Sage Close, each with a turning circle round a planted island.
  - **Crust City School:** a playground with a climbing frame and a slide.
  - **The community pool:** on a raised deck you vault onto. Fall in and you're soggy (-30 heat), then you're back on the deck.
- **45 delivery doors as data:** `{ id, district, position, facing, type, customers, number, street, name, zoneOffset }` in `map.allDoors`.
  - **Downtown, 15:** 10 street doors and 5 upstairs windows on fire-escape landings (Gamer Kid).
  - **Neighbourhoods, 30:** 27 porch doors (5 for Grandma Rosa, 5 for Cat Lady Margo) and 3 upstairs windows over garages (Gamer Kid).
  - **Static doors:** every door is an instanced panel.
  - **The live door:** `map.setActiveDoor(door)` moves the one interactive door there, with its glow, delivery ring and swinging panel. A second live object does upstairs windows.
- **World objects:**
  - **Awnings:** bounce you 1.4x jump height (2.35 m).
  - **Trampolines:** bounce you 2x (3.35 m). Running onto one bounces you too.
  - **Ladders:** you climb at 4 m/s.
  - **Drainpipes:** you climb at 3 m/s.
  - **Fire escapes:** landings every storey, stairs that take turns on the inner and outer halves, a drop ladder from the street, and a ladder to the roof when it's too high to mantle.
  - **Fences:** picket fences (1.1 m, vault them) and chain-link fences (2.2 m, mantle them).
  - **Dumpsters:** 1.15 m, vault them.
  - **Streetlights.**
- **Climbing** (`js/player/player.js`, new state `climb`):
  - **Grab:** push the stick into a ladder or drainpipe, on the ground or in the air.
  - **Move:** stick into the wall climbs up, away from it climbs down, and letting go of the stick hangs still.
  - **Leave:** Jump kicks off the wall (6 m/s out, 9.5 m/s up, with your double jump back) and Slide lets go.
  - **Top:** you pull up onto the roof or landing as a mantle.
  - **Bottom:** you step off.
  - **The pizza:** it rides on your right palm.
- **Bounce pads:** colliders with a `bounce` (awnings, trampolines) launch you on landing or when you walk on. They catch any fall, so there's no splat on a trampoline, and they refresh your double jump and air dash. Each one squashes and wobbles (the guide's 3 Hz, ζ 0.25 spring).
- **Animation** (`js/anim/animator.js`):
  - **Climb mode:** hands reach up in turn, the opposite knee lifts, and the cycle is driven by metres climbed, so hanging still freezes it.
  - **`bouncePad`:** snaps into the rising pose like a Pizza Step.
  - **Anim Lab** (`tools/labmoves.js`): two new moves, "Ladder climb, pull up at the top" and "Trampoline bounce (2x jump height)".
- **Navigation HUD:**
  - **Compass bar** (`js/ui/compass.js`, top-centre): a 180° strip with N to NW and ticks every 15°. The target is a diamond with its distance ("214 m") and an up or down arrow when it's over 6 m above or below you. Off the strip, it waits at the edge with an arrow.
  - **Minimap** (`js/ui/minimap.js`, top-left; top-right when left-handed): a 160 px circle that turns with the camera. It shows the city drawn from above, you as an arrow, the target (on the rim when it's further than 120 m) and pizza shops.
  - **Waypoint beam:** a tall glowing column at the target door that ignores fog. It fades when you're right next to it.
  - **Pick-up pads:** a big spinning pizza 14 m above the pad when it's the target.
- **Practice deliveries (until Phase 4's orders):**
  - **The loop:** the waypoint leads to the pick-up pad. Grab a pizza and the next door gets the order ("DELIVER TO 12 MAPLE ROW"), and the waypoint jumps there.
  - **Cycling:** deliver and it starts again with the next door, one by one through all 45.
  - **Failed deliveries:** a ruined pizza keeps the same door.
- **Debug panel:**
  - **Map:** switch between Crust City and the Parkour Playground (or open with `?map=playground`). It also shows the district you're in and the city's numbers.
  - **Delivery doors:** the target door with its distance and Deliver state, and buttons for Previous, Next, Random, Nearest, Go to door, Go 38 m back and New pizza.
  - **All doors:** one button per door that targets it, gives you a pizza and takes you there.
  - **Upstairs windows:** "Go to door" takes you to the foot of the fire escape's ladder.
  - **Teleport:** every district and landmark.

### Tested (scripted, in a headless browser)

- **Doors:** all 45 take a hand delivery, and all 40 ground-level doors show Deliver from 4 m out. All 5 fire-escape windows show Deliver once you pull up onto the escape's first landing. The landing above blocks the line of sight from the street, so you climb up or throw from a roof across the street.
- **Reachability:** a flood fill from HQ over every walkable surface (steps, vaults, jump + mantle up to 3.8 m, ladders and drainpipes) reaches every door's delivery zone.
- **Climbing:** all 232 ladders and drainpipes grab, climb and pull up at the top.
- **Bounce heights:**
  - **Trampoline:** launches at 14.1 m/s and rises 3.35 m.
  - **Awning:** launches at 11.8 m/s and rises 2.35 m.
  - **A 20 m fall onto a trampoline:** a bounce, not a splat.
- **Fire escape:** the drop ladder, then the stairs up to the next landing.
- **Map switching:** Crust City to the Playground and back leaks no geometry or textures. Playground deliveries still work.
- **No console errors.**
- **Not measured on an iPad.** There's no GPU in the test browser, so the frame rate needs checking on yours (see the test steps). What it draws:
  - **Static city:** about 116,000 triangles, merged into one vertex-coloured mesh per material in each 80 m tile, so the camera skips tiles out of view.
  - **A whole frame:** 150-240 draw calls and about 170,000-215,000 triangles, both counting the shadow pass. About 100 of those draw calls are the courier, as in Phase 2.

### Choices that fill gaps in, or differ from, SPEC.md

- **Curves:** collisions are axis-aligned boxes and wedges, so every house and wall lines up with the grid. The curves are the street corners (6 m radius, with the pavement following) and the two cul-de-sac turning circles.
- **The fountain is square,** for the same reason.
- **The pool sits on a raised deck** (1.15 m, vault onto it), because the city's ground is one solid slab.
- **Upstairs windows:**
  - **Downtown:** they're on fire-escape landings, delivered by hand on the landing or with a lob.
  - **Neighbourhoods:** they're above garages, and you deliver from the garage roof (jump and mantle onto it).
- **Customers on doors:** `customers` holds the named regulars who can order there (`rosa`, `margo`, `gamerKid`). An empty list means any local. Phase 4 adds names and speech bubbles.
- **Bounce pads catch any fall.** Landing on an awning or a trampoline from any height bounces you; it never splats or stumbles you.
- **Climbing controls:** SPEC.md gives only the speeds.
  - **Up and down:** stick into the wall is up, away is down.
  - **Leaving:** Jump kicks off and Slide lets go.
  - **Turn-around:** a ladder you just left can't be grabbed again for 0.4 s.
- **Waypoint at pads:** they get the spinning pizza icon (as the HUD table says), not a beam.
- **Compass distance** is measured across the ground. Height shows as the up or down arrow.
- **Fog** starts at 70 m and ends at 360 m (was 30 to 260 m), so the city reads at a distance.
- **Fire escapes** are on about a quarter of the Downtown street fronts that are tall and long enough.
- **Picket fences** are instanced see-through panels, which cut the city's triangles by a third. Their colliders are thin boxes.
- **Streetlights don't collide,** so running into a pole never costs your sprint. Phase 5 can make them breakable.
- **Lit windows** come in Phase 7a, with the lighting over the shift. For now the windows' instance colours only vary the glass a little.

### Hooks added to earlier files

| File | Hook |
| --- | --- |
| `js/player/player.js` | **New state:** `PSTATE.CLIMB`.<br>**New events:**<br>- `PEVENT.BOUNCE_PAD` (value: launch speed)<br>- `CLIMB` (value: `'ladder'` or `'drainpipe'`)<br>- `CLIMB_END` (value: `'top'`, `'jump'`, `'drop'` or `'bottom'`)<br>**New fields:** `climb`, `climbDist` and `climbSpeed`.<br>**Colliders with `bounce = { speed, onBounce(v) }`:** these launch you. |
| `js/world/collision.js` | `addClimbable(c)` and `climbables`: ladders and drainpipes, which aren't solid. |
| `js/world/builder.js` | **Materials:** vertex-coloured, via `defineMaterial(..., { vertexColours: true })` with `box(..., { colour })`.<br>**Tiles:** `{ chunkSize }` merges geometry in tiles.<br>**Faces:** `skip` leaves out unseen faces.<br>**New shapes:** `flat`, `rect`, `disc` and `geometry`.<br>**`box()` and `ramp()`:** they return their collider. |
| `js/world/objects.js` | **Doors:** `makeCustomerDoor` is movable (`place()`), with `type: 'window'` and `frame: false`.<br>**New makers:** `makeWindows`, `makeDoorPanels`, `makeTextBoards`, `makeAwnings`, `makeTrampolines`, `makeFences`, `makeTrees`, `makeWaypoint` and `makePizzaSign`. |
| `js/anim/animator.js` | The `climb` mode, the `bouncePad` event, and `climbDist` in the driver snapshot. |
| `js/ui/hud.js` | `updateNav(now, nav)` and `setNavMap(mapInfo)`; `#hud-top` and `#hud-tl` containers. |
| `js/main.js` | Map switching (`MAPS`, `switchMap`), the waypoint, the practice route, and the Map, Delivery doors and All doors debug sections. |
| `css/style.css` | The compass and minimap. The movement info bar moved down under the compass. |

### Files added beyond the SPEC.md file list

| File | Why |
| --- | --- |
| `js/world/citykit.js` | The building blocks every district uses: buildings and their faces, windows, doors, fire escapes, ladders, drainpipes, awnings, fences, dumpsters, AC units, water towers, streetlights, and the shapes the minimap draws. |
| `js/ui/compass.js` | The compass bar. |
| `js/ui/minimap.js` | The minimap. |

### Notes for later phases

- **Phase 4:**
  - **Replace the practice route:** see `route`, `setRouteDoor` and `updateWaypoint` in `main.js`. Orders pick from `map.allDoors`, then call `map.setActiveDoor(door)` and `pizza.setStops(map.pads, map.doors, map.targets)` (only the live door is checked for line of sight, as Phase 2 asked).
  - **Waypoint and minimap colours:** `waypoint.set('door', x, y, z, colour)` colours the beam by order type, and `nav.target.colour` colours the minimap diamond.
  - **HUD placement:** put the clock, strikes and shift number into `#hud-tl` above the minimap, and the order card under `#compass`.
  - **Par times:** route distance can use `districtAt(x, z)` and the door positions.
- **Phase 5:**
  - **Hide spots:** `map.hideSpots` lists the dumpsters and the phone booth.
  - **Minimap dots:** thieves and cops go on the minimap through `nav.dots` (`{ x, z, colour }`).
  - **Climb links:** the thieves' navigation grid can take them from `collision.climbables` (bottom at `minY`, top at `topY`).
- **Phase 7a:**
  - **Districts:** build the rest in `js/world/districts/*.js` with the same kit, flip `built` in `CONFIG.CITY.districts`, and remove the "Opening in a later update" signs in `city.js`.
  - **Streetlights:** they share `map.lampMaterial`. Set its colour to `CONFIG.OBJECTS.streetlight.litColour` at 6:30.
  - **Windows:** their instance colours can switch to lit.
  - **Shops:** Slice Shack and Pier Pizza go in `kit.padSpecs`.
- **Phase 7b:**
  - **HQ zipline:** it starts on HQ's roof (teleport "HQ: roof").
  - **Subway Tunnel:** it starts at the Downtown kiosk.
  - **Laundry Line Run:** it crosses Downtown's alleys at 3rd-floor height.
  - **Backyard Bounce:** it needs five trampolines in a row. The garden trampolines are random for now.
  - **Storm Drain:** it starts in the Neighbourhoods.
- **Phase 8:** tapping the minimap opens the city map. `map.minimap.canvas` is the whole city drawn from above, ready to reuse.
- **Phase 9:** sounds for `PEVENT.BOUNCE_PAD` (boing), `CLIMB` and `CLIMB_END`, and the ladder rungs (footsteps while `climbSpeed` isn't 0).

## Fix: Phase 2 playtest feedback

- **Throws keep your momentum.** At a full sprint the box only landed about 12 m out. You ran past it while it hovered, then it took almost 3 s to chase you down.
  - **Distance:** the box still flies for the same 0.625 s, but moving fast it goes further. It lands where you'll be 0.3 s after it starts hovering, so you can always catch it and jump on it. That's about 17 m at a full sprint (`throw.reachIn`, `throw.maxDistance` 26 m). Standing and running it's the spec's 10 m, as before.
  - **Return:** the box flies back 20 m/s (30 m/s far away) faster than you're running, so it catches you at any speed.
- **More leniency on the Pizza Step:**
  - **Radius:** the bounce counts within 1.15 m of the box (was 0.95).
  - **Late landings:** feet up to 0.35 m under its top still bounce (was 0.12).
  - **Top of a jump:** you bounce while rising slowly (under 2 m/s), so a jump that only just reaches the box counts.
  - **Landing assist:** reaches further (3.2 m, was 2.4) and drifts you up to 7 m/s (was 4).
  - **Result:** the timing window for a running Pizza Step is about 0.37 s (was 0.3 s), and about 0.35 s at a sprint (was 0.1 s). In scripted tests, a double bounce in one airtime worked with 19 of 27 input timings (was 12).
- **Pop-ups stack.** "PIZZA STEP!" and "−3 CONDITION" arrive together on every bounce and used to cover each other. Pop-ups that arrive together now take separate lanes (`hud.js`).

## Phase 2: The pizza

**Status:** built. Test it on an iPad against the Phase 2 "Done when" list.

### What works

- `js/pizza/pizza.js`: the pizza as a state machine (`none`, `carried`, `windup`, `out`, `hover`, `drop`, `return`, `lobWindup`, `lob`, `ground`, `handoff`), run in the fixed 60 Hz step. Every number is in `CONFIG.PIZZA`.
  - **Pick-up:** run over a pick-up pad at any speed. You get a fresh pizza (heat 100, condition 100) when you don't already have one.
  - **Throw (tap Throw):** the box leaves the hand 110 ms into the throw (the guide's `throw` recipe), spins flat at 16 m/s for 10 m (further when you're moving fast; see the fix above) and hovers for 0.6 s. It then homes back at 20 m/s (30 m/s if you're over 25 m away) and catches with a squash. Thrown in the air it aims 20° down, so it hovers below your feet. If it hits a wall it drops for 0.3 s, then returns. You run 10% faster while it's out. There's a 0.4 s cooldown after a catch. It skims up slopes and over water.
  - **Pizza bounce:** land on the box while it's flying out or hovering. You launch at 12 m/s, your double jump and air dash come back, and it costs 3 condition ("PIZZA STEP!"). There's a maximum of 2 bounces per airtime, and the box then flies back to your hands.
  - **Targets:** bells, buttons and breakables register as `pizza.targets` (`{ x, y, z, radius, hit() }`). A flying box triggers each one once per throw. The playground has a test bell.
  - **Delivery throw:** within 30 m of a customer's door, with line of sight, the door outline glows, its delivery ring brightens and Throw turns into a green, glowing **DELIVER**.
    - **Aim:** hold it to aim. The camera goes over the shoulder (3 m, FOV 60°), the courier holds the lob wind-up and turns to the target, and a dotted arc and landing ring show where it'll land. The ring turns green when the lob will deliver. Slide your thumb to aim: up is further, sideways is across.
    - **Lob:** let go and the box lobs along the arc (it leaves the hands 90 ms into `lobRelease`). Landing in, or dropping into, the 2.5 m zone completes the delivery. Style is metres thrown × 5, ×1.5 if thrown mid-air or within 0.6 s of a wall kick.
    - **Miss:** a miss lies on the ground. Run over it to grab it, or after 3 s it flies back with −10 condition.
  - **Hand delivery:** walk or run into the zone under 12 m/s. The customer takes it in 0.3 s, the door swings open and the ring flashes green.
  - **Heat and condition:**
    - **Heat:** drops 1.2 per second while you have a pizza, and falling in water costs 30 (thrown boxes too).
    - **Condition:** a hard landing costs 10, a splat 35, a wall slam above 12 m/s 5, and each bounce 3. Damage only counts while it's in your hands.
    - **Zero:** either reaching 0 shows "PIZZA RUINED!" or "PIZZA WENT COLD!" and the pizza is gone. Phase 4 makes this a strike.
  - Events for later phases: `pizza.on((type, value) => ...)`, see `PZEVENT`.
- `PizzaView` (same file) draws it:
  - **Thrown box:** the box out in the world, with a blob shadow. It's drawn 1.3× bigger and tipped towards the camera so it reads from 10 m; collisions are unchanged.
  - **Aim preview:** the arc dots (one `InstancedMesh`) and the landing ring.
  - **Bounces:** a placeholder ring burst on each bounce.
  - **Courier:** it drives the throw, lob, aim and catch animations.
- **Courier animation** (`js/anim/animator.js`), following the guide's action table:
  - `setHolding(on)`: while the box is out, the carry blends to locomotion arms over 0.15 s, and back on a catch or pick-up.
  - `playUpper('throw' | 'lobRelease')`: an upper-body recipe layer. The legs keep running; standing still, the lob also dips the hips and rises onto the toes.
  - `setAim(on, point)`: holds `lobWindup` with a 1 Hz bob, the head and body turning to the aim point.
  - `setCatchReady(on)` and `catchBox()`: the `catch` pose 100 ms before the box arrives, then the box squashes 1.2 / 0.8 and springs back while the arms dip.
  - The box rides in the throwing hand through the wind-up, and between both hands while aiming.
  - The pizza bounce snaps into the rising pose with a stretch.
  - Faces: focused while throwing and aiming, happy on a delivery, sad when it's ruined.
- **HUD** (`js/ui/hud.js`):
  - **Pizza status widget:** bottom-centre. A box icon with a condition bar and a heat thermometer, steam above 70 heat and cracks under 30 condition. An "OUT" tag shows while it's thrown, a bar flashes under 20, and a hint line sits above it.
  - **Messages:** big centre text ("DELIVERED!", "PIZZA RUINED!") and small rising pop-ups ("PIZZA STEP!", "9.8 m THROW +49", "−10 CONDITION").
- **Camera** (`js/player/camera.js`): aim mode with `setAim(active, yaw)`. It blends in and out, turns to the aim point, and keeps the shoulder offset out of walls.
- **World objects** (`js/world/objects.js`): `makePickupPad` (glowing disc with a spinning box over it), `makeCustomerDoor` (door on a hinge, house number, glowing outline, delivery ring, `celebrate()`) and `makeBell`.
- **Parkour Playground:**
  - **Pad:** a pick-up pad just ahead of the spawn.
  - **Bell:** a test bell to its east.
  - **Pizza Step sign:** explains the bounce.
  - **Delivery street:** south past the pool. It has a street door (No. 12) and a porch door 3 m up (No. 14A), to throw up to.
  - **Teleports:** Pick-up pad, Delivery street (out of range), Street door and Porch door.
- **Debug panel:**
  - **Pizza section:** state, heat, condition, bounces this jump, the door in range, and deliveries with the last throw's metres and style.
  - **Pizza tools:** New pizza, Remove pizza, Heat −25 and Condition −25.
  - **Recent moves:** the list shows pizza events.
- **Anim Lab:** five new moves: Pizza throw (running) + catch, Pizza throw (standing) + catch, Pizza throw (in the air) + bounce, Delivery throw (aim, lob) and Delivery throw (running).

### Choices that fill gaps in, or differ from, SPEC.md

Each was found by scripted play-testing in a browser.

- **Ground throws glide down to waist height** (0.9 m) over their 10 m (about 2°), instead of flying level at chest height. At 1.25 m the box top sat only 0.4 m under the jump's apex, and a Pizza Step needed near frame-perfect timing.
- **Landing assist:** falling onto the box from close by, you drift towards it if you'd otherwise just miss. Nothing changes when you're on target. (Numbers in the fix above.)
- **After a bounce the box flies straight back** (like a cap after a cap jump). A second bounce in the same airtime is a combo: bounce, throw again at the top, double jump, dash onto it.
- **Recall:** tap Throw while the box is out to call it straight back.
- **The returning box flies through walls** (it homes straight in), so it can't get stuck.
- **Throw direction:** where the stick points if it's pushed past halfway, otherwise the way you face.
- **Quick tap of Deliver** (under 0.2 s) lobs straight at the door, so you can deliver mid-air (and get the ×1.5) with one thumb.
- **The delivery zone is a cylinder:** 2.5 m across the floor, from 0.6 m below it to 2.6 m above. A lob that drops into it on the way down counts (the customer catches it), and so does one that bounces off the house into it.
- **Lob flight:** gravity 25 m/s² (a little floatier than you), flight time 0.55 s + 0.026 s per metre.
- **The guide's `throwRelease` and `throwFollow` right arms are retuned** for the rig's XZY shoulders (fwd 90 / out −25 and fwd 78 / out −5). With the guide's out 70 / 95, the arm swung out behind the courier.
- **Standing aim and lob only dip the hips and roll the ankles;** the foot IK bends the knees. Taking the whole `lobWindup` lower body made planted feet slide (1.3 m/s in the Anim Lab).
- **A throw starts from the arms as they're seen** (hands IK'd onto the box). Starting from the un-IK'd pose made a 58° elbow pop.

### Hooks added to earlier files

| File | Hook |
| --- | --- |
| `js/player/player.js` | `speedMul` (run top speed multiplier), `pizzaBounce(topY, speed)`, `PEVENT.WALL_HIT` (value: speed into the wall, sent from 4 m/s; Phase 9 can thud and shake on it), `PEVENT.PIZZA_BOUNCE` |
| `js/input/touch.js`, `js/input/actions.js` | `dragX` / `dragY` on a held button: how far the thumb has slid since it landed |
| `js/player/camera.js` | `setAim(active, yaw)` |
| `js/anim/animator.js` | `setHolding`, `playUpper`, `setAim`, `setCatchReady`, `catchBox`, and pizza events for the Anim Lab |
| `js/anim/poses.js` | `throwRelease`, `throwFollow` right arms (see above) |

### Notes for later phases

- **Phase 3:**
  - **Stops:** build pick-up pads and doors with `makePickupPad` and `makeCustomerDoor` (`js/world/objects.js`), and hand them over with `pizza.setStops(pads, doors, targets)`. A door object has `x, y, z` (the zone centre on the floor), `radius`, `handX/Y/Z` and `celebrate()`.
  - **Door checks:** `updateDoors()` checks line of sight to every door each step. With 45+ doors, pass only the current order's door (Phase 4).
- **Phase 4:**
  - **Events to score:** `DELIVERED` (`{ method, metres, style, bonus, midAir, afterKick, heat, condition, door }`), `RUINED` (a strike), `BOUNCE` (+40 style "Pizza Step"), `DAMAGE`, `SOGGY`.
  - **HUD:** `hud.js` has the pizza status, `showBigText` and `showPop`.
  - **Hot and Fresh:** read `pizza.heat` on delivery.
- **Phase 5:**
  - **Thief stuns:** a thief can register as a target (`hit()` stuns it for 1.5 s).
  - **Stealing:** stealing a hovering box (`state` `hover` or `out`) needs a `steal()` (not built yet).
  - **Tug:** a tug costs `pizza.damage(15)`.
- **Phase 6:** Bouncy Box sets `pizza.extraBounces = 1`.
- **Phase 7b:** Fragile sets `pizza.allowThrow = false` (no throws or bounces) and `pizza.damageMul = 2`. The Big Order stack (`makeBoxStack` in `js/anim/props.js`) isn't wired in yet.
- **Phase 9:**
  - **Sounds:** `THROW`, `RELEASE`, `CATCH`, `BOUNCE`, `DELIVERED` and `PEVENT.WALL_HIT`; a whirr loop while `pizza.isOut`.
  - **Effects:** the cheese-yellow ribbon trail and steam off a hot box. The ring burst in `PizzaView` is a placeholder to restyle.

## Animation and characters (docs/ANIMATION_GUIDE.md)

Every model and animation rebuilt to the animation guide, which now lives in the repo at `docs/ANIMATION_GUIDE.md`. Test everything in the new **Anim Lab** (`tools/animlab.html`) before it goes into the game.

### What's new

- `js/anim/`: the shared animation system, used by both the game and the Anim Lab.
  - `math.js`: damping, easing, springs, angle helpers and noise.
  - `pose.js`: sign-safe poses and `applyPose`.
  - `poses.js`: the pose library.
  - `locomotion.js`: distance-driven gaits.
  - `recipes.js`: moves as timed keys.
  - `layers.js`: masks and overlap.
  - `ik.js`: soft two-bone IK, plus a 3D arm solver with an elbow pole.
  - `face.js`: canvas faces.
  - `build.js`: rounded toon parts with constant-width outlines, the guide's joint hierarchy and body builds.
  - `cast.js`: the courier, the whole cast list and a seeded pedestrian generator.
  - `props.js`: the guide's props, each with its own animation.
  - `animator.js`: the character animator.
- **The courier** (`js/player/rig.js`) is the guide's jointed rig: two-part arms and legs that bend at real knees and elbows, a red cap whose brim flaps on a spring, a chest logo, white soles and an expressive face. The face focuses when running, grits its teeth at sprint, flashes shock on hard landings, goes dizzy after a splat and blinks. The pizza box has a hinged lid that flaps open on hard landings.
- **Carrying:** below 6 m/s the box is held in front with both hands IK'd onto its edges. Faster, in the air, wall sliding, vaulting, mantling and swimming, it rides up on the right palm (waiter carry), lagging and tilting on springs.
- **Locomotion** blends walk, jog, run, sprint and anime run by speed, driven by distance so the feet never slide. Under ~5 m/s the feet follow designed paths: planted at exactly the ground speed, rolling heel to toe, then a swing arc, with leg IK and a hips drop. Faster, it uses the guide's cycle with stance compression. On top: lean into acceleration and slopes, bank into turns, counter-swinging shoulders, a head that looks into turns, a brake pose for hard stops, and shuffling feet when turning on the spot.
- **Moves:**
  - **Jumps:** a take-off stretch, then air poses driven by vertical speed, arm windmills on long falls, and a squash plus springy recovery on landing.
  - **Double jump and roll:** a front flip around the hips; the roll is a forward roll around a lower pivot.
  - **Walls:** the wall kick (turning away over 180 ms, mirrored for walls on either side) and the wall slide (with a 12 Hz scrape jitter).
  - **Dash:** a stretch plus three fading after-images.
  - **Ground moves:** the slide (with steering lean), the vault (left hand planted on the obstacle top) and the mantle (hand on the ledge).
  - **Trouble:** the stumble; water (flailing with the pizza held up out of the water); ledge pops (legs tuck); step-ups (each foot keeps the step it stands on).
  - **Splat:** parts fly apart, bounce once and fade, a bone pile pops up, and the respawn pops in (scale 0 to 1.1 to 1).
- **Idle:** breathing, weight shifts, blinks and random fidgets every 6–10 s: look around, check the watch, spin the box on one finger, and stretch with the box overhead. Any input cancels them.
- **Transitions** use the guide's blend table and never pop. Chest, head and arms trail the hips by a frame or three (overlap), and impacts snap on purpose.
- **Blob shadow** under the courier on whatever is below.
- **Anim Lab** (`tools/animlab.html`, not linked from the game):
  - **Views and playback:** orbit, side, front, game camera and top views; 0.1x to 1x playback with frame stepping both ways.
  - **Moves and poses:** 21 scripted game moves (with obstacles), every recipe and every pose (mirror and carry options), and the idle fidgets.
  - **Treadmill:** speed, turn-rate, slope, carry and crouch controls.
  - **Overlays:** onion skin (2 and 4 frames either side), hand, foot and head trails, silhouette mode and a 40 px preview.
  - **Pose editor:** sliders for every joint, with Copy as JS.
  - **Model viewer:** every cast member, a whole-cast line-up, random pedestrians, faces, signature moves and props.
  - **Automatic checks:** joint ranges, sinking, foot sliding, hands in the torso, pose pops, squash volume and frame rate.
  - Screenshot button. Everything works by touch.

### Choices that fill gaps in, or differ from, the guide

Each of these was found by testing in the Anim Lab.

- **Shoulders use Euler order `XZY`, not `ZXY`.** With `ZXY`, `shoulderOut` turns inwards once an arm is above horizontal, so `victory`, `busted` and `takeoff` brought the hands together over (and through) the head instead of making a V. With `XZY` the guide's own numbers give the poses they describe. Thighs keep `ZXY`.
- **New joints `shoulderTwistL/R`** (upper arm twist). Without them a bent forearm can only point straight ahead.
- **Two-hand carry IKs the hands onto the box.** The `carryLow` numbers left the hands 0.16 m outside the box's edges.
- **No whole-pose damping.** The guide's final `dampPose(λ 20)` cut the sprint's leg swing to about 62% and lagged it by about 50°, which made the feet slide. State changes ease out the offset from the old pose instead (inertialization), and only the chest, head and arms lag, for overlap.
- **Walk cycle 1.1 m, thigh 26°** (was 1.5 m, 24°). Standing, these legs are fully straight, so a planted foot can only reach about ±0.27 m. A 0.75 m step made the feet slide or hover. The jog numbers already matched.
- **Running bob** is lowest at mid-stance (the walk keeps "just after contact"), and runs add a stance-knee compression, so the feet meet the ground without a hard clamp.
- **Ankle limits** of −60° (toes down) to +50° (toes up), soft. In the sprint's folded swing the "keep the foot level" formula asked for over 100°.
- **Roll** uses a lower tuck (`rollTuck`): around the 0.5 m pivot the standard tuck swept the body through the floor.
- **Landing squash** lasts 0.12 s (rule 10); the landing pose still recovers over 150 ms. Fast landings recover the legs smoothly so the stride isn't kicked.
- **Pose pops** are measured as a joint leaving its own path by more than 30° in a frame (excluding snaps). A smooth sprint knee turns 25–30° a frame.
- **Faces** are drawn 20% bigger than the guide's 36 × 56 px eyes; they read better on the big head.
- **Added poses:** `rollTuck`, `crouch`, `ledgeTuck`, `swim`, `checkWatch`, `boxSpin`, `stretch`, `laugh`. **Added recipes:** backflip, fist pump, thumbs up, shrug, wave, laugh, bow, busted and thief lunge (results screens, emotes and NPCs).

### Notes for later phases

- Phase 2 (pizza): `anim.box` holds the box springs; the throw and lob recipes are in `recipes.js` (`releaseAt` marks when the box leaves the hand). Hide the box with `anim.box.visible = false` (and `anim.opts.carry = false`) while it's thrown.
- Phase 5 (thieves, cops): build NPCs with `buildCastMember(entry)` and `new CharacterAnimator(rig, entry.anim)`. Feed it the same snapshot the courier gets (see the header of `animator.js`). Thieves and cops are separate meshes (about 50 draw calls each). Use the guide's rigid skinning before there are many of them.
- Phase 7b (pedestrians, traffic): `pedestrianEntry(seed)`, `makeCar`, `makePoliceCar` and `makeBMX`. Crowds need the guide's instanced crowd path.
- Phase 9: dust, sparks and speed trails are not in yet. The events they need (land, slide, wall kick, dash) are already sent.

## Fix: wall kicks and mantling feel

Playtest feedback: wall kicks and mantles felt sticky and often did something else. The changes below are in `player.js`, with the numbers in `CONFIG.PLAYER`.

- **Forgiving kick window:** a wall counts for a kick up to 0.55 m from your body (was 0.2 m), and for 0.15 s after you leave it. If you press Jump with a wall up to 1.2 m ahead, the press waits up to 0.15 s for you to reach it rather than spending your double jump (`wallKick.reach`, `graceTime`, `lookAhead`, `waitTime`).
- **Climb assist:** if you're pushing into a wall whose ledge is just out of mantle reach (up to 4 m above your feet), Jump does the double jump up so you can mantle, not a kick away. Push away from the wall, or let go of the stick, to kick (`wallKick.climbPush`, `climbExtra`).
- **Kick lock:** for 0.2 s after a kick, the stick can't pull you back towards the wall (`wallKick.controlLockTime`).
- **Ledge pop:** in the air, lips between 0.2 m and 1.2 m above your feet pop you straight up onto them at full speed, with no animation lock. This replaces the earlier 0.2 s low-ledge climb. The courier tucks its legs while the body catches up (`ledgePop`).
- **Mantles keep momentum:** a mantle remembers how fast you hit the wall and sends you on at that speed (3 m/s up to 15 m/s). It also grabs the ledge 0.3 m before you'd bump the wall, and a recent hit counts as pushing into it, so letting go of the stick on impact doesn't cancel it (`mantle.reach`, `recentImpact`, `exitMinSpeed`).
- **Queued jump:** Jump pressed during a mantle or vault now fires the moment it ends.
- **Firmer wall slide:** it needs the stick pushed more firmly into the wall (`wallSlide.minPush` 0.5 → 0.75), so brushing past a wall while falling doesn't slow you down.
- New event `PEVENT.LEDGE_POP` (value: height popped).

## Fix: loading after updates

- **Problem:** GitHub Pages lets browsers reuse files for 10 minutes. An iPad could mix old and new game files after an update (for example an old `touch.js` with a new `main.js`), and the game stopped before it started. `?v=2` didn't help, because it only refreshes the page, not the scripts.
- **`sw.js`:** a network-first service worker. Every load asks GitHub for each file (cheap when nothing changed). It keeps a copy of each file so the game also starts offline. `?nosw` in the link turns it off.
- **Loading screen:** it now stays up until the world is built. If anything fails, it shows the error, a hint and a Reload button instead of a blank screen.

## Phase 1: Player movement

**Status:** built. Test it on an iPad against the Phase 1 "Done when" list.

### What works

- `js/world/collision.js`: static boxes and ramps (wedges) in a 4 m spatial grid, plus water volumes. Ground, ceiling and nearest-wall checks, pushing a body out of walls, circle sweeps, overlap tests and raycasts, all without allocating.
- `js/player/player.js`: a kinematic controller run as a state machine (`ground`, `air`, `slide`, `dash`, `vault`, `mantle`, `roll`, `stumble`, `splat`, `water`) with every move in the SPEC.md table:
  - run, momentum sprint and anime run
  - jump with coyote time, jump buffer and early-release cut
  - double jump with a front flip; ground and air dash
  - slide (with downhill gain), slide jump and crouch walk
  - wall kick (no same wall twice in a row) and wall slide
  - step up, vault and mantle
  - roll, hard landing, splat with respawn at the last safe ground, and water with respawn on the nearest bank
  - movement moves in substeps of 0.2 m at most, so nothing tunnels at any speed
  - events (`player.on`) for the pizza, scoring and sound phases: hard landing and splat pass the pizza condition lost; water passes the heat lost
- `js/player/camera.js`: 5.5 m behind, aimed 1.8 m above the feet, drag to look (sensitivity and invert from settings), pitch -35° to 70°, re-centres behind you after 1.5 s, pulls in when a wall blocks it, FOV 70° widening to 85° at top speed.
- `js/player/rig.js`: blocky courier (red cap, red shirt with a pizza logo, dark trousers, pizza box carried at chest height) with toon shading and outlines. Procedural run, anime run, idle bob, front flip, wall-kick spin, slide, roll, dash stretch with 3 after-images, vault, mantle, wall slide, stumble, water flail, landing squash, and the splat gag (limbs fly off, bone pile).
- Touch button cluster (`js/input/touch.js`): Jump 120 px, Dash 88, Slide 88, Throw 96, Tool 1 and 2 (72, empty slots), a context Hide button (hidden until Phase 5), Pause 56 (top corner) and Emote (hidden until Phase 10). Buttons are hit-tested when a finger lands, so camera drags never press them. Standard and Wide presets ("auto" picks Wide on 13" iPads), the left-handed option mirrors everything, and the Slide button flashes a ring when a roll is needed. Dash greys out while unavailable.
- `js/input/actions.js`: button presses and releases are latched until a physics step has seen them; the stick becomes a camera-relative direction.
- Parkour Playground (`js/world/playground.js`) with signs at every station: vault runway (0.8 m and 1.2 m boxes), a 2 m mantle ledge, mantle ledges at 1.5, 2.0, 2.4 and 3.0 m, stairs with 0.45 m steps, slide bars and a tunnel with 1.0 m clearance, 15°, 25° and 35° ramps, a 10 m slide hill, 6 m wall-kick walls (plus a 12 m wall and a corner), a 40 m drop tower with boards at 5, 10 and 20 m and a kick chimney, rooftop gaps of 4, 6, 8 and 10 m, and a pool.
- Debug panel: Player section (state, speed, sprint, moves left, recent moves), teleports to every station, and Controls (layout preset, left-handed, slide hold or toggle, invert camera, camera follow, info bar). A movement info bar at the top shows state, speed in m/s and km/h, sprint level and moves left.
- Pause button pauses the game.

### Choices that fill gaps in SPEC.md

- **Early jump release:** the cut never happens sooner than 0.08 s after take-off, so a quick tap is a short hop (about 1 m) and holding gives the full 1.7 m.
- **Low ledges in the air:** a quick 0.2 s climb for lips 0.25 to 1.2 m above your feet. Without it you'd hang against a wall at chest height until enough of the ledge was above your feet for the 1.2 to 2.4 m mantle.
- **Over-speed on the ground:** extra speed (after a dash, slide or landing) bleeds off at 12 m/s² with the stick held, instead of the 40 m/s² braking used with no input.
- **Sharp turns:** turning more than 100° skids to a stop first (90 m/s²) and loses the sprint. Below 9 m/s the turn rate rises towards 720°/s.
- **Double jump steering:** the double jump points your speed where the stick points (`CONFIG.PLAYER.doubleJump.redirect`).
- **Sprint through the air:** jumping doesn't reset the sprint; landing below 75% of top speed does.
- **Gravity integration:** jumps use the average of each step's start and end speed, so the heights match SPEC.md exactly (10 m/s up = 1.67 m).

### Files added beyond the SPEC.md file list

| File | Why |
| --- | --- |
| `js/settings.js` | Live player settings with change listeners. Phase 8 saves them and adds the Settings screen. |
| `js/world/materials.js` | Toon gradient, outlines and the world-space measuring grid. |
| `js/world/builder.js` | Builds maps: colliders plus geometry merged per material. `city.js` can use it in Phase 3. |
| `js/world/playground.js` | The Parkour Playground. |

`js/world/testScene.js` from Phase 0 is deleted.

### Notes for later phases

- Phase 2: listen to `PEVENT.HARD_LANDING`, `SPLAT` and `WATER` for pizza condition and heat; call `player.refreshAirMoves()` on a pizza bounce. The Throw button already sends `actions.throw` (press, hold, release), and `setButtonLabel('throw', 'DELIVER')` changes its label.
- Phase 3: keep the playground reachable from the debug panel (`createPlayground(scene)` returns `{ collision, spawn, teleports, dispose }`).
- Phase 6: the tool buttons are drawn as empty dashed slots (`.btn-tool1`, `.btn-tool2` in `style.css`); give them icons and charges.
- Phase 8: the Settings screen writes to `settings` with `setSetting`, and the layout editor overrides button positions in `layoutButtons()`.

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

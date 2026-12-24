# Bunker Swarm (prototype)

A playable slice of the "Bunker Swarm" design: defend a buried bunker from drone
swarms across three surface rings, jack into turrets by hand, scavenge the
battlefield, and build out the underground between days.

The point of this build is to answer one question: **is the core loop fun enough
to be worth real development time?** Everything is as basic as it can be while
still being playable end to end. A run takes roughly 15 minutes.

- Design source: [`docs/GDD.md`](docs/GDD.md)
- What was cut, simplified, or left as TODO: [`docs/PROTOTYPE_NOTES.md`](docs/PROTOTYPE_NOTES.md)

## Run it

No build step and no dependencies. It is plain ES modules, so it needs to be
served over HTTP (opening `index.html` from disk will not load the modules).

```sh
cd bunker-swarm
python3 -m http.server 8080     # or: npx serve .
# open http://localhost:8080
```

Best on a desktop browser with a mouse. It works on a phone (touch is
supported) but the map is small.

## How to play

Each run is 6 days. Each day has three phases.

1. **Deep-Earth Ops (night).** Tap a pad on the map to build, upgrade, repair or
   sell a structure. Build underground rooms in the side panel. Red arrows on
   the rim show where the next swarm comes from. Press **Begin Day**.
2. **The Sortie.** Turrets fire on their own.
   - Tap the map to move your defender drone swarm (green ring).
   - Tap an MG, CIWS, Flak or Pulsar to **jack in**: aim with the pointer and
     hold to fire. You get +50% fire rate, perfect accuracy and piercing
     rounds, but the camera zooms in and you cannot command anything else.
     `Esc`, `Space`, right-click or the Exit button leaves.
   - Enemies outside sensor range are invisible and cannot be auto-targeted.
     Radar nodes extend what you can see.
   - Killing a Siege Carrier (gold eye) pauses the fight and offers 3 cards.
3. **The Harvest.** Tap scrap piles to mark them; cargo drones fetch them in the
   order you tapped. After 28 seconds cleanup patrols arrive and destroy any
   drone still outside. Recall, or seal the hatch, whenever you like.

If the hatch is destroyed the run is not over: you fight a corridor last stand.
Hold the pointer on the corridor to fire the sentry gun. Core damage is
permanent; at 0% the run ends.

Between runs you earn **Cores** to spend on permanent upgrades in the hub.

Keys: `P` pause, `1` `2` `3` game speed, `Esc`/`Space` exit override.

## Code layout

The simulation is completely separate from the browser. Nothing under `src/sim`
or in `src/game.js` touches the DOM, so the whole game can run headless.

```
index.html, css/style.css   page shell and styles
src/config.js               ALL tuning data: structures, enemies, cards, rooms, meta, waves
src/game.js                 game state, phase state machine, every player action (`actions`)
src/meta.js                 metaprogression (cores, permanent upgrades), storage injected
src/rng.js                  seeded RNG so runs are reproducible
src/sim/world.js            per-day surface state and shared helpers
src/sim/waves.js            wave generation
src/sim/sortie.js           phase 1: enemies, turrets, defender swarm, anvil rams, drafts
src/sim/harvest.js          phase 2: cargo drones, scrap, cleanup patrols
src/sim/breach.js           corridor last stand
src/ui/render.js            canvas drawing (reads state, never writes it)
src/ui/panel.js             side panel and modal overlays (DOM)
src/ui/input.js             pointer/keyboard -> actions
src/main.js                 browser entry, fixed-timestep loop
tools/simulate.mjs          headless bot that plays full runs (balance + smoke test)
```

Rules the code follows, worth keeping if this grows:

- **UI and bot only change state through `actions` in `game.js`.** If you add a
  player verb, add it there.
- **Data in `config.js`, behaviour in `sim/`.** A new turret that reuses an
  existing `weapon` id is a config-only change.
- **All randomness goes through `run.rng`.** Same seed, same run.
- **Fixed 1/60s timestep.** Game speed and frame rate do not change outcomes.

## Balance / smoke test

```sh
npm test            # 20 bot runs, fails on exceptions or NaN state
npm run sim         # 10 runs with a per-day log
node tools/simulate.mjs 60 -v
```

The bot builds toward the announced attack bearing from a fixed wishlist, never
uses Manual Override, and recalls cargo before patrols arrive. With the current
numbers it wins roughly 60% of runs. A human should beat that, but no human has
playtested these numbers yet.

Debugging in the browser console: `__game` is the live game object, e.g.
`__game.run.scrap = 999` or `__game.run.hatch.hp = 0` to force a breach.

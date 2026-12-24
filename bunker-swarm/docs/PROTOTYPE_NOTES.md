# Prototype notes: what is real, what is faked, what is missing

This file is the honest ledger for the prototype. Read it before deciding
whether to continue, and before building on any part of the code.

Places in the code where a shortcut was taken are also marked with a
`PROTOTYPE:` comment (`grep -rn "PROTOTYPE" src tools`).

## What this build is for

It tests the four pillars of the GDD in their cheapest possible form:

| Pillar | Question to answer by playing | Where it shows up |
|---|---|---|
| Layered ceding of ground | Does losing the outer ring first feel like a decision, or just like losing? | Three rings of pads, enemies that peel off to hit structures, radar fog |
| Dual-perspective command | Is jacking into a turret a real trade-off against commanding? | Manual Override zoom + blindness, draft cards deferred while jacked in |
| Risk/reward scavenging | Is "one more pile" tempting? | Harvest timer, patrols, permanent cargo drone losses |
| Automated mass vs software | Do the enemy types force different answers? | Tether (EW-immune), Lattice-Breaker (hunts radar), Mother-Wing (kill early), Siege Carrier (armoured) |

If those four feel flat after two or three runs, more content will not fix it.

## Status against the GDD

Legend: **Done** = works roughly as described. **Simplified** = present but
reduced. **Cut** = not in the build.

### 1. Campaign and daily loop

| GDD item | Status | Notes |
|---|---|---|
| Sector map, 7 to 10 zones | Cut | One unnamed zone. No map screen. |
| Defend N days while the core drills | Simplified | 6 days (GDD: ~10). The drill is a day counter, not a system. |
| Victory by extracting the final cache | Simplified | Surviving day 6 wins. |
| Defeat when the core is destroyed in a hallway breach | Done | Core damage persists for the run. |
| Phase 1 Sortie, elites drop draft cards | Done | One elite type (Siege Carrier). 14 cards. Draft pauses the game. |
| Phase 2 Harvest, timed, patrols arrive | Simplified | Cargo drones only (no bipedal haulers). Turrets are switched off so patrols are a threat. |
| Phase 3 Deep-Earth Ops, cross-section view | Simplified | The cross-section is a stacked list in the side panel, not a drawn view. Surface building also happens here. |

### 2. Metaprogression

| GDD item | Status | Notes |
|---|---|---|
| Meta-currency and permanent upgrades | Simplified | "Cores", 6 upgrades, saved in `localStorage`. |
| Bunker chassis upgrades | Simplified | Hatch HP and blast doors only. No grid power or fabrication speed. |
| Commander profiles | Cut | |
| Weapon tech tree authorization | Simplified | One example: the Pulsar blueprint and its draft card are locked until authorized. |
| Starter swarm allocation | Done | Defender and cargo drone upgrades. |

### 3. The Onion

| GDD item | Status | Notes |
|---|---|---|
| Three concentric layers | Done | Fixed pads: 8 Horizon, 8 Choke, 6 Inner Ring. |
| Horizon: radar, flak, SAM | Done | Radar Node, Sky Sentinel Flak, Anvil (stands in for SAM silos). |
| Choke: MG turrets, minefields, laser tripwires | Simplified | MG and Minefield. No tripwires. |
| Inner: CIWS, microwave emitters, blast shields | Simplified | CIWS and Pulsar. The "blast shield" is the hatch's regenerating shield. |
| Personal swarm fights and pulls aggro in the Choke | Done | About a third of swarm drones peel off to attack defenders or structures in reach. |

### 4. Dual control

| GDD item | Status | Notes |
|---|---|---|
| Commander mode | Simplified | Move the swarm, pick cards. No power grid routing, no mid-battle building or repair orders. |
| Manual Override | Simplified | Top-down zoom with tunnel vision, not first/third person. +50% rate, perfect accuracy, piercing, ignores armour. MG, CIWS, Flak, Pulsar only. No commander drone. |

### 5. Units, platforms, rooms

| GDD item | Status | Notes |
|---|---|---|
| Tether Drone | Done | Immune to Pulsar, ignores decoys, flies straight at the hatch. Cable is cosmetic. |
| Lattice-Breaker | Done | Hunts radar nodes. |
| Mother-Wing | Simplified | Splits into 24 (GDD: 30+) on reaching the Choke; only a third escape if killed first. |
| Sky Sentinel thermal limit | Done | Overheats and locks out on auto; override runs 40% cooler and lets you place bursts. |
| Pulsar cone and pile-ups | Simplified | Jammed drones wander slowly and take damage while touching other drones. No real collisions. |
| Anvil interceptor | Done | Homing rams, heavy targets only. |
| Fabrication Foundry | Simplified | Raises defender cap, rebuilds defenders. No visible robots or assembly line. |
| Signal Isolation Chamber | Simplified | Shows tomorrow's composition at night. Attack bearings are always shown, with or without it. |
| Reclamation Pit | Simplified | +30% scrap and bonus Cores. No furnace mechanic. |
| (not in GDD) Worker Bay, Blast Door rooms | Added | Needed to give the breach something to invest in. |

### 6. The breach

| GDD item | Status | Notes |
|---|---|---|
| Hatch falls, hub retracts, run continues | Done | |
| Linear hallway defence with armed workers | Simplified | 1-D corridor, one enemy type, workers shoot the closest target, player fires one sentry gun. |

## Corners cut in the code

Things that work but that I would not ship, in rough order of how much they
would bite if the project continues.

1. **Balance is bot-tuned, not human-tuned.** Every number in `src/config.js`
   and the wave formula in `src/sim/waves.js` was adjusted until the scripted
   bot in `tools/simulate.mjs` won about 60% of runs. No human has played these
   numbers. Expect some things to be trivially strong or useless.
2. **Rendering is immediate-mode canvas with no art and no audio.** Fine for a
   prototype; a real version needs sprites or a 3-D view, sound, hit feedback,
   and screen shake. `src/ui/render.js` is the file to throw away first.
3. **The side panel is rebuilt from HTML strings** (`src/ui/panel.js`) whenever
   `game.version` changes. It is simple and it works, but it does not scale to a
   bigger UI. Replace with a small component layer or a framework if the UI grows.
4. **Enemy separation is O(n²)** (`separateEnemies` in `sortie.js`). Fine up to
   a few hundred drones. "Massive swarms" in the GDD sense need a spatial grid.
5. **Swarm behaviour is not emergent.** Drones seek a target, weave, and push
   apart. There is no flocking, no coordination, no reaction to losses.
6. **Fixed pads, no free placement, no power grid.** Building only happens at
   night. There are no mid-battle repair or build orders.
7. **Save data is `localStorage` only.** Meta progress lives in one browser.
   An in-progress run is not saved at all: reloading the page ends it.
   Storage may be unavailable in some embedded viewers, in which case Cores
   reset on reload.
8. **One wave formula for every day**, no hand-authored waves, no zone
   modifiers. Day 1 always attacks from the north so the starting turrets see
   action.
9. **Draft pauses the action** (GDD says "instant"). Cards can repeat and stack
   without limit.
10. **Harvest turrets are powered down** with only a line of flavour text to
    justify it. Patrols cannot be fought.
11. **Structure upgrades are flat stat bumps** (three levels, same for every
    type).
12. **Card effects are closures inside `config.js`.** Convenient, but it means
    card state cannot be serialized as-is. Move to effect ids + data before
    adding save/load.
13. **No tests beyond the headless bot.** `npm test` only proves the sim runs
    to completion without exceptions or NaN. No unit tests, no UI tests in the
    repo (the UI was checked by driving it in headless Chromium during
    development, on desktop and phone viewport sizes).
14. **Phone layout is usable, not good.** The map is small and structures are
    hard to tell apart at that size.
15. **Accessibility is minimal.** The canvas has no keyboard path; colour is
    the main way enemy types are told apart.

## Known rough edges

- Enemies outside sensor range are invisible. On days where the swarm comes
  from a side with no radar, the early seconds of a wave show a hostile count
  and nothing on the map. This is intended fog of war, but it needs a better
  tell (edge pings, audio).
- Manual Override on the Pulsar is weak compared with the guns.
- Defender drones never retreat and will chase into a Siege Carrier's escort.
- The Anvil has nothing to do on days without heavy targets.
- In the breach, drones stacked on a blast door are all at the same x, so the
  sentry gun is capped at 2 targets per shot to stop it deleting the stack.
- Selling a structure and rebuilding costs half; there is no undo for a
  mis-click build.

## Questions worth answering while you play

- Do you use Manual Override because it is fun, or only because it is strong?
  Does it feel bad to be zoomed in?
- Does the Harvest make you greedy? Did you ever lose a cargo drone on purpose?
- When the outer ring falls, do you rebuild it or pull in? Is that a choice?
- Does knowing the attack bearing make night planning interesting or solved?
- Is the breach a tense last stand or an annoying delay?
- Would you start a second run to try a different build?

## If you continue: suggested order

1. **Playtest and retune** `config.js` by hand. Keep the bot as a regression
   check, and teach it to use override so it is a better proxy.
2. **Pick the real engine.** The sim is plain data and functions with a single
   `update(game, dt)` entry point and an `actions` table, so it ports directly
   to any engine with a scripting layer, or stays in JS behind a better
   renderer (PixiJS, Three.js).
3. **Make Manual Override a real perspective shift** (the GDD's first/third
   person view). This is the most distinctive idea in the design and the one
   the prototype represents least faithfully.
4. **Swarm AI**: spatial grid, flocking, squad-level target selection, so the
   swarm reacts to where the defence is thin.
5. **Save/load**: serialize `run` (after moving card effects out of closures).
6. **Content**: zones with modifiers, more elites, commander profiles, a real
   tech tree, the 20+ card pool.
7. **Deep-Earth Ops as its own view** with the drill as a system (the
   Dome Keeper / Drill Core half of the pitch is almost entirely absent here).
8. Audio, art, onboarding.

## Tuning reference

Bot results at the time of writing (`node tools/simulate.mjs 60`):
38 wins out of 60, average 5.3 of 6 days survived, 26 breaches in total.
Losses cluster on days 4 to 6. Day 1 was never lost.

Wave size by day (`waveCounts` in `src/sim/waves.js`):

| Day | Drones | Tethers | Lattice | Mother-Wings | Siege Carriers | Bearings |
|---|---|---|---|---|---|---|
| 1 | 26 | 0 | 0 | 0 | 1 | 1 |
| 2 | 46 | 5 | 2 | 0 | 1 | 1 |
| 3 | 70 | 10 | 2 | 1 | 2 | 2 |
| 4 | 98 | 15 | 3 | 1 | 2 | 2 |
| 5 | 130 | 20 | 3 | 2 | 2 | 3 |
| 6 | 166 | 25 | 4 | 2 | 4 | 3 |

Enemy HP also rises 12% per day.

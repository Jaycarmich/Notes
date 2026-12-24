// Game state + the phase state machine + every player action.
// No DOM here: the browser UI (src/ui) and the headless bot (tools/simulate.mjs)
// both drive the game exclusively through `update()` and `actions`.
//
// Phases:  hub -> night* -> sortie -> harvest -> night -> ... -> over
//                              \-> breach -> night (held) | over (lost)
// (*a run starts in a short "Day 1 briefing" night so the player can spend
//   starting scrap before the first wave.)
import { RUN, HATCH, SLOTS, STRUCTURES, STARTING_STRUCTURES, ROOMS, META, BREACH } from './config.js';
import { makeRng } from './rng.js';
import { metaLevel, buyMeta as buyMetaUpgrade } from './meta.js';
import { createWorld, makeStructure, upgradeCost, repairCost, spawnDefender } from './sim/world.js';
import { generateWave } from './sim/waves.js';
import { updateSortie, roomCount, defenderCap } from './sim/sortie.js';
import { startHarvest, updateHarvest, toggleMark, markAll, recallCargo, sealHatch } from './sim/harvest.js';
import { createBreach, updateBreach } from './sim/breach.js';

export function createGame(meta, { onMetaChange = () => {} } = {}) {
  return {
    meta,
    onMetaChange, // called whenever meta should be persisted
    phase: 'hub',
    run: null,
    result: null, // set when a run ends
    paused: false,
    speed: 1,
    selectedSlot: null, // night build UI selection
    version: 0, // bumped on any discrete change; the UI re-renders its action panel when it moves
  };
}

const bump = (game) => { game.version++; };

// ---- run lifecycle ----------------------------------------------------------

export function newRun(game, seed = (Math.random() * 2 ** 31) | 0) {
  const meta = game.meta;
  const hp = HATCH.hp + 50 * metaLevel(meta, 'chassis');
  const run = {
    seed,
    rng: makeRng(seed),
    day: 1,
    scrap: RUN.startScrap + 25 * metaLevel(meta, 'stipend'),
    hatch: { hp, maxHp: hp, shield: HATCH.shield, maxShield: HATCH.shield },
    structures: [],
    rooms: Array(RUN.floors).fill(null),
    // Multipliers changed by draft cards. See CARDS in config.js.
    mods: { damage: 1, rate: 1, range: 1, hp: 1, heat: 1, scrap: 1, shieldRegen: 1, chain: 0, overrideRate: 1.5, mineCharges: 0, defenderDamage: 1, pulsar: 1 },
    cards: [],
    auth: Object.fromEntries(META.upgrades.filter((u) => u.id.startsWith('auth_')).map((u) => [u.id, metaLevel(meta, u.id) > 0])),
    defenderBase: RUN.startDefenders + 2 * metaLevel(meta, 'swarm'),
    defenderBonus: 0,
    defenders: 0,
    pendingDefenders: 0,
    cargo: RUN.startCargo + metaLevel(meta, 'cargo'),
    cargoCap: RUN.startCargo + metaLevel(meta, 'cargo') + 2,
    metaDoors: metaLevel(meta, 'doors'),
    coreHp: BREACH.coreHp, // the drill core. Damage taken in a breach is permanent for the run.
    nextWave: null,
    world: null,
    breach: null,
    lastReport: null, // summary of the day just finished, shown at night
    stats: { kills: 0, scrapHauled: 0, cargoLost: 0, structuresLost: 0, breaches: 0 },
    dirty: false, // sim sets this when something discrete changed; update() turns it into a version bump
  };
  run.defenders = defenderCap(run);
  for (const { slot, type } of STARTING_STRUCTURES) {
    run.structures.push(makeStructure(run, SLOTS.find((s) => s.id === slot), type));
  }
  run.nextWave = generateWave(run.day, run.rng);
  game.run = run;
  game.result = null;
  game.selectedSlot = null;
  game.paused = false;
  game.phase = 'night';
  bump(game);
}

function endRun(game, won) {
  const run = game.run, meta = game.meta;
  const daysSurvived = won ? RUN.days : run.day - 1;
  const cores = daysSurvived + (won ? 3 : 0) + Math.floor((roomCount(run, 'reclaim') * daysSurvived) / 2);
  meta.cores += cores;
  meta.runs++;
  if (won) meta.wins++;
  meta.bestDay = Math.max(meta.bestDay, daysSurvived);
  game.onMetaChange(meta);
  game.result = { won, daysSurvived, cores, stats: run.stats };
  game.phase = 'over';
  bump(game);
}

// ---- main update ------------------------------------------------------------

export function update(game, dt) {
  const run = game.run;
  if (!run || game.paused) return;
  if (game.phase === 'sortie') {
    const hadDraft = !!run.world.draft;
    const out = updateSortie(run, dt);
    if (!!run.world.draft !== hadDraft) bump(game);
    if (out === 'breach') startBreach(game);
    else if (out === 'cleared') beginHarvest(game);
  } else if (game.phase === 'harvest') {
    if (updateHarvest(run, dt) === 'done') endDay(game, false);
  } else if (game.phase === 'breach') {
    const out = updateBreach(run, dt);
    if (out === 'lost') endRun(game, false);
    else if (out === 'held') endDay(game, true);
  }
  if (run.dirty) { run.dirty = false; bump(game); }
}

// ---- phase transitions ------------------------------------------------------

function beginDay(game) {
  const run = game.run;
  run.world = createWorld(run);
  run.world.queue = run.nextWave.queue.map((q) => ({ ...q }));
  run.world.total = run.world.queue.length;
  run.world.bearings = run.nextWave.bearings;
  for (const s of run.structures) {
    s.cd = 0; s.heat = 0; s.overheated = false; s.active = false;
    if (STRUCTURES[s.type].charges) s.charges = STRUCTURES[s.type].charges + run.mods.mineCharges;
  }
  if (roomCount(run, 'foundry')) run.defenders = defenderCap(run); // free dawn refill
  for (let i = 0; i < run.defenders; i++) spawnDefender(run);
  game.selectedSlot = null;
  game.phase = 'sortie';
  bump(game);
}

function beginHarvest(game) {
  startHarvest(game.run);
  game.phase = 'harvest';
  bump(game);
}

function startBreach(game) {
  const run = game.run;
  run.stats.breaches++;
  run.breach = createBreach(run, run.world.enemies.length + run.world.queue.length);
  run.world.override = null;
  game.phase = 'breach';
  bump(game);
}

/** Night falls. `breached` = the day ended in a held corridor instead of a harvest. */
function endDay(game, breached) {
  const run = game.run;
  const h = run.world.harvest;
  run.lastReport = {
    day: run.day, breached,
    kills: run.world.killed,
    collected: h ? h.collected : 0,
    cargoLost: h ? h.lost : 0,
    leftBehind: breached ? 0 : Math.round(run.world.piles.reduce((n, p) => n + p.value, 0)),
  };
  if (breached) {
    run.hatch.hp = Math.round(run.hatch.maxHp * BREACH.hatchRestoreFrac);
    run.breach = null;
  }
  run.world = null;
  if (run.day >= RUN.days) return endRun(game, true); // final cache extracted
  run.day++;
  run.scrap += RUN.dailyStipend;
  run.hatch.shield = run.hatch.maxShield;
  // Worker Bays patch surface structures overnight.
  const frac = roomCount(run, 'barracks') * ROOMS.barracks.repairFrac;
  if (frac) for (const s of run.structures) s.hp = Math.min(s.maxHp, s.hp + (s.maxHp - s.hp) * Math.min(1, frac));
  run.nextWave = generateWave(run.day, run.rng);
  game.phase = 'night';
  bump(game);
}

// ---- helpers used by UI and bot ----------------------------------------------

export const structureAt = (run, slotId) => run.structures.find((s) => s.slotId === slotId);
export const buildOptions = (run, slot) =>
  Object.entries(STRUCTURES).filter(([, d]) => d.ring === slot.ring).map(([type, def]) => ({ type, def, locked: !!def.needsAuth && !run.auth[def.needsAuth] }));
export const hatchRepairCost = (run) => Math.ceil((run.hatch.maxHp - run.hatch.hp) / RUN.hatchHpPerScrap);
export const repairAllCost = (run) => run.structures.reduce((n, s) => n + repairCost(s), 0);
export { upgradeCost, repairCost, roomCount, defenderCap };

function spend(game, cost) {
  if (game.run.scrap < cost) return false;
  game.run.scrap -= cost;
  bump(game);
  return true;
}

// ---- player actions ---------------------------------------------------------
// Every input the player can give, in one place. Each guards its own phase.

export const actions = {
  // hub
  startRun(game) { if (game.phase === 'hub' || game.phase === 'over') newRun(game); },
  toHub(game) { game.phase = 'hub'; game.run = null; bump(game); },
  buyMeta(game, id) { if (buyMetaUpgrade(game.meta, id)) { game.onMetaChange(game.meta); bump(game); } },
  togglePause(game) { game.paused = !game.paused; bump(game); },
  setSpeed(game, s) { game.speed = s; bump(game); },

  // night: surface
  selectSlot(game, slotId) { if (game.phase === 'night') { game.selectedSlot = slotId; bump(game); } },
  build(game, slotId, type) {
    const run = game.run, slot = SLOTS.find((s) => s.id === slotId), def = STRUCTURES[type];
    if (game.phase !== 'night' || !slot || !def || def.ring !== slot.ring || structureAt(run, slotId)) return;
    if (def.needsAuth && !run.auth[def.needsAuth]) return;
    if (spend(game, def.cost)) run.structures.push(makeStructure(run, slot, type));
  },
  upgrade(game, slotId) {
    const s = structureAt(game.run, slotId);
    if (game.phase !== 'night' || !s || s.level >= RUN.maxLevel || !spend(game, upgradeCost(s))) return;
    const frac = s.hp / s.maxHp;
    s.level++;
    s.maxHp = STRUCTURES[s.type].hp * game.run.mods.hp * (1 + 0.3 * (s.level - 1));
    s.hp = s.maxHp * frac;
  },
  repair(game, slotId) {
    const s = structureAt(game.run, slotId);
    if (game.phase === 'night' && s && s.hp < s.maxHp && spend(game, repairCost(s))) s.hp = s.maxHp;
  },
  repairAll(game) {
    const run = game.run;
    if (game.phase === 'night' && repairAllCost(run) > 0 && spend(game, repairAllCost(run))) for (const s of run.structures) s.hp = s.maxHp;
  },
  sell(game, slotId) {
    const run = game.run, s = structureAt(run, slotId);
    if (game.phase !== 'night' || !s) return;
    run.scrap += Math.floor(STRUCTURES[s.type].cost * RUN.sellRefund * (s.hp / s.maxHp));
    run.structures = run.structures.filter((x) => x !== s);
    bump(game);
  },
  repairHatch(game) {
    const run = game.run;
    if (game.phase !== 'night') return;
    const cost = Math.min(hatchRepairCost(run), run.scrap);
    if (cost <= 0) return;
    run.scrap -= cost;
    run.hatch.hp = Math.min(run.hatch.maxHp, run.hatch.hp + cost * RUN.hatchHpPerScrap);
    bump(game);
  },

  // night: underground
  buildRoom(game, floor, type) {
    const run = game.run;
    if (game.phase !== 'night' || run.rooms[floor] || !ROOMS[type]) return;
    if (spend(game, ROOMS[type].cost)) {
      run.rooms[floor] = type;
      if (type === 'foundry') run.defenders = defenderCap(run);
    }
  },
  fabricate(game, kind) {
    const run = game.run;
    if (game.phase !== 'night') return;
    if (kind === 'defender' && run.defenders < defenderCap(run) && spend(game, RUN.defenderCost)) run.defenders++;
    if (kind === 'cargo' && run.cargo < run.cargoCap && spend(game, RUN.cargoCost)) run.cargo++;
  },
  beginDay(game) { if (game.phase === 'night') beginDay(game); },

  // sortie
  setRally(game, x, y) { if (game.phase === 'sortie' && game.run.world.override == null) { game.run.world.rally = { x, y }; } },
  enterOverride(game, structId) {
    const run = game.run;
    if (game.phase !== 'sortie') return;
    const s = run.structures.find((q) => q.id === structId);
    if (s && STRUCTURES[s.type].manual) { run.world.override = s.id; run.world.firing = false; bump(game); }
  },
  exitOverride(game) {
    if (game.phase === 'sortie' && game.run.world.override != null) { game.run.world.override = null; game.run.world.firing = false; bump(game); }
  },
  aim(game, x, y, firing) {
    const w = game.run?.world;
    if (game.phase === 'sortie' && w) { w.aim.x = x; w.aim.y = y; if (firing != null) w.firing = firing; }
  },
  pickCard(game, index) {
    const run = game.run, w = run?.world;
    if (game.phase !== 'sortie' || !w?.draft || !w.draft[index]) return;
    const card = w.draft[index];
    card.apply(run);
    run.cards.push(card.id);
    w.draft = null;
    bump(game);
  },

  // harvest
  toggleMark(game, pileId) { if (game.phase === 'harvest') { toggleMark(game.run, pileId); bump(game); } },
  markAll(game) { if (game.phase === 'harvest') { markAll(game.run); bump(game); } },
  recall(game) { if (game.phase === 'harvest') { recallCargo(game.run); bump(game); } },
  seal(game) { if (game.phase === 'harvest') sealHatch(game.run); },

  // breach
  breachAim(game, x, firing) {
    const b = game.run?.breach;
    if (game.phase === 'breach' && b) { b.aimX = x; if (firing != null) b.firing = firing; }
  },
};

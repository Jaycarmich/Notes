// =============================================================================
// ALL TUNING DATA LIVES HERE.
// Nothing in this file touches the DOM or game state except the small
// `apply(run)` lambdas on cards. If you want to rebalance, add an enemy, add a
// turret, or add a card, this is the only file you should need for the data
// (behaviour for a new `weapon` / `behavior` id goes in src/sim/sortie.js).
// PROTOTYPE: every number here is a first guess tuned by a headless bot
// (tools/simulate.mjs), not by human playtesting.
// =============================================================================

const TAU = Math.PI * 2;

/** World units. The battlefield is a disc centred on the hatch at (0,0). */
export const FIELD = { inner: 130, mid: 260, outer: 400, spawn: 470, radius: 490 };

export const RUN = {
  days: 6, // GDD says ~10 days per zone; shortened so one run is ~15 minutes.
  startScrap: 70,
  dailyStipend: 20, // "core samples" from the drill each night
  startDefenders: 6,
  startCargo: 2,
  floors: 4, // buildable underground floors
  defenderCost: 6,
  cargoCost: 12,
  hatchHpPerScrap: 4,
  sellRefund: 0.5,
  maxLevel: 3,
  firstWaveDelay: 6,
  enemyHpPerDay: 0.12, // +12% enemy HP per day after day 1
};

export const HATCH = { hp: 300, shield: 60, shieldRegen: 6, shieldDelay: 5, sensor: 270, radius: 20 };

// ----------------------------------------------------------------------------
// Build slots. PROTOTYPE: fixed pads per ring instead of free placement.
// ----------------------------------------------------------------------------
function ringSlots(ring, count, r, offset) {
  return Array.from({ length: count }, (_, i) => {
    const angle = offset + (i * TAU) / count;
    return { id: `${ring}${i}`, ring, angle, x: Math.cos(angle) * r, y: Math.sin(angle) * r };
  });
}
export const SLOTS = [
  ...ringSlots('outer', 8, 330, -Math.PI / 2),
  ...ringSlots('mid', 8, 195, -Math.PI / 2 + Math.PI / 8),
  ...ringSlots('inner', 6, 80, -Math.PI / 2),
];
export const RING_NAMES = { outer: 'Horizon', mid: 'Choke', inner: 'Inner Ring' };

// ----------------------------------------------------------------------------
// Surface structures. `weapon` selects the behaviour in sim/sortie.js.
// `manual: true` means the player can jack in (Manual Override).
// `needsAuth` gates the blueprint behind a meta upgrade id.
// ----------------------------------------------------------------------------
export const STRUCTURES = {
  radar: {
    name: 'Radar Node', ring: 'outer', cost: 25, hp: 90, sensor: 240, weapon: null,
    desc: 'Reveals hostiles in a wide radius. Turrets cannot shoot what nobody sees.',
  },
  flak: {
    name: 'Sky Sentinel Flak', ring: 'outer', cost: 50, hp: 150, range: 190, damage: 12, splash: 38,
    rate: 1.2, heatPerShot: 0.12, coolRate: 0.08, resumeAt: 0.25, weapon: 'flak', manual: true,
    desc: 'Area bursts that thin dense clouds. Overheats on auto. Override it to place bursts and run cooler.',
  },
  anvil: {
    name: 'Anvil Interceptor', ring: 'outer', cost: 60, hp: 120, range: 340, damage: 220, rate: 0.22,
    weapon: 'anvil',
    desc: 'Silo that launches homing rams at heavy targets only (Mother-Wings, Siege Carriers).',
  },
  mg: {
    name: 'MG Turret', ring: 'mid', cost: 30, hp: 120, range: 135, damage: 4, rate: 6, accuracy: 0.7,
    weapon: 'gun', manual: true,
    desc: 'Cheap automatic gun. Workhorse of the Choke.',
  },
  mines: {
    name: 'Minefield', ring: 'mid', cost: 20, hp: 1, charges: 8, damage: 26, splash: 42, fieldRadius: 60,
    rate: 2, weapon: 'mines', untargetable: true,
    desc: 'Charges detonate under anything that crosses. Restocks every night.',
  },
  ciws: {
    name: 'CIWS', ring: 'inner', cost: 55, hp: 160, range: 125, damage: 3.5, rate: 14, accuracy: 0.85,
    weapon: 'gun', manual: true,
    desc: 'Very fast last-ditch gun protecting the hatch.',
  },
  pulsar: {
    name: 'Pulsar Emitter', ring: 'inner', cost: 65, hp: 120, range: 185, halfAngle: 0.6, jam: 1.5,
    turnRate: 1.2, pileupDps: 14, weapon: 'pulsar', manual: true, needsAuth: 'auth_pulsar',
    desc: 'Microwave cone. Jammed drones lose navigation and grind into each other. Tether drones are immune.',
  },
};

/** Structures already on the surface on Day 1. */
export const STARTING_STRUCTURES = [
  { slot: 'outer0', type: 'radar' },
  { slot: 'outer1', type: 'flak' },
  { slot: 'mid0', type: 'mg' },
  { slot: 'mid7', type: 'mg' },
  { slot: 'inner0', type: 'ciws' },
];

/** Per-level multipliers for structure upgrades (level 1..RUN.maxLevel). */
export const LEVEL = { damage: 0.4, range: 0.1, hp: 0.3, costMul: 0.8 };

/** Bonuses while a turret is under Manual Override (GDD section 4). */
export const OVERRIDE = { rate: 1.5, range: 1.3, pierce: 4, flakDamage: 1.25, flakHeat: 0.6, zoom: 1.9, beamWidth: 6 };

// ----------------------------------------------------------------------------
// Enemies. `behavior` selects steering/targeting in sim/sortie.js.
// ----------------------------------------------------------------------------
export const ENEMIES = {
  drone: {
    name: 'Swarm Drone', hp: 10, speed: 55, damage: 5, radius: 4, aggro: 75, scrap: 1, behavior: 'swarm',
    desc: 'Kamikaze. Half of them peel off to hit nearby structures and defender drones.',
  },
  micro: {
    name: 'Micro-FPV', hp: 3, speed: 90, damage: 4, radius: 2.5, aggro: 40, scrap: 0.25, behavior: 'swarm',
    desc: 'Released by Mother-Wings.',
  },
  tether: {
    name: 'Tether Drone', hp: 16, speed: 78, damage: 16, radius: 4, scrap: 2, behavior: 'hatch', ewImmune: true,
    desc: 'Wire-guided. Immune to jamming, ignores decoys, flies straight at the hatch.',
  },
  lattice: {
    name: 'Lattice-Breaker', hp: 22, speed: 66, damage: 35, radius: 5, aggro: 120, scrap: 3, behavior: 'radar',
    desc: 'Hunts radar nodes to blind you.',
  },
  mother: {
    name: 'Mother-Wing', hp: 150, speed: 48, damage: 40, radius: 11, scrap: 8, behavior: 'mother', heavy: true,
    splitInto: 24,
    desc: 'Splits into a cloud of micro-FPVs when it reaches the Choke. Kill it early.',
  },
  heavy: {
    name: 'Siege Carrier', hp: 320, speed: 20, damage: 10, radius: 13, scrap: 20, behavior: 'siege', heavy: true,
    armor: 0.5, range: 120, rate: 0.7, elite: true,
    desc: 'ELITE. Armoured (auto-fire does half damage), shells structures from range. Drops a draft card.',
  },
  // Harvest-phase cleanup patrol. Never appears in sorties.
  hunter: { name: 'Cleanup Patrol', hp: 30, speed: 105, damage: 0, radius: 5, scrap: 0, behavior: 'hunter' },
};

// ----------------------------------------------------------------------------
// Underground rooms (Deep-Earth Ops).
// ----------------------------------------------------------------------------
export const ROOMS = {
  foundry: {
    name: 'Fabrication Foundry', short: 'Foundry', cost: 60, defenderCap: 4, rebuildEvery: 7,
    desc: '+4 defender drone cap. Rebuilds lost defenders during the sortie and for free at dawn.',
  },
  signal: {
    name: 'Signal Isolation Chamber', short: 'Signal', cost: 45,
    desc: 'Reveals tomorrow\'s swarm composition and attack bearings.',
  },
  reclaim: {
    name: 'Reclamation Pit', short: 'Reclaim', cost: 50, scrapMul: 0.3,
    desc: '+30% scrap from everything hauled home. +1 Core at the end of the run per 2 days survived.',
  },
  barracks: {
    name: 'Worker Bay', short: 'Workers', cost: 40, workers: 3, repairFrac: 0.2,
    desc: '+3 bipedal workers for a hallway breach. Workers also patch 20% of structure damage each night.',
  },
  door: {
    name: 'Blast Door', short: 'Door', cost: 30,
    desc: '+1 blast door in the breach corridor.',
  },
};

// ----------------------------------------------------------------------------
// Breach (hallway last stand).
// ----------------------------------------------------------------------------
export const BREACH = {
  length: 1000, coreHp: 100, baseWorkers: 4, baseDoors: 1, doorHp: 200, workerHp: 30,
  workerRange: 300, workerDamage: 4, workerRate: 2.5, workerAccuracy: 0.8,
  enemyHp: 12, enemySpeed: [55, 75], enemyDoorDps: 6, enemyWorkerDamage: 30, enemyCoreDamage: 12,
  baseCount: 50, countPerDay: 20, leftoverFactor: 0.5, spawnWindow: 22,
  gunDamage: 7, gunRate: 4, gunRadius: 24, gunMaxTargets: 2,
  hatchRestoreFrac: 0.4, // hatch HP given back if the corridor holds
};

// ----------------------------------------------------------------------------
// Harvest.
// ----------------------------------------------------------------------------
export const HARVEST = {
  patrolAt: 28, // seconds until cleanup patrols arrive
  forceSealAfter: 40, // seconds after patrol arrival before the hatch auto-seals
  cargoSpeed: 95, cargoLoadedSpeed: 70,
  hunterEvery: 4, mergeRadius: 45,
};

// ----------------------------------------------------------------------------
// Draft cards. `apply` mutates the run. Stackable; the same card can be drawn again.
// run.mods fields are defined in game.js (newRun).
// ----------------------------------------------------------------------------
export const CARDS = [
  { id: 'rate', name: 'Overclocked Feeds', desc: '+20% turret fire rate.', apply: (r) => { r.mods.rate *= 1.2; } },
  { id: 'dmg', name: 'Tungsten Cores', desc: '+25% turret damage.', apply: (r) => { r.mods.damage *= 1.25; } },
  { id: 'range', name: 'Extended Optics', desc: '+15% turret range and sensor radius.', apply: (r) => { r.mods.range *= 1.15; } },
  { id: 'swarm', name: 'Swarm Reinforcements', desc: '+3 defender drones, delivered now.', apply: (r) => { r.defenderBonus += 3; r.defenders += 3; r.pendingDefenders += 3; } },
  { id: 'weld', name: 'Field Welders', desc: 'Repair every structure by 50% and the hatch by 80.', apply: (r) => { for (const s of r.structures) s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.5); r.hatch.hp = Math.min(r.hatch.maxHp, r.hatch.hp + 80); } },
  { id: 'cryo', name: 'Cryo Loop', desc: 'Flak batteries build 40% less heat.', apply: (r) => { r.mods.heat *= 0.6; } },
  { id: 'salvage', name: 'Salvage Protocol', desc: '+30% scrap from the Harvest.', apply: (r) => { r.mods.scrap += 0.3; } },
  { id: 'cap', name: 'Capacitor Bank', desc: '+40 hatch shield, recharges 50% faster.', apply: (r) => { r.hatch.maxShield += 40; r.hatch.shield += 40; r.mods.shieldRegen *= 1.5; } },
  { id: 'chain', name: 'Chain Detonation', desc: 'Destroyed drones explode, damaging neighbours.', apply: (r) => { r.mods.chain += 6; } },
  { id: 'uplink', name: 'Neural Uplink', desc: 'Manual Override fire-rate bonus +50% more.', apply: (r) => { r.mods.overrideRate += 0.5; } },
  { id: 'layer', name: 'Mine Layer', desc: 'Every minefield gains 6 charges, now and each day.', apply: (r) => { r.mods.mineCharges += 6; for (const s of r.structures) if (s.type === 'mines') s.charges += 6; } },
  { id: 'hk', name: 'Hunter-Killer Firmware', desc: 'Defender drones deal +50% damage.', apply: (r) => { r.mods.defenderDamage *= 1.5; } },
  { id: 'plate', name: 'Hardened Plating', desc: 'Structures gain +30% max HP.', apply: (r) => { r.mods.hp *= 1.3; for (const s of r.structures) { s.maxHp *= 1.3; s.hp *= 1.3; } } },
  { id: 'wide', name: 'Wideband Jammer', desc: 'Pulsar cones are 30% wider and jam twice as long.', needsAuth: 'auth_pulsar', apply: (r) => { r.mods.pulsar *= 1.3; } },
];

/** Defender drone stats (the "personal swarm"). */
export const DEFENDER = { hp: 18, speed: 130, range: 55, damage: 3, rate: 3, engageRadius: 120, radius: 4 };

// ----------------------------------------------------------------------------
// Metaprogression (persists between runs, bought with Cores in the hub).
// ----------------------------------------------------------------------------
export const META = {
  startingCores: 2,
  upgrades: [
    { id: 'auth_pulsar', name: 'Authorize: Pulsar Emitter', max: 1, cost: [2], desc: 'Unlocks the Pulsar blueprint and its draft card.' },
    { id: 'chassis', name: 'Bunker Chassis', max: 3, cost: [2, 3, 4], desc: '+50 hatch HP per level.' },
    { id: 'swarm', name: 'Starter Swarm', max: 3, cost: [1, 2, 3], desc: '+2 defender drones on Day 1 per level.' },
    { id: 'cargo', name: 'Cargo Bay', max: 2, cost: [2, 3], desc: '+1 cargo drone on Day 1 per level.' },
    { id: 'stipend', name: 'Stockpile', max: 3, cost: [1, 2, 3], desc: '+25 starting scrap per level.' },
    { id: 'doors', name: 'Reinforced Blast Doors', max: 2, cost: [2, 3], desc: '+1 blast door in every breach per level.' },
  ],
};

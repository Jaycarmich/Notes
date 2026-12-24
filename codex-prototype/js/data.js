// Static game definitions. Tune numbers here.
const PHASE = Object.freeze({
  WARPING_IN: 'WARPING_IN',
  PASSIVE_MINING: 'PASSIVE_MINING',
  PASSIVE_MINING_HOLD: 'PASSIVE_MINING_HOLD',
  SWARM_ALERT: 'SWARM_ALERT',
  GUARDIAN_BOSS: 'GUARDIAN_BOSS',
  EMERGENCY_RETREAT: 'EMERGENCY_RETREAT',
  SECTOR_CLEARED: 'SECTOR_CLEARED',
});

const TRANSITIONS = {
  WARPING_IN: ['PASSIVE_MINING'],
  PASSIVE_MINING: ['SWARM_ALERT', 'PASSIVE_MINING_HOLD', 'EMERGENCY_RETREAT'],
  SWARM_ALERT: ['PASSIVE_MINING', 'PASSIVE_MINING_HOLD', 'EMERGENCY_RETREAT'],
  PASSIVE_MINING_HOLD: ['GUARDIAN_BOSS', 'EMERGENCY_RETREAT', 'WARPING_IN'],
  GUARDIAN_BOSS: ['SECTOR_CLEARED', 'EMERGENCY_RETREAT'],
  EMERGENCY_RETREAT: ['PASSIVE_MINING', 'PASSIVE_MINING_HOLD'],
  SECTOR_CLEARED: ['WARPING_IN'],
};

const PHASE_LABEL = {
  WARPING_IN: 'Warping in',
  PASSIVE_MINING: 'Passive mining',
  PASSIVE_MINING_HOLD: 'Mining hold',
  SWARM_ALERT: 'Swarm alert',
  GUARDIAN_BOSS: 'Guardian engaged',
  EMERGENCY_RETREAT: 'Emergency retreat',
  SECTOR_CLEARED: 'Sector cleared',
};

const capAt = lv => 10 + 4 * lv + Math.floor(0.4 * lv * lv);

// Tier 1, bought with Scrap Credits, reset every system.
const T1 = {
  cap:    { name: 'Max Drone Capacity',     base: 10, fx: lv => capAt(lv) + ' drones' },
  fab:    { name: 'Fabrication Cooldown',   base: 15, fx: lv => (2.2 * Math.pow(0.88, lv)).toFixed(2) + ' s' },
  shield: { name: 'Shield Max Radius',      base: 20, fx: lv => Math.min(240, 110 + 7 * lv) + ' m · ' + Math.round(100 * (1 + 0.25 * lv)) + ' sp' },
  pd:     { name: 'Point-Defense Rotation', base: 15, fx: lv => (1.2 + 0.4 * lv).toFixed(1) + ' rad/s' },
};

// Tier 2, bought with Refined Isotopes, permanent. Gated by systems cleared.
const T2 = {
  hull:   { name: 'Base Hull Density',       base: 20, fx: lv => '+' + 25 * lv + '% hull' },
  engine: { name: 'Sub-Warp Engine Tuning',  base: 25, fx: lv => '+' + 10 * lv + '% drone speed' },
  yield:  { name: 'Isotope Refining Yield',  base: 30, fx: lv => '+' + 20 * lv + '% isotopes' },
};

const MODULES = {
  flak:    { name: 'Flak Controller',  desc: 'Point-defense damage +60%, fire rate +30%' },
  armor:   { name: 'Armor Plates',     desc: 'Hull +40%' },
  rails:   { name: 'Overclocked Rails', desc: 'Drone damage +35%, fabrication 15% slower' },
  cryo:    { name: 'Cryo Insulation',  desc: 'Negates Cryo-Nebula. Drone speed +10%' },
  rad:     { name: 'Rad Shielding',    desc: 'Negates Solar Radiation. Shield regen +20%' },
  faraday: { name: 'Faraday Lattice',  desc: 'Negates Ion Storm' },
  magnet:  { name: 'Salvage Magnet',   desc: 'Scrap income +40%' },
};
const MODULE_DROPS = ['cryo', 'rad', 'faraday', 'rails', 'magnet'];

const AFFLICTIONS = {
  NONE:  { name: 'Clear space',     color: '#8fb4c8', counter: null,      desc: 'No hazard' },
  CRYO:  { name: 'Cryo-Nebula',     color: '#6fe9ff', counter: 'cryo',    desc: 'Drone speed -35%, fabrication 40% slower' },
  SOLAR: { name: 'Solar Radiation', color: '#ffb13d', counter: 'rad',     desc: 'Shield regen -60%, shield takes +30% damage' },
  ION:   { name: 'Ion Storm',       color: '#b58cff', counter: 'faraday', desc: 'Point-defense -60%, drone damage -15%' },
};
const AFFLICTION_ORDER = ['NONE', 'CRYO', 'SOLAR', 'ION'];

// Rogue-lite draft cards. They last for the current solar system only.
const CARDS = {
  hive:     { name: 'Hive Surge',      desc: 'Drone capacity +50%' },
  lenses:   { name: 'Focused Lenses',  desc: 'Drone damage +40%' },
  veins:    { name: 'Rich Veins',      desc: 'Mining scrap +60%' },
  reactive: { name: 'Reactive Shield', desc: 'Shield regen x2' },
  fastfab:  { name: 'Fast Fabricators', desc: 'Fabrication cooldown -40%' },
  bounty:   { name: 'Bounty Contract', desc: 'Scrap from kills x2' },
  twin:     { name: 'Twin Turrets',    desc: 'Point-defense damage x2' },
  glass:    { name: 'Glass Cannon',    desc: 'Drone damage x2, hull -30%' },
};

// Dark Matter tech tree. Each node unlocks once the one before it has a level.
const TECH = [
  { id: 'swarm',   name: 'Swarm Doctrine',    base: 3, desc: 'Drone damage +25% per level' },
  { id: 'salvage', name: 'Salvage Protocols', base: 3, desc: 'Scrap income +25% per level' },
  { id: 'drill',   name: 'Deep Core Drills',  base: 4, desc: 'Mining haul +25% per level' },
  { id: 'fab',     name: 'Auto-Fabricators',  base: 5, desc: 'Capacity +4, fabrication 8% faster per level' },
  { id: 'payload', name: 'Squadron Payload',  base: 8, desc: 'Drone payload +10% per level' },
];

// Anomalies: click one in the arena for a 30 second hyper-charge.
const ANOMALIES = {
  OVERDRIVE: { name: 'Overdrive',     color: '#ff5df0', desc: 'Drone damage x2' },
  SURGE:     { name: 'Harvest Surge', color: '#ffb13d', desc: 'Mining and salvage x3' },
  RAPIDFAB:  { name: 'Rapid Fab',     color: '#5dffa0', desc: 'Fabrication x4' },
  AEGIS:     { name: 'Aegis',         color: '#4de3ff', desc: 'Shield regen x6, +50% shield now' },
};

const ENEMIES = {
  dart:   { hp: 6,  spd: 55, dmg: 6, r: 6,  scrap: 1, flak: 0.01 },
  brute:  { hp: 45, spd: 22, dmg: 4, r: 11, scrap: 5, flak: 0.04 },
  lancer: { hp: 16, spd: 38, dmg: 5, r: 8,  scrap: 3, flak: 0.03 },
};
const BOSS_BASE_HP = 4000;
const PLANET_Y = 300;

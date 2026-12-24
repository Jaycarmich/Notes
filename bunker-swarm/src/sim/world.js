// The surface "world": everything that exists for one day's Sortie + Harvest.
// Pure data + helpers. No DOM. Persistent things (structures, hatch, scrap)
// live on `run`; per-day things (enemies, drones in flight, scrap piles) live here.
import { ENEMIES, STRUCTURES, HATCH, DEFENDER, HARVEST, LEVEL, RUN } from '../config.js';

export function createWorld(run) {
  const w = {
    t: 0,
    nextId: 1,
    enemies: [],
    defenders: [],
    cargo: [],
    missiles: [],
    piles: [],
    fx: [], // purely visual: tracers, explosions
    queue: [], // pending spawns, sorted by time: {t, type, angle}
    rally: { x: 0, y: -70 }, // where the defender swarm holds
    override: null, // id of the structure the player is jacked into
    aim: { x: 0, y: 0 },
    firing: false,
    draftsOwed: 0,
    draft: null, // array of card defs while the draft overlay is open
    foundryTimer: 0,
    sinceHatchHit: 99,
    killed: 0,
    total: 0,
    harvest: null,
  };
  return w;
}

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function addFx(w, fx) {
  if (w.fx.length < 400) w.fx.push(fx);
}
export const tracer = (w, x1, y1, x2, y2, color = '#9ff') => addFx(w, { kind: 'tracer', x1, y1, x2, y2, color, ttl: 0.07, life: 0.07 });
export const boom = (w, x, y, r, color = '#fa4') => addFx(w, { kind: 'boom', x, y, r, color, ttl: 0.35, life: 0.35 });

export function updateFx(w, dt) {
  for (const f of w.fx) f.ttl -= dt;
  w.fx = w.fx.filter((f) => f.ttl > 0);
}

export function spawnEnemy(run, type, x, y) {
  const w = run.world;
  const def = ENEMIES[type];
  const hp = def.hp * (1 + RUN.enemyHpPerDay * (run.day - 1));
  const e = {
    id: w.nextId++, kind: 'enemy', type, x, y, vx: 0, vy: 0, hp, maxHp: hp,
    sx: x, sy: y, // spawn point (tether cable is drawn back to here)
    target: null, // null = the hatch
    retarget: run.rng.next() * 0.4,
    aggroMul: run.rng.chance(0.35) ? 1 : 0.3, // ~1 in 3 drones peel off to attack structures/defenders
    phase: run.rng.next() * 6.28,
    jam: 0, jamAngle: 0, fireCd: 1, flash: 0, detected: false, dead: false, killed: false, reaped: false,
  };
  w.enemies.push(e);
  return e;
}

export function hurtEnemy(e, dmg) {
  if (e.dead) return;
  e.hp -= dmg;
  e.flash = 0.08;
  if (e.hp <= 0) { e.dead = true; e.killed = true; }
}

/** Damage enemies in a radius. `armorPierce` ignores the `armor` stat. */
export function splash(w, x, y, radius, dmg, armorPierce = false) {
  const r2 = radius * radius;
  for (const e of w.enemies) {
    if (e.dead) continue;
    const dx = e.x - x, dy = e.y - y;
    if (dx * dx + dy * dy <= r2) hurtEnemy(e, armorPierce ? dmg : dmg * (1 - (ENEMIES[e.type].armor || 0)));
  }
}

export function damageHatch(run, dmg) {
  const h = run.hatch;
  run.world.sinceHatchHit = 0;
  const absorbed = Math.min(h.shield, dmg);
  h.shield -= absorbed;
  h.hp = Math.max(0, h.hp - (dmg - absorbed));
}

/** Add scrap to a nearby pile or start a new one. */
export function dropScrap(w, x, y, value, elite) {
  if (value <= 0) return;
  for (const p of w.piles) {
    if (Math.hypot(p.x - x, p.y - y) < HARVEST.mergeRadius) {
      p.value += value;
      p.elite = p.elite || elite;
      return;
    }
  }
  w.piles.push({ id: w.nextId++, x, y, value, elite: !!elite, marked: false, markOrder: 0, claimedBy: null });
}

// ---- structures -------------------------------------------------------------

export function makeStructure(run, slot, type) {
  const def = STRUCTURES[type];
  const maxHp = def.hp * run.mods.hp;
  return {
    id: slot.id, kind: 'structure', type, slotId: slot.id, x: slot.x, y: slot.y, radius: 9,
    hp: maxHp, maxHp, level: 1, cd: 0, heat: 0, overheated: false,
    angle: slot.angle, charges: (def.charges || 0) + (def.charges ? run.mods.mineCharges : 0),
    active: false, dead: false,
  };
}

/** Effective stats for a structure after level and card modifiers. */
export function effective(run, s) {
  const def = STRUCTURES[s.type];
  const lv = s.level - 1;
  return {
    damage: (def.damage || 0) * (1 + LEVEL.damage * lv) * run.mods.damage,
    range: (def.range || 0) * (1 + LEVEL.range * lv) * run.mods.range,
    sensor: (def.sensor || (def.range || 0) * 0.6) * (1 + LEVEL.range * lv) * run.mods.range,
    rate: (def.rate || 0) * run.mods.rate,
  };
}

export const upgradeCost = (s) => Math.round(STRUCTURES[s.type].cost * s.level * LEVEL.costMul);
export const repairCost = (s) => Math.ceil((1 - s.hp / s.maxHp) * STRUCTURES[s.type].cost * 0.5);

export function spawnDefender(run) {
  const w = run.world;
  const a = run.rng.next() * 6.28;
  w.defenders.push({
    id: w.nextId++, kind: 'defender', x: Math.cos(a) * 12, y: Math.sin(a) * 12, vx: 0, vy: 0,
    hp: DEFENDER.hp, radius: DEFENDER.radius, cd: 0, phase: a, target: null, retarget: 0, dead: false,
  });
}

export const hatchSensor = (run) => HATCH.sensor * run.mods.range;

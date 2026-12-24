// Phase 2: The Harvest. Timed scavenging with cargo drones.
// The player marks scrap piles; idle cargo drones fetch marked piles in the
// order they were marked. After HARVEST.patrolAt seconds, cleanup patrols
// arrive and hunt any cargo drone still outside. Staying out is the gamble.
// Returns 'done' when the hatch is sealed, else null.
// PROTOTYPE: turrets are powered down during the harvest (otherwise patrols are
// no threat) and the GDD's "bipedal chassis" haulers are not modelled.
import { ENEMIES, HARVEST, FIELD } from '../config.js';
import { boom, updateFx } from './world.js';

export function startHarvest(run) {
  const w = run.world;
  w.enemies = [];
  w.missiles = [];
  w.defenders = [];
  w.override = null;
  w.firing = false;
  w.harvest = { t: 0, spawnCd: 0, recalled: false, sealed: false, collected: 0, lost: 0, markCounter: 0 };
  w.cargo = Array.from({ length: run.cargo }, (_, i) => ({
    id: w.nextId++, x: 0, y: 0, state: 'idle', pile: null, load: 0, elite: false, dead: false, phase: i,
  }));
}

export function toggleMark(run, pileId) {
  const w = run.world, h = w.harvest;
  const p = w.piles.find((q) => q.id === pileId);
  if (!p || h.recalled) return;
  p.marked = !p.marked;
  p.markOrder = ++h.markCounter;
}

export function markAll(run) {
  const w = run.world, h = w.harvest;
  if (h.recalled) return;
  // Nearest first, so "mark all" is a sane default route.
  const sorted = [...w.piles].sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  for (const p of sorted) if (!p.marked) { p.marked = true; p.markOrder = ++h.markCounter; }
}

export function recallCargo(run) {
  const w = run.world;
  w.harvest.recalled = true;
  for (const p of w.piles) { p.marked = false; p.claimedBy = null; }
  for (const c of w.cargo) if (c.state === 'out') { c.state = 'back'; c.pile = null; }
}

export const cargoOutside = (w) => w.cargo.filter((c) => !c.dead && c.state !== 'idle').length;

export function sealHatch(run) {
  const w = run.world, h = w.harvest;
  // Anything still outside when the hatch seals is gone for good.
  for (const c of w.cargo) if (!c.dead && c.state !== 'idle') loseCargo(run, c);
  h.sealed = true;
}

function loseCargo(run, c) {
  const w = run.world;
  c.dead = true;
  if (c.pile) c.pile.claimedBy = null;
  run.cargo = Math.max(0, run.cargo - 1);
  run.stats.cargoLost++;
  w.harvest.lost++;
  boom(w, c.x, c.y, 14, '#6f9');
  run.dirty = true;
}

function moveToward(o, x, y, speed, dt) {
  const dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy);
  if (d <= speed * dt) { o.x = x; o.y = y; return true; }
  o.x += (dx / d) * speed * dt;
  o.y += (dy / d) * speed * dt;
  return false;
}

export function updateHarvest(run, dt) {
  const w = run.world, h = w.harvest;
  if (h.sealed) return 'done';
  h.t += dt;

  for (const c of w.cargo) {
    if (c.dead) continue;
    if (c.state === 'idle') {
      if (h.recalled) continue;
      const next = w.piles.filter((p) => p.marked && !p.claimedBy).sort((a, b) => a.markOrder - b.markOrder)[0];
      if (next) { next.claimedBy = c.id; c.pile = next; c.state = 'out'; run.dirty = true; }
    } else if (c.state === 'out') {
      if (!c.pile || !c.pile.marked) { if (c.pile) c.pile.claimedBy = null; c.pile = null; c.state = 'back'; continue; }
      if (moveToward(c, c.pile.x, c.pile.y, HARVEST.cargoSpeed, dt)) {
        c.load = c.pile.value; c.elite = c.pile.elite;
        w.piles = w.piles.filter((p) => p !== c.pile);
        c.pile = null; c.state = 'back';
        run.dirty = true;
      }
    } else if (c.state === 'back') {
      if (moveToward(c, 0, 0, c.load ? HARVEST.cargoLoadedSpeed : HARVEST.cargoSpeed, dt)) {
        if (c.load) {
          const gain = Math.round(c.load * run.mods.scrap);
          run.scrap += gain; h.collected += gain; run.stats.scrapHauled += gain;
        }
        c.load = 0; c.elite = false; c.state = 'idle';
        run.dirty = true;
      }
    }
  }

  // Cleanup patrols.
  if (h.t >= HARVEST.patrolAt) {
    h.spawnCd -= dt;
    if (h.spawnCd <= 0) {
      h.spawnCd = HARVEST.hunterEvery;
      const n = 1 + Math.floor((h.t - HARVEST.patrolAt) / 8);
      for (let i = 0; i < n; i++) {
        const a = run.rng.next() * 6.28;
        w.enemies.push({ id: w.nextId++, kind: 'enemy', type: 'hunter', x: Math.cos(a) * FIELD.spawn, y: Math.sin(a) * FIELD.spawn, vx: 0, vy: 0, hp: 1, maxHp: 1, detected: true, phase: a, flash: 0, jam: 0 });
      }
    }
    const speed = ENEMIES.hunter.speed;
    for (const e of w.enemies) {
      let prey = null, best = Infinity;
      for (const c of w.cargo) {
        if (c.dead || c.state === 'idle') continue;
        const d = Math.hypot(c.x - e.x, c.y - e.y);
        if (d < best) { best = d; prey = c; }
      }
      if (prey) {
        const px = e.x, py = e.y;
        moveToward(e, prey.x, prey.y, speed, dt);
        e.vx = (e.x - px) / dt; e.vy = (e.y - py) / dt;
        if (best < 9) loseCargo(run, prey);
      } else {
        // Nothing to chase: circle the field.
        e.phase += dt * 0.5;
        const px = e.x, py = e.y;
        moveToward(e, Math.cos(e.phase) * 200, Math.sin(e.phase) * 200, speed * 0.6, dt);
        e.vx = (e.x - px) / dt; e.vy = (e.y - py) / dt;
      }
    }
  }
  w.cargo = w.cargo.filter((c) => !c.dead);
  updateFx(w, dt);

  const allHome = cargoOutside(w) === 0;
  // Auto-seal when there is nothing left to decide.
  if (allHome && (h.recalled || w.piles.length === 0)) { h.sealed = true; return 'done'; }
  if (h.t > HARVEST.patrolAt + HARVEST.forceSealAfter) { sealHatch(run); return 'done'; }
  return null;
}

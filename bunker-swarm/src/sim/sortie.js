// Phase 1: The Sortie. Real-time surface defence.
// One function per system, called in a fixed order from updateSortie().
// Returns 'breach' (hatch destroyed), 'cleared' (wave dead) or null (keep going).
import { ENEMIES, STRUCTURES, FIELD, HATCH, DEFENDER, OVERRIDE, ROOMS, RUN, CARDS } from '../config.js';
import {
  spawnEnemy, hurtEnemy, splash, damageHatch, dropScrap, effective, spawnDefender, hatchSensor,
  tracer, boom, updateFx,
} from './world.js';
import { spawnPoint } from './waves.js';

export function updateSortie(run, dt) {
  const w = run.world;
  if (w.draft) return null; // game is paused while the player picks a card
  w.t += dt;
  spawnFromQueue(run, w);
  updateSensors(run, w);
  updateEnemies(run, w, dt);
  separateEnemies(run, w, dt);
  updateStructures(run, w, dt);
  updateDefenders(run, w, dt);
  updateMissiles(run, w, dt);
  reap(run, w);
  updateHatch(run, w, dt);
  updateFoundry(run, w, dt);
  updateFx(w, dt);

  if (run.hatch.hp <= 0) return 'breach';
  // Cards are deferred while jacked in: override blinds you to macro decisions.
  if (w.draftsOwed > 0 && w.override == null) {
    w.draftsOwed--;
    w.draft = rollDraft(run);
    return null;
  }
  if (w.queue.length === 0 && w.enemies.length === 0 && w.draftsOwed === 0) return 'cleared';
  return null;
}

export function rollDraft(run) {
  const pool = CARDS.filter((c) => !c.needsAuth || run.auth[c.needsAuth]);
  const picks = [];
  while (picks.length < 3 && pool.length) picks.push(pool.splice(Math.floor(run.rng.next() * pool.length), 1)[0]);
  return picks;
}

// ---- spawning ---------------------------------------------------------------

function spawnFromQueue(run, w) {
  const t = w.t - RUN.firstWaveDelay;
  while (w.queue.length && w.queue[0].t <= t) {
    const s = w.queue.shift();
    const p = spawnPoint(s.angle, run.rng);
    spawnEnemy(run, s.type, p.x, p.y);
  }
  for (; run.pendingDefenders > 0; run.pendingDefenders--) spawnDefender(run);
}

// ---- sensors / fog of war ---------------------------------------------------
// An enemy is `detected` if it is inside the hatch's sensor, any radar's sensor,
// or the short optics of any armed structure. Undetected enemies are invisible
// and cannot be auto-targeted (manual fire can still hit them).

function updateSensors(run, w) {
  const sensors = [{ x: 0, y: 0, r2: hatchSensor(run) ** 2 }];
  for (const s of run.structures) {
    const r = effective(run, s).sensor;
    if (r > 0) sensors.push({ x: s.x, y: s.y, r2: r * r });
  }
  for (const e of w.enemies) {
    e.detected = false;
    for (const s of sensors) {
      const dx = e.x - s.x, dy = e.y - s.y;
      if (dx * dx + dy * dy <= s.r2) { e.detected = true; break; }
    }
  }
}

// ---- enemies ----------------------------------------------------------------

function nearest(list, x, y, maxDist, filter) {
  let best = null, bestD = maxDist * maxDist;
  for (const o of list) {
    if (o.dead || (filter && !filter(o))) continue;
    const dx = o.x - x, dy = o.y - y, d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}

const targetable = (s) => !STRUCTURES[s.type].untargetable;

function pickTarget(run, w, e, def) {
  switch (def.behavior) {
    case 'swarm': {
      const r = def.aggro * e.aggroMul;
      const s = nearest(run.structures, e.x, e.y, r, targetable);
      const d = nearest(w.defenders, e.x, e.y, r);
      e.target = s && d ? (Math.hypot(s.x - e.x, s.y - e.y) < Math.hypot(d.x - e.x, d.y - e.y) ? s : d) : s || d;
      break;
    }
    case 'radar':
      e.target = nearest(run.structures, e.x, e.y, 9999, (s) => s.type === 'radar')
        || nearest(run.structures, e.x, e.y, def.aggro, targetable);
      break;
    case 'siege':
      e.target = nearest(run.structures, e.x, e.y, def.range + 20, targetable);
      break;
    default: // 'hatch', 'mother'
      e.target = null;
  }
}

function damageTarget(run, w, target, dmg) {
  if (!target) return damageHatch(run, dmg);
  if (target.dead) return;
  target.hp -= dmg;
  if (target.hp > 0) return;
  target.dead = true;
  boom(w, target.x, target.y, target.kind === 'structure' ? 30 : 10, '#6cf');
  if (target.kind === 'structure') {
    run.structures = run.structures.filter((s) => s !== target);
    run.stats.structuresLost++;
    if (w.override === target.id) { w.override = null; w.firing = false; }
    run.dirty = true;
  } else {
    run.defenders = Math.max(0, run.defenders - 1); // defender losses persist until rebuilt
    run.dirty = true;
  }
}

function updateEnemies(run, w, dt) {
  for (const e of w.enemies) {
    if (e.dead) continue;
    const def = ENEMIES[e.type];
    e.flash = Math.max(0, e.flash - dt);
    e.retarget -= dt;
    if (e.target && e.target.dead) { e.target = null; e.retarget = 0; }
    if (e.retarget <= 0) { e.retarget = 0.45; pickTarget(run, w, e, def); }

    const tx = e.target ? e.target.x : 0, ty = e.target ? e.target.y : 0;
    const tr = e.target ? e.target.radius : HATCH.radius;
    const dx = tx - e.x, dy = ty - e.y;
    const d = Math.hypot(dx, dy) || 1;
    let ux = dx / d, uy = dy / d;
    let speed = def.speed;

    if (e.jam > 0) {
      // Jammed: navigation fails. Drift on a random walk at reduced speed.
      e.jam -= dt;
      e.jamAngle += (run.rng.next() - 0.5) * 10 * dt;
      ux = Math.cos(e.jamAngle); uy = Math.sin(e.jamAngle);
      speed *= 0.4;
    } else if (def.behavior !== 'siege') {
      // Cheap "swarm" feel: weave side to side around the approach vector.
      const weave = Math.sin(w.t * 3 + e.phase) * 0.35;
      const wx = ux - uy * weave, wy = uy + ux * weave, wl = Math.hypot(wx, wy);
      ux = wx / wl; uy = wy / wl;
    }

    if (def.behavior === 'siege') {
      // Advance until something is in gun range, then crawl and shell it.
      const gap = d - tr;
      if (gap <= def.range) {
        speed *= 0.25;
        e.fireCd -= dt;
        if (e.fireCd <= 0) {
          e.fireCd = 1 / def.rate;
          tracer(w, e.x, e.y, tx, ty, '#f66');
          damageTarget(run, w, e.target, def.damage);
        }
      }
      if (gap < 30) speed = 0;
    } else if (def.behavior === 'mother' && Math.hypot(e.x, e.y) < FIELD.mid) {
      splitMother(run, w, e, def.splitInto);
      e.dead = true; // split, not killed: no scrap
      continue;
    }

    const k = Math.min(1, 4 * dt);
    e.vx += (ux * speed - e.vx) * k;
    e.vy += (uy * speed - e.vy) * k;
    e.x += e.vx * dt;
    e.y += e.vy * dt;

    if (def.behavior !== 'siege' && d < tr + def.radius + 2) {
      damageTarget(run, w, e.target, def.damage);
      boom(w, e.x, e.y, 8, '#f84');
      e.dead = true; // kamikaze: detonated, leaves no scrap
    }
  }
}

function splitMother(run, w, e, count) {
  boom(w, e.x, e.y, 26, '#f6f');
  for (let i = 0; i < count; i++) {
    const a = run.rng.next() * 6.28, r = run.rng.next() * 22;
    const m = spawnEnemy(run, 'micro', e.x + Math.cos(a) * r, e.y + Math.sin(a) * r);
    m.sx = e.sx; m.sy = e.sy;
  }
}

/** Soft separation so swarms read as clouds, plus pile-up damage for jammed drones. */
function separateEnemies(run, w, dt) {
  const list = w.enemies;
  const pileup = STRUCTURES.pulsar.pileupDps * dt;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.dead) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.dead) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx > 12 || dx < -12 || dy > 12 || dy < -12) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 > 144) continue;
      if (a.jam > 0 || b.jam > 0) { hurtEnemy(a, pileup); hurtEnemy(b, pileup); }
      const d = Math.sqrt(d2) || 0.01;
      const push = ((12 - d) / 12) * 20 * dt;
      const px = (dx / d) * push, py = (dy / d) * push;
      a.x -= px; a.y -= py; b.x += px; b.y += py;
    }
  }
}

// ---- structures -------------------------------------------------------------

function findTarget(w, s, range, filter) {
  return nearest(w.enemies, s.x, s.y, range, (e) => e.detected && (!filter || filter(e)));
}

function updateStructures(run, w, dt) {
  for (const s of run.structures) {
    const def = STRUCTURES[s.type];
    if (!def.weapon) continue;
    const st = effective(run, s);
    const manual = w.override === s.id;
    s.cd -= dt;
    if (def.heatPerShot) {
      s.heat = Math.max(0, s.heat - def.coolRate * dt);
      if (s.overheated && s.heat <= def.resumeAt) s.overheated = false;
    }
    if (manual) s.angle = Math.atan2(w.aim.y - s.y, w.aim.x - s.x);
    let fired = false;
    switch (def.weapon) {
      case 'gun': fired = manual ? manualGun(run, w, s, def, st) : autoGun(run, w, s, def, st); break;
      case 'flak': fired = fireFlak(run, w, s, def, st, manual); break;
      case 'anvil': fired = fireAnvil(w, s, st); break;
      case 'pulsar': fired = runPulsar(run, w, s, def, st, manual, dt); break;
      case 'mines': fired = runMines(w, s, def, st); break;
    }
    if (!fired && s.cd < 0) s.cd = 0; // don't bank shots while idle
  }
}

function autoGun(run, w, s, def, st) {
  let target = findTarget(w, s, st.range);
  if (!target) return false;
  s.angle = Math.atan2(target.y - s.y, target.x - s.x);
  while (s.cd <= 0 && target) {
    s.cd += 1 / st.rate;
    if (run.rng.next() < def.accuracy) {
      hurtEnemy(target, st.damage * (1 - (ENEMIES[target.type].armor || 0)));
      tracer(w, s.x, s.y, target.x, target.y);
    } else {
      tracer(w, s.x, s.y, target.x + run.rng.range(-12, 12), target.y + run.rng.range(-12, 12), '#588');
    }
    if (target.dead) target = findTarget(w, s, st.range);
  }
  return true;
}

/** Manual gun: a piercing, armour-piercing beam along the aim direction. Perfect accuracy. */
function manualGun(run, w, s, def, st) {
  if (!w.firing) return false;
  const range = st.range * OVERRIDE.range;
  const ux = Math.cos(s.angle), uy = Math.sin(s.angle);
  while (s.cd <= 0) {
    s.cd += 1 / (st.rate * run.mods.overrideRate);
    const hits = [];
    for (const e of w.enemies) {
      if (e.dead) continue;
      const rx = e.x - s.x, ry = e.y - s.y;
      const along = rx * ux + ry * uy;
      if (along < 0 || along > range) continue;
      if (Math.abs(rx * uy - ry * ux) <= ENEMIES[e.type].radius + OVERRIDE.beamWidth) hits.push([along, e]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    for (const [, e] of hits.slice(0, OVERRIDE.pierce)) hurtEnemy(e, st.damage);
    tracer(w, s.x, s.y, s.x + ux * range, s.y + uy * range, '#ff8');
  }
  return true;
}

function fireFlak(run, w, s, def, st, manual) {
  if (s.overheated || s.cd > 0) return false;
  let x, y, dmg = st.damage, heat = def.heatPerShot * run.mods.heat, rate = st.rate;
  if (manual) {
    if (!w.firing) return false;
    // Burst lands on the cursor, clamped to (boosted) range.
    const range = st.range * OVERRIDE.range;
    const dx = w.aim.x - s.x, dy = w.aim.y - s.y, d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, range / d);
    x = s.x + dx * k; y = s.y + dy * k;
    dmg *= OVERRIDE.flakDamage; heat *= OVERRIDE.flakHeat; rate *= run.mods.overrideRate;
  } else {
    const target = findTarget(w, s, st.range);
    if (!target) return false;
    s.angle = Math.atan2(target.y - s.y, target.x - s.x);
    x = target.x + target.vx * 0.2; y = target.y + target.vy * 0.2;
  }
  s.cd = 1 / rate;
  splash(w, x, y, def.splash, dmg, manual);
  boom(w, x, y, def.splash, '#fc6');
  tracer(w, s.x, s.y, x, y, '#fc6');
  s.heat += heat;
  if (s.heat >= 1) { s.heat = 1; s.overheated = true; }
  return true;
}

function fireAnvil(w, s, st) {
  if (s.cd > 0) return false;
  // Don't waste rams on a target that already has enough inbound to kill it.
  const target = findTarget(w, s, st.range, (e) => ENEMIES[e.type].heavy && (e.inbound || 0) < e.hp);
  if (!target) return false;
  s.cd = 1 / st.rate;
  target.inbound = (target.inbound || 0) + st.damage;
  w.missiles.push({ x: s.x, y: s.y, target, damage: st.damage, speed: 260, ttl: 6, dead: false });
  return true;
}

function runPulsar(run, w, s, def, st, manual, dt) {
  const half = def.halfAngle * run.mods.pulsar * (manual ? 1.5 : 1);
  const immune = (e) => !ENEMIES[e.type].ewImmune;
  if (!manual) {
    const target = findTarget(w, s, st.range, immune);
    s.active = !!target;
    if (!target) return false;
    const want = Math.atan2(target.y - s.y, target.x - s.x);
    let diff = ((want - s.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    s.angle += Math.max(-def.turnRate * dt, Math.min(def.turnRate * dt, diff));
  } else {
    s.active = true;
  }
  const jam = def.jam * (run.mods.pulsar > 1 ? 2 : 1);
  for (const e of w.enemies) {
    if (e.dead || !immune(e)) continue;
    const dx = e.x - s.x, dy = e.y - s.y;
    if (dx * dx + dy * dy > st.range * st.range) continue;
    const diff = Math.abs(((Math.atan2(dy, dx) - s.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (diff <= half) {
      if (e.jam <= 0) e.jamAngle = run.rng.next() * 6.28;
      e.jam = Math.max(e.jam, jam);
    }
  }
  return true;
}

function runMines(w, s, def, st) {
  if (s.charges <= 0 || s.cd > 0) return false;
  const victim = nearest(w.enemies, s.x, s.y, def.fieldRadius);
  if (!victim) return false;
  s.cd = 1 / def.rate;
  s.charges--;
  splash(w, victim.x, victim.y, def.splash, st.damage);
  boom(w, victim.x, victim.y, def.splash, '#fa4');
  return true;
}

// ---- anvil rams -------------------------------------------------------------

function updateMissiles(run, w, dt) {
  for (const m of w.missiles) {
    m.ttl -= dt;
    if (m.target.dead) m.target = nearest(w.enemies, m.x, m.y, 400, (e) => ENEMIES[e.type].heavy) || nearest(w.enemies, m.x, m.y, 200);
    if (!m.target || m.ttl <= 0) { m.dead = true; boom(w, m.x, m.y, 10, '#888'); continue; }
    const dx = m.target.x - m.x, dy = m.target.y - m.y, d = Math.hypot(dx, dy) || 1;
    m.angle = Math.atan2(dy, dx);
    m.x += (dx / d) * m.speed * dt;
    m.y += (dy / d) * m.speed * dt;
    if (d < 12) {
      hurtEnemy(m.target, m.damage); // hard-kill: ignores armour
      splash(w, m.x, m.y, 30, m.damage * 0.15);
      boom(w, m.x, m.y, 30, '#fff');
      m.dead = true;
    }
  }
  w.missiles = w.missiles.filter((m) => !m.dead);
}

// ---- defender swarm ---------------------------------------------------------

function updateDefenders(run, w, dt) {
  const dmg = DEFENDER.damage * run.mods.defenderDamage;
  for (const d of w.defenders) {
    if (d.dead) continue;
    d.cd -= dt;
    d.retarget -= dt;
    if (d.target && d.target.dead) d.target = null;
    if (d.retarget <= 0) {
      d.retarget = 0.3;
      // Engage anything near the rally point (even if not on radar: the drones have eyes).
      d.target = nearest(w.enemies, d.x, d.y, 9999, (e) => Math.hypot(e.x - w.rally.x, e.y - w.rally.y) < DEFENDER.engageRadius);
    }
    let gx, gy, stopAt = 0;
    if (d.target) {
      gx = d.target.x; gy = d.target.y; stopAt = DEFENDER.range * 0.7;
      if (Math.hypot(gx - d.x, gy - d.y) <= DEFENDER.range && d.cd <= 0) {
        d.cd = 1 / DEFENDER.rate;
        hurtEnemy(d.target, dmg * (1 - (ENEMIES[d.target.type].armor || 0)));
        tracer(w, d.x, d.y, d.target.x, d.target.y, '#6f9');
      }
    } else {
      gx = w.rally.x + Math.cos(d.phase + w.t * 1.2) * 28;
      gy = w.rally.y + Math.sin(d.phase + w.t * 1.2) * 28;
    }
    const dx = gx - d.x, dy = gy - d.y, dist = Math.hypot(dx, dy) || 1;
    const speed = dist > stopAt ? DEFENDER.speed : 0;
    const k = Math.min(1, 5 * dt);
    d.vx += ((dx / dist) * speed - d.vx) * k;
    d.vy += ((dy / dist) * speed - d.vy) * k;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
  }
  w.defenders = w.defenders.filter((d) => !d.dead);
}

// ---- deaths, hatch, foundry -------------------------------------------------

function reap(run, w) {
  for (const e of w.enemies) {
    if (!e.dead || e.reaped) continue;
    e.reaped = true;
    if (!e.killed) continue;
    const def = ENEMIES[e.type];
    w.killed++;
    run.stats.kills++;
    boom(w, e.x, e.y, def.radius * 2.5, '#f84');
    dropScrap(w, e.x, e.y, def.scrap, def.elite);
    if (def.elite) { w.draftsOwed++; run.dirty = true; }
    if (run.mods.chain > 0) splash(w, e.x, e.y, 22, run.mods.chain);
    if (def.behavior === 'mother') splitMother(run, w, e, Math.floor(def.splitInto / 3)); // killed early: only a third escape
  }
  w.enemies = w.enemies.filter((e) => !e.reaped);
}

function updateHatch(run, w, dt) {
  const h = run.hatch;
  w.sinceHatchHit += dt;
  if (w.sinceHatchHit > HATCH.shieldDelay) h.shield = Math.min(h.maxShield, h.shield + HATCH.shieldRegen * run.mods.shieldRegen * dt);
}

export const roomCount = (run, type) => run.rooms.filter((r) => r === type).length;
export const defenderCap = (run) => run.defenderBase + run.defenderBonus + roomCount(run, 'foundry') * ROOMS.foundry.defenderCap;

function updateFoundry(run, w, dt) {
  const n = roomCount(run, 'foundry');
  if (!n || run.defenders >= defenderCap(run)) return;
  w.foundryTimer += dt * n;
  if (w.foundryTimer >= ROOMS.foundry.rebuildEvery) {
    w.foundryTimer = 0;
    run.defenders++;
    spawnDefender(run);
    run.dirty = true;
  }
}

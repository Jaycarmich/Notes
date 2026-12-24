// The Underground Breach: a 1-D hallway last stand (GDD section 6).
// Breach-drones enter at x=0 and run toward the core at x=length. Blast doors
// stall them, workers shoot them, and the player fires a corridor gun.
// Returns 'held', 'lost' or null.
// PROTOTYPE: one straight corridor, one enemy type, no worker AI beyond
// "shoot the closest thing".
import { BREACH, ROOMS, RUN } from '../config.js';
import { roomCount } from './sortie.js';

export function createBreach(run, leftoverEnemies) {
  const B = BREACH;
  const doorCount = B.baseDoors + roomCount(run, 'door') + run.metaDoors;
  const workerCount = B.baseWorkers + roomCount(run, 'barracks') * ROOMS.barracks.workers;
  const total = Math.round(B.baseCount + B.countPerDay * run.day + leftoverEnemies * B.leftoverFactor);
  return {
    t: 0, length: B.length, coreMax: B.coreHp,
    doors: Array.from({ length: doorCount }, (_, i) => ({ x: 220 + (i + 0.5) * (420 / doorCount), hp: B.doorHp, maxHp: B.doorHp })),
    workers: Array.from({ length: workerCount }, (_, i) => ({
      x: 700 + (i / Math.max(1, workerCount - 1)) * 220, y: (i % 2 ? 0.5 : -0.5), hp: B.workerHp, cd: i * 0.1, dead: false,
    })),
    enemies: [], fx: [], toSpawn: total, total, spawnCd: 1.5, killed: 0,
    aimX: 300, firing: false, gunCd: 0,
    hpMul: 1 + RUN.enemyHpPerDay * (run.day - 1),
  };
}

export function updateBreach(run, dt) {
  const b = run.breach, B = BREACH;
  b.t += dt;

  b.spawnCd -= dt;
  while (b.toSpawn > 0 && b.spawnCd <= 0) {
    b.spawnCd += B.spawnWindow / b.total;
    b.toSpawn--;
    b.enemies.push({ x: 0, y: run.rng.range(-1, 1), hp: B.enemyHp * b.hpMul, speed: run.rng.range(...B.enemySpeed), dead: false, flash: 0 });
  }

  for (const e of b.enemies) {
    e.flash = Math.max(0, e.flash - dt);
    const door = b.doors.find((d) => d.hp > 0 && d.x > e.x - 1);
    if (door && e.x >= door.x - 8) { door.hp -= B.enemyDoorDps * dt; continue; }
    e.x += e.speed * dt;
    const worker = b.workers.find((wk) => !wk.dead && e.x >= wk.x - 4 && e.x <= wk.x + 12);
    if (worker) {
      worker.hp -= B.enemyWorkerDamage;
      if (worker.hp <= 0) worker.dead = true;
      e.dead = true;
      b.fx.push({ kind: 'boom', x: e.x, y: e.y, ttl: 0.3, life: 0.3 });
    } else if (e.x >= b.length - 30) {
      run.coreHp -= B.enemyCoreDamage;
      e.dead = true;
      b.fx.push({ kind: 'boom', x: e.x, y: e.y, ttl: 0.3, life: 0.3 });
    }
  }

  for (const wk of b.workers) {
    if (wk.dead) continue;
    wk.cd -= dt;
    if (wk.cd > 0) continue;
    let target = null;
    for (const e of b.enemies) {
      if (e.dead || e.x > wk.x || wk.x - e.x > B.workerRange) continue;
      if (!target || e.x > target.x) target = e;
    }
    if (!target) continue;
    wk.cd = 1 / B.workerRate;
    b.fx.push({ kind: 'shot', x1: wk.x, y1: wk.y, x2: target.x, y2: target.y, ttl: 0.06, life: 0.06 });
    if (run.rng.next() < B.workerAccuracy) hit(b, target, B.workerDamage);
  }

  b.gunCd -= dt;
  if (b.firing && b.gunCd <= 0) {
    b.gunCd = 1 / B.gunRate;
    b.fx.push({ kind: 'gun', x: b.aimX, ttl: 0.12, life: 0.12 });
    // Hits the enemies closest to the core first, up to gunMaxTargets per shot.
    const inArea = b.enemies.filter((e) => !e.dead && Math.abs(e.x - b.aimX) <= B.gunRadius).sort((p, q) => q.x - p.x);
    for (const e of inArea.slice(0, B.gunMaxTargets)) hit(b, e, B.gunDamage);
  }

  b.enemies = b.enemies.filter((e) => !e.dead);
  for (const f of b.fx) f.ttl -= dt;
  b.fx = b.fx.filter((f) => f.ttl > 0);

  if (run.coreHp <= 0) return 'lost';
  if (b.toSpawn === 0 && b.enemies.length === 0) return 'held';
  return null;
}

function hit(b, e, dmg) {
  e.hp -= dmg;
  e.flash = 0.08;
  if (e.hp <= 0 && !e.dead) { e.dead = true; b.killed++; }
}

// Wave generation. A wave is a flat, time-sorted spawn list plus a summary the
// Signal Isolation Chamber can show the night before.
// PROTOTYPE: one formula for every day; no zones, no hand-authored waves.
import { FIELD, RUN } from '../config.js';

export function waveCounts(day) {
  return {
    drone: 10 + 14 * day + 2 * day * day,
    tether: day >= 2 ? 5 * (day - 1) : 0,
    lattice: day >= 2 ? 1 + Math.floor(day / 2) : 0,
    mother: day >= 3 ? Math.floor((day - 1) / 2) : 0,
    heavy: 1 + Math.floor(day / 3) + (day >= RUN.days ? 1 : 0),
  };
}

const PACKET = { drone: 10, tether: 3, lattice: 1, mother: 1, heavy: 1 };

export function generateWave(day, rng) {
  const counts = waveCounts(day);
  const duration = 40 + 6 * day;
  const bearingCount = 1 + (day >= 3 ? 1 : 0) + (day >= 5 ? 1 : 0);
  // Day 1 always comes from the north, where the starting defences are, so the
  // first minute of a new player's first run is not spent staring at an empty map.
  const bearings = Array.from({ length: bearingCount }, () => (day === 1 ? -Math.PI / 2 + rng.range(-0.3, 0.3) : rng.range(0, Math.PI * 2)));
  const queue = [];
  for (const [type, total] of Object.entries(counts)) {
    let left = total;
    while (left > 0) {
      const n = Math.min(left, PACKET[type]);
      left -= n;
      // Heavies arrive mid-wave so the player has something set up first.
      const t0 = type === 'heavy' ? rng.range(0.25, 0.7) * duration : rng.range(0, duration);
      const bearing = rng.pick(bearings);
      for (let i = 0; i < n; i++) {
        queue.push({ t: t0 + i * 0.15, type, angle: bearing + rng.range(-0.3, 0.3) });
      }
    }
  }
  queue.sort((a, b) => a.t - b.t);
  return { day, counts, bearings, duration, queue };
}

export function spawnPoint(angle, rng) {
  const r = FIELD.spawn + rng.range(-10, 10);
  return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
}

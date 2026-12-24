// Metaprogression: what survives between runs.
// PROTOTYPE: stored in localStorage (one browser, one device). `storage` is
// injected so the headless simulator can run without a browser.
import { META } from './config.js';

const KEY = 'bunker-swarm.meta.v1';

export function defaultMeta() {
  return { cores: META.startingCores, upgrades: {}, runs: 0, wins: 0, bestDay: 0 };
}

export function loadMeta(storage) {
  try {
    const raw = storage?.getItem(KEY);
    if (raw) return { ...defaultMeta(), ...JSON.parse(raw) };
  } catch { /* storage unavailable or corrupt: fall through to defaults */ }
  return defaultMeta();
}

export function saveMeta(storage, meta) {
  try { storage?.setItem(KEY, JSON.stringify(meta)); } catch { /* ignore */ }
}

export const metaLevel = (meta, id) => meta.upgrades[id] || 0;

export function metaCost(meta, id) {
  const up = META.upgrades.find((u) => u.id === id);
  const lvl = metaLevel(meta, id);
  return lvl >= up.max ? null : up.cost[lvl];
}

/** Returns true if bought. */
export function buyMeta(meta, id) {
  const cost = metaCost(meta, id);
  if (cost == null || meta.cores < cost) return false;
  meta.cores -= cost;
  meta.upgrades[id] = metaLevel(meta, id) + 1;
  return true;
}

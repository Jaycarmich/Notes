// Headless balance + smoke test. Plays full runs with a simple scripted bot and
// prints what happened, so tuning changes in src/config.js can be sanity-checked
// without a browser:
//
//   node tools/simulate.mjs            # 20 runs, summary
//   node tools/simulate.mjs 5 -v       # 5 runs, per-day log
//
// Exits non-zero if the sim throws or produces NaN, so it doubles as `npm test`.
// The bot never uses Manual Override and builds on a fixed priority list, so a
// human should do noticeably better than it does.
import { createGame, newRun, update, actions, structureAt, buildOptions, hatchRepairCost, repairAllCost, defenderCap } from '../src/game.js';
import { defaultMeta } from '../src/meta.js';
import { SLOTS, STRUCTURES, ROOMS, RUN } from '../src/config.js';

const runs = Number(process.argv[2]) || 20;
const verbose = process.argv.includes('-v');
const DT = 1 / 30;

// What the bot wants, in order. It buys the first thing it can afford each pass.
const SURFACE_WISHLIST = ['mg', 'flak', 'ciws', 'mines', 'anvil', 'mg', 'radar', 'flak', 'ciws', 'mg', 'mines', 'mg', 'flak', 'ciws', 'mg', 'anvil'];

const angDiff = (a, b) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
/** Empty slot in the right ring that best faces tomorrow's attack bearings. */
function bestSlot(run, type) {
  const free = SLOTS.filter((s) => s.ring === STRUCTURES[type].ring && !structureAt(run, s.id));
  const score = (s) => Math.min(...run.nextWave.bearings.map((b) => angDiff(s.angle, b)));
  return free.sort((a, b) => score(a) - score(b))[0];
}
const ROOM_WISHLIST = ['foundry', 'signal', 'barracks', 'reclaim'];

function botNight(game) {
  const run = game.run;
  actions.repairHatch(game);
  if (repairAllCost(run) <= run.scrap) actions.repairAll(game);
  for (let pass = 0; pass < 30; pass++) {
    const before = run.scrap;
    const have = {};
    for (const type of SURFACE_WISHLIST) {
      have[type] = (have[type] || 0) + 1;
      if (run.structures.filter((x) => x.type === type).length >= have[type]) continue;
      const slot = bestSlot(run, type);
      if (slot) actions.build(game, slot.id, type);
      break;
    }
    const floor = run.rooms.indexOf(null);
    if (floor >= 0 && run.day >= 2) actions.buildRoom(game, floor, ROOM_WISHLIST[floor]);
    while (run.defenders < defenderCap(run) && run.scrap >= RUN.defenderCost) actions.fabricate(game, 'defender');
    if (run.cargo < 2) actions.fabricate(game, 'cargo');
    if (run.scrap === before) break;
  }
  // Leftover scrap goes into upgrades.
  for (const s of run.structures) actions.upgrade(game, s.slotId);
}

function check(game) {
  const r = game.run;
  if (!r) return;
  const bad = [r.scrap, r.hatch.hp, r.hatch.shield].some((n) => !Number.isFinite(n));
  if (bad) throw new Error(`non-finite state on day ${r.day} in phase ${game.phase}`);
}

function playRun(seed) {
  const game = createGame(defaultMeta());
  newRun(game, seed);
  const log = [];
  let guard = 0;
  while (game.phase !== 'over') {
    if (++guard > 2e6) throw new Error(`run ${seed} did not terminate (phase ${game.phase}, day ${game.run.day})`);
    const run = game.run;
    if (game.phase === 'night') {
      if (run.lastReport) log.push({ ...run.lastReport, hatch: Math.round(run.hatch.hp), core: run.coreHp, structures: run.structures.length, scrap: run.scrap });
      botNight(game);
      actions.beginDay(game);
    } else if (game.phase === 'sortie') {
      if (run.world.draft) actions.pickCard(game, 0);
      update(game, DT);
    } else if (game.phase === 'harvest') {
      const h = run.world.harvest;
      if (h.t === 0) actions.markAll(game);
      if (h.t > 26 && !h.recalled) actions.recall(game); // bot is cautious: recall just before patrols
      update(game, DT);
    } else if (game.phase === 'breach') {
      // Bot aims the corridor gun at the lead enemy.
      const b = run.breach;
      const lead = b.enemies.reduce((m, e) => (e.x > m ? e.x : m), 0);
      actions.breachAim(game, lead, true);
      update(game, DT);
    }
    check(game);
  }
  return { seed, ...game.result, log };
}

let wins = 0, totalDays = 0, breaches = 0;
const t0 = Date.now();
for (let i = 0; i < runs; i++) {
  const r = playRun(1000 + i);
  wins += r.won ? 1 : 0;
  totalDays += r.daysSurvived;
  breaches += r.stats.breaches;
  if (verbose) {
    console.log(`\nrun ${r.seed}: ${r.won ? 'WON' : `lost after ${r.daysSurvived} days`}  kills=${r.stats.kills} hauled=${r.stats.scrapHauled} structuresLost=${r.stats.structuresLost} breaches=${r.stats.breaches} cores=+${r.cores}`);
    for (const d of r.log) console.log(`  day ${d.day}: ${d.breached ? 'BREACH held' : 'held    '}  kills=${d.kills} +${d.collected} scrap (left ${d.leftBehind})  hatch=${d.hatch} core=${d.core} structures=${d.structures} bank=${d.scrap}`);
  }
}
console.log(`\n${runs} bot runs in ${Date.now() - t0}ms: ${wins} wins, avg days survived ${(totalDays / runs).toFixed(1)}/${RUN.days}, ${breaches} breaches total`);
// Reference so unused-import linters stay quiet and the data tables are touched at least once.
void [SLOTS, STRUCTURES, ROOMS, buildOptions, hatchRepairCost];

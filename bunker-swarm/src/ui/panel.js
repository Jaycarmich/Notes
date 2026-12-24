// DOM side panel + modal overlays (hub, draft, game over).
// Two update paths:
//   - updateStats(): cheap text/width writes every frame on persistent elements.
//   - renderActions(): full innerHTML rebuild, only when game.version changes
//     (rebuilding every frame would eat clicks on the buttons being replaced).
// Buttons carry data-act="actionName" data-args="a,b" and are dispatched to
// `actions` in game.js by one delegated click listener.
import { RUN, SLOTS, STRUCTURES, ROOMS, CARDS, META, ENEMIES, RING_NAMES, HARVEST, BREACH } from '../config.js';
import { actions, structureAt, buildOptions, hatchRepairCost, repairAllCost, upgradeCost, repairCost, roomCount, defenderCap } from '../game.js';
import { metaLevel, metaCost } from '../meta.js';
import { cargoOutside } from '../sim/harvest.js';

const $ = (id) => document.getElementById(id);
const PHASE_LABEL = { hub: 'Command Hub', night: 'Deep-Earth Ops', sortie: 'The Sortie', harvest: 'The Harvest', breach: 'Underground Breach', over: 'Run Over' };
const COMPASS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const compass = (a) => COMPASS[Math.round((((a % 6.2832) + 6.2832) % 6.2832) / (Math.PI / 4)) % 8];

export function initPanel(game) {
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const args = (el.dataset.args || '').split(',').filter((a) => a !== '').map((a) => (/^-?\d+(\.\d+)?$/.test(a) ? Number(a) : a));
    actions[el.dataset.act]?.(game, ...args);
  });
}

let lastVersion = -1;
export function updatePanel(game) {
  updateStats(game);
  if (game.version !== lastVersion) {
    lastVersion = game.version;
    $('actions').innerHTML = renderActions(game);
    const overlay = renderOverlay(game);
    $('overlay').hidden = !overlay;
    $('overlay').innerHTML = overlay || '';
    $('exitOverride').hidden = !(game.phase === 'sortie' && game.run.world.override != null);
    document.body.dataset.phase = game.phase;
  }
}

// ---- per-frame stats --------------------------------------------------------

function setBar(id, frac, text) {
  $(id).style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
  $(`${id}Text`).textContent = text;
}

function updateStats(game) {
  const run = game.run;
  $('stats').hidden = !run;
  $('phase').textContent = PHASE_LABEL[game.phase];
  if (!run) { $('day').textContent = ''; return; }
  $('day').textContent = `Day ${run.day} / ${RUN.days}`;
  $('scrap').textContent = Math.floor(run.scrap);
  setBar('hatchBar', run.hatch.hp / run.hatch.maxHp, `${Math.ceil(run.hatch.hp)} / ${run.hatch.maxHp}`);
  setBar('shieldBar', run.hatch.shield / run.hatch.maxShield, `${Math.ceil(run.hatch.shield)} / ${run.hatch.maxShield}`);
  setBar('coreBar', run.coreHp / BREACH.coreHp, `${Math.max(0, Math.round(run.coreHp))}%`);
  $('defenders').textContent = `${run.defenders} / ${defenderCap(run)}`;
  $('cargo').textContent = `${run.cargo} / ${run.cargoCap}`;
  const w = run.world;
  $('hostiles').textContent = game.phase === 'sortie' && w ? `${w.queue.length + w.enemies.length}` : game.phase === 'breach' ? `${run.breach.toSpawn + run.breach.enemies.length}` : '0';
}

// ---- action panel -----------------------------------------------------------

const btn = (label, act, args = '', { disabled = false, cls = '', title = '' } = {}) =>
  `<button type="button" class="${cls}" data-act="${act}" data-args="${args}" ${disabled ? 'disabled' : ''} title="${title}">${label}</button>`;
const cost = (n) => `<span class="cost">${n}</span>`;

function renderActions(game) {
  switch (game.phase) {
    case 'night': return renderNight(game);
    case 'sortie': return renderSortie(game);
    case 'harvest': return renderHarvest(game);
    case 'breach': return `<section><h3>Last stand</h3><p>The surface hatch is gone. Breach-drones are coming down the elevator shaft. Blast doors stall them, your factory workers shoot, and you fire the sentry gun: <b>hold on the corridor</b> where you want it to hit.</p><p>Damage to the drill core is permanent. If the core reaches 0% the run is over. If the corridor holds, you keep the day but there is no harvest.</p></section>`;
    default: return '';
  }
}

function renderReport(run) {
  const r = run.lastReport;
  if (!r) return `<section><h3>Briefing</h3><p>Hold the surface for ${RUN.days} days while the drill reaches the cache. Spend your starting scrap now: tap a pad on the map to build, then begin the day.</p></section>`;
  return `<section><h3>Day ${r.day} report</h3><p>${r.breached
    ? 'The hatch was breached. The corridor held, but there was no harvest.'
    : `${r.kills} drones destroyed. Hauled <b>${r.collected}</b> scrap${r.leftBehind ? `, left ${r.leftBehind} on the field` : ''}${r.cargoLost ? `, lost ${r.cargoLost} cargo drone${r.cargoLost > 1 ? 's' : ''}` : ''}.`} Drill stipend +${RUN.dailyStipend}.</p></section>`;
}

function renderIntel(run) {
  const wave = run.nextWave;
  const from = [...new Set(wave.bearings.map(compass))].join(', ');
  let body = `<p>Swarm approaching from the <b class="hostile">${from}</b>.</p>`;
  if (roomCount(run, 'signal')) {
    body += `<ul class="intel">${Object.entries(wave.counts).filter(([, n]) => n > 0).map(([t, n]) => `<li><b>${n}</b> ${ENEMIES[t].name}<small>${ENEMIES[t].desc}</small></li>`).join('')}</ul>`;
  } else {
    body += `<p class="muted">Composition unknown. Build a Signal Isolation Chamber to decode it.</p>`;
  }
  return `<section><h3>Intel: Day ${run.day}</h3>${body}</section>`;
}

function renderSlotPanel(game) {
  const run = game.run;
  const slot = SLOTS.find((s) => s.id === game.selectedSlot);
  const footer = `<div class="row">${btn(`Repair all structures ${cost(repairAllCost(run))}`, 'repairAll', '', { disabled: !repairAllCost(run) || repairAllCost(run) > run.scrap })}${btn(`Repair hatch ${cost(Math.min(hatchRepairCost(run), Math.floor(run.scrap)))}`, 'repairHatch', '', { disabled: !hatchRepairCost(run) || run.scrap < 1 })}</div>`;
  if (!slot) return `<section><h3>Surface</h3><p class="muted">Tap a pad on the map to build, upgrade, repair or sell.</p>${footer}</section>`;
  const s = structureAt(run, slot.id);
  let body;
  if (!s) {
    body = buildOptions(run, slot).map(({ type, def, locked }) => `<div class="option">${btn(`${def.name} ${locked ? '<span class="cost">locked</span>' : cost(def.cost)}`, 'build', `${slot.id},${type}`, { disabled: locked || def.cost > run.scrap })}<small>${locked ? 'Blueprint not authorized. Unlock it in the Command Hub between runs.' : def.desc}</small></div>`).join('');
  } else {
    const def = STRUCTURES[s.type];
    const maxed = s.level >= RUN.maxLevel;
    body = `<p><b>${def.name}</b> · level ${s.level} · ${Math.ceil(s.hp)}/${Math.round(s.maxHp)} HP${def.manual ? ' · <span class="tag">override</span>' : ''}</p><small>${def.desc}</small>
      <div class="row">
        ${btn(maxed ? 'Max level' : `Upgrade ${cost(upgradeCost(s))}`, 'upgrade', slot.id, { disabled: maxed || upgradeCost(s) > run.scrap, title: '+40% damage, +10% range, +30% HP' })}
        ${btn(`Repair ${cost(repairCost(s))}`, 'repair', slot.id, { disabled: s.hp >= s.maxHp || repairCost(s) > run.scrap })}
        ${btn('Sell', 'sell', slot.id)}
      </div>`;
  }
  return `<section><h3>Surface: ${RING_NAMES[slot.ring]} pad</h3>${body}${footer}</section>`;
}

function renderFacility(run) {
  const floors = run.rooms.map((room, i) => {
    if (room) return `<div class="floor built"><span class="depth">B${i + 1}</span><div><b>${ROOMS[room].name}</b><small>${ROOMS[room].desc}</small></div></div>`;
    return `<div class="floor"><span class="depth">B${i + 1}</span><div class="row">${Object.entries(ROOMS).map(([type, def]) => btn(`${def.short} ${cost(def.cost)}`, 'buildRoom', `${i},${type}`, { disabled: def.cost > run.scrap, title: `${def.name}: ${def.desc}` })).join('')}</div></div>`;
  }).join('');
  const legend = Object.values(ROOMS).map((d) => `<li><b>${d.name}</b> ${d.desc}</li>`).join('');
  return `<section><h3>Underground facility</h3>
    <div class="shaft">
      <div class="floor fixed"><span class="depth">0</span><div><b>Surface hatch</b></div></div>
      ${floors}
      <div class="floor fixed"><span class="depth">▼</span><div><b>Drill core</b><small>Cache reached after day ${RUN.days}. Drilling day ${run.day}.</small></div></div>
    </div>
    <details><summary>What the rooms do</summary><ul class="legend">${legend}</ul></details>
  </section>`;
}

function renderNight(game) {
  const run = game.run;
  const cap = defenderCap(run);
  return `${renderReport(run)}${renderIntel(run)}${renderSlotPanel(game)}${renderFacility(run)}
    <section><h3>Drones</h3>
      <div class="row">${btn(`Fabricate defender ${cost(RUN.defenderCost)}`, 'fabricate', 'defender', { disabled: run.defenders >= cap || run.scrap < RUN.defenderCost })}
      ${btn(`Fabricate cargo drone ${cost(RUN.cargoCost)}`, 'fabricate', 'cargo', { disabled: run.cargo >= run.cargoCap || run.scrap < RUN.cargoCost })}</div>
    </section>
    ${renderCards(run)}
    <div class="sticky">${btn(`Begin Day ${run.day} ▶`, 'beginDay', '', { cls: 'primary' })}</div>`;
}

function renderCards(run) {
  if (!run.cards.length) return '';
  const counts = {};
  for (const id of run.cards) counts[id] = (counts[id] || 0) + 1;
  return `<section><h3>Draft cards this run</h3><ul class="legend">${Object.entries(counts).map(([id, n]) => { const c = CARDS.find((k) => k.id === id); return `<li><b>${c.name}${n > 1 ? ` ×${n}` : ''}</b> ${c.desc}</li>`; }).join('')}</ul></section>`;
}

function speedButtons(game) {
  return `<div class="row">${btn(game.paused ? 'Resume' : 'Pause', 'togglePause')}${[1, 2, 3].map((s) => btn(`${s}×`, 'setSpeed', s, { cls: game.speed === s ? 'on' : '' })).join('')}</div>`;
}

function renderSortie(game) {
  const run = game.run, w = run.world;
  const over = w.override != null ? run.structures.find((s) => s.id === w.override) : null;
  return `<section><h3>${over ? `Jacked into ${STRUCTURES[over.type].name}` : 'Commander mode'}</h3>
    ${over
    ? `<p>Aim with the pointer, <b>hold to fire</b>. +50% fire rate, perfect accuracy, piercing rounds. You are blind to the rest of the field.</p>${btn('Exit override (Esc)', 'exitOverride', '', { cls: 'primary' })}`
    : `<ul class="legend"><li><b>Tap the map</b> to move your defender swarm (green ring).</li><li><b>Tap a turret</b> to jack in and fire it yourself.</li><li>Kill the gold-eyed <b>Siege Carrier</b> for a draft card.</li></ul>`}
    ${w.draftsOwed > 0 ? `<p class="tag">Draft card waiting: exit override to choose.</p>` : ''}
    ${speedButtons(game)}
  </section>${renderCards(run)}
  <section><details><summary>Hostile types</summary><ul class="legend">${['drone', 'tether', 'lattice', 'mother', 'heavy'].map((t) => `<li><b>${ENEMIES[t].name}</b> ${ENEMIES[t].desc}</li>`).join('')}</ul></details></section>`;
}

function renderHarvest(game) {
  const run = game.run, w = run.world, h = w.harvest;
  const outside = cargoOutside(w);
  const onField = Math.round(w.piles.reduce((n, p) => n + p.value, 0));
  return `<section><h3>The Harvest</h3>
    <p><b>Tap scrap piles</b> to mark them. Cargo drones (${run.cargo} available) fetch marked piles in the order you tap. Gold piles are elite wreckage.</p>
    <p>Cleanup patrols arrive after ${HARVEST.patrolAt}s and destroy any drone still outside. Turrets are powered down. Push your luck or recall.</p>
    <p>Hauled so far: <b>${h.collected}</b> · still on the field: <b>${onField}</b> · drones outside: <b>${outside}</b></p>
    ${run.cargo === 0 ? '<p class="hostile">No cargo drones left. Fabricate more tonight.</p>' : ''}
    <div class="row">${btn('Mark all', 'markAll', '', { disabled: h.recalled || !w.piles.length })}${btn('Recall drones', 'recall', '', { disabled: h.recalled })}</div>
    ${btn(outside ? `Seal hatch now (lose ${outside} drone${outside > 1 ? 's' : ''})` : 'Seal hatch, end the day', 'seal', '', { cls: 'primary' })}
    ${speedButtons(game)}
  </section>`;
}

// ---- overlays ---------------------------------------------------------------

function renderOverlay(game) {
  if (game.phase === 'hub') return renderHub(game);
  if (game.phase === 'over') return renderOver(game);
  if (game.phase === 'sortie' && game.run.world.draft) {
    return `<div class="modal"><h2>Elite destroyed: draft a card</h2><p class="muted">Lasts for this run. The battle is paused.</p><div class="cards">${game.run.world.draft.map((c, i) => `<button type="button" class="card" data-act="pickCard" data-args="${i}"><b>${c.name}</b><span>${c.desc}</span></button>`).join('')}</div></div>`;
  }
  return null;
}

function renderMeta(game) {
  const meta = game.meta;
  return `<div class="metaHead"><h3>Permanent upgrades</h3><span class="cores"><b>${meta.cores}</b> Cores</span></div>
    <div class="metaList">${META.upgrades.map((u) => {
    const lvl = metaLevel(meta, u.id), c = metaCost(meta, u.id);
    return `<div class="option"><div><b>${u.name}</b> <span class="muted">${lvl}/${u.max}</span><small>${u.desc}</small></div>${c == null ? '<span class="tag">owned</span>' : btn(`Buy ${cost(c)}`, 'buyMeta', u.id, { disabled: meta.cores < c })}</div>`;
  }).join('')}</div>`;
}

function renderHub(game) {
  const meta = game.meta;
  return `<div class="modal hub">
    <p class="eyebrow">Prototype build</p>
    <h1>Bunker Swarm</h1>
    <p>Defend a buried bunker against drone swarms for ${RUN.days} days while the drill reaches the cache. Each day has three phases:</p>
    <ol class="phases">
      <li><b>Sortie.</b> Turrets fire on their own. Tap the map to move your defender drones. Tap a turret to jack in and shoot it yourself.</li>
      <li><b>Harvest.</b> Tap scrap piles to send cargo drones before the cleanup patrols arrive.</li>
      <li><b>Deep-Earth Ops.</b> Spend scrap on surface defences, underground rooms and repairs.</li>
    </ol>
    <p class="muted">If the hatch falls you get one last stand in the corridor. Runs played: ${meta.runs} · wins: ${meta.wins} · best: day ${meta.bestDay}</p>
    ${renderMeta(game)}
    ${btn('Start run ▶', 'startRun', '', { cls: 'primary' })}
  </div>`;
}

function renderOver(game) {
  const r = game.result;
  return `<div class="modal hub">
    <p class="eyebrow">${r.won ? 'Cache extracted' : 'Core destroyed'}</p>
    <h1>${r.won ? 'Zone cleared' : `Lost on day ${r.daysSurvived + 1}`}</h1>
    <p>${r.stats.kills} drones destroyed · ${r.stats.scrapHauled} scrap hauled · ${r.stats.structuresLost} structures lost · ${r.stats.cargoLost} cargo drones lost · ${r.stats.breaches} breach${r.stats.breaches === 1 ? '' : 'es'}</p>
    <p><b class="cores">+${r.cores} Cores</b> for permanent upgrades.</p>
    ${renderMeta(game)}
    ${btn('New run ▶', 'startRun', '', { cls: 'primary' })}
  </div>`;
}

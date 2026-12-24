// UIManager: fills the 3-column tactical grid (Foundry | Logistics | Bridge & Radar).
// Structure lives in index.html; this class builds the repeating rows once and
// then only touches text/attributes that changed, a few times per second.
class UIManager {
  constructor(game) {
    this.g = game; this.cache = {}; this.sig = {}; this.jumpArmed = 0; this.resetArmed = 0;
    this.build();
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      this.act(b.dataset.act, b.dataset.arg);
      this.refresh();
    });
    const al = this.el('alloc');
    al.value = game.s.alloc;
    al.addEventListener('input', () => { game.s.alloc = +al.value; this.refresh(); });
  }

  el(id) { return document.getElementById(id); }
  set(id, text) {
    if (this.cache[id] === text) return;
    this.cache[id] = text; const e = this.el(id); if (e) e.textContent = text;
  }
  attr(id, name, val) {
    const k = id + '@' + name; if (this.cache[k] === val) return;
    this.cache[k] = val; const e = this.el(id); if (!e) return;
    if (name === 'disabled') e.disabled = !!val; else if (name === 'class') e.className = val; else if (name === 'width') e.style.width = val; else e.setAttribute(name, val);
  }
  html(id, sig, fn) {
    if (this.sig[id] === sig) return;
    this.sig[id] = sig; this.el(id).innerHTML = fn();
  }

  build() {
    const row = (act, id, name) =>
      `<button class="up" id="${act}-${id}" data-act="${act}" data-arg="${id}">
        <span class="up-name">${name}<i id="${act}-${id}-lv"></i></span>
        <span class="up-fx" id="${act}-${id}-fx"></span>
        <span class="up-cost" id="${act}-${id}-c"></span></button>`;
    this.el('t1list').innerHTML = Object.keys(T1).map(id => row('t1', id, T1[id].name)).join('');
    this.el('t2list').innerHTML = Object.keys(T2).map(id => row('t2', id, T2[id].name)).join('');
    this.el('techlist').innerHTML = TECH.map(t => row('tech', t.id, t.name)).join('');
  }

  act(a, arg) {
    const g = this.g;
    switch (a) {
      case 't1': g.buyT1(arg); break;
      case 't2': g.buyT2(arg); break;
      case 'tech': g.buyTech(arg); break;
      case 'module': g.toggleModule(arg); break;
      case 'slot': g.clearSlot(+arg); break;
      case 'card': g.pickCard(arg); break;
      case 'console':
        if (g.s.phase === PHASE.PASSIVE_MINING_HOLD) g.engageGuardian();
        else if (g.s.phase === PHASE.SECTOR_CLEARED) g.warpNext();
        break;
      case 'jump':
        if (Date.now() < this.jumpArmed) { this.jumpArmed = 0; g.coreJump(); }
        else this.jumpArmed = Date.now() + 4000;
        break;
      case 'dev': g.dev(arg); break;
      case 'reset':
        if (Date.now() < this.resetArmed) { window.__codexReset(); }
        else this.resetArmed = Date.now() + 4000;
        break;
    }
  }

  refresh() {
    const g = this.g, s = g.s, d = g.d, rt = g.rt, P = PHASE, F = MathEngine.fmt;
    const aff = AFFLICTIONS[g.affliction()], countered = g.afflictionCountered();

    // top bar + arena overlay
    this.set('cur-scrap', F(s.scrap)); this.set('cur-iso', F(s.isotopes)); this.set('cur-dm', F(s.darkMatter));
    this.set('scrap-rate', '+' + F(rt.scrapRate) + '/s');
    this.set('sys-label', 'SYSTEM ' + String(s.level).padStart(2, '0'));
    this.set('aff-label', aff.name.toUpperCase() + (g.affliction() === 'NONE' ? '' : countered ? ' · COUNTERED' : ' · ' + aff.desc));
    this.attr('aff-label', 'style', 'color:' + aff.color);
    this.set('phase-chip', s.phase);
    this.attr('phase-chip', 'class', 'chip ph-' + s.phase);
    let sub = '';
    if (s.phase === P.WARPING_IN) sub = s.draft ? 'Choose a draft card on the Bridge to begin' : 'Aligning drill corridor';
    else if (s.phase === P.SWARM_ALERT) sub = 'Counter-swarm inbound';
    else if (s.phase === P.PASSIVE_MINING_HOLD) sub = 'Safe to idle. Scrap accrues. Engage the Guardian when ready.';
    else if (s.phase === P.EMERGENCY_RETREAT) sub = 'Cargo lost. Drones cooling down. Nothing permanent is lost.';
    else if (s.phase === P.SECTOR_CLEARED) sub = 'Reward: ' + (rt.lastReward || 'isotopes') + '. Warp when ready.';
    else if (s.phase === P.GUARDIAN_BOSS) sub = 'Destroy the Sector Guardian';
    this.set('phase-sub', sub);
    this.set('buff', rt.buff ? ANOMALIES[rt.buff.id].name.toUpperCase() + ' · ' + ANOMALIES[rt.buff.id].desc + ' · ' + Math.ceil(rt.buff.t) + 's' : '');
    this.attr('buff', 'style', rt.buff ? 'color:' + ANOMALIES[rt.buff.id].color : '');

    // ---- Column 1: Foundry ----
    for (const id in T1) {
      const lv = s.t1[id], c = g.t1Cost(id);
      this.set('t1-' + id + '-lv', 'L' + lv);
      this.set('t1-' + id + '-fx', T1[id].fx(lv) + ' → ' + T1[id].fx(lv + 1));
      this.set('t1-' + id + '-c', F(c) + ' SC');
      this.attr('t1-' + id, 'disabled', s.scrap < c);
    }
    for (const id in T2) {
      const lv = s.t2[id], c = g.t2Cost(id), gate = g.t2Gate(id);
      this.set('t2-' + id + '-lv', 'L' + lv);
      this.set('t2-' + id + '-fx', gate ? T2[id].fx(lv) + ' → ' + T2[id].fx(lv + 1) : 'Locked: clear system ' + s.bestLevel + ' to raise the cap');
      this.set('t2-' + id + '-c', F(c) + ' ISO');
      this.attr('t2-' + id, 'disabled', s.isotopes < c || !gate);
    }
    for (const t of TECH) {
      const lv = s.tech[t.id], c = g.techCost(t.id), open = g.techUnlocked(t.id);
      this.set('tech-' + t.id + '-lv', 'L' + lv);
      this.set('tech-' + t.id + '-fx', open ? t.desc : 'Locked: needs the node above');
      this.set('tech-' + t.id + '-c', F(c) + ' DM');
      this.attr('tech-' + t.id, 'disabled', s.darkMatter < c || !open);
    }
    const n = g.slotCount();
    this.html('slots', s.slots.join() + n, () => s.slots.map((id, i) =>
      i >= n ? `<div class="slot locked">Locked · ${i === 2 ? 2 : 5} Guardian kills</div>`
        : id ? `<button class="slot full" data-act="slot" data-arg="${i}" title="Remove">${MODULES[id].name}</button>`
          : `<div class="slot">Empty socket</div>`).join(''));
    this.html('inventory', s.modules.join() + s.slots.join() + n, () => s.modules.map(id => {
      const on = s.slots.includes(id), full = !on && s.slots.slice(0, n).every(Boolean);
      return `<button class="mod${on ? ' on' : ''}" data-act="module" data-arg="${id}" ${full ? 'disabled' : ''}>
        <span>${MODULES[id].name}<i>${on ? 'SLOTTED' : full ? 'NO FREE SOCKET' : 'SLOT'}</i></span><small>${MODULES[id].desc}</small></button>`;
    }).join(''));

    const gain = g.jumpGain(), armed = Date.now() < this.jumpArmed;
    this.set('jump', armed ? 'CONFIRM JUMP · RESETS RUN' : gain ? 'GALAXY CORE JUMP · +' + gain + ' DM' : 'GALAXY CORE JUMP');
    this.attr('jump', 'disabled', !g.canJump());
    this.attr('jump', 'class', 'btn jump' + (armed ? ' armed' : ''));
    this.set('jump-note', gain ? (g.canJump() ? 'Resets system level, scrap and Tier 1. Keeps isotopes, Tier 2, modules and tech.' : 'Available while holding orbit or after a Guardian kill.')
      : 'Clear 2 systems in a run to unlock. Systems cleared this run: ' + g.systemsCleared() + '.');

    // ---- Column 3: Bridge ----
    const bar = (id, v, max) => { this.attr(id + '-bar', 'width', Math.max(0, Math.min(100, 100 * v / max)).toFixed(1) + '%'); };
    bar('hull', rt.hull, d.hullMax); this.set('hull-v', Math.max(0, Math.ceil(rt.hull)) + ' / ' + Math.round(d.hullMax));
    bar('shield', rt.shield, d.shieldMax); this.set('shield-v', Math.max(0, Math.ceil(rt.shield)) + ' / ' + Math.round(d.shieldMax));
    const dep = s.planetMax ? 100 * (1 - s.planet / s.planetMax) : 0;
    bar('planet', s.planet, s.planetMax || 1); this.set('planet-v', dep.toFixed(1) + '% depleted');
    this.set('cargo-v', F(s.cargo) + ' unrefined');

    const eff = g.efficiency(), cls = eff >= 80 ? 'secure' : eff >= 50 ? 'caution' : 'critical';
    const idle = s.phase === P.WARPING_IN || s.phase === P.SECTOR_CLEARED;
    this.attr('eff', 'class', 'eff ' + (idle ? 'secure' : cls));
    this.set('eff-name', idle ? 'STANDBY' : cls.toUpperCase());
    this.set('eff-pct', idle ? '--' : eff + '%');
    this.set('eff-note', idle ? 'No hostiles in range.' : cls === 'secure' ? 'Swarms are dispatching targets outside the shield. Safe to go AFK.'
      : cls === 'caution' ? 'Enemies are reaching the Shield Perimeter. Upgrades recommended.' : 'Shield down, hull damage imminent. Emergency warp soon.');

    const a = g.arena, nd = a ? a.drones.length : 0, nm = a ? (a.nMining || 0) : 0;
    this.set('m-drones', F(Math.round(d.capacity * (d.visual ? nd / d.visual : 0))) + ' / ' + F(d.capacity));
    this.set('m-split', (nd - nm) + ' defense · ' + nm + ' mining');
    this.set('m-squad', d.batched ? d.squadrons + ' squadrons · ' + nd + ' nodes · payload x' + d.payload.toFixed(2) : 'Individual nodes · payload x' + d.payload.toFixed(2));
    this.set('m-hostiles', String(a ? a.enemies.length : 0));
    this.set('m-dps', F(g.swarmDps(false)));
    this.set('m-fab', rt.fabLock > 0 ? 'Cooldown ' + Math.ceil(rt.fabLock) + 's' : d.fabCd.toFixed(2) + ' s / drone');
    this.set('alloc-v', s.alloc + '% mining · ' + (100 - s.alloc) + '% defense');
    this.set('m-cards', s.cards.length ? s.cards.map(id => CARDS[id].name).join(', ') : 'None');

    // draft
    this.attr('draft-panel', 'class', 'panel draft' + (s.draft ? '' : ' hidden'));
    this.html('draft', s.draft ? s.draft.join() : '', () => (s.draft || []).map(id =>
      `<button class="card" data-act="card" data-arg="${id}"><b>${CARDS[id].name}</b><small>${CARDS[id].desc}</small></button>`).join(''));

    // guardian console
    const bp = g.bossProfile();
    let label = 'PLANET HARVEST IN PROGRESS', ccls = 'btn console', dis = true;
    if (s.phase === P.PASSIVE_MINING_HOLD) { label = 'ENGAGE GUARDIAN'; ccls += ' engage'; dis = false; }
    else if (s.phase === P.GUARDIAN_BOSS) { const b = a && a.boss; label = 'GUARDIAN ENGAGED · ' + (b ? Math.max(0, Math.ceil(100 * b.hp / b.maxHp)) : 0) + '%'; ccls += ' fighting'; }
    else if (s.phase === P.EMERGENCY_RETREAT) label = 'EMERGENCY WARP';
    else if (s.phase === P.SECTOR_CLEARED) { label = 'WARP TO SYSTEM ' + (s.level + 1); ccls += ' warp'; dis = false; }
    else if (s.phase === P.WARPING_IN) label = 'WARPING IN';
    this.set('console', label); this.attr('console', 'class', ccls); this.attr('console', 'disabled', dis);
    this.set('tele-dps', F(bp.dps)); this.set('tele-req', F(bp.required)); this.set('tele-hp', F(bp.hp));
    this.set('tele-verdict', bp.verdict + ' · ' + Math.round(bp.ratio * 100) + '% of required');
    this.attr('tele-verdict', 'class', 'verdict v-' + bp.verdict);

    // log
    this.html('log', String(g.logVersion), () => g.log.slice(0, 8).map(l => `<li class="${l.cls}">${l.msg}</li>`).join(''));
    this.set('reset', Date.now() < this.resetArmed ? 'Click again to wipe save' : 'Wipe save');
    this.set('dev-fast', 'Sim speed x' + (g.speed || 1));
  }
}

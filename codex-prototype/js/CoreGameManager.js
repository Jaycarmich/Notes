// CoreGameManager: owns the save state, the GamePhaseState machine and the economy.
// The Arena (js/Arena.js) owns moving entities and asks this class for rules.
class CoreGameManager {
  static fresh() {
    return {
      v: 1,
      // Meta (survives Galaxy Core Jump)
      darkMatter: 0, tech: { swarm: 0, salvage: 0, drill: 0, fab: 0, payload: 0 }, jumps: 0,
      // Permanent
      isotopes: 0, t2: { hull: 0, engine: 0, yield: 0 },
      modules: ['flak', 'armor'], slots: [null, null, null, null], guardianKills: 0, bestLevel: 1,
      // Per run / per system
      level: 1, scrap: 0, t1: { cap: 0, fab: 0, shield: 0, pd: 0 }, cards: [],
      planet: 0, planetMax: 0, cargo: 0, alloc: 40,
      phase: PHASE.WARPING_IN, draft: null, draftsTaken: 0,
      devCap: 0, totalKills: 0, lastSeen: Date.now(),
    };
  }

  constructor(saved) {
    const f = CoreGameManager.fresh();
    const s = Object.assign(f, saved && saved.v === 1 ? saved : {});
    for (const k of ['tech', 't2', 't1']) s[k] = Object.assign(CoreGameManager.fresh()[k], s[k]);
    this.s = s;
    this.log = [];
    this.arena = null;
    this.rt = {
      phaseT: 0, hull: 1, shield: 1, sinceHit: 99, sinceHull: 99, shieldFlash: 0, hullFlash: 0,
      fabT: 0, fabLock: 0, alertT: 35, waveBudget: 0, spawnT: 0, anomT: 18,
      buff: null, eff: 1, scrapWin: 0, scrapWinT: 0, scrapRate: 0, lastReward: null,
    };
    this.d = {};
    this.recalc();
    if (!s.planetMax) this.enterSystem();
    else {
      // Entities are not saved, so settle any mid-fight phase to a stable one.
      const P = PHASE;
      if (s.phase === P.SWARM_ALERT) s.phase = P.PASSIVE_MINING;
      if (s.phase === P.GUARDIAN_BOSS || s.phase === P.EMERGENCY_RETREAT) {
        s.phase = s.planet > 0 ? P.PASSIVE_MINING : P.PASSIVE_MINING_HOLD;
      }
      if (s.phase === P.WARPING_IN && !s.draft && s.draftsTaken === 0) s.draft = this.rollDraft();
      this.rt.hull = this.d.hullMax; this.rt.shield = this.d.shieldMax;
      this.offline((Date.now() - (s.lastSeen || Date.now())) / 1000);
    }
  }

  // ---------- derived stats ----------
  slotCount() { return 2 + (this.s.guardianKills >= 2 ? 1 : 0) + (this.s.guardianKills >= 5 ? 1 : 0); }
  hasModule(id) { return this.s.slots.slice(0, this.slotCount()).includes(id); }
  affliction() { return AFFLICTION_ORDER[(this.s.level - 1) % AFFLICTION_ORDER.length]; }
  afflictionCountered() { const a = AFFLICTIONS[this.affliction()]; return !!a.counter && this.hasModule(a.counter); }
  systemsCleared() { return this.s.level - 1 + (this.s.phase === PHASE.SECTOR_CLEARED ? 1 : 0); }

  recalc() {
    const s = this.s, d = this.d, L = s.level, t1 = s.t1, t2 = s.t2, tech = s.tech;
    const has = id => this.hasModule(id), card = id => s.cards.includes(id);
    const buff = this.rt.buff ? this.rt.buff.id : null;
    const aff = this.afflictionCountered() ? 'NONE' : this.affliction();

    d.capacity = Math.floor((capAt(t1.cap) + tech.fab * 4) * (card('hive') ? 1.5 : 1)) + s.devCap;
    const sq = MathEngine.squadron(d.capacity);
    d.visual = sq.visual; d.squadrons = sq.squadrons; d.batched = sq.batched;
    d.payload = sq.payload * (1 + 0.1 * tech.payload);

    d.fabCd = 2.2 * Math.pow(0.88, t1.fab) * Math.pow(0.92, tech.fab) * (card('fastfab') ? 0.6 : 1)
      * (aff === 'CRYO' ? 1.4 : 1) * (has('rails') ? 1.15 : 1) / (buff === 'RAPIDFAB' ? 4 : 1);
    d.shieldR = Math.min(240, 110 + 7 * t1.shield);
    d.shieldMax = 100 * (1 + 0.25 * t1.shield);
    d.shieldRegen = d.shieldMax * 0.03 * (card('reactive') ? 2 : 1) * (has('rad') ? 1.2 : 1)
      * (aff === 'SOLAR' ? 0.4 : 1) * (buff === 'AEGIS' ? 6 : 1);
    d.shieldDmgMult = aff === 'SOLAR' ? 1.3 : 1;
    d.pdRot = 1.2 + 0.4 * t1.pd;
    d.pdDmg = 5 * (1 + 0.2 * t1.pd) * (has('flak') ? 1.6 : 1) * (card('twin') ? 2 : 1) * (aff === 'ION' ? 0.4 : 1);
    d.pdCd = 0.3 / (has('flak') ? 1.3 : 1);
    d.hullMax = 100 * (1 + 0.25 * t2.hull) * (has('armor') ? 1.4 : 1) * (card('glass') ? 0.7 : 1);
    d.droneSpeed = 130 * (1 + 0.1 * t2.engine) * (has('cryo') ? 1.1 : 1) * (aff === 'CRYO' ? 0.65 : 1);
    d.droneDps = 4 * (1 + 0.25 * tech.swarm) * (has('rails') ? 1.35 : 1) * (card('lenses') ? 1.4 : 1)
      * (card('glass') ? 2 : 1) * (aff === 'ION' ? 0.85 : 1) * (buff === 'OVERDRIVE' ? 2 : 1);
    d.mineMult = (1 + 0.25 * tech.drill) * (buff === 'SURGE' ? 3 : 1);
    d.scrapMult = (1 + 0.25 * tech.salvage) * (has('magnet') ? 1.4 : 1) * Math.pow(1.2, L - 1);
    d.isoMult = (1 + 0.2 * t2.yield) * Math.pow(1.2, L - 1);
    d.warpTime = 3 / (1 + 0.15 * t2.engine);
    d.holdRate = 1.5 * d.scrapMult * (buff === 'SURGE' ? 3 : 1);
    d.enemyDmg = Math.pow(1.12, L - 1);
  }

  miningActive() {
    const p = this.s.phase;
    return (p === PHASE.PASSIVE_MINING || p === PHASE.SWARM_ALERT) && this.s.planet > 0;
  }
  canFab() { return this.rt.fabLock <= 0 && this.s.phase !== PHASE.EMERGENCY_RETREAT; }

  // Total swarm DPS if every drone were on defense, plus point defense.
  swarmDps(allDefense) {
    const d = this.d;
    const share = allDefense || !this.miningActive() ? 1 : 1 - this.s.alloc / 100;
    return d.visual * share * d.droneDps * d.payload + (d.pdDmg / d.pdCd) * 0.5;
  }
  bossProfile() {
    const hp = MathEngine.enemyHealth(BOSS_BASE_HP, this.s.level);
    const required = hp / 75;
    const dps = this.swarmDps(true);
    const ratio = dps / required;
    return { hp, required, dps, ratio, verdict: ratio >= 1.5 ? 'FAVORABLE' : ratio >= 0.9 ? 'MARGINAL' : 'INSUFFICIENT' };
  }
  efficiency() {
    const rt = this.rt, d = this.d;
    let r = 100 * (0.55 * rt.eff + 0.45 * (rt.shield / d.shieldMax));
    if (rt.shield <= 0) r = Math.min(r, 15 + 34 * Math.max(0, rt.hull / d.hullMax));
    return Math.max(0, Math.min(100, Math.round(r)));
  }
  resolve(v) { this.rt.eff = this.rt.eff * 0.9 + v * 0.1; }

  // ---------- state machine ----------
  setPhase(next, force) {
    const s = this.s, prev = s.phase;
    if (prev === next) return false;
    if (!force && !TRANSITIONS[prev].includes(next)) {
      console.warn('Illegal phase transition', prev, '->', next);
      return false;
    }
    s.phase = next;
    this.rt.phaseT = 0;
    this.onEnter(next, prev);
    return true;
  }

  onEnter(p, prev) {
    const s = this.s, rt = this.rt, P = PHASE;
    if (p === P.PASSIVE_MINING && prev === P.WARPING_IN) this.say('Drill corridor locked. Harvest started.');
    if (p === P.SWARM_ALERT) {
      rt.waveBudget = 16 + 6 * s.level;
      this.say('Swarm alert: ' + rt.waveBudget + ' hostiles inbound', 'warn');
    }
    if (p === P.PASSIVE_MINING && prev === P.SWARM_ALERT) rt.alertT = 40 + Math.random() * 15;
    if (p === P.PASSIVE_MINING_HOLD && prev !== P.EMERGENCY_RETREAT) {
      this.say('Planet stripped. Holding orbit: scrap accrues, Guardian awaits your order.', 'good');
    }
    if (p === P.GUARDIAN_BOSS) {
      if (this.arena) this.arena.spawnBoss();
      this.say('Sector Guardian engaged', 'bad');
    }
    if (p === P.EMERGENCY_RETREAT) {
      const lost = s.cargo;
      s.cargo = 0;
      rt.fabLock = 12; rt.shield = 0; rt.buff = null;
      if (this.arena) this.arena.clearAll();
      this.say('Hull breach. Emergency retreat: ' + MathEngine.fmt(lost) + ' unrefined cargo lost, drones cooling down.', 'bad');
    }
    if (p === P.SECTOR_CLEARED) {
      const iso = 30 * this.d.isoMult, scrap = 150 * this.d.scrapMult;
      s.isotopes += iso + s.cargo * 0.04 * this.d.isoMult; s.cargo = 0;
      this.addScrap(scrap);
      s.guardianKills++;
      s.bestLevel = Math.max(s.bestLevel, s.level + 1);
      const drop = MODULE_DROPS.find(id => !s.modules.includes(id));
      let extra = '';
      if (drop) { s.modules.push(drop); extra = ' Module recovered: ' + MODULES[drop].name + '.'; }
      else { s.isotopes += iso; extra = ' Bonus isotopes recovered.'; }
      rt.lastReward = '+' + MathEngine.fmt(iso) + ' isotopes' + (drop ? ' · ' + MODULES[drop].name : '');
      if (this.arena) this.arena.clearHostiles();
      this.say('Guardian destroyed. +' + MathEngine.fmt(iso) + ' isotopes.' + extra, 'good');
    }
  }

  enterSystem() {
    const s = this.s, rt = this.rt;
    s.scrap = 0; s.t1 = { cap: 0, fab: 0, shield: 0, pd: 0 }; s.cards = []; s.cargo = 0; s.devCap = 0;
    s.planetMax = 1200 * Math.pow(1.35, s.level - 1); s.planet = s.planetMax;
    s.draftsTaken = 0; s.draft = this.rollDraft();
    s.phase = PHASE.WARPING_IN;
    rt.phaseT = 0; rt.buff = null; rt.eff = 1; rt.alertT = 35; rt.fabLock = 0; rt.fabT = 0; rt.spawnT = 0;
    this.recalc();
    rt.hull = this.d.hullMax; rt.shield = this.d.shieldMax;
    if (this.arena) this.arena.resetForSystem();
    const a = AFFLICTIONS[this.affliction()];
    this.say('Warping into system ' + s.level + '. Sector: ' + a.name + '. Pick a draft card.');
  }

  rollDraft() {
    const pool = Object.keys(CARDS).filter(id => !this.s.cards.includes(id));
    const out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return out;
  }

  // ---------- frame update ----------
  update(dt) {
    const s = this.s, rt = this.rt, P = PHASE;
    this.recalc();
    const d = this.d;
    rt.phaseT += dt;
    rt.shieldFlash = Math.max(0, rt.shieldFlash - dt * 3);
    rt.hullFlash = Math.max(0, rt.hullFlash - dt * 3);
    rt.fabLock = Math.max(0, rt.fabLock - dt);
    rt.eff += (1 - rt.eff) * dt * 0.03;

    if (rt.buff) { rt.buff.t -= dt; if (rt.buff.t <= 0) { this.say(ANOMALIES[rt.buff.id].name + ' hyper-charge expired'); rt.buff = null; } }

    // Shield and hull regeneration
    rt.sinceHit += dt; rt.sinceHull += dt;
    if (s.phase !== P.EMERGENCY_RETREAT) {
      if (rt.shield > 0 || rt.sinceHit > 4) rt.shield += d.shieldRegen * (rt.sinceHit > 4 ? 4 : 1) * dt;
      if (rt.sinceHull > 6) rt.hull += d.hullMax * 0.01 * dt;
    }
    rt.shield = Math.min(rt.shield, d.shieldMax); rt.hull = Math.min(rt.hull, d.hullMax);

    // Refinery: unrefined cargo slowly becomes permanent isotopes
    if (s.cargo > 0) {
      const r = Math.min(s.cargo, Math.max(0.5, s.cargo * 0.04) * dt);
      s.cargo -= r; s.isotopes += r * 0.04 * d.isoMult;
    }

    // Second draft at 50% depletion (does not pause play)
    if (s.draftsTaken === 1 && !s.draft && s.planet <= s.planetMax * 0.5 && s.planet > 0) {
      s.draft = this.rollDraft();
      this.say('Planet at 50%. A second draft card is available.', 'good');
    }

    const combat = s.phase === P.PASSIVE_MINING || s.phase === P.SWARM_ALERT || s.phase === P.PASSIVE_MINING_HOLD || s.phase === P.GUARDIAN_BOSS;
    if (combat && this.arena) {
      rt.anomT -= dt;
      if (rt.anomT <= 0) { rt.anomT = 22 + Math.random() * 20; this.arena.spawnAnomaly(); }
    }

    switch (s.phase) {
      case P.WARPING_IN:
        if (rt.phaseT >= d.warpTime && !s.draft) this.setPhase(P.PASSIVE_MINING);
        break;
      case P.PASSIVE_MINING:
        this.spawnTick(dt, 0.5 * (1 + 0.12 * (s.level - 1)));
        rt.alertT -= dt;
        if (s.planet <= 0) this.setPhase(P.PASSIVE_MINING_HOLD);
        else if (rt.alertT <= 0) this.setPhase(P.SWARM_ALERT);
        break;
      case P.SWARM_ALERT: {
        const rate = (16 + 6 * s.level) / 10;
        if (rt.waveBudget > 0) {
          rt.spawnT += dt * rate;
          while (rt.spawnT >= 1 && rt.waveBudget > 0) { rt.spawnT -= 1; rt.waveBudget--; this.spawnOne(); }
        }
        if (s.planet <= 0) this.setPhase(P.PASSIVE_MINING_HOLD);
        else if (rt.waveBudget <= 0 && rt.phaseT > 14) this.setPhase(P.PASSIVE_MINING);
        break;
      }
      case P.PASSIVE_MINING_HOLD:
        // Mining loop is off. Low-level trickle stays on. Scrap accrues without limit.
        this.spawnTick(dt, 0.25 * (1 + 0.1 * (s.level - 1)));
        this.addScrap(d.holdRate * dt);
        break;
      case P.GUARDIAN_BOSS:
        if (this.arena && this.arena.boss && this.arena.boss.dead) this.setPhase(P.SECTOR_CLEARED);
        break;
      case P.EMERGENCY_RETREAT:
        if (rt.phaseT >= 5) {
          rt.hull = d.hullMax; rt.shield = d.shieldMax * 0.5; rt.sinceHit = 99; rt.eff = 0.7;
          this.setPhase(s.planet > 0 ? P.PASSIVE_MINING : P.PASSIVE_MINING_HOLD);
          rt.alertT = 45;
          this.say('Back on station. No permanent progress lost.');
        }
        break;
      case P.SECTOR_CLEARED:
        break;
    }

    if (combat && rt.hull <= 0 && s.phase !== P.EMERGENCY_RETREAT) { rt.hull = 0; this.setPhase(P.EMERGENCY_RETREAT); }

    rt.scrapWinT += dt;
    if (rt.scrapWinT >= 2) { rt.scrapRate = rt.scrapWin / rt.scrapWinT; rt.scrapWin = 0; rt.scrapWinT = 0; }
  }

  spawnTick(dt, rate) {
    this.rt.spawnT += dt * rate;
    while (this.rt.spawnT >= 1) { this.rt.spawnT -= 1; this.spawnOne(); }
  }
  spawnOne() {
    if (!this.arena || this.arena.enemies.length > 350) return;
    const r = Math.random();
    const type = this.s.level < 2 ? (r < 0.75 ? 'dart' : 'brute') : (r < 0.6 ? 'dart' : r < 0.82 ? 'brute' : 'lancer');
    this.arena.spawnEnemy(type);
  }

  // ---------- events from the arena ----------
  damage(amount) {
    const rt = this.rt;
    if (this.s.phase === PHASE.EMERGENCY_RETREAT) return;
    rt.sinceHit = 0;
    if (rt.shield > 0) {
      rt.shield -= amount * this.d.shieldDmgMult; rt.shieldFlash = 1;
      if (rt.shield <= 0) { rt.shield = 0; this.say('Shield down', 'bad'); }
    } else { rt.hull -= amount; rt.sinceHull = 0; rt.hullFlash = 1; }
  }
  onKill(e) {
    this.s.totalKills++;
    if (!e.breached) this.resolve(1);
    this.addScrap(e.scrap * this.d.scrapMult * (this.s.cards.includes('bounty') ? 2 : 1));
  }
  onBreach() { this.resolve(0); }
  deliver(ore) {
    this.addScrap(0.5 * ore * this.d.scrapMult * (this.s.cards.includes('veins') ? 1.6 : 1));
    this.s.cargo += ore;
  }
  addScrap(n) { this.s.scrap += n; this.rt.scrapWin += n; }
  collectAnomaly(id) {
    this.rt.buff = { id, t: 30 };
    this.recalc();
    if (id === 'AEGIS') { this.rt.shield = Math.min(this.d.shieldMax, this.rt.shield + this.d.shieldMax * 0.5); }
    this.say('Anomaly captured: ' + ANOMALIES[id].name + ' for 30s (' + ANOMALIES[id].desc + ')', 'good');
  }

  // ---------- player commands ----------
  t1Cost(id) { return MathEngine.upgradeCost(T1[id].base, this.s.t1[id]); }
  buyT1(id) {
    const c = this.t1Cost(id);
    if (this.s.scrap < c) return false;
    this.s.scrap -= c; this.s.t1[id]++; return true;
  }
  t2Cost(id) { return MathEngine.upgradeCost(T2[id].base, this.s.t2[id]); }
  t2Gate(id) { return this.s.t2[id] < this.s.bestLevel + 1; } // level cap rises as you clear systems
  buyT2(id) {
    const c = this.t2Cost(id);
    if (this.s.isotopes < c || !this.t2Gate(id)) return false;
    this.s.isotopes -= c; this.s.t2[id]++;
    this.recalc(); return true;
  }
  techCost(id) { return MathEngine.upgradeCost(TECH.find(t => t.id === id).base, this.s.tech[id]); }
  techUnlocked(id) { const i = TECH.findIndex(t => t.id === id); return i === 0 || this.s.tech[TECH[i - 1].id] > 0; }
  buyTech(id) {
    const c = this.techCost(id);
    if (this.s.darkMatter < c || !this.techUnlocked(id)) return false;
    this.s.darkMatter -= c; this.s.tech[id]++; return true;
  }
  toggleModule(id) {
    const s = this.s, n = this.slotCount();
    const at = s.slots.indexOf(id);
    if (at >= 0) { s.slots[at] = null; return true; }
    for (let i = 0; i < n; i++) if (!s.slots[i]) { s.slots[i] = id; return true; }
    return false;
  }
  clearSlot(i) { this.s.slots[i] = null; }
  pickCard(id) {
    const s = this.s;
    if (!s.draft || !s.draft.includes(id)) return false;
    s.cards.push(id); s.draft = null; s.draftsTaken++;
    this.say('Draft card installed: ' + CARDS[id].name);
    return true;
  }
  engageGuardian() {
    if (this.s.phase !== PHASE.PASSIVE_MINING_HOLD) return false;
    return this.setPhase(PHASE.GUARDIAN_BOSS);
  }
  warpNext() {
    if (this.s.phase !== PHASE.SECTOR_CLEARED) return false;
    this.s.level++;
    this.enterSystem();
    return true;
  }
  jumpGain() { const c = this.systemsCleared(); return c >= 2 ? Math.floor(2 * Math.pow(c, 1.5)) : 0; }
  canJump() {
    const p = this.s.phase;
    return this.jumpGain() > 0 && (p === PHASE.PASSIVE_MINING_HOLD || p === PHASE.SECTOR_CLEARED);
  }
  coreJump() {
    if (!this.canJump()) return false;
    const gain = this.jumpGain();
    this.s.darkMatter += gain; this.s.jumps++; this.s.level = 1;
    this.enterSystem();
    this.say('Galaxy Core Jump complete. +' + gain + ' Dark Matter. Run reset to system 1.', 'good');
    return true;
  }

  // ---------- AFK / offline ----------
  offline(sec) {
    if (!(sec > 5)) return;
    const s = this.s, d = this.d, P = PHASE;
    let scrap = 0, iso = 0, t = sec;
    if ((s.phase === P.PASSIVE_MINING || s.phase === P.SWARM_ALERT) && s.planet > 0) {
      const miners = Math.round(d.visual * s.alloc / 100);
      const trip = 2 * 270 / d.droneSpeed + 0.3;
      const rate = miners * 2 * d.payload * d.mineMult / trip;
      if (rate > 0) {
        const ore = Math.min(s.planet, rate * t);
        s.planet -= ore; t -= ore / rate;
        scrap += 0.5 * ore * d.scrapMult * (s.cards.includes('veins') ? 1.6 : 1);
        iso += ore * 0.04 * d.isoMult;
      } else t = 0;
      if (s.planet <= 0.01) { s.planet = 0; this.setPhase(P.PASSIVE_MINING_HOLD, true); }
    }
    if (s.phase === P.PASSIVE_MINING_HOLD) scrap += 1.5 * d.scrapMult * Math.max(0, t);
    if (scrap > 0 || iso > 0) {
      s.scrap += scrap; s.isotopes += iso;
      const mins = sec / 60;
      this.say('Away ' + (mins < 60 ? Math.round(mins) + ' min' : (mins / 60).toFixed(1) + ' h') + ': +' + MathEngine.fmt(scrap) + ' scrap' + (iso > 0 ? ', +' + MathEngine.fmt(iso) + ' isotopes' : ''), 'good');
    }
  }

  dev(action) {
    const s = this.s;
    if (action === 'scrap') this.s.scrap += Math.max(1000, this.s.scrap);
    if (action === 'iso') s.isotopes += 100;
    if (action === 'dm') s.darkMatter += 10;
    if (action === 'deplete' && s.planet > 0) s.planet = Math.min(s.planet, 1);
    if (action === 'cap') { s.devCap += 500; this.say('Dev: +500 drone capacity (watch Swarm Squadron batching past 1,000)'); }
    if (action === 'fast') { this.speed = this.speed === 4 ? 1 : 4; this.say('Dev: sim speed x' + this.speed); }
  }

  say(msg, cls) {
    this.log.unshift({ msg, cls: cls || '' });
    if (this.log.length > 30) this.log.pop();
    this.logVersion = (this.logVersion || 0) + 1;
  }
}

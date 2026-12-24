// Arena: the live simulation view. Entities are plain objects in flat arrays,
// targets are found through a spatial hash, and everything is drawn in a few
// batched canvas paths (no per-entity physics bodies or colliders).

class SpatialGrid {
  constructor(cell) { this.cell = cell; this.map = new Map(); this.used = []; }
  clear() { for (const a of this.used) a.length = 0; this.used.length = 0; }
  key(cx, cy) { return (cx + 512) * 1024 + (cy + 512); }
  insert(e) {
    const k = this.key(Math.floor(e.x / this.cell), Math.floor(e.y / this.cell));
    let a = this.map.get(k);
    if (!a) { a = []; this.map.set(k, a); }
    if (!a.length) this.used.push(a);
    a.push(e);
  }
  nearest(x, y, range) {
    const c = this.cell, r = Math.ceil(range / c), cx = Math.floor(x / c), cy = Math.floor(y / c);
    let best = null, bd = range * range;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const a = this.map.get(this.key(cx + i, cy + j));
      if (!a) continue;
      for (let n = 0; n < a.length; n++) {
        const e = a[n]; if (e.dead) continue;
        const dx = e.x - x, dy = e.y - y, dd = dx * dx + dy * dy;
        if (dd < bd) { bd = dd; best = e; }
      }
    }
    return best;
  }
}

class Arena {
  constructor(canvas, game) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.game = game; game.arena = this;
    this.drones = []; this.enemies = []; this.parts = []; this.anoms = []; this.rings = [];
    this.beams = []; this.boss = null; this.threats = []; this.threatT = 0; this.roleT = 0;
    this.grid = new SpatialGrid(64);
    this.pd = { a: -Math.PI / 2, cd: 0, beam: null };
    this.t = 0; this.W = 300; this.H = 300; this.sc = 1; this.cx = 150; this.cy = 150; this.spawnR = 500;
    this.stars = []; this.motes = [];
    for (let i = 0; i < 140; i++) this.stars.push({ x: Math.random(), y: Math.random(), v: 0.004 + Math.random() * 0.012, s: Math.random() < 0.15 ? 2 : 1 });
    for (let i = 0; i < 70; i++) this.motes.push({ x: Math.random(), y: Math.random(), v: 0.02 + Math.random() * 0.04, p: Math.random() * 6.28 });
    this.resize();
    canvas.addEventListener('pointerdown', e => this.onPointer(e));
    this.resetForSystem();
  }

  resize() {
    const r = this.cv.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = Math.max(50, r.width); this.H = Math.max(50, r.height);
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr);
    this.sc = Math.min(this.H / 700, this.W / 560);
    this.cx = this.W / 2; this.cy = this.H * 0.43;
    this.spawnR = Math.hypot(this.W / 2, this.H * 0.57) / this.sc + 30;
  }

  onPointer(e) {
    const r = this.cv.getBoundingClientRect();
    const x = (e.clientX - r.left - this.cx) / this.sc, y = (e.clientY - r.top - this.cy) / this.sc;
    const reach = e.pointerType === 'mouse' ? 30 : 44;
    for (const a of this.anoms) {
      if (!a.dead && Math.hypot(a.x - x, a.y - y) < reach) {
        a.dead = true; this.burst(a.x, a.y, ANOMALIES[a.type].color, 40, 160);
        this.rings.push({ x: a.x, y: a.y, r: 10, v: 300, life: 0.6, max: 0.6, c: ANOMALIES[a.type].color });
        this.game.collectAnomaly(a.type);
        return;
      }
    }
  }

  // ---------- lifecycle ----------
  resetForSystem() {
    this.clearAll();
    const n = Math.min(6, this.game.d.visual);
    for (let i = 0; i < n; i++) this.addDrone();
  }
  clearHostiles() {
    for (const e of this.enemies) this.burst(e.x, e.y, '#ff4d5e', 6, 90);
    this.enemies.length = 0; this.threats.length = 0; this.boss = null;
    for (const d of this.drones) d.tgt = null;
  }
  clearAll() { this.clearHostiles(); this.drones.length = 0; this.anoms.length = 0; }

  addDrone() {
    const a = Math.random() * 6.283;
    this.drones.push({
      x: Math.cos(a) * 14, y: Math.sin(a) * 14, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40,
      role: 0, tgt: null, ret: Math.random() * 0.3, oa: a, or: 0.45 + Math.random() * 0.45,
      os: (0.35 + Math.random() * 0.4) * (Math.random() < 0.5 ? -1 : 1), side: Math.random() < 0.5 ? -1 : 1,
      ms: 0, load: 0, lane: (Math.random() - 0.5) * 22, fire: false,
    });
  }

  spawnEnemy(type, x, y) {
    const def = ENEMIES[type], L = this.game.s.level;
    if (x === undefined) {
      let a;
      do { a = Math.random() * 6.283; } while (Math.abs(a - Math.PI / 2) < 0.75); // not from behind the planet
      x = Math.cos(a) * this.spawnR; y = Math.sin(a) * this.spawnR;
    }
    const hp = MathEngine.enemyHealth(def.hp, L);
    this.enemies.push({ type, x, y, hp, maxHp: hp, spd: def.spd * (0.85 + Math.random() * 0.3), r: def.r, dmg: def.dmg * this.game.d.enemyDmg, scrap: def.scrap, flak: def.flak, atk: 0, breached: false, dead: false, fireT: 0, rot: Math.random() * 6 });
  }

  spawnBoss() {
    const hp = MathEngine.enemyHealth(BOSS_BASE_HP, this.game.s.level);
    this.boss = { type: 'boss', x: 0, y: -900, hp, maxHp: hp, r: 34, a: -Math.PI / 2, rad: 900, t: 0, lanceT: 3, minT: 4, pulseT: 6, lance: 0, scrap: 0, flak: 0, breached: true, dead: false, rot: 0 };
    this.enemies.push(this.boss);
  }

  spawnAnomaly() {
    const keys = Object.keys(ANOMALIES), type = keys[Math.floor(Math.random() * keys.length)];
    let a;
    do { a = Math.random() * 6.283; } while (Math.abs(a - Math.PI / 2) < 0.9);
    const maxR = Math.min(this.W / 2 / this.sc - 30, 290), r = 130 + Math.random() * Math.max(10, maxR - 130);
    this.anoms.push({ type, x: Math.cos(a) * r, y: Math.sin(a) * r * 0.85, life: 14, dead: false, vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8 });
  }

  burst(x, y, c, n, speed) {
    if (this.parts.length > 1400) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = speed * (0.2 + Math.random() * 0.8), life = 0.3 + Math.random() * 0.5;
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, c });
    }
  }

  kill(e) {
    if (e.dead) return;
    e.dead = true;
    if (e.type === 'boss') {
      this.burst(e.x, e.y, '#ff5df0', 160, 320); this.burst(e.x, e.y, '#ffffff', 60, 200);
      this.rings.push({ x: e.x, y: e.y, r: 20, v: 420, life: 1, max: 1, c: '#ff5df0' });
      return;
    }
    this.burst(e.x, e.y, '#ff4d5e', e.type === 'brute' ? 16 : 8, 110);
    this.game.onKill(e);
  }

  // ---------- update ----------
  update(dt) {
    const g = this.game, d = g.d, rt = g.rt, s = g.s;
    this.t += dt;

    // background drift
    const warp = s.phase === PHASE.WARPING_IN ? Math.max(0, 1 - rt.phaseT / d.warpTime) : s.phase === PHASE.EMERGENCY_RETREAT ? 0.7 : 0;
    this.warp = warp;
    for (const st of this.stars) { st.y += st.v * dt * (1 + warp * 120); if (st.y > 1) { st.y -= 1; st.x = Math.random(); } }
    for (const m of this.motes) { m.y += m.v * dt; m.x += Math.sin(this.t * 0.4 + m.p) * 0.01 * dt + 0.006 * dt; if (m.y > 1) m.y -= 1; if (m.x > 1) m.x -= 1; }

    // spatial index + threat list
    this.grid.clear();
    for (const e of this.enemies) if (!e.dead) this.grid.insert(e);
    this.threatT -= dt;
    if (this.threatT <= 0) {
      this.threatT = 0.2;
      const R = d.shieldR + 230, th = this.threats; th.length = 0;
      for (const e of this.enemies) { if (e.dead) continue; e.dc = Math.hypot(e.x, e.y); if (e.dc < R || e.type === 'boss') th.push(e); }
      th.sort((a, b) => a.dc - b.dc);
    }

    this.updateEnemies(dt);
    this.updateDrones(dt);
    this.updatePD(dt);

    // compaction
    let w = 0;
    for (let i = 0; i < this.enemies.length; i++) { const e = this.enemies[i]; if (!e.dead) this.enemies[w++] = e; }
    this.enemies.length = w;
    w = 0;
    for (let i = 0; i < this.drones.length; i++) { const dr = this.drones[i]; if (!dr.dead) this.drones[w++] = dr; }
    this.drones.length = w;

    w = 0;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i]; p.life -= dt; if (p.life <= 0) continue;
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; this.parts[w++] = p;
    }
    this.parts.length = w;
    this.rings = this.rings.filter(r => { r.life -= dt; r.r += r.v * dt; return r.life > 0; });
    this.anoms = this.anoms.filter(a => { a.life -= dt; a.x += a.vx * dt; a.y += a.vy * dt; return a.life > 0 && !a.dead; });
  }

  updateEnemies(dt) {
    const g = this.game, d = g.d, rt = g.rt;
    const stopR = rt.shield > 0 ? d.shieldR : 26;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]; if (e.dead) continue;
      if (e.type === 'boss') { this.updateBoss(e, dt); continue; }
      const dist = Math.hypot(e.x, e.y) || 1, ux = -e.x / dist, uy = -e.y / dist;
      e.rot += dt; e.fireT = Math.max(0, e.fireT - dt);
      if (e.type === 'lancer') {
        const hold = stopR + 90;
        if (dist > hold) { e.x += ux * e.spd * dt; e.y += uy * e.spd * dt; }
        else {
          e.atk -= dt;
          if (e.atk <= 0) { e.atk = 1.6; e.fireT = 0.18; g.damage(e.dmg); if (!e.breached) { e.breached = true; g.onBreach(); } }
        }
      } else if (dist > stopR + e.r) {
        e.x += ux * e.spd * dt; e.y += uy * e.spd * dt;
      } else if (e.type === 'dart') {
        g.damage(e.dmg); g.onBreach(); e.dead = true;
        this.burst(e.x, e.y, rt.shield > 0 ? '#4de3ff' : '#ffb13d', 10, 120);
      } else {
        if (!e.breached) { e.breached = true; g.onBreach(); }
        g.damage(e.dmg * dt);
        if (Math.random() < dt * 6) this.burst(e.x + ux * e.r, e.y + uy * e.r, '#4de3ff', 1, 60);
      }
    }
  }

  updateBoss(b, dt) {
    const g = this.game, d = g.d, L = g.s.level;
    b.t += dt; b.rot += dt * 0.5; b.lance = Math.max(0, b.lance - dt);
    const target = d.shieldR + 130;
    b.rad += (target - b.rad) * Math.min(1, dt * 1.1);
    b.a += dt * 0.16;
    b.x = Math.cos(b.a) * b.rad; b.y = Math.sin(b.a) * b.rad * 0.72 - 20;
    if (b.rad > target + 60) return;
    const ramp = 1 + b.t / 50;
    b.lanceT -= dt; b.minT -= dt; b.pulseT -= dt;
    if (b.lanceT <= 0) { b.lanceT = 2.2; b.lance = 0.28; g.damage(10 * d.enemyDmg * ramp); }
    if (b.minT <= 0) {
      b.minT = 6;
      for (let i = 0; i < 3 + L; i++) this.spawnEnemy('dart', b.x + (Math.random() - 0.5) * 50, b.y + (Math.random() - 0.5) * 50);
    }
    if (b.pulseT <= 0) {
      b.pulseT = 7;
      this.rings.push({ x: b.x, y: b.y, r: 30, v: 260, life: 0.4, max: 0.4, c: '#ff5df0' });
      for (const dr of this.drones) {
        if (!dr.dead && Math.hypot(dr.x - b.x, dr.y - b.y) < 130 && Math.random() < 0.3) { dr.dead = true; this.burst(dr.x, dr.y, '#4de3ff', 4, 70); }
      }
    }
  }

  acquire(dr) {
    const near = this.grid.nearest(dr.x, dr.y, 110);
    if (near) return near;
    const th = this.threats;
    if (!th.length) return null;
    if (this.boss && !this.boss.dead && Math.random() < 0.55) return this.boss;
    const e = th[Math.floor(Math.random() * Math.random() * th.length)];
    return e.dead ? null : e;
  }

  updateDrones(dt) {
    const g = this.game, d = g.d, rt = g.rt, s = g.s;
    // fabrication
    if (g.canFab() && s.phase !== PHASE.WARPING_IN) {
      if (this.drones.length < d.visual) {
        rt.fabT += dt; let c = 0;
        while (rt.fabT >= d.fabCd && this.drones.length < d.visual && c++ < 60) { rt.fabT -= d.fabCd; this.addDrone(); }
        if (c >= 60) rt.fabT = 0;
      } else rt.fabT = 0;
    }
    if (this.drones.length > d.visual) this.drones.length = d.visual;

    // split roles between mining and defense
    const mining = g.miningActive();
    this.roleT -= dt;
    if (this.roleT <= 0) {
      this.roleT = 0.4;
      const want = mining ? Math.round(this.drones.length * s.alloc / 100) : 0;
      let have = 0; for (const dr of this.drones) if (dr.role === 1) have++;
      for (let i = this.drones.length - 1; i >= 0 && have !== want; i--) {
        const dr = this.drones[i];
        if (have < want && dr.role === 0) { dr.role = 1; dr.tgt = null; dr.ms = 0; have++; }
        else if (have > want && dr.role === 1) { dr.role = 0; if (dr.load) { g.deliver(dr.load); dr.load = 0; } have--; }
      }
      this.nMining = have; this.nDefense = this.drones.length - have;
    }

    const beams = this.beams; beams.length = 0;
    const dps = d.droneDps * d.payload, spd = d.droneSpeed, leash = d.shieldR + 260;
    for (let i = 0; i < this.drones.length; i++) {
      const dr = this.drones[i]; if (dr.dead) continue;
      let tx, ty, sp = spd;
      if (dr.role === 1) {
        tx = dr.lane; ty = dr.ms === 0 ? PLANET_Y - 6 : 22;
        if (Math.abs(dr.y - ty) < 8) {
          if (dr.ms === 0) {
            const take = Math.min(s.planet, 2 * d.payload * d.mineMult);
            s.planet -= take; dr.load = take; dr.ms = 1;
            if (take > 0 && Math.random() < 0.5) this.burst(dr.x, PLANET_Y, '#ffb13d', 2, 50);
          } else { if (dr.load) { g.deliver(dr.load); dr.load = 0; } dr.ms = 0; }
        }
      } else {
        dr.fire = false;
        let e = dr.tgt;
        if (e && (e.dead || (e.type !== 'boss' && e.x * e.x + e.y * e.y > leash * leash))) e = dr.tgt = null;
        if (!e) { dr.ret -= dt; if (dr.ret <= 0) { dr.ret = 0.15 + Math.random() * 0.3; e = dr.tgt = this.acquire(dr); } }
        if (e) {
          const dx = e.x - dr.x, dy = e.y - dr.y, dist = Math.hypot(dx, dy) || 1;
          if (dist < 48 + e.r) {
            dr.fire = true;
            e.hp -= dps * dt;
            if (beams.length < 2400) beams.push(dr.x, dr.y, e.x, e.y);
            if (e.hp <= 0) this.kill(e);
            else if (e.flak && Math.random() < e.flak * dt) { dr.dead = true; this.burst(dr.x, dr.y, '#4de3ff', 4, 70); continue; }
            // strafe around the target
            tx = e.x - dy / dist * 34 * dr.side - dx / dist * 20; ty = e.y + dx / dist * 34 * dr.side - dy / dist * 20; sp = spd * 0.6;
          } else { tx = e.x; ty = e.y; }
        } else {
          dr.oa += dt * dr.os;
          tx = Math.cos(dr.oa) * dr.or * d.shieldR; ty = Math.sin(dr.oa) * dr.or * d.shieldR; sp = spd * 0.55;
        }
      }
      const dx = tx - dr.x, dy = ty - dr.y, dist = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, dt * 5);
      dr.vx += (dx / dist * sp - dr.vx) * k; dr.vy += (dy / dist * sp - dr.vy) * k;
      dr.x += dr.vx * dt; dr.y += dr.vy * dt;
    }
  }

  updatePD(dt) {
    const g = this.game, d = g.d, pd = this.pd;
    pd.cd -= dt; if (pd.beam) { pd.beam.t -= dt; if (pd.beam.t <= 0) pd.beam = null; }
    if (g.s.phase === PHASE.EMERGENCY_RETREAT || g.s.phase === PHASE.WARPING_IN) return;
    let e = null;
    for (const t of this.threats) { if (!t.dead && t.type !== 'boss') { e = t; break; } }
    if (!e && this.boss && !this.boss.dead) e = this.boss;
    if (!e || Math.hypot(e.x, e.y) > d.shieldR + 90 + (e.type === 'boss' ? 200 : 0)) { pd.a += dt * 0.3; return; }
    const want = Math.atan2(e.y, e.x);
    let diff = want - pd.a; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const step = d.pdRot * dt;
    pd.a += Math.abs(diff) < step ? diff : Math.sign(diff) * step;
    if (Math.abs(diff) < 0.12 && pd.cd <= 0) {
      pd.cd = d.pdCd; e.hp -= d.pdDmg; pd.beam = { x: e.x, y: e.y, t: 0.07 };
      this.burst(e.x, e.y, '#5dffa0', 2, 60);
      if (e.hp <= 0) this.kill(e);
    }
  }

  // ---------- render ----------
  render() {
    const c = this.ctx, g = this.game, d = g.d, rt = g.rt, s = g.s, W = this.W, H = this.H, t = this.t;
    const P = PHASE, aff = AFFLICTIONS[g.affliction()];
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);

    // stars (screen space)
    const warp = this.warp || 0;
    c.fillStyle = '#9fb8c8'; c.strokeStyle = 'rgba(159,184,200,.6)'; c.lineWidth = 1;
    if (warp > 0.03) {
      c.beginPath();
      for (const st of this.stars) { const x = st.x * W, y = st.y * H; c.moveTo(x, y); c.lineTo(x, y - warp * 90 * st.v * 80); }
      c.stroke();
    } else {
      c.globalAlpha = 0.7;
      for (const st of this.stars) c.fillRect(st.x * W, st.y * H, st.s, st.s);
    }
    // sector affliction particles
    if (g.affliction() !== 'NONE') {
      c.fillStyle = aff.color;
      for (const m of this.motes) { c.globalAlpha = 0.18 + 0.22 * Math.sin(t * 1.5 + m.p) ** 2; c.fillRect(m.x * W, m.y * H, 2, 2); }
      c.globalAlpha = 0.05; c.fillRect(0, 0, W, H);
    }
    c.globalAlpha = 1;

    c.translate(this.cx, this.cy); c.scale(this.sc, this.sc);
    c.lineJoin = 'round';

    // planet
    const PR = 520, frac = s.planetMax ? s.planet / s.planetMax : 0, py = PLANET_Y + PR;
    const grad = c.createRadialGradient(0, py, PR * 0.8, 0, py, PR);
    grad.addColorStop(0, '#05070b'); grad.addColorStop(1, frac > 0 ? 'rgba(255,177,61,' + (0.05 + 0.12 * frac) + ')' : 'rgba(255,77,94,.07)');
    c.fillStyle = grad; c.beginPath(); c.arc(0, py, PR, 0, 6.283); c.fill();
    c.strokeStyle = frac > 0 ? '#ffb13d' : '#5c3a40'; c.lineWidth = 2; c.globalAlpha = 0.35 + 0.65 * frac;
    c.beginPath(); c.arc(0, py, PR, 0, 6.283); c.stroke();
    c.lineWidth = 1;
    for (let i = 1; i <= 6; i++) {
      c.globalAlpha = frac > (6 - i) / 6 ? 0.28 : 0.05;
      c.beginPath(); c.arc(0, py, PR - i * 11, Math.PI * 1.32, Math.PI * 1.68); c.stroke();
    }
    c.globalAlpha = 1;

    // mining corridor
    if (g.miningActive()) {
      const cg = c.createLinearGradient(0, 20, 0, PLANET_Y);
      cg.addColorStop(0, 'rgba(255,177,61,0)'); cg.addColorStop(0.3, 'rgba(255,177,61,.5)'); cg.addColorStop(1, 'rgba(255,177,61,.15)');
      c.strokeStyle = cg; c.lineWidth = 1; c.setLineDash([10, 14]); c.lineDashOffset = -t * 60;
      c.beginPath(); c.moveTo(-16, 20); c.lineTo(-16, PLANET_Y); c.moveTo(16, 20); c.lineTo(16, PLANET_Y); c.stroke();
      c.setLineDash([]);
      c.fillStyle = 'rgba(255,177,61,.035)'; c.fillRect(-16, 20, 32, PLANET_Y - 20);
    }

    c.globalCompositeOperation = 'lighter';

    // shield perimeter
    const sf = Math.max(0, rt.shield / d.shieldMax);
    if (s.phase !== P.EMERGENCY_RETREAT) {
      if (sf > 0) {
        c.strokeStyle = '#4de3ff'; c.shadowColor = '#4de3ff'; c.shadowBlur = 14 + rt.shieldFlash * 20;
        c.globalAlpha = 0.25 + 0.55 * sf + rt.shieldFlash * 0.2; c.lineWidth = 1.5 + rt.shieldFlash * 2;
        c.beginPath(); c.arc(0, 0, d.shieldR, 0, 6.283); c.stroke();
        c.shadowBlur = 0; c.globalAlpha = 0.04 + rt.shieldFlash * 0.05; c.fillStyle = '#4de3ff'; c.fill();
      } else {
        c.strokeStyle = '#ff4d5e'; c.globalAlpha = 0.35 + 0.2 * Math.sin(t * 8); c.lineWidth = 1; c.setLineDash([4, 10]);
        c.beginPath(); c.arc(0, 0, d.shieldR, 0, 6.283); c.stroke(); c.setLineDash([]);
      }
    }
    c.globalAlpha = 1; c.shadowBlur = 0;

    // drone lasers
    const b = this.beams;
    if (b.length) {
      c.strokeStyle = 'rgba(93,255,160,.55)'; c.lineWidth = 1; c.beginPath();
      for (let i = 0; i < b.length; i += 4) { c.moveTo(b[i], b[i + 1]); c.lineTo(b[i + 2], b[i + 3]); }
      c.stroke();
    }

    // drones: trails then hulls, one path per role
    for (let role = 0; role < 2; role++) {
      const col = role ? '#ffb13d' : '#4de3ff';
      c.strokeStyle = col; c.globalAlpha = 0.3; c.lineWidth = 1; c.beginPath();
      for (const dr of this.drones) { if (dr.role !== role) continue; c.moveTo(dr.x, dr.y); c.lineTo(dr.x - dr.vx * 0.09, dr.y - dr.vy * 0.09); }
      c.stroke();
      c.fillStyle = col; c.globalAlpha = 0.95; c.beginPath();
      const big = d.batched ? 1.25 : 1;
      for (const dr of this.drones) {
        if (dr.role !== role) continue;
        const sp = Math.hypot(dr.vx, dr.vy) || 1, ux = dr.vx / sp, uy = dr.vy / sp, x = dr.x, y = dr.y, n = 4.5 * big, w = 2.6 * big;
        c.moveTo(x + ux * n, y + uy * n); c.lineTo(x - ux * w - uy * w, y - uy * w + ux * w); c.lineTo(x - ux * w + uy * w, y - uy * w - ux * w); c.closePath();
      }
      c.fill();
    }
    c.globalAlpha = 1;

    // enemies
    c.strokeStyle = '#ff4d5e'; c.fillStyle = 'rgba(255,77,94,.22)'; c.lineWidth = 1.5; c.beginPath();
    for (const e of this.enemies) {
      if (e.dead || e.type === 'boss') continue;
      const x = e.x, y = e.y, r = e.r;
      if (e.type === 'dart') {
        const dist = Math.hypot(x, y) || 1, ux = -x / dist, uy = -y / dist;
        c.moveTo(x + ux * r, y + uy * r); c.lineTo(x - ux * r - uy * r * 0.7, y - uy * r + ux * r * 0.7); c.lineTo(x - ux * r + uy * r * 0.7, y - uy * r - ux * r * 0.7); c.closePath();
      } else if (e.type === 'brute') {
        for (let k = 0; k < 6; k++) { const a = e.rot * 0.6 + k * 1.0472, px = x + Math.cos(a) * r, pY = y + Math.sin(a) * r; k ? c.lineTo(px, pY) : c.moveTo(px, pY); }
        c.closePath();
      } else {
        c.moveTo(x, y - r * 1.3); c.lineTo(x + r * 0.8, y); c.lineTo(x, y + r * 1.3); c.lineTo(x - r * 0.8, y); c.closePath();
      }
    }
    c.fill(); c.stroke();
    // lancer beams
    c.strokeStyle = '#ff8a5e'; c.lineWidth = 2; c.beginPath();
    const hitR = sf > 0 ? d.shieldR : 20;
    for (const e of this.enemies) {
      if (e.dead || e.type !== 'lancer' || e.fireT <= 0) continue;
      const dist = Math.hypot(e.x, e.y) || 1; c.moveTo(e.x, e.y); c.lineTo(e.x / dist * hitR, e.y / dist * hitR);
    }
    c.stroke();

    // guardian
    const bo = this.boss;
    if (bo && !bo.dead) {
      c.strokeStyle = '#ff5df0'; c.shadowColor = '#ff5df0'; c.shadowBlur = 18; c.lineWidth = 2;
      this.poly(c, bo.x, bo.y, bo.r, 8, bo.rot); c.stroke();
      c.fillStyle = 'rgba(255,93,240,.12)'; c.fill();
      this.poly(c, bo.x, bo.y, bo.r * 0.62, 4, -bo.rot * 1.7); c.stroke();
      c.shadowBlur = 0;
      c.fillStyle = '#fff'; c.beginPath(); c.arc(bo.x, bo.y, 4 + 2 * Math.sin(t * 6), 0, 6.283); c.fill();
      if (bo.lance > 0) {
        const dist = Math.hypot(bo.x, bo.y) || 1;
        c.strokeStyle = '#ff5df0'; c.lineWidth = 2 + bo.lance * 14; c.globalAlpha = Math.min(1, bo.lance * 4);
        c.beginPath(); c.moveTo(bo.x, bo.y); c.lineTo(bo.x / dist * hitR, bo.y / dist * hitR); c.stroke(); c.globalAlpha = 1;
      }
      const bw = 90, hp = Math.max(0, bo.hp / bo.maxHp);
      c.fillStyle = 'rgba(255,93,240,.25)'; c.fillRect(bo.x - bw / 2, bo.y - bo.r - 16, bw, 4);
      c.fillStyle = '#ff5df0'; c.fillRect(bo.x - bw / 2, bo.y - bo.r - 16, bw * hp, 4);
    }

    // mothership
    if (s.phase !== P.EMERGENCY_RETREAT || Math.sin(t * 30) > 0) {
      const alpha = s.phase === P.WARPING_IN ? Math.min(1, 1 - warp + 0.15) : 1;
      c.globalAlpha = alpha;
      const hc = rt.hullFlash > 0.1 ? '#ff4d5e' : '#e8f6ff';
      c.strokeStyle = hc; c.shadowColor = '#4de3ff'; c.shadowBlur = 16; c.lineWidth = 2;
      this.poly(c, 0, 0, 22, 6, Math.PI / 6); c.stroke();
      c.fillStyle = 'rgba(77,227,255,.1)'; c.fill();
      c.shadowBlur = 0; c.lineWidth = 1.2; c.strokeStyle = '#4de3ff';
      this.poly(c, 0, 0, 11, 3, t * 0.5); c.stroke();
      // point-defense turret
      c.strokeStyle = '#5dffa0'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(Math.cos(this.pd.a) * 14, Math.sin(this.pd.a) * 14); c.lineTo(Math.cos(this.pd.a) * 30, Math.sin(this.pd.a) * 30); c.stroke();
      if (this.pd.beam) { c.lineWidth = 1.5; c.beginPath(); c.moveTo(Math.cos(this.pd.a) * 30, Math.sin(this.pd.a) * 30); c.lineTo(this.pd.beam.x, this.pd.beam.y); c.stroke(); }
      c.globalAlpha = 1;
    }

    // particles
    let last = null;
    for (const p of this.parts) {
      if (p.c !== last) { c.fillStyle = p.c; last = p.c; }
      c.globalAlpha = p.life / p.max; c.fillRect(p.x - 1, p.y - 1, 2, 2);
    }
    for (const r of this.rings) { c.globalAlpha = r.life / r.max; c.strokeStyle = r.c; c.lineWidth = 2; c.beginPath(); c.arc(r.x, r.y, r.r, 0, 6.283); c.stroke(); }
    c.globalAlpha = 1;

    // anomalies
    for (const a of this.anoms) {
      const col = ANOMALIES[a.type].color, pulse = 1 + 0.2 * Math.sin(t * 6), fade = Math.min(1, a.life / 3);
      c.globalAlpha = fade; c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = 16; c.lineWidth = 2;
      this.poly(c, a.x, a.y, 11 * pulse, 4, t * 2); c.stroke();
      c.shadowBlur = 0; c.lineWidth = 1; c.globalAlpha = fade * 0.5;
      c.beginPath(); c.arc(a.x, a.y, 20 + 4 * Math.sin(t * 3), 0, 6.283); c.stroke();
      c.globalAlpha = fade; c.fillStyle = col; c.font = '600 9px ui-monospace, monospace'; c.textAlign = 'center';
      c.fillText(ANOMALIES[a.type].name.toUpperCase(), a.x, a.y + 38);
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }

  poly(c, x, y, r, n, rot) {
    c.beginPath();
    for (let k = 0; k < n; k++) { const a = rot + k * 6.283185 / n; k ? c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    c.closePath();
  }
}

// Canvas rendering. Reads game state, never writes it (the only state it owns
// is the camera in `view`). PROTOTYPE: everything is flat vector "hologram"
// shapes; there is no art, no sprites, no audio.
import { FIELD, SLOTS, STRUCTURES, ENEMIES, HATCH, OVERRIDE, HARVEST, BREACH, RUN } from '../config.js';
import { effective, hatchSensor } from '../sim/world.js';

const C = {
  bg: '#07121c', grid: 'rgba(90,190,220,0.16)', line: '#4fd1e8', dim: 'rgba(79,209,232,0.4)',
  amber: '#ffb347', red: '#ff5a4d', green: '#6fe39a', violet: '#d48cff', text: '#cfeaf2', gold: '#ffd75e',
};
const FONT = '"Chakra Petch", "Trebuchet MS", sans-serif';
const TAU = Math.PI * 2;

export function createView(canvas) {
  const view = { canvas, ctx: canvas.getContext('2d'), w: 1, h: 1, dpr: 1, base: 1, zoom: 1, camX: 0, camY: 0 };
  resizeView(view);
  return view;
}

export function resizeView(view) {
  const rect = view.canvas.getBoundingClientRect();
  view.dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  view.w = Math.max(1, rect.width);
  view.h = Math.max(1, rect.height);
  view.canvas.width = Math.round(view.w * view.dpr);
  view.canvas.height = Math.round(view.h * view.dpr);
  view.base = Math.min(view.w, view.h) / (2 * FIELD.radius);
}

export const scaleOf = (view) => view.base * view.zoom;
export function screenToWorld(view, sx, sy) {
  const k = scaleOf(view);
  return { x: (sx - view.w / 2) / k + view.camX, y: (sy - view.h / 2) / k + view.camY };
}
/** Corridor x (0..length) for a screen x during a breach. */
export function screenToCorridor(view, sx) {
  const m = corridorMargin(view);
  return Math.max(0, Math.min(BREACH.length, ((sx - m) / (view.w - 2 * m)) * BREACH.length));
}
const corridorMargin = (view) => Math.max(16, view.w * 0.05);

export function draw(view, game, dt) {
  const { ctx } = view;
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, view.w, view.h);
  if (game.phase === 'breach') return drawBreach(view, game);

  // Camera: centred on the hatch, or zoomed onto the overridden turret.
  const run = game.run, w = run?.world;
  const over = w && w.override != null ? run.structures.find((s) => s.id === w.override) : null;
  const tz = over ? OVERRIDE.zoom : 1, tx = over ? over.x : 0, ty = over ? over.y : 0;
  const k = Math.min(1, dt * 6);
  view.zoom += (tz - view.zoom) * k; view.camX += (tx - view.camX) * k; view.camY += (ty - view.camY) * k;

  const s = scaleOf(view);
  ctx.save();
  ctx.translate(view.w / 2, view.h / 2);
  ctx.scale(s, s);
  ctx.translate(-view.camX, -view.camY);
  const px = 1 / s; // one screen pixel in world units

  drawField(ctx, px);
  if (run) {
    drawSensors(ctx, run, px);
    drawBearings(ctx, run, game, px);
    drawSlots(ctx, run, game, px);
    if (w) drawPiles(ctx, w, game, px);
    drawStructures(ctx, run, game, px);
    drawHatch(ctx, run, px);
    if (w) drawWorld(ctx, run, w, game, px);
  }
  ctx.restore();

  if (over) drawOverrideHud(view, run, w, over);
  if (run) drawBanner(view, game);
}

// ---- static field -----------------------------------------------------------

function ring(ctx, r) { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); }

function drawField(ctx, px) {
  ctx.lineWidth = px;
  ctx.strokeStyle = C.grid;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 30, Math.sin(a) * 30); ctx.lineTo(Math.cos(a) * FIELD.radius, Math.sin(a) * FIELD.radius); ctx.stroke();
  }
  ctx.setLineDash([6 * px, 6 * px]);
  ctx.strokeStyle = C.dim;
  ring(ctx, FIELD.inner); ring(ctx, FIELD.mid); ring(ctx, FIELD.outer);
  ctx.setLineDash([]);
  ctx.strokeStyle = C.grid; ring(ctx, FIELD.radius - 2);
  ctx.fillStyle = C.dim;
  ctx.font = `600 ${11 * px}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('INNER RING', 0, FIELD.inner - 5 * px);
  ctx.fillText('THE CHOKE', 0, FIELD.mid - 5 * px);
  ctx.fillText('THE HORIZON', 0, FIELD.outer - 5 * px);
}

function drawSensors(ctx, run, px) {
  ctx.fillStyle = 'rgba(79,209,232,0.045)';
  ctx.strokeStyle = 'rgba(79,209,232,0.18)';
  ctx.lineWidth = px;
  const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.stroke(); };
  circle(0, 0, hatchSensor(run));
  for (const s of run.structures) if (s.type === 'radar') circle(s.x, s.y, effective(run, s).sensor);
}

/** Attack bearings for the coming (night) or current (sortie) wave. */
function drawBearings(ctx, run, game, px) {
  const bearings = game.phase === 'night' ? run.nextWave?.bearings : game.phase === 'sortie' ? run.world?.bearings : null;
  if (!bearings) return;
  ctx.fillStyle = C.red;
  for (const a of bearings) {
    ctx.save();
    ctx.rotate(a);
    ctx.translate(FIELD.radius - 6, 0);
    ctx.globalAlpha = 0.25;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(-FIELD.radius + 6, 0, FIELD.radius - 6, -0.3, 0.3); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(-10, -13); ctx.lineTo(-10, 13); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawSlots(ctx, run, game, px) {
  const night = game.phase === 'night';
  for (const slot of SLOTS) {
    const occupied = run.structures.some((s) => s.slotId === slot.id);
    if (!occupied) {
      ctx.strokeStyle = night ? C.line : C.grid;
      ctx.lineWidth = px * (night ? 1.5 : 1);
      ctx.beginPath();
      ctx.moveTo(slot.x, slot.y - 9); ctx.lineTo(slot.x + 9, slot.y); ctx.lineTo(slot.x, slot.y + 9); ctx.lineTo(slot.x - 9, slot.y); ctx.closePath();
      ctx.stroke();
      if (night) { ctx.fillStyle = C.dim; ctx.font = `600 ${11 * px}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('+', slot.x, slot.y + 4 * px); }
    }
    if (night && game.selectedSlot === slot.id) {
      ctx.strokeStyle = C.amber; ctx.lineWidth = 2 * px;
      ctx.beginPath(); ctx.arc(slot.x, slot.y, 17, 0, TAU); ctx.stroke();
    }
  }
}

// ---- structures -------------------------------------------------------------

function drawStructures(ctx, run, game, px) {
  const w = run.world;
  for (const s of run.structures) {
    const def = STRUCTURES[s.type], st = effective(run, s);
    const selected = (game.phase === 'night' && game.selectedSlot === s.slotId) || (w && w.override === s.id);
    if (selected && st.range) {
      ctx.strokeStyle = 'rgba(255,179,71,0.5)'; ctx.lineWidth = px;
      ctx.beginPath(); ctx.arc(s.x, s.y, st.range * (w && w.override === s.id ? OVERRIDE.range : 1), 0, TAU); ctx.stroke();
    }
    if (s.type === 'mines') {
      ctx.strokeStyle = s.charges > 0 ? 'rgba(255,179,71,0.5)' : C.grid; ctx.lineWidth = px;
      ctx.setLineDash([3 * px, 4 * px]);
      ctx.beginPath(); ctx.arc(s.x, s.y, def.fieldRadius, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C.amber;
      for (let i = 0; i < s.charges; i++) {
        const a = i * 2.4, r = 10 + (i % 4) * 11;
        ctx.beginPath(); ctx.arc(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, Math.max(2, 1.5 * px), 0, TAU); ctx.fill();
      }
      continue;
    }
    if (s.type === 'pulsar' && s.active && w) {
      const half = def.halfAngle * run.mods.pulsar * (w.override === s.id ? 1.5 : 1);
      ctx.fillStyle = 'rgba(212,140,255,0.16)';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.arc(s.x, s.y, st.range, s.angle - half, s.angle + half); ctx.closePath(); ctx.fill();
    }
    // body
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.lineWidth = 1.6 * px;
    ctx.strokeStyle = s.overheated ? C.red : C.line;
    ctx.fillStyle = '#0c2433';
    if (s.type === 'radar') {
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill(); ctx.stroke();
      const a = (performance.now() / 600) % TAU;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13); ctx.stroke();
    } else if (s.type === 'anvil') {
      ctx.beginPath(); ctx.rect(-8, -8, 16, 16); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-5, 5); ctx.lineTo(0, -6); ctx.lineTo(5, 5); ctx.stroke();
    } else {
      const sides = s.type === 'flak' ? 6 : s.type === 'ciws' ? 8 : s.type === 'pulsar' ? 3 : 4;
      ctx.beginPath();
      for (let i = 0; i < sides; i++) { const a = (i / sides) * TAU + Math.PI / sides; ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.rotate(s.angle);
      ctx.lineWidth = (s.type === 'flak' ? 3.5 : 2.2) * px;
      ctx.strokeStyle = s.type === 'pulsar' ? C.violet : C.text;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(15, 0); ctx.stroke();
    }
    ctx.restore();
    // level pips
    ctx.fillStyle = C.amber;
    for (let i = 1; i < s.level; i++) ctx.fillRect(s.x - 8 + (i - 1) * 6, s.y + 12, 4, 2.5);
    // hp bar when damaged
    if (s.hp < s.maxHp) bar(ctx, s.x - 11, s.y - 17, 22, 3, s.hp / s.maxHp, s.hp / s.maxHp > 0.4 ? C.green : C.red);
    // heat
    if (def.heatPerShot && s.heat > 0.02) bar(ctx, s.x - 11, s.y + 16, 22, 3, s.heat, s.overheated ? C.red : C.amber);
  }
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
}

function drawHatch(ctx, run, px) {
  const h = run.hatch;
  ctx.lineWidth = 2 * px;
  ctx.strokeStyle = C.line; ctx.fillStyle = '#0c2433';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.lineTo(Math.cos(a) * HATCH.radius, Math.sin(a) * HATCH.radius); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = h.hp / h.maxHp > 0.35 ? C.line : C.red;
  ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
  if (h.shield > 0) {
    ctx.strokeStyle = `rgba(120,220,255,${0.25 + 0.6 * (h.shield / h.maxShield)})`;
    ctx.lineWidth = 2.5 * px;
    ctx.beginPath(); ctx.arc(0, 0, HATCH.radius + 7, -Math.PI / 2, -Math.PI / 2 + TAU * (h.shield / h.maxShield)); ctx.stroke();
  }
}

// ---- dynamic world ----------------------------------------------------------

function drawPiles(ctx, w, game, px) {
  const harvest = game.phase === 'harvest';
  for (const p of w.piles) {
    const r = Math.max(3 * px, Math.min(12, 3 + Math.sqrt(p.value) * 1.3));
    ctx.globalAlpha = harvest ? 1 : 0.45;
    ctx.fillStyle = p.elite ? C.gold : '#8fa3ad';
    ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r);
    if (harvest) {
      ctx.fillStyle = C.text; ctx.font = `600 ${11 * px}px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText(Math.round(p.value), p.x, p.y - r / 2 - 4 * px);
      if (p.marked) {
        ctx.strokeStyle = C.green; ctx.lineWidth = 2 * px;
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 5 * px, 0, TAU); ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
}

function drawWorld(ctx, run, w, game, px) {
  // rally marker
  if (game.phase === 'sortie') {
    ctx.strokeStyle = C.green; ctx.lineWidth = px;
    ctx.beginPath(); ctx.arc(w.rally.x, w.rally.y, 34, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w.rally.x - 6, w.rally.y); ctx.lineTo(w.rally.x + 6, w.rally.y); ctx.moveTo(w.rally.x, w.rally.y - 6); ctx.lineTo(w.rally.x, w.rally.y + 6); ctx.stroke();
  }

  for (const e of w.enemies) {
    if (!e.detected || e.dead) continue;
    const def = ENEMIES[e.type];
    const r = Math.max(def.radius, 2.2 * px);
    if (e.type === 'tether') {
      ctx.strokeStyle = 'rgba(255,179,71,0.25)'; ctx.lineWidth = px;
      ctx.beginPath(); ctx.moveTo(e.sx, e.sy); ctx.lineTo(e.x, e.y); ctx.stroke();
    }
    const color = e.flash > 0 ? '#fff' : e.jam > 0 ? C.violet : e.type === 'tether' ? C.amber : e.type === 'lattice' ? '#ff7ad1' : C.red;
    ctx.fillStyle = color; ctx.strokeStyle = color;
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.type === 'micro') {
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    } else if (e.type === 'heavy') {
      ctx.lineWidth = 2 * px; ctx.fillStyle = '#3a1210';
      ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill();
    } else if (e.type === 'lattice') {
      ctx.beginPath(); ctx.moveTo(0, -r * 1.4); ctx.lineTo(r * 1.4, 0); ctx.lineTo(0, r * 1.4); ctx.lineTo(-r * 1.4, 0); ctx.closePath(); ctx.fill();
    } else {
      ctx.rotate(Math.atan2(e.vy, e.vx));
      const k = e.type === 'mother' ? 1.3 : 1.5;
      ctx.beginPath(); ctx.moveTo(r * k, 0); ctx.lineTo(-r, r); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r, -r); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    if (def.heavy) bar(ctx, e.x - 13, e.y - r - 7, 26, 3, e.hp / e.maxHp, C.red);
  }

  ctx.fillStyle = C.green;
  for (const d of w.defenders) {
    ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(Math.atan2(d.vy, d.vx));
    const r = Math.max(4, 2.5 * px);
    ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r, r * 0.7); ctx.lineTo(-r, -r * 0.7); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  for (const c of w.cargo) {
    if (c.state === 'idle') continue;
    const r = Math.max(5, 3 * px);
    ctx.strokeStyle = C.green; ctx.lineWidth = 1.5 * px; ctx.fillStyle = c.load ? (c.elite ? C.gold : '#8fa3ad') : C.bg;
    ctx.beginPath(); ctx.rect(c.x - r, c.y - r, r * 2, r * 2); ctx.fill(); ctx.stroke();
    if (c.pile) { ctx.strokeStyle = 'rgba(111,227,154,0.3)'; ctx.lineWidth = px; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.pile.x, c.pile.y); ctx.stroke(); }
  }

  ctx.fillStyle = '#fff';
  for (const m of w.missiles) {
    ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.angle || 0);
    ctx.fillRect(-6, -1.5, 12, 3);
    ctx.fillStyle = C.amber; ctx.fillRect(-11, -1, 5, 2); ctx.fillStyle = '#fff';
    ctx.restore();
  }

  for (const f of w.fx) {
    const a = f.ttl / f.life;
    ctx.globalAlpha = a;
    if (f.kind === 'tracer') {
      ctx.strokeStyle = f.color; ctx.lineWidth = px;
      ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
    } else {
      ctx.strokeStyle = f.color; ctx.lineWidth = 2 * px;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1.1 - a * 0.6), 0, TAU); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

// ---- screen-space overlays --------------------------------------------------

function drawOverrideHud(view, run, w, s) {
  const { ctx } = view;
  // Tunnel vision: the price of jacking in.
  const g = ctx.createRadialGradient(view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.28, view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.92)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, view.w, view.h);
  // crosshair
  const k = scaleOf(view);
  const ax = (w.aim.x - view.camX) * k + view.w / 2, ay = (w.aim.y - view.camY) * k + view.h / 2;
  ctx.strokeStyle = C.amber; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(ax, ay, 12, 0, TAU);
  ctx.moveTo(ax - 20, ay); ctx.lineTo(ax - 6, ay); ctx.moveTo(ax + 6, ay); ctx.lineTo(ax + 20, ay);
  ctx.moveTo(ax, ay - 20); ctx.lineTo(ax, ay - 6); ctx.moveTo(ax, ay + 6); ctx.lineTo(ax, ay + 20); ctx.stroke();
  const def = STRUCTURES[s.type];
  if (def.heatPerShot) {
    const bw = Math.min(260, view.w * 0.6), bx = (view.w - bw) / 2, by = view.h - 34;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(bx, by, bw, 10);
    ctx.fillStyle = s.overheated ? C.red : C.amber; ctx.fillRect(bx, by, bw * s.heat, 10);
    ctx.strokeStyle = C.text; ctx.lineWidth = 1; ctx.strokeRect(bx, by, bw, 10);
    label(ctx, s.overheated ? 'OVERHEATED: COOLING' : 'THERMAL LOAD', view.w / 2, by - 6, 12, s.overheated ? C.red : C.text);
  }
}

function label(ctx, text, x, y, size, color, align = 'center') {
  ctx.font = `600 ${size}px ${FONT}`; ctx.textAlign = align;
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(4,10,16,0.85)'; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}

function drawBanner(view, game) {
  const { ctx } = view, run = game.run, w = run.world;
  let text = '', sub = '', color = C.text;
  if (game.paused) { text = 'PAUSED'; color = C.amber; }
  else if (game.phase === 'night') { text = `NIGHT BEFORE DAY ${run.day}`; sub = 'Tap a pad to build. Red arrows show where tomorrow\'s swarm comes from.'; }
  else if (game.phase === 'sortie') {
    const lead = RUN.firstWaveDelay - w.t;
    if (w.override != null) { text = 'MANUAL OVERRIDE'; sub = 'Aim and hold to fire. You cannot command the swarm from here.'; color = C.amber; }
    else if (lead > 0) { text = `SWARM INBOUND IN ${Math.ceil(lead)}`; color = C.red; }
    else if (w.draftsOwed > 0) { text = 'CARD WAITING'; }
  } else if (game.phase === 'harvest') {
    const left = HARVEST.patrolAt - w.harvest.t;
    if (left > 0) { text = `HARVEST · PATROLS IN ${Math.ceil(left)}s`; sub = 'Tap scrap to send cargo drones.'; color = C.green; }
    else { text = 'CLEANUP PATROLS HUNTING'; sub = `Hatch auto-seals in ${Math.ceil(HARVEST.patrolAt + HARVEST.forceSealAfter - w.harvest.t)}s. Drones outside are lost.`; color = C.red; }
  }
  if (text) label(ctx, text, view.w / 2, 26, 17, color);
  if (sub && view.w >= 560) label(ctx, sub, view.w / 2, 46, 12, C.text); // too long for phone widths; the panel says the same
}

// ---- breach corridor --------------------------------------------------------

function drawBreach(view, game) {
  const { ctx } = view, run = game.run, b = run.breach;
  const m = corridorMargin(view), len = view.w - 2 * m;
  const cy = view.h / 2, hh = Math.min(70, view.h * 0.16);
  const X = (x) => m + (x / b.length) * len, Y = (y) => cy + y * hh * 0.7;

  label(ctx, view.w >= 560 ? 'HATCH BREACHED: HOLD THE CORRIDOR' : 'HOLD THE CORRIDOR', view.w / 2, 30, 17, C.red);
  if (view.w >= 560) label(ctx, 'Hold on the corridor to fire the sentry gun. Workers fire on their own.', view.w / 2, 50, 12, C.text);

  ctx.fillStyle = '#0a1c29'; ctx.fillRect(m, cy - hh, len, hh * 2);
  ctx.strokeStyle = C.line; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(m, cy - hh); ctx.lineTo(m + len, cy - hh); ctx.moveTo(m, cy + hh); ctx.lineTo(m + len, cy + hh); ctx.stroke();
  // shaft and core
  ctx.fillStyle = 'rgba(255,90,77,0.2)'; ctx.fillRect(m - 10, cy - hh, 22, hh * 2);
  label(ctx, 'ELEVATOR SHAFT', m, cy - hh - 10, 11, C.red, 'left');
  const coreFrac = Math.max(0, run.coreHp / b.coreMax);
  ctx.fillStyle = '#10303f'; ctx.fillRect(X(b.length - 30), cy - hh, len * 0.03 + 12, hh * 2);
  ctx.fillStyle = coreFrac > 0.4 ? C.line : C.red;
  ctx.beginPath(); ctx.arc(X(b.length - 12), cy, hh * 0.45 * (0.5 + coreFrac * 0.5), 0, TAU); ctx.fill();
  label(ctx, `CORE ${Math.max(0, Math.round(run.coreHp))}%`, m + len, cy - hh - 10, 11, C.text, 'right');

  for (const d of b.doors) {
    if (d.hp <= 0) { ctx.strokeStyle = C.grid; ctx.setLineDash([4, 6]); } else { ctx.strokeStyle = C.amber; ctx.setLineDash([]); }
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(X(d.x), cy - hh); ctx.lineTo(X(d.x), cy + hh); ctx.stroke();
    ctx.setLineDash([]);
    if (d.hp > 0) { ctx.save(); bar(ctx, X(d.x) - 18, cy + hh + 8, 36, 4, d.hp / d.maxHp, C.amber); ctx.restore(); }
  }
  // gun aim band
  const gr = (BREACH.gunRadius / b.length) * len;
  ctx.fillStyle = b.firing ? 'rgba(255,179,71,0.22)' : 'rgba(255,179,71,0.08)';
  ctx.fillRect(X(b.aimX) - gr, cy - hh, gr * 2, hh * 2);

  for (const wk of b.workers) {
    if (wk.dead) continue;
    const x = X(wk.x), y = Y(wk.y);
    ctx.fillStyle = C.green;
    ctx.fillRect(x - 3, y - 6, 6, 11); ctx.beginPath(); ctx.arc(x, y - 10, 3.5, 0, TAU); ctx.fill();
  }
  for (const e of b.enemies) {
    ctx.fillStyle = e.flash > 0 ? '#fff' : C.red;
    ctx.beginPath(); ctx.arc(X(e.x), Y(e.y), 4, 0, TAU); ctx.fill();
  }
  for (const f of b.fx) {
    ctx.globalAlpha = f.ttl / f.life;
    if (f.kind === 'shot') { ctx.strokeStyle = C.green; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(f.x1), Y(f.y1) - 4); ctx.lineTo(X(f.x2), Y(f.y2)); ctx.stroke(); }
    else if (f.kind === 'gun') { ctx.fillStyle = C.amber; ctx.fillRect(X(f.x) - gr, cy - hh, gr * 2, hh * 2); }
    else { ctx.strokeStyle = C.amber; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), 10, 0, TAU); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  label(ctx, `${b.toSpawn + b.enemies.length} breach-drones left`, view.w / 2, cy + hh + 40, 13, C.text);
}

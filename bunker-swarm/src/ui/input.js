// Pointer + keyboard input. Translates raw events into `actions` calls.
// Pointer Events are used throughout so mouse and touch share one code path.
import { SLOTS, STRUCTURES } from '../config.js';
import { actions } from '../game.js';
import { screenToWorld, screenToCorridor, scaleOf } from './render.js';

export function initInput(game, view) {
  const canvas = view.canvas;
  const pos = (ev) => {
    const r = canvas.getBoundingClientRect();
    return { sx: ev.clientX - r.left, sy: ev.clientY - r.top };
  };
  /** Nearest item to a world point within a finger-sized radius. */
  const pick = (list, p) => {
    const reach = Math.max(18, 24 / scaleOf(view));
    let best = null, bestD = reach;
    for (const o of list) {
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  };

  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.button > 0) return;
    canvas.setPointerCapture?.(ev.pointerId);
    const { sx, sy } = pos(ev);
    const run = game.run;
    if (!run || game.paused) return;
    if (game.phase === 'breach') return actions.breachAim(game, screenToCorridor(view, sx), true);
    const p = screenToWorld(view, sx, sy);
    if (game.phase === 'sortie') {
      if (run.world.draft) return;
      if (run.world.override != null) return actions.aim(game, p.x, p.y, true);
      const turret = pick(run.structures.filter((s) => STRUCTURES[s.type].manual), p);
      if (turret) { actions.enterOverride(game, turret.id); actions.aim(game, p.x, p.y, false); }
      else actions.setRally(game, p.x, p.y);
    } else if (game.phase === 'harvest') {
      const pile = pick(run.world.piles, p);
      if (pile) actions.toggleMark(game, pile.id);
    } else if (game.phase === 'night') {
      const slot = pick(SLOTS, p);
      actions.selectSlot(game, slot ? slot.id : null);
    }
  });

  canvas.addEventListener('pointermove', (ev) => {
    const { sx, sy } = pos(ev);
    if (game.phase === 'breach') return actions.breachAim(game, screenToCorridor(view, sx));
    if (game.phase === 'sortie') { const p = screenToWorld(view, sx, sy); actions.aim(game, p.x, p.y); }
  });

  const release = () => {
    if (game.phase === 'breach') actions.breachAim(game, game.run.breach.aimX, false);
    else if (game.phase === 'sortie') actions.aim(game, game.run.world.aim.x, game.run.world.aim.y, false);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', (ev) => { ev.preventDefault(); actions.exitOverride(game); });

  window.addEventListener('keydown', (ev) => {
    if (ev.target.closest?.('input, textarea')) return;
    if (ev.key === 'Escape' || ev.key === ' ') { if (game.phase === 'sortie' && game.run.world.override != null) { ev.preventDefault(); actions.exitOverride(game); } }
    else if (ev.key === 'p' || ev.key === 'P') { if (game.run) actions.togglePause(game); }
    else if (['1', '2', '3'].includes(ev.key) && game.run) actions.setSpeed(game, Number(ev.key));
  });
}

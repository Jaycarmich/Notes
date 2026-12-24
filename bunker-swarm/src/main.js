// Browser entry point: wires meta storage, the game, rendering, panel and input,
// and runs a fixed-timestep loop (the sim always advances in 1/60s steps, so
// game speed and frame rate never change the outcome).
import { createGame, update } from './game.js';
import { loadMeta, saveMeta } from './meta.js';
import { createView, resizeView, draw } from './ui/render.js';
import { initPanel, updatePanel } from './ui/panel.js';
import { initInput } from './ui/input.js';

const STEP = 1 / 60;

let storage = null;
try { storage = window.localStorage; } catch { /* sandboxed: progress will not persist */ }

const game = createGame(loadMeta(storage), { onMetaChange: (meta) => saveMeta(storage, meta) });
const view = createView(document.getElementById('field'));
initPanel(game);
initInput(game, view);
new ResizeObserver(() => resizeView(view)).observe(view.canvas);

let last = performance.now(), acc = 0;
function frame(now) {
  const real = Math.min(0.1, (now - last) / 1000); // clamp so a background tab doesn't fast-forward
  last = now;
  acc += real * game.speed;
  let steps = 0;
  while (acc >= STEP && steps++ < 12) { update(game, STEP); acc -= STEP; }
  if (steps >= 12) acc = 0;
  draw(view, game, real);
  updatePanel(game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__game = game; // handy in the console: __game.run.scrap = 999

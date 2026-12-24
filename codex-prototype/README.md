# Project Codex prototype

Space-mining mothership idle/defense hybrid. Throwaway prototype to judge whether the loop is fun.

**Run it:** open `index.html` in a browser. No build step, no dependencies.

| File | Role |
| --- | --- |
| `js/CoreGameManager.js` | Save state, `GamePhaseState` machine, economy, AFK/offline credit |
| `js/MathEngine.js` | Threat scaling (1.25^level), cost gating (1.45^level), Swarm Squadron batching (1,000-node cap) |
| `js/UIManager.js` | 3-column dashboard: Foundry, Logistics, Bridge & Radar |
| `js/Arena.js` | Live simulation and canvas rendering (spatial hash, batched draws) |
| `js/data.js` | All tunable content: upgrades, modules, cards, tech, enemies, afflictions |
| `js/main.js` | Boot, save/load (localStorage), main loop |

The Bridge column has a "Prototype dev tools" drawer (free currency, deplete planet, +500 drone capacity to see squadron batching, 4x sim speed, wipe save). `window.codex` exposes the game objects in the browser console.

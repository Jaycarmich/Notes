// Boot + main loop.
(function () {
  const KEY = 'codex-proto-v1';
  let started = false, game, arena, ui;

  function loadLocal() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function save() {
    if (!game) return;
    game.s.lastSeen = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(game.s)); } catch (e) { /* storage unavailable */ }
  }

  function start(hotData) {
    if (started) return; started = true;
    const saved = hotData && hotData.v === 1 ? hotData : loadLocal();
    game = new CoreGameManager(saved);
    arena = new Arena(document.getElementById('arena'), game);
    ui = new UIManager(game);
    window.codex = { game, arena, ui, MathEngine }; // handy in the browser console
    window.__codexReset = () => { try { localStorage.removeItem(KEY); } catch (e) {} game = null; location.reload(); };
    if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => { game.s.lastSeen = Date.now(); return game.s; });

    new ResizeObserver(() => arena.resize()).observe(document.getElementById('arena'));
    setInterval(save, 5000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    addEventListener('pagehide', save);

    let last = performance.now(), uiT = 0;
    function frame(now) {
      let dt = (now - last) / 1000; last = now;
      if (dt > 2) { game.recalc(); game.offline(dt); dt = 0.05; } // tab was hidden: credit AFK time
      dt = Math.min(dt, 0.05);
      const steps = game.speed || 1;
      for (let i = 0; i < steps; i++) { game.update(dt); arena.update(dt); }
      arena.render();
      uiT += dt;
      if (uiT >= 0.15) { uiT = 0; ui.refresh(); }
      requestAnimationFrame(frame);
    }
    ui.refresh();
    requestAnimationFrame(frame);
  }

  const hot = window.claude && window.claude.hot;
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data ? hot.data : null);
})();

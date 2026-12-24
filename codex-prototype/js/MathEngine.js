// MathEngine: the scaling curves from the spec, kept in one place so balance is easy to tune.
class MathEngine {
  // Enemy Health = Base Health * 1.25 ^ System_Level
  static enemyHealth(base, systemLevel) {
    return base * Math.pow(MathEngine.THREAT_GROWTH, systemLevel);
  }

  // Upgrade Cost = Base Cost * 1.45 ^ Current_Upgrade_Level
  static upgradeCost(base, currentLevel) {
    return Math.ceil(base * Math.pow(MathEngine.COST_GROWTH, currentLevel));
  }

  // The Drone Performance Rule.
  // Up to NODE_CAP logical drones are simulated one-to-one. Past the cap the
  // visual count stays fixed and each visual node becomes a "Swarm Squadron"
  // carrying a payload multiplier that grows polynomially with the overflow.
  static squadron(logicalDrones) {
    const cap = MathEngine.NODE_CAP;
    const visual = Math.max(0, Math.min(logicalDrones, cap));
    if (logicalDrones <= cap) return { visual, payload: 1, squadrons: 0, batched: false };
    const ratio = logicalDrones / cap;
    return {
      visual,
      payload: Math.pow(ratio, MathEngine.PAYLOAD_EXPONENT),
      squadrons: Math.ceil(logicalDrones / cap),
      batched: true,
    };
  }

  static fmt(n) {
    if (!isFinite(n)) return '∞';
    const a = Math.abs(n);
    if (a < 1000) return a < 10 && n % 1 ? n.toFixed(1) : String(Math.floor(n));
    const units = ['K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp'];
    let u = -1;
    while (Math.abs(n) >= 1000 && u < units.length - 1) { n /= 1000; u++; }
    return n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) + units[u];
  }
}
MathEngine.THREAT_GROWTH = 1.25;
MathEngine.COST_GROWTH = 1.45;
MathEngine.NODE_CAP = 1000;
MathEngine.PAYLOAD_EXPONENT = 1.15;

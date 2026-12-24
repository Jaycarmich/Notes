# GAME DESIGN DOCUMENT: PROJECT "BUNKER SWARM"

> Original brainstorm, kept verbatim as the design source for the prototype.
> See `PROTOTYPE_NOTES.md` for what the prototype does and does not implement.

**Genre:** Sci-Fi Layered Defense Action-Miner / Roguelike Hybrid

**Core Pillars:** Automated Mass vs. Autonomous Software, Layered Ceding of Ground, Dual-Perspective Command, Risk/Reward Scavenging Loops.

## 1. THE CAMPAIGN STRUCTURE & GENERAL FLOW

Instead of endless randomized levels, the game features a definitive campaign loop inspired by action-miner survival hybrids like Dome Keeper and Drill Core.

### The Overarching Campaign

* **The Sector Map:** The world is split into 7 to 10 distinct Zones (e.g., Shattered Grid, Iron Canyons, Choked Atmosphere).
* **The Mission Objective:** To clear a Zone, the player must defend their bunker for a set number of "Days" (e.g., 10 Days) while the central deep-earth core drills into a high-value subterranean cache.
* **The End State:** Victory is achieved by extracting the final cache from the highest-threat zone. The campaign ends in defeat if the bunker's central core is permanently pulverized during a hallway breach.

### The 3-Phase Daily Operational Loop

* **Phase 1: The Sortie (Active Defense):** Real-time action defense against massive, emergent AI drone swarms. Dropping elite enemies rewards the player with instant, run-specific tactical draft cards.
* **Phase 2: The Harvest (The Cleanup Grid):** A timed post-battle looting window. Players deploy cargo drones and bipedal chassis out into the battlefield to pull high-value components back to the bunker hatch before hostile cleanup patrols arrive.
* **Phase 3: Deep-Earth Ops (Subterranean Night):** The surface hatch locks down; the view shifts to a vertical cross-section of the underground facility. Players spend harvested resources to build out new factory floors, repair surface damage, and optimize starting drone loadouts.

## 2. METAPROGRESSION (WHAT PERSISTS BETWEEN RUNS)

When a run ends, surface structures and temporary mid-wave buffs are lost. However, players retain structural blueprints and meta-currency to invest in permanent upgrades:

* **Bunker Chassis Upgrades:** Permanent additions to factory grid power, faster baseline fabrication cycles, and reinforced interior blast doors.
* **Commander Profiles:** Unlocks distinct playable personalities with unique active abilities (e.g., an Electronic Warfare Specialist with a wider radar range vs. a Kinetic Specialist with increased splash damage).
* **Weapon Tech Tree Authorization:** Expands the mid-run draft card pool by permanently unlocking advanced weapons (e.g., directional microwave emitters can only be found mid-run once their blueprint is unlocked in the main hub).
* **Starter Swarm Allocation:** Increases the baseline number of personal defense or scavenger drones deployed with on Day 1.

## 3. THE LAYERED SURFACE DEFENSE ("THE ONION")

The massive above-ground battlefield requires tactical triage across three distinct concentric circles, forcing the player to decide how much ground to cede to buy time.

* **Layer 1 (The Horizon - Outer Perimeter):** Long-range radar nodes, heavy flak arrays, and SAM silos. Designed to break up swarm cohesion and thin out dense clouds.
* **Layer 2 (The Choke - Mid-Field):** Automated machine-gun turrets, laser tripwires, and deployable minefields. This is the primary zone where Personal Drone Swarms fight and pull aggro.
* **Layer 3 (The Inner Ring - Core Defense):** Rapid-fire CIWS, directional microwave emitters, and physical heavy blast shields protecting the central Bunker Hatch.

## 4. PERSPECTIVE & DUAL CONTROL MECHANICS

Players seamlessly switch between two operational modes depending on current tactical demands:

* **Commander Mode (Tactical Map):** A top-down, holographic satellite blueprint view. Used for macro-management: routing power grids, deploying personal drone swarms to coordinates, ordering structural repairs, and choosing mid-run roguelike perks.
* **Manual Override Mode (First/Third-Person Gunner):** The camera "jacks into" the optic sensor of a specific turret or an elite commander drone. Grants a massive stat boost (+50% fire rate, perfect accuracy, armor-piercing rounds) to clutch a collapsing sector, but blinds the player to macro-management while active.

## 5. HIGH-TECH INSPIRATION MATRIX

### Enemy Swarm Units (Inspired by Real-World Conflict & Modern Tech)

* **The Fiber-Optic "Tether" Drone:** Spools a physical cable behind it (inspired by modern wire-guided FPV drones); completely immune to EW jamming, EMPs, and electronic software disruptions. Must be destroyed kinetically or targeted manually.
* **The "Lattice-Breaker" Seeker:** Inspired by AI-integrated sensor mesh tech. It deliberately targets radar nodes and cameras rather than base health, blinding player telemetry.
* **The Fragmenting "Mother-Wing":** A large, fast-moving aerial chassis that splits into 30+ micro-FPV kamikaze targets upon entering the mid-field layer.

### Surface Defense Platforms (Inspired by Companies like Anduril)

* **The "Sky Sentinel" Flak Battery:** Machine-vision assisted kinetic turret. Features a "thermal limit" mechanic, incentivizing players to manually override to manage burst-firing during critical breaches.
* **The "Pulsar" Microwave Emitter:** Continuously fires a directional cone of intense EW radiation, causing enemy drone navigation systems to fail, resulting in chaotic mid-air pileups.
* **The "Anvil" Hard-Kill Interceptor:** Vertical silo launching rocket-powered autonomous rams designed to collide with and vaporize heavy-tier enemy targets.

### Subterranean Infrastructure (Inspired by Companies like Figure AI)

* **Fabrication Foundry:** Assembly lines of bipedal humanoid robots that actively manufacture and repair your personal defensive drone counts.
* **Signal Isolation Chamber:** Dedicated electronic warfare vault that peels back fog-of-war, revealing exact enemy swarm compositions 30 seconds before a wave starts.
* **The Reclamation Pit:** A massive furnace under the hatch that breaks down enemy scrap collected during The Harvest phase into raw progression currency.

## 6. PHASE 2 TRANSITION: THE UNDERGROUND BREACH

If surface structural integrity or shields drop to zero, the run does not immediately end.

* **The Pivot:** The command hub retracts completely underground, sealing the surface hatch.
* **The Final Stand:** The game transitions into a claustrophobic, linear hallway defense inside the bunker corridors. The bipedal factory workers drop their manufacturing tools, equip infantry rifles, and become your final line of defense against breach-drones flooding down the elevator shafts.

# Millward — Living Open-World Plan (OSRS-Inspired Frontier)

> **Goal:** Evolve Millward's overworld from PoE-style disconnected zone boxes into a **seamless, living, OSRS-inspired open world**—with continuous exploration, walkable cutaway-roof buildings, wandering NPCs, ambient wildlife, branching dialogue & handcrafted mini-quests, non-combat gathering activities, and inspectable world flavor—while keeping the fast, addictive ARPG combat loop and strict 60 FPS performance.

---

## Architectural Guardrails

All phases must adhere to [AGENTS.md](../AGENTS.md):
- **Pure Simulation (`src/sim/`):** No React or PixiJS imports. All buildings, NPC schedules, wildlife, quests, and gathering nodes live in logical tile coordinates and semantic IDs.
- **Chunked 60 FPS Performance:** Build on the `16×16` tile chunk culling (`IsoRenderer`), 26-tile AI sleep + spatial hash (`enemyAi.ts`), binary min-heap A\* (`pathfinding.ts`), and viewport-clipped minimap (`Minimap.tsx`).
- **First-Class Controller + Mouse/Keyboard Support:** Every new modal (branching dialogue, Quest Journal, Notice Board) and world interaction (doors, gathering nodes, inspectables) must be 100% playable with both Mouse & Keyboard (`F`, `Esc`, `Q/W/E/Space`) and Xbox/Handheld Controller (`A`, `B`, `D-Pad`).
- **IndexedDB Save Safety (`src/storage/saveDb.ts`):** All new persistence fields (`questStates`, `gatheringXp`, `discoveredRegions`, `continuousOverworldExplored`) must be optional on `RunSaveData` for seamless backward compatibility with existing saves.
- **Verification:** Run `npm run build` (`tsc -b && vite build`) with zero errors at the end of every phase.

---

## Phase Overview

| Phase | Name | Core Deliverable |
| :--- | :--- | :--- |
| **Phase A** | Seamless Continuous Overworld | Replace 6 separate overworld maps with one continuous `256×224` frontier with smooth biome blending & region entry banners |
| **Phase B** | Walkable Buildings & Cutaway Roofs | Enterable Village Inn, Blacksmith, Apothecary, Hermit's Hut & Watchtower with interior props & smooth fading roofs |
| **Phase C** | Living Towns: Wandering NPCs & Wildlife | NPC patrol routines, idle work animations, overhead speech barks, and passive biome wildlife (sheep, rabbits, frogs, ravens) |
| **Phase D** | Branching Dialogue & Handcrafted Mini-Quests | Multi-choice NPC dialogue trees, Quest Journal UI, and 3–4 charming multi-step OSRS-style quests with meaningful rewards |
| **Phase E** | Skilling-Lite Gathering & Consumables | Fishing spots, ore veins, and herb patches with 2s progress bars, Gathering progression, crafting shards & field tonics/rations |
| **Phase F** | World Storytelling, Notice Board & Secrets | Town Notice Board bounties, roadside signposts, inspectable bookshelves/statues, and hidden world secrets |

---

## Phase A — Seamless Continuous Overworld

### Objective
Eliminate border loading screens between overworld zones by stitching the entire Ashen Frontier into **one continuous `256×224` world map** (`~57,344` tiles, ~224 `16×16` chunks—only 4–9 visible at once).

### Design & Layout (`256×224` Frontier)
```text
                         [ Cragspire Pass ]
                        (Highlands · N, Tier III-IV)
                                 |
 [ Mistfen Bog ] -------- [ Havenbrook ] -------- [ Whispering Woods ] -------- [ Old Millwatch ]
 (Marsh · W, Tier II)   (Meadow · Center)        (Woodland · E, Tier I)       (Ruins · Far E, Tier II)
        \                                                  /
         \______________ [ Sunken Causeway ] _____________/
                       (Flooded Ruins · S, Tier III)
```

### Technical Plan
1. **Per-Tile Biome Blending (`src/sim/types.ts`, `src/render/isoRenderer.ts`):**
   - Add an optional `tileBiomes?: OverworldBiomeId[][]` (or region lookup) on `WorldMap` so each tile in the continuous overworld renders using its local biome's texture atlas (`meadow`, `marsh`, `ruins`, `highlands`), with organic noise-dithered borders between biomes.
2. **Named Sub-Regions & Region Transition Toasts (`src/sim/world/continuousOverworld.ts`, `src/sim/gameEngine.ts`):**
   - Define polygonal or bounding-box `WorldRegionDef` areas (Havenbrook, Whispering Woods, Old Millwatch, Mistfen Bog, Sunken Causeway, Cragspire Pass).
   - As the player walks across a region boundary, update `snapshot.mapName` / `regionName`, mark the region discovered, shift the ambient particle atmosphere + subtle vignette smoothly, and show a non-intrusive dark-fantasy **Region Banner Toast** (e.g., *"Entering Whispering Woods · Tier I"*).
3. **Continuous Waypoints & World Map (`src/ui/WorldMapModal.tsx`):**
   - Keep all 6 discoverable Waypoints placed across the continuous frontier; Fast Travel teleports the player directly to the target Waypoint coordinates within the same continuous world (instant, zero map rebuild!).
4. **Fog-of-War & Save Compatibility (`src/storage/saveDb.ts`):**
   - Persist the continuous overworld fog-of-war under a dedicated key (`continuous_frontier`), leaving legacy per-zone saves harmlessly ignored.
   - Keep instanced dungeons (`Shattered Barrow`, `Millwatch Cellar`, `Drowned Ossuary`, `Obsidian Vault`, and Sanctuary Waygate runs) as world-space portals you step into and exit back to your exact overworld spot.

### Exit Criteria
- Player can walk seamlessly from Mistfen Bog → Havenbrook → Whispering Woods → Old Millwatch → Sunken Causeway → Cragspire Pass with zero loading screens.
- Frame rate stays locked at 60 FPS across the `256×224` world via chunked culling and AI sleep.

---

## Phase B — Walkable Buildings & Cutaway Roofs

### Objective
Transform static town cottages and watchtowers into **physical, enterable spaces** that players can walk inside—complete with doorways, interior furniture, indoor NPCs, and OSRS-style cutaway roofs.

### Technical Plan
1. **Building Footprint Data (`src/sim/types.ts`):**
   - Add `BuildingDef` to `WorldMap`:
     - `id`, `name`, `bounds: { minX, minY, maxX, maxY }`, `doorTile: Vec2`, `roofStyle: 'thatch' | 'slate' | 'timber'`, `interiorFloor: 'wood' | 'stone'`.
2. **Interior Floor & Wall Carving (`src/sim/world/continuousOverworld.ts`):**
   - Carve walkable interior floor tiles surrounded by perimeter walls with a 2-tile doorway.
   - Place indoor props (`hearth`, `table`, `bookshelf`, `anvil`, `bed`, `rug`, `crate`) and move key NPCs indoors (e.g., **Sister Maren** inside the Apothecary, **Bram** inside the Vault House, **Innkeeper** inside the Hearth & Hound Inn, **Alden's Watchtower** in Old Millwatch).
3. **Cutaway Roof Rendering (`src/render/isoRenderer.ts`):**
   - Render each building's pitched roof as a dedicated container above `entityLayer`.
   - Smoothly lerp roof `alpha` from `1.0 → 0.08` when `player.pos` is inside `building.bounds` (with a 1-tile doorway anticipation margin), and back to `1.0` upon exiting.
4. **Optional Interactive Doors:**
   - Support simple toggleable doors (click or press `F`/`A`, or auto-open on approach so click-to-move feels effortless).

### Exit Criteria
- At least 5 walkable buildings across the frontier (Havenbrook Inn, Apothecary, Smithy/Vault, Millwatch Watchtower, Old Sybil's Marsh Hut) with smooth cutaway roofs and interior props.

---

## Phase C — Living Towns: Wandering NPCs, Speech Barks & Ambient Wildlife

### Objective
Bring settlements and wilderness roads to life with gentle non-combat motion, personality, and harmless ambient creatures.

### Technical Plan
1. **NPC Patrol & Idle Schedules (`src/sim/types.ts`, `src/sim/gameEngine.ts`):**
   - Extend `WorldNpc` with optional `patrolPoints?: Vec2[]`, `currentPos`, `vel`, `facingAngle`, `pauseTimer`, and `barks?: string[]`.
   - NPCs stroll unhurriedly between waypoints (pausing when the player talks to them, facing the player during conversation!).
   - Examples: **Town Guard** patrolling Havenbrook square ↔ east bridge; **Rowan** pacing near the notice board; **Bram** tending the vault; **Kaelen** patrolling his woodland camp.
2. **Overhead Ambient Speech Barks (`src/render/isoRenderer.ts`):**
   - Every ~12–20 seconds when the player is within 12 tiles of an NPC, display a brief, soft-fading speech bubble above the NPC's head (e.g., *"Quiet morning... too quiet."*, *"Fresh iron from Cragspire!"*).
3. **Passive Ambient Wildlife (`src/sim/entities/wildlife.ts`, `src/render/isoRenderer.ts`):**
   - Lightweight non-combat `WildlifeEntity` pool (only simulated within 24 tiles of the player):
     - **Meadow (Havenbrook / Woods):** Grazing sheep, hopping rabbits, pecking chickens.
     - **Marsh (Mistfen Bog):** Hopping bog frogs, drifting glowing fireflies.
     - **Ruins / Highlands:** Perched ravens that flutter away if the player runs close.
   - Zero combat collision blocking—pure atmosphere and life.

### Exit Criteria
- Havenbrook feels genuinely inhabited with moving NPCs, occasional overheard chatter, and passive meadow/marsh/ruin wildlife.

---

## Phase D — Branching Dialogue Trees & Handcrafted Mini-Quests

### Objective
Upgrade NPC interactions from static blurbs to **OSRS-style branching conversations** and add **3–4 memorable, short handcrafted quests** that reward exploration and tie into the frontier's lore.

### Technical Plan
1. **Dialogue Graph Engine (`src/sim/quests/dialogue.ts`, `src/sim/types.ts`):**
   - Replace `dialogue: string[]` with optional structured `DialogueNode` trees:
     - Each node has `speaker`, `lines: string[]`, and `choices: DialogueChoice[]` (with optional `condition` based on quest state, and `action` such as `'accept_quest'`, `'complete_quest'`, `'open_stash'`, `'heal'`, `'open_sanctuary'`).
   - Upgrade [NpcDialogModal.tsx](file:///d:/Code/millward/src/ui/NpcDialogModal.tsx) to support 2–4 selectable choices with keyboard (`1–4`, `↑/↓`, `Enter`, `Esc`) and Xbox controller (`D-Pad`, `A`, `B`).
2. **Quest System & Quest Journal (`src/sim/quests/quests.ts`, `src/ui/QuestJournalModal.tsx`):**
   - Persist `questProgress: Record<QuestId, QuestState>` in `RunSaveData`.
   - Add a compact **Quest Journal** button/shortcut (`J`) showing Active, Available, and Completed quests with clear step hints (no intrusive giant arrows—classic OSRS clue-driven exploration).
3. **Starter Handcrafted Quests (4 Quests):**
   - **1. *The Stolen Millstone*** (Havenbrook → Old Millwatch): Talk to Miller Tamsin → inspect the broken mill → defeat Captain Morrik to recover the Runed Millstone → earn a unique **Millward Signet** ring + Spirit Stones.
   - **2. *Mistfen Remedies*** (Havenbrook Apothecary → Mistfen Bog): Sister Maren asks for 3 **Glow-Moss** tufts from Mistfen Bog → turn in for a permanent **+15% Out-of-Combat Regen** & Prayer Stones.
   - **3. *The Watchman's Ledger*** (Old Millwatch): Alden asks you to recover his ledger from the walkable Watchtower interior → unlocks lore, currency, and a hidden cellar key hint.
   - **4. *Echoes of Cragspire*** (Havenbrook Scout → Cragspire Pass): Investigate 2 ancient Cragspire monoliths and vanquish Varkor, Cragbreaker → earn a **Tier 3 Waystone** + Boss Fragment preview.

### Exit Criteria
- All village & frontier NPCs have branching dialogue choices; all 4 quests can be accepted, progressed, persisted across reloads, and completed on both Mouse/KB and Xbox controller.

---

## Phase E — Skilling-Lite Gathering & Field Consumables

### Objective
Add relaxing, tactile **non-combat world activities** across the frontier that meaningfully feed back into crafting, gearing, and dungeon runs.

### Technical Plan
1. **Interactive Resource Nodes (`src/sim/world/gathering.ts`, `src/sim/types.ts`):**
   - **Fishing Spots** (rippling water along Havenbrook's brook & Mistfen Bog) → catches *Brook Trout / Fen Eel* (field rations).
   - **Ore Veins** (Copper, Iron, Obsidian seams in Cragspire Pass & rocky edges) → yields *Ore Shards* (auto-refinable into **Spirit Stones** or **Transmutation Stones** at the Village Forge!).
   - **Herb Patches** (wild herbs in Whispering Woods & Mistfen Bog) → yields *Sunleaf / Glow-Moss* (brews into **Tonics** or completes quests).
   - Nodes respawn cleanly after ~35–45 seconds with depleted/ready visuals in `IsoRenderer` and subtle minimap icons.
2. **Channeling Bar & Feedback (`src/sim/gameEngine.ts`, `src/ui/GameHud.tsx`):**
   - Interacting (`F`/`A` or click) starts a smooth **1.8–2.2s gathering channel** (cancels cleanly if you move or take damage), with rhythmic particles, SFX, floating harvest text, and a lightweight **Gathering Level** (persisted in `RunSaveData`) that increases double-harvest chance.
3. **Field Rations & Tonics (Quick-Use Belt Slot):**
   - Keep it frictionless (never clutters equipment bag slots—stored in the Currency/Supplies Pouch!):
     - **Hearty Ration:** Instant 35% HP burst (12s cooldown, bound to `R` / `LB+A` or HUD click).
     - **Herbal Tonic:** +15% Move Speed & +15% Power for 60s.

### Exit Criteria
- Players can fish, mine, and forage across the continuous overworld, level up Gathering, refine ore into crafting stones, and use crafted rations/tonics during tough dungeon runs.

---

## Phase F — World Storytelling, Notice Board & Hidden Secrets

### Objective
Add the finishing layer of OSRS charm: inspectable environmental storytelling, a town bounty hub, and small secrets tucked off the main roads.

### Technical Plan
1. **Havenbrook Town Notice Board (`src/ui/NoticeBoardModal.tsx`):**
   - Interactive wooden board in Havenbrook Square displaying:
     - **Local Bounties:** Rotating hunt contracts targeting named world elites (*Grimfang*, *Captain Morrik*, *Broodmother Vex*, *Kaelgor*, *Varkor*) for bonus Currency & XP.
     - **Frontier Rumors:** Short atmospheric hints pointing toward side dungeons, hidden caches, and quests.
2. **Inspectable World Props (`examine` interactions):**
   - **Roadside Signposts** at crossroads (*"East: Whispering Woods — Stay on the king's road after dusk."*).
   - **Indoor Bookshelves & Journals** inside Havenbrook's Inn and Apothecary with short lore snippets.
   - **Ancient Statues & Ruin Plaques** in Old Millwatch, Sunken Causeway, and Cragspire Pass.
3. **Micro-Secrets:**
   - 2–3 hidden off-road alcoves (e.g., behind a dense pine thicket or across stepping stones in the brook) holding a named treasure chest or lore relic.

### Exit Criteria
- The frontier rewards curiosity at every turn—talking, reading, gathering, exploring buildings, and hunting bounties all reinforce each other seamlessly.

---

## Recommended Implementation Cadence

Each phase is self-contained, playable, and passes `npm run build` independently:
1. **Phase A** (Seamless Continuous Overworld) — biggest structural shift; do this first so Phases B–F are authored directly onto the unified world.
2. **Phase B** (Walkable Cutaway-Roof Buildings) — transforms Havenbrook and landmarks into real interiors.
3. **Phase C** (Wandering NPCs, Barks & Wildlife) — brings the world to life immediately.
4. **Phase D** (Branching Dialogue & 4 Mini-Quests) — gives players OSRS-style stories and goals.
5. **Phase E** (Skilling-Lite Gathering & Rations/Tonics) — adds cozy non-combat loops that feed gear progression.
6. **Phase F** (Notice Board Bounties, Inspectables & Secrets) — ties the whole living world together.

# ⚔️ Millward

A 2:1 isometric action RPG running natively in the browser, built from scratch in TypeScript with PixiJS v8, React 19, and Zustand. Zero external spritesheets or audio files—terrain, entities, gear silhouettes, and sound effects are all synthesized procedurally.

<!-- Optional: add a screenshot or short gameplay GIF here once hosted -->
<!-- ![Millward Gameplay](./docs/screenshot.png) -->

---

## ✨ Features

- **🗺️ Connected Frontier Overworld:** Explore discrete interconnected zones (*Havenbrook*, *Whispering Woods*, *Old Millwatch*, *Mistfen Bog*, and beyond) featuring a settlement hub, NPCs, notice board quests, persistent per-zone fog-of-war, respawning enemy camps, and world-space dungeon entrances.
- **🌀 Procedural Dungeons & Endgame Modes:** Launch four distinct run types from the Waygate or overworld portals:
  - **Campaign:** Multi-region progression through themed biomes and boss encounters.
  - **Descent:** Endless scaling dungeon delves for pushing builds further.
  - **Waystones:** Modifier-rolled maps with risk/reward affixes.
  - **Pinnacle:** High-stakes boss encounters.
- **🛡️ Three Playable Classes & Masteries:** Play as **Ranger**, **Warrior**, or **Mage**, each with four active skills built around a tag-based skill and modifier system (`SkillTag[]`), paired with a rank-based **Mastery** progression system (`damage`, `utility`, and `defense` nodes).
- **💎 Deep Loot, Crafting & Global Stash:**
  - Data-driven material tiers and rarity-rolled equipment affixes.
  - Dedicated **Currency Pouch** (never consumes bag slots) with four crafting currencies, including `+0` to `+9` enhancement curves.
  - Safe **Salvage Mode** with confirmation guards for unique and enhanced items, side-by-side gear comparison tooltips, and a shared **3-tab Global Stash**.
- **🎮 Seamless Multi-Input Support:** Full Mouse & Keyboard, **Xbox / HTML5 Gamepad**, and **Touch** controls with dynamic HUD button glyph switching.
- **📦 Local-First & Offline-Ready:** Automatic IndexedDB persistence for character saves, stash, fog-of-war, and dungeon run telemetry, plus optional Service Worker offline caching.

---

## 🎮 Gameplay

1. **Choose Your Class:** Pick **Ranger**, **Warrior**, or **Mage** to enter the frontier settlement of *Havenbrook*.
2. **Explore & Quest:** Talk to NPCs, check the Notice Board for quests, and venture across connected overworld zones while uncovering the minimap and world map.
3. **Delve into Dungeons:** Step into world-space dungeon entrances or open the **Waygate** to run **Campaign**, **Descent**, **Waystone**, or **Pinnacle** maps.
4. **Gear Up & Craft:** Collect equipment, compare stats side-by-side in the collapsible bottom-right **Bag & Gear** dock, invest Mastery points, store cross-character loot in the **Global Stash**, and enhance gear up to `+9`.
5. **Track Your Runs:** Review combat telemetry—active unpaused time, kills by tier, currency obtained, XP gained, and damage dealt/taken—in the **Map Log**.

---

## 🕹️ Controls

| Action | Mouse & Keyboard | Xbox / Gamepad | Touch |
| --- | --- | --- | --- |
| **Move** | `Click / Hold` or `WASD` | Left Stick | Virtual Stick |
| **Primary Skill** | `Q` / Left Click | `X` | Primary Skill Button |
| **Secondary / Heavy Skill** | `W` / `E` | `Y` / `RB` | Skill Buttons |
| **Dash / Movement Skill** | `Space` | `B` | Dash Button |
| **Interact / Enter Portal** | `F` | `A` | Context Interact Button |
| **Bag & Gear Dock** | `I` | `Menu` *(pauses combat)* | HUD Dock Toggle |
| **World Map** | `M` | — | HUD Map Button |
| **Camera Zoom** | Mouse Wheel | — | — |
| **Cancel / Close Modal** | `Esc` | `B` | Close Button |

> [!TIP]
> On Mouse & Keyboard, interacting with the bottom-right **Bag & Gear** dock stays live so you can manage loot on the fly. Focusing the dock with a controller (`Menu`) automatically pauses combat and movement for comfortable grid navigation (`LB`/`RB` to switch tabs, `B`/`Menu` to resume).

---

## 🌐 Compatibility

- **Desktop Browsers:** Modern Chromium-based browsers (Chrome, Edge, Brave), Firefox, and Safari with WebGL/Canvas and Web Audio API support.
- **Mobile & Tablet:** Responsive viewport handling with an on-screen virtual joystick and contextual skill/interact touch controls (`src/ui/TouchControls.tsx`).
- **Controllers:** Native HTML5 Gamepad API support for Xbox and standard XInput-compatible controllers, with automatic HUD glyph switching.
- **Offline & Static Hosting:** Configured with relative asset paths (`base: './'`) for static hosts such as GitHub Pages, and includes opt-in Service Worker offline caching over HTTPS (`src/storage/offlineCache.ts`).
- **Storage Resilience:** Uses browser IndexedDB (`ashen-path-db`) with debounced writes and graceful degradation in restricted or private-browsing contexts.

---

## 🛠️ Technical Details

### Architecture & Layer Boundaries

The codebase enforces a strict separation between simulation, rendering, persistence, and UI:

```text
src/
├── sim/        # Pure TypeScript simulation (no React or PixiJS imports)
├── render/     # PixiJS v8 2:1 isometric renderer & procedural texture builders
├── ui/         # React 19 + Zustand HUD, collapsible dock, modals & tooltips
├── storage/    # IndexedDB persistence (saves, global stash, map run telemetry, offline cache)
├── audio/      # Web Audio API procedural SFX synthesizer
└── assets/     # Central semantic asset manifest (64x32 tiles) + fallbacks
```

### Engineering Highlights

- **Headless 60 FPS Simulation:** `src/sim/gameEngine.ts` owns all game state in logical tile coordinates and pushes throttled/event-driven `UiSnapshot` objects to Zustand (`src/ui/store.ts`). React never drives the frame loop.
- **Procedural Generation & Pathfinding:** Dungeons are generated from warped chamber graphs and deterministic 2D value noise (`src/sim/world/mapGenerator.ts`) with grid-based A* pathfinding and walkable-tile snapping (`src/sim/world/pathfinding.ts`).
- **Asset-Swappable Renderer:** All tiles, characters, enemies, and equipment register through `src/assets/manifest.ts` with standardized `64×32` 2:1 isometric proportions and bottom-center foot anchors (`{ x: 0.5, y: 0.85 }`), falling back to procedural PixiJS textures so custom art can drop in without touching gameplay code.
- **Unified Input Pipeline:** `src/sim/input/inputManager.ts` merges keyboard, pointer, touch bridge, and connected gamepad inputs into a single frame intent.
- **Zero-Dependency Procedural Audio:** `src/audio/sfx.ts` synthesizes combat hits, dashes, level-ups, and UI feedback directly via the Web Audio API, initializing lazily on the first user gesture.
- **IndexedDB Persistence:** `src/storage/saveDb.ts` manages character saves, per-zone overworld fog-of-war, the 3-tab Global Stash, and unpaused dungeon run statistics.

### Running Locally

Requires **Node.js 20+**.

```bash
npm install
npm run dev
```

Build and preview the production bundle:

```bash
npm run build
npm run preview
```

Type-check only:

```bash
npm run typecheck
```

---

## 📄 License

[MIT](./LICENSE)

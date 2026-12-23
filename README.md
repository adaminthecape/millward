# Millward

A 2:1 isometric action RPG running natively in the browser, built from scratch in TypeScript with PixiJS v8, React 19, and Zustand. Zero external spritesheets or audio files—terrain, entities, gear silhouettes, and sound effects are all synthesized procedurally.

<!-- Optional: add a screenshot or short gameplay GIF here once hosted -->
<!-- ![Millward Gameplay](./docs/screenshot.png) -->

## Overview

Millward pairs a connected frontier overworld (settlement hub, wilderness zones, persistent fog-of-war, world-space dungeon entrances) with instanced procedural dungeons and an ARPG loot/crafting loop.

- **Combat & Classes:** Three classes (*Ranger*, *Warrior*, *Mage*) with four skills each, built around a tag-based skill and modifier system (`SkillTag[]`) rather than hardcoded class branches.
- **World & Endgame Modes:** Discrete interconnected overworld zones (`Havenbrook`, `Whispering Woods`, `Old Millwatch`, `Mistfen Bog`, and beyond) plus four procedural modes: **Campaign**, endless **Descent**, modifier-rolled **Waystones**, and **Pinnacle** boss encounters.
- **Itemization & Crafting:** Data-driven material tiers, rarity-rolled affixes, four crafting currencies (including `+0` to `+9` enhancement curves), salvaging, side-by-side gear comparison tooltips, and a shared 3-tab Global Stash.
- **Dual Input (M&K + Controller):** Full HTML5 Gamepad API support across combat, inventory, crafting, and modals, with live HUD glyph switching between Mouse & Keyboard and Xbox controllers.

## Architecture & Engineering Notes

The codebase enforces strict separation between simulation, rendering, persistence, and UI:

```text
src/
├── sim/        # Pure TypeScript simulation (no React or PixiJS imports)
├── render/     # PixiJS v8 2:1 isometric renderer & procedural texture builders
├── ui/         # React 19 + Zustand HUD, collapsible dock, modals & tooltips
├── storage/    # IndexedDB persistence (saves, global stash, map run telemetry)
├── audio/      # Web Audio API procedural SFX synthesizer
└── assets/     # Central semantic asset manifest (64x32 tiles) + fallbacks
```

Key design choices:

- **Headless 60 FPS Simulation:** `src/sim/gameEngine.ts` owns all game state in logical tile coordinates and pushes throttled/event-driven `UiSnapshot` objects to Zustand. React never drives the frame loop.
- **Procedural Generation & Pathfinding:** Dungeons are generated from warped chamber graphs and deterministic 2D value noise (`src/sim/world/mapGenerator.ts`) with grid-based A* pathfinding and walkable-tile snapping (`src/sim/world/pathfinding.ts`).
- **Asset-Swappable Renderer:** All tiles, characters, enemies, and equipment register through `src/assets/manifest.ts` with standardized `64×32` isometric proportions and bottom-center foot anchors, falling back to procedural PixiJS textures so custom art can drop in without touching gameplay code.
- **Unified Input Pipeline:** `src/sim/input/inputManager.ts` polls keyboard, pointer, and connected gamepads into a single frame intent. Inventory interaction stays live on Mouse & Keyboard, while focusing the dock on a controller automatically pauses combat for grid navigation.
- **Local-First Persistence:** Character progress, per-zone overworld fog-of-war, a shared 3-tab equipment stash, and unpaused dungeon run statistics are persisted client-side in IndexedDB with debounced writes and graceful fallback when storage is unavailable.
- **Zero-Dependency Procedural Audio:** `src/audio/sfx.ts` synthesizes combat hits, dashes, level-ups, and UI feedback directly via the Web Audio API, initializing lazily on first user gesture.

## Controls

| Action | Mouse & Keyboard | Xbox / Gamepad |
| --- | --- | --- |
| Move | `Click / Hold` or `WASD` | Left Stick |
| Primary Skill | `Q` / Left Click | `X` |
| Secondary / Heavy Skill | `W` / `E` | `Y` / `RB` |
| Dash / Movement Skill | `Space` | `B` |
| Interact / Enter Portal | `F` | `A` |
| Bag & Gear Dock | `I` | `Menu` (pauses combat) |
| World Map | `M` | — |
| Camera Zoom | Mouse Wheel | — |
| Cancel / Close Modal | `Esc` | `B` |

## Running Locally

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Build and preview the production bundle (configured with relative paths for static hosting / GitHub Pages):

```bash
npm run build
npm run preview
```

Type-check only:

```bash
npm run typecheck
```

## License

[MIT](./LICENSE)

# AGENTS.md — Project Guidelines for Ashen Path

This document defines the architectural rules, UX standards, and conventions for this repository. Follow these guidelines for all future features and refactors.

---

## 1. UX & Safety Rules

### Destructive Actions Must Require Confirmation
- **Never** execute destructive or irreversible actions on a single click or button press.
- Any action that deletes or overwrites user data (e.g., **Clear Map Log**, **Clear Save**, **Overwrite Saved Run**, **Salvage/Destroy Item**, or enabling **Salvage Mode**) **must** present a confirmation dialog (`ConfirmDialog`) explaining what will be lost before proceeding. Unique and enhanced (`+1`–`+9`) items must always require confirmation even in Salvage Mode.
- Confirmation dialogs must support both **Mouse & Keyboard** (`Esc` to cancel) and **Xbox / Handheld Controllers** (`B` to cancel), and should never allow accidental double-tap confirmation of a destructive action.

### Right-Rail HUD & First-Class Xbox / Handheld Controller Support
- Keep the **Minimap** permanently visible in the top-right corner and the collapsible **Tabbed Dock** (`Bag` | `Gear`, with consistent fixed tab dimensions and a dedicated icon-centric **Currency Pouch** that never consumes bag slots) anchored in the bottom-right corner.
- Anchor item, comparison, and currency tooltips to the **left** of the bottom-right dock so they never clip off-screen.
- **Live on Mouse & Keyboard, Paused on Controller Focus:** Interaction with the bottom-right dock stays live (non-pausing) on Mouse & Keyboard; focusing the dock on a controller (`Menu`) pauses combat and movement, with `LB`/`RB` switching tabs and `B`/`Menu` resuming gameplay. Always pause gameplay when any full modal (Waygate, Map Log, Death/Victory, or Confirmation Dialog) is open.
- Every gameplay feature, menu, modal, and dialog must be **100% usable without a mouse** via `src/sim/input/inputManager.ts` (HTML5 Gamepad API).
- Auto-switch HUD button glyphs dynamically between Mouse & Keyboard (`Q/W/E/Space`, `I`, `F`, `Esc`) and Xbox (`X/Y/RB/B`, `Menu`, `A`).

---

## 2. Architecture & Layer Boundaries

Keep the codebase strictly separated into four layers:

```text
src/
├── sim/        # Pure TypeScript simulation (NO React or PixiJS imports)
├── storage/    # IndexedDB persistence (ashen-path-db)
├── audio/      # Web Audio API procedural SFX
├── assets/     # Central semantic asset manifest + fallbacks
├── render/     # PixiJS v8 2:1 isometric renderer
└── ui/         # React + Zustand overlay (HUD, Inventory, Modals)
```

- **Never run the 60 FPS game loop inside React state.** `src/sim/gameEngine.ts` owns simulation state and pushes throttled/event-driven `UiSnapshot` objects to Zustand (`src/ui/store.ts`).
- **Keep `src/sim/` pure:** Simulation modules must only operate in logical tile coordinates and semantic IDs (never pixel sizes, DOM elements, or Pixi objects).

---

## 3. Rendering & Asset-Swappability Rules

- **PixiJS v8 + React `<StrictMode>` Lifecycle:** `app.init()` is async. Always guard `init()` and `destroy()` with `initialized` / `destroyed` flags so StrictMode's dev unmount never calls `app.destroy()` before `app.init()` resolves.
- **Asset Manifest First:** Register all new tiles, classes, enemies, gear sprite overrides (`GEAR_SPRITE_OVERRIDES`), and props in `src/assets/manifest.ts` with a standardized 2:1 isometric tile ratio (`64×32` logical pixels), consistent bottom-center foot anchor (`{ x: 0.5, y: 0.85 }`), and a procedural fallback so art upgrades require zero gameplay changes.
- **Gear & UI Aesthetic:** Maintain the dark-fantasy visual theme (obsidian panels, aged bronze/gold borders, `Cinzel` serif display headers, rarity-framed tooltips with side-by-side gear comparison, and glass Health Orb). Gear sprites use crisp, flat-shaded retro silhouettes colored by their data-driven `MaterialTierId` palette (`src/sim/items/materialTiers.ts`), while slot borders, `+0..+9` glows, and hover tooltips communicate item rarity and affixes.

---

## 4. Data-Driven Gameplay & Persistence

- **Tag-Based Skills & Modifiers:** Skills carry `SkillTag[]` and modifiers target tags/categories (`damage`, `utility`, `defense`) rather than hardcoding class-specific conditionals.
- **IndexedDB Schema Safety:** When adding or modifying IndexedDB object stores or indexes in `src/storage/saveDb.ts`, increment `DB_VERSION` and handle upgrades cleanly in `onupgradeneeded`. Debounce frequent writes and wrap storage calls so private-browsing failures degrade gracefully.
- **Overworld vs. Procedural Dungeons:** Keep connected discrete overworld zones (`src/sim/world/overworld.ts`, `mode: 'overworld'`) cleanly separated from instanced procedural dungeons (`campaign`, `descent`, `waystone`, `pinnacle`). Overworld zones persist per-zone fog-of-war in IndexedDB, support directional `ZoneExit` border transitions, respawn enemy camps, and host world-space `DungeonEntrance` portals that launch procedural runs and return the player to the entrance on exit.
- **Map Statistics:** Track active `unpausedSeconds` only during unpaused procedural dungeon runs; ignore individual equipment items in map statistics (track currency obtained, XP gained, kills by tier, caches, damage dealt/taken, and timestamps).

---

## 5. Verification

- Before finishing any task, run `npm run build` (`tsc -b && vite build`) and ensure there are zero TypeScript or build errors.

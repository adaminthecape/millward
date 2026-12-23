# AGENTS.md — Project Guidelines for Ashen Path

This document defines the architectural rules, UX standards, and conventions for this repository. Follow these guidelines for all future features and refactors.

---

## 1. UX & Safety Rules

### Destructive Actions Must Require Confirmation
- **Never** execute destructive or irreversible actions on a single click or button press.
- Any action that deletes or overwrites user data (e.g., **Clear Map Log**, **Clear Save**, **Overwrite Saved Run**, **Salvage/Destroy Item**) **must** present a confirmation dialog (`ConfirmDialog`) explaining what will be lost before proceeding.
- Confirmation dialogs must support both **Mouse & Keyboard** (`Esc` to cancel) and **Xbox / Handheld Controllers** (`B` to cancel), and should never allow accidental double-tap confirmation of a destructive action.

### First-Class Xbox / Handheld Controller Support
- Every gameplay feature, menu, modal, and dialog must be **100% usable without a mouse** via `src/sim/input/inputManager.ts` (HTML5 Gamepad API).
- Pause gameplay movement and combat whenever a full/side overlay (Inventory, Map Log, Death/Victory, Confirmation Dialog) is open.
- Auto-switch HUD button glyphs dynamically between Mouse & Keyboard (`Q/W/E/Space`, `I`, `F`, `M`, `Esc`) and Xbox (`X/Y/RB/B`, `Menu`, `A`, `View`).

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
- **Asset Manifest First:** Register all new tiles, classes, enemies, and props in `src/assets/manifest.ts` with a standardized 2:1 isometric tile ratio (`64×32` logical pixels), consistent bottom-center foot anchor (`{ x: 0.5, y: 0.85 }`), and a procedural fallback so art upgrades require zero gameplay changes.
- **UI Aesthetic:** Maintain the dark-fantasy *Path of Exile*-inspired visual theme (obsidian panels, aged bronze/gold borders, `Cinzel` serif display headers, rarity-framed tooltips, glass Health Orb).

---

## 4. Data-Driven Gameplay & Persistence

- **Tag-Based Skills & Modifiers:** Skills carry `SkillTag[]` and modifiers target tags/categories (`damage`, `utility`, `defense`) rather than hardcoding class-specific conditionals.
- **IndexedDB Schema Safety:** When adding or modifying IndexedDB object stores or indexes in `src/storage/saveDb.ts`, increment `DB_VERSION` and handle upgrades cleanly in `onupgradeneeded`. Debounce frequent writes and wrap storage calls so private-browsing failures degrade gracefully.
- **Map Statistics:** Track active `unpausedSeconds` only during unpaused gameplay; ignore individual equipment items in map statistics (track currency obtained, XP gained, kills by tier, caches, damage dealt/taken, and timestamps).

---

## 5. Verification

- Before finishing any task, run `npm run build` (`tsc -b && vite build`) and ensure there are zero TypeScript or build errors.

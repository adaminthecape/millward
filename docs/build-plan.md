# Isometric Browser ARPG — Design & Build Plan

## 1. Core Vision
A browser-based 2D isometric Action RPG inspired by *Path of Exile* and *Gunfire Reborn*, trimmed down for clarity and maximum-fun moment-to-moment gameplay:
- **View:** 2D isometric (2:1 dimetric projection), visually clean and asset-swappable.
- **Controls:** First-class support for both **Mouse & Keyboard** (click-to-move, `Shift + Click` to attack in place, `Q / W / E / Space` hotkeys) and **Xbox / Handheld Controllers** (direct Left Stick movement, soft auto-aim + Right Stick override, clean face-button/bumper skill layout, full menu navigation).
- **Progression Loops:**
  - **Micro (seconds):** Position/dodge → aim & cast → tactile hit feedback → collect loot.
  - **Meso (minutes):** Explore a larger predefined map with randomized SE→NW pathing, defeat tiered monsters and detour encounters, upgrade gear, reach the NW exit.
  - **Macro (run):** Progress across predefined regions (each with its own map pool, enemy roster, and Region Boss).

---

## 2. Tech Stack & Architecture
- **Build Tool:** Vite + TypeScript
- **Game Canvas:** PixiJS (2D WebGL renderer for isometric tiles, depth sorting, lighting/glows, VFX, particles, floating damage numbers)
- **UI Layer:** React + TypeScript overlay (Class Select, HUD, 9-slot paper-doll equipment, inventory, item comparison tooltips, minimap frame)
- **State Bridge:** Lightweight store/pub-sub (e.g., Zustand or event emitter) pushing throttled/event-driven UI snapshots from the simulation to React. **The 60 FPS game loop never runs inside React state.**

### Strict Three-Layer Separation
```text
src/
├── sim/            # Pure TypeScript simulation (no React or PixiJS imports)
│   ├── input/      # Unified input intents (Mouse+KB & HTML5 Gamepad API, auto-switch prompts)
│   ├── world/      # Map templates, SE→NW path carver, A* pathfinding, fog of war
│   ├── combat/     # Tag-based skill runner, projectiles, AoE, status/hit effects
│   ├── entities/   # Player, enemy tiers (Normal/Magic/Rare/Boss), AI & telegraphs
│   ├── items/      # 9-slot equipment, loot generator, fun modifier resolver
│   └── data/       # Classes, skills, regions, map layouts, enemy & modifier pools
├── assets/         # Asset manifest, sprite loader, procedural isometric fallbacks
├── render/         # PixiJS isometric renderer, depth sorting, camera, VFX, loot labels
└── ui/             # React components (Class Select, HUD, Equipment, Inventory, Minimap)
```

---

## 2.5 Controls & First-Class Controller Support (Handheld / Xbox)
Built around a unified **Input Intent Layer** (`src/sim/input/`) polled every frame via the browser **Gamepad API** (with ~0.15 stick deadzone) alongside Mouse & Keyboard. HUD prompts (`Q/W/E/Space` ↔ Xbox `X/Y/RB/B`) auto-switch seamlessly based on the last active input device.

### Control Mapping
| Action | Mouse & Keyboard | Xbox / Handheld Controller |
| :--- | :--- | :--- |
| **Move** | Left-Click (hold) + A\* pathfinding | **Left Stick** (direct 360° movement) |
| **Aim** | Mouse cursor position (`Shift + Click` to stand still) | **Right Stick** override, or auto-aim along facing with soft forward-cone target assist |
| **Primary Skill** | `Q` / Right-Click | **`X`** (or `RT`) |
| **Area / Utility Skill** | `W` | **`Y`** |
| **Heavy Skill** | `E` | **`RB`** |
| **Dash / Blink** | `Space` | **`B`** |
| **Interact / Pick Up Loot** | Left-Click item label / chest / portal | **`A`** (auto-highlights nearest loot/interactable) |
| **Equipment & Inventory** | `I` / `Tab` | **`Menu` (Start)** |
| **Toggle Minimap** | `M` | **`View` (Back)** |

### Controller-Friendly UI Design
- **No cursor emulation needed:** All React screens (Class Select, 9-slot Equipment, Inventory grid) support D-Pad / Left Stick focus navigation (`A` equip/confirm, `X` drop/salvage, `B` back/close, `LB/RB` switch panels).
- **Proximity Loot Highlight:** When using a controller, the closest ground item automatically shows an `[A]` pickup highlight so you never have to hunt tiny labels.

---

## 3. Asset-Swappable Isometric Rendering
Designed to use existing free/placeholder 2D isometric sprites initially and allow seamless art upgrades later without touching gameplay code:
- **Logical-Only Simulation:** `src/sim/` operates strictly in tile coordinates (`gridX`, `gridY`), collision radii in tiles, and semantic IDs (e.g., `"crypt.floor"`, `"enemy.skeleton"`, `"class.ranger"`, `"vfx.fire_nova"`).
- **Central Asset Manifest (`src/assets/manifest.ts`):** Maps semantic IDs to sprite/spritesheet textures, with automatic procedural isometric fallbacks so missing art never blocks development.
- **Standardized Conventions:**
  - Fixed 2:1 isometric tile ratio (e.g., `64×32` or `128×64` logical pixels).
  - Consistent bottom-center foot anchor (`anchor: { x: 0.5, y: 0.85 }`) for characters, enemies, and props.
  - Painter's algorithm depth-sorting by `(gridX + gridY)`.
  - 4- or 8-direction sprite mapping with horizontal mirroring support.

---

## 4. Multi-Class & Tag-Based Skill System
Built data-driven from day one to avoid refactoring pain later:
- **Skills carry Tags** (e.g., `projectile`, `area`, `melee`, `movement`, `fire`, `cold`).
- **Modifiers target Tags** (e.g., `+1 Projectile` applies to any `projectile` skill across all classes; `+25% Area of Effect` applies to any `area` skill).
- **Shared Skill Primitives:** All starter classes are built from the same core engine primitives (Projectile, Ground AoE, Dash/Blink).

### Starter Classes (3 Archetypes)
1. **Ranger** *(Fast, mobile, projectile-focused)*
   - `Q` **Quick Shot** (`projectile`)
   - `W` **Volley / Rain of Arrows** (`projectile`, `area`)
   - `E` **Piercing Snipe** (`projectile`, heavy single-target)
   - `Space` **Tumble** (`movement`)
2. **Warrior** *(Tankier, melee & slam AoE)*
   - `Q` **Cleave** (`melee`, `area`)
   - `W` **Ground Slam** (`area`)
   - `E` **Throwing Axe** (`projectile`, heavy single-target)
   - `Space` **Leap Slam** (`movement`, `area`)
3. **Mage** *(Elemental caster, burst & control)*
   - `Q` **Firebolt** (`projectile`, `fire`)
   - `W` **Frost Nova** (`area`, `cold`)
   - `E` **Meteor / Arcane Blast** (`area`, delayed heavy burst at cursor)
   - `Space` **Blink** (`movement`)

---

## 5. Predefined Maps & Northwest-Biased Procedural Pathing
- **Predefined Regions:** Each region defines a theme/palette, a pool of predefined single maps, an enemy roster, and a Region Boss.
- **Predefined Single Maps with Randomized Paths:**
  - Each map is a larger predefined layout with tagged chokepoints/gates.
  - **Start** is in the **southeast**; **Exit / Boss Portal** is in the **northwest**.
  - On map entry, a **weighted random walk** (~70% North/West bias, ~30% sidestep) guarantees an interesting open main path from SE → NW.
  - 2–4 extra adjacent chokepoints open into side loops or dead-end alcoves; remaining chokepoints are blocked with region-themed obstacles.
  - Dead-end detours spawn bonus **Treasure Chests** or **Guaranteed Elite Packs** to reward exploration.
- **Navigation:** A\* pathfinding with path smoothing for click-to-move, plus a translucent fog-of-war minimap.

---

## 6. Body-Part Equipment, Fun Modifiers & Currency Crafting
- **9 Equipment Slots:** `Helmet`, `Body Armor`, `Pants`, `Gloves`, `Boots`, `Left Hand`, `Right Hand`, `Ring`, `Amulet`.
- **5 Core Stats:** `Max HP`, `Armor`, `Power`, `Attack/Cast Speed`, `Move Speed`.
- **Rarities:** Common (0 mods), Magic (1 mod), Rare (2–3 mods), Unique (fixed theme + 1 rule-breaker).
- **Modifier Categories:** Modifiers are categorized (`damage`, `utility`, `defense`) so targeted crafting (like Prayer Stones) works cleanly.
- **Curated Fun Modifiers:**
  - *Offense (`damage`):* `+1 Projectile`, `Projectiles Pierce +1`, `Projectiles Chain +1`, `Projectiles Fork`, `+25% Area of Effect`, `Hits Apply Burn / Chill`, `Enemies Explode on Death`, `+Flat / % Weapon Damage`.
  - *Utility / Defense (`utility` / `defense`):* `Life on Kill`, `+15% Move Speed`, `Dash Cooldown -25%`, `Dash Leaves Fire Trail`, `Trigger Nova When Hit`, `Increased Loot Rarity`.
- **UX:** PoE-style clickable ground loot labels (with automatic nearest-item `[A]` highlight on controller), hover/focus stat diffs, right-click or `A`-button quick-equip.

### Currency System (4 Types, Stacks up to 1000)
Stored in a dedicated **Currency Pouch** in the inventory UI (usable via right-click → click item on M+KB, or `A` select currency → focus item → `A` apply on controller):
1. **Spirit Stone:** Enhances an item's level from **`+0` to `+9`**, boosting its base stats.
   - **Visual Glow:** No glow at `+0`; gains a progressively stronger golden glow with each level up to `+9`.
   - **Risk & Odds:** On failure, the Spirit Stone is consumed and the item remains unchanged (no downgrade/destruction). Success chance scales smoothly from **95%** at `+0 → +1` down to **10%** at `+8 → +9`.
2. **Rejuvenation Stone:** Randomly rerolls the modifiers on a **Magic** item.
3. **Transmutation Stone:** Randomly rerolls the modifiers on a **Rare** item.
4. **Prayer Stone:** Randomly rerolls **only the damage modifiers** on a **weapon**, keeping all other modifiers intact.

---

## 7. Enemy Tiers & Encounter Budget
Each map zone populates valid spawn areas by spending a **Threat Budget**:
- **Normal (White):** Packs of 4–7 fodder enemies; die in 1–2 hits, satisfy crowd-clearing and on-kill triggers.
- **Magic (Blue):** Pack of 3 with 1 shared modifier (e.g., *Swift*, *Volley*).
- **Rare / Elite (Yellow):** Solo tough monster with glowing aura, telegraphed attacks (floor circles, sweeps, novas), guaranteed Magic/Rare drop.
- **Region Boss:** Guards the final NW exit of each region.

---

## 8. Phased Build Roadmap

### Phase 1 — Foundation & Isometric Movement
- Scaffold Vite + React + TypeScript + PixiJS project structure.
- Implement asset manifest with starter isometric tiles/sprites + procedural fallbacks.
- Implement the unified Input Intent Layer (Mouse & Keyboard + HTML5 Gamepad API polling with deadzones and dynamic prompt switching).
- Build Class Select screen (Ranger, Warrior, Mage) with both mouse and D-Pad/A-button navigation.
- Implement 2:1 isometric renderer, depth sorting, smooth camera follow, click-to-move with A\* pathfinding, and direct Left Stick controller movement.

### Phase 2 — Tag-Based Combat & Enemy Tiers
- Build the tag-based skill runner and shared primitives (Projectile, Ground AoE, Dash/Blink) for all 3 classes (`Q/W/E/Space` and Xbox `X/Y/RB/B`), including soft forward-cone target assist + Right Stick aim override for controllers.
- Add Normal, Magic, and Rare/Elite enemies with basic AI, telegraphed attacks, health bars, hit-flash, knockback, particles, and floating damage numbers.
- Add player HP, death/respawn flow, and basic HUD (health orb/bar, skill bar with cooldowns and dynamic KB/Xbox button glyphs).

### Phase 3 — Predefined Maps & NW-Biased Pathing
- Build a larger predefined map template with tagged chokepoints.
- Implement the SE→NW weighted path carver, randomized blockers, and detour rewards (chests/elites).
- Add fog-of-war tracking, translucent minimap overlay, and the NW exit portal.

### Phase 4 — Loot, 9-Slot Equipment, Modifiers & Currency Crafting
- Implement clickable ground loot drops (equipment + 4 currency types), rarity beams, and proximity `[A]` pickup highlight for controllers.
- Build the React 9-slot paper-doll equipment, inventory, and dedicated Currency Pouch (stacks up to 1000) with hover/focus stat comparisons, right-click/`A` quick-equip, and full D-Pad/stick navigation.
- Implement the tag-based modifier resolver (`+1 projectile`, `pierce`, `chain`, `fork`, `AoE`, `explode on death`, `fire trail`, etc.) with `damage`/`utility`/`defense` categories.
- Implement the 4 crafting currencies (**Spirit Stone** `+0`–`+9` with 95%→10% success curve and scaling golden item glow, **Rejuvenation Stone**, **Transmutation Stone**, and **Prayer Stone**).

### Phase 5 — Regions, Bosses & Polish
- Add 2–3 distinct Regions (visual palette/tileset, map pool, enemy roster, and NW Region Boss).
- Add sound effects (Web Audio API / SFX) and tune pacing, loot drop rates, and difficulty scaling.

import { EMPTY_MAP_MOD_SUMMARY } from '../data/mapMods';
import { buildElevationGrid } from './iso';
import type {
  BuildingDef,
  DungeonEntrance,
  InspectableDef,
  MapProp,
  OverworldBiomeId,
  OverworldCacheDef,
  OverworldCampDef,
  OverworldZoneId,
  ResourceNodeDef,
  SanctuaryStation,
  ShrineKind,
  TileKind,
  Vec2,
  WaypointDef,
  WorldMap,
  WorldNpc,
  WorldRegionDef,
} from '../types';

export const CONTINUOUS_WORLD_WIDTH = 256;
export const CONTINUOUS_WORLD_HEIGHT = 224;

export const CONTINUOUS_REGIONS: WorldRegionDef[] = [
  {
    id: 'havenbrook',
    name: 'Havenbrook',
    regionName: 'Settlement · Crossroads Village',
    biomeId: 'meadow',
    regionIndex: 0,
    tierLabel: 'Safe Village',
    isSettlement: true,
    bounds: { minX: 78, minY: 76, maxX: 134, maxY: 138 },
  },
  {
    id: 'ashwood_road',
    name: 'Whispering Woods',
    regionName: 'Overworld · Frontier Woods',
    biomeId: 'meadow',
    regionIndex: 0,
    tierLabel: 'Tier I',
    bounds: { minX: 134, minY: 66, maxX: 194, maxY: 148 },
  },
  {
    id: 'ruined_watchpost',
    name: 'Old Millwatch',
    regionName: 'Overworld · Ruined Outpost',
    biomeId: 'ruins',
    regionIndex: 1,
    tierLabel: 'Tier II',
    bounds: { minX: 194, minY: 66, maxX: 254, maxY: 148 },
  },
  {
    id: 'mistfen_bog',
    name: 'Mistfen Bog',
    regionName: 'Overworld · Mistfen Marsh',
    biomeId: 'marsh',
    regionIndex: 1,
    tierLabel: 'Tier II',
    bounds: { minX: 2, minY: 66, maxX: 78, maxY: 150 },
  },
  {
    id: 'sunken_causeway',
    name: 'Sunken Causeway',
    regionName: 'Overworld · Flooded Causeway',
    biomeId: 'ruins',
    regionIndex: 1,
    tierLabel: 'Tier III',
    bounds: { minX: 48, minY: 146, maxX: 190, maxY: 222 },
  },
  {
    id: 'cragspire_pass',
    name: 'Cragspire Pass',
    regionName: 'Overworld · Highland Crags',
    biomeId: 'highlands',
    regionIndex: 2,
    tierLabel: 'Tier III–IV',
    bounds: { minX: 64, minY: 2, maxX: 162, maxY: 76 },
  },
];

export const CONTINUOUS_WAYPOINTS: WaypointDef[] = [
  { zoneId: 'havenbrook', name: 'Havenbrook Square', pos: { x: 106.0, y: 112.0 } },
  { zoneId: 'ashwood_road', name: 'Whispering Crossroads', pos: { x: 162.0, y: 102.0 } },
  { zoneId: 'ruined_watchpost', name: 'Millwatch Gate', pos: { x: 204.0, y: 102.0 } },
  { zoneId: 'mistfen_bog', name: 'Mistfen Causeway', pos: { x: 64.0, y: 110.0 } },
  { zoneId: 'sunken_causeway', name: 'Causeway Landing', pos: { x: 146.0, y: 158.0 } },
  { zoneId: 'cragspire_pass', name: 'Cragspire Trailhead', pos: { x: 106.0, y: 66.0 } },
];

export const CONTINUOUS_SPAWN_BY_ZONE: Record<OverworldZoneId, Vec2> = {
  havenbrook: { x: 106.0, y: 109.0 },
  ashwood_road: { x: 162.0, y: 105.0 },
  ruined_watchpost: { x: 204.0, y: 105.0 },
  mistfen_bog: { x: 64.0, y: 113.0 },
  sunken_causeway: { x: 146.0, y: 161.0 },
  cragspire_pass: { x: 106.0, y: 69.0 },
};

export function findRegionAtPos(pos: Vec2): WorldRegionDef {
  for (const r of CONTINUOUS_REGIONS) {
    if (
      pos.x >= r.bounds.minX &&
      pos.x <= r.bounds.maxX &&
      pos.y >= r.bounds.minY &&
      pos.y <= r.bounds.maxY
    ) {
      return r;
    }
  }
  // Nearest region center fallback
  let best = CONTINUOUS_REGIONS[0];
  let bestDist = Infinity;
  for (const r of CONTINUOUS_REGIONS) {
    const cx = (r.bounds.minX + r.bounds.maxX) * 0.5;
    const cy = (r.bounds.minY + r.bounds.maxY) * 0.5;
    const d = Math.hypot(pos.x - cx, pos.y - cy);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
}

function carveClearing(
  tiles: TileKind[][],
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  kind: TileKind = 'floor',
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const minY = Math.max(2, Math.floor(cy - ry * 1.15));
  const maxY = Math.min(h - 3, Math.ceil(cy + ry * 1.15));
  const minX = Math.max(2, Math.floor(cx - rx * 1.15));
  const maxX = Math.min(w - 3, Math.ceil(cx + rx * 1.15));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      const angle = Math.atan2(dy, dx);
      const wobble = Math.sin(angle * 5 + cx * 0.25) * 0.08;
      if (dx * dx + dy * dy + wobble <= 1) {
        tiles[y][x] = kind;
      }
    }
  }
}

function paintRoad(
  tiles: TileKind[][],
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius = 2.4,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const dist = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(20, Math.ceil(dist * 2.2));
  const rCeil = Math.ceil(radius + 1);
  const r2 = radius * radius;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = ax + (bx - ax) * t;
    const py = ay + (by - ay) * t;
    const minY = Math.max(2, Math.floor(py - rCeil));
    const maxY = Math.min(h - 3, Math.ceil(py + rCeil));
    const minX = Math.max(2, Math.floor(px - rCeil));
    const maxX = Math.min(w - 3, Math.ceil(px + rCeil));
    for (let y = minY; y <= maxY; y++) {
      const dy = y + 0.5 - py;
      for (let x = minX; x <= maxX; x++) {
        const dx = x + 0.5 - px;
        if (dx * dx + dy * dy <= r2) {
          tiles[y][x] = 'path';
        }
      }
    }
  }
}

function surroundWithWalls(tiles: TileKind[][]): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const toWall: Array<[number, number]> = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (tiles[y][x] !== 'void') continue;
      let touchesWalkable = false;
      for (let dy = -1; dy <= 1 && !touchesWalkable; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const n = tiles[y + dy]?.[x + dx];
          if (n === 'floor' || n === 'path' || n === 'start') {
            touchesWalkable = true;
            break;
          }
        }
      }
      if (touchesWalkable) toWall.push([x, y]);
    }
  }
  for (const [x, y] of toWall) {
    tiles[y][x] = 'wall';
  }
}

function carveWalkableBuilding(tiles: TileKind[][], b: BuildingDef): void {
  const { minX, minY, maxX, maxY } = b.bounds;
  // Clear 1-tile perimeter apron around the building so approaches are always walkable
  for (let y = minY - 1; y <= maxY + 1; y++) {
    for (let x = minX - 1; x <= maxX + 1; x++) {
      if (tiles[y]?.[x] === 'void' || tiles[y]?.[x] === 'hazard') {
        tiles[y][x] = 'floor';
      }
    }
  }
  // Carve perimeter walls and interior walkable floor
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const isEdge = x === minX || x === maxX || y === minY || y === maxY;
      tiles[y][x] = isEdge ? 'wall' : 'path';
    }
  }
  // Carve generous 2-tile-wide doorway + short threshold path outside
  const dx = Math.round(b.doorTile.x);
  const dy = Math.round(b.doorTile.y);
  if (dy === maxY || dy === minY) {
    const outY = dy === maxY ? dy + 1 : dy - 1;
    const inY = dy === maxY ? dy - 1 : dy + 1;
    for (let ox = 0; ox <= 1; ox++) {
      if (tiles[dy]?.[dx + ox]) tiles[dy][dx + ox] = 'path';
      if (tiles[outY]?.[dx + ox]) tiles[outY][dx + ox] = 'path';
      if (tiles[inY]?.[dx + ox]) tiles[inY][dx + ox] = 'path';
    }
  } else {
    const outX = dx === maxX ? dx + 1 : dx - 1;
    const inX = dx === maxX ? dx - 1 : dx + 1;
    for (let oy = 0; oy <= 1; oy++) {
      if (tiles[dy + oy]?.[dx]) tiles[dy + oy][dx] = 'path';
      if (tiles[dy + oy]?.[outX]) tiles[dy + oy][outX] = 'path';
      if (tiles[dy + oy]?.[inX]) tiles[dy + oy][inX] = 'path';
    }
  }
}

/**
 * Builds the unified 256x224 seamless Ashen Frontier open world:
 * - Zero loading screens between Havenbrook, Whispering Woods, Old Millwatch,
 *   Mistfen Bog, Sunken Causeway, and Cragspire Pass.
 * - Organic noise-dithered per-tile biome blending.
 * - All 6 discoverable Waypoints, 4 side-dungeon entrances, 7 NPCs, camps, caches,
 *   Shrines, and Cursed Obelisks live simultaneously in one continuous map.
 */
export function buildContinuousOverworld(initialZoneId: OverworldZoneId = 'havenbrook'): WorldMap {
  const width = CONTINUOUS_WORLD_WIDTH;
  const height = CONTINUOUS_WORLD_HEIGHT;

  const tiles: TileKind[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, (): TileKind => 'void'),
  );
  const noise: number[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const v =
        Math.sin(x * 0.19 + 0.9) * Math.cos(y * 0.21 + 0.5) * 0.65 +
        Math.sin((x + y) * 0.11) * 0.35;
      return 0.5 + v * 0.28;
    }),
  );

  // Per-tile biome map with organic noise-dithered transitions
  const tileBiomes: OverworldBiomeId[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): OverworldBiomeId => {
      const jitter = (noise[y][x] - 0.5) * 10;
      if (y < 76 + jitter) return 'highlands';
      if (y > 146 + jitter) return 'ruins';
      if (x < 78 + jitter) return 'marsh';
      if (x > 194 + jitter) return 'ruins';
      return 'meadow';
    }),
  );

  /* -------------------------------------------------------------------------
   * 1. HAVENBROOK (Center: 106, 106) — Meadow Village
   * ------------------------------------------------------------------------- */
  carveClearing(tiles, 106, 106, 30, 28, 'floor');

  // Blue brook flowing north-south along Havenbrook's eastern outskirts
  for (let y = 78; y <= 136; y++) {
    const wave = Math.round(Math.sin(y * 0.14) * 2.2);
    for (let dx = -1; dx <= 1; dx++) {
      const bx = 126 + wave + dx;
      if (tiles[y]?.[bx] === 'floor') tiles[y][bx] = 'hazard';
    }
  }

  // Central paved town square
  for (let y = 96; y <= 116; y++) {
    for (let x = 96; x <= 116; x++) {
      if (Math.hypot(x + 0.5 - 106, y + 0.5 - 106) <= 10.5) {
        tiles[y][x] = 'path';
      }
    }
  }

  /* -------------------------------------------------------------------------
   * 2. WHISPERING WOODS (East: 134..194, 68..146) — Woodland Meadow
   * ------------------------------------------------------------------------- */
  carveClearing(tiles, 164, 106, 32, 32, 'floor');
  carveClearing(tiles, 164, 78, 13, 10, 'floor'); // Northern Shattered Barrow glade
  carveClearing(tiles, 184, 132, 13, 10, 'floor'); // SE Timberstalker den
  carveClearing(tiles, 146, 82, 10, 9, 'floor'); // NW woodland cache clearing
  carveClearing(tiles, 152, 138, 12, 10, 'floor'); // Southern road toward Causeway
  carveClearing(tiles, 128, 82, 5, 5, 'floor'); // Secret brook alcove north of Havenbrook
  carveClearing(tiles, 140, 134, 6, 5, 'floor'); // Secret secluded grove in Whispering Woods

  // Forest stream inside Whispering Woods
  for (let y = 84; y <= 132; y++) {
    const wx = 176 + Math.round(Math.sin(y * 0.15) * 2.4);
    for (let dx = -1; dx <= 0; dx++) {
      if (tiles[y]?.[wx + dx] === 'floor') tiles[y][wx + dx] = 'hazard';
    }
  }

  /* -------------------------------------------------------------------------
   * 3. OLD MILLWATCH (Far East: 194..252, 68..146) — Sunken Ruins Keep
   * ------------------------------------------------------------------------- */
  carveClearing(tiles, 222, 106, 28, 30, 'floor');
  carveClearing(tiles, 238, 82, 12, 10, 'floor'); // NE Millwatch Cellar courtyard
  carveClearing(tiles, 236, 130, 12, 10, 'floor'); // SE Captain Morrik keep
  carveClearing(tiles, 208, 84, 10, 9, 'floor'); // NW barracks ruins

  /* -------------------------------------------------------------------------
   * 4. MISTFEN BOG (West: 6..78, 68..148) — Marsh & Boardwalks
   * ------------------------------------------------------------------------- */
  carveClearing(tiles, 42, 108, 36, 36, 'hazard');
  carveClearing(tiles, 66, 108, 13, 13, 'floor'); // East entry dry land
  carveClearing(tiles, 42, 108, 14, 13, 'floor'); // Central fen island
  carveClearing(tiles, 20, 86, 12, 11, 'floor'); // NW Drowned Ossuary isle
  carveClearing(tiles, 20, 130, 12, 11, 'floor'); // SW Broodmother web-isle
  carveClearing(tiles, 46, 82, 11, 9, 'floor'); // North Hermit islet
  carveClearing(tiles, 52, 138, 12, 10, 'floor'); // South Causeway landing

  /* -------------------------------------------------------------------------
   * 5. SUNKEN CAUSEWAY (South: 52..186, 146..220) — Flooded Ruins & Colossus
   * ------------------------------------------------------------------------- */
  carveClearing(tiles, 116, 184, 56, 32, 'hazard');
  carveClearing(tiles, 82, 160, 13, 11, 'floor'); // NW landing from Mistfen
  carveClearing(tiles, 148, 160, 13, 11, 'floor'); // NE landing from Whispering Woods
  carveClearing(tiles, 116, 184, 20, 16, 'floor'); // Grand Sunken Plaza (Colossus!)
  carveClearing(tiles, 72, 198, 12, 10, 'floor'); // SW Relic shrine
  carveClearing(tiles, 160, 198, 12, 10, 'floor'); // SE Cultist dais

  /* -------------------------------------------------------------------------
   * 6. CRAGSPIRE PASS (North: 68..158, 6..76) — Highland Crags
   * ------------------------------------------------------------------------- */
  carveClearing(tiles, 112, 40, 42, 34, 'hazard');
  carveClearing(tiles, 106, 66, 15, 11, 'floor'); // South trailhead from Havenbrook
  carveClearing(tiles, 84, 46, 14, 12, 'floor'); // West ridge switchback
  carveClearing(tiles, 136, 42, 14, 12, 'floor'); // East Cragbreaker overlook
  carveClearing(tiles, 110, 18, 16, 12, 'floor'); // North Obsidian Vault summit

  /* -------------------------------------------------------------------------
   * CONTINUOUS ROAD NETWORK (Links every single region seamlessly!)
   * ------------------------------------------------------------------------- */
  // Main East-West King's Road: Mistfen -> Havenbrook -> Whispering Woods -> Old Millwatch
  paintRoad(tiles, 42, 108, 106, 106, 2.5);
  paintRoad(tiles, 106, 106, 164, 106, 2.5);
  paintRoad(tiles, 164, 106, 224, 106, 2.4);

  // Mistfen boardwalks + south connection to Sunken Causeway
  paintRoad(tiles, 42, 108, 21, 87, 2.0);
  paintRoad(tiles, 42, 108, 21, 129, 2.0);
  paintRoad(tiles, 42, 108, 46, 82, 1.9);
  paintRoad(tiles, 42, 108, 54, 138, 2.2);
  paintRoad(tiles, 54, 138, 82, 160, 2.2);

  // Whispering Woods north/south branches + connection to Sunken Causeway
  paintRoad(tiles, 164, 106, 164, 79, 2.0);
  paintRoad(tiles, 164, 106, 184, 131, 1.8);
  paintRoad(tiles, 154, 106, 152, 138, 2.2);
  paintRoad(tiles, 152, 138, 148, 160, 2.2);

  // Old Millwatch branches
  paintRoad(tiles, 222, 106, 238, 83, 2.0);
  paintRoad(tiles, 222, 106, 236, 129, 2.0);
  paintRoad(tiles, 208, 106, 208, 84, 1.8);

  // Sunken Causeway stone causeways
  paintRoad(tiles, 82, 160, 116, 184, 2.3);
  paintRoad(tiles, 148, 160, 116, 184, 2.3);
  paintRoad(tiles, 116, 184, 73, 198, 2.0);
  paintRoad(tiles, 116, 184, 159, 198, 2.0);

  // North road: Havenbrook -> Cragspire Pass switchbacks -> Obsidian Vault
  paintRoad(tiles, 106, 106, 106, 66, 2.4);
  paintRoad(tiles, 106, 66, 84, 46, 2.2);
  paintRoad(tiles, 84, 46, 136, 42, 2.2);
  paintRoad(tiles, 136, 42, 110, 18, 2.2);

  surroundWithWalls(tiles);

  // Carve 5 walkable buildings with cutaway roofs & furnished interiors
  const buildings: BuildingDef[] = [
    {
      id: 'havenbrook-inn',
      name: 'Hearth & Hound Inn',
      bounds: { minX: 87, minY: 90, maxX: 95, maxY: 97 },
      doorTile: { x: 91, y: 97 },
      roofStyle: 'timber',
      interiorFloor: 'wood',
    },
    {
      id: 'havenbrook-apothecary',
      name: 'Apothecary',
      bounds: { minX: 117, minY: 90, maxX: 124, maxY: 97 },
      doorTile: { x: 120, y: 97 },
      roofStyle: 'thatch',
      interiorFloor: 'wood',
    },
    {
      id: 'havenbrook-hall',
      name: 'Havenbrook Hall',
      bounds: { minX: 87, minY: 114, maxX: 95, maxY: 121 },
      doorTile: { x: 91, y: 114 },
      roofStyle: 'slate',
      interiorFloor: 'stone',
    },
    {
      id: 'millwatch-tower',
      name: 'Millwatch Watchtower',
      bounds: { minX: 218, minY: 89, maxX: 226, maxY: 96 },
      doorTile: { x: 222, y: 96 },
      roofStyle: 'slate',
      interiorFloor: 'stone',
    },
    {
      id: 'mistfen-hut',
      name: "Sybil's Bog Hut",
      bounds: { minX: 42, minY: 75, maxX: 49, maxY: 81 },
      doorTile: { x: 45, y: 81 },
      roofStyle: 'thatch',
      interiorFloor: 'wood',
    },
  ];
  for (const b of buildings) {
    carveWalkableBuilding(tiles, b);
  }
  // Connect building doors cleanly to nearby town/frontier roads
  paintRoad(tiles, 91, 98, 98, 102, 1.5);
  paintRoad(tiles, 120, 98, 114, 102, 1.5);
  paintRoad(tiles, 91, 113, 98, 110, 1.5);
  paintRoad(tiles, 222, 97, 222, 105, 1.6);
  paintRoad(tiles, 45, 82, 46, 85, 1.5);
  // Narrow secret footpaths to hidden alcoves
  paintRoad(tiles, 124, 88, 128, 82, 1.1);
  paintRoad(tiles, 148, 134, 140, 134, 1.1);

  // Ruined arena & keep pillars
  const pillars: Array<[number, number]> = [
    [214, 98], [214, 114], [228, 98], [228, 114],
    [106, 174], [126, 174], [106, 194], [126, 194],
    [104, 16], [116, 16], [82, 44], [138, 40],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py]?.[px] === 'floor') tiles[py][px] = 'pillar';
  }

  const startPos = CONTINUOUS_SPAWN_BY_ZONE[initialZoneId] ?? CONTINUOUS_SPAWN_BY_ZONE.havenbrook;
  const startTile: Vec2 = { x: Math.floor(startPos.x), y: Math.floor(startPos.y) };
  tiles[startTile.y][startTile.x] = 'start';

  const stations: SanctuaryStation[] = [
    {
      id: 'stash',
      name: 'Global Stash',
      subtitle: 'Shared Equipment Vault',
      pos: { x: 100.5, y: 101.5 },
      color: 0xeab308,
    },
    {
      id: 'forge',
      name: 'Village Forge',
      subtitle: 'Gear · Crafting · Salvage',
      pos: { x: 100.5, y: 110.5 },
      color: 0xf59e0b,
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-bram-stash',
      name: 'Bram',
      title: 'Stash Keeper',
      pos: { x: 103.0, y: 100.0 },
      role: 'stash',
      accentColor: 0xeab308,
      robeColor: '#4f3a24',
      dialogue: [
        'Welcome to Havenbrook! Anything you store in our ironbound vault is shared across every adventurer you play.',
        'Currencies and Waystones stay in your personal pouch—the Global Stash is reserved for arms and armor.',
      ],
      patrolPoints: [
        { x: 103.0, y: 100.0 },
        { x: 99.5, y: 103.5 },
        { x: 103.5, y: 104.5 },
      ],
      barks: ['Ironbound vaults, safe as stone!', 'Got rare arms to store?'],
    },
    {
      id: 'npc-maren-healer',
      name: 'Sister Maren',
      title: 'Apothecary',
      pos: { x: 120.5, y: 93.5 },
      role: 'healer',
      accentColor: 0x34d399,
      robeColor: '#1f5446',
      dialogue: [
        'Welcome inside the Apothecary! The frontier roads stretch unbroken from Mistfen Bog to Old Millwatch.',
        'Speak the word and I will mend your wounds before you venture back out.',
      ],
      patrolPoints: [
        { x: 120.5, y: 93.5 },
        { x: 121.5, y: 95.0 },
        { x: 119.5, y: 94.0 },
      ],
      barks: ['Fresh sunleaf tincture...', 'Step in if you need mending.'],
    },
    {
      id: 'npc-mara-innkeeper',
      name: 'Innkeeper Mara',
      title: 'Hearth & Hound',
      pos: { x: 91.5, y: 93.0 },
      role: 'healer',
      accentColor: 0xf59e0b,
      robeColor: '#5c2d24',
      dialogue: [
        'Pull up a stool by the hearth! Travelers from Mistfen and Cragspire swap plenty of tales in here.',
        'Rest a spell and I will pour you a hot stew to restore your strength.',
      ],
      patrolPoints: [
        { x: 91.5, y: 93.0 },
        { x: 90.0, y: 94.5 },
        { x: 92.5, y: 94.5 },
      ],
      barks: ['Hot stew on the hearth!', 'Best ale north of the Causeway.'],
    },
    {
      id: 'npc-garrick-guard',
      name: 'Guard Garrick',
      title: 'Bridge Watch',
      pos: { x: 118.0, y: 106.0 },
      role: 'lore',
      accentColor: 0x94a3b8,
      robeColor: '#334155',
      dialogue: [
        'Keep your blade loose past the brook, traveler. Cinder Hounds have been prowling closer to Havenbrook.',
        'If you spot a glowing Shrine out in the woods, claim its blessing before engaging the packs.',
      ],
      patrolPoints: [
        { x: 116.0, y: 106.0 },
        { x: 129.0, y: 106.0 },
        { x: 118.0, y: 109.0 },
      ],
      barks: ['All quiet on the east bridge...', 'Hear the hounds east of the brook?', 'Keep your wits sharp out there.'],
    },
    {
      id: 'npc-rowan-havenbrook',
      name: 'Rowan',
      title: 'Frontier Scout',
      pos: { x: 112.5, y: 110.5 },
      role: 'lore',
      accentColor: 0x60a5fa,
      robeColor: '#243c5e',
      dialogue: [
        'East across the brook lies Whispering Woods and Old Millwatch. West leads onto the boardwalks of Mistfen Bog, and north climbs into Cragspire Pass.',
        'Discover Waypoints along the frontier to fast-travel instantaneously from the World Map (M).',
      ],
      patrolPoints: [
        { x: 112.5, y: 110.5 },
        { x: 109.0, y: 113.5 },
        { x: 113.5, y: 108.0 },
      ],
      barks: ['Find the Waypoints—saves your boots!', 'Rumors of an ancient Colossus down south...'],
    },
    {
      id: 'npc-vael-sanctuary',
      name: 'Vael',
      title: 'Rift Attendant',
      pos: { x: 106.0, y: 97.5 },
      role: 'sanctuary',
      accentColor: 0xa78bfa,
      robeColor: '#3b2459',
      dialogue: [
        'Your personal Ashen Sanctuary is always a heartbeat away. Need the Waygate or your crafting altar?',
        'I can open a rift straight back to your Sanctuary—and keep a return portal anchored right here.',
      ],
      barks: ['The Sanctuary rift stands ready.'],
    },
    {
      id: 'npc-rowan-woods',
      name: 'Kaelen',
      title: 'Woodland Tracker',
      pos: { x: 145.0, y: 102.0 },
      role: 'healer',
      accentColor: 0x34d399,
      robeColor: '#1f5c43',
      dialogue: [
        'Keep your blade sharp in Whispering Woods. Packs of Cinder Hounds have moved into the southern glades.',
        'If you spot Grimfang the Timberstalker in the southeast clearing, he guards an ornate supply cache.',
      ],
      patrolPoints: [
        { x: 145.0, y: 102.0 },
        { x: 148.5, y: 104.5 },
        { x: 143.0, y: 104.0 },
      ],
      barks: ['Fresh tracks heading toward the Barrow...', 'Watch the brush for Timberstalkers.'],
    },
    {
      id: 'npc-alden-ranger',
      name: 'Alden',
      title: 'Wounded Watchman',
      pos: { x: 201.0, y: 102.0 },
      role: 'lore',
      accentColor: 0xf59e0b,
      robeColor: '#4f3822',
      dialogue: [
        'Old Millwatch fell three winters back. Now Captain Morrik and his ironclad garrison hold the southern courtyard.',
        'The cellar beneath the northeastern tower still holds intact supply vaults if you can break through.',
      ],
      barks: ['Morrik still holds the southern yard...', 'Check inside the old watchtower if you dare.'],
    },
    {
      id: 'npc-sybil-hermit',
      name: 'Old Sybil',
      title: 'Bog Hermit',
      pos: { x: 45.5, y: 78.0 },
      role: 'healer',
      accentColor: 0x2dd4bf,
      robeColor: '#254a47',
      dialogue: [
        'Heh—step inside out of the bog mist! Few folk brave Mistfen without losing a boot to the peat.',
        'Drink this fen-tonic; it will knit your bones right up before you challenge Broodmother Vex.',
      ],
      barks: ['Heh, keep your boots dry!', 'The bog spiders are restless tonight...'],
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'shattered-barrow',
      name: 'Shattered Barrow',
      subtitle: '1-Floor Side Dungeon · Tier I',
      pos: { x: 164.0, y: 76.0 },
      color: 0x8b5cf6,
      launch: { kind: 'side_dungeon', difficultyTier: 1, regionIndex: 0, name: 'Shattered Barrow' },
    },
    {
      id: 'millwatch-cellar',
      name: 'Millwatch Cellar',
      subtitle: '1-Floor Side Dungeon · Tier II',
      pos: { x: 238.0, y: 79.0 },
      color: 0x38bdf8,
      launch: { kind: 'side_dungeon', difficultyTier: 2, regionIndex: 1, name: 'Millwatch Cellar' },
    },
    {
      id: 'drowned-ossuary',
      name: 'Drowned Ossuary',
      subtitle: '1-Floor Side Dungeon · Tier II',
      pos: { x: 18.0, y: 84.0 },
      color: 0x2dd4bf,
      launch: { kind: 'side_dungeon', difficultyTier: 2, regionIndex: 1, name: 'Drowned Ossuary' },
    },
    {
      id: 'obsidian-vault',
      name: 'Obsidian Vault',
      subtitle: '1-Floor Side Dungeon · Tier IV',
      pos: { x: 110.0, y: 14.5 },
      color: 0xf97316,
      launch: { kind: 'side_dungeon', difficultyTier: 4, regionIndex: 2, name: 'Obsidian Vault' },
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    // Whispering Woods
    { id: 'woods-nw-camp', pos: { x: 146.0, y: 84.0 }, radius: 3.8, count: 5, difficultyTier: 1, respawnSeconds: 28 },
    { id: 'woods-mid-camp', pos: { x: 164.0, y: 92.0 }, radius: 3.8, count: 5, difficultyTier: 1, respawnSeconds: 28 },
    { id: 'woods-east-bridge', pos: { x: 184.0, y: 106.0 }, radius: 4.0, count: 5, difficultyTier: 1, respawnSeconds: 28 },
    { id: 'woods-south-road', pos: { x: 152.0, y: 132.0 }, radius: 4.0, count: 5, difficultyTier: 1, respawnSeconds: 28 },
    {
      id: 'woods-named-rare',
      pos: { x: 184.0, y: 131.0 },
      radius: 4.0,
      count: 5,
      difficultyTier: 2,
      respawnSeconds: 45,
      namedRare: { name: 'Grimfang, Timberstalker', archetype: 'hound' },
    },

    // Old Millwatch
    { id: 'mill-nw-camp', pos: { x: 208.0, y: 85.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'mill-mid-patrol', pos: { x: 222.0, y: 106.0 }, radius: 4.2, count: 6, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'mill-cellar-guard', pos: { x: 234.0, y: 88.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    {
      id: 'mill-named-rare',
      pos: { x: 236.0, y: 130.0 },
      radius: 4.0,
      count: 5,
      difficultyTier: 3,
      respawnSeconds: 45,
      namedRare: { name: 'Captain Morrik, Ironclad', archetype: 'brute' },
    },

    // Mistfen Bog
    { id: 'bog-east-skitters', pos: { x: 64.0, y: 103.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'bog-center-camp', pos: { x: 42.0, y: 108.0 }, radius: 4.2, count: 6, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'bog-ossuary-guard', pos: { x: 24.0, y: 90.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'bog-south-camp', pos: { x: 52.0, y: 136.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    {
      id: 'bog-named-rare',
      pos: { x: 20.0, y: 130.0 },
      radius: 4.0,
      count: 6,
      difficultyTier: 3,
      respawnSeconds: 45,
      namedRare: { name: 'Broodmother Vex', archetype: 'skitter' },
    },

    // Sunken Causeway
    { id: 'cause-nw-camp', pos: { x: 82.0, y: 160.0 }, radius: 4.0, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'cause-ne-camp', pos: { x: 148.0, y: 162.0 }, radius: 4.0, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'cause-sw-camp', pos: { x: 73.0, y: 198.0 }, radius: 4.0, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'cause-se-camp', pos: { x: 159.0, y: 198.0 }, radius: 4.0, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    {
      id: 'cause-world-miniboss',
      pos: { x: 116.0, y: 184.0 },
      radius: 4.5,
      count: 5,
      difficultyTier: 4,
      respawnSeconds: 50,
      namedRare: { name: 'Kaelgor, Runestone Colossus', archetype: 'golem' },
    },

    // Cragspire Pass
    { id: 'crag-south-camp', pos: { x: 106.0, y: 60.0 }, radius: 3.8, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'crag-west-ridge', pos: { x: 84.0, y: 46.0 }, radius: 4.2, count: 6, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'crag-bridge-guard', pos: { x: 110.0, y: 44.0 }, radius: 3.8, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'crag-summit-guard', pos: { x: 110.0, y: 24.0 }, radius: 4.0, count: 6, difficultyTier: 4, respawnSeconds: 30 },
    {
      id: 'crag-named-rare',
      pos: { x: 136.0, y: 42.0 },
      radius: 4.2,
      count: 5,
      difficultyTier: 4,
      respawnSeconds: 50,
      namedRare: { name: 'Varkor, Cragbreaker', archetype: 'brute' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 128.0, y: 81.5 }, tier: 'ornate' }, // Hidden Brook Alcove secret!
    { pos: { x: 139.0, y: 134.0 }, tier: 'ornate' }, // Hidden Woodland Grove secret!
    { pos: { x: 144.0, y: 80.0 }, tier: 'standard' },
    { pos: { x: 187.0, y: 134.0 }, tier: 'ornate' },
    { pos: { x: 207.0, y: 80.0 }, tier: 'standard' },
    { pos: { x: 224.0, y: 91.5 }, tier: 'standard' },
    { pos: { x: 240.0, y: 133.0 }, tier: 'ornate' },
    { pos: { x: 49.0, y: 80.0 }, tier: 'standard' },
    { pos: { x: 16.0, y: 133.0 }, tier: 'ornate' },
    { pos: { x: 69.0, y: 201.0 }, tier: 'ornate' },
    { pos: { x: 163.0, y: 201.0 }, tier: 'ornate' },
    { pos: { x: 79.0, y: 49.0 }, tier: 'ornate' },
    { pos: { x: 141.0, y: 41.0 }, tier: 'ornate' },
  ];

  const shrines: Array<{ kind: ShrineKind; pos: Vec2 }> = [
    { kind: 'haste', pos: { x: 152.0, y: 102.0 } },
    { kind: 'frenzy', pos: { x: 176.0, y: 92.0 } },
    { kind: 'aegis', pos: { x: 214.0, y: 102.0 } },
    { kind: 'greed', pos: { x: 224.0, y: 122.0 } },
    { kind: 'haste', pos: { x: 42.0, y: 102.0 } },
    { kind: 'aegis', pos: { x: 24.0, y: 84.0 } },
    { kind: 'frenzy', pos: { x: 86.0, y: 164.0 } },
    { kind: 'greed', pos: { x: 116.0, y: 196.0 } },
    { kind: 'haste', pos: { x: 88.0, y: 42.0 } },
    { kind: 'frenzy', pos: { x: 132.0, y: 38.0 } },
  ];

  const obelisks: Array<{ pos: Vec2 }> = [
    { pos: { x: 172.0, y: 124.0 } },
    { pos: { x: 226.0, y: 92.0 } },
    { pos: { x: 38.0, y: 116.0 } },
    { pos: { x: 76.0, y: 192.0 } },
    { pos: { x: 156.0, y: 192.0 } },
    { pos: { x: 124.0, y: 44.0 } },
  ];

  const resourceNodes: ResourceNodeDef[] = [
    // Fishing spots along Havenbrook's brook & Mistfen Bog boardwalks
    { kind: 'fishing', name: 'Brook Fishing Spot', pos: { x: 124.0, y: 96.0 } },
    { kind: 'fishing', name: 'Brook Fishing Spot', pos: { x: 124.0, y: 114.0 } },
    { kind: 'fishing', name: 'Brook Fishing Spot', pos: { x: 124.5, y: 123.0 } },
    { kind: 'fishing', name: 'Mistfen Eel Pool', pos: { x: 56.0, y: 104.0 } },
    { kind: 'fishing', name: 'Mistfen Eel Pool', pos: { x: 44.0, y: 118.0 } },
    // Herb patches in Whispering Woods & Mistfen Bog
    { kind: 'foraging', name: 'Sunleaf Herb Patch', pos: { x: 144.0, y: 111.0 } },
    { kind: 'foraging', name: 'Sunleaf Herb Patch', pos: { x: 158.0, y: 91.0 } },
    { kind: 'foraging', name: 'Sunleaf Herb Patch', pos: { x: 170.0, y: 117.0 } },
    { kind: 'foraging', name: 'Glow-Moss Patch', pos: { x: 35.0, y: 108.0 } },
    { kind: 'foraging', name: 'Glow-Moss Patch', pos: { x: 52.0, y: 130.0 } },
    // Ore veins in Cragspire Pass, Old Millwatch & Sunken Causeway
    { kind: 'mining', name: 'Iron Ore Vein', pos: { x: 94.0, y: 54.0 } },
    { kind: 'mining', name: 'Obsidian Ore Vein', pos: { x: 124.0, y: 46.0 } },
    { kind: 'mining', name: 'Iron Ore Vein', pos: { x: 212.0, y: 118.0 } },
    { kind: 'mining', name: 'Runite Ore Vein', pos: { x: 142.0, y: 166.0 } },
  ];

  const inspectables: InspectableDef[] = [
    {
      id: 'havenbrook-notice-board',
      kind: 'notice_board',
      title: 'Havenbrook Notice Board',
      pos: { x: 109.5, y: 102.5 },
      lines: ['Local bounties and frontier rumors pinned by the village watch.'],
    },
    {
      id: 'sign-havenbrook-east',
      kind: 'signpost',
      title: 'East Bridge Signpost',
      pos: { x: 131.5, y: 103.5 },
      lines: [
        '→ EAST: Whispering Woods & Old Millwatch',
        '↑ OFF-ROAD NORTH: Shattered Barrow (Side Dungeon)',
        '— "Stay on the cobbles after dusk."',
      ],
    },
    {
      id: 'sign-havenbrook-west',
      kind: 'signpost',
      title: 'West Road Signpost',
      pos: { x: 80.0, y: 104.5 },
      lines: [
        '← WEST: Mistfen Bog (Keep to the timber boardwalks!)',
        '↓ SOUTH FROM BOG: Sunken Causeway',
      ],
    },
    {
      id: 'sign-havenbrook-north',
      kind: 'signpost',
      title: 'North Trail Signpost',
      pos: { x: 103.5, y: 78.0 },
      lines: [
        '↑ NORTH: Cragspire Pass (Tier III–IV Highlands)',
        'Beware heavy rockfalls and Varkor, Cragbreaker on the eastern ridge.',
      ],
    },
    {
      id: 'lore-inn-chronicle',
      kind: 'bookshelf_lore',
      title: 'Chronicles of Millward',
      pos: { x: 93.5, y: 92.8 },
      lines: [
        'An old leatherbound ledger tucked on the inn shelf:',
        '"Before the Ashfall, Millward’s waterwheels ground grain for all three frontier keeps. Rumor says a hidden cache still rests north along the brook behind the pines."',
      ],
    },
    {
      id: 'lore-apothecary-notes',
      kind: 'bookshelf_lore',
      title: "Maren's Herbal Compendium",
      pos: { x: 118.5, y: 92.8 },
      lines: [
        'Hand-pressed leaves and tidy ink notes:',
        '"Sunleaf brews a brisk field tonic. Glow-Moss grows thick in Mistfen Bog—both in wild patches and clinging to the shells of bog creatures."',
      ],
    },
    {
      id: 'lore-causeway-monument',
      kind: 'statue',
      title: 'Weathered Runestone Plaque',
      pos: { x: 116.0, y: 173.5 },
      lines: [
        'Deeply carved runes glow faintly above the flooded plaza:',
        '"Here stands Kaelgor, Warden of the Causeway. Only those who shatter stone and shadow may claim the sunken relics."',
      ],
    },
  ];

  const props: MapProp[] = [
    // Havenbrook settlement props
    { x: 106.0, y: 106.0, kind: 'campfire', variant: 0 },
    { x: 106.0, y: 90.0, kind: 'monolith', variant: 0 },
    { x: 120.0, y: 118.0, kind: 'cottage', variant: 0 },
    { x: 97.0, y: 106.0, kind: 'stall', variant: 0 },
    { x: 115.0, y: 106.0, kind: 'stall', variant: 1 },
    { x: 122.0, y: 103.0, kind: 'brazier', variant: 0 },
    { x: 122.0, y: 109.0, kind: 'brazier', variant: 1 },
    { x: 130.0, y: 103.0, kind: 'brazier', variant: 2 },
    { x: 130.0, y: 109.0, kind: 'brazier', variant: 0 },

    // Walkable Building Interiors: Hearth & Hound Inn
    { x: 91.0, y: 94.0, kind: 'rug', variant: 0 },
    { x: 89.0, y: 92.0, kind: 'campfire', variant: 0 },
    { x: 93.5, y: 92.0, kind: 'bookshelf', variant: 0 },
    { x: 89.0, y: 95.0, kind: 'table', variant: 0 },
    { x: 93.5, y: 95.0, kind: 'table', variant: 1 },

    // Apothecary Interior
    { x: 120.5, y: 94.0, kind: 'rug', variant: 1 },
    { x: 118.5, y: 92.0, kind: 'bookshelf', variant: 0 },
    { x: 122.5, y: 92.0, kind: 'table', variant: 0 },
    { x: 118.5, y: 95.5, kind: 'crate', variant: 0 },

    // Havenbrook Hall Interior
    { x: 91.0, y: 118.0, kind: 'rug', variant: 0 },
    { x: 89.0, y: 119.5, kind: 'bookshelf', variant: 0 },
    { x: 93.5, y: 119.5, kind: 'bookshelf', variant: 1 },
    { x: 89.0, y: 116.5, kind: 'crate', variant: 0 },
    { x: 93.5, y: 116.5, kind: 'table', variant: 0 },

    // Millwatch Watchtower Interior
    { x: 220.0, y: 91.5, kind: 'table', variant: 0 },
    { x: 220.0, y: 94.0, kind: 'crate', variant: 0 },
    { x: 224.0, y: 94.0, kind: 'crate', variant: 1 },

    // Old Sybil's Bog Hut Interior
    { x: 45.5, y: 78.5, kind: 'rug', variant: 1 },
    { x: 43.5, y: 77.0, kind: 'campfire', variant: 0 },
    { x: 47.5, y: 77.0, kind: 'table', variant: 0 },
    { x: 47.5, y: 79.5, kind: 'crate', variant: 0 },

    // Frontier campfires, braziers, monoliths
    { x: 145.0, y: 100.0, kind: 'campfire', variant: 0 },
    { x: 161.0, y: 79.0, kind: 'brazier', variant: 0 },
    { x: 167.0, y: 79.0, kind: 'brazier', variant: 1 },
    { x: 201.0, y: 100.0, kind: 'campfire', variant: 0 },
    { x: 235.0, y: 82.0, kind: 'brazier', variant: 0 },
    { x: 241.0, y: 82.0, kind: 'brazier', variant: 1 },
    { x: 42.0, y: 99.0, kind: 'monolith', variant: 0 },
    { x: 116.0, y: 173.0, kind: 'monolith', variant: 0 },
    { x: 110.0, y: 184.0, kind: 'brazier', variant: 0 },
    { x: 122.0, y: 184.0, kind: 'brazier', variant: 1 },
    { x: 106.0, y: 19.0, kind: 'brazier', variant: 0 },
    { x: 114.0, y: 19.0, kind: 'brazier', variant: 1 },
    { x: 134.0, y: 36.0, kind: 'campfire', variant: 0 },
  ];

  // Remaining decorative cottage blocker
  const cottageSpots = [{ x: 120, y: 118 }];
  for (const cs of cottageSpots) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (tiles[cs.y + dy]?.[cs.x + dx] === 'floor') {
          tiles[cs.y + dy][cs.x + dx] = 'blocker';
        }
      }
    }
  }

  const avoidPoints: Vec2[] = [
    { x: 106, y: 106 },
    ...cottageSpots,
    ...stations.map((s) => s.pos),
    ...npcs.map((n) => n.pos),
    ...dungeonEntrances.map((d) => d.pos),
    ...CONTINUOUS_WAYPOINTS.map((w) => w.pos),
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...shrines.map((s) => s.pos),
    ...obelisks.map((o) => o.pos),
  ];

  // Scatter biome-matched trees + ground clutter across the continuous frontier
  for (let y = 4; y < height - 4; y += 3) {
    for (let x = 4; x < width - 4; x += 3) {
      if (tiles[y][x] !== 'floor') continue;
      let nearEdge = false;
      for (let dy = -3; dy <= 3 && !nearEdge; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const t = tiles[y + dy]?.[x + dx];
          if (t === 'void' || t === 'wall') {
            nearEdge = true;
            break;
          }
        }
      }
      const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      if (!nearEdge && hash % 21 !== 0) continue;
      if (nearEdge && hash % 3 === 0) continue;

      if (
        tiles[y][x - 1] === 'path' ||
        tiles[y][x + 1] === 'path' ||
        tiles[y - 1]?.[x] === 'path' ||
        tiles[y + 1]?.[x] === 'path'
      ) {
        continue;
      }

      const px = x + 0.5;
      const py = y + 0.5;
      let blocked = false;
      for (const ap of avoidPoints) {
        if (Math.abs(px - ap.x) < 5 && Math.abs(py - ap.y) < 5) {
          if (Math.hypot(px - ap.x, py - ap.y) < 4.5) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;

      const b = tileBiomes[y][x];
      props.push({
        x: px,
        y: py,
        kind: b === 'meadow' ? 'tree_pine' : 'tree_dead',
        variant: hash % 3,
        scale: 0.85 + (hash % 40) / 100,
      });
    }
  }

  for (let y = 4; y < height - 4; y += 2) {
    for (let x = 4; x < width - 4; x += 2) {
      const t = tiles[y][x];
      if (t !== 'floor' && t !== 'path') continue;
      const hash = ((x * 2654435761) ^ (y * 2246822519)) >>> 0;
      const roll = hash % 100;
      if (t === 'path' && roll > 4) continue;
      if (t === 'floor' && roll > 12) continue;

      const b = tileBiomes[y][x];
      let kind: MapProp['kind'];
      if (b === 'meadow') kind = roll < 8 ? 'moss' : 'rubble';
      else if (b === 'marsh') kind = roll < 6 ? 'moss' : roll < 10 ? 'crystal' : 'bones';
      else if (b === 'highlands') kind = roll < 6 ? 'cracks' : roll < 10 ? 'rubble' : 'bones';
      else kind = roll < 4 ? 'rubble' : roll < 8 ? 'cracks' : roll < 10 ? 'moss' : 'bones';

      props.push({
        x: x + 0.5,
        y: y + 0.5,
        kind,
        variant: (hash >>> 8) % 3,
        scale: 0.85 + ((hash >>> 16) % 35) / 100,
      });
    }
  }

  const initialRegion = findRegionAtPos(startPos);

  return {
    id: 'overworld-continuous-frontier',
    name: initialRegion.name,
    mode: 'overworld',
    overworldZoneId: initialRegion.id,
    biomeId: initialRegion.biomeId,
    tileBiomes,
    worldRegions: CONTINUOUS_REGIONS,
    buildings,
    regionId: `biome-${initialRegion.biomeId}`,
    regionName: initialRegion.regionName,
    regionIndex: initialRegion.regionIndex,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 1,
    width,
    height,
    tiles,
    noise,
    elevation: buildElevationGrid(tiles, noise),
    props,
    stations,
    npcs,
    zoneExits: [],
    dungeonEntrances,
    overworldCamps,
    overworldCaches,
    shrines,
    obelisks,
    waypoints: CONTINUOUS_WAYPOINTS,
    resourceNodes,
    inspectables,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 106, y: 106 },
    sectors: [],
  };
}

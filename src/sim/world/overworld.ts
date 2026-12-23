import { EMPTY_MAP_MOD_SUMMARY } from '../data/mapMods';
import type {
  DungeonEntrance,
  MapProp,
  OverworldBiomeId,
  OverworldCacheDef,
  OverworldCampDef,
  OverworldZoneId,
  SanctuaryStation,
  TileKind,
  Vec2,
  WorldMap,
  WorldNpc,
  ZoneExit,
} from '../types';

export interface OverworldZoneDefinition {
  id: OverworldZoneId;
  name: string;
  regionName: string;
  biomeId: OverworldBiomeId;
  tierLabel: string;
  isSettlement?: boolean;
  sideDungeonName?: string;
  neighbors: OverworldZoneId[];
  regionIndex: number;
  /** Logical world-map grid coordinate for World Map UI */
  gridCoord: { gx: number; gy: number };
  defaultSpawn: Vec2;
  buildMap: () => WorldMap;
}

const OW_SIZE = 56;

function makeBaseGrid(width: number, height: number): {
  tiles: TileKind[][];
  noise: number[][];
} {
  const tiles: TileKind[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, (): TileKind => 'void'),
  );
  const noise: number[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const v = Math.sin(x * 0.37 + 0.9) * Math.cos(y * 0.41 + 0.5);
      return 0.5 + v * 0.28;
    }),
  );
  return { tiles, noise };
}

function carveOrganicClearing(
  tiles: TileKind[][],
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  kind: TileKind = 'floor',
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      const angle = Math.atan2(dy, dx);
      const wobble = Math.sin(angle * 5 + cx * 0.3) * 0.08;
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
  radius = 1.6,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const steps = Math.max(30, Math.ceil(Math.hypot(bx - ax, by - ay) * 3));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = ax + (bx - ax) * t;
    const py = ay + (by - ay) * t;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (Math.hypot(x + 0.5 - px, y + 0.5 - py) <= radius) {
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
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const n = tiles[y + dy]?.[x + dx];
          if (n === 'floor' || n === 'path' || n === 'start') {
            touchesWalkable = true;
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

function openEdgeThreshold(
  tiles: TileKind[][],
  dir: 'north' | 'south' | 'east' | 'west',
  center: number,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  if (dir === 'west') {
    for (let y = center - 2; y <= center + 2; y++) {
      tiles[y][1] = 'path';
      tiles[y][2] = 'path';
      tiles[y][3] = 'path';
    }
  } else if (dir === 'east') {
    for (let y = center - 2; y <= center + 2; y++) {
      tiles[y][w - 2] = 'path';
      tiles[y][w - 3] = 'path';
      tiles[y][w - 4] = 'path';
    }
  } else if (dir === 'north') {
    for (let x = center - 2; x <= center + 2; x++) {
      tiles[1][x] = 'path';
      tiles[2][x] = 'path';
      tiles[3][x] = 'path';
    }
  } else {
    for (let x = center - 2; x <= center + 2; x++) {
      tiles[h - 2][x] = 'path';
      tiles[h - 3][x] = 'path';
      tiles[h - 4][x] = 'path';
    }
  }
}

/** Scatter faceted trees along outer grass edges so outdoor zones feel like open woodland */
function scatterWoodlandTrees(
  tiles: TileKind[][],
  props: MapProp[],
  kind: 'tree_pine' | 'tree_dead',
  avoidPoints: Vec2[],
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  for (let y = 2; y < h - 2; y += 2) {
    for (let x = 2; x < w - 2; x += 2) {
      if (tiles[y][x] !== 'floor') continue;
      let nearEdge = false;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const t = tiles[y + dy]?.[x + dx];
          if (t === 'void' || t === 'wall') nearEdge = true;
        }
      }
      const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      if (!nearEdge && hash % 21 !== 0) continue;
      if (nearEdge && hash % 3 === 0) continue;

      const px = x + 0.5;
      const py = y + 0.5;
      let blocked = false;
      for (const ap of avoidPoints) {
        if (Math.hypot(px - ap.x, py - ap.y) < 3.8) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      if (
        tiles[y][x - 1] === 'path' ||
        tiles[y][x + 1] === 'path' ||
        tiles[y - 1]?.[x] === 'path' ||
        tiles[y + 1]?.[x] === 'path'
      ) {
        continue;
      }

      props.push({
        x: px,
        y: py,
        kind,
        variant: hash % 3,
        scale: 0.85 + ((hash % 40) / 100),
      });
    }
  }
}

/* ============================================================================
 * 1. HAVENBROOK (0, 0) — Crossroads Village Settlement (56x56, Meadow)
 * ============================================================================ */
function buildHavenbrook(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  carveOrganicClearing(tiles, 28, 28, 24, 23, 'floor');

  // Blue brook flowing north-south along the eastern outskirts
  for (let y = 5; y < OW_SIZE - 5; y++) {
    const wave = Math.round(Math.sin(y * 0.22) * 1.4);
    for (let dx = -1; dx <= 1; dx++) {
      const bx = 42 + wave + dx;
      if (bx > 3 && bx < OW_SIZE - 3 && tiles[y][bx] === 'floor') {
        tiles[y][bx] = 'hazard';
      }
    }
  }

  // Central paved town square
  for (let y = 22; y <= 34; y++) {
    for (let x = 22; x <= 34; x++) {
      if (Math.hypot(x + 0.5 - 28, y + 0.5 - 28) <= 6.8) {
        tiles[y][x] = 'path';
      }
    }
  }

  // Three open crossroads: East (bridge), West, and North
  paintRoad(tiles, 28, 28, 53.5, 28, 1.75);
  paintRoad(tiles, 28, 28, 2.5, 28, 1.7);
  paintRoad(tiles, 28, 28, 28, 2.5, 1.7);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'east', 28);
  openEdgeThreshold(tiles, 'west', 28);
  openEdgeThreshold(tiles, 'north', 28);

  const startTile: Vec2 = { x: 28, y: 30 };
  tiles[startTile.y][startTile.x] = 'start';

  const stations: SanctuaryStation[] = [
    {
      id: 'stash',
      name: 'Global Stash',
      subtitle: 'Shared Equipment Vault',
      pos: { x: 24.5, y: 25.5 },
      color: 0xeab308,
    },
    {
      id: 'forge',
      name: 'Village Forge',
      subtitle: 'Gear · Crafting · Salvage',
      pos: { x: 24.5, y: 31.5 },
      color: 0xf59e0b,
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-bram-stash',
      name: 'Bram',
      title: 'Stash Keeper',
      pos: { x: 26.2, y: 24.5 },
      role: 'stash',
      accentColor: 0xeab308,
      robeColor: '#4f3a24',
      dialogue: [
        'Welcome to Havenbrook! Anything you store in our ironbound vault is shared across every adventurer you play.',
        'Currencies and Waystones stay in your personal pouch—the Global Stash is reserved for arms and armor.',
      ],
    },
    {
      id: 'npc-maren-healer',
      name: 'Sister Maren',
      title: 'Apothecary',
      pos: { x: 31.5, y: 25.0 },
      role: 'healer',
      accentColor: 0x34d399,
      robeColor: '#1f5446',
      dialogue: [
        'The frontier roads have grown restless since the Ashfall. Rest a moment by the town hearth.',
        'Speak the word and I will mend your wounds before you head back into the wilds.',
      ],
    },
    {
      id: 'npc-rowan-havenbrook',
      name: 'Rowan',
      title: 'Frontier Scout',
      pos: { x: 32.0, y: 30.8 },
      role: 'lore',
      accentColor: 0x60a5fa,
      robeColor: '#243c5e',
      dialogue: [
        'East across the bridge lies Whispering Woods and the Shattered Barrow. West leads into Mistfen Bog, and the north road climbs into Cragspire Pass.',
        'Both Whispering Woods and Mistfen Bog wind south toward the Sunken Causeway—watch out for the Runestone Colossus down there.',
      ],
    },
    {
      id: 'npc-vael-sanctuary',
      name: 'Vael',
      title: 'Rift Attendant',
      pos: { x: 28.0, y: 22.8 },
      role: 'sanctuary',
      accentColor: 0xa78bfa,
      robeColor: '#3b2459',
      dialogue: [
        'Your personal Ashen Sanctuary is always a heartbeat away. Need the Waygate or your crafting altar?',
        'I can open a rift straight back to your Sanctuary—and keep a return portal anchored right here.',
      ],
    },
  ];

  const zoneExits: ZoneExit[] = [
    {
      id: 'havenbrook-to-ashwood',
      direction: 'east',
      label: 'Whispering Woods →',
      triggerMin: { x: 52.0, y: 25.5 },
      triggerMax: { x: 55.2, y: 30.5 },
      markerPos: { x: 52.8, y: 28.0 },
      target: { kind: 'overworld', zoneId: 'ashwood_road', spawnPos: { x: 5.0, y: 28.0 } },
    },
    {
      id: 'havenbrook-to-mistfen',
      direction: 'west',
      label: '← Mistfen Bog',
      triggerMin: { x: 0.5, y: 25.5 },
      triggerMax: { x: 3.5, y: 30.5 },
      markerPos: { x: 2.8, y: 28.0 },
      target: { kind: 'overworld', zoneId: 'mistfen_bog', spawnPos: { x: 50.5, y: 28.0 } },
    },
    {
      id: 'havenbrook-to-cragspire',
      direction: 'north',
      label: '↑ Cragspire Pass',
      triggerMin: { x: 25.5, y: 0.5 },
      triggerMax: { x: 30.5, y: 3.5 },
      markerPos: { x: 28.0, y: 2.8 },
      target: { kind: 'overworld', zoneId: 'cragspire_pass', spawnPos: { x: 28.0, y: 50.5 } },
    },
  ];

  const props: MapProp[] = [
    { x: 28.0, y: 28.0, kind: 'campfire', variant: 0 },
    { x: 28.0, y: 19.5, kind: 'monolith', variant: 0 },
    { x: 19.5, y: 22.0, kind: 'cottage', variant: 0 },
    { x: 35.5, y: 21.5, kind: 'cottage', variant: 1 },
    { x: 19.5, y: 35.0, kind: 'cottage', variant: 2 },
    { x: 35.5, y: 35.5, kind: 'cottage', variant: 0 },
    { x: 22.0, y: 28.0, kind: 'stall', variant: 0 },
    { x: 34.0, y: 28.0, kind: 'stall', variant: 1 },
    { x: 39.5, y: 25.5, kind: 'brazier', variant: 0 },
    { x: 39.5, y: 30.5, kind: 'brazier', variant: 1 },
    { x: 45.5, y: 25.5, kind: 'brazier', variant: 2 },
    { x: 45.5, y: 30.5, kind: 'brazier', variant: 0 },
  ];

  const cottageSpots = [
    { x: 19, y: 22 },
    { x: 35, y: 21 },
    { x: 19, y: 35 },
    { x: 35, y: 35 },
  ];
  for (const cs of cottageSpots) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (tiles[cs.y + dy]?.[cs.x + dx] === 'floor') {
          tiles[cs.y + dy][cs.x + dx] = 'blocker';
        }
      }
    }
  }

  scatterWoodlandTrees(tiles, props, 'tree_pine', [
    { x: 28, y: 28 },
    ...cottageSpots,
    ...stations.map((s) => s.pos),
    ...npcs.map((n) => n.pos),
    ...zoneExits.map((z) => z.markerPos),
  ]);

  return {
    id: 'overworld-havenbrook',
    name: 'Havenbrook',
    mode: 'overworld',
    overworldZoneId: 'havenbrook',
    biomeId: 'meadow',
    regionId: 'biome-meadow',
    regionName: 'Settlement · Crossroads Village (0, 0)',
    regionIndex: 0,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 1,
    width: OW_SIZE,
    height: OW_SIZE,
    tiles,
    noise,
    props,
    stations,
    npcs,
    zoneExits,
    dungeonEntrances: [],
    overworldCamps: [],
    overworldCaches: [],
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 52, y: 28 },
    sectors: [],
  };
}

/* ============================================================================
 * 2. WHISPERING WOODS (1, 0) — Tier 1 Meadow / Woodland (56x56)
 * ============================================================================ */
function buildAshwoodRoad(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  carveOrganicClearing(tiles, 28, 28, 24, 22, 'floor');
  carveOrganicClearing(tiles, 28, 10, 9, 7, 'floor');  // Northern Barrow glade
  carveOrganicClearing(tiles, 26, 44, 10, 8, 'floor'); // Southern causeway trailhead
  carveOrganicClearing(tiles, 14, 14, 7, 6, 'floor');  // NW hidden cache clearing
  carveOrganicClearing(tiles, 42, 42, 7, 6, 'floor');  // SE Timberstalker den

  // Winding forest stream with bridge
  for (let y = 14; y < 44; y++) {
    const wx = 36 + Math.round(Math.sin(y * 0.2) * 1.6);
    for (let dx = -1; dx <= 0; dx++) {
      if (tiles[y]?.[wx + dx] === 'floor') tiles[y][wx + dx] = 'hazard';
    }
  }

  paintRoad(tiles, 2.5, 28, 53.5, 28, 1.7);  // West <-> East King's Road
  paintRoad(tiles, 28, 28, 28, 10.5, 1.45);  // North branch to Shattered Barrow
  paintRoad(tiles, 26, 28, 26, 53.5, 1.55);  // South branch to Sunken Causeway

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'west', 28);
  openEdgeThreshold(tiles, 'east', 28);
  openEdgeThreshold(tiles, 'south', 26);

  const startTile: Vec2 = { x: 5, y: 28 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'ashwood-to-havenbrook',
      direction: 'west',
      label: '← Havenbrook',
      triggerMin: { x: 0.5, y: 25.5 },
      triggerMax: { x: 3.5, y: 30.5 },
      markerPos: { x: 2.8, y: 28.0 },
      target: { kind: 'overworld', zoneId: 'havenbrook', spawnPos: { x: 49.5, y: 28.0 } },
    },
    {
      id: 'ashwood-to-watchpost',
      direction: 'east',
      label: 'Old Millwatch →',
      triggerMin: { x: 52.0, y: 25.5 },
      triggerMax: { x: 55.2, y: 30.5 },
      markerPos: { x: 52.8, y: 28.0 },
      target: { kind: 'overworld', zoneId: 'ruined_watchpost', spawnPos: { x: 5.0, y: 28.0 } },
    },
    {
      id: 'ashwood-to-causeway',
      direction: 'south',
      label: '↓ Sunken Causeway',
      triggerMin: { x: 23.5, y: 52.0 },
      triggerMax: { x: 28.5, y: 55.2 },
      markerPos: { x: 26.0, y: 52.8 },
      target: { kind: 'overworld', zoneId: 'sunken_causeway', spawnPos: { x: 38.0, y: 5.5 } },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'shattered-barrow',
      name: 'Shattered Barrow',
      subtitle: '1-Floor Side Dungeon · Tier I',
      pos: { x: 28.0, y: 9.5 },
      color: 0x8b5cf6,
      launch: { kind: 'side_dungeon', difficultyTier: 1, regionIndex: 0, name: 'Shattered Barrow' },
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-rowan-woods',
      name: 'Kaelen',
      title: 'Woodland Tracker',
      pos: { x: 11.5, y: 25.5 },
      role: 'healer',
      accentColor: 0x34d399,
      robeColor: '#1f5c43',
      dialogue: [
        'Keep your blade sharp in Whispering Woods. Packs of Cinder Hounds have moved into the southern glades.',
        'If you spot Grimfang the Timberstalker in the southeast clearing, he guards an ornate supply cache.',
      ],
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    { id: 'woods-nw-camp', pos: { x: 15.5, y: 15.5 }, radius: 3.0, count: 4, difficultyTier: 1, respawnSeconds: 26 },
    { id: 'woods-ne-camp', pos: { x: 43.0, y: 16.5 }, radius: 3.2, count: 5, difficultyTier: 1, respawnSeconds: 26 },
    { id: 'woods-sw-camp', pos: { x: 15.5, y: 39.5 }, radius: 3.0, count: 5, difficultyTier: 1, respawnSeconds: 26 },
    { id: 'woods-barrow-guard', pos: { x: 28.0, y: 16.0 }, radius: 2.8, count: 4, difficultyTier: 1, respawnSeconds: 28 },
    {
      id: 'woods-named-rare',
      pos: { x: 42.5, y: 41.5 },
      radius: 3.2,
      count: 4,
      difficultyTier: 2,
      respawnSeconds: 45,
      namedRare: { name: 'Grimfang, Timberstalker', archetype: 'hound' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 13.5, y: 13.5 }, tier: 'standard' },
    { pos: { x: 44.5, y: 42.5 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 11.5, y: 24.0, kind: 'campfire', variant: 0 },
    { x: 26.0, y: 11.5, kind: 'brazier', variant: 0 },
    { x: 30.0, y: 11.5, kind: 'brazier', variant: 1 },
    { x: 34.0, y: 26.0, kind: 'brazier', variant: 0 },
    { x: 38.0, y: 30.0, kind: 'brazier', variant: 1 },
    { x: 21.0, y: 35.0, kind: 'monolith', variant: 0 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_pine', [
    { x: 28, y: 9.5 },
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
    ...npcs.map((n) => n.pos),
  ]);

  return {
    id: 'overworld-ashwood_road',
    name: 'Whispering Woods',
    mode: 'overworld',
    overworldZoneId: 'ashwood_road',
    biomeId: 'meadow',
    regionId: 'biome-meadow',
    regionName: 'Overworld · Frontier Woods (1, 0)',
    regionIndex: 0,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 1,
    width: OW_SIZE,
    height: OW_SIZE,
    tiles,
    noise,
    props,
    stations: [],
    npcs,
    zoneExits,
    dungeonEntrances,
    overworldCamps,
    overworldCaches,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 52, y: 28 },
    sectors: [],
  };
}

/* ============================================================================
 * 3. OLD MILLWATCH (2, 0) — Tier 2 Sunken Ruins Keep (56x56)
 * ============================================================================ */
function buildRuinedWatchpost(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  carveOrganicClearing(tiles, 28, 28, 23.5, 22, 'floor');
  carveOrganicClearing(tiles, 42, 13, 8.5, 7, 'floor'); // NE Millwatch Cellar courtyard
  carveOrganicClearing(tiles, 40, 42, 8.5, 7, 'floor'); // SE Garrison Commander keep

  paintRoad(tiles, 2.5, 28, 38, 28, 1.7);
  paintRoad(tiles, 34, 28, 42, 13.5, 1.5);
  paintRoad(tiles, 34, 28, 40, 41.5, 1.5);
  paintRoad(tiles, 18, 28, 18, 14, 1.35);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'west', 28);

  const pillars: Array<[number, number]> = [
    [22, 22], [22, 34], [32, 22], [32, 34], [39, 12], [45, 12], [37, 40], [43, 40],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py]?.[px] === 'floor') tiles[py][px] = 'pillar';
  }

  const startTile: Vec2 = { x: 5, y: 28 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'watchpost-to-ashwood',
      direction: 'west',
      label: '← Whispering Woods',
      triggerMin: { x: 0.5, y: 25.5 },
      triggerMax: { x: 3.5, y: 30.5 },
      markerPos: { x: 2.8, y: 28.0 },
      target: { kind: 'overworld', zoneId: 'ashwood_road', spawnPos: { x: 50.0, y: 28.0 } },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'millwatch-cellar',
      name: 'Millwatch Cellar',
      subtitle: '1-Floor Side Dungeon · Tier II',
      pos: { x: 42.5, y: 12.0 },
      color: 0x38bdf8,
      launch: { kind: 'side_dungeon', difficultyTier: 2, regionIndex: 1, name: 'Millwatch Cellar' },
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-alden-ranger',
      name: 'Alden',
      title: 'Wounded Watchman',
      pos: { x: 10.5, y: 25.5 },
      role: 'lore',
      accentColor: 0xf59e0b,
      robeColor: '#4f3822',
      dialogue: [
        'Old Millwatch fell three winters back. Now Captain Morrik and his ironclad garrison hold the southern courtyard.',
        'The cellar beneath the northeastern tower still holds intact supply vaults if you can break through.',
      ],
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    { id: 'mill-nw-camp', pos: { x: 18.0, y: 15.0 }, radius: 3.0, count: 5, difficultyTier: 2, respawnSeconds: 26 },
    { id: 'mill-sw-camp', pos: { x: 16.5, y: 40.5 }, radius: 3.2, count: 5, difficultyTier: 2, respawnSeconds: 26 },
    { id: 'mill-mid-patrol', pos: { x: 28.0, y: 28.0 }, radius: 3.2, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'mill-cellar-guard', pos: { x: 39.5, y: 18.5 }, radius: 2.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    {
      id: 'mill-named-rare',
      pos: { x: 40.0, y: 41.5 },
      radius: 3.0,
      count: 4,
      difficultyTier: 3,
      respawnSeconds: 45,
      namedRare: { name: 'Captain Morrik, Ironclad', archetype: 'brute' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 17.5, y: 12.5 }, tier: 'standard' },
    { pos: { x: 42.5, y: 43.0 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 10.5, y: 24.0, kind: 'campfire', variant: 0 },
    { x: 28.0, y: 19.0, kind: 'cottage', variant: 1 },
    { x: 40.0, y: 14.0, kind: 'brazier', variant: 0 },
    { x: 44.5, y: 14.0, kind: 'brazier', variant: 1 },
    { x: 24.0, y: 38.0, kind: 'monolith', variant: 0 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_dead', [
    { x: 42.5, y: 12.0 },
    { x: 28.0, y: 19.0 },
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
    ...npcs.map((n) => n.pos),
  ]);

  return {
    id: 'overworld-ruined_watchpost',
    name: 'Old Millwatch',
    mode: 'overworld',
    overworldZoneId: 'ruined_watchpost',
    biomeId: 'ruins',
    regionId: 'biome-ruins',
    regionName: 'Overworld · Ruined Outpost (2, 0)',
    regionIndex: 1,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 2,
    width: OW_SIZE,
    height: OW_SIZE,
    tiles,
    noise,
    props,
    stations: [],
    npcs,
    zoneExits,
    dungeonEntrances,
    overworldCamps,
    overworldCaches,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 42, y: 12 },
    sectors: [],
  };
}

/* ============================================================================
 * 4. MISTFEN BOG (-1, 0) — Tier 2 Marsh Biome with Boardwalks (56x56)
 * ============================================================================ */
function buildMistfenBog(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  // Submerged marsh basin with dry peat islands
  carveOrganicClearing(tiles, 28, 28, 24.5, 23.5, 'hazard');
  carveOrganicClearing(tiles, 46, 28, 8.5, 8.5, 'floor');  // East entry dry land
  carveOrganicClearing(tiles, 28, 28, 10, 9.5, 'floor');   // Central fen island
  carveOrganicClearing(tiles, 14, 15, 8.5, 7.5, 'floor');  // NW Drowned Ossuary isle
  carveOrganicClearing(tiles, 14, 41, 8.5, 7.5, 'floor');  // SW Broodmother web-isle
  carveOrganicClearing(tiles, 30, 46, 8.5, 7.0, 'floor');  // South Causeway landing
  carveOrganicClearing(tiles, 32, 12, 7.5, 6.0, 'floor');  // North hermit islet

  // Weathered timber boardwalks bridging all marsh islands
  paintRoad(tiles, 53.5, 28, 28, 28, 1.7);
  paintRoad(tiles, 28, 28, 14.5, 15.5, 1.5);
  paintRoad(tiles, 28, 28, 14.5, 40.5, 1.5);
  paintRoad(tiles, 28, 28, 30.0, 53.5, 1.6);
  paintRoad(tiles, 28, 28, 32.0, 12.5, 1.4);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'east', 28);
  openEdgeThreshold(tiles, 'south', 30);

  const startTile: Vec2 = { x: 50, y: 28 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'mistfen-to-havenbrook',
      direction: 'east',
      label: 'Havenbrook →',
      triggerMin: { x: 52.0, y: 25.5 },
      triggerMax: { x: 55.2, y: 30.5 },
      markerPos: { x: 52.8, y: 28.0 },
      target: { kind: 'overworld', zoneId: 'havenbrook', spawnPos: { x: 5.5, y: 28.0 } },
    },
    {
      id: 'mistfen-to-causeway',
      direction: 'south',
      label: '↓ Sunken Causeway',
      triggerMin: { x: 27.5, y: 52.0 },
      triggerMax: { x: 32.5, y: 55.2 },
      markerPos: { x: 30.0, y: 52.8 },
      target: { kind: 'overworld', zoneId: 'sunken_causeway', spawnPos: { x: 18.0, y: 5.5 } },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'drowned-ossuary',
      name: 'Drowned Ossuary',
      subtitle: '1-Floor Side Dungeon · Tier II',
      pos: { x: 13.5, y: 14.0 },
      color: 0x2dd4bf,
      launch: { kind: 'side_dungeon', difficultyTier: 2, regionIndex: 1, name: 'Drowned Ossuary' },
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-sybil-hermit',
      name: 'Old Sybil',
      title: 'Bog Hermit',
      pos: { x: 32.0, y: 11.5 },
      role: 'healer',
      accentColor: 0x2dd4bf,
      robeColor: '#254a47',
      dialogue: [
        'Heh—few folk brave Mistfen Bog without losing a boot to the peat. Mind the Crypt Spiders on the southern boardwalk.',
        'Drink this fen-tonic; it will knit your bones right up before you challenge Broodmother Vex.',
      ],
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    { id: 'bog-center-camp', pos: { x: 27.5, y: 28.5 }, radius: 3.4, count: 5, difficultyTier: 2, respawnSeconds: 26 },
    { id: 'bog-ossuary-guard', pos: { x: 16.5, y: 17.5 }, radius: 2.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'bog-south-camp', pos: { x: 30.0, y: 44.5 }, radius: 3.0, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'bog-east-skitters', pos: { x: 43.0, y: 26.0 }, radius: 2.8, count: 4, difficultyTier: 2, respawnSeconds: 26 },
    {
      id: 'bog-named-rare',
      pos: { x: 14.0, y: 41.0 },
      radius: 3.2,
      count: 5,
      difficultyTier: 3,
      respawnSeconds: 45,
      namedRare: { name: 'Broodmother Vex', archetype: 'skitter' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 34.5, y: 11.0 }, tier: 'standard' },
    { pos: { x: 11.5, y: 42.5 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 31.0, y: 13.0, kind: 'campfire', variant: 0 },
    { x: 15.5, y: 15.5, kind: 'brazier', variant: 0 },
    { x: 28.0, y: 24.0, kind: 'monolith', variant: 0 },
    { x: 45.0, y: 25.0, kind: 'brazier', variant: 1 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_dead', [
    { x: 13.5, y: 14.0 },
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
    ...npcs.map((n) => n.pos),
  ]);

  return {
    id: 'overworld-mistfen_bog',
    name: 'Mistfen Bog',
    mode: 'overworld',
    overworldZoneId: 'mistfen_bog',
    biomeId: 'marsh',
    regionId: 'biome-marsh',
    regionName: 'Overworld · Mistfen Marsh (-1, 0)',
    regionIndex: 1,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 2,
    width: OW_SIZE,
    height: OW_SIZE,
    tiles,
    noise,
    props,
    stations: [],
    npcs,
    zoneExits,
    dungeonEntrances,
    overworldCamps,
    overworldCaches,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 13, y: 14 },
    sectors: [],
  };
}

/* ============================================================================
 * 5. SUNKEN CAUSEWAY (0, 1) — Tier 3 Flooded Ruins & World Mini-Boss (56x56)
 * ============================================================================ */
function buildSunkenCauseway(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  carveOrganicClearing(tiles, 28, 28, 24.5, 23.5, 'hazard');
  carveOrganicClearing(tiles, 18, 10, 8, 7, 'floor');   // NW landing from Mistfen Bog
  carveOrganicClearing(tiles, 38, 10, 8, 7, 'floor');   // NE landing from Whispering Woods
  carveOrganicClearing(tiles, 28, 30, 13.5, 11.5, 'floor'); // Grand Sunken Plaza (Colossus arena!)
  carveOrganicClearing(tiles, 12, 38, 7.5, 6.5, 'floor');   // SW Relic shrine
  carveOrganicClearing(tiles, 44, 38, 7.5, 6.5, 'floor');   // SE Cultist dais

  // Ancient flooded stone causeways linking all landings
  paintRoad(tiles, 18, 2.5, 18, 12, 1.65);
  paintRoad(tiles, 38, 2.5, 38, 12, 1.65);
  paintRoad(tiles, 18, 12, 28, 28, 1.6);
  paintRoad(tiles, 38, 12, 28, 28, 1.6);
  paintRoad(tiles, 28, 30, 12.5, 38, 1.5);
  paintRoad(tiles, 28, 30, 43.5, 38, 1.5);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'north', 18);
  openEdgeThreshold(tiles, 'north', 38);

  const pillars: Array<[number, number]> = [
    [22, 24], [34, 24], [22, 36], [34, 36],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py]?.[px] === 'floor') tiles[py][px] = 'pillar';
  }

  const startTile: Vec2 = { x: 38, y: 6 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'causeway-to-mistfen',
      direction: 'north',
      label: '↑ Mistfen Bog',
      triggerMin: { x: 15.5, y: 0.5 },
      triggerMax: { x: 20.5, y: 3.5 },
      markerPos: { x: 18.0, y: 2.8 },
      target: { kind: 'overworld', zoneId: 'mistfen_bog', spawnPos: { x: 30.0, y: 49.5 } },
    },
    {
      id: 'causeway-to-ashwood',
      direction: 'north',
      label: '↑ Whispering Woods',
      triggerMin: { x: 35.5, y: 0.5 },
      triggerMax: { x: 40.5, y: 3.5 },
      markerPos: { x: 38.0, y: 2.8 },
      target: { kind: 'overworld', zoneId: 'ashwood_road', spawnPos: { x: 26.0, y: 49.5 } },
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    { id: 'cause-nw-camp', pos: { x: 18.0, y: 12.5 }, radius: 2.8, count: 5, difficultyTier: 3, respawnSeconds: 28 },
    { id: 'cause-ne-camp', pos: { x: 38.0, y: 12.5 }, radius: 2.8, count: 5, difficultyTier: 3, respawnSeconds: 28 },
    { id: 'cause-sw-camp', pos: { x: 12.5, y: 38.0 }, radius: 2.8, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'cause-se-camp', pos: { x: 43.5, y: 38.0 }, radius: 2.8, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    {
      id: 'cause-world-miniboss',
      pos: { x: 28.0, y: 30.5 },
      radius: 3.4,
      count: 4,
      difficultyTier: 4,
      respawnSeconds: 50,
      namedRare: { name: 'Kaelgor, Runestone Colossus', archetype: 'golem' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 10.5, y: 39.5 }, tier: 'ornate' },
    { pos: { x: 45.5, y: 39.5 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 28.0, y: 24.5, kind: 'monolith', variant: 0 },
    { x: 24.0, y: 30.0, kind: 'brazier', variant: 0 },
    { x: 32.0, y: 30.0, kind: 'brazier', variant: 1 },
    { x: 18.0, y: 8.0, kind: 'brazier', variant: 0 },
    { x: 38.0, y: 8.0, kind: 'brazier', variant: 1 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_dead', [
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
  ]);

  return {
    id: 'overworld-sunken_causeway',
    name: 'Sunken Causeway',
    mode: 'overworld',
    overworldZoneId: 'sunken_causeway',
    biomeId: 'ruins',
    regionId: 'biome-ruins',
    regionName: 'Overworld · Flooded Causeway (0, 1)',
    regionIndex: 1,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 3,
    width: OW_SIZE,
    height: OW_SIZE,
    tiles,
    noise,
    props,
    stations: [],
    npcs: [],
    zoneExits,
    dungeonEntrances: [],
    overworldCamps,
    overworldCaches,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 28, y: 30 },
    sectors: [],
  };
}

/* ============================================================================
 * 6. CRAGSPIRE PASS (0, -1) — Tier 3-4 Highland Crags (56x56)
 * ============================================================================ */
function buildCragspirePass(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  // High mountain plateau over abyssal chasms
  carveOrganicClearing(tiles, 28, 28, 24, 23, 'hazard');
  carveOrganicClearing(tiles, 28, 46, 10, 7.5, 'floor');  // South gate from Havenbrook
  carveOrganicClearing(tiles, 16, 32, 10, 9, 'floor');    // West ridge switchback
  carveOrganicClearing(tiles, 40, 28, 10, 9, 'floor');    // East Cragbreaker overlook
  carveOrganicClearing(tiles, 28, 12, 10.5, 8, 'floor');  // North Obsidian Vault summit

  // Mountain switchback road climbing south -> west -> east -> summit
  paintRoad(tiles, 28, 53.5, 28, 44, 1.7);
  paintRoad(tiles, 28, 44, 16, 32, 1.65);
  paintRoad(tiles, 16, 32, 40, 28, 1.65);
  paintRoad(tiles, 40, 28, 28, 12, 1.65);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'south', 28);

  const pillars: Array<[number, number]> = [
    [24, 11], [32, 11], [14, 30], [42, 26],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py]?.[px] === 'floor') tiles[py][px] = 'pillar';
  }

  const startTile: Vec2 = { x: 28, y: 50 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'cragspire-to-havenbrook',
      direction: 'south',
      label: '↓ Havenbrook',
      triggerMin: { x: 25.5, y: 52.0 },
      triggerMax: { x: 30.5, y: 55.2 },
      markerPos: { x: 28.0, y: 52.8 },
      target: { kind: 'overworld', zoneId: 'havenbrook', spawnPos: { x: 28.0, y: 5.5 } },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'obsidian-vault',
      name: 'Obsidian Vault',
      subtitle: '1-Floor Side Dungeon · Tier IV',
      pos: { x: 28.0, y: 9.5 },
      color: 0xf97316,
      launch: { kind: 'side_dungeon', difficultyTier: 4, regionIndex: 2, name: 'Obsidian Vault' },
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    { id: 'crag-south-camp', pos: { x: 28.0, y: 42.5 }, radius: 3.0, count: 5, difficultyTier: 3, respawnSeconds: 28 },
    { id: 'crag-west-ridge', pos: { x: 15.5, y: 31.5 }, radius: 3.2, count: 5, difficultyTier: 3, respawnSeconds: 28 },
    { id: 'crag-bridge-guard', pos: { x: 28.5, y: 29.5 }, radius: 2.8, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'crag-summit-guard', pos: { x: 28.0, y: 15.5 }, radius: 3.0, count: 5, difficultyTier: 4, respawnSeconds: 30 },
    {
      id: 'crag-named-rare',
      pos: { x: 40.5, y: 28.0 },
      radius: 3.2,
      count: 4,
      difficultyTier: 4,
      respawnSeconds: 50,
      namedRare: { name: 'Varkor, Cragbreaker', archetype: 'brute' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 12.5, y: 34.5 }, tier: 'ornate' },
    { pos: { x: 44.0, y: 27.5 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 25.0, y: 12.5, kind: 'brazier', variant: 0 },
    { x: 31.0, y: 12.5, kind: 'brazier', variant: 1 },
    { x: 16.0, y: 27.5, kind: 'monolith', variant: 0 },
    { x: 40.0, y: 24.0, kind: 'campfire', variant: 0 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_dead', [
    { x: 28.0, y: 9.5 },
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
  ]);

  return {
    id: 'overworld-cragspire_pass',
    name: 'Cragspire Pass',
    mode: 'overworld',
    overworldZoneId: 'cragspire_pass',
    biomeId: 'highlands',
    regionId: 'biome-highlands',
    regionName: 'Overworld · Highland Crags (0, -1)',
    regionIndex: 2,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 4,
    width: OW_SIZE,
    height: OW_SIZE,
    tiles,
    noise,
    props,
    stations: [],
    npcs: [],
    zoneExits,
    dungeonEntrances,
    overworldCamps,
    overworldCaches,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 28, y: 9 },
    sectors: [],
  };
}

export const OVERWORLD_ZONES: Record<OverworldZoneId, OverworldZoneDefinition> = {
  havenbrook: {
    id: 'havenbrook',
    name: 'Havenbrook',
    regionName: 'Settlement · Crossroads Village (0, 0)',
    biomeId: 'meadow',
    tierLabel: 'Safe Village',
    isSettlement: true,
    neighbors: ['ashwood_road', 'mistfen_bog', 'cragspire_pass'],
    regionIndex: 0,
    gridCoord: { gx: 0, gy: 0 },
    defaultSpawn: { x: 28.0, y: 30.0 },
    buildMap: buildHavenbrook,
  },
  ashwood_road: {
    id: 'ashwood_road',
    name: 'Whispering Woods',
    regionName: 'Overworld · Frontier Woods (1, 0)',
    biomeId: 'meadow',
    tierLabel: 'Tier I',
    sideDungeonName: 'Shattered Barrow',
    neighbors: ['havenbrook', 'ruined_watchpost', 'sunken_causeway'],
    regionIndex: 0,
    gridCoord: { gx: 1, gy: 0 },
    defaultSpawn: { x: 5.0, y: 28.0 },
    buildMap: buildAshwoodRoad,
  },
  ruined_watchpost: {
    id: 'ruined_watchpost',
    name: 'Old Millwatch',
    regionName: 'Overworld · Ruined Outpost (2, 0)',
    biomeId: 'ruins',
    tierLabel: 'Tier II',
    sideDungeonName: 'Millwatch Cellar',
    neighbors: ['ashwood_road'],
    regionIndex: 1,
    gridCoord: { gx: 2, gy: 0 },
    defaultSpawn: { x: 5.0, y: 28.0 },
    buildMap: buildRuinedWatchpost,
  },
  mistfen_bog: {
    id: 'mistfen_bog',
    name: 'Mistfen Bog',
    regionName: 'Overworld · Mistfen Marsh (-1, 0)',
    biomeId: 'marsh',
    tierLabel: 'Tier II',
    sideDungeonName: 'Drowned Ossuary',
    neighbors: ['havenbrook', 'sunken_causeway'],
    regionIndex: 1,
    gridCoord: { gx: -1, gy: 0 },
    defaultSpawn: { x: 50.5, y: 28.0 },
    buildMap: buildMistfenBog,
  },
  sunken_causeway: {
    id: 'sunken_causeway',
    name: 'Sunken Causeway',
    regionName: 'Overworld · Flooded Causeway (0, 1)',
    biomeId: 'ruins',
    tierLabel: 'Tier III',
    neighbors: ['mistfen_bog', 'ashwood_road'],
    regionIndex: 1,
    gridCoord: { gx: 0, gy: 1 },
    defaultSpawn: { x: 38.0, y: 5.5 },
    buildMap: buildSunkenCauseway,
  },
  cragspire_pass: {
    id: 'cragspire_pass',
    name: 'Cragspire Pass',
    regionName: 'Overworld · Highland Crags (0, -1)',
    biomeId: 'highlands',
    tierLabel: 'Tier III–IV',
    sideDungeonName: 'Obsidian Vault',
    neighbors: ['havenbrook'],
    regionIndex: 2,
    gridCoord: { gx: 0, gy: -1 },
    defaultSpawn: { x: 28.0, y: 50.5 },
    buildMap: buildCragspirePass,
  },
};

export const OVERWORLD_ZONE_LIST: OverworldZoneDefinition[] = Object.values(OVERWORLD_ZONES);

/** Compact base64-like bitset encoder for persisting per-zone fog-of-war */
export function encodeExploredGrid(explored: boolean[][]): string {
  let out = '';
  let byte = 0;
  let bit = 0;
  for (let y = 0; y < explored.length; y++) {
    const row = explored[y];
    for (let x = 0; x < row.length; x++) {
      if (row[x]) byte |= 1 << bit;
      bit++;
      if (bit === 6) {
        out += String.fromCharCode(48 + byte);
        byte = 0;
        bit = 0;
      }
    }
  }
  if (bit > 0) {
    out += String.fromCharCode(48 + byte);
  }
  return out;
}

export function decodeExploredGrid(encoded: string, width: number, height: number): boolean[][] {
  const grid: boolean[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => false),
  );
  let idx = 0;
  for (let i = 0; i < encoded.length; i++) {
    const val = encoded.charCodeAt(i) - 48;
    for (let bit = 0; bit < 6; bit++) {
      const x = idx % width;
      const y = Math.floor(idx / width);
      if (y >= height) return grid;
      grid[y][x] = Boolean((val >> bit) & 1);
      idx++;
    }
  }
  return grid;
}

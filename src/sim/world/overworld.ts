import { EMPTY_MAP_MOD_SUMMARY } from '../data/mapMods';
import type {
  DungeonEntrance,
  MapProp,
  OverworldBiomeId,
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
  regionIndex: number;
  /** Logical world-map grid coordinate for World Map UI */
  gridCoord: { gx: number; gy: number };
  defaultSpawn: Vec2;
  buildMap: () => WorldMap;
}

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
  radius = 1.45,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const steps = Math.max(24, Math.ceil(Math.hypot(bx - ax, by - ay) * 3));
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
      // Place near outer edges or sparse woodland glades
      let nearEdge = false;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const t = tiles[y + dy]?.[x + dx];
          if (t === 'void' || t === 'wall') nearEdge = true;
        }
      }
      const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      if (!nearEdge && hash % 19 !== 0) continue;
      if (nearEdge && hash % 3 === 0) continue;

      const px = x + 0.5;
      const py = y + 0.5;
      let blocked = false;
      for (const ap of avoidPoints) {
        if (Math.hypot(px - ap.x, py - ap.y) < 3.6) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      // Don't block roads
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

/**
 * Central Overworld Crossroads Settlement: Havenbrook (56x56, Meadow Biome).
 * Safe open-air village with Global Stash, Forge, 4 NPCs, cottages, stalls,
 * a brook with a wooden bridge, and roads radiating outward.
 */
function buildHavenbrook(): WorldMap {
  const width = 56;
  const height = 56;
  const { tiles, noise } = makeBaseGrid(width, height);

  // Broad sunlit meadow valley
  carveOrganicClearing(tiles, 28, 28, 23.5, 22.5, 'floor');

  // Blue brook flowing north-south along the eastern outskirts
  for (let y = 5; y < height - 5; y++) {
    const wave = Math.round(Math.sin(y * 0.22) * 1.4);
    for (let dx = -1; dx <= 1; dx++) {
      const bx = 42 + wave + dx;
      if (bx > 3 && bx < width - 3 && tiles[y][bx] === 'floor') {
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

  // Crossroads: East (across brook bridge!), West, and North
  paintRoad(tiles, 28, 28, 53.5, 28, 1.75); // East road & wooden bridge over brook
  paintRoad(tiles, 28, 28, 2.5, 28, 1.65);  // West road (Mistfen Bog approach)
  paintRoad(tiles, 28, 28, 28, 2.5, 1.65);  // North road (Cragspire Pass approach)

  surroundWithWalls(tiles);

  // Keep eastern road threshold open cleanly
  for (let y = 26; y <= 30; y++) {
    tiles[y][width - 2] = 'path';
    tiles[y][width - 3] = 'path';
  }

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
        'Welcome to Havenbrook! Anything you leave in our ironbound vault is safe across every adventurer you play.',
        'Keep your crafting stones and waystones in your personal pouch—the Global Stash is reserved for arms and armor.',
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
        'Cross the eastern bridge to reach Ashwood Road—there is a single-floor tomb called the Shattered Barrow north of the road.',
        'Beyond Ashwood lies the Ruined Watchpost. Our scouts are still clearing the western Marsh and northern Highland trails.',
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
      label: 'Ashwood Road →',
      triggerMin: { x: 52.0, y: 25.5 },
      triggerMax: { x: 55.2, y: 30.5 },
      markerPos: { x: 52.8, y: 28.0 },
      target: {
        kind: 'overworld',
        zoneId: 'ashwood_road',
        spawnPos: { x: 4.5, y: 14.5 },
      },
    },
  ];

  const props: MapProp[] = [
    // Central town hearth campfire & ancient town monolith
    { x: 28.0, y: 28.0, kind: 'campfire', variant: 0 },
    { x: 28.0, y: 19.5, kind: 'monolith', variant: 0 },
    // Timber cottages around the town square
    { x: 19.5, y: 22.0, kind: 'cottage', variant: 0 },
    { x: 35.5, y: 21.5, kind: 'cottage', variant: 1 },
    { x: 19.5, y: 35.0, kind: 'cottage', variant: 2 },
    { x: 35.5, y: 35.5, kind: 'cottage', variant: 0 },
    // Market stalls flanking the square
    { x: 22.0, y: 28.0, kind: 'stall', variant: 0 },
    { x: 34.0, y: 28.0, kind: 'stall', variant: 1 },
    // Bridge & road braziers
    { x: 39.5, y: 25.5, kind: 'brazier', variant: 0 },
    { x: 39.5, y: 30.5, kind: 'brazier', variant: 1 },
    { x: 45.5, y: 25.5, kind: 'brazier', variant: 2 },
    { x: 45.5, y: 30.5, kind: 'brazier', variant: 0 },
  ];

  // Mark cottage footprints non-walkable so players walk cleanly around houses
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
    width,
    height,
    tiles,
    noise,
    props,
    stations,
    npcs,
    zoneExits,
    dungeonEntrances: [],
    overworldCamps: [],
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 52, y: 28 },
    sectors: [],
  };
}

function buildAshwoodRoad(): WorldMap {
  const width = 34;
  const height = 28;
  const { tiles, noise } = makeBaseGrid(width, height);

  // Main wilderness expanse & clearings
  carveOrganicClearing(tiles, 17, 14, 13.5, 10.5, 'floor');
  carveOrganicClearing(tiles, 16.5, 7, 5.5, 4.2, 'floor'); // Northern Barrow clearing
  carveOrganicClearing(tiles, 18, 21, 6.2, 4.0, 'floor'); // Southern camp grove

  // East-West King's Road & northern branch to Shattered Barrow
  paintRoad(tiles, 1.5, 14.5, 32.5, 14.5, 1.5);
  paintRoad(tiles, 16.5, 14.5, 16.5, 6.5, 1.3);
  paintRoad(tiles, 18.5, 14.5, 18.5, 20.5, 1.15);

  surroundWithWalls(tiles);

  // Open west and east road thresholds cleanly
  for (let y = 13; y <= 15; y++) {
    tiles[y][1] = 'path';
    tiles[y][2] = 'path';
    tiles[y][width - 2] = 'path';
    tiles[y][width - 3] = 'path';
  }

  // Ruined pillars framing the road
  const pillars: Array<[number, number]> = [
    [10, 11],
    [10, 17],
    [23, 11],
    [23, 17],
    [14, 6],
    [19, 6],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py]?.[px] === 'floor') {
      tiles[py][px] = 'pillar';
    }
  }

  const startTile: Vec2 = { x: 4, y: 14 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'ashwood-to-havenbrook',
      direction: 'west',
      label: '← Havenbrook',
      triggerMin: { x: 0.5, y: 12.2 },
      triggerMax: { x: 2.8, y: 16.8 },
      markerPos: { x: 2.2, y: 14.5 },
      target: {
        kind: 'overworld',
        zoneId: 'havenbrook',
        spawnPos: { x: 49.5, y: 28.0 },
      },
    },
    {
      id: 'ashwood-to-watchpost',
      direction: 'east',
      label: 'Ruined Watchpost →',
      triggerMin: { x: 30.8, y: 12.2 },
      triggerMax: { x: 33.5, y: 16.8 },
      markerPos: { x: 31.6, y: 14.5 },
      target: {
        kind: 'overworld',
        zoneId: 'ruined_watchpost',
        spawnPos: { x: 4.5, y: 14.5 },
      },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'shattered-barrow',
      name: 'Shattered Barrow',
      subtitle: '1-Floor Side Dungeon · Tier I',
      pos: { x: 16.5, y: 5.5 },
      color: 0x8b5cf6,
      launch: {
        kind: 'side_dungeon',
        difficultyTier: 1,
        regionIndex: 0,
        name: 'Shattered Barrow',
      },
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-rowan-scout',
      name: 'Rowan',
      title: 'Frontier Scout',
      pos: { x: 7.5, y: 13.0 },
      role: 'healer',
      accentColor: 0x34d399,
      robeColor: '#1f5c43',
      dialogue: [
        'Watch your footing along Ashwood Road, traveler. Hounds and Barrow Skeletons have been prowling the timberline since dusk.',
        'The Shattered Barrow to the north is a single-chamber tomb—clear its guardian and the exit portal will drop you right back out here.',
        'If you need a breather, I can patch up your wounds right here, or you can recall to your Sanctuary any time.',
      ],
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    {
      id: 'ashwood-north-camp',
      pos: { x: 11.5, y: 9.5 },
      radius: 2.6,
      count: 4,
      difficultyTier: 1,
      respawnSeconds: 22,
    },
    {
      id: 'ashwood-south-camp',
      pos: { x: 18.5, y: 20.5 },
      radius: 2.8,
      count: 5,
      difficultyTier: 1,
      respawnSeconds: 24,
    },
    {
      id: 'ashwood-east-camp',
      pos: { x: 25.5, y: 11.5 },
      radius: 2.5,
      count: 4,
      difficultyTier: 2,
      respawnSeconds: 24,
    },
  ];

  const props: MapProp[] = [
    { x: 4.5, y: 12.5, kind: 'brazier', variant: 0 },
    { x: 4.5, y: 16.5, kind: 'brazier', variant: 1 },
    { x: 29.5, y: 12.5, kind: 'brazier', variant: 0 },
    { x: 29.5, y: 16.5, kind: 'brazier', variant: 2 },
    { x: 14.5, y: 7.5, kind: 'brazier', variant: 1 },
    { x: 18.5, y: 7.5, kind: 'brazier', variant: 0 },
    { x: 8.5, y: 18.5, kind: 'moss', variant: 0 },
    { x: 22.5, y: 19.5, kind: 'moss', variant: 1 },
    { x: 13.5, y: 12.5, kind: 'rubble', variant: 0 },
    { x: 21.5, y: 15.5, kind: 'cracks', variant: 1 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_pine', [
    { x: 16.5, y: 5.5 },
    ...overworldCamps.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
    ...npcs.map((n) => n.pos),
  ]);

  return {
    id: 'overworld-ashwood_road',
    name: 'Ashwood Road',
    mode: 'overworld',
    overworldZoneId: 'ashwood_road',
    biomeId: 'meadow',
    regionId: 'biome-meadow',
    regionName: 'Overworld · Frontier (1, 0)',
    regionIndex: 0,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 1,
    width,
    height,
    tiles,
    noise,
    props,
    stations: [],
    npcs,
    zoneExits,
    dungeonEntrances,
    overworldCamps,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 31, y: 14 },
    sectors: [],
  };
}

function buildRuinedWatchpost(): WorldMap {
  const width = 34;
  const height = 28;
  const { tiles, noise } = makeBaseGrid(width, height);

  // Rugged borderland courtyard & sunken crypt approach
  carveOrganicClearing(tiles, 17, 14, 13.2, 10.2, 'floor');
  carveOrganicClearing(tiles, 24, 8, 5.2, 4.4, 'floor'); // Crypt overlook
  carveOrganicClearing(tiles, 14, 21, 5.5, 3.8, 'floor'); // Southern garrison ruins

  paintRoad(tiles, 1.5, 14.5, 22.5, 14.5, 1.45);
  paintRoad(tiles, 21.5, 14.5, 24.5, 8.5, 1.35);
  paintRoad(tiles, 14.5, 14.5, 14.5, 20.5, 1.2);

  surroundWithWalls(tiles);

  // Open west road threshold cleanly
  for (let y = 13; y <= 15; y++) {
    tiles[y][1] = 'path';
    tiles[y][2] = 'path';
  }

  // Broken keep pillars
  const pillars: Array<[number, number]> = [
    [12, 10],
    [16, 10],
    [12, 17],
    [19, 17],
    [22, 7],
    [26, 7],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py]?.[px] === 'floor') {
      tiles[py][px] = 'pillar';
    }
  }

  const startTile: Vec2 = { x: 4, y: 14 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'watchpost-to-ashwood',
      direction: 'west',
      label: '← Ashwood Road',
      triggerMin: { x: 0.5, y: 12.2 },
      triggerMax: { x: 2.8, y: 16.8 },
      markerPos: { x: 2.2, y: 14.5 },
      target: {
        kind: 'overworld',
        zoneId: 'ashwood_road',
        spawnPos: { x: 29.2, y: 14.5 },
      },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'watchpost-descent-crypt',
      name: 'Sunken Crypt',
      subtitle: '1-Floor Side Dungeon · Tier II',
      pos: { x: 24.5, y: 7.0 },
      color: 0x38bdf8,
      launch: {
        kind: 'side_dungeon',
        difficultyTier: 2,
        regionIndex: 1,
        name: 'Sunken Crypt',
      },
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    {
      id: 'watchpost-west-garrison',
      pos: { x: 11.5, y: 10.5 },
      radius: 2.6,
      count: 5,
      difficultyTier: 2,
      respawnSeconds: 24,
    },
    {
      id: 'watchpost-south-ruins',
      pos: { x: 14.5, y: 20.5 },
      radius: 2.8,
      count: 5,
      difficultyTier: 2,
      respawnSeconds: 25,
    },
    {
      id: 'watchpost-crypt-guard',
      pos: { x: 23.5, y: 12.5 },
      radius: 2.5,
      count: 5,
      difficultyTier: 3,
      respawnSeconds: 26,
    },
  ];

  const props: MapProp[] = [
    { x: 4.5, y: 12.5, kind: 'brazier', variant: 0 },
    { x: 4.5, y: 16.5, kind: 'brazier', variant: 1 },
    { x: 22.5, y: 8.5, kind: 'brazier', variant: 2 },
    { x: 26.5, y: 8.5, kind: 'brazier', variant: 0 },
    { x: 14.5, y: 18.5, kind: 'brazier', variant: 1 },
    { x: 9.5, y: 16.5, kind: 'rubble', variant: 0 },
    { x: 18.5, y: 11.5, kind: 'rubble', variant: 2 },
    { x: 16.5, y: 15.5, kind: 'cracks', variant: 0 },
    { x: 20.5, y: 19.5, kind: 'moss', variant: 1 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_dead', [
    { x: 24.5, y: 7.0 },
    ...overworldCamps.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
  ]);

  return {
    id: 'overworld-ruined_watchpost',
    name: 'Ruined Watchpost',
    mode: 'overworld',
    overworldZoneId: 'ruined_watchpost',
    biomeId: 'ruins',
    regionId: 'biome-ruins',
    regionName: 'Overworld · Borderlands (2, 0)',
    regionIndex: 1,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 2,
    width,
    height,
    tiles,
    noise,
    props,
    stations: [],
    npcs: [],
    zoneExits,
    dungeonEntrances,
    overworldCamps,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 24, y: 7 },
    sectors: [],
  };
}

export const OVERWORLD_ZONES: Record<OverworldZoneId, OverworldZoneDefinition> = {
  havenbrook: {
    id: 'havenbrook',
    name: 'Havenbrook',
    regionName: 'Settlement · Crossroads Village (0, 0)',
    biomeId: 'meadow',
    regionIndex: 0,
    gridCoord: { gx: 0, gy: 0 },
    defaultSpawn: { x: 28.0, y: 30.0 },
    buildMap: buildHavenbrook,
  },
  ashwood_road: {
    id: 'ashwood_road',
    name: 'Ashwood Road',
    regionName: 'Overworld · Frontier (1, 0)',
    biomeId: 'meadow',
    regionIndex: 0,
    gridCoord: { gx: 1, gy: 0 },
    defaultSpawn: { x: 4.5, y: 14.5 },
    buildMap: buildAshwoodRoad,
  },
  ruined_watchpost: {
    id: 'ruined_watchpost',
    name: 'Ruined Watchpost',
    regionName: 'Overworld · Borderlands (2, 0)',
    biomeId: 'ruins',
    regionIndex: 1,
    gridCoord: { gx: 2, gy: 0 },
    defaultSpawn: { x: 4.5, y: 14.5 },
    buildMap: buildRuinedWatchpost,
  },
};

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

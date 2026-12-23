import { EMPTY_MAP_MOD_SUMMARY } from '../data/mapMods';
import type {
  DungeonEntrance,
  MapProp,
  OverworldCampDef,
  OverworldZoneId,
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
  regionIndex: number;
  /** Logical world-map grid coordinate for future full World Map UI */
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
      id: 'ashwood-to-sanctuary',
      direction: 'west',
      label: '← The Ashen Sanctuary',
      triggerMin: { x: 0.5, y: 12.2 },
      triggerMax: { x: 2.8, y: 16.8 },
      markerPos: { x: 2.2, y: 14.5 },
      target: {
        kind: 'sanctuary',
        spawnPos: { x: 19.5, y: 13.5 },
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

  return {
    id: 'overworld-ashwood_road',
    name: 'Ashwood Road',
    mode: 'overworld',
    overworldZoneId: 'ashwood_road',
    regionId: 'ashen-ruins',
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

  return {
    id: 'overworld-ruined_watchpost',
    name: 'Ruined Watchpost',
    mode: 'overworld',
    overworldZoneId: 'ruined_watchpost',
    regionId: 'sunken-crypt',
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
  ashwood_road: {
    id: 'ashwood_road',
    name: 'Ashwood Road',
    regionName: 'Overworld · Frontier (1, 0)',
    regionIndex: 0,
    gridCoord: { gx: 1, gy: 0 },
    defaultSpawn: { x: 4.5, y: 14.5 },
    buildMap: buildAshwoodRoad,
  },
  ruined_watchpost: {
    id: 'ruined_watchpost',
    name: 'Ruined Watchpost',
    regionName: 'Overworld · Borderlands (2, 0)',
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

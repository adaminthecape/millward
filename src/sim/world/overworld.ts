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

const OW_SIZE = 112;

function makeBaseGrid(width: number, height: number): {
  tiles: TileKind[][];
  noise: number[][];
} {
  const tiles: TileKind[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, (): TileKind => 'void'),
  );
  const noise: number[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const v = Math.sin(x * 0.24 + 0.9) * Math.cos(y * 0.27 + 0.5);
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
  const minY = Math.max(1, Math.floor(cy - ry * 1.15));
  const maxY = Math.min(h - 2, Math.ceil(cy + ry * 1.15));
  const minX = Math.max(1, Math.floor(cx - rx * 1.15));
  const maxX = Math.min(w - 2, Math.ceil(cx + rx * 1.15));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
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
  radius = 2.4,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const dist = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(24, Math.ceil(dist * 2.5));
  const rCeil = Math.ceil(radius + 1);
  const r2 = radius * radius;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = ax + (bx - ax) * t;
    const py = ay + (by - ay) * t;
    const minY = Math.max(1, Math.floor(py - rCeil));
    const maxY = Math.min(h - 2, Math.ceil(py + rCeil));
    const minX = Math.max(1, Math.floor(px - rCeil));
    const maxX = Math.min(w - 2, Math.ceil(px + rCeil));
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
    for (let y = center - 3; y <= center + 3; y++) {
      for (let x = 1; x <= 5; x++) tiles[y][x] = 'path';
    }
  } else if (dir === 'east') {
    for (let y = center - 3; y <= center + 3; y++) {
      for (let x = w - 6; x <= w - 2; x++) tiles[y][x] = 'path';
    }
  } else if (dir === 'north') {
    for (let x = center - 3; x <= center + 3; x++) {
      for (let y = 1; y <= 5; y++) tiles[y][x] = 'path';
    }
  } else {
    for (let x = center - 3; x <= center + 3; x++) {
      for (let y = h - 6; y <= h - 2; y++) tiles[y][x] = 'path';
    }
  }
}

/** Scatter faceted trees along outer grass edges and pockets so 112x112 outdoor zones feel lush */
function scatterWoodlandTrees(
  tiles: TileKind[][],
  props: MapProp[],
  kind: 'tree_pine' | 'tree_dead',
  avoidPoints: Vec2[],
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  for (let y = 2; y < h - 2; y += 3) {
    for (let x = 2; x < w - 2; x += 3) {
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
      if (!nearEdge && hash % 19 !== 0) continue;
      if (nearEdge && hash % 3 === 0) continue;

      const px = x + 0.5;
      const py = y + 0.5;
      let blocked = false;
      for (const ap of avoidPoints) {
        if (Math.hypot(px - ap.x, py - ap.y) < 4.5) {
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

/** Scatter biome-appropriate ground decals (moss, rubble, cracks, crystals, bones) across overworld zones */
function scatterOverworldClutter(
  tiles: TileKind[][],
  props: MapProp[],
  biomeId: OverworldBiomeId,
): void {
  const h = tiles.length;
  const w = tiles[0].length;
  for (let y = 3; y < h - 3; y += 2) {
    for (let x = 3; x < w - 3; x += 2) {
      const t = tiles[y][x];
      if (t !== 'floor' && t !== 'path') continue;
      const hash = ((x * 2654435761) ^ (y * 2246822519)) >>> 0;
      const roll = hash % 100;
      if (t === 'path' && roll > 5) continue;
      if (t === 'floor' && roll > 13) continue;

      let kind: MapProp['kind'];
      if (biomeId === 'meadow') {
        kind = roll < 9 ? 'moss' : 'rubble';
      } else if (biomeId === 'marsh') {
        kind = roll < 7 ? 'moss' : roll < 11 ? 'crystal' : 'bones';
      } else if (biomeId === 'highlands') {
        kind = roll < 7 ? 'cracks' : roll < 11 ? 'rubble' : 'bones';
      } else {
        kind = roll < 5 ? 'rubble' : roll < 9 ? 'cracks' : roll < 12 ? 'moss' : 'bones';
      }

      props.push({
        x: x + 0.5,
        y: y + 0.5,
        kind,
        variant: (hash >>> 8) % 3,
        scale: 0.85 + ((hash >>> 16) % 35) / 100,
      });
    }
  }
}

/* ============================================================================
 * 1. HAVENBROOK (0, 0) — Crossroads Village Settlement (112x112, Meadow)
 * ============================================================================ */
function buildHavenbrook(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  carveOrganicClearing(tiles, 56, 56, 48, 46, 'floor');

  // Blue brook flowing north-south along the eastern outskirts
  for (let y = 9; y < OW_SIZE - 9; y++) {
    const wave = Math.round(Math.sin(y * 0.14) * 2.6);
    for (let dx = -2; dx <= 1; dx++) {
      const bx = 84 + wave + dx;
      if (bx > 5 && bx < OW_SIZE - 5 && tiles[y][bx] === 'floor') {
        tiles[y][bx] = 'hazard';
      }
    }
  }

  // Central paved town square
  for (let y = 44; y <= 68; y++) {
    for (let x = 44; x <= 68; x++) {
      if (Math.hypot(x + 0.5 - 56, y + 0.5 - 56) <= 12.2) {
        tiles[y][x] = 'path';
      }
    }
  }

  // Three wide crossroads: East (bridge), West, and North + village ring paths
  paintRoad(tiles, 56, 56, 109.5, 56, 2.5);
  paintRoad(tiles, 56, 56, 2.5, 56, 2.4);
  paintRoad(tiles, 56, 56, 56, 2.5, 2.4);
  paintRoad(tiles, 34, 42, 78, 42, 1.5);
  paintRoad(tiles, 34, 70, 78, 70, 1.5);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'east', 56);
  openEdgeThreshold(tiles, 'west', 56);
  openEdgeThreshold(tiles, 'north', 56);

  const startTile: Vec2 = { x: 56, y: 59 };
  tiles[startTile.y][startTile.x] = 'start';

  const stations: SanctuaryStation[] = [
    {
      id: 'stash',
      name: 'Global Stash',
      subtitle: 'Shared Equipment Vault',
      pos: { x: 50.5, y: 51.5 },
      color: 0xeab308,
    },
    {
      id: 'forge',
      name: 'Village Forge',
      subtitle: 'Gear · Crafting · Salvage',
      pos: { x: 50.5, y: 60.5 },
      color: 0xf59e0b,
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-bram-stash',
      name: 'Bram',
      title: 'Stash Keeper',
      pos: { x: 53.0, y: 50.0 },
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
      pos: { x: 61.5, y: 51.0 },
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
      pos: { x: 62.5, y: 60.5 },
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
      pos: { x: 56.0, y: 47.0 },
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
      triggerMin: { x: 107.5, y: 52.5 },
      triggerMax: { x: 111.2, y: 59.5 },
      markerPos: { x: 108.5, y: 56.0 },
      target: { kind: 'overworld', zoneId: 'ashwood_road', spawnPos: { x: 7.0, y: 56.0 } },
    },
    {
      id: 'havenbrook-to-mistfen',
      direction: 'west',
      label: '← Mistfen Bog',
      triggerMin: { x: 0.5, y: 52.5 },
      triggerMax: { x: 4.5, y: 59.5 },
      markerPos: { x: 3.5, y: 56.0 },
      target: { kind: 'overworld', zoneId: 'mistfen_bog', spawnPos: { x: 104.5, y: 56.0 } },
    },
    {
      id: 'havenbrook-to-cragspire',
      direction: 'north',
      label: '↑ Cragspire Pass',
      triggerMin: { x: 52.5, y: 0.5 },
      triggerMax: { x: 59.5, y: 4.5 },
      markerPos: { x: 56.0, y: 3.5 },
      target: { kind: 'overworld', zoneId: 'cragspire_pass', spawnPos: { x: 56.0, y: 104.5 } },
    },
  ];

  const props: MapProp[] = [
    { x: 56.0, y: 56.0, kind: 'campfire', variant: 0 },
    { x: 56.0, y: 38.0, kind: 'monolith', variant: 0 },
    { x: 38.0, y: 44.0, kind: 'cottage', variant: 0 },
    { x: 72.0, y: 43.0, kind: 'cottage', variant: 1 },
    { x: 38.0, y: 70.0, kind: 'cottage', variant: 2 },
    { x: 72.0, y: 71.0, kind: 'cottage', variant: 0 },
    { x: 28.0, y: 48.0, kind: 'cottage', variant: 1 },
    { x: 44.0, y: 80.0, kind: 'cottage', variant: 2 },
    { x: 46.0, y: 56.0, kind: 'stall', variant: 0 },
    { x: 66.0, y: 56.0, kind: 'stall', variant: 1 },
    { x: 56.0, y: 66.0, kind: 'stall', variant: 0 },
    { x: 79.0, y: 52.5, kind: 'brazier', variant: 0 },
    { x: 79.0, y: 59.5, kind: 'brazier', variant: 1 },
    { x: 89.0, y: 52.5, kind: 'brazier', variant: 2 },
    { x: 89.0, y: 59.5, kind: 'brazier', variant: 0 },
    { x: 24.0, y: 53.0, kind: 'brazier', variant: 0 },
    { x: 53.0, y: 24.0, kind: 'brazier', variant: 1 },
  ];

  const cottageSpots = [
    { x: 38, y: 44 },
    { x: 72, y: 43 },
    { x: 38, y: 70 },
    { x: 72, y: 71 },
    { x: 28, y: 48 },
    { x: 44, y: 80 },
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
    { x: 56, y: 56 },
    ...cottageSpots,
    ...stations.map((s) => s.pos),
    ...npcs.map((n) => n.pos),
    ...zoneExits.map((z) => z.markerPos),
  ]);
  scatterOverworldClutter(tiles, props, 'meadow');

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
    waypoint: { zoneId: 'havenbrook', name: 'Havenbrook Square', pos: { x: 56.0, y: 63.0 } },
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 108, y: 56 },
    sectors: [],
  };
}

/* ============================================================================
 * 2. WHISPERING WOODS (1, 0) — Tier 1 Meadow / Woodland (112x112)
 * ============================================================================ */
function buildAshwoodRoad(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  carveOrganicClearing(tiles, 56, 56, 48, 44, 'floor');
  carveOrganicClearing(tiles, 56, 18, 16, 12, 'floor'); // Northern Barrow glade
  carveOrganicClearing(tiles, 52, 90, 18, 14, 'floor'); // Southern causeway trailhead
  carveOrganicClearing(tiles, 24, 24, 13, 11, 'floor'); // NW hidden cache clearing
  carveOrganicClearing(tiles, 86, 86, 14, 12, 'floor'); // SE Timberstalker den
  carveOrganicClearing(tiles, 86, 26, 12, 10, 'floor'); // NE Bandit hollow
  carveOrganicClearing(tiles, 24, 84, 12, 10, 'floor'); // SW Mossy grove

  // Winding forest stream with bridge
  for (let y = 26; y < 88; y++) {
    const wx = 72 + Math.round(Math.sin(y * 0.13) * 3.0);
    for (let dx = -1; dx <= 1; dx++) {
      if (tiles[y]?.[wx + dx] === 'floor') tiles[y][wx + dx] = 'hazard';
    }
  }

  paintRoad(tiles, 2.5, 56, 109.5, 56, 2.5); // West <-> East King's Road
  paintRoad(tiles, 56, 56, 56, 19.0, 2.1);   // North branch to Shattered Barrow
  paintRoad(tiles, 52, 56, 52, 109.5, 2.2);  // South branch to Sunken Causeway
  paintRoad(tiles, 34, 56, 24, 24, 1.5);     // NW woodland trail
  paintRoad(tiles, 76, 56, 86, 86, 1.6);     // SE den trail

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'west', 56);
  openEdgeThreshold(tiles, 'east', 56);
  openEdgeThreshold(tiles, 'south', 52);

  const startTile: Vec2 = { x: 7, y: 56 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'ashwood-to-havenbrook',
      direction: 'west',
      label: '← Havenbrook',
      triggerMin: { x: 0.5, y: 52.5 },
      triggerMax: { x: 4.5, y: 59.5 },
      markerPos: { x: 3.5, y: 56.0 },
      target: { kind: 'overworld', zoneId: 'havenbrook', spawnPos: { x: 104.5, y: 56.0 } },
    },
    {
      id: 'ashwood-to-watchpost',
      direction: 'east',
      label: 'Old Millwatch →',
      triggerMin: { x: 107.5, y: 52.5 },
      triggerMax: { x: 111.2, y: 59.5 },
      markerPos: { x: 108.5, y: 56.0 },
      target: { kind: 'overworld', zoneId: 'ruined_watchpost', spawnPos: { x: 7.0, y: 56.0 } },
    },
    {
      id: 'ashwood-to-causeway',
      direction: 'south',
      label: '↓ Sunken Causeway',
      triggerMin: { x: 48.5, y: 107.5 },
      triggerMax: { x: 55.5, y: 111.2 },
      markerPos: { x: 52.0, y: 108.5 },
      target: { kind: 'overworld', zoneId: 'sunken_causeway', spawnPos: { x: 76.0, y: 7.5 } },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'shattered-barrow',
      name: 'Shattered Barrow',
      subtitle: '1-Floor Side Dungeon · Tier I',
      pos: { x: 56.0, y: 17.0 },
      color: 0x8b5cf6,
      launch: { kind: 'side_dungeon', difficultyTier: 1, regionIndex: 0, name: 'Shattered Barrow' },
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-rowan-woods',
      name: 'Kaelen',
      title: 'Woodland Tracker',
      pos: { x: 18.0, y: 51.5 },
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
    { id: 'woods-nw-camp', pos: { x: 26.0, y: 26.0 }, radius: 4.0, count: 5, difficultyTier: 1, respawnSeconds: 26 },
    { id: 'woods-ne-camp', pos: { x: 86.0, y: 28.0 }, radius: 4.2, count: 5, difficultyTier: 1, respawnSeconds: 26 },
    { id: 'woods-sw-camp', pos: { x: 26.0, y: 82.0 }, radius: 4.0, count: 5, difficultyTier: 1, respawnSeconds: 26 },
    { id: 'woods-mid-north', pos: { x: 40.0, y: 40.0 }, radius: 3.8, count: 5, difficultyTier: 1, respawnSeconds: 26 },
    { id: 'woods-east-bridge', pos: { x: 86.0, y: 56.0 }, radius: 4.0, count: 5, difficultyTier: 1, respawnSeconds: 28 },
    { id: 'woods-south-road', pos: { x: 52.0, y: 82.0 }, radius: 4.0, count: 5, difficultyTier: 1, respawnSeconds: 28 },
    { id: 'woods-barrow-guard', pos: { x: 56.0, y: 29.0 }, radius: 3.6, count: 5, difficultyTier: 1, respawnSeconds: 28 },
    {
      id: 'woods-named-rare',
      pos: { x: 86.0, y: 85.0 },
      radius: 4.0,
      count: 5,
      difficultyTier: 2,
      respawnSeconds: 45,
      namedRare: { name: 'Grimfang, Timberstalker', archetype: 'hound' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 22.0, y: 22.0 }, tier: 'standard' },
    { pos: { x: 88.0, y: 23.0 }, tier: 'standard' },
    { pos: { x: 22.0, y: 86.0 }, tier: 'standard' },
    { pos: { x: 90.0, y: 88.0 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 18.0, y: 49.5, kind: 'campfire', variant: 0 },
    { x: 53.0, y: 20.0, kind: 'brazier', variant: 0 },
    { x: 59.0, y: 20.0, kind: 'brazier', variant: 1 },
    { x: 68.0, y: 52.5, kind: 'brazier', variant: 0 },
    { x: 76.0, y: 59.5, kind: 'brazier', variant: 1 },
    { x: 42.0, y: 70.0, kind: 'monolith', variant: 0 },
    { x: 84.0, y: 34.0, kind: 'campfire', variant: 0 },
    { x: 28.0, y: 76.0, kind: 'monolith', variant: 0 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_pine', [
    { x: 56, y: 17.0 },
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
    ...npcs.map((n) => n.pos),
  ]);
  scatterOverworldClutter(tiles, props, 'meadow');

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
    waypoint: { zoneId: 'ashwood_road', name: 'Whispering Crossroads', pos: { x: 52.0, y: 52.0 } },
    shrines: [
      { kind: 'haste', pos: { x: 34.0, y: 48.0 } },
      { kind: 'frenzy', pos: { x: 78.0, y: 44.0 } },
      { kind: 'greed', pos: { x: 32.0, y: 78.0 } },
    ],
    obelisks: [
      { pos: { x: 74.0, y: 74.0 } },
      { pos: { x: 44.0, y: 28.0 } },
    ],
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 108, y: 56 },
    sectors: [],
  };
}

/* ============================================================================
 * 3. OLD MILLWATCH (2, 0) — Tier 2 Sunken Ruins Keep (112x112)
 * ============================================================================ */
function buildRuinedWatchpost(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  carveOrganicClearing(tiles, 56, 56, 47, 44, 'floor');
  carveOrganicClearing(tiles, 86, 24, 16, 13, 'floor'); // NE Millwatch Cellar courtyard
  carveOrganicClearing(tiles, 82, 86, 16, 13, 'floor'); // SE Garrison Commander keep
  carveOrganicClearing(tiles, 34, 24, 13, 11, 'floor'); // NW Barracks ruins
  carveOrganicClearing(tiles, 30, 84, 13, 11, 'floor'); // SW Armory yard

  paintRoad(tiles, 2.5, 56, 78, 56, 2.5);
  paintRoad(tiles, 68, 56, 86, 25.0, 2.1);
  paintRoad(tiles, 68, 56, 82, 85.0, 2.1);
  paintRoad(tiles, 34, 56, 34, 24, 1.9);
  paintRoad(tiles, 34, 56, 30, 84, 1.8);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'west', 56);

  const pillars: Array<[number, number]> = [
    [44, 44], [44, 68], [64, 44], [64, 68],
    [80, 22], [92, 22], [76, 82], [88, 82],
    [30, 26], [38, 26], [26, 80], [34, 80],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py]?.[px] === 'floor') tiles[py][px] = 'pillar';
  }

  const startTile: Vec2 = { x: 7, y: 56 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'watchpost-to-ashwood',
      direction: 'west',
      label: '← Whispering Woods',
      triggerMin: { x: 0.5, y: 52.5 },
      triggerMax: { x: 4.5, y: 59.5 },
      markerPos: { x: 3.5, y: 56.0 },
      target: { kind: 'overworld', zoneId: 'ashwood_road', spawnPos: { x: 104.5, y: 56.0 } },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'millwatch-cellar',
      name: 'Millwatch Cellar',
      subtitle: '1-Floor Side Dungeon · Tier II',
      pos: { x: 86.0, y: 22.0 },
      color: 0x38bdf8,
      launch: { kind: 'side_dungeon', difficultyTier: 2, regionIndex: 1, name: 'Millwatch Cellar' },
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-alden-ranger',
      name: 'Alden',
      title: 'Wounded Watchman',
      pos: { x: 17.5, y: 51.5 },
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
    { id: 'mill-nw-camp', pos: { x: 34.0, y: 26.0 }, radius: 4.0, count: 5, difficultyTier: 2, respawnSeconds: 26 },
    { id: 'mill-sw-camp', pos: { x: 30.0, y: 82.0 }, radius: 4.0, count: 5, difficultyTier: 2, respawnSeconds: 26 },
    { id: 'mill-mid-patrol', pos: { x: 56.0, y: 56.0 }, radius: 4.2, count: 6, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'mill-north-courtyard', pos: { x: 58.0, y: 34.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'mill-south-courtyard', pos: { x: 56.0, y: 78.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'mill-cellar-guard', pos: { x: 81.0, y: 34.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    {
      id: 'mill-named-rare',
      pos: { x: 82.0, y: 85.0 },
      radius: 4.0,
      count: 5,
      difficultyTier: 3,
      respawnSeconds: 45,
      namedRare: { name: 'Captain Morrik, Ironclad', archetype: 'brute' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 33.5, y: 20.5 }, tier: 'standard' },
    { pos: { x: 26.5, y: 88.5 }, tier: 'standard' },
    { pos: { x: 87.5, y: 88.5 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 17.5, y: 49.5, kind: 'campfire', variant: 0 },
    { x: 56.0, y: 38.0, kind: 'cottage', variant: 1 },
    { x: 46.0, y: 74.0, kind: 'cottage', variant: 2 },
    { x: 82.0, y: 26.0, kind: 'brazier', variant: 0 },
    { x: 90.0, y: 26.0, kind: 'brazier', variant: 1 },
    { x: 48.0, y: 78.0, kind: 'monolith', variant: 0 },
    { x: 74.0, y: 56.0, kind: 'brazier', variant: 0 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_dead', [
    { x: 86.0, y: 22.0 },
    { x: 56.0, y: 38.0 },
    { x: 46.0, y: 74.0 },
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
    ...npcs.map((n) => n.pos),
  ]);
  scatterOverworldClutter(tiles, props, 'ruins');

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
    waypoint: { zoneId: 'ruined_watchpost', name: 'Millwatch Gate', pos: { x: 24.0, y: 52.0 } },
    shrines: [
      { kind: 'aegis', pos: { x: 44.0, y: 52.0 } },
      { kind: 'frenzy', pos: { x: 72.0, y: 42.0 } },
      { kind: 'greed', pos: { x: 42.0, y: 76.0 } },
    ],
    obelisks: [
      { pos: { x: 66.0, y: 68.0 } },
    ],
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 86, y: 22 },
    sectors: [],
  };
}

/* ============================================================================
 * 4. MISTFEN BOG (-1, 0) — Tier 2 Marsh Biome with Boardwalks (112x112)
 * ============================================================================ */
function buildMistfenBog(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  // Submerged marsh basin with dry peat islands
  carveOrganicClearing(tiles, 56, 56, 49, 47, 'hazard');
  carveOrganicClearing(tiles, 94, 56, 15, 15, 'floor'); // East entry dry land
  carveOrganicClearing(tiles, 56, 56, 18, 17, 'floor'); // Central fen island
  carveOrganicClearing(tiles, 26, 28, 15, 13, 'floor'); // NW Drowned Ossuary isle
  carveOrganicClearing(tiles, 26, 84, 15, 13, 'floor'); // SW Broodmother web-isle
  carveOrganicClearing(tiles, 60, 94, 15, 13, 'floor'); // South Causeway landing
  carveOrganicClearing(tiles, 64, 22, 14, 11, 'floor'); // North hermit islet
  carveOrganicClearing(tiles, 88, 26, 11, 10, 'floor'); // NE sunken peat bank
  carveOrganicClearing(tiles, 88, 84, 11, 10, 'floor'); // SE reed island

  // Weathered timber boardwalks bridging all marsh islands
  paintRoad(tiles, 109.5, 56, 56, 56, 2.4);
  paintRoad(tiles, 56, 56, 27.0, 29.0, 2.1);
  paintRoad(tiles, 56, 56, 27.0, 83.0, 2.1);
  paintRoad(tiles, 56, 56, 60.0, 109.5, 2.2);
  paintRoad(tiles, 56, 56, 64.0, 23.0, 2.0);
  paintRoad(tiles, 64, 23, 88, 26, 1.7);
  paintRoad(tiles, 60, 94, 88, 84, 1.7);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'east', 56);
  openEdgeThreshold(tiles, 'south', 60);

  const startTile: Vec2 = { x: 104, y: 56 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'mistfen-to-havenbrook',
      direction: 'east',
      label: 'Havenbrook →',
      triggerMin: { x: 107.5, y: 52.5 },
      triggerMax: { x: 111.2, y: 59.5 },
      markerPos: { x: 108.5, y: 56.0 },
      target: { kind: 'overworld', zoneId: 'havenbrook', spawnPos: { x: 7.5, y: 56.0 } },
    },
    {
      id: 'mistfen-to-causeway',
      direction: 'south',
      label: '↓ Sunken Causeway',
      triggerMin: { x: 56.5, y: 107.5 },
      triggerMax: { x: 63.5, y: 111.2 },
      markerPos: { x: 60.0, y: 108.5 },
      target: { kind: 'overworld', zoneId: 'sunken_causeway', spawnPos: { x: 36.0, y: 7.5 } },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'drowned-ossuary',
      name: 'Drowned Ossuary',
      subtitle: '1-Floor Side Dungeon · Tier II',
      pos: { x: 25.0, y: 26.0 },
      color: 0x2dd4bf,
      launch: { kind: 'side_dungeon', difficultyTier: 2, regionIndex: 1, name: 'Drowned Ossuary' },
    },
  ];

  const npcs: WorldNpc[] = [
    {
      id: 'npc-sybil-hermit',
      name: 'Old Sybil',
      title: 'Bog Hermit',
      pos: { x: 64.0, y: 21.0 },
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
    { id: 'bog-center-camp', pos: { x: 55.0, y: 57.0 }, radius: 4.5, count: 6, difficultyTier: 2, respawnSeconds: 26 },
    { id: 'bog-ossuary-guard', pos: { x: 31.0, y: 33.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'bog-south-camp', pos: { x: 60.0, y: 90.0 }, radius: 4.0, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'bog-east-skitters', pos: { x: 86.0, y: 53.0 }, radius: 3.8, count: 5, difficultyTier: 2, respawnSeconds: 26 },
    { id: 'bog-ne-islet', pos: { x: 88.0, y: 26.0 }, radius: 3.6, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    { id: 'bog-se-reeds', pos: { x: 88.0, y: 84.0 }, radius: 3.6, count: 5, difficultyTier: 2, respawnSeconds: 28 },
    {
      id: 'bog-named-rare',
      pos: { x: 26.0, y: 84.0 },
      radius: 4.2,
      count: 6,
      difficultyTier: 3,
      respawnSeconds: 45,
      namedRare: { name: 'Broodmother Vex', archetype: 'skitter' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 68.5, y: 19.5 }, tier: 'standard' },
    { pos: { x: 92.0, y: 24.0 }, tier: 'standard' },
    { pos: { x: 92.0, y: 86.0 }, tier: 'standard' },
    { pos: { x: 21.0, y: 87.0 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 62.5, y: 23.5, kind: 'campfire', variant: 0 },
    { x: 29.0, y: 29.0, kind: 'brazier', variant: 0 },
    { x: 56.0, y: 48.0, kind: 'monolith', variant: 0 },
    { x: 91.0, y: 52.0, kind: 'brazier', variant: 1 },
    { x: 60.0, y: 86.0, kind: 'brazier', variant: 0 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_dead', [
    { x: 25.0, y: 26.0 },
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
    ...npcs.map((n) => n.pos),
  ]);
  scatterOverworldClutter(tiles, props, 'marsh');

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
    waypoint: { zoneId: 'mistfen_bog', name: 'Mistfen Causeway', pos: { x: 92.0, y: 60.0 } },
    shrines: [
      { kind: 'haste', pos: { x: 56.0, y: 52.0 } },
      { kind: 'aegis', pos: { x: 32.0, y: 26.0 } },
      { kind: 'greed', pos: { x: 60.0, y: 96.0 } },
    ],
    obelisks: [
      { pos: { x: 86.0, y: 29.0 } },
      { pos: { x: 86.0, y: 81.0 } },
    ],
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 25, y: 26 },
    sectors: [],
  };
}

/* ============================================================================
 * 5. SUNKEN CAUSEWAY (0, 1) — Tier 3 Flooded Ruins & World Mini-Boss (112x112)
 * ============================================================================ */
function buildSunkenCauseway(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  carveOrganicClearing(tiles, 56, 56, 49, 47, 'hazard');
  carveOrganicClearing(tiles, 36, 18, 15, 13, 'floor'); // NW landing from Mistfen Bog
  carveOrganicClearing(tiles, 76, 18, 15, 13, 'floor'); // NE landing from Whispering Woods
  carveOrganicClearing(tiles, 56, 60, 24, 21, 'floor'); // Grand Sunken Plaza (Colossus arena!)
  carveOrganicClearing(tiles, 22, 78, 14, 12, 'floor'); // SW Relic shrine
  carveOrganicClearing(tiles, 90, 78, 14, 12, 'floor'); // SE Cultist dais
  carveOrganicClearing(tiles, 56, 94, 13, 10, 'floor'); // South sunken terrace

  // Ancient flooded stone causeways linking all landings
  paintRoad(tiles, 36, 2.5, 36, 22, 2.4);
  paintRoad(tiles, 76, 2.5, 76, 22, 2.4);
  paintRoad(tiles, 36, 22, 56, 56, 2.3);
  paintRoad(tiles, 76, 22, 56, 56, 2.3);
  paintRoad(tiles, 56, 60, 23, 78, 2.1);
  paintRoad(tiles, 56, 60, 89, 78, 2.1);
  paintRoad(tiles, 56, 60, 56, 94, 2.0);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'north', 36);
  openEdgeThreshold(tiles, 'north', 76);

  const pillars: Array<[number, number]> = [
    [44, 48], [68, 48], [44, 72], [68, 72],
    [48, 60], [64, 60], [56, 50], [56, 70],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py]?.[px] === 'floor') tiles[py][px] = 'pillar';
  }

  const startTile: Vec2 = { x: 76, y: 8 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'causeway-to-mistfen',
      direction: 'north',
      label: '↑ Mistfen Bog',
      triggerMin: { x: 32.5, y: 0.5 },
      triggerMax: { x: 39.5, y: 4.5 },
      markerPos: { x: 36.0, y: 3.5 },
      target: { kind: 'overworld', zoneId: 'mistfen_bog', spawnPos: { x: 60.0, y: 104.5 } },
    },
    {
      id: 'causeway-to-ashwood',
      direction: 'north',
      label: '↑ Whispering Woods',
      triggerMin: { x: 72.5, y: 0.5 },
      triggerMax: { x: 79.5, y: 4.5 },
      markerPos: { x: 76.0, y: 3.5 },
      target: { kind: 'overworld', zoneId: 'ashwood_road', spawnPos: { x: 52.0, y: 104.5 } },
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    { id: 'cause-nw-camp', pos: { x: 36.0, y: 22.0 }, radius: 4.0, count: 5, difficultyTier: 3, respawnSeconds: 28 },
    { id: 'cause-ne-camp', pos: { x: 76.0, y: 22.0 }, radius: 4.0, count: 5, difficultyTier: 3, respawnSeconds: 28 },
    { id: 'cause-sw-camp', pos: { x: 23.0, y: 78.0 }, radius: 4.0, count: 6, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'cause-se-camp', pos: { x: 89.0, y: 78.0 }, radius: 4.0, count: 6, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'cause-south-terrace', pos: { x: 56.0, y: 92.0 }, radius: 3.8, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    {
      id: 'cause-world-miniboss',
      pos: { x: 56.0, y: 60.0 },
      radius: 4.5,
      count: 5,
      difficultyTier: 4,
      respawnSeconds: 50,
      namedRare: { name: 'Kaelgor, Runestone Colossus', archetype: 'golem' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 18.5, y: 81.0 }, tier: 'ornate' },
    { pos: { x: 93.5, y: 81.0 }, tier: 'ornate' },
    { pos: { x: 56.0, y: 98.0 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 56.0, y: 47.0, kind: 'monolith', variant: 0 },
    { x: 48.0, y: 60.0, kind: 'brazier', variant: 0 },
    { x: 64.0, y: 60.0, kind: 'brazier', variant: 1 },
    { x: 36.0, y: 14.0, kind: 'brazier', variant: 0 },
    { x: 76.0, y: 14.0, kind: 'brazier', variant: 1 },
    { x: 56.0, y: 88.0, kind: 'monolith', variant: 0 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_dead', [
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
  ]);
  scatterOverworldClutter(tiles, props, 'ruins');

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
    waypoint: { zoneId: 'sunken_causeway', name: 'Causeway Landing', pos: { x: 72.0, y: 20.0 } },
    shrines: [
      { kind: 'frenzy', pos: { x: 40.0, y: 22.0 } },
      { kind: 'aegis', pos: { x: 48.0, y: 66.0 } },
      { kind: 'greed', pos: { x: 56.0, y: 90.0 } },
    ],
    obelisks: [
      { pos: { x: 26.0, y: 74.0 } },
      { pos: { x: 86.0, y: 74.0 } },
    ],
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 56, y: 60 },
    sectors: [],
  };
}

/* ============================================================================
 * 6. CRAGSPIRE PASS (0, -1) — Tier 3-4 Highland Crags (112x112)
 * ============================================================================ */
function buildCragspirePass(): WorldMap {
  const { tiles, noise } = makeBaseGrid(OW_SIZE, OW_SIZE);

  // High mountain plateau over abyssal chasms
  carveOrganicClearing(tiles, 56, 56, 48, 46, 'hazard');
  carveOrganicClearing(tiles, 56, 94, 18, 13, 'floor'); // South gate from Havenbrook
  carveOrganicClearing(tiles, 28, 66, 18, 16, 'floor'); // West ridge switchback
  carveOrganicClearing(tiles, 84, 56, 18, 16, 'floor'); // East Cragbreaker overlook
  carveOrganicClearing(tiles, 56, 22, 19, 14, 'floor'); // North Obsidian Vault summit
  carveOrganicClearing(tiles, 26, 30, 12, 10, 'floor'); // NW wind-scoured ledge

  // Mountain switchback road climbing south -> west -> east -> summit
  paintRoad(tiles, 56, 109.5, 56, 90, 2.5);
  paintRoad(tiles, 56, 90, 28, 66, 2.3);
  paintRoad(tiles, 28, 66, 84, 56, 2.3);
  paintRoad(tiles, 84, 56, 56, 22, 2.3);
  paintRoad(tiles, 28, 66, 26, 30, 1.8);
  paintRoad(tiles, 26, 30, 56, 22, 1.8);

  surroundWithWalls(tiles);
  openEdgeThreshold(tiles, 'south', 56);

  const pillars: Array<[number, number]> = [
    [48, 20], [64, 20], [24, 62], [88, 52], [52, 58], [60, 62],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py]?.[px] === 'floor') tiles[py][px] = 'pillar';
  }

  const startTile: Vec2 = { x: 56, y: 104 };
  tiles[startTile.y][startTile.x] = 'start';

  const zoneExits: ZoneExit[] = [
    {
      id: 'cragspire-to-havenbrook',
      direction: 'south',
      label: '↓ Havenbrook',
      triggerMin: { x: 52.5, y: 107.5 },
      triggerMax: { x: 59.5, y: 111.2 },
      markerPos: { x: 56.0, y: 108.5 },
      target: { kind: 'overworld', zoneId: 'havenbrook', spawnPos: { x: 56.0, y: 7.5 } },
    },
  ];

  const dungeonEntrances: DungeonEntrance[] = [
    {
      id: 'obsidian-vault',
      name: 'Obsidian Vault',
      subtitle: '1-Floor Side Dungeon · Tier IV',
      pos: { x: 56.0, y: 17.5 },
      color: 0xf97316,
      launch: { kind: 'side_dungeon', difficultyTier: 4, regionIndex: 2, name: 'Obsidian Vault' },
    },
  ];

  const overworldCamps: OverworldCampDef[] = [
    { id: 'crag-south-camp', pos: { x: 56.0, y: 86.0 }, radius: 4.0, count: 5, difficultyTier: 3, respawnSeconds: 28 },
    { id: 'crag-west-ridge', pos: { x: 28.0, y: 65.0 }, radius: 4.2, count: 6, difficultyTier: 3, respawnSeconds: 28 },
    { id: 'crag-nw-ledge', pos: { x: 26.0, y: 30.0 }, radius: 3.8, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'crag-bridge-guard', pos: { x: 57.0, y: 60.0 }, radius: 3.8, count: 5, difficultyTier: 3, respawnSeconds: 30 },
    { id: 'crag-summit-guard', pos: { x: 56.0, y: 29.0 }, radius: 4.0, count: 6, difficultyTier: 4, respawnSeconds: 30 },
    {
      id: 'crag-named-rare',
      pos: { x: 84.0, y: 56.0 },
      radius: 4.2,
      count: 5,
      difficultyTier: 4,
      respawnSeconds: 50,
      namedRare: { name: 'Varkor, Cragbreaker', archetype: 'brute' },
    },
  ];

  const overworldCaches: OverworldCacheDef[] = [
    { pos: { x: 22.0, y: 71.0 }, tier: 'ornate' },
    { pos: { x: 23.0, y: 26.0 }, tier: 'standard' },
    { pos: { x: 91.0, y: 55.0 }, tier: 'ornate' },
  ];

  const props: MapProp[] = [
    { x: 50.0, y: 23.0, kind: 'brazier', variant: 0 },
    { x: 62.0, y: 23.0, kind: 'brazier', variant: 1 },
    { x: 30.0, y: 56.0, kind: 'monolith', variant: 0 },
    { x: 82.0, y: 48.0, kind: 'campfire', variant: 0 },
    { x: 28.0, y: 34.0, kind: 'brazier', variant: 0 },
  ];

  scatterWoodlandTrees(tiles, props, 'tree_dead', [
    { x: 56.0, y: 17.5 },
    ...overworldCamps.map((c) => c.pos),
    ...overworldCaches.map((c) => c.pos),
    ...zoneExits.map((z) => z.markerPos),
  ]);
  scatterOverworldClutter(tiles, props, 'highlands');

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
    waypoint: { zoneId: 'cragspire_pass', name: 'Cragspire Trailhead', pos: { x: 56.0, y: 96.0 } },
    shrines: [
      { kind: 'haste', pos: { x: 32.0, y: 62.0 } },
      { kind: 'frenzy', pos: { x: 80.0, y: 52.0 } },
      { kind: 'aegis', pos: { x: 52.0, y: 26.0 } },
    ],
    obelisks: [
      { pos: { x: 28.0, y: 34.0 } },
      { pos: { x: 86.0, y: 60.0 } },
    ],
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 56, y: 17 },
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
    defaultSpawn: { x: 56.0, y: 59.0 },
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
    defaultSpawn: { x: 7.0, y: 56.0 },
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
    defaultSpawn: { x: 7.0, y: 56.0 },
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
    defaultSpawn: { x: 104.5, y: 56.0 },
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
    defaultSpawn: { x: 76.0, y: 7.5 },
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
    defaultSpawn: { x: 56.0, y: 104.5 },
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
  // Gracefully reset fog-of-war if save was created on a different grid dimension (e.g. 56x56 -> 112x112)
  const expectedLen = Math.ceil((width * height) / 6);
  if (encoded.length !== expectedLen) {
    return grid;
  }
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

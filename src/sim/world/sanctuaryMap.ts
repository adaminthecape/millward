import { EMPTY_MAP_MOD_SUMMARY } from '../data/mapMods';
import type { MapProp, SanctuaryStation, TileKind, WorldMap, ZoneExit } from '../types';

const SIZE = 26;

/**
 * Handcrafted, walkable isometric camp: The Ashen Sanctuary.
 * Safe central hub with three interactive world stations:
 * - The Waygate (Campaign, Sunken Descent, & Craftable Waystones)
 * - The Forge & Anvil (Inventory, Crafting, & Salvage)
 * - The Ashen Altar (Boss Fragments & Pinnacle Sovereign Summon)
 */
export function createSanctuaryMap(): WorldMap {
  const tiles: TileKind[][] = Array.from({ length: SIZE }, () =>
    Array.from({ length: SIZE }, (): TileKind => 'void'),
  );
  const noise: number[][] = Array.from({ length: SIZE }, (_, y) =>
    Array.from({ length: SIZE }, (_, x) => {
      const v = Math.sin(x * 0.45 + 1.1) * Math.cos(y * 0.42 + 0.7);
      return 0.5 + v * 0.25;
    }),
  );

  const cx = 12.5;
  const cy = 12.5;

  // Sculpt an organic rounded sanctuary courtyard surrounded by cliff walls and abyssal mist
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);
      const wobble = Math.sin(Math.atan2(dy, dx) * 4) * 0.7;

      if (dist + wobble <= 7.4) {
        tiles[y][x] = 'floor';
      } else if (dist + wobble <= 9.2) {
        tiles[y][x] = 'wall';
      } else if (dist + wobble <= 10.6) {
        tiles[y][x] = 'hazard';
      }
    }
  }

  // Flagstone central courtyard & paths leading cleanly to all 3 stations
  const paintPathCircle = (px: number, py: number, r: number) => {
    for (let y = 2; y < SIZE - 2; y++) {
      for (let x = 2; x < SIZE - 2; x++) {
        if (tiles[y][x] === 'floor' && Math.hypot(x + 0.5 - px, y + 0.5 - py) <= r) {
          tiles[y][x] = 'path';
        }
      }
    }
  };
  const paintPathLine = (ax: number, ay: number, bx: number, by: number) => {
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      paintPathCircle(ax + (bx - ax) * t, ay + (by - ay) * t, 1.2);
    }
  };

  paintPathCircle(12.5, 13.5, 2.3); // Central hearth plaza
  paintPathLine(12.5, 13.5, 9.5, 8.5); // To Waygate (NW)
  paintPathLine(12.5, 13.5, 8.5, 14.5); // To Forge (SW)
  paintPathLine(12.5, 13.5, 15.5, 10.5); // To Ashen Altar (NE)
  paintPathCircle(9.5, 8.5, 1.9);
  paintPathCircle(8.5, 14.5, 1.8);
  paintPathCircle(15.5, 10.5, 1.8);

  // Carve the East Gate Road leading out into the Overworld (Ashwood Road)
  for (let y = 12; y <= 14; y++) {
    for (let x = 15; x <= 23; x++) {
      tiles[y][x] = 'path';
    }
  }
  // Frame the East Gate with flanking stone walls
  for (let x = 19; x <= 23; x++) {
    if (tiles[11][x] !== 'floor' && tiles[11][x] !== 'path') tiles[11][x] = 'wall';
    if (tiles[15][x] !== 'floor' && tiles[15][x] !== 'path') tiles[15][x] = 'wall';
  }

  // Architectural framing columns (well clear of walkways)
  const pillars: Array<[number, number]> = [
    [6, 10],
    [13, 6],
    [17, 14],
    [11, 18],
  ];
  for (const [px, py] of pillars) {
    if (tiles[py][px] === 'floor') {
      tiles[py][px] = 'pillar';
    }
  }

  const startTile = { x: 13, y: 14 };
  tiles[startTile.y][startTile.x] = 'start';

  const stations: SanctuaryStation[] = [
    {
      id: 'waygate',
      name: 'The Waygate',
      subtitle: 'Campaign · Descent · Waystones',
      pos: { x: 9.5, y: 8.5 },
      color: 0x8b5cf6,
    },
    {
      id: 'forge',
      name: 'The Ashen Forge',
      subtitle: 'Gear · Crafting · Salvage',
      pos: { x: 8.5, y: 14.5 },
      color: 0xf59e0b,
    },
    {
      id: 'altar',
      name: 'The Ashen Altar',
      subtitle: 'Boss Fragments · Pinnacle Boss',
      pos: { x: 15.5, y: 10.5 },
      color: 0xef4444,
    },
  ];

  // Warm flickering braziers & atmospheric courtyard details
  const props: MapProp[] = [
    { x: 7.5, y: 8.5, kind: 'brazier', variant: 0 },
    { x: 11.5, y: 7.5, kind: 'brazier', variant: 1 },
    { x: 7.5, y: 16.5, kind: 'brazier', variant: 2 },
    { x: 16.5, y: 9.5, kind: 'brazier', variant: 0 },
    { x: 14.5, y: 16.5, kind: 'brazier', variant: 1 },
    { x: 10.5, y: 16.5, kind: 'moss', variant: 0 },
    { x: 15.5, y: 14.5, kind: 'moss', variant: 1 },
    { x: 7.5, y: 11.5, kind: 'rubble', variant: 0 },
    { x: 16.5, y: 12.5, kind: 'rubble', variant: 2 },
    { x: 11.5, y: 11.5, kind: 'cracks', variant: 1 },
    { x: 20.5, y: 11.5, kind: 'brazier', variant: 0 },
    { x: 20.5, y: 15.5, kind: 'brazier', variant: 1 },
  ];

  const zoneExits: ZoneExit[] = [
    {
      id: 'sanctuary-east-gate',
      direction: 'east',
      label: 'Ashwood Road →',
      triggerMin: { x: 21.5, y: 11.5 },
      triggerMax: { x: 24.5, y: 15.5 },
      markerPos: { x: 22.5, y: 13.5 },
      target: {
        kind: 'overworld',
        zoneId: 'ashwood_road',
        spawnPos: { x: 4.5, y: 14.5 },
      },
    },
  ];

  return {
    id: `sanctuary-${Math.floor(Math.random() * 1e6)}`,
    name: 'The Ashen Sanctuary',
    mode: 'sanctuary',
    regionId: 'ashen-ruins',
    regionName: 'Sanctuary Camp · Safe Haven',
    regionIndex: 0,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 1,
    width: SIZE,
    height: SIZE,
    tiles,
    noise,
    props,
    stations,
    zoneExits,
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile: { x: 9, y: 8 },
    sectors: [],
  };
}

import { EMPTY_MAP_MOD_SUMMARY } from '../data/mapMods';
import type { TileKind, Vec2, WorldMap } from '../types';

/**
 * Handcrafted Phase 1 starter courtyard biased SE -> NW.
 * Features rooms, corridors, and pillars to showcase 2:1 isometric depth sorting,
 * A* click-to-move pathfinding, and smooth Left Stick controller navigation.
 */
const LAYOUT: string[] = [
  '############################',
  '#......#.........#.........#',
  '#.P....#....o....#....o....#',
  '#......#.........#.........#',
  '#...o..###...#####...###...#',
  '#............#.............#',
  '#............#.....o.......#',
  '####...####..#.............#',
  '#.........#..####...########',
  '#...o.....#................#',
  '#.........#....o......o....#',
  '#.........#................#',
  '#...###...####.......####..#',
  '#...#........#.......#.....#',
  '#...#...o....#.......#..o..#',
  '#...#........#.......#.....#',
  '#####........###...###.....#',
  '#.......o..................#',
  '#..........................#',
  '#...####....o......o....####',
  '#...#..................#...#',
  '#...#....####..####....#...#',
  '#........#........#........#',
  '#...o....#...o....#....o...#',
  '#........#........#...S....#',
  '#........#........#........#',
  '############################',
];

export function createStarterMap(): WorldMap {
  const height = LAYOUT.length;
  const width = LAYOUT[0].length;

  let startTile: Vec2 = { x: width - 5, y: height - 3 };
  let exitTile: Vec2 = { x: 2, y: 2 };

  const tiles: TileKind[][] = LAYOUT.map((row, y) =>
    row.split('').map((ch, x): TileKind => {
      switch (ch) {
        case '#':
          return 'wall';
        case 'o':
          return 'pillar';
        case 'S':
          startTile = { x, y };
          return 'start';
        case 'P':
          exitTile = { x, y };
          return 'portal';
        case '.':
          return 'floor';
        default:
          return 'void';
      }
    }),
  );

  return {
    id: 'ashen-courtyard-1',
    name: 'Ashen Courtyard',
    mode: 'campaign',
    regionId: 'ashen-ruins',
    regionName: 'Region I · Ashen Ruins',
    regionIndex: 0,
    mapInRegion: 1,
    isBossMap: false,
    mapIndex: 1,
    width,
    height,
    tiles,
    noise: Array.from({ length: height }, () => Array.from({ length: width }, () => 0.5)),
    props: [],
    stations: [],
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile,
    sectors: [],
  };
}

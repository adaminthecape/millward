import { getRegionForMapIndex } from '../data/regions';
import type { SectorInfo, TileKind, Vec2, WorldMap } from '../types';

const SECTOR_GRID = 5; // 5x5 predefined macro-sectors
const SECTOR_SIZE = 7; // 7x7 interior per sector (+ 1-tile shared wall = 8 stride)
const STRIDE = SECTOR_SIZE + 1;

interface Edge {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

function edgeKey(ax: number, ay: number, bx: number, by: number): string {
  if (ax < bx || (ax === bx && ay < by)) return `${ax},${ay}-${bx},${by}`;
  return `${bx},${by}-${ax},${ay}`;
}

/**
 * Generates a larger predefined 5x5-sector map with:
 * - Start in Southeast (4, 4) and Exit Portal in Northwest (0, 0)
 * - Guaranteed SE -> NW main path carved via a NW-biased random walk (~72% N/W, ~28% sidestep)
 * - 3-5 randomized side branches/loops + dead-end alcoves
 * - All unopened chokepoints sealed with 'blocker' rubble/iron grates
 */
export function generateNorthwestMap(mapIndex = 1): WorldMap {
  const width = SECTOR_GRID * STRIDE + 1;
  const height = SECTOR_GRID * STRIDE + 1;

  // Initialize solid walls
  const tiles: TileKind[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, (): TileKind => 'wall'),
  );

  // Carve 5x5 predefined sector interiors with subtle pillar layouts
  for (let gy = 0; gy < SECTOR_GRID; gy++) {
    for (let gx = 0; gx < SECTOR_GRID; gx++) {
      const ox = gx * STRIDE + 1;
      const oy = gy * STRIDE + 1;

      for (let ly = 0; ly < SECTOR_SIZE; ly++) {
        for (let lx = 0; lx < SECTOR_SIZE; lx++) {
          tiles[oy + ly][ox + lx] = 'floor';
        }
      }

      const isStart = gx === SECTOR_GRID - 1 && gy === SECTOR_GRID - 1;
      const isExit = gx === 0 && gy === 0;

      // Predefined architectural pillar patterns (avoiding start & exit centers)
      if (!isStart && !isExit) {
        const pattern = (gx * 3 + gy * 5 + mapIndex) % 4;
        if (pattern === 0) {
          tiles[oy + 3][ox + 3] = 'pillar';
        } else if (pattern === 1) {
          tiles[oy + 1][ox + 1] = 'pillar';
          tiles[oy + 5][ox + 5] = 'pillar';
        } else if (pattern === 2) {
          tiles[oy + 1][ox + 5] = 'pillar';
          tiles[oy + 5][ox + 1] = 'pillar';
        }
      }
    }
  }

  // 1. Carve guaranteed SE (4,4) -> NW (0,0) main path with NW bias
  const openEdges = new Set<string>();
  const mainPathSet = new Set<string>();
  const reachable = new Set<string>();

  let cx = SECTOR_GRID - 1;
  let cy = SECTOR_GRID - 1;
  const startKey = `${cx},${cy}`;
  mainPathSet.add(startKey);
  reachable.add(startKey);

  let guard = 0;
  while ((cx > 0 || cy > 0) && guard++ < 80) {
    const candidates: Array<{ nx: number; ny: number; weight: number }> = [];

    if (cx > 0) candidates.push({ nx: cx - 1, ny: cy, weight: 3.6 }); // West (preferred)
    if (cy > 0) candidates.push({ nx: cx, ny: cy - 1, weight: 3.6 }); // North (preferred)

    // Occasional sidestep (East or South) for interesting bends without looping back to start
    if (cx < SECTOR_GRID - 1 && !mainPathSet.has(`${cx + 1},${cy}`)) {
      candidates.push({ nx: cx + 1, ny: cy, weight: 1.0 });
    }
    if (cy < SECTOR_GRID - 1 && !mainPathSet.has(`${cx},${cy + 1}`)) {
      candidates.push({ nx: cx, ny: cy + 1, weight: 1.0 });
    }

    // Prefer unvisited cells strongly
    const weighted = candidates.map((c) => ({
      ...c,
      weight: mainPathSet.has(`${c.nx},${c.ny}`) ? c.weight * 0.25 : c.weight,
    }));

    const totalWeight = weighted.reduce((sum, c) => sum + c.weight, 0);
    let r = Math.random() * totalWeight;
    let chosen = weighted[0];
    for (const c of weighted) {
      r -= c.weight;
      if (r <= 0) {
        chosen = c;
        break;
      }
    }

    openEdges.add(edgeKey(cx, cy, chosen.nx, chosen.ny));
    cx = chosen.nx;
    cy = chosen.ny;
    mainPathSet.add(`${cx},${cy}`);
    reachable.add(`${cx},${cy}`);
  }

  // 2. Open 5-7 extra side branches / detours / loops off reachable sectors
  const targetExtraBranches = 6 + (mapIndex % 3);
  for (let b = 0; b < targetExtraBranches; b++) {
    const frontier: Edge[] = [];
    for (const key of reachable) {
      const [sx, sy] = key.split(',').map(Number);
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dy] of dirs) {
        const nx = sx + dx;
        const ny = sy + dy;
        if (nx < 0 || ny < 0 || nx >= SECTOR_GRID || ny >= SECTOR_GRID) continue;
        const ek = edgeKey(sx, sy, nx, ny);
        if (openEdges.has(ek)) continue;
        // Prefer expanding into unvisited sectors (creates rewarding detours)
        if (!reachable.has(`${nx},${ny}`)) {
          frontier.push({ ax: sx, ay: sy, bx: nx, by: ny });
        }
      }
    }

    if (frontier.length === 0) break;
    const pick = frontier[Math.floor(Math.random() * frontier.length)];
    openEdges.add(edgeKey(pick.ax, pick.ay, pick.bx, pick.by));
    reachable.add(`${pick.bx},${pick.by}`);
  }

  // Add 1-2 loop connections between already-reachable sectors for flanking routes
  for (let l = 0; l < 2; l++) {
    const loopCandidates: Edge[] = [];
    for (const key of reachable) {
      const [sx, sy] = key.split(',').map(Number);
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const nx = sx + dx;
        const ny = sy + dy;
        if (nx >= SECTOR_GRID || ny >= SECTOR_GRID) continue;
        if (!reachable.has(`${nx},${ny}`)) continue;
        const ek = edgeKey(sx, sy, nx, ny);
        if (!openEdges.has(ek)) {
          loopCandidates.push({ ax: sx, ay: sy, bx: nx, by: ny });
        }
      }
    }
    if (loopCandidates.length === 0) break;
    const pick = loopCandidates[Math.floor(Math.random() * loopCandidates.length)];
    openEdges.add(edgeKey(pick.ax, pick.ay, pick.bx, pick.by));
  }

  // 3. Apply open chokepoints (3 tiles wide) vs blocked chokepoints ('blocker')
  for (let gy = 0; gy < SECTOR_GRID; gy++) {
    for (let gx = 0; gx < SECTOR_GRID; gx++) {
      // Right chokepoint (between gx,gy and gx+1,gy)
      if (gx < SECTOR_GRID - 1) {
        const wallX = (gx + 1) * STRIDE;
        const midY = gy * STRIDE + 4;
        const isOpen = openEdges.has(edgeKey(gx, gy, gx + 1, gy));
        const kind: TileKind = isOpen ? 'floor' : 'blocker';
        tiles[midY - 1][wallX] = kind;
        tiles[midY][wallX] = kind;
        tiles[midY + 1][wallX] = kind;
      }

      // Bottom chokepoint (between gx,gy and gx,gy+1)
      if (gy < SECTOR_GRID - 1) {
        const wallY = (gy + 1) * STRIDE;
        const midX = gx * STRIDE + 4;
        const isOpen = openEdges.has(edgeKey(gx, gy, gx, gy + 1));
        const kind: TileKind = isOpen ? 'floor' : 'blocker';
        tiles[wallY][midX - 1] = kind;
        tiles[wallY][midX] = kind;
        tiles[wallY][midX + 1] = kind;
      }
    }
  }

  // Fill completely unreachable sectors with void/wall so minimap stays clean
  for (let gy = 0; gy < SECTOR_GRID; gy++) {
    for (let gx = 0; gx < SECTOR_GRID; gx++) {
      if (reachable.has(`${gx},${gy}`)) continue;
      const ox = gx * STRIDE + 1;
      const oy = gy * STRIDE + 1;
      for (let ly = 0; ly < SECTOR_SIZE; ly++) {
        for (let lx = 0; lx < SECTOR_SIZE; lx++) {
          tiles[oy + ly][ox + lx] = 'void';
        }
      }
    }
  }

  // Compute BFS distance & degree for each reachable sector
  const distMap = new Map<string, number>();
  const queue: Array<{ gx: number; gy: number }> = [
    { gx: SECTOR_GRID - 1, gy: SECTOR_GRID - 1 },
  ];
  distMap.set(startKey, 0);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curDist = distMap.get(`${cur.gx},${cur.gy}`)!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cur.gx + dx;
      const ny = cur.gy + dy;
      if (nx < 0 || ny < 0 || nx >= SECTOR_GRID || ny >= SECTOR_GRID) continue;
      if (!openEdges.has(edgeKey(cur.gx, cur.gy, nx, ny))) continue;
      const nk = `${nx},${ny}`;
      if (!distMap.has(nk)) {
        distMap.set(nk, curDist + 1);
        queue.push({ gx: nx, gy: ny });
      }
    }
  }

  const sectors: SectorInfo[] = [];
  for (const key of reachable) {
    const [gx, gy] = key.split(',').map(Number);
    let degree = 0;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = gx + dx;
      const ny = gy + dy;
      if (nx >= 0 && ny >= 0 && nx < SECTOR_GRID && ny < SECTOR_GRID) {
        if (openEdges.has(edgeKey(gx, gy, nx, ny))) degree++;
      }
    }

    const isStart = gx === SECTOR_GRID - 1 && gy === SECTOR_GRID - 1;
    const isExit = gx === 0 && gy === 0;

    sectors.push({
      gx,
      gy,
      centerTile: { x: gx * STRIDE + 4, y: gy * STRIDE + 4 },
      onMainPath: mainPathSet.has(key),
      isDeadEnd: degree === 1 && !isStart && !isExit,
      isStart,
      isExit,
      distanceFromStart: distMap.get(key) ?? 0,
    });
  }

  const startTile: Vec2 = {
    x: (SECTOR_GRID - 1) * STRIDE + 4,
    y: (SECTOR_GRID - 1) * STRIDE + 4,
  };
  const exitTile: Vec2 = { x: 4, y: 4 };

  tiles[startTile.y][startTile.x] = 'start';
  tiles[exitTile.y][exitTile.x] = 'portal';

  const { region, regionIndex, mapInRegion, isBossMap } = getRegionForMapIndex(mapIndex);
  const mapTitle = region.mapNames[mapInRegion - 1];

  return {
    id: `map-${mapIndex}-${Math.floor(Math.random() * 1e6)}`,
    name: `${mapTitle}${isBossMap ? ' · Boss' : ''}`,
    regionId: region.id,
    regionName: `Region ${region.roman} · ${region.name}`,
    regionIndex,
    mapInRegion,
    isBossMap,
    mapIndex,
    width,
    height,
    tiles,
    startTile,
    exitTile,
    sectors,
  };
}

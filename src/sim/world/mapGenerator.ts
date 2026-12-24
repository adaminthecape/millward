import { EMPTY_MAP_MOD_SUMMARY, rollMapModifiers } from '../data/mapMods';
import { getRegionForMapIndex, REGIONS } from '../data/regions';
import type {
  MapMode,
  MapModifier,
  MapModSummary,
  MapProp,
  MapPropKind,
  SectorInfo,
  ShrineKind,
  TileKind,
  Vec2,
  WorldMap,
} from '../types';
import { buildElevationGrid } from './iso';
import { isTileWalkable } from './pathfinding';

export interface MapGenOptions {
  mode?: Exclude<MapMode, 'sanctuary'>;
  regionIndexOverride?: number;
  isBossOverride?: boolean;
  customName?: string;
  fixedMods?: MapModifier[];
  fixedSummary?: MapModSummary;
  descentDepth?: number;
  waystoneTier?: number;
}

const MAP_WIDTH = 112;
const MAP_HEIGHT = 112;

interface ChamberNode {
  id: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
  warpAmp: number;
  onMainPath: boolean;
  isStart: boolean;
  isExit: boolean;
  neighbors: number[];
}

/** Fast deterministic 2D hash in [0, 1) */
function hash2d(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth bicubic-like value noise in [0, 1] */
function valueNoise2d(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2d(ix, iy, seed);
  const b = hash2d(ix + 1, iy, seed);
  const c = hash2d(ix, iy + 1, seed);
  const d = hash2d(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** 3-octave fractional Brownian motion in [0, 1] */
function fbm2d(x: number, y: number, seed: number): number {
  const n1 = valueNoise2d(x * 0.14, y * 0.14, seed);
  const n2 = valueNoise2d(x * 0.31, y * 0.31, seed + 101);
  const n3 = valueNoise2d(x * 0.63, y * 0.63, seed + 257);
  return n1 * 0.56 + n2 * 0.29 + n3 * 0.15;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Generates an organic, non-square SE -> NW dungeon/environment map:
 * - Irregular chambers & amphitheaters warped by 2D FBM noise (no grid rooms)
 * - Curved, meandering corridors carved along quadratic Bézier splines
 * - Worn flagstone trail ('path') winding along the main SE -> NW spine
 * - Region-specific environmental hazards (lava chasms, flooded water, abyssal cliffs)
 * - Natural ruined pillars, flickering braziers, rubble, moss, and bone piles
 * - Guaranteed flood-fill connectivity from SE start to NW exit portal
 */
export function generateNorthwestMap(mapIndex = 1, options: MapGenOptions = {}): WorldMap {
  const mode = options.mode ?? 'campaign';
  if (mode === 'pinnacle') {
    return generatePinnacleArena(mapIndex);
  }

  const width = MAP_WIDTH;
  const height = MAP_HEIGHT;
  const seed = Math.floor(Math.random() * 1e6) + mapIndex * 7919;
  const baseInfo = getRegionForMapIndex(mapIndex);
  const regionIndex =
    options.regionIndexOverride !== undefined
      ? ((options.regionIndexOverride % REGIONS.length) + REGIONS.length) % REGIONS.length
      : mode === 'descent'
        ? (Math.floor(((options.descentDepth ?? mapIndex) - 1) / 5) % 2) + 1 // Alternate Sunken Crypt & Obsidian depths
        : baseInfo.regionIndex;
  const region = REGIONS[regionIndex];
  const mapInRegion = baseInfo.mapInRegion;
  const isBossMap = options.isBossOverride ?? baseInfo.isBossMap;
  const isDescent = mode === 'descent';

  // Precompute smooth organic noise field per tile
  const noise: number[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => fbm2d(x, y, seed)),
  );

  // Start with solid rock/wall everywhere
  const tiles: TileKind[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, (): TileKind => 'wall'),
  );

  // 1. Build organic chamber graph from SE (start) to NW (exit/boss arena)
  const nodes: ChamberNode[] = [];
  const addNode = (node: Omit<ChamberNode, 'id' | 'neighbors'>): ChamberNode => {
    const created: ChamberNode = { ...node, id: nodes.length, neighbors: [] };
    nodes.push(created);
    return created;
  };
  const connectNodes = (a: ChamberNode, b: ChamberNode) => {
    if (!a.neighbors.includes(b.id)) a.neighbors.push(b.id);
    if (!b.neighbors.includes(a.id)) b.neighbors.push(a.id);
  };

  const startNode = addNode({
    cx: width - 12,
    cy: height - 12,
    rx: 5.6,
    ry: 5.0,
    angle: randRange(0, Math.PI),
    warpAmp: 0.24,
    onMainPath: true,
    isStart: true,
    isExit: false,
  });

  const exitNode = addNode({
    cx: 12,
    cy: 12,
    rx: isBossMap ? 8.2 : 6.8,
    ry: isBossMap ? 7.4 : 6.2,
    angle: randRange(0, Math.PI),
    warpAmp: 0.2,
    onMainPath: true,
    isStart: false,
    isExit: true,
  });

  // Main SE -> NW spine: 9 organic intermediate chambers along a sweeping S/C curve
  const spineCount = 9;
  const bendSign = Math.random() < 0.5 ? 1 : -1;
  const spineNodes: ChamberNode[] = [startNode];

  for (let i = 1; i <= spineCount; i++) {
    const t = i / (spineCount + 1);
    const baseX = startNode.cx + (exitNode.cx - startNode.cx) * t;
    const baseY = startNode.cy + (exitNode.cy - startNode.cy) * t;

    // Sweeping lateral S-curve perpendicular to the SE->NW diagonal (perp is (+1, -1)/sqrt2)
    const wave = Math.sin(t * Math.PI * 2.15) * 16.5 * bendSign;
    const jitterX = randRange(-4.0, 4.0);
    const jitterY = randRange(-4.0, 4.0);

    const cx = clamp(Math.round(baseX + wave * 0.72 + jitterX), 12, width - 13);
    const cy = clamp(Math.round(baseY - wave * 0.72 + jitterY), 12, height - 13);

    const node = addNode({
      cx,
      cy,
      rx: randRange(4.8, 7.2),
      ry: randRange(4.2, 6.4),
      angle: randRange(0, Math.PI),
      warpAmp: randRange(0.24, 0.36),
      onMainPath: true,
      isStart: false,
      isExit: false,
    });
    connectNodes(spineNodes[spineNodes.length - 1], node);
    spineNodes.push(node);
  }
  connectNodes(spineNodes[spineNodes.length - 1], exitNode);
  spineNodes.push(exitNode);

  // Side detours (6-8 dead-end treasure coves) + up to 4 flanking loop chambers
  const targetDetours = 6 + (mapIndex % 3);
  let detoursAdded = 0;

  for (let attempt = 0; attempt < 96 && detoursAdded < targetDetours; attempt++) {
    // Pick an interior spine node
    const parent = spineNodes[1 + Math.floor(Math.random() * (spineNodes.length - 2))];
    const angle = randRange(0, Math.PI * 2);
    const dist = randRange(15.0, 23.0);
    const cx = clamp(Math.round(parent.cx + Math.cos(angle) * dist), 11, width - 12);
    const cy = clamp(Math.round(parent.cy + Math.sin(angle) * dist), 11, height - 12);

    // Ensure it doesn't overlap existing chambers too closely
    const tooClose = nodes.some((n) => Math.hypot(n.cx - cx, n.cy - cy) < 11.5);
    if (tooClose) continue;

    const cove = addNode({
      cx,
      cy,
      rx: randRange(4.4, 6.2),
      ry: randRange(3.9, 5.6),
      angle: randRange(0, Math.PI),
      warpAmp: randRange(0.26, 0.38),
      onMainPath: false,
      isStart: false,
      isExit: false,
    });
    connectNodes(parent, cove);
    detoursAdded++;
  }

  // Add up to 4 natural flanking loop connections between nearby non-connected chambers
  let loopsAdded = 0;
  for (let i = 0; i < nodes.length && loopsAdded < 4; i++) {
    const a = nodes[i];
    if (a.isStart || a.isExit) continue;
    // Keep at least 3 true dead-ends for Ornate Chests
    const deadEndCount = nodes.filter((n) => !n.isStart && !n.isExit && n.neighbors.length === 1).length;
    if (deadEndCount <= 3) break;

    for (let j = i + 2; j < nodes.length; j++) {
      const b = nodes[j];
      if (b.isStart || b.isExit) continue;
      if (a.neighbors.includes(b.id)) continue;
      const d = Math.hypot(a.cx - b.cx, a.cy - b.cy);
      if (d > 12 && d < 26) {
        connectNodes(a, b);
        loopsAdded++;
        break;
      }
    }
  }

  // 2. Carve organic noise-warped chambers
  const carveChamber = (node: ChamberNode) => {
    const cosA = Math.cos(node.angle);
    const sinA = Math.sin(node.angle);
    const maxR = Math.ceil(Math.max(node.rx, node.ry) * 1.45);
    for (let dy = -maxR; dy <= maxR; dy++) {
      for (let dx = -maxR; dx <= maxR; dx++) {
        const tx = Math.round(node.cx + dx);
        const ty = Math.round(node.cy + dy);
        if (tx < 3 || ty < 3 || tx >= width - 3 || ty >= height - 3) continue;

        const lx = dx * cosA + dy * sinA;
        const ly = -dx * sinA + dy * cosA;
        const normDist = Math.hypot(lx / node.rx, ly / node.ry);

        // Organic radial noise warp so rooms have natural, irregular shapes
        const n = noise[ty][tx];
        const warp = (n - 0.5) * 2 * node.warpAmp;
        if (normDist + warp <= 1.0) {
          tiles[ty][tx] = 'floor';
        }
      }
    }
  };

  for (const node of nodes) {
    carveChamber(node);
  }

  // 3. Carve curved organic corridors (quadratic Bézier splines) + worn main path
  const carvedEdges = new Set<string>();
  const pathCenterPoints: Vec2[] = [];

  const carveBrush = (fx: number, fy: number, radius: number, tileKind: TileKind) => {
    const rCeil = Math.ceil(radius + 1);
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const tx = ix + dx;
        const ty = iy + dy;
        if (tx < 3 || ty < 3 || tx >= width - 3 || ty >= height - 3) continue;
        const d = Math.hypot(tx + 0.5 - fx, ty + 0.5 - fy);
        const edgeJitter = (noise[ty][tx] - 0.5) * 0.85;
        if (d + edgeJitter <= radius) {
          if (tileKind === 'path') {
            if (tiles[ty][tx] === 'floor') {
              tiles[ty][tx] = 'path';
            }
          } else {
            tiles[ty][tx] = tileKind;
          }
        }
      }
    }
  };

  for (const a of nodes) {
    for (const bId of a.neighbors) {
      const key = a.id < bId ? `${a.id}-${bId}` : `${bId}-${a.id}`;
      if (carvedEdges.has(key)) continue;
      carvedEdges.add(key);

      const b = nodes[bId];
      const dx = b.cx - a.cx;
      const dy = b.cy - a.cy;
      const dist = Math.hypot(dx, dy);
      const nx = -dy / (dist || 1);
      const ny = dx / (dist || 1);

      // Curve control point offset perpendicular to the segment
      const curveOffset = randRange(-6.2, 6.2);
      const ctrlX = (a.cx + b.cx) * 0.5 + nx * curveOffset;
      const ctrlY = (a.cy + b.cy) * 0.5 + ny * curveOffset;

      const isSpineEdge = a.onMainPath && b.onMainPath;
      const steps = Math.max(24, Math.ceil(dist * 3));

      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const inv = 1 - t;
        const px = inv * inv * a.cx + 2 * inv * t * ctrlX + t * t * b.cx;
        const py = inv * inv * a.cy + 2 * inv * t * ctrlY + t * t * b.cy;

        const widthWave = Math.sin(t * Math.PI * 3 + a.id) * 0.4;
        const baseWidth = isDescent
          ? isSpineEdge
            ? 2.25
            : 1.9
          : isSpineEdge
            ? 2.7
            : 2.25;
        const corridorRadius = baseWidth + widthWave;
        carveBrush(px, py, corridorRadius, 'floor');

        if (isSpineEdge) {
          pathCenterPoints.push({ x: px, y: py });
        }
      }
    }
  }

  // 4. Gentle cellular-automata smoothing (2 passes) to eliminate 1-tile spikes
  for (let pass = 0; pass < 2; pass++) {
    const next = tiles.map((row) => [...row]);
    for (let y = 3; y < height - 3; y++) {
      for (let x = 3; x < width - 3; x++) {
        let floorNeighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (tiles[y + dy][x + dx] === 'floor') floorNeighbors++;
          }
        }
        if (tiles[y][x] === 'wall' && floorNeighbors >= 6) {
          next[y][x] = 'floor';
        } else if (tiles[y][x] === 'floor' && floorNeighbors <= 1) {
          next[y][x] = 'wall';
        }
      }
    }
    for (let y = 3; y < height - 3; y++) {
      for (let x = 3; x < width - 3; x++) {
        tiles[y][x] = next[y][x];
      }
    }
  }

  // 5. Paint worn stone flagstone trail ('path') along the main SE -> NW spine & chamber centers
  for (const pt of pathCenterPoints) {
    carveBrush(pt.x, pt.y, 1.15, 'path');
  }
  for (const node of nodes) {
    if (node.onMainPath || node.isStart || node.isExit) {
      carveBrush(node.cx, node.cy, node.isExit ? 2.4 : 1.6, 'path');
    }
  }

  // 6. Place organic ruined pillars / rock outcrops in wide chambers (never blocking paths)
  for (const node of nodes) {
    if (node.isStart) continue;
    const pillarCount = node.isExit ? 4 : node.rx >= 4.0 ? 2 : 1;

    if (node.isExit) {
      // Ring of 4 weathered arena columns framing the NW portal / boss chamber
      const ringDist = Math.min(node.rx, node.ry) * 0.62;
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2 + Math.PI / 4;
        const px = Math.round(node.cx + Math.cos(ang) * ringDist);
        const py = Math.round(node.cy + Math.sin(ang) * ringDist);
        if (isClearForPillar(tiles, px, py)) {
          tiles[py][px] = 'pillar';
        }
      }
    } else {
      for (let p = 0; p < pillarCount; p++) {
        const ang = randRange(0, Math.PI * 2);
        const dist = randRange(1.8, Math.min(node.rx, node.ry) * 0.65);
        const px = Math.round(node.cx + Math.cos(ang) * dist);
        const py = Math.round(node.cy + Math.sin(ang) * dist);
        if (isClearForPillar(tiles, px, py) && tiles[py][px] !== 'path') {
          tiles[py][px] = 'pillar';
        }
      }
    }
  }

  // 7. Guarantee connectivity via BFS flood-fill from startTile
  const startTile: Vec2 = { x: Math.round(startNode.cx), y: Math.round(startNode.cy) };
  const exitTile: Vec2 = { x: Math.round(exitNode.cx), y: Math.round(exitNode.cy) };
  tiles[startTile.y][startTile.x] = 'floor';
  tiles[exitTile.y][exitTile.x] = 'floor';

  const reachableTiles = floodFillWalkable(tiles, startTile);

  // If any chamber center wasn't reached, force-carve a connecting path
  for (const node of nodes) {
    const nx = Math.round(node.cx);
    const ny = Math.round(node.cy);
    if (!reachableTiles.has(ny * width + nx)) {
      let curX = nx;
      let curY = ny;
      while (curX !== startTile.x || curY !== startTile.y) {
        carveBrush(curX, curY, 1.8, 'floor');
        if (curX < startTile.x) curX++;
        else if (curX > startTile.x) curX--;
        if (curY < startTile.y) curY++;
        else if (curY > startTile.y) curY--;
      }
    }
  }

  // Re-run flood fill and seal off any tiny disconnected floor islands
  const finalReachable = floodFillWalkable(tiles, startTile);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isTileWalkable(tiles[y][x]) && !finalReachable.has(y * width + x)) {
        tiles[y][x] = 'wall';
      }
    }
  }

  // 8. Sculpt outer walls, environmental hazards (lava/water/abyss), and void
  // Compute minimum Chebyshev distance from each wall tile to any walkable tile
  const distToFloor: number[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => 99),
  );
  const bfsQueue: Array<[number, number]> = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isTileWalkable(tiles[y][x])) {
        distToFloor[y][x] = 0;
        bfsQueue.push([x, y]);
      }
    }
  }
  let head = 0;
  while (head < bfsQueue.length) {
    const [cx, cy] = bfsQueue[head++];
    const cd = distToFloor[cy][cx];
    if (cd >= 4) continue;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        if (distToFloor[ny][nx] > cd + 1) {
          distToFloor[ny][nx] = cd + 1;
          bfsQueue.push([nx, ny]);
        }
      }
    }
  }

  const hasLiquidHazard = region.palette.hazardStyle === 'lava' || region.palette.hazardStyle === 'water';

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (tiles[y][x] !== 'wall') continue;
      const d = distToFloor[y][x];
      const n = noise[y][x];

      if (d === 1) {
        // Immediate border around walkable area:
        // In Lava (Obsidian Citadel) and Water (Sunken Crypt), ~38% of smooth-noise stretches
        // open directly onto glowing lava chasms or flooded crypt pools instead of walls!
        if (hasLiquidHazard && n < 0.42) {
          tiles[y][x] = 'hazard';
        } else {
          tiles[y][x] = 'wall';
        }
      } else if (d === 2) {
        if (hasLiquidHazard && n < 0.56) {
          tiles[y][x] = 'hazard';
        } else if (n > 0.44) {
          tiles[y][x] = 'wall';
        } else {
          tiles[y][x] = region.palette.hazardStyle === 'abyss' ? 'hazard' : 'void';
        }
      } else if (d === 3) {
        if (hasLiquidHazard && n < 0.58) {
          tiles[y][x] = 'hazard';
        } else if (region.palette.hazardStyle === 'abyss' && n < 0.42) {
          tiles[y][x] = 'hazard';
        } else {
          tiles[y][x] = 'void';
        }
      } else {
        tiles[y][x] = 'void';
      }
    }
  }

  // Mark start & exit tiles
  tiles[startTile.y][startTile.x] = 'start';
  tiles[exitTile.y][exitTile.x] = 'portal';

  // 9. Populate atmospheric non-blocking environmental props (braziers, rubble, moss, cracks, bones)
  const props = generateMapProps(tiles, noise, nodes, startTile, exitTile, region.palette.hazardStyle);

  // 9b. Place interactive Shrines (2-3) and Cursed Obelisks (1-2) in interior chambers
  const interiorNodes = nodes.filter((n) => !n.isStart && !n.isExit);
  const shuffledInterior = [...interiorNodes].sort(() => Math.random() - 0.5);
  const shrineKinds: ShrineKind[] = ['haste', 'frenzy', 'aegis', 'greed'].sort(
    () => Math.random() - 0.5,
  ) as ShrineKind[];
  const shrines: Array<{ kind: ShrineKind; pos: Vec2 }> = [];
  const obelisks: Array<{ pos: Vec2 }> = [];

  const pickWalkableNear = (cx: number, cy: number): Vec2 | null => {
    const baseX = Math.round(cx);
    const baseY = Math.round(cy);
    for (let r = 0; r <= 3; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const tx = baseX + dx;
          const ty = baseY + dy;
          if (tx < 2 || ty < 2 || tx >= width - 2 || ty >= height - 2) continue;
          if (!isTileWalkable(tiles[ty][tx])) continue;
          if (tx === startTile.x && ty === startTile.y) continue;
          if (tx === exitTile.x && ty === exitTile.y) continue;
          return { x: tx + 0.5, y: ty + 0.5 };
        }
      }
    }
    return null;
  };

  const targetShrines = Math.min(3, Math.max(2, Math.floor(interiorNodes.length / 4)));
  const targetObelisks = Math.min(4, Math.max(2, Math.floor(interiorNodes.length / 3)));
  let nodeCursor = 0;

  for (let i = 0; i < targetShrines && nodeCursor < shuffledInterior.length; i++, nodeCursor++) {
    const node = shuffledInterior[nodeCursor];
    const spot = pickWalkableNear(node.cx, node.cy);
    if (spot) {
      shrines.push({ kind: shrineKinds[i % shrineKinds.length], pos: spot });
    }
  }
  for (let attempt = 0; attempt < targetObelisks * 40 && obelisks.length < targetObelisks; attempt++) {
    const rx = 3 + Math.floor(Math.random() * Math.max(1, width - 6));
    const ry = 3 + Math.floor(Math.random() * Math.max(1, height - 6));
    if (!isTileWalkable(tiles[ry]?.[rx])) continue;
    const spot = { x: rx + 0.5, y: ry + 0.5 };
    if (Math.hypot(spot.x - (startTile.x + 0.5), spot.y - (startTile.y + 0.5)) < 6.5) continue;
    if (Math.hypot(spot.x - (exitTile.x + 0.5), spot.y - (exitTile.y + 0.5)) < 6.5) continue;
    const tooCloseToPoi =
      shrines.some((s) => Math.hypot(s.pos.x - spot.x, s.pos.y - spot.y) < 5.5) ||
      obelisks.some((o) => Math.hypot(o.pos.x - spot.x, o.pos.y - spot.y) < 7.0);
    if (tooCloseToPoi) continue;
    obelisks.push({ pos: spot });
  }

  // 10. Compute BFS sector distances for enemySpawner.ts
  const sectorDist = new Map<number, number>();
  const sQueue: number[] = [startNode.id];
  sectorDist.set(startNode.id, 0);
  while (sQueue.length > 0) {
    const cur = sQueue.shift()!;
    const cd = sectorDist.get(cur)!;
    for (const nb of nodes[cur].neighbors) {
      if (!sectorDist.has(nb)) {
        sectorDist.set(nb, cd + 1);
        sQueue.push(nb);
      }
    }
  }

  const sectors: SectorInfo[] = nodes.map((node) => ({
    gx: Math.floor(node.cx / 10),
    gy: Math.floor(node.cy / 10),
    centerTile: { x: Math.round(node.cx), y: Math.round(node.cy) },
    onMainPath: node.onMainPath,
    isDeadEnd: node.neighbors.length === 1 && !node.isStart && !node.isExit,
    isStart: node.isStart,
    isExit: node.isExit,
    distanceFromStart: sectorDist.get(node.id) ?? 1,
  }));

  const defaultTitle =
    mode === 'descent'
      ? `Sunken Descent · Depth ${options.descentDepth ?? mapIndex}`
      : mode === 'waystone'
        ? `Tier ${options.waystoneTier ?? mapIndex} ${region.mapNames[mapInRegion - 1]}`
        : region.mapNames[mapInRegion - 1];
  const mapTitle = options.customName ?? defaultTitle;
  const rolled =
    options.fixedMods && options.fixedSummary
      ? { mods: options.fixedMods, summary: options.fixedSummary }
      : rollMapModifiers(mapIndex);

  const regionBanner =
    mode === 'descent'
      ? `Sunken Descent · ${region.name}`
      : mode === 'waystone'
        ? `Waystone T${options.waystoneTier ?? mapIndex} · ${region.name}`
        : `Region ${region.roman} · ${region.name}`;

  return {
    id: `map-${mode}-${mapIndex}-${Math.floor(Math.random() * 1e6)}`,
    name: `${mapTitle}${isBossMap ? ' · Boss' : ''}`,
    mode,
    regionId: region.id,
    regionName: regionBanner,
    regionIndex,
    mapInRegion,
    isBossMap,
    mapIndex,
    descentDepth: options.descentDepth,
    waystoneTier: options.waystoneTier,
    width,
    height,
    tiles,
    noise,
    elevation: buildElevationGrid(tiles, noise),
    props,
    stations: [],
    shrines,
    obelisks,
    mapMods: rolled.mods,
    modSummary: rolled.summary,
    startTile,
    exitTile,
    sectors,
  };
}

/**
 * Generates The Sovereign's Crucible: a dramatic volcanic obsidian amphitheater
 * surrounded by molten lava for the Pinnacle Boss encounter.
 */
function generatePinnacleArena(mapIndex: number): WorldMap {
  const size = 34;
  const regionIndex = 2; // Obsidian Citadel volcanic theme
  const region = REGIONS[regionIndex];
  const tiles: TileKind[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, (): TileKind => 'hazard'),
  );
  const noise: number[][] = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => fbm2d(x, y, 99173 + mapIndex)),
  );

  const cx = size / 2;
  const cy = size / 2;

  for (let y = 2; y < size - 2; y++) {
    for (let x = 2; x < size - 2; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const warp = (noise[y][x] - 0.5) * 1.4;
      if (d + warp <= 10.6) {
        tiles[y][x] = d <= 4.2 ? 'path' : 'floor';
      } else if (d + warp >= 13.8) {
        tiles[y][x] = 'void';
      }
    }
  }

  // Grand SE entrance bridge leading into the Crucible
  for (let i = 0; i <= 6; i++) {
    const bx = Math.round(cx + 6 + i * 0.65);
    const by = Math.round(cy + 6 + i * 0.65);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = clamp(bx + dx, 2, size - 3);
        const ty = clamp(by + dy, 2, size - 3);
        tiles[ty][tx] = 'path';
      }
    }
  }

  // 4 monumental arena pillars
  const pillarOffsets: Array<[number, number]> = [
    [-5, -5],
    [5, -5],
    [-5, 5],
    [5, 5],
  ];
  for (const [ox, oy] of pillarOffsets) {
    tiles[Math.round(cy + oy)][Math.round(cx + ox)] = 'pillar';
  }

  const startTile: Vec2 = { x: Math.round(cx + 8), y: Math.round(cy + 8) };
  const exitTile: Vec2 = { x: Math.round(cx - 5), y: Math.round(cy - 5) };
  tiles[startTile.y][startTile.x] = 'start';
  tiles[exitTile.y][exitTile.x] = 'portal';

  const props: MapProp[] = [
    { x: cx - 7, y: cy, kind: 'brazier', variant: 0 },
    { x: cx + 7, y: cy, kind: 'brazier', variant: 1 },
    { x: cx, y: cy - 7, kind: 'brazier', variant: 2 },
    { x: cx, y: cy + 7, kind: 'brazier', variant: 0 },
    { x: cx - 3, y: cy + 3, kind: 'cracks', variant: 0 },
    { x: cx + 3, y: cy - 3, kind: 'cracks', variant: 2 },
  ];

  const sectors: SectorInfo[] = [
    {
      gx: 1,
      gy: 1,
      centerTile: { x: Math.round(cx), y: Math.round(cy) },
      onMainPath: true,
      isDeadEnd: false,
      isStart: false,
      isExit: true,
      distanceFromStart: 4,
    },
  ];

  return {
    id: `pinnacle-${Math.floor(Math.random() * 1e6)}`,
    name: "The Sovereign's Crucible · Pinnacle",
    mode: 'pinnacle',
    regionId: region.id,
    regionName: 'Pinnacle Encounter · Obsidian Core',
    regionIndex,
    mapInRegion: 2,
    isBossMap: true,
    mapIndex: Math.max(8, mapIndex),
    width: size,
    height: size,
    tiles,
    noise,
    elevation: buildElevationGrid(tiles, noise),
    props,
    stations: [],
    mapMods: [],
    modSummary: { ...EMPTY_MAP_MOD_SUMMARY },
    startTile,
    exitTile,
    sectors,
  };
}

/** Check if (x, y) has a full 3x3 walkable neighborhood so a pillar never blocks a corridor */
function isClearForPillar(tiles: TileKind[][], x: number, y: number): boolean {
  const h = tiles.length;
  const w = tiles[0].length;
  if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!isTileWalkable(tiles[y + dy][x + dx])) return false;
    }
  }
  return true;
}

function floodFillWalkable(tiles: TileKind[][], start: Vec2): Set<number> {
  const h = tiles.length;
  const w = tiles[0].length;
  const visited = new Set<number>();
  const queue: Vec2[] = [start];
  visited.add(start.y * w + start.x);

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const k = ny * w + nx;
      if (visited.has(k)) continue;
      if (!isTileWalkable(tiles[ny][nx])) continue;
      visited.add(k);
      queue.push({ x: nx, y: ny });
    }
  }
  return visited;
}

function generateMapProps(
  tiles: TileKind[][],
  noise: number[][],
  nodes: ChamberNode[],
  startTile: Vec2,
  exitTile: Vec2,
  hazardStyle: 'abyss' | 'water' | 'lava',
): MapProp[] {
  const props: MapProp[] = [];
  const h = tiles.length;
  const w = tiles[0].length;
  const occupied = new Set<string>();

  const tryAddProp = (x: number, y: number, kind: MapPropKind, variant: number, scale = 1) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 1 || iy < 1 || ix >= w - 1 || iy >= h - 1) return false;
    if (!isTileWalkable(tiles[iy][ix])) return false;
    if (ix === startTile.x && iy === startTile.y) return false;
    if (ix === exitTile.x && iy === exitTile.y) return false;
    const key = `${ix},${iy}`;
    if (occupied.has(key)) return false;
    occupied.add(key);
    props.push({ x: ix + 0.5, y: iy + 0.5, kind, variant, scale });
    return true;
  };

  // Place warm flickering braziers flanking each chamber & exit arena
  for (const node of nodes) {
    const brazierCount = node.isExit ? 4 : node.isStart ? 2 : 1;
    for (let i = 0; i < brazierCount; i++) {
      const ang = node.isExit
        ? (i * Math.PI) / 2
        : node.isStart
          ? i * Math.PI + Math.PI * 0.25
          : randRange(0, Math.PI * 2);
      const dist = node.isExit ? 2.8 : randRange(2.1, Math.min(node.rx, node.ry) * 0.78);
      const bx = Math.round(node.cx + Math.cos(ang) * dist);
      const by = Math.round(node.cy + Math.sin(ang) * dist);
      tryAddProp(bx, by, 'brazier', i % 3);
    }
  }

  // Scatter ground decals (rubble near walls, moss/crystals, cracks, bones)
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const kind = tiles[y][x];
      if (kind !== 'floor' && kind !== 'path') continue;

      // Check if adjacent to a wall/pillar
      const nearWall =
        tiles[y - 1][x] === 'wall' ||
        tiles[y + 1][x] === 'wall' ||
        tiles[y][x - 1] === 'wall' ||
        tiles[y][x + 1] === 'wall' ||
        tiles[y - 1][x] === 'pillar' ||
        tiles[y + 1][x] === 'pillar';

      const r = Math.random();
      const n = noise[y][x];

      if (nearWall && r < 0.16) {
        if (hazardStyle === 'water' && n > 0.52) {
          tryAddProp(x, y, 'crystal', Math.floor(Math.random() * 3));
        } else if (r < 0.09) {
          tryAddProp(x, y, 'rubble', Math.floor(Math.random() * 4));
        } else {
          tryAddProp(x, y, 'moss', Math.floor(Math.random() * 3));
        }
      } else if (kind === 'floor' && r < 0.065) {
        if (hazardStyle === 'lava') {
          tryAddProp(x, y, r < 0.04 ? 'cracks' : 'rubble', Math.floor(Math.random() * 3));
        } else if (hazardStyle === 'water') {
          tryAddProp(x, y, r < 0.04 ? 'moss' : 'bones', Math.floor(Math.random() * 3));
        } else {
          tryAddProp(x, y, r < 0.03 ? 'cracks' : r < 0.05 ? 'moss' : 'bones', Math.floor(Math.random() * 3));
        }
      }
    }
  }

  return props;
}

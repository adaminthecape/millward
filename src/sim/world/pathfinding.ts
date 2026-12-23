import type { TileKind, Vec2, WorldMap } from '../types';

export function isTileWalkable(kind: TileKind): boolean {
  return kind === 'floor' || kind === 'path' || kind === 'start' || kind === 'portal';
}

export function isCellWalkable(map: WorldMap, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return isTileWalkable(map.tiles[ty][tx]);
}

/** Find the closest walkable tile to (tx, ty) within a small search radius */
export function findNearestWalkable(
  map: WorldMap,
  tx: number,
  ty: number,
  maxRadius = 4,
): Vec2 | null {
  const cx = Math.max(0, Math.min(map.width - 1, Math.floor(tx)));
  const cy = Math.max(0, Math.min(map.height - 1, Math.floor(ty)));
  if (isCellWalkable(map, cx, cy)) return { x: cx, y: cy };

  let best: Vec2 | null = null;
  let bestDist = Infinity;

  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!isCellWalkable(map, nx, ny)) continue;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          best = { x: nx, y: ny };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

const DIRS: ReadonlyArray<{ dx: number; dy: number; cost: number }> = [
  { dx: 1, dy: 0, cost: 1 },
  { dx: -1, dy: 0, cost: 1 },
  { dx: 0, dy: 1, cost: 1 },
  { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 1, cost: Math.SQRT2 },
  { dx: -1, dy: 1, cost: Math.SQRT2 },
  { dx: 1, dy: -1, cost: Math.SQRT2 },
  { dx: -1, dy: -1, cost: Math.SQRT2 },
];

/** Lightweight binary min-heap keyed by A* f-score (zero object churn per pop) */
class MinHeap {
  private keys: number[] = [];
  private scores: number[] = [];

  get size(): number {
    return this.keys.length;
  }

  push(key: number, score: number): void {
    const keys = this.keys;
    const scores = this.scores;
    let i = keys.length;
    keys.push(key);
    scores.push(score);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (scores[parent] <= score) break;
      keys[i] = keys[parent];
      scores[i] = scores[parent];
      i = parent;
    }
    keys[i] = key;
    scores[i] = score;
  }

  pop(): number {
    const keys = this.keys;
    const scores = this.scores;
    const top = keys[0];
    const lastKey = keys.pop()!;
    const lastScore = scores.pop()!;
    const len = keys.length;
    if (len > 0) {
      let i = 0;
      const half = len >> 1;
      while (i < half) {
        let child = (i << 1) + 1;
        const right = child + 1;
        if (right < len && scores[right] < scores[child]) {
          child = right;
        }
        if (lastScore <= scores[child]) break;
        keys[i] = keys[child];
        scores[i] = scores[child];
        i = child;
      }
      keys[i] = lastKey;
      scores[i] = lastScore;
    }
    return top;
  }
}

function octileHeuristic(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

/** Check clear walkable line between two world-tile positions (for path smoothing) */
function hasClearLine(map: WorldMap, a: Vec2, b: Vec2): boolean {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(2, Math.ceil(dist * 4));
  const margin = 0.24;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = a.x + (b.x - a.x) * t;
    const py = a.y + (b.y - a.y) * t;
    if (
      !isCellWalkable(map, Math.floor(px - margin), Math.floor(py - margin)) ||
      !isCellWalkable(map, Math.floor(px + margin), Math.floor(py - margin)) ||
      !isCellWalkable(map, Math.floor(px - margin), Math.floor(py + margin)) ||
      !isCellWalkable(map, Math.floor(px + margin), Math.floor(py + margin))
    ) {
      return false;
    }
  }
  return true;
}

/**
 * A* pathfinding from start world-tile position to goal world-tile position.
 * Uses a binary min-heap + flat typed arrays so 112x112+ maps stay sub-millisecond.
 * Returns a smoothed list of waypoints (tile-space coordinates).
 */
export function findPath(map: WorldMap, start: Vec2, goal: Vec2): Vec2[] {
  const startCell = findNearestWalkable(map, start.x, start.y, 2);
  const goalCell = findNearestWalkable(map, goal.x, goal.y, 4);
  if (!startCell || !goalCell) return [];

  // Exact goal point inside goalCell if original goal was walkable, otherwise center of nearest walkable
  const exactGoal: Vec2 = isCellWalkable(map, Math.floor(goal.x), Math.floor(goal.y))
    ? { x: goal.x, y: goal.y }
    : { x: goalCell.x + 0.5, y: goalCell.y + 0.5 };

  if (startCell.x === goalCell.x && startCell.y === goalCell.y) {
    return [exactGoal];
  }

  // Fast direct-line check
  if (hasClearLine(map, start, exactGoal)) {
    return [exactGoal];
  }

  const width = map.width;
  const totalCells = width * map.height;
  const gScore = new Float32Array(totalCells);
  gScore.fill(Infinity);
  const parent = new Int32Array(totalCells);
  parent.fill(-1);
  const closed = new Uint8Array(totalCells);

  const startKey = startCell.y * width + startCell.x;
  const goalKey = goalCell.y * width + goalCell.x;

  const open = new MinHeap();
  gScore[startKey] = 0;
  open.push(startKey, octileHeuristic(startCell.x, startCell.y, goalCell.x, goalCell.y));

  let foundKey = -1;
  let bestFallbackKey = startKey;
  let bestFallbackH = octileHeuristic(startCell.x, startCell.y, goalCell.x, goalCell.y);
  let iterations = 0;
  // Cap iterations so even huge maps never stutter on unreachable clicks
  const maxIterations = Math.min(totalCells, 4500);

  while (open.size > 0 && iterations++ < maxIterations) {
    const cKey = open.pop();
    if (closed[cKey]) continue;
    closed[cKey] = 1;

    if (cKey === goalKey) {
      foundKey = cKey;
      break;
    }

    const cx = cKey % width;
    const cy = (cKey - cx) / width;
    const h = octileHeuristic(cx, cy, goalCell.x, goalCell.y);
    if (h < bestFallbackH) {
      bestFallbackH = h;
      bestFallbackKey = cKey;
    }

    const currentG = gScore[cKey];

    for (const dir of DIRS) {
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (!isCellWalkable(map, nx, ny)) continue;

      // Prevent diagonal corner cutting
      if (dir.dx !== 0 && dir.dy !== 0) {
        if (
          !isCellWalkable(map, cx + dir.dx, cy) ||
          !isCellWalkable(map, cx, cy + dir.dy)
        ) {
          continue;
        }
      }

      const nKey = ny * width + nx;
      if (closed[nKey]) continue;

      const tentativeG = currentG + dir.cost;
      if (tentativeG < gScore[nKey]) {
        gScore[nKey] = tentativeG;
        parent[nKey] = cKey;
        open.push(nKey, tentativeG + octileHeuristic(nx, ny, goalCell.x, goalCell.y));
      }
    }
  }

  const endKey = foundKey !== -1 ? foundKey : bestFallbackKey !== startKey ? bestFallbackKey : -1;
  if (endKey === -1) return [];

  const rawPoints: Vec2[] = [];
  let cur = endKey;
  while (cur !== -1) {
    const x = cur % width;
    const y = (cur - x) / width;
    rawPoints.push({ x: x + 0.5, y: y + 0.5 });
    cur = parent[cur];
  }
  rawPoints.reverse();
  rawPoints[0] = start;
  if (foundKey !== -1) {
    rawPoints[rawPoints.length - 1] = exactGoal;
  }

  // String-pull smoothing
  const smoothed: Vec2[] = [];
  let anchorIdx = 0;
  while (anchorIdx < rawPoints.length - 1) {
    let furthest = anchorIdx + 1;
    for (let i = rawPoints.length - 1; i > anchorIdx + 1; i--) {
      if (hasClearLine(map, rawPoints[anchorIdx], rawPoints[i])) {
        furthest = i;
        break;
      }
    }
    smoothed.push(rawPoints[furthest]);
    anchorIdx = furthest;
  }

  return smoothed;
}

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

interface Node {
  x: number;
  y: number;
  g: number;
  f: number;
  parent: Node | null;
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

  const key = (x: number, y: number) => y * map.width + x;
  const open: Node[] = [];
  const gScore = new Map<number, number>();
  const closed = new Set<number>();

  const startNode: Node = {
    x: startCell.x,
    y: startCell.y,
    g: 0,
    f: octileHeuristic(startCell.x, startCell.y, goalCell.x, goalCell.y),
    parent: null,
  };
  open.push(startNode);
  gScore.set(key(startCell.x, startCell.y), 0);

  let found: Node | null = null;
  let iterations = 0;
  const maxIterations = map.width * map.height * 2;

  while (open.length > 0 && iterations++ < maxIterations) {
    // Find lowest f
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const current = open.splice(bestIdx, 1)[0];
    const cKey = key(current.x, current.y);
    if (closed.has(cKey)) continue;
    closed.add(cKey);

    if (current.x === goalCell.x && current.y === goalCell.y) {
      found = current;
      break;
    }

    for (const dir of DIRS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (!isCellWalkable(map, nx, ny)) continue;

      // Prevent diagonal corner cutting
      if (dir.dx !== 0 && dir.dy !== 0) {
        if (
          !isCellWalkable(map, current.x + dir.dx, current.y) ||
          !isCellWalkable(map, current.x, current.y + dir.dy)
        ) {
          continue;
        }
      }

      const nKey = key(nx, ny);
      if (closed.has(nKey)) continue;

      const tentativeG = current.g + dir.cost;
      const prevG = gScore.get(nKey);
      if (prevG === undefined || tentativeG < prevG) {
        gScore.set(nKey, tentativeG);
        open.push({
          x: nx,
          y: ny,
          g: tentativeG,
          f: tentativeG + octileHeuristic(nx, ny, goalCell.x, goalCell.y),
          parent: current,
        });
      }
    }
  }

  if (!found) return [];

  const rawPoints: Vec2[] = [];
  let cur: Node | null = found;
  while (cur) {
    rawPoints.push({ x: cur.x + 0.5, y: cur.y + 0.5 });
    cur = cur.parent;
  }
  rawPoints.reverse();
  rawPoints[0] = start;
  rawPoints[rawPoints.length - 1] = exactGoal;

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

import type { TileKind, Vec2, WorldMap } from '../types';

/** Standardized 2:1 dimetric tile dimensions in logical pixels */
export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;
export const HALF_TILE_W = TILE_WIDTH / 2;
export const HALF_TILE_H = TILE_HEIGHT / 2;
/** Vertical pixel offset per discrete terrain elevation level (0..3) */
export const ELEVATION_STEP_PX = 10;

/** Convert logical tile coordinates (x, y) and optional elevation level z to isometric world-pixel coordinates */
export function tileToIso(x: number, y: number, z = 0): Vec2 {
  return {
    x: (x - y) * HALF_TILE_W,
    y: (x + y) * HALF_TILE_H - z * ELEVATION_STEP_PX,
  };
}

/** Convert isometric world-pixel coordinates (at optional elevation z) to logical tile coordinates */
export function isoToTile(isoX: number, isoY: number, z = 0): Vec2 {
  const adjY = isoY + z * ELEVATION_STEP_PX;
  return {
    x: (isoX / HALF_TILE_W + adjY / HALF_TILE_H) / 2,
    y: (adjY / HALF_TILE_H - isoX / HALF_TILE_W) / 2,
  };
}

/**
 * Sample integer terrain elevation (0..3) at tile coordinates (x, y).
 * Falls back to quantized map noise if explicit elevation is absent.
 */
export function getTileElevation(map: WorldMap, x: number, y: number): number {
  const tx = Math.max(0, Math.min(map.width - 1, Math.floor(x)));
  const ty = Math.max(0, Math.min(map.height - 1, Math.floor(y)));
  if (map.elevation) {
    return map.elevation[ty]?.[tx] ?? 0;
  }
  const kind = map.tiles[ty]?.[tx];
  if (!kind || kind === 'void' || kind === 'hazard' || kind === 'start' || kind === 'portal') {
    return 0;
  }
  const n = map.noise?.[ty]?.[tx] ?? 0.3;
  if (n < 0.38) return 0;
  if (n < 0.56) return 1;
  if (n < 0.74) return 2;
  return 3;
}

/**
 * Build a quantized 0..3 terrace elevation grid from a map's noise field,
 * keeping hazards/portals/starts flat and ensuring smooth 1-step terrace transitions.
 */
export function buildElevationGrid(tiles: TileKind[][], noise: number[][]): number[][] {
  const h = tiles.length;
  const w = tiles[0]?.length ?? 0;
  const elev: number[][] = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => {
      const k = tiles[y][x];
      if (k === 'void' || k === 'hazard' || k === 'start' || k === 'portal') return 0;
      const n = noise[y]?.[x] ?? 0.3;
      if (n < 0.38) return 0;
      if (n < 0.56) return 1;
      if (n < 0.74) return 2;
      return 3;
    }),
  );

  // Flatten 2-tile radius around start/portal tiles so daises and spawn pads sit level
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = tiles[y][x];
      if (k === 'start' || k === 'portal') {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const ny = y + dy;
            const nx = x + dx;
            if (ny >= 0 && ny < h && nx >= 0 && nx < w) {
              elev[ny][nx] = Math.min(elev[ny][nx], Math.max(0, Math.abs(dx) + Math.abs(dy) - 2));
            }
          }
        }
      }
    }
  }
  return elev;
}

/**
 * Convert a screen-space directional vector (e.g. Left Stick where +x is right, +y is down)
 * into a normalized isometric tile-space direction vector so pushing Up moves straight up on screen.
 */
export function screenDirToTileDir(sx: number, sy: number): Vec2 {
  const rawX = sx / HALF_TILE_W + sy / HALF_TILE_H;
  const rawY = sy / HALF_TILE_H - sx / HALF_TILE_W;
  const len = Math.hypot(rawX, rawY);
  if (len < 1e-6) return { x: 0, y: 0 };
  const inputMag = Math.min(1, Math.hypot(sx, sy));
  return {
    x: (rawX / len) * inputMag,
    y: (rawY / len) * inputMag,
  };
}

/** Painter's algorithm depth key for 2:1 isometric sorting */
export function isoDepth(x: number, y: number, layerBias = 0): number {
  return (x + y) * 100 + layerBias;
}

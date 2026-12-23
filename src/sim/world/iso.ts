import type { Vec2 } from '../types';

/** Standardized 2:1 dimetric tile dimensions in logical pixels */
export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;
export const HALF_TILE_W = TILE_WIDTH / 2;
export const HALF_TILE_H = TILE_HEIGHT / 2;

/** Convert logical tile coordinates (x, y) to isometric world-pixel coordinates */
export function tileToIso(x: number, y: number): Vec2 {
  return {
    x: (x - y) * HALF_TILE_W,
    y: (x + y) * HALF_TILE_H,
  };
}

/** Convert isometric world-pixel coordinates to logical tile coordinates */
export function isoToTile(isoX: number, isoY: number): Vec2 {
  return {
    x: (isoX / HALF_TILE_W + isoY / HALF_TILE_H) / 2,
    y: (isoY / HALF_TILE_H - isoX / HALF_TILE_W) / 2,
  };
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

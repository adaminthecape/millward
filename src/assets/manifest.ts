import { Assets, Texture } from 'pixi.js';
import type { GearClassId, MaterialTierId } from '../sim/types';

/**
 * Optional external 2D sprite overrides for 2003-era OSRS gear icons.
 * Keyed by `${materialTier}.${gearClass}` (specific) or `${gearClass}` (generic).
 * Drop a PNG/WebP path here to override the procedural OSRS gear icon with zero UI changes.
 */
export const GEAR_SPRITE_OVERRIDES: Partial<Record<string, string>> = {};

export function getGearSpriteUrl(
  gearClass: GearClassId,
  materialTier: MaterialTierId,
): string | null {
  return (
    GEAR_SPRITE_OVERRIDES[`${materialTier}.${gearClass}`] ??
    GEAR_SPRITE_OVERRIDES[gearClass] ??
    null
  );
}

export interface AssetAnchor {
  x: number;
  y: number;
}

export interface TileFallbackStyle {
  kind: 'tile';
  topColor: number;
  leftColor: number;
  rightColor: number;
  strokeColor: number;
  elevation: number; // pixel height of extruded block
  accentGlow?: number;
}

export interface EntityFallbackStyle {
  kind: 'character';
  bodyColor: number;
  cloakColor: number;
  accentColor: number;
  headColor: number;
  height: number;
}

export interface VisualAssetEntry {
  id: string;
  /**
   * Drop in a real 2D isometric sprite path (e.g. '/sprites/ranger.png')
   * to automatically override the procedural fallback without touching gameplay code.
   */
  spriteUrl?: string;
  anchor: AssetAnchor;
  scale?: number;
  fallback: TileFallbackStyle | EntityFallbackStyle;
}

/**
 * Central Asset Manifest:
 * Maps semantic simulation IDs to either external 2D isometric sprites or
 * clean procedural isometric fallbacks.
 */
export const ASSET_MANIFEST: Record<string, VisualAssetEntry> = {
  'ashen.floor': {
    id: 'ashen.floor',
    anchor: { x: 0.5, y: 0.5 },
    fallback: {
      kind: 'tile',
      topColor: 0x262b36,
      leftColor: 0x1b1f28,
      rightColor: 0x151821,
      strokeColor: 0x323949,
      elevation: 6,
    },
  },
  'ashen.path': {
    id: 'ashen.path',
    anchor: { x: 0.5, y: 0.5 },
    fallback: {
      kind: 'tile',
      topColor: 0x3a3e48,
      leftColor: 0x252830,
      rightColor: 0x1b1e25,
      strokeColor: 0x494f5c,
      elevation: 6,
    },
  },
  'ashen.hazard': {
    id: 'ashen.hazard',
    anchor: { x: 0.5, y: 0.5 },
    fallback: {
      kind: 'tile',
      topColor: 0x141824,
      leftColor: 0x0c0f17,
      rightColor: 0x080a10,
      strokeColor: 0x1e2638,
      elevation: 0,
    },
  },
  'ashen.start': {
    id: 'ashen.start',
    anchor: { x: 0.5, y: 0.5 },
    fallback: {
      kind: 'tile',
      topColor: 0x2d3a3a,
      leftColor: 0x1e2829,
      rightColor: 0x161f20,
      strokeColor: 0x34d399,
      elevation: 6,
      accentGlow: 0x34d399,
    },
  },
  'ashen.portal': {
    id: 'ashen.portal',
    anchor: { x: 0.5, y: 0.5 },
    fallback: {
      kind: 'tile',
      topColor: 0x2c2445,
      leftColor: 0x1e1833,
      rightColor: 0x151026,
      strokeColor: 0xa78bfa,
      elevation: 8,
      accentGlow: 0x8b5cf6,
    },
  },
  'ashen.wall': {
    id: 'ashen.wall',
    anchor: { x: 0.5, y: 0.5 },
    fallback: {
      kind: 'tile',
      topColor: 0x454d5e,
      leftColor: 0x313847,
      rightColor: 0x232834,
      strokeColor: 0x586278,
      elevation: 36,
    },
  },
  'ashen.blocker': {
    id: 'ashen.blocker',
    anchor: { x: 0.5, y: 0.5 },
    fallback: {
      kind: 'tile',
      topColor: 0x523c2c,
      leftColor: 0x3b2a1e,
      rightColor: 0x2a1d14,
      strokeColor: 0x8a6443,
      elevation: 26,
    },
  },
  'ashen.pillar': {
    id: 'ashen.pillar',
    anchor: { x: 0.5, y: 0.5 },
    fallback: {
      kind: 'tile',
      topColor: 0x5a6275,
      leftColor: 0x3e4556,
      rightColor: 0x2b303e,
      strokeColor: 0x768199,
      elevation: 46,
    },
  },
  'class.ranger': {
    id: 'class.ranger',
    anchor: { x: 0.5, y: 0.85 },
    fallback: {
      kind: 'character',
      bodyColor: 0x1f4d3f,
      cloakColor: 0x34d399,
      accentColor: 0xa7f3d0,
      headColor: 0xf1d2b6,
      height: 36,
    },
  },
  'class.warrior': {
    id: 'class.warrior',
    anchor: { x: 0.5, y: 0.85 },
    fallback: {
      kind: 'character',
      bodyColor: 0x593a1e,
      cloakColor: 0xd97706,
      accentColor: 0xfbbf24,
      headColor: 0xe6c3a5,
      height: 39,
    },
  },
  'class.mage': {
    id: 'class.mage',
    anchor: { x: 0.5, y: 0.85 },
    fallback: {
      kind: 'character',
      bodyColor: 0x1e2e5c,
      cloakColor: 0x3b82f6,
      accentColor: 0x93c5fd,
      headColor: 0xf3d7be,
      height: 37,
    },
  },
  'enemy.shambler': {
    id: 'enemy.shambler',
    anchor: { x: 0.5, y: 0.85 },
    fallback: {
      kind: 'character',
      bodyColor: 0x3d3a46,
      cloakColor: 0x6b7280,
      accentColor: 0xef4444,
      headColor: 0x9ca3af,
      height: 31,
    },
  },
  'enemy.archer': {
    id: 'enemy.archer',
    anchor: { x: 0.5, y: 0.85 },
    fallback: {
      kind: 'character',
      bodyColor: 0x4a2525,
      cloakColor: 0xb91c1c,
      accentColor: 0xfca5a5,
      headColor: 0xd1d5db,
      height: 33,
    },
  },
  'enemy.brute': {
    id: 'enemy.brute',
    anchor: { x: 0.5, y: 0.85 },
    fallback: {
      kind: 'character',
      bodyColor: 0x3f2e24,
      cloakColor: 0x78350f,
      accentColor: 0xf59e0b,
      headColor: 0xa8a29e,
      height: 44,
    },
  },
  'enemy.boss': {
    id: 'enemy.boss',
    anchor: { x: 0.5, y: 0.85 },
    fallback: {
      kind: 'character',
      bodyColor: 0x2b0f14,
      cloakColor: 0xdc2626,
      accentColor: 0xfacc15,
      headColor: 0xe5e7eb,
      height: 54,
    },
  },
};

const loadedTextures = new Map<string, Texture>();

/** Preload any entries in ASSET_MANIFEST that define a spriteUrl */
export async function loadManifestSprites(): Promise<void> {
  const entries = Object.values(ASSET_MANIFEST).filter((e) => Boolean(e.spriteUrl));
  await Promise.all(
    entries.map(async (entry) => {
      if (!entry.spriteUrl) return;
      try {
        const tex = await Assets.load<Texture>(entry.spriteUrl);
        loadedTextures.set(entry.id, tex);
      } catch {
        // Silently fall back to procedural isometric visuals
      }
    }),
  );
}

export function getLoadedTexture(assetId: string): Texture | undefined {
  return loadedTextures.get(assetId);
}

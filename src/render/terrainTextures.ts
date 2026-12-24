import { Texture } from 'pixi.js';
import type { RegionDefinition, RegionPalette } from '../sim/data/regions';
import { ELEVATION_STEP_PX, HALF_TILE_H, HALF_TILE_W } from '../sim/world/iso';

export type EdgeDir = 'n' | 'e' | 's' | 'w';

export interface RegionTextureAtlas {
  floorVariants: Texture[];
  pathVariants: Texture[];
  hazardVariants: Texture[];
  startTile: Texture;
  portalTile: Texture;
  /** 3 height tiers (low/mid/tall) x 3 surface variants */
  wallTiers: Texture[][];
  pillarVariants: Texture[];
  brazierBase: Texture;
  decals: {
    rubble: Texture[];
    moss: Texture[];
    cracks: Texture[];
    bones: Texture[];
    crystal: Texture[];
  };
  aoShadow: Texture;
  /** Rounded edge transition patches along each cardinal edge */
  roundedEdges: {
    floor: Record<EdgeDir, Texture>;
    path: Record<EdgeDir, Texture>;
    contour: Record<EdgeDir, Texture>;
  };
  /** Crisp step-line indicators for Base (low-spec) heightmap shading */
  stepLines: Record<EdgeDir, Texture>;
  /** Extruded terrace blocks (levels 1..3) for Full 3D elevation mode */
  terraceFloor: Texture[][];
  terracePath: Texture[][];
}

const atlasCache = new Map<string, RegionTextureAtlas>();
const wallAutotileCache = new Map<string, Texture[]>();

/** Simple deterministic PRNG (Mulberry32) for consistent procedural textures */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: number): [number, number, number] {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return a < 1 ? `rgba(${cr},${cg},${cb},${a.toFixed(3)})` : `rgb(${cr},${cg},${cb})`;
}

function adjustColor(hex: number, delta: number, alpha = 1): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbStr(r + delta, g + delta, b + delta, alpha);
}

function mixColors(hexA: number, hexB: number, t: number, alpha = 1): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbStr(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t, alpha);
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function traceDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}

/** Paint organic grain, stone speckles, and subtle noise inside the current clip region */
function paintStoneGrain(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  baseHex: number,
  rng: () => number,
  count: number,
  contrast = 18,
): void {
  for (let i = 0; i < count; i++) {
    const u = rng() * 2 - 1;
    const v = rng() * 2 - 1;
    const px = cx + (u - v) * hw * 0.55;
    const py = cy + (u + v) * hh * 0.55;
    const rad = 1.2 + rng() * 3.8;
    const delta = (rng() - 0.5) * 2 * contrast;
    ctx.fillStyle = adjustColor(baseHex, delta, 0.25 + rng() * 0.25);
    ctx.beginPath();
    ctx.ellipse(px, py, rad, rad * 0.55, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Generates a textured isometric floor tile (ground or worn flagstone path).
 * Slight 1px bleed eliminates hairline gaps between adjacent sprites.
 * Anchor convention: tile diamond center sits at (34, 18) on a 68x48 canvas.
 */
function buildFloorTileTexture(
  pal: RegionPalette,
  variant: number,
  isPath: boolean,
  seed: number,
): Texture {
  const W = 68;
  const H = 48;
  const cx = 34;
  const cy = 18;
  const hw = HALF_TILE_W + 0.8;
  const hh = HALF_TILE_H + 0.5;
  const skirt = 11;
  const rng = createRng(seed);

  const [canvas, ctx] = makeCanvas(W, H);

  // Under-skirt (visible when bordering chasm / lava / water)
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh + skirt);
  ctx.lineTo(cx - hw, cy + skirt);
  ctx.closePath();
  ctx.fillStyle = adjustColor(pal.floorLeft, -4);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, cy + hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx + hw, cy + skirt);
  ctx.lineTo(cx, cy + hh + skirt);
  ctx.closePath();
  ctx.fillStyle = adjustColor(pal.floorRight, -4);
  ctx.fill();

  // Horizontal strata line on skirt
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy + 5);
  ctx.lineTo(cx, cy + hh + 5);
  ctx.lineTo(cx + hw, cy + 5);
  ctx.stroke();

  // Clip to top diamond
  ctx.save();
  traceDiamond(ctx, cx, cy, hw, hh);
  ctx.clip();

  const baseHex = isPath
    ? variant % 2 === 0
      ? pal.pathTop
      : pal.pathAlt
    : variant % 2 === 0
      ? pal.floorTop
      : pal.floorAlt;

  // Base gradient (slight NW-to-SE lighting)
  const grad = ctx.createLinearGradient(cx - hw, cy - hh, cx + hw, cy + hh);
  grad.addColorStop(0, adjustColor(baseHex, 7));
  grad.addColorStop(0.55, adjustColor(baseHex, 0));
  grad.addColorStop(1, adjustColor(baseHex, -8));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Organic textured noise patches
  paintStoneGrain(ctx, cx, cy, hw, hh, baseHex, rng, isPath ? 32 : 42, isPath ? 14 : 18);

  if (isPath) {
    // Worn carved flagstones (irregular stone slabs with dark mortar & worn bevel)
    const slabCount = 4 + (variant % 2);
    for (let s = 0; s < slabCount; s++) {
      const sx = cx + (rng() - 0.5) * 34;
      const sy = cy + (rng() - 0.5) * 16;
      const sw = 10 + rng() * 10;
      const sh = sw * 0.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sh);
      ctx.lineTo(sx + sw, sy - sh * 0.15);
      ctx.lineTo(sx + sw * 0.15, sy + sh);
      ctx.lineTo(sx - sw, sy + sh * 0.1);
      ctx.closePath();
      ctx.fillStyle = adjustColor(baseHex, (rng() - 0.45) * 18, 0.72);
      ctx.fill();
      ctx.strokeStyle = adjustColor(pal.pathGrout, -6, 0.65);
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Subtle worn top-left edge highlight
      ctx.beginPath();
      ctx.moveTo(sx - sw * 0.8, sy);
      ctx.lineTo(sx, sy - sh * 0.85);
      ctx.strokeStyle = adjustColor(baseHex, 24, 0.28);
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  } else {
    // Natural dungeon floor: irregular broken stone seams + biome accents
    ctx.strokeStyle = adjustColor(pal.floorRight, -12, 0.42);
    ctx.lineWidth = 1;
    const crackCount = 2 + (variant % 3);
    for (let c = 0; c < crackCount; c++) {
      let x = cx + (rng() - 0.5) * 36;
      let y = cy + (rng() - 0.5) * 16;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let seg = 0; seg < 3; seg++) {
        x += (rng() - 0.5) * 14;
        y += (rng() - 0.5) * 7;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Region-specific subtle floor surface character
    if (pal.hazardStyle === 'water' && variant >= 3) {
      // Damp moss & shallow sheen puddle
      ctx.fillStyle = mixColors(pal.mossColor, pal.hazardGlow, 0.2, 0.24);
      ctx.beginPath();
      ctx.ellipse(
        cx + (rng() - 0.5) * 16,
        cy + (rng() - 0.5) * 8,
        8 + rng() * 6,
        4 + rng() * 3,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    } else if (pal.hazardStyle === 'lava' && variant >= 4) {
      // Faint glowing ember fissure in basalt
      ctx.strokeStyle = mixColors(pal.hazardGlow, 0xfef08a, 0.25, 0.42);
      ctx.lineWidth = 1.1;
      const sx = cx + (rng() - 0.5) * 18;
      const sy = cy + (rng() - 0.5) * 8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rng() - 0.5) * 12, sy + (rng() - 0.5) * 6);
      ctx.lineTo(sx + (rng() - 0.5) * 18, sy + (rng() - 0.5) * 9);
      ctx.stroke();
    } else if (pal.hazardStyle === 'abyss' && variant >= 4) {
      // Subtle ash drift & lichen speck
      ctx.fillStyle = adjustColor(pal.mossColor, 8, 0.22);
      ctx.beginPath();
      ctx.ellipse(
        cx + (rng() - 0.5) * 18,
        cy + (rng() - 0.5) * 8,
        7 + rng() * 5,
        3.5 + rng() * 2.5,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  // Tiny scattered grit/pebbles
  for (let p = 0; p < 12; p++) {
    const px = cx + (rng() - 0.5) * 44;
    const py = cy + (rng() - 0.5) * 20;
    ctx.fillStyle = adjustColor(baseHex, rng() > 0.5 ? 24 : -22, 0.35);
    ctx.fillRect(px, py, 1.4, 1.1);
  }

  ctx.restore();
  return Texture.from(canvas);
}


/** Build recessed environmental hazard tile (molten lava, crypt water, or abyssal chasm) */
function buildHazardTileTexture(pal: RegionPalette, variant: number, seed: number): Texture {
  const W = 68;
  const H = 48;
  const cx = 34;
  const cy = 26; // Recessed 8px below floor level!
  const hw = HALF_TILE_W + 1.2;
  const hh = HALF_TILE_H + 0.8;
  const rng = createRng(seed);

  const [canvas, ctx] = makeCanvas(W, H);
  ctx.save();
  traceDiamond(ctx, cx, cy, hw, hh);
  ctx.clip();

  ctx.fillStyle = adjustColor(pal.hazardBase, 0);
  ctx.fillRect(0, 0, W, H);

  if (pal.hazardStyle === 'lava') {
    // Glowing molten magma veins with dark cooled basalt crust
    const grad = ctx.createRadialGradient(
      cx + (rng() - 0.5) * 16,
      cy + (rng() - 0.5) * 8,
      2,
      cx,
      cy,
      34,
    );
    grad.addColorStop(0, mixColors(pal.hazardGlow, 0xfef08a, 0.45, 0.92));
    grad.addColorStop(0.45, adjustColor(pal.hazardGlow, -10, 0.78));
    grad.addColorStop(1, adjustColor(pal.hazardBase, -6, 0.95));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Cooled dark rock crust floating on lava
    for (let i = 0; i < 4 + (variant % 2); i++) {
      ctx.fillStyle = adjustColor(0x1f1010, (rng() - 0.5) * 14, 0.82);
      ctx.beginPath();
      ctx.ellipse(
        cx + (rng() - 0.5) * 34,
        cy + (rng() - 0.5) * 16,
        5 + rng() * 9,
        2.5 + rng() * 4.5,
        rng() * 0.4,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  } else if (pal.hazardStyle === 'water') {
    // Deep crypt water with subtle caustic shimmer lines
    const grad = ctx.createLinearGradient(cx - hw, cy - hh, cx + hw, cy + hh);
    grad.addColorStop(0, mixColors(pal.hazardBase, pal.hazardGlow, 0.22));
    grad.addColorStop(1, adjustColor(pal.hazardBase, -8));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = adjustColor(pal.hazardGlow, 25, 0.24);
    ctx.lineWidth = 1.2;
    for (let r = 0; r < 4; r++) {
      const rx = cx + (rng() - 0.5) * 28;
      const ry = cy + (rng() - 0.5) * 12;
      ctx.beginPath();
      ctx.moveTo(rx - 7, ry);
      ctx.quadraticCurveTo(rx, ry - 2.2, rx + 7, ry);
      ctx.stroke();
    }
  } else {
    // Abyssal misty ravine
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
    grad.addColorStop(0, adjustColor(pal.hazardGlow, -10, 0.32));
    grad.addColorStop(1, adjustColor(pal.hazardBase, -4, 0.95));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.restore();
  return Texture.from(canvas);
}


/** Build carved runic dais tile for Start or NW Exit Portal */
function buildSpecialFloorTexture(
  pal: RegionPalette,
  isPortal: boolean,
  seed: number,
): Texture {
  const W = 68;
  const H = 48;
  const cx = 34;
  const cy = 18;
  const hw = HALF_TILE_W + 0.8;
  const hh = HALF_TILE_H + 0.5;
  const rng = createRng(seed);

  const [canvas, ctx] = makeCanvas(W, H);

  ctx.save();
  traceDiamond(ctx, cx, cy, hw, hh);
  ctx.clip();

  const baseHex = isPortal ? mixColorsHex(pal.pathTop, pal.portalGlow, 0.16) : pal.pathTop;
  ctx.fillStyle = adjustColor(baseHex, 0);
  ctx.fillRect(0, 0, W, H);
  paintStoneGrain(ctx, cx, cy, hw, hh, baseHex, rng, 30, 14);

  // Carved stone ring
  const glowColor = isPortal ? pal.portalGlow : 0x34d399;
  ctx.strokeStyle = adjustColor(glowColor, 20, 0.85);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 20, 10, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = adjustColor(glowColor, 50, 0.45);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 13, 6.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Inner subtle glow
  const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 16);
  g.addColorStop(0, adjustColor(glowColor, 30, 0.35));
  g.addColorStop(1, adjustColor(glowColor, 0, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.restore();
  return Texture.from(canvas);
}


function mixColorsHex(a: number, b: number, t: number): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const bl = Math.round(b1 + (b2 - b1) * t);
  return (r << 16) | (g << 8) | bl;
}

/**
 * Build an organic, layered rock/masonry wall block with weathered cap,
 * stone courses, fracture lines, and grounded base shading.
 * Anchor convention: ground diamond center sits at (34, 68) on a 68x90 canvas.
 */
function buildWallTileTexture(
  pal: RegionPalette,
  elevation: number,
  variant: number,
  seed: number,
): Texture {
  const W = 68;
  const H = 90;
  const cx = 34;
  const groundY = 68;
  const topY = groundY - elevation;
  const hw = HALF_TILE_W + 0.7;
  const hh = HALF_TILE_H + 0.4;
  const rng = createRng(seed);

  const [canvas, ctx] = makeCanvas(W, H);

  // --- LEFT FACE (NW-lit stone cliff / masonry) ---
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - hw, topY);
  ctx.lineTo(cx, topY + hh);
  ctx.lineTo(cx, groundY + hh);
  ctx.lineTo(cx - hw, groundY);
  ctx.closePath();
  ctx.clip();

  const leftGrad = ctx.createLinearGradient(cx - hw, topY, cx, groundY + hh);
  leftGrad.addColorStop(0, adjustColor(pal.wallLeft, 12));
  leftGrad.addColorStop(0.65, adjustColor(pal.wallLeft, 0));
  leftGrad.addColorStop(1, adjustColor(pal.wallLeft, -22)); // grounded AO at bottom
  ctx.fillStyle = leftGrad;
  ctx.fillRect(0, 0, W, H);

  // Horizontal masonry / rock strata courses on left face
  const courses = Math.max(2, Math.round(elevation / 10));
  for (let c = 1; c < courses; c++) {
    const frac = c / courses;
    const ly = topY + elevation * frac + (rng() - 0.5) * 2;
    ctx.strokeStyle = adjustColor(pal.wallRight, -18, 0.55);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - hw, ly);
    ctx.lineTo(cx, ly + hh);
    ctx.stroke();

    // Vertical stone joints between courses
    const jointX = cx - hw * (0.28 + ((c + variant) % 2) * 0.36 + (rng() - 0.5) * 0.12);
    const jointY = ly + ((jointX - (cx - hw)) / hw) * hh;
    ctx.beginPath();
    ctx.moveTo(jointX, jointY);
    ctx.lineTo(jointX, jointY + elevation / courses);
    ctx.stroke();
  }

  // Texture speckles on left face
  for (let i = 0; i < 20; i++) {
    const px = cx - rng() * hw;
    const py = topY + rng() * (elevation + hh);
    ctx.fillStyle = adjustColor(pal.wallLeft, (rng() - 0.5) * 26, 0.25);
    ctx.fillRect(px, py, 2 + rng() * 3, 1.5 + rng() * 2);
  }
  ctx.restore();

  // --- RIGHT FACE (shadowed stone cliff / masonry) ---
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, topY + hh);
  ctx.lineTo(cx + hw, topY);
  ctx.lineTo(cx + hw, groundY);
  ctx.lineTo(cx, groundY + hh);
  ctx.closePath();
  ctx.clip();

  const rightGrad = ctx.createLinearGradient(cx, topY, cx + hw, groundY + hh);
  rightGrad.addColorStop(0, adjustColor(pal.wallRight, 6));
  rightGrad.addColorStop(0.65, adjustColor(pal.wallRight, -2));
  rightGrad.addColorStop(1, adjustColor(pal.wallRight, -20));
  ctx.fillStyle = rightGrad;
  ctx.fillRect(0, 0, W, H);

  for (let c = 1; c < courses; c++) {
    const frac = c / courses;
    const ry = topY + elevation * frac + (rng() - 0.5) * 2;
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, ry + hh);
    ctx.lineTo(cx + hw, ry);
    ctx.stroke();

    const jointX = cx + hw * (0.3 + ((c + variant + 1) % 2) * 0.34 + (rng() - 0.5) * 0.12);
    const jointY = ry + ((cx + hw - jointX) / hw) * hh;
    ctx.beginPath();
    ctx.moveTo(jointX, jointY);
    ctx.lineTo(jointX, jointY + elevation / courses);
    ctx.stroke();
  }

  for (let i = 0; i < 18; i++) {
    const px = cx + rng() * hw;
    const py = topY + rng() * (elevation + hh);
    ctx.fillStyle = adjustColor(pal.wallRight, (rng() - 0.5) * 22, 0.25);
    ctx.fillRect(px, py, 2 + rng() * 3, 1.5 + rng() * 2);
  }
  ctx.restore();

  // --- TOP CAP (rough weathered rock top with moss/ash/ember crust, NO harsh grid stroke) ---
  ctx.save();
  traceDiamond(ctx, cx, topY, hw, hh);
  ctx.clip();

  const topGrad = ctx.createLinearGradient(cx - hw, topY - hh, cx + hw, topY + hh);
  topGrad.addColorStop(0, adjustColor(pal.wallTop, 10));
  topGrad.addColorStop(0.6, adjustColor(pal.wallTop, 0));
  topGrad.addColorStop(1, adjustColor(pal.wallTop, -12));
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, H);

  paintStoneGrain(ctx, cx, topY, hw, hh, pal.wallTop, rng, 28, 20);

  // Organic weathered moss / ember crust patch on top
  if (variant > 0) {
    ctx.fillStyle = adjustColor(pal.wallCapAccent, (rng() - 0.5) * 14, 0.45);
    ctx.beginPath();
    ctx.ellipse(
      cx + (rng() - 0.5) * 18,
      topY + (rng() - 0.5) * 8,
      9 + rng() * 7,
      4.5 + rng() * 3.5,
      rng() * 0.5,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Soft front-ridge bevel highlight (reads as natural carved stone edge, not a grid line)
  ctx.strokeStyle = adjustColor(pal.wallStroke, 18, 0.35);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx - hw, topY);
  ctx.lineTo(cx, topY + hh);
  ctx.lineTo(cx + hw, topY);
  ctx.stroke();

  ctx.restore();
  return Texture.from(canvas);
}

/**
 * Build an edge-aware, uniform-height (32px) architectural wall tile for a 4-bit N/E/S/W mask.
 * Bits: 1 = N (y-1), 2 = E (x+1), 4 = S (y+1), 8 = W (x-1).
 * Suppresses internal seams between connected wall tiles and chamfers exposed outer corners.
 */
function buildAutotiledWallTileTexture(
  pal: RegionPalette,
  mask: number,
  seed: number,
): Texture {
  const W = 68;
  const H = 90;
  const cx = 34;
  const groundY = 68;
  const elevation = 32;
  const topY = groundY - elevation;
  const hw = HALF_TILE_W + 0.7;
  const hh = HALF_TILE_H + 0.4;
  const rng = createRng(seed);

  const hasN = (mask & 1) !== 0;
  const hasE = (mask & 2) !== 0;
  const hasS = (mask & 4) !== 0;
  const hasW = (mask & 8) !== 0;

  const [canvas, ctx] = makeCanvas(W, H);

  // --- LEFT FACE (South-facing, bottom-left; skip if occluded by South wall) ---
  if (!hasS) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - hw, topY);
    ctx.lineTo(cx, topY + hh);
    ctx.lineTo(cx, groundY + hh);
    ctx.lineTo(cx - hw, groundY);
    ctx.closePath();
    ctx.clip();

    const leftGrad = ctx.createLinearGradient(cx - hw, topY, cx, groundY + hh);
    leftGrad.addColorStop(0, adjustColor(pal.wallLeft, 10));
    leftGrad.addColorStop(0.65, adjustColor(pal.wallLeft, 0));
    leftGrad.addColorStop(1, adjustColor(pal.wallLeft, -22));
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, W, H);

    // Continuous horizontal masonry courses (aligned across adjacent tiles)
    const courses = 3;
    for (let c = 1; c < courses; c++) {
      const frac = c / courses;
      const ly = topY + elevation * frac;
      ctx.strokeStyle = adjustColor(pal.wallRight, -18, 0.52);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - hw, ly);
      ctx.lineTo(cx, ly + hh);
      ctx.stroke();

      const jointX = cx - hw * (0.32 + (c % 2) * 0.34);
      const jointY = ly + ((jointX - (cx - hw)) / hw) * hh;
      ctx.beginPath();
      ctx.moveTo(jointX, jointY);
      ctx.lineTo(jointX, jointY + elevation / courses);
      ctx.stroke();
    }

    for (let i = 0; i < 16; i++) {
      const px = cx - rng() * hw;
      const py = topY + rng() * (elevation + hh);
      ctx.fillStyle = adjustColor(pal.wallLeft, (rng() - 0.5) * 20, 0.2);
      ctx.fillRect(px, py, 2 + rng() * 3, 1.5 + rng() * 2);
    }
    ctx.restore();
  }

  // --- RIGHT FACE (East-facing, bottom-right; skip if occluded by East wall) ---
  if (!hasE) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, topY + hh);
    ctx.lineTo(cx + hw, topY);
    ctx.lineTo(cx + hw, groundY);
    ctx.lineTo(cx, groundY + hh);
    ctx.closePath();
    ctx.clip();

    const rightGrad = ctx.createLinearGradient(cx, topY, cx + hw, groundY + hh);
    rightGrad.addColorStop(0, adjustColor(pal.wallRight, 6));
    rightGrad.addColorStop(0.65, adjustColor(pal.wallRight, -2));
    rightGrad.addColorStop(1, adjustColor(pal.wallRight, -20));
    ctx.fillStyle = rightGrad;
    ctx.fillRect(0, 0, W, H);

    const courses = 3;
    for (let c = 1; c < courses; c++) {
      const frac = c / courses;
      const ry = topY + elevation * frac;
      ctx.strokeStyle = 'rgba(0,0,0,0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, ry + hh);
      ctx.lineTo(cx + hw, ry);
      ctx.stroke();

      const jointX = cx + hw * (0.32 + ((c + 1) % 2) * 0.34);
      const jointY = ry + ((cx + hw - jointX) / hw) * hh;
      ctx.beginPath();
      ctx.moveTo(jointX, jointY);
      ctx.lineTo(jointX, jointY + elevation / courses);
      ctx.stroke();
    }

    for (let i = 0; i < 14; i++) {
      const px = cx + rng() * hw;
      const py = topY + rng() * (elevation + hh);
      ctx.fillStyle = adjustColor(pal.wallRight, (rng() - 0.5) * 18, 0.2);
      ctx.fillRect(px, py, 2 + rng() * 3, 1.5 + rng() * 2);
    }
    ctx.restore();
  }

  // --- TOP CAP (seamless across connected neighbors, bevels only on exposed edges) ---
  ctx.save();
  traceDiamond(ctx, cx, topY, hw, hh);
  ctx.clip();

  // Gentle unified top fill so adjacent tiles merge without checkerboard seams
  const topGrad = ctx.createLinearGradient(cx - hw, topY - hh, cx + hw, topY + hh);
  topGrad.addColorStop(0, adjustColor(pal.wallTop, 3));
  topGrad.addColorStop(0.5, adjustColor(pal.wallTop, 0));
  topGrad.addColorStop(1, adjustColor(pal.wallTop, -3));
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, H);

  paintStoneGrain(ctx, cx, topY, hw, hh, pal.wallTop, rng, 18, 12);

  // Subtle chamfered corner accents & exposed outer-edge bevels
  const chamfer = 3.2;
  const ptN = { x: cx, y: topY - hh };
  const ptE = { x: cx + hw, y: topY };
  const ptS = { x: cx, y: topY + hh };
  const ptW = { x: cx - hw, y: topY };

  if (!hasW) {
    ctx.strokeStyle = adjustColor(pal.wallStroke, 20, 0.42);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ptW.x + (!hasS ? chamfer : 0), ptW.y + (!hasS ? chamfer * 0.5 : 0));
    ctx.lineTo(ptN.x - (!hasN ? chamfer : 0), ptN.y + (!hasN ? chamfer * 0.5 : 0));
    ctx.stroke();
  }

  if (!hasN) {
    ctx.strokeStyle = adjustColor(pal.wallStroke, 8, 0.34);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(ptN.x + (!hasW ? chamfer : 0), ptN.y + (!hasW ? chamfer * 0.5 : 0));
    ctx.lineTo(ptE.x - (!hasE ? chamfer : 0), ptE.y - (!hasE ? chamfer * 0.5 : 0));
    ctx.stroke();
  }

  if (!hasS) {
    ctx.strokeStyle = adjustColor(pal.wallStroke, 24, 0.48);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ptW.x + (!hasW ? chamfer : 0), ptW.y + (!hasW ? chamfer * 0.5 : 0));
    ctx.lineTo(ptS.x - (!hasE ? chamfer : 0), ptS.y - (!hasE ? chamfer * 0.5 : 0));
    ctx.stroke();
  }

  if (!hasE) {
    ctx.strokeStyle = adjustColor(pal.wallStroke, 4, 0.32);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(ptS.x + (!hasS ? chamfer : 0), ptS.y - (!hasS ? chamfer * 0.5 : 0));
    ctx.lineTo(ptE.x - (!hasN ? chamfer : 0), ptE.y + (!hasN ? chamfer * 0.5 : 0));
    ctx.stroke();
  }

  ctx.restore();
  return Texture.from(canvas);
}

/**
 * Lazily generates and caches the 16-mask (N/E/S/W) uniform-height autotiled wall textures
 * for a region. Only called when terrainDetail is 'rounded' or 'full'.
 */
export function getAutotiledWallTextures(region: RegionDefinition): Texture[] {
  const cached = wallAutotileCache.get(region.id);
  if (cached) return cached;

  const baseSeed = region.id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17);
  const masks = Array.from({ length: 16 }, (_, mask) =>
    buildAutotiledWallTileTexture(region.palette, mask, baseSeed + 4100 + mask * 19),
  );
  wallAutotileCache.set(region.id, masks);
  return masks;
}

/** Build a carved ruined stone column / pillar with stepped plinth and cracked capital */
function buildPillarTexture(pal: RegionPalette, variant: number, seed: number): Texture {
  const W = 68;
  const H = 90;
  const cx = 34;
  const groundY = 68;
  const colH = 38 + (variant % 3) * 6;
  const rng = createRng(seed);

  const [canvas, ctx] = makeCanvas(W, H);

  // Soft contact shadow on ground
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(cx + 3, groundY + 3, 21, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stepped square plinth at base
  const pw = 18;
  const ph = 9;
  const plinthH = 7;
  // Plinth left
  ctx.fillStyle = adjustColor(pal.pillarLeft, -8);
  ctx.beginPath();
  ctx.moveTo(cx - pw, groundY - plinthH);
  ctx.lineTo(cx, groundY + ph - plinthH);
  ctx.lineTo(cx, groundY + ph);
  ctx.lineTo(cx - pw, groundY);
  ctx.closePath();
  ctx.fill();
  // Plinth right
  ctx.fillStyle = adjustColor(pal.pillarRight, -8);
  ctx.beginPath();
  ctx.moveTo(cx, groundY + ph - plinthH);
  ctx.lineTo(cx + pw, groundY - plinthH);
  ctx.lineTo(cx + pw, groundY);
  ctx.lineTo(cx, groundY + ph);
  ctx.closePath();
  ctx.fill();
  // Plinth top
  ctx.fillStyle = adjustColor(pal.pillarTop, -4);
  traceDiamond(ctx, cx, groundY - plinthH, pw, ph);
  ctx.fill();

  // Cylindrical / fluted stone shaft
  const shaftR = 11.5;
  const shaftBottom = groundY - plinthH;
  const shaftTop = shaftBottom - colH;

  const shaftGrad = ctx.createLinearGradient(cx - shaftR, shaftTop, cx + shaftR, shaftTop);
  shaftGrad.addColorStop(0, adjustColor(pal.pillarLeft, 16));
  shaftGrad.addColorStop(0.38, adjustColor(pal.pillarTop, 8));
  shaftGrad.addColorStop(0.75, adjustColor(pal.pillarRight, 2));
  shaftGrad.addColorStop(1, adjustColor(pal.pillarRight, -18));

  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.moveTo(cx - shaftR, shaftTop);
  ctx.lineTo(cx - shaftR, shaftBottom);
  ctx.ellipse(cx, shaftBottom, shaftR, shaftR * 0.48, 0, Math.PI, 0, true);
  ctx.lineTo(cx + shaftR, shaftTop);
  ctx.closePath();
  ctx.fill();

  // Fluting lines & horizontal cracks on shaft
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 1;
  for (const fx of [-5, 0, 5]) {
    ctx.beginPath();
    ctx.moveTo(cx + fx, shaftTop + 4);
    ctx.lineTo(cx + fx, shaftBottom - 2);
    ctx.stroke();
  }
  // Horizontal fracture crack
  const crackY = shaftTop + colH * (0.35 + rng() * 0.35);
  ctx.beginPath();
  ctx.moveTo(cx - shaftR + 1, crackY);
  ctx.lineTo(cx - 2, crackY + 2.5);
  ctx.lineTo(cx + shaftR - 1, crackY - 1);
  ctx.stroke();

  // Broken/weathered top cap
  ctx.fillStyle = adjustColor(pal.pillarTop, 6);
  ctx.beginPath();
  ctx.ellipse(cx, shaftTop, shaftR + 1, (shaftR + 1) * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = adjustColor(pal.pillarStroke, 15, 0.55);
  ctx.lineWidth = 1;
  ctx.stroke();

  // Moss/ember accent on top
  ctx.fillStyle = adjustColor(pal.wallCapAccent, 10, 0.55);
  ctx.beginPath();
  ctx.ellipse(cx - 3, shaftTop - 1, 5.5, 2.8, 0.2, 0, Math.PI * 2);
  ctx.fill();

  return Texture.from(canvas);
}

/** Forged iron brazier pedestal (animated flame + glow rendered dynamically) */
function buildBrazierBaseTexture(pal: RegionPalette): Texture {
  const W = 40;
  const H = 56;
  const cx = 20;
  const groundY = 44;
  const [canvas, ctx] = makeCanvas(W, H);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 1, 11, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Iron tripod legs
  ctx.strokeStyle = '#2b2a30';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - 6, groundY + 1);
  ctx.lineTo(cx - 3, groundY - 14);
  ctx.moveTo(cx + 6, groundY + 1);
  ctx.lineTo(cx + 3, groundY - 14);
  ctx.moveTo(cx, groundY + 2);
  ctx.lineTo(cx, groundY - 14);
  ctx.stroke();

  // Iron fire bowl
  ctx.fillStyle = '#38363f';
  ctx.beginPath();
  ctx.ellipse(cx, groundY - 16, 9, 4.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#605c6b';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Glowing ember bed inside bowl
  ctx.fillStyle = adjustColor(pal.brazierGlow, 10, 0.92);
  ctx.beginPath();
  ctx.ellipse(cx, groundY - 17, 6.2, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();

  return Texture.from(canvas);
}

/** Build subtle ground decal textures (rubble, moss, cracks, bones, crystals) */
function buildDecalTexture(
  pal: RegionPalette,
  kind: 'rubble' | 'moss' | 'cracks' | 'bones' | 'crystal',
  seed: number,
): Texture {
  const W = 56;
  const H = 32;
  const cx = 28;
  const cy = 16;
  const rng = createRng(seed);
  const [canvas, ctx] = makeCanvas(W, H);

  if (kind === 'rubble') {
    const count = 4 + Math.floor(rng() * 4);
    for (let i = 0; i < count; i++) {
      const rx = cx + (rng() - 0.5) * 32;
      const ry = cy + (rng() - 0.5) * 14;
      const sz = 2.5 + rng() * 4.5;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(rx + 1, ry + 1.5, sz, sz * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = adjustColor(pal.wallTop, (rng() - 0.5) * 28);
      ctx.beginPath();
      ctx.moveTo(rx - sz, ry);
      ctx.lineTo(rx - sz * 0.2, ry - sz * 0.65);
      ctx.lineTo(rx + sz, ry - sz * 0.1);
      ctx.lineTo(rx + sz * 0.3, ry + sz * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === 'moss') {
    for (let i = 0; i < 5; i++) {
      const mx = cx + (rng() - 0.5) * 26;
      const my = cy + (rng() - 0.5) * 12;
      ctx.fillStyle = adjustColor(pal.mossColor, (rng() - 0.5) * 24, 0.42 + rng() * 0.25);
      ctx.beginPath();
      ctx.ellipse(mx, my, 5 + rng() * 8, 2.5 + rng() * 4, rng(), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'cracks') {
    const isLava = pal.hazardStyle === 'lava';
    ctx.strokeStyle = isLava ? adjustColor(pal.hazardGlow, 15, 0.72) : 'rgba(8,10,14,0.68)';
    ctx.lineWidth = isLava ? 1.6 : 1.4;
    for (let b = 0; b < 3; b++) {
      let x = cx + (rng() - 0.5) * 6;
      let y = cy + (rng() - 0.5) * 3;
      const ang = (b * Math.PI * 2) / 3 + rng() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 3; s++) {
        x += Math.cos(ang + (rng() - 0.5) * 0.7) * (5 + rng() * 5);
        y += Math.sin(ang + (rng() - 0.5) * 0.7) * (2.5 + rng() * 2.5);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (kind === 'bones') {
    ctx.strokeStyle = 'rgba(205, 198, 182, 0.55)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 3; i++) {
      const bx = cx + (rng() - 0.5) * 20;
      const by = cy + (rng() - 0.5) * 10;
      const ang = rng() * Math.PI;
      ctx.beginPath();
      ctx.moveTo(bx - Math.cos(ang) * 5, by - Math.sin(ang) * 2.5);
      ctx.lineTo(bx + Math.cos(ang) * 5, by + Math.sin(ang) * 2.5);
      ctx.stroke();
    }
    // Tiny skull dot
    ctx.fillStyle = 'rgba(218, 212, 196, 0.65)';
    ctx.beginPath();
    ctx.ellipse(cx + 3, cy - 1, 3.2, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'crystal') {
    const col = pal.hazardGlow;
    for (let i = 0; i < 3; i++) {
      const sx = cx + (i - 1) * 5 + (rng() - 0.5) * 3;
      const sy = cy + 4;
      const h = 8 + rng() * 7;
      ctx.fillStyle = adjustColor(col, 25, 0.82);
      ctx.beginPath();
      ctx.moveTo(sx - 2.5, sy);
      ctx.lineTo(sx, sy - h);
      ctx.lineTo(sx + 2.5, sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  return Texture.from(canvas);
}

/** Soft diamond-shaped radial ambient occlusion shadow placed on floor tiles next to walls */
function buildAoShadowTexture(): Texture {
  const W = 72;
  const H = 40;
  const cx = 36;
  const cy = 20;
  const [canvas, ctx] = makeCanvas(W, H);
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.44)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.save();
  ctx.scale(1, 0.55);
  ctx.beginPath();
  ctx.arc(cx, cy / 0.55, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return Texture.from(canvas);
}


/**
 * Returns (and lazily caches) the full procedural isometric terrain texture atlas
 * for a given RegionDefinition.
 */
function getEdgeEndpoints(
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  dir: EdgeDir,
): [number, number, number, number, number, number] {
  // Returns [x1, y1, x2, y2, outNx, outNy] where (outNx, outNy) points outward across the edge
  switch (dir) {
    case 'n':
      return [cx, cy - hh, cx + hw, cy, 0.5, -0.5];
    case 'e':
      return [cx + hw, cy, cx, cy + hh, 0.5, 0.5];
    case 's':
      return [cx, cy + hh, cx - hw, cy, -0.5, 0.5];
    case 'w':
      return [cx - hw, cy, cx, cy - hh, -0.5, -0.5];
  }
}

function buildRoundedEdgeTexture(
  colorHex: number,
  accentHex: number,
  dir: EdgeDir,
  isShadow: boolean,
  seed: number,
): Texture {
  const W = 68;
  const H = 48;
  const cx = 34;
  const cy = 18;
  const hw = HALF_TILE_W;
  const hh = HALF_TILE_H;
  const [canvas, ctx] = makeCanvas(W, H);
  const rng = createRng(seed);
  const [x1, y1, x2, y2, nx, ny] = getEdgeEndpoints(cx, cy, hw, hh, dir);

  if (isShadow) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx + nx * 11, my + ny * 9, x2, y2);
    ctx.quadraticCurveTo(mx - nx * 3, my - ny * 2.5, x1, y1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(7, 10, 18, 0.42)';
    ctx.fill();
    return Texture.from(canvas);
  }

  // Organic overlapping rounded scallops along the diamond edge
  const [r, g, b] = hexToRgb(colorHex);
  const [ar, ag, ab] = hexToRgb(accentHex);
  const lobes = 4;
  for (let i = 0; i < lobes; i++) {
    const t = (i + 0.5) / lobes;
    const px = x1 + (x2 - x1) * t + nx * (1.2 + rng() * 2.2);
    const py = y1 + (y2 - y1) * t + ny * (0.8 + rng() * 1.5);
    const rx = 6.5 + rng() * 3.5;
    const ry = 3.5 + rng() * 2.0;
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, dir === 'n' || dir === 's' ? 0.42 : -0.42, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? rgbStr(r, g, b, 0.92) : rgbStr(ar, ag, ab, 0.78);
    ctx.fill();
  }
  return Texture.from(canvas);
}

function buildStepLineTexture(dir: EdgeDir): Texture {
  const W = 68;
  const H = 48;
  const cx = 34;
  const cy = 18;
  const [canvas, ctx] = makeCanvas(W, H);
  const [x1, y1, x2, y2] = getEdgeEndpoints(cx, cy, HALF_TILE_W, HALF_TILE_H, dir);

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = 'rgba(7, 10, 18, 0.58)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x1, y1 - 1);
  ctx.lineTo(x2, y2 - 1);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  return Texture.from(canvas);
}

function buildTerraceTileTexture(
  pal: RegionPalette,
  elevLevel: number,
  isPath: boolean,
  variant: number,
  seed: number,
): Texture {
  const elevPx = elevLevel * ELEVATION_STEP_PX;
  const W = 68;
  const H = 48 + elevPx;
  const cx = 34;
  const cy = 18;
  const hw = HALF_TILE_W + 0.8;
  const hh = HALF_TILE_H + 0.5;
  const [canvas, ctx] = makeCanvas(W, H);
  const rng = createRng(seed);

  // Extruded SE/SW cliff skirt faces below the top diamond
  const [lr, lg, lb] = hexToRgb(pal.wallLeft);
  const [rr, rg, rb] = hexToRgb(pal.wallRight);

  ctx.beginPath();
  ctx.moveTo(cx - hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh + elevPx);
  ctx.lineTo(cx - hw, cy + elevPx);
  ctx.closePath();
  ctx.fillStyle = rgbStr(lr, lg, lb);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh + elevPx);
  ctx.lineTo(cx + hw, cy + elevPx);
  ctx.closePath();
  ctx.fillStyle = rgbStr(rr, rg, rb);
  ctx.fill();

  // Subtle horizontal strata line on the cliff skirt
  if (elevPx >= 14) {
    const midY = cy + hh + elevPx * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - hw + 2, cy + elevPx * 0.5);
    ctx.lineTo(cx, midY);
    ctx.lineTo(cx + hw - 2, cy + elevPx * 0.5);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Top floor/path surface (drawn from cached 2D floor generator into top diamond)
  const topTex = buildFloorTileTexture(pal, variant, isPath, seed + 13);
  const srcCanvas = topTex.source.resource as HTMLCanvasElement;
  ctx.drawImage(srcCanvas, 0, 0);

  // Subtle bevel highlight on front lip
  ctx.beginPath();
  ctx.moveTo(cx - hw + 2, cy + 1);
  ctx.lineTo(cx, cy + hh - 0.5);
  ctx.lineTo(cx + hw - 2, cy + 1);
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.08 + rng() * 0.04})`;
  ctx.lineWidth = 1;
  ctx.stroke();

  return Texture.from(canvas);
}

export function getRegionTextureAtlas(region: RegionDefinition): RegionTextureAtlas {
  const cached = atlasCache.get(region.id);
  if (cached) return cached;

  const pal = region.palette;
  const baseSeed = region.id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17);

  const floorVariants = Array.from({ length: 6 }, (_, i) =>
    buildFloorTileTexture(pal, i, false, baseSeed + 100 + i * 37),
  );
  const pathVariants = Array.from({ length: 4 }, (_, i) =>
    buildFloorTileTexture(pal, i, true, baseSeed + 300 + i * 41),
  );
  const hazardVariants = Array.from({ length: 4 }, (_, i) =>
    buildHazardTileTexture(pal, i, baseSeed + 500 + i * 43),
  );
  const startTile = buildSpecialFloorTexture(pal, false, baseSeed + 700);
  const portalTile = buildSpecialFloorTexture(pal, true, baseSeed + 750);

  const wallHeights = [26, 35, 44];
  const wallTiers = wallHeights.map((elev, tierIdx) =>
    Array.from({ length: 3 }, (_, v) =>
      buildWallTileTexture(pal, elev, v, baseSeed + 900 + tierIdx * 100 + v * 29),
    ),
  );

  const pillarVariants = Array.from({ length: 3 }, (_, i) =>
    buildPillarTexture(pal, i, baseSeed + 1400 + i * 53),
  );

  const brazierBase = buildBrazierBaseTexture(pal);

  const decals = {
    rubble: Array.from({ length: 4 }, (_, i) => buildDecalTexture(pal, 'rubble', baseSeed + 1600 + i * 19)),
    moss: Array.from({ length: 3 }, (_, i) => buildDecalTexture(pal, 'moss', baseSeed + 1700 + i * 23)),
    cracks: Array.from({ length: 3 }, (_, i) => buildDecalTexture(pal, 'cracks', baseSeed + 1800 + i * 29)),
    bones: Array.from({ length: 3 }, (_, i) => buildDecalTexture(pal, 'bones', baseSeed + 1900 + i * 31)),
    crystal: Array.from({ length: 3 }, (_, i) => buildDecalTexture(pal, 'crystal', baseSeed + 2000 + i * 37)),
  };

  const aoShadow = buildAoShadowTexture();

  const dirs: EdgeDir[] = ['n', 'e', 's', 'w'];
  const roundedEdges = {
    floor: Object.fromEntries(
      dirs.map((d, i) => [d, buildRoundedEdgeTexture(pal.floorTop, pal.floorAlt, d, false, baseSeed + 2100 + i * 17)]),
    ) as Record<EdgeDir, Texture>,
    path: Object.fromEntries(
      dirs.map((d, i) => [d, buildRoundedEdgeTexture(pal.pathTop, pal.pathAlt, d, false, baseSeed + 2200 + i * 19)]),
    ) as Record<EdgeDir, Texture>,
    contour: Object.fromEntries(
      dirs.map((d, i) => [d, buildRoundedEdgeTexture(0, 0, d, true, baseSeed + 2300 + i * 23)]),
    ) as Record<EdgeDir, Texture>,
  };

  const stepLines = Object.fromEntries(
    dirs.map((d) => [d, buildStepLineTexture(d)]),
  ) as Record<EdgeDir, Texture>;

  const terraceFloor = [1, 2, 3].map((elev) =>
    Array.from({ length: 3 }, (_, v) =>
      buildTerraceTileTexture(pal, elev, false, v, baseSeed + 2500 + elev * 100 + v * 31),
    ),
  );
  const terracePath = [1, 2, 3].map((elev) =>
    Array.from({ length: 2 }, (_, v) =>
      buildTerraceTileTexture(pal, elev, true, v, baseSeed + 2900 + elev * 100 + v * 37),
    ),
  );

  const atlas: RegionTextureAtlas = {
    floorVariants,
    pathVariants,
    hazardVariants,
    startTile,
    portalTile,
    wallTiers,
    pillarVariants,
    brazierBase,
    decals,
    aoShadow,
    roundedEdges,
    stepLines,
    terraceFloor,
    terracePath,
  };

  atlasCache.set(region.id, atlas);
  return atlas;
}

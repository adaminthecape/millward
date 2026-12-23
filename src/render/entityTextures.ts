import { Texture } from 'pixi.js';
import { resolveGearVisuals, type MaterialPalette } from '../sim/items/materialTiers';
import type {
  ClassId,
  EnemyArchetype,
  EnemyTier,
  EquipmentItem,
  EquipSlot,
} from '../sim/types';

let softGlowTex: Texture | null = null;
const enemyTexCache = new Map<string, Texture>();
const playerTexCache = new Map<string, Texture>();

const INK = '#0a0b0f';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'square';
  ctx.miterLimit = 3;
  return [canvas, ctx];
}

/** Draw a crisp faceted low-poly polygon with flat fill and optional dark outline */
function poly(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  fill: string,
  stroke?: string,
  lineWidth = 1.8,
): void {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function seg(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stroke: string,
  lineWidth = 2,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function tierAccent(tier: EnemyTier, fallback: string): string {
  if (tier === 'boss') return '#f97316';
  if (tier === 'rare') return '#facc15';
  if (tier === 'magic') return '#60a5fa';
  return fallback;
}

/**
 * Smooth Gaussian-like radial glow texture (white-to-transparent) tinted at runtime
 * and rendered with `blendMode = 'add'` for atmospheric brazier/portal/aura lighting.
 */
export function getSoftGlowTexture(): Texture {
  if (softGlowTex) return softGlowTex;
  const size = 128;
  const half = size / 2;
  const [canvas, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.58)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.16)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  softGlowTex = Texture.from(canvas);
  return softGlowTex;
}

/**
 * Builds (and caches by gear signature) a crisp 2x-resolution (160x192 -> rendered at 0.5 scale)
 * 2003-era low-poly faceted isometric hero sprite that reflects the player's actual equipped
 * `gearClass` silhouettes and `materialTier` palettes.
 * Foot anchor sits at (80, 168) -> normalized anchor (0.5, 0.875).
 */
export function getPlayerSpriteTexture(
  classId: ClassId,
  equipped: Record<EquipSlot, EquipmentItem | null>,
  gearSignature: string,
): Texture {
  const cached = playerTexCache.get(gearSignature);
  if (cached) return cached;

  if (playerTexCache.size > 24) {
    const firstKey = playerTexCache.keys().next().value;
    if (firstKey) {
      playerTexCache.get(firstKey)?.destroy(true);
      playerTexCache.delete(firstKey);
    }
  }

  const W = 160;
  const H = 192;
  const cx = 80;
  const footY = 168;
  const [canvas, ctx] = makeCanvas(W, H);

  const helmVis = equipped.helmet ? resolveGearVisuals(equipped.helmet) : null;
  const bodyVis = equipped.body ? resolveGearVisuals(equipped.body) : null;
  const pantsVis = equipped.pants ? resolveGearVisuals(equipped.pants) : null;
  const glovesVis = equipped.gloves ? resolveGearVisuals(equipped.gloves) : null;
  const bootsVis = equipped.boots ? resolveGearVisuals(equipped.boots) : null;
  const weaponVis = equipped.leftHand ? resolveGearVisuals(equipped.leftHand) : null;
  const offhandVis = equipped.rightHand ? resolveGearVisuals(equipped.rightHand) : null;

  const cloakPal: MaterialPalette =
    classId === 'warrior'
      ? { light: '#b84a1e', mid: '#872f10', dark: '#4d1908', trim: '#eab308' }
      : classId === 'mage'
        ? { light: '#4e6fc4', mid: '#2d468c', dark: '#172554', trim: '#93c5fd' }
        : { light: '#2f8a65', mid: '#1d5e43', dark: '#0f3626', trim: '#86efac' };

  const bodyPal: MaterialPalette = bodyVis?.palette ?? {
    light: '#6e655c',
    mid: '#4a433d',
    dark: '#2b2723',
    trim: '#9e9284',
  };
  const legPal: MaterialPalette = pantsVis?.palette ?? {
    light: '#59534c',
    mid: '#3b3732',
    dark: '#211e1b',
    trim: '#7d7469',
  };
  const bootPal: MaterialPalette = bootsVis?.palette ?? {
    light: '#614a38',
    mid: '#3d2e22',
    dark: '#211811',
    trim: '#8a6d52',
  };
  const glovePal: MaterialPalette = glovesVis?.palette ?? {
    light: '#736558',
    mid: '#4a4037',
    dark: '#29231e',
    trim: '#a19180',
  };

  // === 1. ANGULAR FACETED CAPE (behind body) ===
  poly(
    ctx,
    [
      [cx - 18, footY - 84],
      [cx + 12, footY - 84],
      [cx + 16, footY - 18],
      [cx - 8, footY - 12],
      [cx - 30, footY - 18],
      [cx - 26, footY - 54],
    ],
    cloakPal.mid,
    INK,
    2,
  );
  poly(
    ctx,
    [
      [cx - 18, footY - 84],
      [cx - 4, footY - 84],
      [cx - 12, footY - 14],
      [cx - 30, footY - 18],
      [cx - 26, footY - 54],
    ],
    cloakPal.light,
  );
  poly(
    ctx,
    [
      [cx - 4, footY - 84],
      [cx + 12, footY - 84],
      [cx + 16, footY - 18],
      [cx - 8, footY - 12],
    ],
    cloakPal.dark,
  );
  // Crisp outer cape border
  poly(
    ctx,
    [
      [cx - 18, footY - 84],
      [cx + 12, footY - 84],
      [cx + 16, footY - 18],
      [cx - 8, footY - 12],
      [cx - 30, footY - 18],
      [cx - 26, footY - 54],
    ],
    'transparent',
    INK,
    2,
  );

  // === 2. LEGS / ROBE BOTTOMS (Faceted 3/4 isometric stance) ===
  if (pantsVis?.gearClass === 'robe_bottoms') {
    poly(
      ctx,
      [
        [cx - 15, footY - 50],
        [cx + 15, footY - 50],
        [cx + 22, footY - 12],
        [cx + 2, footY - 8],
        [cx - 20, footY - 12],
      ],
      legPal.mid,
    );
    poly(
      ctx,
      [
        [cx - 15, footY - 50],
        [cx + 1, footY - 50],
        [cx + 2, footY - 8],
        [cx - 20, footY - 12],
      ],
      legPal.light,
    );
    poly(
      ctx,
      [
        [cx + 1, footY - 50],
        [cx + 15, footY - 50],
        [cx + 22, footY - 12],
        [cx + 2, footY - 8],
      ],
      legPal.dark,
    );
    poly(
      ctx,
      [
        [cx - 19, footY - 16],
        [cx + 2, footY - 12],
        [cx + 21, footY - 16],
        [cx + 22, footY - 12],
        [cx + 2, footY - 8],
        [cx - 20, footY - 12],
      ],
      legPal.trim,
      INK,
      1.2,
    );
    poly(
      ctx,
      [
        [cx - 15, footY - 50],
        [cx + 15, footY - 50],
        [cx + 22, footY - 12],
        [cx + 2, footY - 8],
        [cx - 20, footY - 12],
      ],
      'transparent',
      INK,
      2,
    );
  } else {
    // Left (back) leg
    poly(
      ctx,
      [
        [cx - 14, footY - 50],
        [cx - 2, footY - 50],
        [cx - 4, footY - 16],
        [cx - 16, footY - 16],
      ],
      legPal.mid,
      INK,
      1.9,
    );
    poly(
      ctx,
      [
        [cx - 14, footY - 50],
        [cx - 8, footY - 50],
        [cx - 10, footY - 16],
        [cx - 16, footY - 16],
      ],
      legPal.light,
    );
    // Right (front) leg
    poly(
      ctx,
      [
        [cx + 2, footY - 50],
        [cx + 14, footY - 50],
        [cx + 17, footY - 16],
        [cx + 5, footY - 16],
      ],
      legPal.dark,
      INK,
      1.9,
    );
    poly(
      ctx,
      [
        [cx + 2, footY - 50],
        [cx + 8, footY - 50],
        [cx + 11, footY - 16],
        [cx + 5, footY - 16],
      ],
      legPal.mid,
    );
    // Faceted knee guards
    poly(
      ctx,
      [
        [cx - 15, footY - 34],
        [cx - 5, footY - 34],
        [cx - 6, footY - 27],
        [cx - 14, footY - 27],
      ],
      legPal.trim,
      INK,
      1.4,
    );
    poly(
      ctx,
      [
        [cx + 4, footY - 34],
        [cx + 14, footY - 34],
        [cx + 15, footY - 27],
        [cx + 5, footY - 27],
      ],
      legPal.trim,
      INK,
      1.4,
    );
  }

  // === 3. FACETED BOOTS ===
  const isSlippers = bootsVis?.gearClass === 'slippers';
  const drawFacetedBoot = (bx: number, flip: number) => {
    const toeX = bx + (isSlippers ? 14 : 11) * flip;
    const toeY = isSlippers ? footY - 11 : footY - 7;
    poly(
      ctx,
      [
        [bx - 6, footY - 18],
        [bx + 6, footY - 18],
        [bx + 7, footY - 9],
        [toeX, toeY],
        [bx + 9 * flip, footY - 2],
        [bx - 7, footY - 2],
      ],
      bootPal.mid,
      INK,
      1.9,
    );
    poly(
      ctx,
      [
        [bx - 6, footY - 18],
        [bx + 1, footY - 18],
        [bx + 1, footY - 3],
        [bx - 6, footY - 3],
      ],
      bootPal.light,
    );
    poly(
      ctx,
      [
        [bx - 6, footY - 18],
        [bx + 6, footY - 18],
        [bx + 6, footY - 14],
        [bx - 6, footY - 14],
      ],
      bootPal.trim,
      INK,
      1.2,
    );
  };
  drawFacetedBoot(cx - 10, -1);
  drawFacetedBoot(cx + 11, 1);

  // === 4. CHISELED LOW-POLY TORSO (Platebody / Chainbody / Jerkin / Robe Top) ===
  const isRobeTop = bodyVis?.gearClass === 'robe_top';
  const isChain = bodyVis?.gearClass === 'chainbody';

  // Left (lit) half & right (shaded) half of chest
  poly(
    ctx,
    [
      [cx - 21, footY - 85],
      [cx, footY - 88],
      [cx, footY - 46],
      [cx - 15, footY - 50],
    ],
    bodyPal.light,
  );
  poly(
    ctx,
    [
      [cx, footY - 88],
      [cx + 21, footY - 85],
      [cx + 15, footY - 50],
      [cx, footY - 46],
    ],
    bodyPal.dark,
  );
  // Central chest bevel facet
  poly(
    ctx,
    [
      [cx - 11, footY - 82],
      [cx + 11, footY - 82],
      [cx + 8, footY - 56],
      [cx - 8, footY - 56],
    ],
    bodyPal.mid,
  );
  // Outer torso silhouette outline
  poly(
    ctx,
    [
      [cx - 21, footY - 85],
      [cx, footY - 88],
      [cx + 21, footY - 85],
      [cx + 15, footY - 50],
      [cx, footY - 46],
      [cx - 15, footY - 50],
    ],
    'transparent',
    INK,
    2.1,
  );

  if (isRobeTop) {
    // Center arcane sash
    poly(
      ctx,
      [
        [cx - 4, footY - 86],
        [cx + 4, footY - 86],
        [cx + 4, footY - 46],
        [cx - 4, footY - 46],
      ],
      bodyPal.trim,
      INK,
      1.3,
    );
  } else if (isChain) {
    // Subtle angular chainmail link rows
    ctx.fillStyle = bodyPal.trim;
    for (let ry = footY - 78; ry <= footY - 58; ry += 6) {
      for (let rx = cx - 10; rx <= cx + 8; rx += 6) {
        ctx.fillRect(rx + (ry % 12 === 0 ? 0 : 2), ry, 3, 2);
      }
    }
  } else {
    // Center breastplate ridge
    seg(ctx, cx, footY - 85, cx, footY - 53, bodyPal.trim, 2);
  }

  // Waist belt & buckle
  poly(
    ctx,
    [
      [cx - 16, footY - 53],
      [cx + 16, footY - 53],
      [cx + 15, footY - 46],
      [cx - 15, footY - 46],
    ],
    '#241d17',
    INK,
    1.6,
  );
  poly(
    ctx,
    [
      [cx - 4, footY - 54],
      [cx + 4, footY - 54],
      [cx + 4, footY - 45],
      [cx - 4, footY - 45],
    ],
    bodyPal.trim,
    INK,
    1.4,
  );

  // === 5. ANGULAR FACETED PAULDRONS & ARTICULATED ARMS ===
  const drawFacetedPauldron = (px: number, dir: number) => {
    poly(
      ctx,
      [
        [px - 10 * dir, footY - 85],
        [px + 4 * dir, footY - 89],
        [px + 13 * dir, footY - 80],
        [px + 10 * dir, footY - 70],
        [px - 6 * dir, footY - 72],
      ],
      dir < 0 ? bodyPal.light : bodyPal.mid,
      INK,
      1.9,
    );
    poly(
      ctx,
      [
        [px + 4 * dir, footY - 89],
        [px + 13 * dir, footY - 80],
        [px + 10 * dir, footY - 70],
        [px + 2 * dir, footY - 78],
      ],
      bodyPal.dark,
    );
    seg(ctx, px - 6 * dir, footY - 72, px + 10 * dir, footY - 70, bodyPal.trim, 2);
  };
  drawFacetedPauldron(cx - 18, -1);
  drawFacetedPauldron(cx + 18, 1);

  // Forearms & faceted gauntlets
  const drawFacetedArm = (ax: number, dir: number) => {
    // Upper + lower arm polygon
    poly(
      ctx,
      [
        [ax, footY - 72],
        [ax + 8 * dir, footY - 72],
        [ax + 12 * dir, footY - 53],
        [ax + 4 * dir, footY - 53],
      ],
      dir < 0 ? bodyPal.mid : bodyPal.dark,
      INK,
      1.8,
    );
    // Faceted gauntlet / hand
    poly(
      ctx,
      [
        [ax + 3 * dir, footY - 55],
        [ax + 13 * dir, footY - 55],
        [ax + 14 * dir, footY - 44],
        [ax + 4 * dir, footY - 44],
      ],
      glovePal.mid,
      INK,
      1.8,
    );
    seg(ctx, ax + 3 * dir, footY - 54, ax + 13 * dir, footY - 54, glovePal.trim, 2);
  };
  drawFacetedArm(cx - 20, -1);
  drawFacetedArm(cx + 20, 1);

  // === 6. HEAD & FACETED HELM / COIF / COWL / CROWN ===
  const headY = footY - 102;
  // Neck
  poly(
    ctx,
    [
      [cx - 5, headY + 8],
      [cx + 5, headY + 8],
      [cx + 6, headY + 16],
      [cx - 6, headY + 16],
    ],
    '#22252e',
    INK,
    1.5,
  );

  const drawFace = () => {
    poly(
      ctx,
      [
        [cx - 9, headY - 6],
        [cx + 9, headY - 6],
        [cx + 10, headY + 6],
        [cx + 3, headY + 12],
        [cx - 7, headY + 10],
      ],
      '#d9b08c',
      INK,
      1.8,
    );
    poly(
      ctx,
      [
        [cx + 2, headY - 6],
        [cx + 9, headY - 6],
        [cx + 10, headY + 6],
        [cx + 3, headY + 12],
      ],
      '#b58763',
    );
    // Crisp dark eyes
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx + 1, headY - 1, 3, 2.5);
    ctx.fillRect(cx + 6, headY - 1, 3, 2.5);
  };

  if (helmVis) {
    const hp = helmVis.palette;
    if (helmVis.gearClass === 'cowl') {
      // Iconic 2003 pointed wizard hat!
      drawFace();
      poly(
        ctx,
        [
          [cx - 18, headY - 4],
          [cx - 11, headY - 9],
          [cx + 11, headY - 9],
          [cx + 18, headY - 4],
          [cx + 11, headY - 1],
          [cx - 11, headY - 1],
        ],
        hp.mid,
        INK,
        1.9,
      );
      poly(
        ctx,
        [
          [cx - 11, headY - 8],
          [cx - 2, headY - 31],
          [cx + 11, headY - 8],
        ],
        hp.mid,
        INK,
        1.9,
      );
      poly(
        ctx,
        [
          [cx - 11, headY - 8],
          [cx - 2, headY - 31],
          [cx, headY - 8],
        ],
        hp.light,
      );
      poly(
        ctx,
        [
          [cx - 11, headY - 11],
          [cx + 11, headY - 11],
          [cx + 11, headY - 7],
          [cx - 11, headY - 7],
        ],
        hp.trim,
        INK,
        1.3,
      );
    } else if (helmVis.gearClass === 'crown') {
      drawFace();
      poly(
        ctx,
        [
          [cx - 11, headY - 5],
          [cx - 11, headY - 20],
          [cx - 5, headY - 12],
          [cx, headY - 24],
          [cx + 5, headY - 12],
          [cx + 11, headY - 20],
          [cx + 11, headY - 5],
        ],
        hp.light,
        INK,
        1.9,
      );
      poly(
        ctx,
        [
          [cx - 11, headY - 9],
          [cx + 11, headY - 9],
          [cx + 11, headY - 5],
          [cx - 11, headY - 5],
        ],
        hp.trim,
        INK,
        1.4,
      );
    } else if (helmVis.gearClass === 'coif') {
      drawFace();
      poly(
        ctx,
        [
          [cx - 12, headY + 9],
          [cx - 13, headY - 8],
          [cx - 5, headY - 16],
          [cx + 6, headY - 16],
          [cx + 12, headY - 7],
          [cx + 10, headY - 2],
          [cx - 5, headY - 5],
          [cx - 6, headY + 9],
        ],
        hp.mid,
        INK,
        1.9,
      );
      poly(
        ctx,
        [
          [cx - 13, headY - 8],
          [cx - 5, headY - 16],
          [cx + 1, headY - 16],
          [cx - 5, headY - 5],
        ],
        hp.light,
      );
      seg(ctx, cx - 10, headY - 7, cx + 10, headY - 7, hp.trim, 2);
    } else if (helmVis.gearClass === 'med_helm') {
      drawFace();
      poly(
        ctx,
        [
          [cx - 12, headY + 4],
          [cx - 11, headY - 10],
          [cx, headY - 16],
          [cx + 11, headY - 10],
          [cx + 12, headY + 4],
          [cx + 8, headY - 2],
          [cx - 8, headY - 2],
        ],
        hp.mid,
        INK,
        1.9,
      );
      poly(
        ctx,
        [
          [cx - 11, headY - 10],
          [cx, headY - 16],
          [cx, headY - 2],
          [cx - 12, headY + 4],
        ],
        hp.light,
      );
      // Nose guard & brow rim
      poly(
        ctx,
        [
          [cx - 11, headY - 5],
          [cx + 11, headY - 5],
          [cx + 11, headY - 2],
          [cx - 11, headY - 2],
        ],
        hp.trim,
        INK,
        1.2,
      );
      poly(
        ctx,
        [
          [cx + 1, headY - 4],
          [cx + 5, headY - 4],
          [cx + 5, headY + 5],
          [cx + 1, headY + 5],
        ],
        hp.light,
        INK,
        1.2,
      );
    } else {
      // Classic 2003 Faceted Full Helm (T-visor + top crest)
      poly(
        ctx,
        [
          [cx - 12, headY - 10],
          [cx, headY - 16],
          [cx + 12, headY - 10],
          [cx + 13, headY + 8],
          [cx + 2, headY + 13],
          [cx - 11, headY + 9],
        ],
        hp.mid,
      );
      poly(
        ctx,
        [
          [cx - 12, headY - 10],
          [cx, headY - 16],
          [cx + 1, headY + 13],
          [cx - 11, headY + 9],
        ],
        hp.light,
      );
      poly(
        ctx,
        [
          [cx, headY - 16],
          [cx + 12, headY - 10],
          [cx + 13, headY + 8],
          [cx + 2, headY + 13],
        ],
        hp.dark,
      );
      poly(
        ctx,
        [
          [cx - 12, headY - 10],
          [cx, headY - 16],
          [cx + 12, headY - 10],
          [cx + 13, headY + 8],
          [cx + 2, headY + 13],
          [cx - 11, headY + 9],
        ],
        'transparent',
        INK,
        2,
      );
      // Center crest & T-visor slit
      poly(
        ctx,
        [
          [cx - 1, headY - 17],
          [cx + 3, headY - 17],
          [cx + 3, headY - 4],
          [cx - 1, headY - 4],
        ],
        hp.trim,
        INK,
        1.2,
      );
      ctx.fillStyle = '#07080c';
      ctx.fillRect(cx - 2, headY - 2, 13, 3.5);
      ctx.fillRect(cx + 3, headY - 2, 3, 11);
      ctx.fillStyle = hp.trim;
      ctx.fillRect(cx + 1, headY - 1, 3, 1.8);
      ctx.fillRect(cx + 7, headY - 1, 3, 1.8);
    }
  } else {
    drawFace();
    // Angular class hood / hair
    poly(
      ctx,
      [
        [cx - 12, headY + 6],
        [cx - 13, headY - 10],
        [cx, headY - 17],
        [cx + 12, headY - 10],
        [cx + 11, headY - 3],
        [cx - 4, headY - 6],
        [cx - 7, headY + 6],
      ],
      cloakPal.mid,
      INK,
      1.9,
    );
  }

  // === 7. FACETED MAIN-HAND WEAPON (Right side of rig) ===
  if (weaponVis && equipped.leftHand) {
    const wp = weaponVis.palette;
    const enh = equipped.leftHand.enhancementLevel;
    ctx.save();
    if (enh >= 3) {
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 7 + enh * 1.2;
    }

    if (weaponVis.gearClass === 'shortbow' || weaponVis.gearClass === 'longbow') {
      const h = weaponVis.gearClass === 'longbow' ? 40 : 30;
      // Bowstring
      seg(ctx, cx + 26, footY - 56 - h, cx + 26, footY - 56 + h, '#cbd5e1', 1.5);
      // Angular low-poly bow limbs
      poly(
        ctx,
        [
          [cx + 24, footY - 56 - h],
          [cx + 28, footY - 56 - h],
          [cx + 43, footY - 56 - h * 0.45],
          [cx + 46, footY - 56],
          [cx + 43, footY - 56 + h * 0.45],
          [cx + 28, footY - 56 + h],
          [cx + 24, footY - 56 + h],
          [cx + 38, footY - 56 + h * 0.42],
          [cx + 41, footY - 56],
          [cx + 38, footY - 56 - h * 0.42],
        ],
        wp.mid,
        INK,
        1.7,
      );
      // Knocked arrow
      seg(ctx, cx + 20, footY - 56, cx + 52, footY - 56, wp.trim, 2.5);
      poly(
        ctx,
        [
          [cx + 56, footY - 56],
          [cx + 49, footY - 60],
          [cx + 49, footY - 52],
        ],
        wp.light,
        INK,
        1.3,
      );
    } else if (weaponVis.gearClass === 'battlestaff') {
      // Tall angular staff + faceted elemental diamond
      poly(
        ctx,
        [
          [cx + 24, footY - 8],
          [cx + 29, footY - 8],
          [cx + 37, footY - 114],
          [cx + 32, footY - 114],
        ],
        wp.mid,
        INK,
        1.8,
      );
      poly(
        ctx,
        [
          [cx + 35, footY - 130],
          [cx + 44, footY - 119],
          [cx + 35, footY - 108],
          [cx + 26, footY - 119],
        ],
        wp.trim,
        INK,
        1.8,
      );
      poly(
        ctx,
        [
          [cx + 35, footY - 127],
          [cx + 35, footY - 111],
          [cx + 29, footY - 119],
        ],
        '#ffffff',
      );
    } else if (weaponVis.gearClass === 'battleaxe') {
      // Wooden haft + faceted double axe head
      poly(
        ctx,
        [
          [cx + 24, footY - 36],
          [cx + 28, footY - 34],
          [cx + 47, footY - 102],
          [cx + 43, footY - 104],
        ],
        '#6b4423',
        INK,
        1.8,
      );
      poly(
        ctx,
        [
          [cx + 39, footY - 96],
          [cx + 25, footY - 104],
          [cx + 28, footY - 82],
          [cx + 41, footY - 84],
        ],
        wp.light,
        INK,
        1.8,
      );
      poly(
        ctx,
        [
          [cx + 45, footY - 94],
          [cx + 60, footY - 96],
          [cx + 54, footY - 76],
          [cx + 42, footY - 82],
        ],
        wp.dark,
        INK,
        1.8,
      );
    } else if (weaponVis.gearClass === 'scimitar') {
      // Iconic curved 2003 Scimitar!
      poly(
        ctx,
        [
          [cx + 28, footY - 52],
          [cx + 42, footY - 74],
          [cx + 50, footY - 96],
          [cx + 58, footY - 106],
          [cx + 56, footY - 90],
          [cx + 47, footY - 68],
          [cx + 33, footY - 49],
        ],
        wp.mid,
        INK,
        1.9,
      );
      poly(
        ctx,
        [
          [cx + 28, footY - 52],
          [cx + 42, footY - 74],
          [cx + 50, footY - 96],
          [cx + 58, footY - 106],
          [cx + 46, footY - 76],
          [cx + 31, footY - 51],
        ],
        wp.light,
      );
      // Crossguard & hilt
      poly(
        ctx,
        [
          [cx + 22, footY - 55],
          [cx + 39, footY - 47],
          [cx + 37, footY - 43],
          [cx + 20, footY - 51],
        ],
        wp.trim,
        INK,
        1.6,
      );
    } else {
      // Faceted Longsword
      poly(
        ctx,
        [
          [cx + 28, footY - 52],
          [cx + 51, footY - 106],
          [cx + 56, footY - 108],
          [cx + 55, footY - 101],
          [cx + 34, footY - 49],
        ],
        wp.mid,
        INK,
        1.9,
      );
      poly(
        ctx,
        [
          [cx + 28, footY - 52],
          [cx + 51, footY - 106],
          [cx + 56, footY - 108],
          [cx + 31, footY - 50],
        ],
        wp.light,
      );
      poly(
        ctx,
        [
          [cx + 21, footY - 55],
          [cx + 40, footY - 47],
          [cx + 38, footY - 43],
          [cx + 19, footY - 51],
        ],
        wp.trim,
        INK,
        1.6,
      );
    }
    ctx.restore();
  }

  // === 8. FACETED OFF-HAND (Kite Shield / Sq Shield / Quiver / Spellbook) ===
  if (offhandVis) {
    const op = offhandVis.palette;
    if (offhandVis.gearClass === 'spellbook') {
      poly(
        ctx,
        [
          [cx - 42, footY - 68],
          [cx - 24, footY - 70],
          [cx - 21, footY - 44],
          [cx - 39, footY - 42],
        ],
        op.mid,
        INK,
        1.9,
      );
      poly(
        ctx,
        [
          [cx - 31, footY - 62],
          [cx - 26, footY - 56],
          [cx - 31, footY - 50],
          [cx - 36, footY - 56],
        ],
        op.trim,
        INK,
        1.2,
      );
    } else if (offhandVis.gearClass === 'quiver') {
      // Arrows poking out
      seg(ctx, cx - 32, footY - 64, cx - 38, footY - 80, '#e2e8f0', 2);
      seg(ctx, cx - 28, footY - 64, cx - 32, footY - 82, op.trim, 2);
      poly(
        ctx,
        [
          [cx - 38, footY - 66],
          [cx - 25, footY - 63],
          [cx - 29, footY - 38],
          [cx - 41, footY - 42],
        ],
        op.mid,
        INK,
        1.9,
      );
    } else if (offhandVis.gearClass === 'sq_shield') {
      poly(
        ctx,
        [
          [cx - 44, footY - 74],
          [cx - 18, footY - 74],
          [cx - 18, footY - 46],
          [cx - 31, footY - 38],
          [cx - 44, footY - 46],
        ],
        op.mid,
      );
      poly(
        ctx,
        [
          [cx - 44, footY - 74],
          [cx - 31, footY - 74],
          [cx - 31, footY - 38],
          [cx - 44, footY - 46],
        ],
        op.light,
      );
      poly(
        ctx,
        [
          [cx - 31, footY - 74],
          [cx - 18, footY - 74],
          [cx - 18, footY - 46],
          [cx - 31, footY - 38],
        ],
        op.dark,
      );
      seg(ctx, cx - 31, footY - 73, cx - 31, footY - 39, op.trim, 3);
      seg(ctx, cx - 43, footY - 58, cx - 19, footY - 58, op.trim, 3);
      poly(
        ctx,
        [
          [cx - 44, footY - 74],
          [cx - 18, footY - 74],
          [cx - 18, footY - 46],
          [cx - 31, footY - 38],
          [cx - 44, footY - 46],
        ],
        'transparent',
        INK,
        2,
      );
    } else {
      // Iconic 2003 Kite Shield
      poly(
        ctx,
        [
          [cx - 45, footY - 78],
          [cx - 17, footY - 78],
          [cx - 19, footY - 52],
          [cx - 31, footY - 34],
          [cx - 43, footY - 52],
        ],
        op.mid,
      );
      poly(
        ctx,
        [
          [cx - 45, footY - 78],
          [cx - 31, footY - 78],
          [cx - 31, footY - 34],
          [cx - 43, footY - 52],
        ],
        op.light,
      );
      poly(
        ctx,
        [
          [cx - 31, footY - 78],
          [cx - 17, footY - 78],
          [cx - 19, footY - 52],
          [cx - 31, footY - 34],
        ],
        op.dark,
      );
      // Inner trim & boss
      poly(
        ctx,
        [
          [cx - 41, footY - 74],
          [cx - 21, footY - 74],
          [cx - 23, footY - 54],
          [cx - 31, footY - 40],
          [cx - 39, footY - 54],
        ],
        'transparent',
        op.trim,
        2,
      );
      poly(
        ctx,
        [
          [cx - 31, footY - 63],
          [cx - 27, footY - 58],
          [cx - 31, footY - 53],
          [cx - 35, footY - 58],
        ],
        op.trim,
        INK,
        1.3,
      );
      poly(
        ctx,
        [
          [cx - 45, footY - 78],
          [cx - 17, footY - 78],
          [cx - 19, footY - 52],
          [cx - 31, footY - 34],
          [cx - 43, footY - 52],
        ],
        'transparent',
        INK,
        2.1,
      );
    }
  }

  const tex = Texture.from(canvas);
  playerTexCache.set(gearSignature, tex);
  return tex;
}

/**
 * Builds & caches 2003-era low-poly faceted sprites for all 8 distinct enemy archetypes.
 * Foot anchor sits at (W/2, footY) matching normalized anchor (0.5, 0.875).
 */
export function getEnemySpriteTexture(archetype: EnemyArchetype, tier: EnemyTier): Texture {
  const key = `${archetype}:${tier}`;
  const cached = enemyTexCache.get(key);
  if (cached) return cached;

  const isBoss = archetype === 'boss';
  const isHeavy = archetype === 'brute' || archetype === 'golem';
  const W = isBoss ? 220 : isHeavy ? 184 : 152;
  const H = isBoss ? 240 : isHeavy ? 204 : 168;
  const cx = W / 2;
  const footY = Math.round(H * 0.875);
  const [canvas, ctx] = makeCanvas(W, H);
  const accent = tierAccent(tier, '#ef4444');

  if (archetype === 'shambler') {
    // === BARROW SKELETON: Faceted skull, bone ribcage, iron buckler, curved scimitar ===
    const boneL = '#e6dfd3';
    const boneM = '#bfb5a4';
    const boneD = '#7d7466';
    const cloth = tier === 'magic' ? '#25426b' : tier === 'rare' ? '#6b4d1a' : '#3a2f2a';

    // Bony legs & pelvis
    poly(ctx, [[cx - 12, footY - 40], [cx - 6, footY - 40], [cx - 8, footY - 8], [cx - 14, footY - 8]], boneM, INK, 1.7);
    poly(ctx, [[cx + 6, footY - 40], [cx + 12, footY - 40], [cx + 14, footY - 8], [cx + 8, footY - 8]], boneD, INK, 1.7);
    // Feet
    poly(ctx, [[cx - 16, footY - 9], [cx - 6, footY - 9], [cx - 4, footY - 3], [cx - 17, footY - 3]], boneL, INK, 1.6);
    poly(ctx, [[cx + 6, footY - 9], [cx + 16, footY - 9], [cx + 19, footY - 3], [cx + 6, footY - 3]], boneM, INK, 1.6);
    // Tattered loincloth
    poly(ctx, [[cx - 14, footY - 46], [cx + 14, footY - 46], [cx + 11, footY - 26], [cx, footY - 30], [cx - 12, footY - 24]], cloth, INK, 1.8);

    // Spine & angled ribcage
    poly(ctx, [[cx - 3, footY - 76], [cx + 3, footY - 76], [cx + 4, footY - 45], [cx - 4, footY - 45]], boneD, INK, 1.5);
    for (let i = 0; i < 4; i++) {
      const ry = footY - 72 + i * 6.5;
      const rw = 15 - i * 1.4;
      poly(ctx, [[cx - rw, ry], [cx, ry - 2], [cx + rw, ry], [cx + rw - 2, ry + 3.5], [cx, ry + 2], [cx - rw + 2, ry + 3.5]], i % 2 === 0 ? boneL : boneM, INK, 1.3);
    }

    // Chiseled skull
    const hy = footY - 89;
    poly(ctx, [[cx - 11, hy - 8], [cx, hy - 14], [cx + 11, hy - 8], [cx + 10, hy + 4], [cx + 6, hy + 11], [cx - 5, hy + 11], [cx - 10, hy + 4]], boneL, INK, 1.9);
    poly(ctx, [[cx, hy - 14], [cx + 11, hy - 8], [cx + 10, hy + 4], [cx + 6, hy + 11], [cx, hy + 11]], boneM);
    poly(ctx, [[cx - 11, hy - 8], [cx, hy - 14], [cx + 11, hy - 8], [cx + 10, hy + 4], [cx + 6, hy + 11], [cx - 5, hy + 11], [cx - 10, hy + 4]], 'transparent', INK, 1.9);
    // Glowing sunken sockets
    ctx.fillStyle = '#090a0e';
    ctx.fillRect(cx - 5, hy - 2, 5, 4);
    ctx.fillRect(cx + 3, hy - 2, 5, 4);
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 3.5, hy - 1, 2.5, 2.2);
    ctx.fillRect(cx + 4.5, hy - 1, 2.5, 2.2);

    // Rusty iron buckler (left)
    poly(ctx, [[cx - 34, footY - 68], [cx - 16, footY - 68], [cx - 18, footY - 46], [cx - 25, footY - 38], [cx - 33, footY - 46]], '#574e47', INK, 1.8);
    poly(ctx, [[cx - 25, footY - 58], [cx - 21, footY - 53], [cx - 25, footY - 48], [cx - 29, footY - 53]], '#94a3b8', INK, 1.2);

    // Notched curved scimitar (right)
    poly(ctx, [[cx + 18, footY - 54], [cx + 32, footY - 74], [cx + 40, footY - 94], [cx + 46, footY - 88], [cx + 37, footY - 66], [cx + 22, footY - 50]], '#94a3b8', INK, 1.8);
    poly(ctx, [[cx + 13, footY - 56], [cx + 26, footY - 48], [cx + 24, footY - 45], [cx + 11, footY - 53]], '#b45309', INK, 1.4);
  } else if (archetype === 'archer') {
    // === ASHWOOD MARKSMAN: Pointed ranger hood, belted hide jerkin, slung quiver, recurve bow ===
    const hideL = tier === 'magic' ? '#4a70a8' : tier === 'rare' ? '#8c6d2b' : '#4f6e49';
    const hideM = tier === 'magic' ? '#2c4875' : tier === 'rare' ? '#5c4619' : '#314a2e';
    const hideD = tier === 'magic' ? '#192a47' : tier === 'rare' ? '#36270c' : '#1b2b19';

    // Slung quiver behind shoulder
    seg(ctx, cx - 18, footY - 76, cx - 26, footY - 92, '#e2e8f0', 2);
    seg(ctx, cx - 14, footY - 76, cx - 20, footY - 94, '#fbbf24', 2);
    poly(ctx, [[cx - 24, footY - 78], [cx - 12, footY - 74], [cx - 18, footY - 48], [cx - 28, footY - 52]], '#6e4228', INK, 1.8);

    // Legs & ranger boots
    poly(ctx, [[cx - 13, footY - 46], [cx - 2, footY - 46], [cx - 4, footY - 14], [cx - 15, footY - 14]], '#473628', INK, 1.8);
    poly(ctx, [[cx + 2, footY - 46], [cx + 13, footY - 46], [cx + 16, footY - 14], [cx + 5, footY - 14]], '#302318', INK, 1.8);
    poly(ctx, [[cx - 16, footY - 15], [cx - 4, footY - 15], [cx - 3, footY - 3], [cx - 19, footY - 3]], '#261c14', INK, 1.7);
    poly(ctx, [[cx + 5, footY - 15], [cx + 16, footY - 15], [cx + 22, footY - 3], [cx + 5, footY - 3]], '#261c14', INK, 1.7);

    // Faceted hide jerkin & cloak shoulder
    poly(ctx, [[cx - 17, footY - 80], [cx, footY - 83], [cx + 17, footY - 80], [cx + 13, footY - 45], [cx - 13, footY - 45]], hideM, INK, 1.9);
    poly(ctx, [[cx - 17, footY - 80], [cx, footY - 83], [cx, footY - 45], [cx - 13, footY - 45]], hideL);
    poly(ctx, [[cx, footY - 83], [cx + 17, footY - 80], [cx + 13, footY - 45], [cx, footY - 45]], hideD);
    poly(ctx, [[cx - 17, footY - 80], [cx, footY - 83], [cx + 17, footY - 80], [cx + 13, footY - 45], [cx - 13, footY - 45]], 'transparent', INK, 1.9);
    poly(ctx, [[cx - 14, footY - 52], [cx + 14, footY - 52], [cx + 13, footY - 46], [cx - 13, footY - 46]], '#382515', INK, 1.5);

    // Deep pointed hood & shadowed face
    const hy = footY - 93;
    poly(ctx, [[cx - 15, hy + 6], [cx - 12, hy - 10], [cx - 2, hy - 19], [cx + 11, hy - 10], [cx + 12, hy + 6]], hideM, INK, 1.9);
    poly(ctx, [[cx - 12, hy - 10], [cx - 2, hy - 19], [cx, hy + 6], [cx - 15, hy + 6]], hideL);
    poly(ctx, [[cx - 4, hy - 5], [cx + 10, hy - 5], [cx + 9, hy + 6], [cx - 4, hy + 6]], '#0c0d12', INK, 1.4);
    ctx.fillStyle = accent;
    ctx.fillRect(cx + 1, hy - 1, 3, 2.2);
    ctx.fillRect(cx + 6, hy - 1, 3, 2.2);

    // Drawn angular recurve bow & nocked arrow
    seg(ctx, cx + 22, footY - 92, cx + 22, footY - 34, '#cbd5e1', 1.4);
    poly(ctx, [[cx + 20, footY - 92], [cx + 25, footY - 92], [cx + 39, footY - 63], [cx + 25, footY - 34], [cx + 20, footY - 34], [cx + 34, footY - 63]], '#8c5a2b', INK, 1.8);
    seg(ctx, cx + 14, footY - 63, cx + 48, footY - 63, accent, 2.5);
    poly(ctx, [[cx + 52, footY - 63], [cx + 45, footY - 67], [cx + 45, footY - 59]], '#f8fafc', INK, 1.2);
  } else if (archetype === 'skitter') {
    // === CRYPT SPIDER: 8-legged low-poly dark-chitin arachnid! ===
    const chL = tier === 'magic' ? '#4a6ea8' : tier === 'rare' ? '#8c6926' : '#4a4152';
    const chM = tier === 'magic' ? '#2a416b' : tier === 'rare' ? '#574016' : '#2c2533';
    const chD = tier === 'magic' ? '#16233d' : tier === 'rare' ? '#33240a' : '#16121a';
    const stripe = tier === 'normal' ? '#84cc16' : accent;

    // 4 pairs of sharp jointed arachnid legs (back & front)
    const drawLeg = (sx: number, sy: number, kx: number, ky: number, fx: number, fy: number) => {
      seg(ctx, sx, sy, kx, ky, INK, 5.5);
      seg(ctx, kx, ky, fx, fy, INK, 4.5);
      seg(ctx, sx, sy, kx, ky, chL, 2.8);
      seg(ctx, kx, ky, fx, fy, chM, 2.2);
    };
    // Left legs
    drawLeg(cx - 10, footY - 34, cx - 34, footY - 52, cx - 50, footY - 14);
    drawLeg(cx - 12, footY - 28, cx - 38, footY - 40, cx - 52, footY - 4);
    drawLeg(cx - 10, footY - 22, cx - 32, footY - 28, cx - 42, footY + 2);
    drawLeg(cx - 6, footY - 18, cx - 22, footY - 16, cx - 28, footY + 4);
    // Right legs
    drawLeg(cx + 10, footY - 34, cx + 34, footY - 52, cx + 50, footY - 14);
    drawLeg(cx + 12, footY - 28, cx + 38, footY - 40, cx + 52, footY - 4);
    drawLeg(cx + 10, footY - 22, cx + 32, footY - 28, cx + 42, footY + 2);
    drawLeg(cx + 6, footY - 18, cx + 22, footY - 16, cx + 28, footY + 4);

    // Bulbous faceted rear abdomen (elevated)
    poly(ctx, [[cx - 22, footY - 50], [cx - 6, footY - 66], [cx + 14, footY - 62], [cx + 22, footY - 46], [cx + 12, footY - 30], [cx - 14, footY - 30]], chM, INK, 2);
    poly(ctx, [[cx - 22, footY - 50], [cx - 6, footY - 66], [cx + 2, footY - 46], [cx - 14, footY - 30]], chL);
    poly(ctx, [[cx - 6, footY - 66], [cx + 14, footY - 62], [cx + 22, footY - 46], [cx + 2, footY - 46]], chD);
    // Venom hourglass chevron on abdomen
    poly(ctx, [[cx - 6, footY - 56], [cx + 6, footY - 56], [cx, footY - 47], [cx + 6, footY - 38], [cx - 6, footY - 38], [cx, footY - 47]], stripe, INK, 1.2);

    // Front cephalothorax + mandibles + glowing eyes
    poly(ctx, [[cx - 15, footY - 34], [cx, footY - 42], [cx + 15, footY - 34], [cx + 12, footY - 16], [cx, footY - 12], [cx - 12, footY - 16]], chL, INK, 2);
    // Twin fangs
    poly(ctx, [[cx - 10, footY - 16], [cx - 4, footY - 14], [cx - 8, footY - 4]], '#e2e8f0', INK, 1.5);
    poly(ctx, [[cx + 10, footY - 16], [cx + 4, footY - 14], [cx + 8, footY - 4]], '#e2e8f0', INK, 1.5);
    // 4-eye cluster
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 7, footY - 26, 3.5, 3);
    ctx.fillRect(cx - 2, footY - 24, 3, 3);
    ctx.fillRect(cx + 2, footY - 24, 3, 3);
    ctx.fillRect(cx + 6, footY - 26, 3.5, 3);
  } else if (archetype === 'hound') {
    // === CINDER HOUND: Quadruped low-poly dire wolf / hellhound with ember spine ridges! ===
    const furL = tier === 'magic' ? '#4d6ea3' : tier === 'rare' ? '#8c622b' : '#574642';
    const furM = tier === 'magic' ? '#2c4266' : tier === 'rare' ? '#593b18' : '#382a27';
    const furD = tier === 'magic' ? '#172338' : tier === 'rare' ? '#33200b' : '#1f1614';
    const ember = tier === 'normal' ? '#f97316' : accent;

    // Back legs
    poly(ctx, [[cx - 34, footY - 38], [cx - 22, footY - 38], [cx - 28, footY - 16], [cx - 36, footY - 4], [cx - 42, footY - 4], [cx - 38, footY - 18]], furD, INK, 1.8);
    poly(ctx, [[cx - 24, footY - 34], [cx - 14, footY - 34], [cx - 18, footY - 4], [cx - 24, footY - 4]], furM, INK, 1.8);
    // Front legs
    poly(ctx, [[cx + 6, footY - 36], [cx + 16, footY - 36], [cx + 18, footY - 4], [cx + 11, footY - 4]], furM, INK, 1.8);
    poly(ctx, [[cx + 18, footY - 38], [cx + 28, footY - 38], [cx + 32, footY - 4], [cx + 24, footY - 4]], furL, INK, 1.8);

    // Jagged tail
    poly(ctx, [[cx - 36, footY - 44], [cx - 56, footY - 62], [cx - 46, footY - 46], [cx - 34, footY - 36]], furM, INK, 1.8);

    // Muscular angular body
    poly(ctx, [[cx - 36, footY - 48], [cx - 8, footY - 56], [cx + 26, footY - 56], [cx + 30, footY - 34], [cx + 6, footY - 30], [cx - 30, footY - 34]], furM, INK, 2);
    poly(ctx, [[cx - 36, footY - 48], [cx - 8, footY - 56], [cx + 26, footY - 56], [cx + 12, footY - 42], [cx - 28, footY - 40]], furL);
    // Glowing ember dorsal spikes along spine
    poly(ctx, [[cx - 22, footY - 52], [cx - 18, footY - 64], [cx - 11, footY - 54]], ember, INK, 1.4);
    poly(ctx, [[cx - 8, footY - 55], [cx - 3, footY - 68], [cx + 4, footY - 55]], ember, INK, 1.4);
    poly(ctx, [[cx + 6, footY - 56], [cx + 12, footY - 67], [cx + 18, footY - 56]], ember, INK, 1.4);

    // Angular wolf head, pointed ears & snapping jaw
    poly(ctx, [[cx + 18, footY - 62], [cx + 32, footY - 66], [cx + 48, footY - 54], [cx + 46, footY - 46], [cx + 28, footY - 42], [cx + 16, footY - 48]], furL, INK, 2);
    // Pointed ears
    poly(ctx, [[cx + 20, footY - 62], [cx + 17, footY - 76], [cx + 27, footY - 64]], furM, INK, 1.7);
    poly(ctx, [[cx + 28, footY - 64], [cx + 31, footY - 77], [cx + 36, footY - 62]], furL, INK, 1.7);
    // Glowing eye & fangs
    ctx.fillStyle = ember;
    ctx.fillRect(cx + 32, footY - 57, 4.5, 3);
    poly(ctx, [[cx + 36, footY - 47], [cx + 40, footY - 41], [cx + 43, footY - 47]], '#f8fafc', INK, 1.2);
  } else if (archetype === 'cultist') {
    // === DUSK CULTIST: Tall gaunt faceted warlock with peaked hood & arcane crystal staff ===
    const robeL = tier === 'magic' ? '#4e73b8' : tier === 'rare' ? '#8c6922' : '#5e3c78';
    const robeM = tier === 'magic' ? '#2c4880' : tier === 'rare' ? '#594012' : '#3d2252';
    const robeD = tier === 'magic' ? '#172747' : tier === 'rare' ? '#332308' : '#221030';
    const rune = tier === 'normal' ? '#c084fc' : accent;

    // Sweeping angular robes
    poly(ctx, [[cx - 18, footY - 82], [cx + 18, footY - 82], [cx + 26, footY - 6], [cx, footY - 2], [cx - 26, footY - 6]], robeM, INK, 2);
    poly(ctx, [[cx - 18, footY - 82], [cx, footY - 82], [cx, footY - 2], [cx - 26, footY - 6]], robeL);
    poly(ctx, [[cx, footY - 82], [cx + 18, footY - 82], [cx + 26, footY - 6], [cx, footY - 2]], robeD);
    poly(ctx, [[cx - 18, footY - 82], [cx + 18, footY - 82], [cx + 26, footY - 6], [cx, footY - 2], [cx - 26, footY - 6]], 'transparent', INK, 2);

    // Center arcane stole & hem trim
    poly(ctx, [[cx - 5, footY - 82], [cx + 5, footY - 82], [cx + 7, footY - 4], [cx - 7, footY - 4]], rune, INK, 1.4);

    // Angular shoulder mantle
    poly(ctx, [[cx - 28, footY - 72], [cx - 14, footY - 86], [cx + 14, footY - 86], [cx + 28, footY - 72], [cx + 16, footY - 64], [cx - 16, footY - 64]], robeL, INK, 1.9);

    // Dramatic peaked cultist hood
    const hy = footY - 96;
    poly(ctx, [[cx - 15, hy + 10], [cx - 12, hy - 8], [cx, hy - 26], [cx + 12, hy - 8], [cx + 15, hy + 10]], robeM, INK, 2);
    poly(ctx, [[cx - 12, hy - 8], [cx, hy - 26], [cx, hy + 10], [cx - 15, hy + 10]], robeL);
    // Pitch-black face void + glowing arcane eyes
    poly(ctx, [[cx - 7, hy - 4], [cx + 7, hy - 4], [cx + 8, hy + 9], [cx - 8, hy + 9]], '#07060a', INK, 1.4);
    ctx.fillStyle = rune;
    ctx.fillRect(cx - 4, hy + 1, 3, 2.5);
    ctx.fillRect(cx + 2, hy + 1, 3, 2.5);

    // Tall crystal staff (right)
    poly(ctx, [[cx + 24, footY - 6], [cx + 28, footY - 6], [cx + 34, footY - 108], [cx + 30, footY - 108]], '#4a3525', INK, 1.7);
    poly(ctx, [[cx + 32, footY - 126], [cx + 42, footY - 114], [cx + 32, footY - 102], [cx + 22, footY - 114]], rune, INK, 1.8);
    poly(ctx, [[cx + 32, footY - 122], [cx + 32, footY - 106], [cx + 26, footY - 114]], '#ffffff');
  } else if (archetype === 'golem') {
    // === RUNESTONE GOLEM: Massive chiseled-boulder construct with glowing rune seams! ===
    const stL = tier === 'magic' ? '#6c8ab5' : tier === 'rare' ? '#9e8c66' : '#858e99';
    const stM = tier === 'magic' ? '#435a7d' : tier === 'rare' ? '#695b3f' : '#58606b';
    const stD = tier === 'magic' ? '#25344d' : tier === 'rare' ? '#3d3422' : '#323840';
    const rune = tier === 'normal' ? '#38bdf8' : accent;

    // Thick stone pillar legs
    poly(ctx, [[cx - 28, footY - 48], [cx - 6, footY - 48], [cx - 8, footY - 4], [cx - 32, footY - 4]], stM, INK, 2.2);
    poly(ctx, [[cx - 28, footY - 48], [cx - 17, footY - 48], [cx - 20, footY - 4], [cx - 32, footY - 4]], stL);
    poly(ctx, [[cx + 6, footY - 48], [cx + 28, footY - 48], [cx + 32, footY - 4], [cx + 8, footY - 4]], stD, INK, 2.2);
    poly(ctx, [[cx + 6, footY - 48], [cx + 17, footY - 48], [cx + 20, footY - 4], [cx + 8, footY - 4]], stM);

    // Colossal asymmetric boulder torso
    poly(ctx, [[cx - 42, footY - 112], [cx - 14, footY - 126], [cx + 20, footY - 124], [cx + 44, footY - 106], [cx + 32, footY - 48], [cx, footY - 42], [cx - 34, footY - 48]], stM, INK, 2.4);
    poly(ctx, [[cx - 42, footY - 112], [cx - 14, footY - 126], [cx, footY - 42], [cx - 34, footY - 48]], stL);
    poly(ctx, [[cx - 14, footY - 126], [cx + 20, footY - 124], [cx + 44, footY - 106], [cx + 32, footY - 48], [cx, footY - 42]], stD);
    poly(ctx, [[cx - 42, footY - 112], [cx - 14, footY - 126], [cx + 20, footY - 124], [cx + 44, footY - 106], [cx + 32, footY - 48], [cx, footY - 42], [cx - 34, footY - 48]], 'transparent', INK, 2.4);

    // Glowing etched rune core & crack seams
    poly(ctx, [[cx, footY - 102], [cx + 12, footY - 84], [cx, footY - 66], [cx - 12, footY - 84]], rune, INK, 1.6);
    seg(ctx, cx - 26, footY - 96, cx - 10, footY - 84, rune, 2.4);
    seg(ctx, cx + 26, footY - 94, cx + 10, footY - 84, rune, 2.4);

    // Monolithic angular head-slab
    poly(ctx, [[cx - 16, footY - 146], [cx + 16, footY - 146], [cx + 19, footY - 122], [cx - 19, footY - 122]], stL, INK, 2.2);
    ctx.fillStyle = rune;
    ctx.fillRect(cx - 10, footY - 137, 20, 4.5);

    // Massive floating/jointed boulder fists
    poly(ctx, [[cx - 64, footY - 86], [cx - 42, footY - 94], [cx - 38, footY - 56], [cx - 58, footY - 52]], stL, INK, 2.2);
    poly(ctx, [[cx + 42, footY - 94], [cx + 64, footY - 86], [cx + 60, footY - 50], [cx + 38, footY - 56]], stD, INK, 2.2);
    seg(ctx, cx - 58, footY - 70, cx - 42, footY - 70, rune, 2.2);
    seg(ctx, cx + 42, footY - 70, cx + 58, footY - 70, rune, 2.2);
  } else if (archetype === 'brute') {
    // === IRONCLAD WARLORD: Broad-shouldered faceted juggernaut with horned helm & war-maul ===
    const arL = tier === 'magic' ? '#5878a8' : tier === 'rare' ? '#8c6930' : '#735340';
    const arM = tier === 'magic' ? '#364d73' : tier === 'rare' ? '#5c431c' : '#4d3426';
    const arD = tier === 'magic' ? '#1e2c45' : tier === 'rare' ? '#33240d' : '#291a12';

    // Heavy armored legs
    poly(ctx, [[cx - 26, footY - 52], [cx - 6, footY - 52], [cx - 8, footY - 6], [cx - 28, footY - 6]], arM, INK, 2.1);
    poly(ctx, [[cx + 6, footY - 52], [cx + 26, footY - 52], [cx + 28, footY - 6], [cx + 8, footY - 6]], arD, INK, 2.1);

    // Broad chiseled cuirass
    poly(ctx, [[cx - 36, footY - 114], [cx, footY - 120], [cx + 36, footY - 114], [cx + 28, footY - 50], [cx, footY - 44], [cx - 28, footY - 50]], arM, INK, 2.3);
    poly(ctx, [[cx - 36, footY - 114], [cx, footY - 120], [cx, footY - 44], [cx - 28, footY - 50]], arL);
    poly(ctx, [[cx, footY - 120], [cx + 36, footY - 114], [cx + 28, footY - 50], [cx, footY - 44]], arD);
    poly(ctx, [[cx - 36, footY - 114], [cx, footY - 120], [cx + 36, footY - 114], [cx + 28, footY - 50], [cx, footY - 44], [cx - 28, footY - 50]], 'transparent', INK, 2.3);

    // Spiked hexagonal pauldrons (NO cartoon circles!)
    poly(ctx, [[cx - 54, footY - 102], [cx - 40, footY - 122], [cx - 22, footY - 116], [cx - 24, footY - 90], [cx - 46, footY - 88]], arL, INK, 2.1);
    poly(ctx, [[cx + 54, footY - 102], [cx + 40, footY - 122], [cx + 22, footY - 116], [cx + 24, footY - 90], [cx + 46, footY - 88]], arD, INK, 2.1);
    poly(ctx, [[cx - 46, footY - 116], [cx - 56, footY - 130], [cx - 36, footY - 120]], '#cbd5e1', INK, 1.5);
    poly(ctx, [[cx + 46, footY - 116], [cx + 56, footY - 130], [cx + 36, footY - 120]], '#cbd5e1', INK, 1.5);

    // Faceted horned war-helm
    const hy = footY - 134;
    poly(ctx, [[cx - 16, hy - 10], [cx, hy - 18], [cx + 16, hy - 10], [cx + 15, hy + 12], [cx, hy + 16], [cx - 15, hy + 12]], arM, INK, 2.1);
    poly(ctx, [[cx - 16, hy - 10], [cx, hy - 18], [cx, hy + 16], [cx - 15, hy + 12]], arL);
    // Sweeping angular horns
    poly(ctx, [[cx - 14, hy - 8], [cx - 28, hy - 22], [cx - 22, hy - 26], [cx - 8, hy - 14]], '#e2e8f0', INK, 1.7);
    poly(ctx, [[cx + 14, hy - 8], [cx + 28, hy - 22], [cx + 22, hy - 26], [cx + 8, hy - 14]], '#cbd5e1', INK, 1.7);
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 7, hy - 1, 5, 3);
    ctx.fillRect(cx + 3, hy - 1, 5, 3);

    // Colossal faceted war-maul (right)
    poly(ctx, [[cx + 34, footY - 58], [cx + 40, footY - 56], [cx + 66, footY - 136], [cx + 60, footY - 138]], '#5c381c', INK, 2);
    poly(ctx, [[cx + 42, footY - 152], [cx + 78, footY - 140], [cx + 72, footY - 118], [cx + 36, footY - 130]], '#94a3b8', INK, 2.2);
    poly(ctx, [[cx + 42, footY - 152], [cx + 78, footY - 140], [cx + 75, footY - 129], [cx + 39, footY - 141]], '#cbd5e1');
  } else {
    // === REGION / PINNACLE BOSS: Towering faceted Dread Sovereign with sweeping cape, crown & rune-blade ===
    const obL = '#5b5669';
    const obM = '#343040';
    const obD = '#1a1721';

    // Jagged crimson overlord cape
    poly(ctx, [[cx - 40, footY - 134], [cx + 40, footY - 134], [cx + 58, footY - 14], [cx, footY - 6], [cx - 58, footY - 14]], '#7f1d1d', INK, 2.4);
    poly(ctx, [[cx - 40, footY - 134], [cx, footY - 134], [cx, footY - 6], [cx - 58, footY - 14]], '#991b1b');

    // Armored greaves
    poly(ctx, [[cx - 28, footY - 60], [cx - 6, footY - 60], [cx - 8, footY - 6], [cx - 32, footY - 6]], obM, INK, 2.3);
    poly(ctx, [[cx + 6, footY - 60], [cx + 28, footY - 60], [cx + 32, footY - 6], [cx + 8, footY - 6]], obD, INK, 2.3);

    // Chiseled obsidian breastplate
    poly(ctx, [[cx - 42, footY - 136], [cx, footY - 144], [cx + 42, footY - 136], [cx + 30, footY - 58], [cx, footY - 50], [cx - 30, footY - 58]], obM, INK, 2.5);
    poly(ctx, [[cx - 42, footY - 136], [cx, footY - 144], [cx, footY - 50], [cx - 30, footY - 58]], obL);
    poly(ctx, [[cx, footY - 144], [cx + 42, footY - 136], [cx + 30, footY - 58], [cx, footY - 50]], obD);
    poly(ctx, [[cx - 42, footY - 136], [cx, footY - 144], [cx + 42, footY - 136], [cx + 30, footY - 58], [cx, footY - 50], [cx - 30, footY - 58]], 'transparent', INK, 2.5);

    // Molten chest sigil
    poly(ctx, [[cx, footY - 122], [cx + 14, footY - 98], [cx, footY - 74], [cx - 14, footY - 98]], '#f97316', INK, 1.8);
    poly(ctx, [[cx, footY - 114], [cx + 7, footY - 98], [cx, footY - 82], [cx - 7, footY - 98]], '#fde047');

    // Winged obsidian pauldrons
    poly(ctx, [[cx - 68, footY - 132], [cx - 44, footY - 150], [cx - 24, footY - 134], [cx - 34, footY - 106], [cx - 58, footY - 112]], obL, INK, 2.3);
    poly(ctx, [[cx + 68, footY - 132], [cx + 44, footY - 150], [cx + 24, footY - 134], [cx + 34, footY - 106], [cx + 58, footY - 112]], obD, INK, 2.3);

    // Crowned Dread Helm
    const hy = footY - 160;
    poly(ctx, [[cx - 18, hy - 12], [cx, hy - 22], [cx + 18, hy - 12], [cx + 16, hy + 14], [cx, hy + 20], [cx - 16, hy + 14]], obM, INK, 2.3);
    poly(ctx, [[cx - 20, hy - 10], [cx - 22, hy - 34], [cx - 8, hy - 20], [cx, hy - 42], [cx + 8, hy - 20], [cx + 22, hy - 34], [cx + 20, hy - 10]], '#eab308', INK, 2);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(cx - 8, hy - 1, 6, 3.5);
    ctx.fillRect(cx + 3, hy - 1, 6, 3.5);

    // Colossal glowing Rune Greatsword (right)
    poly(ctx, [[cx + 42, footY - 76], [cx + 82, footY - 166], [cx + 92, footY - 172], [cx + 88, footY - 158], [cx + 50, footY - 70]], '#e2e8f0', INK, 2.3);
    seg(ctx, cx + 46, footY - 74, cx + 86, footY - 164, '#f97316', 3);
    poly(ctx, [[cx + 30, footY - 82], [cx + 62, footY - 68], [cx + 58, footY - 62], [cx + 26, footY - 76]], '#eab308', INK, 2);
  }

  const tex = Texture.from(canvas);
  enemyTexCache.set(key, tex);
  return tex;
}

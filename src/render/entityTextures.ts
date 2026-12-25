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

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return [canvas, ctx];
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

interface ShadeRamp {
  spec: string;
  light: string;
  mid: string;
  shade: string;
  dark: string;
  deep: string;
  trimLight: string;
  trim: string;
  trimDark: string;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHexRgb(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${((1 << 24) | (clamp(r) << 16) | (clamp(g) << 8) | clamp(b))
    .toString(16)
    .slice(1)}`;
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHexRgb(a);
  const [br, bg, bb] = parseHexRgb(b);
  return toHexRgb(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function buildShadeRamp(pal: MaterialPalette): ShadeRamp {
  return {
    spec: mixHex(pal.light, '#ffffff', 0.28),
    light: pal.light,
    mid: pal.mid,
    shade: mixHex(pal.mid, pal.dark, 0.52),
    dark: pal.dark,
    deep: mixHex(pal.dark, '#07080d', 0.54),
    trimLight: mixHex(pal.trim, '#ffffff', 0.22),
    trim: pal.trim,
    trimDark: mixHex(pal.trim, '#0f1016', 0.45),
  };
}

/**
 * Draw a crisp gapless low-poly facet (OSRS/RSC flat-shaded style, no black cartoon outline).
 * A 0.45px same-color stroke prevents subpixel seams between adjacent polygons.
 */
function facet(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  fill: string,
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
  ctx.strokeStyle = fill;
  ctx.lineWidth = 0.45;
  ctx.stroke();
}

/** Subtle dark crevice / plate-overlap ambient occlusion seam (never a thick cartoon outline). */
function seam(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  alpha = 0.34,
  width = 1.0,
): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.strokeStyle = `rgba(7, 9, 14, ${alpha})`;
  ctx.lineWidth = width;
  ctx.stroke();
}

/**
 * Builds (and caches by gear signature) a crisp 2x-resolution (160x192 -> rendered at 0.54 scale)
 * 3/4 isometric low-poly faceted hero sprite inspired by OSRS & RuneScape Classic.
 * Uses pure multi-tone polygonal shading (no thick cartoon black outlines) with realistic
 * armored proportions, sculpted pauldrons/knee-cops, 3/4 helm/shield/weapons, and subtle
 * outer silhouette definition.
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

  const canvas = buildPlayerSpriteCanvas(classId, equipped);
  const tex = Texture.from(canvas);
  playerTexCache.set(gearSignature, tex);
  return tex;
}

/**
 * Renders the 3/4 isometric hero sprite onto a standalone 160x192 HTMLCanvasElement
 * (foot anchor at (80, 168)). Reusable for both Pixi textures and UI preview scenes.
 */
export function buildPlayerSpriteCanvas(
  classId: ClassId,
  equipped: Record<EquipSlot, EquipmentItem | null>,
): HTMLCanvasElement {

  const W = 160;
  const H = 192;
  const cx = 80;
  const footY = 168;
  // Draw character onto an offscreen work canvas, then composite with a crisp 1px dark silhouette rim
  const [workCanvas, ctx] = makeCanvas(W, H);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const helmVis = equipped.helmet ? resolveGearVisuals(equipped.helmet) : null;
  const bodyVis = equipped.body ? resolveGearVisuals(equipped.body) : null;
  const pantsVis = equipped.pants ? resolveGearVisuals(equipped.pants) : null;
  const glovesVis = equipped.gloves ? resolveGearVisuals(equipped.gloves) : null;
  const bootsVis = equipped.boots ? resolveGearVisuals(equipped.boots) : null;
  const weaponVis = equipped.leftHand ? resolveGearVisuals(equipped.leftHand) : null;
  const offhandVis = equipped.rightHand ? resolveGearVisuals(equipped.rightHand) : null;
  const amuletVis = equipped.amulet ? resolveGearVisuals(equipped.amulet) : null;

  const cloakRamp = buildShadeRamp(
    classId === 'warrior'
      ? { light: '#a83c1c', mid: '#7a2811', dark: '#471508', trim: '#d4a33b' }
      : classId === 'mage'
        ? { light: '#4765b3', mid: '#2b4280', dark: '#17244d', trim: '#8ab4f8' }
        : { light: '#2d7d5c', mid: '#1d543d', dark: '#0f3023', trim: '#7dd3a8' },
  );

  const bodyRamp = buildShadeRamp(
    bodyVis?.palette ?? {
      light: '#696159',
      mid: '#4a433d',
      dark: '#2b2723',
      trim: '#918578',
    },
  );
  const legRamp = buildShadeRamp(
    pantsVis?.palette ?? {
      light: '#57514b',
      mid: '#3b3732',
      dark: '#221f1c',
      trim: '#787066',
    },
  );
  const bootRamp = buildShadeRamp(
    bootsVis?.palette ?? {
      light: '#6e523d',
      mid: '#4a3626',
      dark: '#291d14',
      trim: '#8c6b4f',
    },
  );
  const gloveRamp = buildShadeRamp(
    glovesVis?.palette ?? {
      light: '#706357',
      mid: '#4d433a',
      dark: '#2c2520',
      trim: '#968778',
    },
  );
  const skinRamp = buildShadeRamp({
    light: '#ddb692',
    mid: '#c49670',
    dark: '#8f6445',
    trim: '#ebd0b5',
  });
  const leatherRamp = buildShadeRamp({
    light: '#6b4d36',
    mid: '#4a3322',
    dark: '#2b1c12',
    trim: '#967150',
  });

  // =========================================================================
  // 1. DRAPED 3/4 CLOAK (behind torso & legs, subtle multi-fold shading)
  // =========================================================================
  // Far/inner shadowed cape panel
  facet(
    ctx,
    [
      [cx - 4, footY - 94],
      [cx + 12, footY - 92],
      [cx + 11, footY - 22],
      [cx - 8, footY - 17],
    ],
    cloakRamp.deep,
  );
  // Central draped fold
  facet(
    ctx,
    [
      [cx - 16, footY - 94],
      [cx - 3, footY - 94],
      [cx - 6, footY - 18],
      [cx - 21, footY - 22],
      [cx - 22, footY - 58],
    ],
    cloakRamp.dark,
  );
  // Outer lit fold catching top-left light
  facet(
    ctx,
    [
      [cx - 19, footY - 92],
      [cx - 12, footY - 92],
      [cx - 15, footY - 21],
      [cx - 26, footY - 25],
      [cx - 24, footY - 62],
    ],
    cloakRamp.mid,
  );
  facet(
    ctx,
    [
      [cx - 19, footY - 92],
      [cx - 16, footY - 92],
      [cx - 20, footY - 58],
      [cx - 26, footY - 25],
      [cx - 24, footY - 62],
    ],
    cloakRamp.light,
  );
  // Subtle lower cape trim band
  facet(
    ctx,
    [
      [cx - 25, footY - 28],
      [cx - 15, footY - 24],
      [cx - 15, footY - 21],
      [cx - 26, footY - 25],
    ],
    cloakRamp.trimDark,
  );

  // =========================================================================
  // 2. FAR/RIGHT ARM (weapon arm behind torso right edge, angled forward)
  // =========================================================================
  // Far pauldron (foreshortened, shaded darker for 3/4 depth)
  facet(
    ctx,
    [
      [cx + 10, footY - 96],
      [cx + 21, footY - 93],
      [cx + 25, footY - 82],
      [cx + 14, footY - 82],
    ],
    bodyRamp.mid,
  );
  facet(
    ctx,
    [
      [cx + 10, footY - 96],
      [cx + 18, footY - 95],
      [cx + 21, footY - 93],
      [cx + 13, footY - 89],
    ],
    bodyRamp.light,
  );
  facet(
    ctx,
    [
      [cx + 14, footY - 82],
      [cx + 25, footY - 82],
      [cx + 23, footY - 76],
      [cx + 13, footY - 78],
    ],
    bodyRamp.dark,
  );

  // Far upper arm
  facet(
    ctx,
    [
      [cx + 14, footY - 80],
      [cx + 22, footY - 79],
      [cx + 25, footY - 65],
      [cx + 17, footY - 66],
    ],
    bodyRamp.shade,
  );
  facet(
    ctx,
    [
      [cx + 18, footY - 79],
      [cx + 22, footY - 79],
      [cx + 25, footY - 65],
      [cx + 21, footY - 65],
    ],
    bodyRamp.dark,
  );
  // Far forearm + vambrace reaching forward-down to weapon grip
  facet(
    ctx,
    [
      [cx + 17, footY - 66],
      [cx + 25, footY - 65],
      [cx + 29, footY - 53],
      [cx + 22, footY - 54],
    ],
    gloveRamp.shade,
  );
  facet(
    ctx,
    [
      [cx + 17, footY - 66],
      [cx + 21, footY - 65],
      [cx + 25, footY - 54],
      [cx + 22, footY - 54],
    ],
    gloveRamp.mid,
  );
  // Wrist cuff
  facet(
    ctx,
    [
      [cx + 20, footY - 58],
      [cx + 28, footY - 57],
      [cx + 29, footY - 54],
      [cx + 21, footY - 55],
    ],
    gloveRamp.dark,
  );

  // =========================================================================
  // 3. WEAPON (held in far/right hand; drawn before fingers wrap over grip)
  // =========================================================================
  const handX = cx + 26;
  const handY = footY - 51;

  if (weaponVis && equipped.leftHand) {
    const wr = buildShadeRamp(weaponVis.palette);
    const enh = equipped.leftHand.enhancementLevel;
    ctx.save();
    if (enh >= 3) {
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 6 + enh * 1.1;
    }

    if (weaponVis.gearClass === 'shortbow' || weaponVis.gearClass === 'longbow') {
      const span = weaponVis.gearClass === 'longbow' ? 38 : 29;
      const bowX = handX;
      const bowY = handY - 1;
      // Subtle taut bowstring
      ctx.beginPath();
      ctx.moveTo(bowX - 13, bowY - span);
      ctx.lineTo(bowX - 16, bowY);
      ctx.lineTo(bowX - 13, bowY + span);
      ctx.strokeStyle = 'rgba(220, 215, 200, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Upper limb (outer lit facet + inner dark belly)
      facet(
        ctx,
        [
          [bowX - 13, bowY - span],
          [bowX - 10, bowY - span],
          [bowX + 2, bowY - span * 0.48],
          [bowX + 4, bowY],
          [bowX, bowY],
          [bowX - 2, bowY - span * 0.45],
        ],
        wr.light,
      );
      facet(
        ctx,
        [
          [bowX - 13, bowY - span],
          [bowX - 2, bowY - span * 0.45],
          [bowX, bowY],
          [bowX - 3, bowY],
          [bowX - 5, bowY - span * 0.44],
        ],
        wr.dark,
      );
      // Lower limb
      facet(
        ctx,
        [
          [bowX + 4, bowY],
          [bowX + 2, bowY + span * 0.48],
          [bowX - 10, bowY + span],
          [bowX - 13, bowY + span],
          [bowX - 2, bowY + span * 0.45],
          [bowX, bowY],
        ],
        wr.mid,
      );
      facet(
        ctx,
        [
          [bowX, bowY],
          [bowX - 2, bowY + span * 0.45],
          [bowX - 13, bowY + span],
          [bowX - 5, bowY + span * 0.44],
          [bowX - 3, bowY],
        ],
        wr.deep,
      );
      // Leather grip wrap (sits directly inside the gauntlet!)
      facet(
        ctx,
        [
          [bowX - 3, bowY - 6],
          [bowX + 4, bowY - 6],
          [bowX + 4, bowY + 6],
          [bowX - 3, bowY + 6],
        ],
        leatherRamp.dark,
      );
      // Knocked arrow
      facet(
        ctx,
        [
          [bowX - 16, bowY - 1.2],
          [bowX + 16, bowY - 1.2],
          [bowX + 16, bowY + 1.2],
          [bowX - 16, bowY + 1.2],
        ],
        wr.trim,
      );
      // Broadhead tip
      facet(
        ctx,
        [
          [bowX + 21, bowY],
          [bowX + 13, bowY - 3.5],
          [bowX + 15, bowY],
        ],
        '#e2e8f0',
      );
      facet(
        ctx,
        [
          [bowX + 21, bowY],
          [bowX + 15, bowY],
          [bowX + 13, bowY + 3.5],
        ],
        '#94a3b8',
      );
    } else if (weaponVis.gearClass === 'battlestaff') {
      // Tapered hardwood staff angled heroically
      facet(
        ctx,
        [
          [handX - 4, footY - 8],
          [handX - 1, footY - 8],
          [handX + 11, footY - 118],
          [handX + 8, footY - 118],
        ],
        wr.light,
      );
      facet(
        ctx,
        [
          [handX - 1, footY - 8],
          [handX + 2, footY - 8],
          [handX + 14, footY - 118],
          [handX + 11, footY - 118],
        ],
        wr.dark,
      );
      // Metal ferrule & prongs
      facet(
        ctx,
        [
          [handX + 7, footY - 116],
          [handX + 15, footY - 116],
          [handX + 14, footY - 110],
          [handX + 8, footY - 110],
        ],
        wr.trimDark,
      );
      // Faceted arcane orb/crystal
      const ox = handX + 12;
      const oy = footY - 125;
      facet(ctx, [[ox, oy - 10], [ox + 8, oy], [ox, oy], [ox - 8, oy]], wr.trimLight);
      facet(ctx, [[ox, oy - 10], [ox, oy], [ox - 8, oy]], '#ffffff');
      facet(ctx, [[ox - 8, oy], [ox, oy], [ox, oy + 10]], wr.trim);
      facet(ctx, [[ox, oy], [ox + 8, oy], [ox, oy + 10]], wr.trimDark);
    } else if (weaponVis.gearClass === 'battleaxe') {
      // Angled wooden haft
      facet(
        ctx,
        [
          [handX - 4, handY + 12],
          [handX - 1, handY + 13],
          [handX + 18, handY - 54],
          [handX + 15, handY - 55],
        ],
        leatherRamp.light,
      );
      facet(
        ctx,
        [
          [handX - 1, handY + 13],
          [handX + 2, handY + 14],
          [handX + 21, handY - 53],
          [handX + 18, handY - 54],
        ],
        leatherRamp.dark,
      );
      // Sculpted metallic double-crescent axe head
      const ax = handX + 17;
      const ay = handY - 46;
      // Inner blade
      facet(ctx, [[ax - 2, ay - 7], [ax - 15, ay - 14], [ax - 12, ay + 6], [ax - 2, ay + 5]], wr.mid);
      facet(ctx, [[ax - 15, ay - 14], [ax - 11, ay - 10], [ax - 9, ay + 4], [ax - 12, ay + 6]], wr.spec);
      // Outer blade
      facet(ctx, [[ax + 3, ay - 6], [ax + 18, ay - 10], [ax + 13, ay + 12], [ax + 2, ay + 6]], wr.shade);
      facet(ctx, [[ax + 18, ay - 10], [ax + 14, ay - 7], [ax + 10, ay + 9], [ax + 13, ay + 12]], wr.light);
      // Socket cap
      facet(ctx, [[ax - 3, ay - 11], [ax + 4, ay - 9], [ax + 3, ay + 7], [ax - 3, ay + 6]], wr.dark);
    } else if (weaponVis.gearClass === 'scimitar') {
      // Iconic curved OSRS Scimitar sweeping upward-forward
      // Grip & pommel
      facet(
        ctx,
        [
          [handX - 3, handY + 7],
          [handX + 1, handY + 8],
          [handX + 5, handY - 3],
          [handX + 1, handY - 4],
        ],
        leatherRamp.dark,
      );
      // Swept curved blade — bright cutting-edge bevel
      facet(
        ctx,
        [
          [handX + 2, handY - 4],
          [handX + 14, handY - 26],
          [handX + 22, handY - 48],
          [handX + 29, handY - 59],
          [handX + 25, handY - 45],
          [handX + 17, handY - 24],
          [handX + 5, handY - 3],
        ],
        wr.spec,
      );
      // Darker spine bevel
      facet(
        ctx,
        [
          [handX + 5, handY - 3],
          [handX + 17, handY - 24],
          [handX + 25, handY - 45],
          [handX + 29, handY - 59],
          [handX + 29, handY - 44],
          [handX + 21, handY - 22],
          [handX + 9, handY - 1],
        ],
        wr.shade,
      );
      // Curved knuckle guard
      facet(
        ctx,
        [
          [handX - 3, handY - 6],
          [handX + 12, handY + 1],
          [handX + 10, handY + 4],
          [handX - 4, handY - 3],
        ],
        wr.trim,
      );
    } else {
      // Faceted OSRS Longsword with center fuller ridge
      // Grip & pommel
      facet(
        ctx,
        [
          [handX - 3, handY + 8],
          [handX + 1, handY + 9],
          [handX + 5, handY - 3],
          [handX + 1, handY - 4],
        ],
        leatherRamp.dark,
      );
      facet(
        ctx,
        [
          [handX - 5, handY + 8],
          [handX - 1, handY + 7],
          [handX + 1, handY + 11],
          [handX - 3, handY + 12],
        ],
        wr.trim,
      );
      // Lit upper-left blade bevel
      facet(
        ctx,
        [
          [handX + 2, handY - 5],
          [handX + 23, handY - 55],
          [handX + 29, handY - 60],
          [handX + 5, handY - 3],
        ],
        wr.spec,
      );
      // Shaded lower-right blade bevel
      facet(
        ctx,
        [
          [handX + 5, handY - 3],
          [handX + 29, handY - 60],
          [handX + 27, handY - 52],
          [handX + 8, handY - 1],
        ],
        wr.shade,
      );
      // Tapered metallic crossguard
      facet(
        ctx,
        [
          [handX - 4, handY - 7],
          [handX + 14, handY + 1],
          [handX + 13, handY + 4],
          [handX - 5, handY - 4],
        ],
        wr.trim,
      );
      facet(
        ctx,
        [
          [handX - 4, handY - 7],
          [handX + 5, handY - 3],
          [handX + 4, handY - 1],
          [handX - 5, handY - 4],
        ],
        wr.trimLight,
      );
    }
    ctx.restore();
  }

  // Far armored gauntlet / fist wrapping cleanly over weapon grip
  facet(
    ctx,
    [
      [handX - 4, handY - 4],
      [handX + 4, handY - 3],
      [handX + 5, handY + 4],
      [handX - 3, handY + 4],
    ],
    gloveRamp.mid,
  );
  facet(
    ctx,
    [
      [handX - 4, handY - 4],
      [handX + 2, handY - 3],
      [handX + 1, handY + 1],
      [handX - 4, handY + 1],
    ],
    gloveRamp.light,
  );
  facet(
    ctx,
    [
      [handX + 1, handY - 3],
      [handX + 4, handY - 3],
      [handX + 5, handY + 4],
      [handX - 1, handY + 4],
    ],
    gloveRamp.dark,
  );

  // =========================================================================
  // 4. LEGS, SCULPTED KNEE-COPS, & 3/4 SABATONS / BOOTS
  // =========================================================================
  const isSlippers = bootsVis?.gearClass === 'slippers';
  const drawBoot34 = (ankleX: number, ankleY: number, isFar: boolean) => {
    const toeDx = isSlippers ? 13 : 11;
    // Leather/trim ankle cuff (distinct OSRS boot collar!)
    facet(
      ctx,
      [
        [ankleX - 6, ankleY - 4],
        [ankleX + 6, ankleY - 4],
        [ankleX + 7, ankleY + 1],
        [ankleX - 6, ankleY + 1],
      ],
      isFar ? leatherRamp.dark : leatherRamp.mid,
    );
    facet(
      ctx,
      [
        [ankleX - 6, ankleY - 4],
        [ankleX + 1, ankleY - 4],
        [ankleX + 1, ankleY + 1],
        [ankleX - 6, ankleY + 1],
      ],
      isFar ? leatherRamp.mid : leatherRamp.light,
    );
    // Top instep wedge (lit plane)
    facet(
      ctx,
      [
        [ankleX - 5, ankleY + 1],
        [ankleX + 5, ankleY + 1],
        [ankleX + toeDx, ankleY + 9],
        [ankleX + 1, ankleY + 10],
      ],
      isFar ? bootRamp.mid : bootRamp.light,
    );
    // Outer/side heel plane (shaded)
    facet(
      ctx,
      [
        [ankleX - 6, ankleY + 1],
        [ankleX + 1, ankleY + 10],
        [ankleX + 1, ankleY + 14],
        [ankleX - 7, ankleY + 11],
      ],
      isFar ? bootRamp.deep : bootRamp.dark,
    );
    // Front toe cap & sole
    facet(
      ctx,
      [
        [ankleX + 1, ankleY + 10],
        [ankleX + toeDx, ankleY + 9],
        [ankleX + toeDx - 1, ankleY + 13],
        [ankleX + 1, ankleY + 14],
      ],
      isFar ? bootRamp.dark : bootRamp.shade,
    );
    // Subtle dark sole edge
    seam(
      ctx,
      [
        [ankleX - 7, ankleY + 11],
        [ankleX + 1, ankleY + 14],
        [ankleX + toeDx - 1, ankleY + 13],
      ],
      0.5,
      1.2,
    );
  };

  if (pantsVis?.gearClass === 'robe_bottoms') {
    // Peeking boot toes beneath robe hem
    drawBoot34(cx + 8, footY - 14, true);
    drawBoot34(cx - 8, footY - 13, false);

    // Draped 3/4 robe skirt with vertical low-poly pleats
    facet(
      ctx,
      [
        [cx - 12, footY - 60],
        [cx + 13, footY - 60],
        [cx + 19, footY - 12],
        [cx + 2, footY - 8],
        [cx - 19, footY - 12],
      ],
      legRamp.mid,
    );
    // Left lit pleat
    facet(
      ctx,
      [
        [cx - 12, footY - 60],
        [cx - 4, footY - 60],
        [cx - 6, footY - 10],
        [cx - 19, footY - 12],
      ],
      legRamp.light,
    );
    // Center-left highlight ridge
    facet(
      ctx,
      [
        [cx - 4, footY - 60],
        [cx + 3, footY - 60],
        [cx + 5, footY - 8],
        [cx - 6, footY - 10],
      ],
      legRamp.mid,
    );
    // Right shaded pleat
    facet(
      ctx,
      [
        [cx + 3, footY - 60],
        [cx + 13, footY - 60],
        [cx + 19, footY - 12],
        [cx + 5, footY - 8],
      ],
      legRamp.dark,
    );
    // Deep fold shadow crease
    facet(
      ctx,
      [
        [cx + 9, footY - 60],
        [cx + 13, footY - 60],
        [cx + 19, footY - 12],
        [cx + 13, footY - 10],
      ],
      legRamp.deep,
    );
    // Trim border along hem
    facet(
      ctx,
      [
        [cx - 18, footY - 16],
        [cx + 2, footY - 12],
        [cx + 18, footY - 16],
        [cx + 19, footY - 12],
        [cx + 2, footY - 8],
        [cx - 19, footY - 12],
      ],
      legRamp.trim,
    );
    facet(
      ctx,
      [
        [cx + 2, footY - 12],
        [cx + 18, footY - 16],
        [cx + 19, footY - 12],
        [cx + 2, footY - 8],
      ],
      legRamp.trimDark,
    );
  } else {
    const isChaps = pantsVis?.gearClass === 'chaps';
    // --- FAR/RIGHT LEG (stepping slightly forward-right) ---
    // Far thigh (cuisse)
    facet(
      ctx,
      [
        [cx + 1, footY - 60],
        [cx + 13, footY - 59],
        [cx + 15, footY - 38],
        [cx + 5, footY - 38],
      ],
      legRamp.shade,
    );
    facet(
      ctx,
      [
        [cx + 1, footY - 60],
        [cx + 7, footY - 59],
        [cx + 10, footY - 38],
        [cx + 5, footY - 38],
      ],
      isChaps ? leatherRamp.dark : legRamp.mid,
    );
    // Far shin (greave)
    facet(
      ctx,
      [
        [cx + 5, footY - 35],
        [cx + 14, footY - 35],
        [cx + 12, footY - 14],
        [cx + 5, footY - 14],
      ],
      legRamp.dark,
    );
    facet(
      ctx,
      [
        [cx + 5, footY - 35],
        [cx + 10, footY - 35],
        [cx + 9, footY - 14],
        [cx + 5, footY - 14],
      ],
      legRamp.shade,
    );
    // Far sculpted 3D knee-cop (poleyn)
    if (!isChaps) {
      facet(
        ctx,
        [
          [cx + 5, footY - 40],
          [cx + 12, footY - 41],
          [cx + 16, footY - 37],
          [cx + 10, footY - 35],
        ],
        legRamp.light,
      );
      facet(
        ctx,
        [
          [cx + 5, footY - 40],
          [cx + 10, footY - 35],
          [cx + 16, footY - 37],
          [cx + 13, footY - 32],
          [cx + 6, footY - 33],
        ],
        legRamp.dark,
      );
    }
    drawBoot34(cx + 8, footY - 14, true);

    // --- NEAR/LEFT LEG (closer to viewer, fuller lighting) ---
    // Near thigh (cuisse)
    facet(
      ctx,
      [
        [cx - 13, footY - 59],
        [cx - 1, footY - 60],
        [cx - 2, footY - 38],
        [cx - 13, footY - 37],
      ],
      legRamp.mid,
    );
    facet(
      ctx,
      [
        [cx - 13, footY - 59],
        [cx - 6, footY - 59],
        [cx - 7, footY - 37],
        [cx - 13, footY - 37],
      ],
      legRamp.light,
    );
    facet(
      ctx,
      [
        [cx - 4, footY - 60],
        [cx - 1, footY - 60],
        [cx - 2, footY - 38],
        [cx - 5, footY - 38],
      ],
      isChaps ? leatherRamp.dark : legRamp.dark,
    );
    // Near shin (greave)
    facet(
      ctx,
      [
        [cx - 13, footY - 34],
        [cx - 3, footY - 35],
        [cx - 5, footY - 13],
        [cx - 13, footY - 13],
      ],
      legRamp.mid,
    );
    facet(
      ctx,
      [
        [cx - 13, footY - 34],
        [cx - 8, footY - 34],
        [cx - 9, footY - 13],
        [cx - 13, footY - 13],
      ],
      legRamp.light,
    );
    facet(
      ctx,
      [
        [cx - 7, footY - 35],
        [cx - 3, footY - 35],
        [cx - 5, footY - 13],
        [cx - 8, footY - 13],
      ],
      legRamp.dark,
    );
    // Near sculpted 3D knee-cop (protruding faceted diamond dome like OSRS!)
    if (!isChaps) {
      // Top-lit bevel of knee-cop
      facet(
        ctx,
        [
          [cx - 14, footY - 39],
          [cx - 7, footY - 41],
          [cx - 1, footY - 37],
          [cx - 7, footY - 35],
        ],
        legRamp.spec,
      );
      // Front-mid facet
      facet(
        ctx,
        [
          [cx - 14, footY - 39],
          [cx - 7, footY - 35],
          [cx - 8, footY - 31],
          [cx - 13, footY - 33],
        ],
        legRamp.mid,
      );
      // Lower-right shadow facet
      facet(
        ctx,
        [
          [cx - 7, footY - 35],
          [cx - 1, footY - 37],
          [cx - 3, footY - 32],
          [cx - 8, footY - 31],
        ],
        legRamp.dark,
      );
      seam(
        ctx,
        [
          [cx - 13, footY - 33],
          [cx - 8, footY - 31],
          [cx - 3, footY - 32],
        ],
        0.38,
        1.0,
      );
    } else {
      // Leather knee-strap for chaps
      facet(
        ctx,
        [
          [cx - 13, footY - 37],
          [cx - 2, footY - 38],
          [cx - 2, footY - 34],
          [cx - 13, footY - 34],
        ],
        legRamp.trimDark,
      );
    }
    drawBoot34(cx - 9, footY - 13, false);

    // Groin / Pelvis fauld connector so legs join the torso naturally
    facet(
      ctx,
      [
        [cx - 13, footY - 62],
        [cx + 13, footY - 62],
        [cx + 12, footY - 56],
        [cx + 1, footY - 52],
        [cx - 12, footY - 56],
      ],
      legRamp.dark,
    );
    facet(
      ctx,
      [
        [cx - 13, footY - 62],
        [cx + 2, footY - 62],
        [cx + 1, footY - 52],
        [cx - 12, footY - 56],
      ],
      legRamp.mid,
    );
  }

  // =========================================================================
  // 5. SCULPTED 3/4 ARMORED TORSO (OSRS tapered cuirass / chain / jerkin / robe)
  // =========================================================================
  const isRobeTop = bodyVis?.gearClass === 'robe_top';
  const isChain = bodyVis?.gearClass === 'chainbody';
  const isJerkin = bodyVis?.gearClass === 'jerkin';
  const sternumX = cx + 3; // shifted right for authentic 3/4 perspective

  // Upper-left chest (catching key light)
  facet(
    ctx,
    [
      [cx - 17, footY - 93],
      [cx - 2, footY - 96],
      [sternumX, footY - 78],
      [cx - 14, footY - 77],
    ],
    bodyRamp.light,
  );
  // Specular upper pectoral highlight
  facet(
    ctx,
    [
      [cx - 15, footY - 92],
      [cx - 3, footY - 94],
      [cx - 1, footY - 84],
      [cx - 13, footY - 83],
    ],
    bodyRamp.spec,
  );
  // Lower-left abdomen taper (mid tone)
  facet(
    ctx,
    [
      [cx - 14, footY - 77],
      [sternumX, footY - 78],
      [sternumX - 1, footY - 60],
      [cx - 12, footY - 62],
    ],
    bodyRamp.mid,
  );
  // Upper-right foreshortened chest (shaded)
  facet(
    ctx,
    [
      [cx - 2, footY - 96],
      [cx + 15, footY - 93],
      [cx + 14, footY - 77],
      [sternumX, footY - 78],
    ],
    bodyRamp.shade,
  );
  // Lower-right abdomen taper (deep shadow)
  facet(
    ctx,
    [
      [sternumX, footY - 78],
      [cx + 14, footY - 77],
      [cx + 12, footY - 62],
      [sternumX - 1, footY - 60],
    ],
    bodyRamp.dark,
  );
  // Lower cuirass flare / tasset skirt edge (iconic OSRS platebody silhouette!)
  if (!isRobeTop) {
    facet(
      ctx,
      [
        [cx - 12, footY - 62],
        [sternumX - 1, footY - 60],
        [sternumX - 1, footY - 54],
        [cx - 14, footY - 57],
      ],
      bodyRamp.light,
    );
    facet(
      ctx,
      [
        [sternumX - 1, footY - 60],
        [cx + 12, footY - 62],
        [cx + 14, footY - 57],
        [sternumX - 1, footY - 54],
      ],
      bodyRamp.dark,
    );
  }

  // Material-specific torso detailing
  if (isRobeTop) {
    // Draped center arcane stole/lapel
    facet(
      ctx,
      [
        [cx - 2, footY - 96],
        [cx + 5, footY - 95],
        [sternumX + 2, footY - 58],
        [sternumX - 4, footY - 58],
      ],
      bodyRamp.trim,
    );
    facet(
      ctx,
      [
        [cx + 2, footY - 95],
        [cx + 5, footY - 95],
        [sternumX + 2, footY - 58],
        [sternumX - 1, footY - 58],
      ],
      bodyRamp.trimDark,
    );
  } else if (isChain) {
    // Subtle metallic chainmail weave texture
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (let ry = footY - 90; ry <= footY - 64; ry += 4) {
      const offset = (ry % 8 === 0 ? 0 : 2);
      for (let rx = cx - 11; rx <= cx + 10; rx += 5) {
        ctx.fillRect(rx + offset, ry, 2, 1.5);
      }
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let ry = footY - 88; ry <= footY - 64; ry += 4) {
      const offset = (ry % 8 === 0 ? 2 : 0);
      for (let rx = cx - 11; rx <= cx + 10; rx += 5) {
        ctx.fillRect(rx + offset, ry, 2, 1.5);
      }
    }
  } else if (isJerkin) {
    // Laced leather V-neck & chest straps
    facet(
      ctx,
      [
        [cx - 3, footY - 95],
        [cx + 6, footY - 95],
        [sternumX, footY - 82],
      ],
      bodyRamp.deep,
    );
    seam(
      ctx,
      [
        [cx - 12, footY - 78],
        [sternumX, footY - 77],
        [cx + 12, footY - 78],
      ],
      0.35,
      1.1,
    );
  } else {
    // Platebody gorget rim & subtle sternum crease
    facet(
      ctx,
      [
        [cx - 8, footY - 96],
        [cx + 10, footY - 95],
        [cx + 8, footY - 92],
        [cx - 7, footY - 93],
      ],
      bodyRamp.dark,
    );
    seam(
      ctx,
      [
        [cx - 13, footY - 77],
        [sternumX, footY - 78],
        [cx + 13, footY - 77],
      ],
      0.22,
      0.9,
    );
  }

  // Fitted 3/4 waist belt & compact metallic buckle
  facet(
    ctx,
    [
      [cx - 13, footY - 64],
      [sternumX - 1, footY - 62],
      [sternumX - 1, footY - 58],
      [cx - 13, footY - 60],
    ],
    leatherRamp.mid,
  );
  facet(
    ctx,
    [
      [sternumX - 1, footY - 62],
      [cx + 13, footY - 64],
      [cx + 13, footY - 60],
      [sternumX - 1, footY - 58],
    ],
    leatherRamp.dark,
  );
  // Compact 3/4 belt buckle
  facet(
    ctx,
    [
      [sternumX - 4, footY - 63],
      [sternumX + 2, footY - 63],
      [sternumX + 2, footY - 57],
      [sternumX - 4, footY - 57],
    ],
    bodyRamp.trim,
  );
  facet(
    ctx,
    [
      [sternumX - 2, footY - 61],
      [sternumX, footY - 61],
      [sternumX, footY - 59],
      [sternumX - 2, footY - 59],
    ],
    leatherRamp.deep,
  );

  // Equipped Amulet chain & pendant on upper chest (classic RSC/OSRS detail!)
  if (amuletVis) {
    const ar = buildShadeRamp(amuletVis.palette);
    ctx.beginPath();
    ctx.moveTo(cx - 5, footY - 94);
    ctx.quadraticCurveTo(sternumX - 1, footY - 82, cx + 8, footY - 93);
    ctx.strokeStyle = ar.trim;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // Faceted gem pendant
    const px = sternumX - 1;
    const py = footY - 85;
    facet(ctx, [[px, py - 3], [px + 3, py], [px, py + 4], [px - 3, py]], ar.light);
    facet(ctx, [[px, py - 3], [px + 3, py], [px, py + 4]], ar.mid);
  }

  // =========================================================================
  // 6. NEAR/LEFT SCULPTED PAULDRON & ARTICULATED ARM (OSRS domed shoulder!)
  // =========================================================================
  // Near upper arm (behind pauldron overhang)
  facet(
    ctx,
    [
      [cx - 22, footY - 80],
      [cx - 13, footY - 80],
      [cx - 14, footY - 66],
      [cx - 22, footY - 67],
    ],
    bodyRamp.mid,
  );
  facet(
    ctx,
    [
      [cx - 22, footY - 80],
      [cx - 18, footY - 80],
      [cx - 18, footY - 67],
      [cx - 22, footY - 67],
    ],
    bodyRamp.light,
  );
  // Near forearm & gauntlet angled slightly forward-inward
  facet(
    ctx,
    [
      [cx - 22, footY - 67],
      [cx - 14, footY - 66],
      [cx - 11, footY - 54],
      [cx - 19, footY - 55],
    ],
    gloveRamp.mid,
  );
  facet(
    ctx,
    [
      [cx - 22, footY - 67],
      [cx - 18, footY - 66],
      [cx - 15, footY - 55],
      [cx - 19, footY - 55],
    ],
    gloveRamp.light,
  );
  // Near gauntlet fist (visible if no shield covers it)
  facet(
    ctx,
    [
      [cx - 19, footY - 55],
      [cx - 11, footY - 54],
      [cx - 11, footY - 47],
      [cx - 18, footY - 48],
    ],
    gloveRamp.shade,
  );

  // Sculpted 3D Domed Near Pauldron (wraps smoothly over shoulder like OSRS #2!)
  // Dark underside shadow lip
  facet(
    ctx,
    [
      [cx - 26, footY - 79],
      [cx - 10, footY - 79],
      [cx - 12, footY - 75],
      [cx - 24, footY - 76],
    ],
    bodyRamp.deep,
  );
  // Main lower-front dome facet
  facet(
    ctx,
    [
      [cx - 26, footY - 86],
      [cx - 12, footY - 88],
      [cx - 10, footY - 79],
      [cx - 26, footY - 79],
    ],
    bodyRamp.mid,
  );
  // Upper-left bright domed bevel
  facet(
    ctx,
    [
      [cx - 23, footY - 94],
      [cx - 13, footY - 96],
      [cx - 12, footY - 88],
      [cx - 26, footY - 86],
    ],
    bodyRamp.light,
  );
  // Top specular crest facet
  facet(
    ctx,
    [
      [cx - 21, footY - 94],
      [cx - 14, footY - 96],
      [cx - 14, footY - 91],
      [cx - 23, footY - 89],
    ],
    bodyRamp.spec,
  );
  // Inner-right shadow curve joining torso
  facet(
    ctx,
    [
      [cx - 13, footY - 96],
      [cx - 9, footY - 92],
      [cx - 8, footY - 81],
      [cx - 12, footY - 88],
    ],
    bodyRamp.dark,
  );
  seam(
    ctx,
    [
      [cx - 25, footY - 79],
      [cx - 10, footY - 79],
    ],
    0.35,
    1.0,
  );

  // =========================================================================
  // 7. NECK, 3/4 HEAD, & FACETED HELMS (OSRS Full Helm / Med / Coif / Cowl / Crown)
  // =========================================================================
  const headX = cx + 2;
  const headY = footY - 111;

  // Shadowed neck / mail collar (crucial 3D depth under jaw!)
  facet(
    ctx,
    [
      [headX - 6, headY + 7],
      [headX + 5, headY + 7],
      [headX + 6, headY + 16],
      [headX - 7, headY + 16],
    ],
    '#1c2029',
  );
  facet(
    ctx,
    [
      [headX - 6, headY + 10],
      [headX + 1, headY + 10],
      [headX + 1, headY + 16],
      [headX - 7, headY + 16],
    ],
    '#2a303d',
  );

  const drawFace34 = () => {
    // 3/4 sculpted head (facing front-right)
    // Left/near lit cheek & temple
    facet(
      ctx,
      [
        [headX - 9, headY - 8],
        [headX + 2, headY - 9],
        [headX + 3, headY + 10],
        [headX - 6, headY + 8],
        [headX - 9, headY + 2],
      ],
      skinRamp.light,
    );
    // Right/front-facing brow & cheek plane
    facet(
      ctx,
      [
        [headX + 2, headY - 9],
        [headX + 9, headY - 6],
        [headX + 10, headY + 5],
        [headX + 5, headY + 11],
        [headX + 3, headY + 10],
      ],
      skinRamp.mid,
    );
    // Jawline under-shadow
    facet(
      ctx,
      [
        [headX - 6, headY + 8],
        [headX + 3, headY + 10],
        [headX + 5, headY + 11],
        [headX - 2, headY + 12],
      ],
      skinRamp.dark,
    );
    // Subtle brow shadow & focused dark eyes (no cartoon white circles)
    facet(
      ctx,
      [
        [headX, headY - 3],
        [headX + 9, headY - 3],
        [headX + 9, headY - 1],
        [headX, headY - 1],
      ],
      skinRamp.dark,
    );
    ctx.fillStyle = '#141824';
    ctx.fillRect(headX + 2, headY - 1, 2.2, 2.2);
    ctx.fillRect(headX + 6.5, headY - 1, 2.2, 2.2);
  };

  if (helmVis) {
    const hr = buildShadeRamp(helmVis.palette);
    if (helmVis.gearClass === 'cowl') {
      // Sculpted 3/4 Wizard Hat (tilted brim + folded cone, no black cartoon lines)
      drawFace34();
      // Back-under brim shadow
      facet(
        ctx,
        [
          [headX - 18, headY - 4],
          [headX + 16, headY - 5],
          [headX + 11, headY - 1],
          [headX - 11, headY - 1],
        ],
        hr.deep,
      );
      // Lit upper-left brim
      facet(
        ctx,
        [
          [headX - 19, headY - 5],
          [headX - 10, headY - 10],
          [headX + 4, headY - 9],
          [headX + 1, headY - 4],
          [headX - 12, headY - 3],
        ],
        hr.light,
      );
      // Shaded front-right brim
      facet(
        ctx,
        [
          [headX + 4, headY - 9],
          [headX + 13, headY - 8],
          [headX + 17, headY - 5],
          [headX + 1, headY - 4],
        ],
        hr.mid,
      );
      // Conical crown (slightly bent back-left for character)
      facet(
        ctx,
        [
          [headX - 10, headY - 9],
          [headX - 5, headY - 31],
          [headX + 2, headY - 9],
        ],
        hr.light,
      );
      facet(
        ctx,
        [
          [headX - 5, headY - 31],
          [headX + 11, headY - 8],
          [headX + 2, headY - 9],
        ],
        hr.dark,
      );
      // Hat band
      facet(
        ctx,
        [
          [headX - 10, headY - 12],
          [headX + 2, headY - 12],
          [headX + 2, headY - 8],
          [headX - 10, headY - 8],
        ],
        hr.trimLight,
      );
      facet(
        ctx,
        [
          [headX + 2, headY - 12],
          [headX + 11, headY - 11],
          [headX + 11, headY - 8],
          [headX + 2, headY - 8],
        ],
        hr.trimDark,
      );
    } else if (helmVis.gearClass === 'crown') {
      drawFace34();
      // Back hair under crown
      facet(
        ctx,
        [
          [headX - 10, headY - 6],
          [headX - 5, headY - 10],
          [headX - 5, headY + 7],
          [headX - 10, headY + 4],
        ],
        '#2c241e',
      );
      // Faceted metallic crown
      facet(
        ctx,
        [
          [headX - 10, headY - 6],
          [headX - 10, headY - 19],
          [headX - 4, headY - 12],
          [headX + 1, headY - 22],
          [headX + 1, headY - 6],
        ],
        hr.spec,
      );
      facet(
        ctx,
        [
          [headX + 1, headY - 22],
          [headX + 6, headY - 12],
          [headX + 11, headY - 18],
          [headX + 10, headY - 6],
          [headX + 1, headY - 6],
        ],
        hr.mid,
      );
      facet(
        ctx,
        [
          [headX - 10, headY - 9],
          [headX + 10, headY - 9],
          [headX + 10, headY - 6],
          [headX - 10, headY - 6],
        ],
        hr.trim,
      );
    } else if (helmVis.gearClass === 'coif') {
      drawFace34();
      // Fitted 3/4 leather/hide coif wrapping around skull & neck
      facet(
        ctx,
        [
          [headX - 12, headY + 9],
          [headX - 13, headY - 7],
          [headX - 5, headY - 15],
          [headX + 5, headY - 15],
          [headX + 11, headY - 7],
          [headX + 9, headY - 3],
          [headX - 3, headY - 5],
          [headX - 5, headY + 9],
        ],
        hr.mid,
      );
      facet(
        ctx,
        [
          [headX - 13, headY - 7],
          [headX - 5, headY - 15],
          [headX + 2, headY - 15],
          [headX - 3, headY - 5],
          [headX - 12, headY + 3],
        ],
        hr.light,
      );
      facet(
        ctx,
        [
          [headX - 11, headY + 4],
          [headX - 5, headY + 4],
          [headX - 5, headY + 9],
          [headX - 12, headY + 9],
        ],
        hr.dark,
      );
    } else if (helmVis.gearClass === 'med_helm') {
      drawFace34();
      // 3/4 Domed Metal Skullcap + Cheek Guards + Nasal Bar
      facet(
        ctx,
        [
          [headX - 11, headY - 6],
          [headX - 6, headY - 15],
          [headX + 3, headY - 15],
          [headX + 2, headY - 3],
          [headX - 11, headY - 2],
        ],
        hr.light,
      );
      facet(
        ctx,
        [
          [headX - 8, headY - 13],
          [headX - 2, headY - 15],
          [headX, headY - 8],
          [headX - 9, headY - 7],
        ],
        hr.spec,
      );
      facet(
        ctx,
        [
          [headX + 3, headY - 15],
          [headX + 11, headY - 8],
          [headX + 11, headY - 2],
          [headX + 2, headY - 3],
        ],
        hr.shade,
      );
      // Cheek guard on near side
      facet(
        ctx,
        [
          [headX - 11, headY - 3],
          [headX - 5, headY - 3],
          [headX - 5, headY + 8],
          [headX - 10, headY + 6],
        ],
        hr.mid,
      );
      // Brow rim & nasal guard
      facet(
        ctx,
        [
          [headX - 11, headY - 5],
          [headX + 11, headY - 4],
          [headX + 11, headY - 2],
          [headX - 11, headY - 2],
        ],
        hr.trim,
      );
      facet(
        ctx,
        [
          [headX + 4, headY - 4],
          [headX + 6.5, headY - 4],
          [headX + 6.5, headY + 5],
          [headX + 4, headY + 5],
        ],
        hr.light,
      );
    } else {
      // ICONIC OSRS-STYLE 3/4 FACETED FULL HELM WITH PLUME & VERTICAL VISOR SLITS!
      // Swept low-poly crest plume (behind/above dome, just like OSRS #2!)
      facet(
        ctx,
        [
          [headX - 10, headY - 12],
          [headX - 12, headY - 24],
          [headX - 5, headY - 27],
          [headX - 1, headY - 19],
          [headX - 4, headY - 12],
        ],
        cloakRamp.mid,
      );
      facet(
        ctx,
        [
          [headX - 12, headY - 24],
          [headX - 5, headY - 27],
          [headX - 6, headY - 19],
          [headX - 10, headY - 14],
        ],
        cloakRamp.light,
      );
      facet(
        ctx,
        [
          [headX - 5, headY - 27],
          [headX - 1, headY - 19],
          [headX - 4, headY - 12],
          [headX - 7, headY - 15],
        ],
        cloakRamp.dark,
      );

      // Cranial dome (near/left lit facet)
      facet(
        ctx,
        [
          [headX - 11, headY - 6],
          [headX - 7, headY - 15],
          [headX + 2, headY - 16],
          [headX + 2, headY - 2],
          [headX - 11, headY - 1],
        ],
        hr.light,
      );
      // Top-left specular highlight on helm dome
      facet(
        ctx,
        [
          [headX - 9, headY - 12],
          [headX - 2, headY - 16],
          [headX + 1, headY - 11],
          [headX - 8, headY - 8],
        ],
        hr.spec,
      );
      // Front-right cranial dome (mid/shaded)
      facet(
        ctx,
        [
          [headX + 2, headY - 16],
          [headX + 10, headY - 10],
          [headX + 12, headY - 1],
          [headX + 2, headY - 2],
        ],
        hr.mid,
      );
      // Lower near cheek/jaw plate
      facet(
        ctx,
        [
          [headX - 11, headY - 1],
          [headX + 2, headY - 2],
          [headX + 3, headY + 10],
          [headX - 9, headY + 8],
        ],
        hr.mid,
      );
      // Pointed front-right visor / bevor
      facet(
        ctx,
        [
          [headX + 2, headY - 2],
          [headX + 12, headY - 1],
          [headX + 11, headY + 8],
          [headX + 3, headY + 11],
        ],
        hr.shade,
      );
      // Underside chin shadow
      facet(
        ctx,
        [
          [headX - 9, headY + 8],
          [headX + 3, headY + 10],
          [headX + 11, headY + 8],
          [headX + 3, headY + 13],
          [headX - 6, headY + 11],
        ],
        hr.deep,
      );
      // Crisp OSRS vertical visor breather slits on the front-right plane
      ctx.fillStyle = '#090b10';
      ctx.fillRect(headX + 3, headY - 1, 2.2, 8.5);
      ctx.fillRect(headX + 6.5, headY - 1, 2.2, 8.5);
      ctx.fillRect(headX + 9.8, headY, 1.8, 7.2);
      // Subtle horizontal eye-slit bridge
      ctx.fillRect(headX + 2.5, headY - 1.5, 9, 2);
    }
  } else {
    drawFace34();
    // Sculpted 3/4 hair / hood (no helmet equipped)
    facet(
      ctx,
      [
        [headX - 11, headY + 5],
        [headX - 12, headY - 8],
        [headX - 4, headY - 15],
        [headX + 6, headY - 14],
        [headX + 11, headY - 7],
        [headX + 8, headY - 4],
        [headX - 2, headY - 6],
        [headX - 5, headY + 6],
      ],
      cloakRamp.dark,
    );
    facet(
      ctx,
      [
        [headX - 12, headY - 8],
        [headX - 4, headY - 15],
        [headX + 4, headY - 14],
        [headX - 2, headY - 6],
        [headX - 10, headY - 2],
      ],
      cloakRamp.mid,
    );
  }

  // =========================================================================
  // 8. 3/4 PERSPECTIVE OFF-HAND (OSRS Kite Shield / Sq Shield / Quiver / Tome)
  // =========================================================================
  if (offhandVis) {
    const or = buildShadeRamp(offhandVis.palette);
    if (offhandVis.gearClass === 'spellbook') {
      // 3/4 angled thick arcane tome held in near hand
      const bx = cx - 22;
      const by = footY - 62;
      // Cream page edges (3D thickness!)
      facet(
        ctx,
        [
          [bx - 8, by + 16],
          [bx + 9, by + 19],
          [bx + 12, by + 15],
          [bx - 5, by + 12],
        ],
        '#e5dcc8',
      );
      facet(
        ctx,
        [
          [bx + 9, by - 8],
          [bx + 13, by - 5],
          [bx + 12, by + 15],
          [bx + 9, by + 19],
        ],
        '#c4b89e',
      );
      // Front leather cover
      facet(
        ctx,
        [
          [bx - 10, by - 10],
          [bx + 9, by - 8],
          [bx + 9, by + 17],
          [bx - 9, by + 15],
        ],
        or.mid,
      );
      // Spine highlight
      facet(
        ctx,
        [
          [bx - 10, by - 10],
          [bx - 6, by - 10],
          [bx - 5, by + 15],
          [bx - 9, by + 15],
        ],
        or.light,
      );
      // Glowing sigil diamond
      facet(
        ctx,
        [
          [bx + 1, by - 3],
          [bx + 5, by + 3],
          [bx + 1, by + 9],
          [bx - 3, by + 3],
        ],
        or.trimLight,
      );
    } else if (offhandVis.gearClass === 'quiver') {
      // Angled leather hip/back quiver with feathered arrows
      const qx = cx - 22;
      const qy = footY - 60;
      // Arrow fletchings poking out
      const arrows: Array<[number, number]> = [
        [qx - 4, qy - 18],
        [qx + 1, qy - 20],
        [qx + 5, qy - 17],
      ];
      for (const [ax, ay] of arrows) {
        ctx.beginPath();
        ctx.moveTo(ax + 3, qy - 4);
        ctx.lineTo(ax, ay);
        ctx.strokeStyle = '#d6cfc2';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        facet(ctx, [[ax - 2, ay], [ax + 2, ay - 2], [ax + 1, ay + 4], [ax - 2, ay + 3]], or.trimLight);
      }
      // Quiver body
      facet(
        ctx,
        [
          [qx - 6, qy - 6],
          [qx + 7, qy - 4],
          [qx + 4, qy + 20],
          [qx - 7, qy + 18],
        ],
        or.mid,
      );
      facet(
        ctx,
        [
          [qx - 6, qy - 6],
          [qx, qy - 5],
          [qx - 1, qy + 19],
          [qx - 7, qy + 18],
        ],
        or.light,
      );
      // Rim strap
      facet(
        ctx,
        [
          [qx - 7, qy - 7],
          [qx + 8, qy - 5],
          [qx + 7, qy - 1],
          [qx - 6, qy - 3],
        ],
        or.trimDark,
      );
    } else if (offhandVis.gearClass === 'sq_shield') {
      // 3/4 Perspective Beveled Square/Heater Shield (with 3D thickness!)
      const sx = cx - 23;
      const sy = footY - 61;
      // 3D side rim thickness (outer-left edge)
      facet(
        ctx,
        [
          [sx - 13, sy - 16],
          [sx - 10, sy - 15],
          [sx - 9, sy + 11],
          [sx - 12, sy + 10],
        ],
        or.deep,
      );
      // Outer metallic trim border (3/4 angled)
      facet(
        ctx,
        [
          [sx - 10, sy - 16],
          [sx + 13, sy - 12],
          [sx + 12, sy + 14],
          [sx + 1, sy + 20],
          [sx - 9, sy + 11],
        ],
        or.trimDark,
      );
      // Inner shield face — left lit bevel
      facet(
        ctx,
        [
          [sx - 8, sy - 13],
          [sx + 2, sy - 11],
          [sx + 1, sy + 16],
          [sx - 7, sy + 9],
        ],
        or.light,
      );
      // Inner shield face — right shaded bevel
      facet(
        ctx,
        [
          [sx + 2, sy - 11],
          [sx + 10, sy - 10],
          [sx + 10, sy + 12],
          [sx + 1, sy + 16],
        ],
        or.dark,
      );
      // Cross trim bars
      facet(
        ctx,
        [
          [sx, sy - 12],
          [sx + 3, sy - 11],
          [sx + 2, sy + 17],
          [sx, sy + 16],
        ],
        or.trim,
      );
      facet(
        ctx,
        [
          [sx - 8, sy - 2],
          [sx + 11, sy + 1],
          [sx + 11, sy + 4],
          [sx - 8, sy + 1],
        ],
        or.trim,
      );
    } else {
      // ICONIC OSRS #2 & RSC #3 3/4 PERSPECTIVE KITE SHIELD!
      // Angled in true 3/4 over the near forearm/hip, with visible 3D rim bevel & central ridge
      const sx = cx - 22;
      const sy = footY - 62;

      // 3D rim thickness along outer-left/bottom edge
      facet(
        ctx,
        [
          [sx - 16, sy - 18],
          [sx - 12, sy - 17],
          [sx - 10, sy + 10],
          [sx - 1, sy + 27],
          [sx - 5, sy + 26],
          [sx - 14, sy + 10],
        ],
        or.trimDark,
      );
      // Outer metallic trim frame (curved top dipping slightly like RSC/OSRS kite!)
      facet(
        ctx,
        [
          [sx - 13, sy - 19],
          [sx + 1, sy - 14],
          [sx + 14, sy - 14],
          [sx + 12, sy + 12],
          [sx, sy + 28],
          [sx - 11, sy + 10],
        ],
        or.trim,
      );
      // Lit top-left frame bevel
      facet(
        ctx,
        [
          [sx - 13, sy - 19],
          [sx + 1, sy - 14],
          [sx + 1, sy - 11],
          [sx - 10, sy - 15],
        ],
        or.trimLight,
      );
      // Inner recessed face — left (lit) half
      facet(
        ctx,
        [
          [sx - 10, sy - 15],
          [sx + 1, sy - 11],
          [sx, sy + 23],
          [sx - 8, sy + 9],
        ],
        or.mid,
      );
      // Upper-left specular catch on left bevel
      facet(
        ctx,
        [
          [sx - 10, sy - 15],
          [sx + 1, sy - 11],
          [sx + 1, sy + 3],
          [sx - 9, sy],
        ],
        or.light,
      );
      // Inner recessed face — right (shaded) half
      facet(
        ctx,
        [
          [sx + 1, sy - 11],
          [sx + 11, sy - 11],
          [sx + 9, sy + 10],
          [sx, sy + 23],
        ],
        or.dark,
      );
      // Subtle lower-right deep shadow
      facet(
        ctx,
        [
          [sx + 1, sy + 3],
          [sx + 10, sy + 2],
          [sx + 9, sy + 10],
          [sx, sy + 23],
        ],
        or.deep,
      );
      // Iconic OSRS quartering cross ribs (trim)
      facet(
        ctx,
        [
          [sx - 0.5, sy - 12],
          [sx + 2.2, sy - 11],
          [sx + 1.2, sy + 24],
          [sx - 1.2, sy + 23],
        ],
        or.trim,
      );
      facet(
        ctx,
        [
          [sx - 10, sy - 2],
          [sx + 11, sy + 1],
          [sx + 11, sy + 4],
          [sx - 9, sy + 1],
        ],
        or.trimDark,
      );
      // Subtle inner specular highlight on center ridge
      facet(
        ctx,
        [
          [sx - 0.5, sy - 11],
          [sx + 1, sy - 11],
          [sx + 0.5, sy + 6],
          [sx - 0.8, sy + 6],
        ],
        or.trimLight,
      );
    }
  }

  // =========================================================================
  // 9. COMPOSITE WITH SUBTLE 1px DARK SILHOUETTE RIM (grounds sprite on any tile)
  // =========================================================================
  const [canvas, finalCtx] = makeCanvas(W, H);
  // Soft 1px dark silhouette halo (keeps outer edge crisp like RSC without cartoon outlines)
  finalCtx.save();
  finalCtx.shadowColor = 'rgba(8, 10, 16, 0.72)';
  finalCtx.shadowBlur = 1.6;
  finalCtx.shadowOffsetX = 0;
  finalCtx.shadowOffsetY = 0.5;
  finalCtx.drawImage(workCanvas, 0, 0);
  finalCtx.restore();
  // Crisp unblurred faceted sprite on top
  finalCtx.drawImage(workCanvas, 0, 0);

  return canvas;
}

/**
 * Builds & caches 3/4 isometric OSRS/RSC-inspired low-poly faceted sprites for all 8 enemy archetypes.
 * Uses pure multi-tone polygonal shading (no thick cartoon black outlines) + subtle 1px silhouette rim.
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
  const [workCanvas, ctx] = makeCanvas(W, H);
  const accent = tierAccent(tier, '#ef4444');

  const leatherRamp = buildShadeRamp({
    light: '#6b4d36',
    mid: '#4a3322',
    dark: '#2b1c12',
    trim: '#967150',
  });

  if (archetype === 'shambler') {
    // === BARROW SKELETON: 3/4 faceted bone warrior with rusted buckler & notched scimitar ===
    const bone = buildShadeRamp({
      light: '#e8e0d2',
      mid: '#bfb4a1',
      dark: '#7a7061',
      trim: '#f5efe4',
    });
    const cloth = buildShadeRamp(
      tier === 'magic'
        ? { light: '#3b6299', mid: '#25426b', dark: '#13243d', trim: '#60a5fa' }
        : tier === 'rare'
          ? { light: '#997029', mid: '#6b4d1a', dark: '#3b290b', trim: '#facc15' }
          : { light: '#574840', mid: '#3a2f2a', dark: '#211a17', trim: '#78685f' },
    );
    const rust = buildShadeRamp({
      light: '#8c7e73',
      mid: '#5c524a',
      dark: '#332c27',
      trim: '#a89a8e',
    });
    const blade = buildShadeRamp({
      light: '#cbd5e1',
      mid: '#8b99ab',
      dark: '#4a5568',
      trim: '#b45309',
    });

    // Far bony arm + notched curved scimitar (drawn behind torso edge)
    facet(ctx, [[cx + 9, footY - 76], [cx + 15, footY - 75], [cx + 21, footY - 58], [cx + 16, footY - 58]], bone.shade);
    facet(ctx, [[cx + 16, footY - 58], [cx + 21, footY - 58], [cx + 25, footY - 46], [cx + 20, footY - 47]], bone.dark);
    // Scimitar grip & curved blade
    const hx = cx + 23;
    const hy = footY - 46;
    facet(ctx, [[hx - 2, hy + 6], [hx + 1, hy + 7], [hx + 4, hy - 3], [hx + 1, hy - 4]], leatherRamp.dark);
    facet(
      ctx,
      [
        [hx + 2, hy - 4],
        [hx + 12, hy - 22],
        [hx + 19, hy - 40],
        [hx + 25, hy - 48],
        [hx + 21, hy - 37],
        [hx + 14, hy - 20],
        [hx + 4, hy - 3],
      ],
      blade.spec,
    );
    facet(
      ctx,
      [
        [hx + 4, hy - 3],
        [hx + 14, hy - 20],
        [hx + 21, hy - 37],
        [hx + 25, hy - 48],
        [hx + 25, hy - 35],
        [hx + 17, hy - 18],
        [hx + 7, hy - 1],
      ],
      blade.shade,
    );
    facet(ctx, [[hx - 3, hy - 6], [hx + 9, hy + 1], [hx + 8, hy + 3], [hx - 4, hy - 4]], blade.trim);
    // Bony hand gripping hilt
    facet(ctx, [[hx - 3, hy - 3], [hx + 4, hy - 2], [hx + 4, hy + 3], [hx - 2, hy + 3]], bone.mid);

    // Far bony leg & 3/4 foot
    facet(ctx, [[cx + 3, footY - 44], [cx + 9, footY - 44], [cx + 11, footY - 26], [cx + 6, footY - 26]], bone.shade);
    facet(ctx, [[cx + 6, footY - 25], [cx + 11, footY - 25], [cx + 10, footY - 8], [cx + 6, footY - 8]], bone.dark);
    facet(ctx, [[cx + 5, footY - 28], [cx + 12, footY - 27], [cx + 11, footY - 23], [cx + 5, footY - 24]], bone.mid);
    facet(ctx, [[cx + 5, footY - 8], [cx + 11, footY - 8], [cx + 17, footY - 2], [cx + 6, footY - 2]], bone.shade);

    // Near bony leg & 3/4 foot
    facet(ctx, [[cx - 10, footY - 44], [cx - 4, footY - 44], [cx - 4, footY - 26], [cx - 9, footY - 26]], bone.light);
    facet(ctx, [[cx - 9, footY - 25], [cx - 4, footY - 25], [cx - 5, footY - 8], [cx - 9, footY - 8]], bone.mid);
    facet(ctx, [[cx - 10, footY - 28], [cx - 3, footY - 27], [cx - 4, footY - 23], [cx - 10, footY - 24]], bone.spec);
    facet(ctx, [[cx - 10, footY - 8], [cx - 4, footY - 8], [cx + 2, footY - 1], [cx - 10, footY - 2]], bone.light);

    // Pelvis & tattered 3/4 loincloth
    facet(ctx, [[cx - 12, footY - 50], [cx + 11, footY - 50], [cx + 9, footY - 41], [cx + 1, footY - 39], [cx - 10, footY - 42]], bone.mid);
    facet(ctx, [[cx - 13, footY - 49], [cx + 2, footY - 48], [cx + 1, footY - 26], [cx - 12, footY - 29]], cloth.mid);
    facet(ctx, [[cx - 13, footY - 49], [cx - 5, footY - 48], [cx - 7, footY - 28], [cx - 12, footY - 29]], cloth.light);
    facet(ctx, [[cx + 2, footY - 48], [cx + 12, footY - 49], [cx + 10, footY - 30], [cx + 1, footY - 26]], cloth.dark);

    // Spine & 3/4 faceted ribcage
    facet(ctx, [[cx - 3, footY - 80], [cx + 3, footY - 80], [cx + 4, footY - 49], [cx - 3, footY - 49]], bone.dark);
    for (let i = 0; i < 4; i++) {
      const ry = footY - 76 + i * 6.2;
      const wL = 13 - i * 1.1;
      const wR = 11 - i * 1.0;
      // Lit left rib
      facet(ctx, [[cx - wL, ry], [cx + 2, ry - 2], [cx + 2, ry + 1.5], [cx - wL + 2, ry + 3]], i === 0 ? bone.spec : bone.light);
      // Shaded right rib
      facet(ctx, [[cx + 2, ry - 2], [cx + wR, ry], [cx + wR - 2, ry + 3], [cx + 2, ry + 1.5]], bone.shade);
    }
    // Clavicle / shoulders
    facet(ctx, [[cx - 15, footY - 79], [cx + 2, footY - 81], [cx + 13, footY - 78], [cx + 2, footY - 76], [cx - 14, footY - 76]], bone.spec);

    // Near bony arm
    facet(ctx, [[cx - 16, footY - 78], [cx - 11, footY - 77], [cx - 13, footY - 58], [cx - 18, footY - 59]], bone.light);
    facet(ctx, [[cx - 18, footY - 59], [cx - 13, footY - 58], [cx - 11, footY - 47], [cx - 16, footY - 48]], bone.mid);

    // 3/4 Chiseled Skull (facing front-right)
    const sx = cx + 2;
    const sy = footY - 93;
    // Cranium lit left + shaded right
    facet(ctx, [[sx - 10, sy - 6], [sx - 5, sy - 14], [sx + 3, sy - 14], [sx + 3, sy + 2], [sx - 9, sy + 3]], bone.light);
    facet(ctx, [[sx - 7, sy - 12], [sx + 1, sy - 14], [sx + 2, sy - 8], [sx - 8, sy - 7]], bone.spec);
    facet(ctx, [[sx + 3, sy - 14], [sx + 10, sy - 8], [sx + 10, sy + 3], [sx + 3, sy + 2]], bone.mid);
    // Cheekbones & narrow jaw
    facet(ctx, [[sx - 7, sy + 3], [sx + 3, sy + 2], [sx + 4, sy + 11], [sx - 4, sy + 10]], bone.mid);
    facet(ctx, [[sx + 3, sy + 2], [sx + 9, sy + 3], [sx + 8, sy + 11], [sx + 4, sy + 11]], bone.shade);
    // Deep sockets + glowing eyes
    facet(ctx, [[sx + 1, sy - 3], [sx + 5, sy - 3], [sx + 4.5, sy + 2], [sx + 1, sy + 2]], '#090a0e');
    facet(ctx, [[sx + 6.5, sy - 3], [sx + 10, sy - 3], [sx + 9.5, sy + 2], [sx + 6.5, sy + 2]], '#090a0e');
    ctx.fillStyle = accent;
    ctx.fillRect(sx + 2, sy - 1.5, 2.2, 2);
    ctx.fillRect(sx + 7.2, sy - 1.5, 2.2, 2);
    // Teeth seam
    seam(ctx, [[sx - 2, sy + 8], [sx + 7, sy + 8]], 0.55, 1.2);

    // 3/4 Rusted Iron Buckler on near forearm
    const bx = cx - 18;
    const by = footY - 56;
    facet(ctx, [[bx - 12, by - 13], [bx - 9, by - 12], [bx - 8, by + 10], [bx - 11, by + 9]], rust.deep);
    facet(ctx, [[bx - 9, by - 13], [bx + 9, by - 10], [bx + 8, by + 11], [bx, by + 18], [bx - 8, by + 10]], rust.trimDark);
    facet(ctx, [[bx - 7, by - 10], [bx + 1, by - 9], [bx, by + 14], [bx - 6, by + 8]], rust.light);
    facet(ctx, [[bx + 1, by - 9], [bx + 7, by - 8], [bx + 6, by + 9], [bx, by + 14]], rust.dark);
    facet(ctx, [[bx, by - 3], [bx + 4, by + 2], [bx, by + 7], [bx - 4, by + 2]], blade.mid);
    facet(ctx, [[bx, by - 3], [bx, by + 7], [bx - 4, by + 2]], blade.spec);
  } else if (archetype === 'archer') {
    // === ASHWOOD MARKSMAN: 3/4 hooded ranger with quiver, belted hide jerkin & recurve bow ===
    const hide = buildShadeRamp(
      tier === 'magic'
        ? { light: '#4e78b5', mid: '#2c4a78', dark: '#182b47', trim: '#93c5fd' }
        : tier === 'rare'
          ? { light: '#a37e32', mid: '#6e521b', dark: '#3d2c0d', trim: '#fde047' }
          : { light: '#55784e', mid: '#354f31', dark: '#1c2e1a', trim: '#86a87d' },
    );
    const pants = buildShadeRamp({
      light: '#5e4937',
      mid: '#403124',
      dark: '#241b14',
      trim: '#7d624a',
    });
    const wood = buildShadeRamp({
      light: '#b57b47',
      mid: '#825228',
      dark: '#4a2c12',
      trim: '#e2c89c',
    });

    // Slung quiver behind near shoulder
    const qx = cx - 16;
    const qy = footY - 72;
    for (const [dx, dy, col] of [[-5, -16, '#e2e8f0'], [0, -18, '#fbbf24'], [4, -15, '#e2e8f0']] as Array<[number, number, string]>) {
      ctx.beginPath();
      ctx.moveTo(qx + dx + 3, qy);
      ctx.lineTo(qx + dx, qy + dy);
      ctx.strokeStyle = '#d6cfc2';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      facet(ctx, [[qx + dx - 2, qy + dy], [qx + dx + 2, qy + dy - 2], [qx + dx + 1, qy + dy + 4], [qx + dx - 2, qy + dy + 3]], col);
    }
    facet(ctx, [[qx - 5, qy - 2], [qx + 6, qy + 1], [qx + 2, qy + 22], [qx - 8, qy + 19]], leatherRamp.mid);
    facet(ctx, [[qx - 5, qy - 2], [qx, qy - 1], [qx - 3, qy + 20], [qx - 8, qy + 19]], leatherRamp.light);

    // Far arm reaching forward to grip bow
    facet(ctx, [[cx + 10, footY - 77], [cx + 18, footY - 75], [cx + 25, footY - 58], [cx + 18, footY - 58]], hide.shade);
    // Recurve bow held cleanly in far hand
    const bowX = cx + 24;
    const bowY = footY - 58;
    const span = 29;
    ctx.beginPath();
    ctx.moveTo(bowX - 11, bowY - span);
    ctx.lineTo(bowX - 14, bowY);
    ctx.lineTo(bowX - 11, bowY + span);
    ctx.strokeStyle = 'rgba(220, 215, 200, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    facet(ctx, [[bowX - 11, bowY - span], [bowX - 8, bowY - span], [bowX + 4, bowY - span * 0.45], [bowX + 6, bowY], [bowX + 2, bowY], [bowX, bowY - span * 0.45]], wood.light);
    facet(ctx, [[bowX + 6, bowY], [bowX + 4, bowY + span * 0.45], [bowX - 8, bowY + span], [bowX - 11, bowY + span], [bowX, bowY + span * 0.45], [bowX + 2, bowY]], wood.dark);
    // Nocked arrow
    facet(ctx, [[bowX - 14, bowY - 1.2], [bowX + 18, bowY - 1.2], [bowX + 18, bowY + 1.2], [bowX - 14, bowY + 1.2]], accent);
    facet(ctx, [[bowX + 23, bowY], [bowX + 16, bowY - 3], [bowX + 17, bowY]], '#f8fafc');
    facet(ctx, [[bowX + 23, bowY], [bowX + 17, bowY], [bowX + 16, bowY + 3]], '#94a3b8');
    // Far leather glove on bow grip
    facet(ctx, [[bowX - 1, bowY - 3], [bowX + 5, bowY - 3], [bowX + 5, bowY + 3], [bowX - 1, bowY + 3]], leatherRamp.mid);

    // 3/4 Stride Legs & Cuffed Ranger Boots
    // Far leg
    facet(ctx, [[cx + 1, footY - 50], [cx + 11, footY - 49], [cx + 13, footY - 14], [cx + 5, footY - 14]], pants.shade);
    facet(ctx, [[cx + 4, footY - 15], [cx + 12, footY - 15], [cx + 19, footY - 5], [cx + 18, footY - 2], [cx + 4, footY - 2]], leatherRamp.dark);
    // Near leg
    facet(ctx, [[cx - 12, footY - 50], [cx - 2, footY - 50], [cx - 4, footY - 13], [cx - 12, footY - 13]], pants.mid);
    facet(ctx, [[cx - 12, footY - 50], [cx - 7, footY - 50], [cx - 8, footY - 13], [cx - 12, footY - 13]], pants.light);
    facet(ctx, [[cx - 13, footY - 15], [cx - 4, footY - 15], [cx + 3, footY - 4], [cx + 2, footY - 1], [cx - 13, footY - 2]], leatherRamp.mid);
    facet(ctx, [[cx - 13, footY - 16], [cx - 3, footY - 16], [cx - 3, footY - 12], [cx - 13, footY - 12]], leatherRamp.light);

    // 3/4 Belted Hide Jerkin
    const stX = cx + 2;
    facet(ctx, [[cx - 15, footY - 81], [cx - 1, footY - 84], [stX, footY - 48], [cx - 12, footY - 50]], hide.light);
    facet(ctx, [[cx - 1, footY - 84], [cx + 13, footY - 81], [cx + 11, footY - 50], [stX, footY - 48]], hide.dark);
    // Belt & diagonal bandolier strap
    facet(ctx, [[cx - 12, footY - 54], [cx + 11, footY - 54], [cx + 11, footY - 49], [cx - 12, footY - 49]], leatherRamp.dark);
    facet(ctx, [[cx - 12, footY - 80], [cx - 8, footY - 81], [cx + 11, footY - 54], [cx + 7, footY - 54]], leatherRamp.mid);

    // Near arm (pulling string / ready stance)
    facet(ctx, [[cx - 19, footY - 78], [cx - 10, footY - 80], [cx - 10, footY - 62], [cx - 19, footY - 63]], hide.light);
    facet(ctx, [[cx - 18, footY - 63], [cx - 10, footY - 62], [cx - 4, footY - 54], [cx - 11, footY - 53]], leatherRamp.mid);

    // 3/4 Deep Pointed Ranger Hood & Shadowed Face
    const hx = cx + 2;
    const hy = footY - 94;
    facet(ctx, [[hx - 14, hy + 8], [hx - 12, hy - 7], [hx - 4, hy - 18], [hx + 3, hy - 15], [hx + 2, hy + 9]], hide.light);
    facet(ctx, [[hx - 4, hy - 18], [hx + 10, hy - 9], [hx + 11, hy + 7], [hx + 2, hy + 9]], hide.dark);
    // Shadowed face opening + glowing eyes
    facet(ctx, [[hx - 1, hy - 6], [hx + 10, hy - 5], [hx + 9, hy + 7], [hx - 1, hy + 7]], '#0a0b10');
    ctx.fillStyle = accent;
    ctx.fillRect(hx + 2, hy - 1, 2.5, 2.2);
    ctx.fillRect(hx + 6.5, hy - 1, 2.5, 2.2);
  } else if (archetype === 'skitter') {
    // === CRYPT SPIDER: 3/4 low-poly faceted dark-chitin arachnid (no thick black lines) ===
    const ch = buildShadeRamp(
      tier === 'magic'
        ? { light: '#547ec2', mid: '#2d4878', dark: '#162440', trim: '#93c5fd' }
        : tier === 'rare'
          ? { light: '#a67f30', mid: '#664c19', dark: '#36260a', trim: '#fde047' }
          : { light: '#5a4e66', mid: '#342c3d', dark: '#1a1521', trim: '#84cc16' },
    );
    const stripe = tier === 'normal' ? '#84cc16' : accent;

    const drawChitinLeg = (
      sx: number, sy: number,
      kx: number, ky: number,
      fx: number, fy: number,
      isBack: boolean,
    ) => {
      const upper = isBack ? ch.dark : ch.light;
      const lower = isBack ? ch.deep : ch.mid;
      // Upper femur polygon
      facet(ctx, [[sx, sy - 2], [sx, sy + 2], [kx, ky + 2.5], [kx, ky - 2.5]], upper);
      // Joint knob
      facet(ctx, [[kx - 2.5, ky], [kx, ky - 3], [kx + 2.5, ky], [kx, ky + 3]], isBack ? ch.shade : ch.spec);
      // Tapered tarsus claw
      facet(ctx, [[kx - 2, ky], [kx + 2, ky], [fx + 1, fy], [fx - 1, fy]], lower);
    };

    // Far/back legs (drawn behind body)
    drawChitinLeg(cx + 6, footY - 36, cx + 30, footY - 56, cx + 48, footY - 18, true);
    drawChitinLeg(cx + 10, footY - 30, cx + 36, footY - 44, cx + 52, footY - 6, true);
    drawChitinLeg(cx + 10, footY - 24, cx + 32, footY - 30, cx + 44, footY + 2, false);
    drawChitinLeg(cx + 6, footY - 18, cx + 22, footY - 18, cx + 30, footY + 5, false);

    // Near/left legs
    drawChitinLeg(cx - 10, footY - 36, cx - 34, footY - 54, cx - 48, footY - 14, false);
    drawChitinLeg(cx - 12, footY - 30, cx - 38, footY - 42, cx - 50, footY - 3, false);
    drawChitinLeg(cx - 10, footY - 23, cx - 32, footY - 28, cx - 42, footY + 3, false);
    drawChitinLeg(cx - 6, footY - 18, cx - 22, footY - 16, cx - 28, footY + 5, false);

    // Bulbous faceted rear abdomen (3D domed polygons)
    facet(ctx, [[cx - 24, footY - 48], [cx - 10, footY - 66], [cx + 8, footY - 64], [cx + 18, footY - 48], [cx + 8, footY - 30], [cx - 16, footY - 32]], ch.mid);
    // Top-left lit shell dome
    facet(ctx, [[cx - 24, footY - 48], [cx - 10, footY - 66], [cx + 2, footY - 65], [cx - 2, footY - 46], [cx - 18, footY - 40]], ch.light);
    facet(ctx, [[cx - 18, footY - 56], [cx - 8, footY - 65], [cx - 1, footY - 56], [cx - 12, footY - 48]], ch.spec);
    // Right/underside shadow facets
    facet(ctx, [[cx + 2, footY - 65], [cx + 8, footY - 64], [cx + 18, footY - 48], [cx + 8, footY - 30], [cx - 2, footY - 46]], ch.dark);
    facet(ctx, [[cx - 18, footY - 40], [cx - 2, footY - 46], [cx + 8, footY - 30], [cx - 16, footY - 32]], ch.deep);
    // Venom hourglass chevron
    facet(ctx, [[cx - 10, footY - 56], [cx + 2, footY - 56], [cx - 4, footY - 47]], stripe);
    facet(ctx, [[cx - 4, footY - 47], [cx + 2, footY - 39], [cx - 10, footY - 39]], stripe);

    // Front cephalothorax (angled 3/4 forward-right)
    facet(ctx, [[cx - 12, footY - 34], [cx + 2, footY - 42], [cx + 16, footY - 34], [cx + 14, footY - 16], [cx + 2, footY - 12], [cx - 10, footY - 17]], ch.mid);
    facet(ctx, [[cx - 12, footY - 34], [cx + 2, footY - 42], [cx + 5, footY - 26], [cx - 10, footY - 17]], ch.light);
    facet(ctx, [[cx + 2, footY - 42], [cx + 16, footY - 34], [cx + 14, footY - 16], [cx + 5, footY - 26]], ch.dark);
    // Curved pale fangs
    facet(ctx, [[cx - 4, footY - 16], [cx + 1, footY - 14], [cx - 2, footY - 4]], '#e2e8f0');
    facet(ctx, [[cx + 11, footY - 16], [cx + 6, footY - 14], [cx + 9, footY - 4]], '#cbd5e1');
    // 4-eye cluster
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 3, footY - 26, 3.2, 2.8);
    ctx.fillRect(cx + 1.5, footY - 24, 2.8, 2.8);
    ctx.fillRect(cx + 5.5, footY - 24, 2.8, 2.8);
    ctx.fillRect(cx + 9.5, footY - 26, 3.2, 2.8);
  } else if (archetype === 'hound') {
    // === CINDER HOUND: 3/4 faceted prowling dire wolf / hellhound with ember dorsal crests ===
    const fur = buildShadeRamp(
      tier === 'magic'
        ? { light: '#547bb8', mid: '#304973', dark: '#182640', trim: '#60a5fa' }
        : tier === 'rare'
          ? { light: '#a37133', mid: '#66441b', dark: '#38230b', trim: '#facc15' }
          : { light: '#66524d', mid: '#42322e', dark: '#241a17', trim: '#f97316' },
    );
    const ember = buildShadeRamp({
      light: tier === 'normal' ? '#fde047' : accent,
      mid: tier === 'normal' ? '#f97316' : accent,
      dark: '#9a3412',
      trim: '#fef08a',
    });

    // Far legs (shaded deep for 3/4 depth)
    facet(ctx, [[cx - 22, footY - 36], [cx - 13, footY - 36], [cx - 17, footY - 5], [cx - 23, footY - 5]], fur.deep);
    facet(ctx, [[cx + 7, footY - 38], [cx + 16, footY - 38], [cx + 18, footY - 5], [cx + 11, footY - 5]], fur.dark);

    // Jagged tail
    facet(ctx, [[cx - 34, footY - 44], [cx - 54, footY - 60], [cx - 45, footY - 46], [cx - 32, footY - 38]], fur.light);
    facet(ctx, [[cx - 54, footY - 60], [cx - 45, footY - 46], [cx - 32, footY - 38], [cx - 34, footY - 34]], fur.dark);

    // Muscular low-poly torso (lit dorsal back, mid flank, deep underbelly)
    facet(ctx, [[cx - 35, footY - 48], [cx - 8, footY - 56], [cx + 24, footY - 56], [cx + 14, footY - 43], [cx - 28, footY - 41]], fur.light);
    facet(ctx, [[cx - 28, footY - 41], [cx + 14, footY - 43], [cx + 28, footY - 44], [cx + 26, footY - 33], [cx + 6, footY - 30], [cx - 30, footY - 35]], fur.mid);
    facet(ctx, [[cx - 30, footY - 35], [cx + 6, footY - 30], [cx + 26, footY - 33], [cx + 16, footY - 28], [cx - 24, footY - 31]], fur.deep);

    // Near hind haunch & front leg (articulated)
    facet(ctx, [[cx - 34, footY - 42], [cx - 20, footY - 40], [cx - 24, footY - 22], [cx - 36, footY - 24]], fur.light);
    facet(ctx, [[cx - 36, footY - 24], [cx - 26, footY - 22], [cx - 34, footY - 4], [cx - 40, footY - 4]], fur.mid);
    facet(ctx, [[cx + 14, footY - 44], [cx + 26, footY - 44], [cx + 30, footY - 4], [cx + 23, footY - 4]], fur.light);
    facet(ctx, [[cx + 20, footY - 44], [cx + 26, footY - 44], [cx + 30, footY - 4], [cx + 26, footY - 4]], fur.shade);

    // Glowing ember dorsal spikes
    for (const [dx, topY] of [[-20, -64], [-6, -68], [8, -66]] as Array<[number, number]>) {
      facet(ctx, [[cx + dx - 4, footY - 53], [cx + dx + 1, footY + topY], [cx + dx + 3, footY - 54]], ember.light);
      facet(ctx, [[cx + dx + 1, footY + topY], [cx + dx + 8, footY - 54], [cx + dx + 3, footY - 54]], ember.mid);
    }

    // Sculpted 3/4 wolf head, swept ears & snapping jaw
    facet(ctx, [[cx + 16, footY - 62], [cx + 31, footY - 66], [cx + 46, footY - 54], [cx + 30, footY - 50], [cx + 16, footY - 52]], fur.spec);
    facet(ctx, [[cx + 16, footY - 52], [cx + 30, footY - 50], [cx + 46, footY - 54], [cx + 44, footY - 46], [cx + 26, footY - 42], [cx + 15, footY - 46]], fur.mid);
    facet(ctx, [[cx + 26, footY - 45], [cx + 44, footY - 46], [cx + 39, footY - 41], [cx + 24, footY - 41]], fur.deep);
    // Pointed ears
    facet(ctx, [[cx + 19, footY - 62], [cx + 16, footY - 75], [cx + 26, footY - 64]], fur.mid);
    facet(ctx, [[cx + 27, footY - 64], [cx + 30, footY - 76], [cx + 35, footY - 62]], fur.light);
    // Glowing eye & fangs
    ctx.fillStyle = ember.light;
    ctx.fillRect(cx + 31, footY - 57, 4.5, 2.8);
    facet(ctx, [[cx + 36, footY - 47], [cx + 39, footY - 41], [cx + 42, footY - 47]], '#f8fafc');
  } else if (archetype === 'cultist') {
    // === DUSK CULTIST: Tall gaunt 3/4 faceted warlock with pleated robes & crystal staff ===
    const robe = buildShadeRamp(
      tier === 'magic'
        ? { light: '#547cc7', mid: '#2f4d87', dark: '#18284a', trim: '#93c5fd' }
        : tier === 'rare'
          ? { light: '#a37b29', mid: '#664a14', dark: '#382708', trim: '#fde047' }
          : { light: '#6a448a', mid: '#43265c', dark: '#231133', trim: '#c084fc' },
    );
    const rune = buildShadeRamp({
      light: tier === 'normal' ? '#e9d5ff' : accent,
      mid: tier === 'normal' ? '#c084fc' : accent,
      dark: '#6b21a8',
      trim: '#ffffff',
    });

    // Tall crystal staff held on far/right side
    facet(ctx, [[cx + 22, footY - 6], [cx + 25, footY - 6], [cx + 32, footY - 108], [cx + 29, footY - 108]], leatherRamp.light);
    facet(ctx, [[cx + 25, footY - 6], [cx + 28, footY - 6], [cx + 35, footY - 108], [cx + 32, footY - 108]], leatherRamp.dark);
    // Faceted glowing crystal head
    const ox = cx + 32;
    const oy = footY - 116;
    facet(ctx, [[ox, oy - 11], [ox + 9, oy], [ox, oy], [ox - 9, oy]], rune.light);
    facet(ctx, [[ox, oy - 11], [ox, oy], [ox - 9, oy]], '#ffffff');
    facet(ctx, [[ox - 9, oy], [ox, oy], [ox, oy + 11]], rune.mid);
    facet(ctx, [[ox, oy], [ox + 9, oy], [ox, oy + 11]], rune.dark);

    // Sweeping 3/4 multi-pleat cultist robes
    facet(ctx, [[cx - 17, footY - 82], [cx + 16, footY - 82], [cx + 24, footY - 6], [cx + 2, footY - 2], [cx - 24, footY - 6]], robe.mid);
    facet(ctx, [[cx - 17, footY - 82], [cx - 5, footY - 82], [cx - 8, footY - 4], [cx - 24, footY - 6]], robe.light);
    facet(ctx, [[cx + 4, footY - 82], [cx + 16, footY - 82], [cx + 24, footY - 6], [cx + 9, footY - 3]], robe.dark);
    facet(ctx, [[cx + 11, footY - 82], [cx + 16, footY - 82], [cx + 24, footY - 6], [cx + 17, footY - 5]], robe.deep);

    // Center arcane stole (shifted slightly right for 3/4 turn)
    facet(ctx, [[cx - 2, footY - 82], [cx + 6, footY - 82], [cx + 8, footY - 3], [cx - 1, footY - 3]], rune.mid);
    facet(ctx, [[cx - 2, footY - 82], [cx + 2, footY - 82], [cx + 3, footY - 3], [cx - 1, footY - 3]], rune.light);

    // Layered 3/4 shoulder mantle
    facet(ctx, [[cx - 26, footY - 71], [cx - 13, footY - 86], [cx + 2, footY - 87], [cx + 2, footY - 65], [cx - 17, footY - 64]], robe.light);
    facet(ctx, [[cx + 2, footY - 87], [cx + 15, footY - 85], [cx + 25, footY - 71], [cx + 15, footY - 64], [cx + 2, footY - 65]], robe.dark);
    seam(ctx, [[cx - 24, footY - 70], [cx - 16, footY - 64], [cx + 15, footY - 64]], 0.35, 1.0);

    // Dramatic 3/4 peaked cultist hood
    const hx = cx + 2;
    const hy = footY - 98;
    facet(ctx, [[hx - 14, hy + 12], [hx - 12, hy - 6], [hx - 3, hy - 25], [hx + 2, hy - 10], [hx + 2, hy + 12]], robe.light);
    facet(ctx, [[hx - 3, hy - 25], [hx + 11, hy - 7], [hx + 13, hy + 11], [hx + 2, hy + 12]], robe.dark);
    // Deep pitch-black hood cavity + glowing arcane eyes
    facet(ctx, [[hx - 3, hy - 5], [hx + 9, hy - 4], [hx + 9, hy + 10], [hx - 3, hy + 10]], '#07060a');
    ctx.fillStyle = rune.light;
    ctx.fillRect(hx + 0.5, hy + 1, 2.8, 2.4);
    ctx.fillRect(hx + 5.5, hy + 1, 2.8, 2.4);
  } else if (archetype === 'golem') {
    // === RUNESTONE GOLEM: Massive 3/4 chiseled-boulder construct with glowing rune core ===
    const st = buildShadeRamp(
      tier === 'magic'
        ? { light: '#7596c4', mid: '#48628a', dark: '#263652', trim: '#93c5fd' }
        : tier === 'rare'
          ? { light: '#ad9970', mid: '#736445', dark: '#3d3423', trim: '#fde047' }
          : { light: '#939da8', mid: '#606975', dark: '#343a42', trim: '#cbd5e1' },
    );
    const rune = tier === 'normal' ? '#38bdf8' : accent;

    // Far floating boulder fist
    facet(ctx, [[cx + 42, footY - 94], [cx + 62, footY - 84], [cx + 58, footY - 52], [cx + 38, footY - 58]], st.dark);
    facet(ctx, [[cx + 42, footY - 94], [cx + 56, footY - 90], [cx + 62, footY - 84], [cx + 44, footY - 80]], st.mid);
    facet(ctx, [[cx + 42, footY - 72], [cx + 58, footY - 70], [cx + 58, footY - 67], [cx + 42, footY - 69]], rune);

    // Massive stone pillar legs in 3/4 stride
    // Far leg
    facet(ctx, [[cx + 6, footY - 50], [cx + 28, footY - 50], [cx + 30, footY - 4], [cx + 8, footY - 4]], st.dark);
    facet(ctx, [[cx + 6, footY - 50], [cx + 16, footY - 50], [cx + 18, footY - 4], [cx + 8, footY - 4]], st.shade);
    // Near leg
    facet(ctx, [[cx - 28, footY - 50], [cx - 6, footY - 50], [cx - 8, footY - 3], [cx - 32, footY - 4]], st.mid);
    facet(ctx, [[cx - 28, footY - 50], [cx - 17, footY - 50], [cx - 20, footY - 4], [cx - 32, footY - 4]], st.light);
    facet(ctx, [[cx - 29, footY - 30], [cx - 7, footY - 30], [cx - 7, footY - 26], [cx - 29, footY - 26]], st.deep);

    // Colossal asymmetric chiseled boulder torso
    facet(ctx, [[cx - 42, footY - 112], [cx - 14, footY - 128], [cx + 22, footY - 124], [cx + 44, footY - 106], [cx + 32, footY - 48], [cx + 2, footY - 42], [cx - 34, footY - 48]], st.mid);
    // Top-left sunlit rock bevels
    facet(ctx, [[cx - 42, footY - 112], [cx - 14, footY - 128], [cx + 4, footY - 126], [cx - 2, footY - 84], [cx - 36, footY - 86]], st.light);
    facet(ctx, [[cx - 36, footY - 110], [cx - 14, footY - 128], [cx + 2, footY - 118], [cx - 22, footY - 106]], st.spec);
    // Shaded right/lower rock planes
    facet(ctx, [[cx + 4, footY - 126], [cx + 22, footY - 124], [cx + 44, footY - 106], [cx + 32, footY - 48], [cx + 2, footY - 42], [cx - 2, footY - 84]], st.dark);
    facet(ctx, [[cx - 34, footY - 48], [cx + 2, footY - 42], [cx + 32, footY - 48], [cx + 24, footY - 56], [cx - 28, footY - 58]], st.deep);

    // Glowing etched rune core & crack seams
    const rx = cx + 2;
    const ry = footY - 84;
    facet(ctx, [[rx, ry - 18], [rx + 12, ry], [rx, ry + 18], [rx - 12, ry]], rune);
    facet(ctx, [[rx, ry - 12], [rx + 5, ry], [rx, ry + 12], [rx - 5, ry]], '#ffffff');
    facet(ctx, [[cx - 28, footY - 96], [rx - 10, ry - 2], [rx - 10, ry + 2], [cx - 28, footY - 92]], rune);
    facet(ctx, [[rx + 10, ry - 2], [cx + 28, footY - 94], [cx + 28, footY - 90], [rx + 10, ry + 2]], rune);

    // Monolithic 3/4 stone head-slab
    facet(ctx, [[cx - 14, footY - 148], [cx + 4, footY - 150], [cx + 4, footY - 122], [cx - 17, footY - 124]], st.light);
    facet(ctx, [[cx - 14, footY - 148], [cx + 4, footY - 150], [cx + 16, footY - 146], [cx + 2, footY - 141]], st.spec);
    facet(ctx, [[cx + 4, footY - 150], [cx + 17, footY - 145], [cx + 19, footY - 122], [cx + 4, footY - 122]], st.dark);
    ctx.fillStyle = rune;
    ctx.fillRect(cx - 2, footY - 137, 16, 4.5);

    // Near massive faceted boulder fist
    facet(ctx, [[cx - 64, footY - 86], [cx - 42, footY - 94], [cx - 36, footY - 56], [cx - 58, footY - 50]], st.mid);
    facet(ctx, [[cx - 64, footY - 86], [cx - 42, footY - 94], [cx - 44, footY - 76], [cx - 62, footY - 72]], st.spec);
    facet(ctx, [[cx - 58, footY - 50], [cx - 36, footY - 56], [cx - 40, footY - 64], [cx - 60, footY - 60]], st.deep);
    facet(ctx, [[cx - 58, footY - 71], [cx - 40, footY - 71], [cx - 40, footY - 68], [cx - 58, footY - 68]], rune);
  } else if (archetype === 'brute') {
    // === IRONCLAD WARLORD: Broad-shouldered 3/4 faceted juggernaut with horned helm & war-maul ===
    const ar = buildShadeRamp(
      tier === 'magic'
        ? { light: '#6385b8', mid: '#3b547d', dark: '#1e2e4a', trim: '#93c5fd' }
        : tier === 'rare'
          ? { light: '#a37b39', mid: '#694d20', dark: '#38270e', trim: '#fde047' }
          : { light: '#825f4a', mid: '#543a2b', dark: '#2b1c14', trim: '#cbd5e1' },
    );
    const steel = buildShadeRamp({
      light: '#cbd5e1',
      mid: '#8b99ab',
      dark: '#475569',
      trim: '#f8fafc',
    });

    // Far arm & colossal faceted war-maul
    facet(ctx, [[cx + 24, footY - 112], [cx + 42, footY - 104], [cx + 42, footY - 82], [cx + 24, footY - 86]], ar.dark);
    facet(ctx, [[cx + 28, footY - 84], [cx + 40, footY - 82], [cx + 44, footY - 62], [cx + 33, footY - 64]], ar.shade);
    // Maul haft
    facet(ctx, [[cx + 32, footY - 56], [cx + 37, footY - 54], [cx + 62, footY - 136], [cx + 57, footY - 138]], leatherRamp.light);
    facet(ctx, [[cx + 37, footY - 54], [cx + 41, footY - 53], [cx + 66, footY - 135], [cx + 62, footY - 136]], leatherRamp.dark);
    // Colossal steel maul head
    facet(ctx, [[cx + 42, footY - 154], [cx + 78, footY - 142], [cx + 75, footY - 130], [cx + 39, footY - 142]], steel.spec);
    facet(ctx, [[cx + 39, footY - 142], [cx + 75, footY - 130], [cx + 71, footY - 118], [cx + 35, footY - 130]], steel.shade);
    facet(ctx, [[cx + 78, footY - 142], [cx + 82, footY - 135], [cx + 75, footY - 119], [cx + 71, footY - 118]], steel.dark);
    // Far armored gauntlet
    facet(ctx, [[cx + 33, footY - 66], [cx + 44, footY - 64], [cx + 44, footY - 55], [cx + 33, footY - 57]], steel.dark);

    // Heavy 3/4 armored legs, knee-cops & sabatons
    // Far leg
    facet(ctx, [[cx + 5, footY - 54], [cx + 24, footY - 54], [cx + 25, footY - 12], [cx + 8, footY - 12]], ar.dark);
    facet(ctx, [[cx + 7, footY - 36], [cx + 24, footY - 36], [cx + 26, footY - 28], [cx + 9, footY - 28]], ar.mid);
    facet(ctx, [[cx + 7, footY - 14], [cx + 24, footY - 14], [cx + 33, footY - 4], [cx + 31, footY - 1], [cx + 7, footY - 2]], ar.deep);
    // Near leg
    facet(ctx, [[cx - 25, footY - 54], [cx - 5, footY - 54], [cx - 7, footY - 12], [cx - 26, footY - 12]], ar.mid);
    facet(ctx, [[cx - 25, footY - 54], [cx - 15, footY - 54], [cx - 17, footY - 12], [cx - 26, footY - 12]], ar.light);
    facet(ctx, [[cx - 27, footY - 37], [cx - 13, footY - 39], [cx - 5, footY - 33], [cx - 15, footY - 28], [cx - 26, footY - 30]], ar.spec);
    facet(ctx, [[cx - 27, footY - 14], [cx - 7, footY - 14], [cx + 2, footY - 4], [cx, footY - 1], [cx - 27, footY - 2]], ar.dark);
    facet(ctx, [[cx - 27, footY - 14], [cx - 15, footY - 14], [cx - 10, footY - 4], [cx - 27, footY - 5]], ar.mid);

    // Broad chiseled 3/4 cuirass
    const stX = cx + 4;
    facet(ctx, [[cx - 34, footY - 116], [cx - 2, footY - 122], [stX, footY - 48], [cx - 26, footY - 52]], ar.light);
    facet(ctx, [[cx - 30, footY - 114], [cx - 4, footY - 119], [cx - 1, footY - 94], [cx - 28, footY - 92]], ar.spec);
    facet(ctx, [[cx - 2, footY - 122], [cx + 32, footY - 114], [cx + 25, footY - 52], [stX, footY - 48]], ar.dark);
    // Heavy iron belt
    facet(ctx, [[cx - 27, footY - 62], [cx + 26, footY - 62], [cx + 25, footY - 53], [cx - 26, footY - 53]], leatherRamp.dark);
    facet(ctx, [[stX - 6, footY - 63], [stX + 5, footY - 63], [stX + 5, footY - 52], [stX - 6, footY - 52]], steel.mid);

    // Near arm & spiked domed pauldron
    facet(ctx, [[cx - 44, footY - 88], [cx - 26, footY - 88], [cx - 24, footY - 58], [cx - 40, footY - 60]], ar.mid);
    facet(ctx, [[cx - 44, footY - 88], [cx - 35, footY - 88], [cx - 33, footY - 60], [cx - 40, footY - 60]], ar.light);
    facet(ctx, [[cx - 52, footY - 102], [cx - 38, footY - 124], [cx - 20, footY - 118], [cx - 22, footY - 88], [cx - 46, footY - 86]], ar.mid);
    facet(ctx, [[cx - 52, footY - 102], [cx - 38, footY - 124], [cx - 26, footY - 120], [cx - 30, footY - 100], [cx - 49, footY - 94]], ar.spec);
    // Shoulder spikes
    facet(ctx, [[cx - 46, footY - 114], [cx - 58, footY - 132], [cx - 36, footY - 120]], steel.spec);
    facet(ctx, [[cx + 34, footY - 114], [cx + 50, footY - 130], [cx + 42, footY - 108]], steel.mid);

    // 3/4 Horned War-Helm
    const hx = cx + 3;
    const hy = footY - 135;
    facet(ctx, [[hx - 15, hy - 10], [hx - 2, hy - 18], [hx + 3, hy + 16], [hx - 14, hy + 12]], ar.light);
    facet(ctx, [[hx - 12, hy - 13], [hx - 2, hy - 18], [hx + 1, hy - 8], [hx - 11, hy - 6]], ar.spec);
    facet(ctx, [[hx - 2, hy - 18], [hx + 14, hy - 9], [hx + 14, hy + 12], [hx + 3, hy + 16]], ar.dark);
    // Sweeping horns
    facet(ctx, [[hx - 13, hy - 8], [hx - 28, hy - 23], [hx - 22, hy - 27], [hx - 7, hy - 14]], steel.spec);
    facet(ctx, [[hx + 11, hy - 9], [hx + 25, hy - 22], [hx + 20, hy - 26], [hx + 6, hy - 14]], steel.mid);
    // Dark visor slit + glowing eyes
    facet(ctx, [[hx - 1, hy - 3], [hx + 13, hy - 2], [hx + 13, hy + 4], [hx - 1, hy + 3]], '#090a0e');
    ctx.fillStyle = accent;
    ctx.fillRect(hx + 2, hy - 1, 4, 2.8);
    ctx.fillRect(hx + 8, hy - 1, 4, 2.8);
  } else {
    // === REGION / PINNACLE BOSS: Towering 3/4 faceted Dread Sovereign ===
    const ob = buildShadeRamp({
      light: '#645e75',
      mid: '#3a3547',
      dark: '#1c1824',
      trim: '#eab308',
    });
    const cape = buildShadeRamp({
      light: '#b02424',
      mid: '#7f1d1d',
      dark: '#450a0a',
      trim: '#eab308',
    });
    const gold = buildShadeRamp({
      light: '#fde047',
      mid: '#eab308',
      dark: '#854d0e',
      trim: '#fef9c3',
    });
    const steel = buildShadeRamp({
      light: '#f1f5f9',
      mid: '#94a3b8',
      dark: '#475569',
      trim: '#f97316',
    });

    // Sweeping multi-fold crimson overlord cape
    facet(ctx, [[cx - 38, footY - 138], [cx + 38, footY - 138], [cx + 54, footY - 14], [cx, footY - 6], [cx - 56, footY - 14]], cape.dark);
    facet(ctx, [[cx - 38, footY - 138], [cx - 6, footY - 138], [cx - 12, footY - 8], [cx - 56, footY - 14]], cape.mid);
    facet(ctx, [[cx - 38, footY - 138], [cx - 24, footY - 138], [cx - 38, footY - 12], [cx - 56, footY - 14]], cape.light);

    // Far winged pauldron, arm & colossal glowing Rune Greatsword
    facet(ctx, [[cx + 28, footY - 138], [cx + 54, footY - 154], [cx + 68, footY - 134], [cx + 52, footY - 110], [cx + 30, footY - 112]], ob.dark);
    facet(ctx, [[cx + 34, footY - 110], [cx + 48, footY - 108], [cx + 52, footY - 76], [cx + 40, footY - 78]], ob.shade);
    // Greatsword blade (lit + shaded bevels + molten fuller)
    facet(ctx, [[cx + 42, footY - 76], [cx + 80, footY - 168], [cx + 90, footY - 175], [cx + 48, footY - 72]], steel.spec);
    facet(ctx, [[cx + 48, footY - 72], [cx + 90, footY - 175], [cx + 88, footY - 160], [cx + 52, footY - 69]], steel.shade);
    facet(ctx, [[cx + 46, footY - 75], [cx + 84, footY - 166], [cx + 87, footY - 164], [cx + 49, footY - 73]], '#f97316');
    // Ornate gold crossguard & gauntlet
    facet(ctx, [[cx + 28, footY - 84], [cx + 62, footY - 68], [cx + 59, footY - 62], [cx + 25, footY - 78]], gold.mid);
    facet(ctx, [[cx + 28, footY - 84], [cx + 46, footY - 76], [cx + 44, footY - 72], [cx + 26, footY - 80]], gold.light);
    facet(ctx, [[cx + 37, footY - 78], [cx + 49, footY - 76], [cx + 49, footY - 66], [cx + 37, footY - 68]], ob.dark);

    // Armored obsidian greaves, knee-cops & sabatons in 3/4 stride
    // Far leg
    facet(ctx, [[cx + 6, footY - 64], [cx + 26, footY - 64], [cx + 28, footY - 12], [cx + 8, footY - 12]], ob.dark);
    facet(ctx, [[cx + 8, footY - 42], [cx + 27, footY - 42], [cx + 29, footY - 33], [cx + 10, footY - 33]], ob.mid);
    facet(ctx, [[cx + 8, footY - 14], [cx + 26, footY - 14], [cx + 36, footY - 4], [cx + 34, footY - 1], [cx + 8, footY - 2]], ob.deep);
    // Near leg
    facet(ctx, [[cx - 28, footY - 64], [cx - 6, footY - 64], [cx - 8, footY - 12], [cx - 30, footY - 12]], ob.mid);
    facet(ctx, [[cx - 28, footY - 64], [cx - 17, footY - 64], [cx - 19, footY - 12], [cx - 30, footY - 12]], ob.light);
    facet(ctx, [[cx - 30, footY - 43], [cx - 15, footY - 46], [cx - 5, footY - 39], [cx - 16, footY - 33], [cx - 29, footY - 35]], ob.spec);
    facet(ctx, [[cx - 30, footY - 14], [cx - 8, footY - 14], [cx + 2, footY - 4], [cx, footY - 1], [cx - 30, footY - 2]], ob.dark);

    // Chiseled 3/4 obsidian breastplate
    const stX = cx + 4;
    facet(ctx, [[cx - 40, footY - 138], [cx - 2, footY - 146], [stX, footY - 54], [cx - 29, footY - 60]], ob.light);
    facet(ctx, [[cx - 36, footY - 136], [cx - 4, footY - 143], [cx - 2, footY - 112], [cx - 32, footY - 110]], ob.spec);
    facet(ctx, [[cx - 2, footY - 146], [cx + 38, footY - 138], [cx + 28, footY - 60], [stX, footY - 54]], ob.dark);
    // Molten chest core sigil
    facet(ctx, [[stX, footY - 124], [stX + 13, footY - 100], [stX, footY - 76], [stX - 13, footY - 100]], '#f97316');
    facet(ctx, [[stX, footY - 115], [stX + 6, footY - 100], [stX, footY - 85], [stX - 6, footY - 100]], '#fde047');

    // Near winged obsidian pauldron & arm
    facet(ctx, [[cx - 50, footY - 110], [cx - 30, footY - 110], [cx - 28, footY - 70], [cx - 46, footY - 72]], ob.mid);
    facet(ctx, [[cx - 68, footY - 134], [cx - 44, footY - 154], [cx - 22, footY - 138], [cx - 32, footY - 106], [cx - 56, footY - 112]], ob.mid);
    facet(ctx, [[cx - 68, footY - 134], [cx - 44, footY - 154], [cx - 30, footY - 144], [cx - 38, footY - 122], [cx - 62, footY - 122]], ob.spec);

    // 3/4 Crowned Dread Helm
    const hx = cx + 3;
    const hy = footY - 162;
    facet(ctx, [[hx - 16, hy - 12], [hx - 1, hy - 22], [hx + 3, hy + 20], [hx - 15, hy + 14]], ob.light);
    facet(ctx, [[hx - 1, hy - 22], [hx + 16, hy - 11], [hx + 15, hy + 14], [hx + 3, hy + 20]], ob.dark);
    // Sculpted gold Dread Crown
    facet(ctx, [[hx - 19, hy - 10], [hx - 21, hy - 34], [hx - 8, hy - 20], [hx + 1, hy - 42], [hx + 1, hy - 10]], gold.light);
    facet(ctx, [[hx + 1, hy - 42], [hx + 9, hy - 20], [hx + 21, hy - 34], [hx + 18, hy - 10], [hx + 1, hy - 10]], gold.mid);
    // Blazing eyes in recessed visor
    facet(ctx, [[hx - 1, hy - 4], [hx + 14, hy - 3], [hx + 14, hy + 4], [hx - 1, hy + 3]], '#08070c');
    ctx.fillStyle = '#fde047';
    ctx.fillRect(hx + 2, hy - 1.5, 4.5, 3);
    ctx.fillRect(hx + 8.5, hy - 1.5, 4.5, 3);
  }

  // Composite with subtle 1px dark silhouette rim (matches player sprite)
  const [canvas, finalCtx] = makeCanvas(W, H);
  finalCtx.save();
  finalCtx.shadowColor = 'rgba(8, 10, 16, 0.72)';
  finalCtx.shadowBlur = 1.6;
  finalCtx.shadowOffsetX = 0;
  finalCtx.shadowOffsetY = 0.5;
  finalCtx.drawImage(workCanvas, 0, 0);
  finalCtx.restore();
  finalCtx.drawImage(workCanvas, 0, 0);

  const tex = Texture.from(canvas);
  enemyTexCache.set(key, tex);
  return tex;
}

import { Texture } from 'pixi.js';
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

function rarityStrokeCss(rarity?: string): string {
  switch (rarity) {
    case 'unique':
      return '#fb923c';
    case 'rare':
      return '#facc15';
    case 'magic':
      return '#60a5fa';
    default:
      return '#94a3b8';
  }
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

/** Helper for shaded metallic armor gradient */
function metallicGrad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  light: string,
  mid: string,
  dark: string,
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, light);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, dark);
  return g;
}

/**
 * Builds (and caches by gear signature) a crisp 2x-resolution (160x192 -> rendered at 0.5 scale)
 * illustrated 2D dark-fantasy hero sprite with heroic proportions, shaded cloth/metal,
 * dark ink linework, and visible equipped gear.
 * Foot anchor sits at (80, 168) -> normalized anchor (0.5, 168 / 192 = 0.875).
 */
export function getPlayerSpriteTexture(
  classId: ClassId,
  equipped: Record<EquipSlot, EquipmentItem | null>,
  gearSignature: string,
): Texture {
  const cached = playerTexCache.get(gearSignature);
  if (cached) return cached;

  // Keep cache bounded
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

  const helm = equipped.helmet;
  const body = equipped.body;
  const pants = equipped.pants;
  const gloves = equipped.gloves;
  const boots = equipped.boots;
  const leftHand = equipped.leftHand;
  const rightHand = equipped.rightHand;

  // Class palette
  const cloakPalette =
    classId === 'warrior'
      ? { hi: '#c2591a', mid: '#8a3412', lo: '#431407' }
      : classId === 'mage'
        ? { hi: '#3b82f6', mid: '#1d4ed8', lo: '#172554' }
        : { hi: '#10b981', mid: '#047857', lo: '#064e3b' };

  const armorPalette =
    body?.rarity === 'unique'
      ? { hi: '#8c4a2b', mid: '#4a2215', lo: '#220e09', trim: '#fb923c' }
      : body?.rarity === 'rare'
        ? { hi: '#645c4f', mid: '#3a342c', lo: '#1c1915', trim: '#eab308' }
        : body?.rarity === 'magic'
          ? { hi: '#546680', mid: '#334155', lo: '#172030', trim: '#60a5fa' }
          : { hi: '#5a6070', mid: '#383d4a', lo: '#1d2029', trim: '#94a3b8' };

  const ink = '#0b0c10';

  // === 1. FLOWING CAPE (behind body) ===
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 18, footY - 82);
  ctx.quadraticCurveTo(cx - 38, footY - 40, cx - 34, footY - 6);
  ctx.quadraticCurveTo(cx - 12, footY - 12, cx + 10, footY - 6);
  ctx.quadraticCurveTo(cx + 22, footY - 36, cx + 16, footY - 82);
  ctx.closePath();
  ctx.fillStyle = metallicGrad(ctx, cx - 30, footY - 80, cx + 12, footY - 8, cloakPalette.hi, cloakPalette.mid, cloakPalette.lo);
  ctx.fill();
  // Cape fold shadow
  ctx.beginPath();
  ctx.moveTo(cx - 12, footY - 72);
  ctx.quadraticCurveTo(cx - 22, footY - 38, cx - 18, footY - 10);
  ctx.strokeStyle = 'rgba(0,0,0,0.42)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.restore();

  // === 2. LEGS & ARMORED GREAVES ===
  const legTrim = pants ? rarityStrokeCss(pants.rarity) : '#475569';
  const drawLeg = (lx: number, skew: number) => {
    ctx.beginPath();
    ctx.moveTo(lx - 7, footY - 46);
    ctx.lineTo(lx + 7, footY - 46);
    ctx.lineTo(lx + 6 + skew, footY - 16);
    ctx.lineTo(lx - 6 + skew, footY - 16);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, lx - 7, footY - 46, lx + 7, footY - 16, '#525969', '#313642', '#171921');
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Knee guard highlight
    ctx.fillStyle = legTrim;
    ctx.beginPath();
    ctx.ellipse(lx + skew * 0.4, footY - 30, 5.5, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  drawLeg(cx - 10, -3);
  drawLeg(cx + 10, 3);

  // === 3. BOOTS ===
  const bootTrim = boots ? rarityStrokeCss(boots.rarity) : '#64748b';
  const drawBoot = (bx: number, dir: number) => {
    ctx.beginPath();
    ctx.moveTo(bx - 7, footY - 18);
    ctx.lineTo(bx + 7, footY - 18);
    ctx.lineTo(bx + 10 * dir + 5, footY - 4);
    ctx.lineTo(bx - 8, footY - 3);
    ctx.closePath();
    ctx.fillStyle = boots?.rarity === 'unique'
      ? metallicGrad(ctx, bx - 6, footY - 18, bx + 8, footY - 3, '#b45309', '#7c2d12', '#2c1007')
      : metallicGrad(ctx, bx - 6, footY - 18, bx + 8, footY - 3, '#574c44', '#332c28', '#171412');
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Boot cuff trim
    ctx.strokeStyle = bootTrim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx - 6, footY - 16);
    ctx.lineTo(bx + 6, footY - 16);
    ctx.stroke();
  };
  drawBoot(cx - 13, -0.3);
  drawBoot(cx + 13, 0.7);

  // === 4. SCULPTED BREASTPLATE, TUNIC SKIRT & BELT ===
  // Tasset / armored waist skirt
  ctx.beginPath();
  ctx.moveTo(cx - 16, footY - 48);
  ctx.lineTo(cx + 16, footY - 48);
  ctx.lineTo(cx + 20, footY - 32);
  ctx.lineTo(cx, footY - 26);
  ctx.lineTo(cx - 20, footY - 32);
  ctx.closePath();
  ctx.fillStyle = metallicGrad(ctx, cx - 18, footY - 48, cx + 18, footY - 28, cloakPalette.mid, cloakPalette.lo, '#0e1017');
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = ink;
  ctx.stroke();

  // Contoured torso cuirass
  ctx.beginPath();
  ctx.moveTo(cx - 21, footY - 84);
  ctx.lineTo(cx, footY - 88);
  ctx.lineTo(cx + 21, footY - 84);
  ctx.lineTo(cx + 15, footY - 48);
  ctx.lineTo(cx, footY - 44);
  ctx.lineTo(cx - 15, footY - 48);
  ctx.closePath();
  ctx.fillStyle = metallicGrad(ctx, cx - 22, footY - 88, cx + 18, footY - 46, armorPalette.hi, armorPalette.mid, armorPalette.lo);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = ink;
  ctx.stroke();

  // Breastplate central ridge & trim
  ctx.beginPath();
  ctx.moveTo(cx, footY - 84);
  ctx.lineTo(cx, footY - 50);
  ctx.strokeStyle = armorPalette.trim;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Belt & gilded buckle
  ctx.fillStyle = '#29201a';
  ctx.fillRect(cx - 16, footY - 52, 32, 7);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(cx - 16, footY - 52, 32, 7);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(cx - 5, footY - 53, 10, 9);
  ctx.strokeRect(cx - 5, footY - 53, 10, 9);

  // Unique chest core rune
  if (body?.rarity === 'unique') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(cx, footY - 76);
    ctx.lineTo(cx + 7, footY - 66);
    ctx.lineTo(cx, footY - 56);
    ctx.lineTo(cx - 7, footY - 66);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // === 5. LAYERED SHOULDER PAULDRONS & GAUNTLETS ===
  const drawPauldron = (px: number, dir: number) => {
    ctx.beginPath();
    ctx.ellipse(px, footY - 78, 13, 10, dir * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = metallicGrad(ctx, px - 10, footY - 86, px + 10, footY - 70, armorPalette.hi, armorPalette.mid, armorPalette.lo);
    ctx.fill();
    ctx.lineWidth = 2.3;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.strokeStyle = armorPalette.trim;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, footY - 78, 9, Math.PI * 1.05, Math.PI * 1.9);
    ctx.stroke();
  };
  drawPauldron(cx - 21, -1);
  drawPauldron(cx + 21, 1);

  // Arms & Gloves
  const gloveTrim = gloves ? rarityStrokeCss(gloves.rarity) : '#78716c';
  const drawArm = (ax: number, dir: number) => {
    ctx.beginPath();
    ctx.moveTo(ax, footY - 70);
    ctx.lineTo(ax + dir * 7, footY - 50);
    ctx.strokeStyle = '#333845';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(ax + dir * 7, footY - 49, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = metallicGrad(ctx, ax, footY - 54, ax + 12, footY - 44, gloveTrim, '#3f3b38', '#1c1917');
    ctx.fill();
    ctx.stroke();
  };
  drawArm(cx - 21, -1);
  drawArm(cx + 21, 1);

  // === 6. HEAD, HELMET, HOOD OR CROWN (Heroic proportion, sculpted face/visor) ===
  const headY = footY - 101;
  // Neck & gorget
  ctx.fillStyle = '#1e222d';
  ctx.fillRect(cx - 6, headY + 8, 12, 9);

  // Sculpted face/jaw
  ctx.beginPath();
  ctx.moveTo(cx - 10, headY - 6);
  ctx.lineTo(cx + 10, headY - 6);
  ctx.lineTo(cx + 9, headY + 7);
  ctx.lineTo(cx + 2, headY + 13);
  ctx.lineTo(cx - 7, headY + 11);
  ctx.closePath();
  ctx.fillStyle = metallicGrad(ctx, cx - 8, headY - 6, cx + 8, headY + 12, '#f1d2b6', '#c99c7a', '#8a6249');
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink;
  ctx.stroke();

  if (helm) {
    const hTrim = rarityStrokeCss(helm.rarity);
    const isCrown = helm.name.includes('Crown') || helm.iconGlyph === '👑';
    if (isCrown) {
      // Hair under crown
      ctx.fillStyle = '#292320';
      ctx.beginPath();
      ctx.arc(cx - 1, headY - 4, 11, Math.PI * 0.9, Math.PI * 2.1);
      ctx.fill();
      // Eyes
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx + 1, headY - 1, 3, 2.5);
      ctx.fillRect(cx + 6, headY - 1, 3, 2.5);
      // Ornate spiked crown
      const isFrost = helm.name.includes('Frost');
      ctx.beginPath();
      ctx.moveTo(cx - 12, headY - 6);
      ctx.lineTo(cx - 11, headY - 22);
      ctx.lineTo(cx - 4, headY - 13);
      ctx.lineTo(cx, headY - 26);
      ctx.lineTo(cx + 4, headY - 13);
      ctx.lineTo(cx + 11, headY - 22);
      ctx.lineTo(cx + 12, headY - 6);
      ctx.closePath();
      ctx.fillStyle = isFrost
        ? metallicGrad(ctx, cx - 10, headY - 26, cx + 10, headY - 6, '#e0f2fe', '#38bdf8', '#0369a1')
        : metallicGrad(ctx, cx - 10, headY - 26, cx + 10, headY - 6, '#fef08a', '#eab308', '#854d0e');
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = ink;
      ctx.stroke();
    } else {
      // Full dark-fantasy visored steel helm with crest
      ctx.beginPath();
      ctx.arc(cx, headY - 2, 12.5, Math.PI * 0.92, Math.PI * 2.08);
      ctx.lineTo(cx + 12, headY + 9);
      ctx.lineTo(cx + 3, headY + 13);
      ctx.lineTo(cx - 11, headY + 9);
      ctx.closePath();
      ctx.fillStyle = metallicGrad(ctx, cx - 12, headY - 14, cx + 12, headY + 12, '#7d8799', '#475063', '#1e222e');
      ctx.fill();
      ctx.lineWidth = 2.3;
      ctx.strokeStyle = ink;
      ctx.stroke();
      // Visor eye slit with subtle glow
      ctx.fillStyle = '#090b10';
      ctx.fillRect(cx - 2, headY - 1, 12, 3.6);
      ctx.fillStyle = hTrim;
      ctx.fillRect(cx + 1, headY, 3, 1.8);
      ctx.fillRect(cx + 6, headY, 3, 1.8);
      // Helmet crest plume
      ctx.beginPath();
      ctx.moveTo(cx - 3, headY - 13);
      ctx.quadraticCurveTo(cx - 12, headY - 26, cx - 18, headY - 15);
      ctx.quadraticCurveTo(cx - 6, headY - 14, cx + 4, headY - 13);
      ctx.closePath();
      ctx.fillStyle = hTrim;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  } else {
    // Class hood / cowl
    ctx.beginPath();
    ctx.moveTo(cx - 13, headY + 6);
    ctx.quadraticCurveTo(cx - 15, headY - 15, cx, headY - 17);
    ctx.quadraticCurveTo(cx + 14, headY - 14, cx + 12, headY - 3);
    ctx.quadraticCurveTo(cx + 2, headY - 7, cx - 8, headY + 5);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx - 12, headY - 16, cx + 10, headY + 6, cloakPalette.hi, cloakPalette.mid, cloakPalette.lo);
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Eyes
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx + 1, headY, 3, 2.4);
    ctx.fillRect(cx + 6, headY, 3, 2.4);
  }

  // === 7. ILLUSTRATED MAIN-HAND WEAPON (Right side of rig = forward hand) ===
  if (leftHand) {
    const wTrim = rarityStrokeCss(leftHand.rarity);
    const enh = leftHand.enhancementLevel;
    const bt = leftHand.baseType.toLowerCase();
    const isBow = bt.includes('bow') || leftHand.iconGlyph === '🏹';
    const isStaff = bt.includes('staff') || bt.includes('wand') || leftHand.iconGlyph === '🪄';

    ctx.save();
    if (enh >= 3) {
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 8 + enh * 1.4;
    }

    if (isBow) {
      // Laminated dark-fantasy recurve bow + arrow
      ctx.beginPath();
      ctx.moveTo(cx + 24, footY - 88);
      ctx.quadraticCurveTo(cx + 48, footY - 56, cx + 24, footY - 22);
      ctx.strokeStyle = leftHand.rarity === 'unique' ? '#ea580c' : '#92400e';
      ctx.lineWidth = 5.5;
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Bowstring
      ctx.beginPath();
      ctx.moveTo(cx + 24, footY - 88);
      ctx.lineTo(cx + 24, footY - 22);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Nocked glowing arrow
      ctx.beginPath();
      ctx.moveTo(cx + 16, footY - 55);
      ctx.lineTo(cx + 50, footY - 55);
      ctx.strokeStyle = wTrim;
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (isStaff) {
      // Gnarled arcane staff + radiant crystal head
      ctx.beginPath();
      ctx.moveTo(cx + 24, footY - 6);
      ctx.lineTo(cx + 34, footY - 118);
      ctx.strokeStyle = '#5c3a21';
      ctx.lineWidth = 5.5;
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Staff prongs & glowing gem
      ctx.beginPath();
      ctx.arc(cx + 35, footY - 122, 9, 0, Math.PI * 2);
      ctx.fillStyle = metallicGrad(ctx, cx + 28, footY - 130, cx + 42, footY - 114, '#ffffff', wTrim, '#1e3a8a');
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      // Broadsword / greatsword with beveled steel blade, fuller, & bronze crossguard
      ctx.beginPath();
      ctx.moveTo(cx + 27, footY - 52);
      ctx.lineTo(cx + 52, footY - 108);
      ctx.lineTo(cx + 56, footY - 104);
      ctx.lineTo(cx + 33, footY - 49);
      ctx.closePath();
      ctx.fillStyle = metallicGrad(ctx, cx + 28, footY - 108, cx + 55, footY - 50, '#f8fafc', '#94a3b8', '#334155');
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = ink;
      ctx.stroke();
      // Blade glowing edge highlight
      ctx.beginPath();
      ctx.moveTo(cx + 30, footY - 52);
      ctx.lineTo(cx + 53, footY - 105);
      ctx.strokeStyle = wTrim;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // Bronze crossguard + pommel
      ctx.beginPath();
      ctx.moveTo(cx + 21, footY - 55);
      ctx.lineTo(cx + 39, footY - 46);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // === 8. ILLUSTRATED OFF-HAND (Shield, Arcane Focus, or Dual Blade) ===
  if (rightHand) {
    const oTrim = rarityStrokeCss(rightHand.rarity);
    const bt = rightHand.baseType.toLowerCase();
    const isFocus = bt.includes('focus') || rightHand.iconGlyph === '🔮';
    const isOffWeapon = rightHand.isWeapon && !isFocus;

    if (isFocus) {
      ctx.save();
      ctx.shadowColor = oTrim;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(cx - 32, footY - 56, 10, 0, Math.PI * 2);
      ctx.fillStyle = metallicGrad(ctx, cx - 38, footY - 64, cx - 24, footY - 48, '#e0f2fe', '#38bdf8', '#1e3a8a');
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = oTrim;
      ctx.stroke();
      ctx.restore();
    } else if (isOffWeapon) {
      ctx.beginPath();
      ctx.moveTo(cx - 28, footY - 50);
      ctx.lineTo(cx - 46, footY - 90);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = oTrim;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    } else {
      // Riveted dark-fantasy Kite Shield
      ctx.beginPath();
      ctx.moveTo(cx - 40, footY - 72);
      ctx.lineTo(cx - 18, footY - 72);
      ctx.lineTo(cx - 19, footY - 46);
      ctx.lineTo(cx - 29, footY - 32);
      ctx.lineTo(cx - 39, footY - 46);
      ctx.closePath();
      ctx.fillStyle = metallicGrad(ctx, cx - 40, footY - 72, cx - 18, footY - 32, '#475569', '#252c38', '#0f131a');
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = oTrim;
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = ink;
      ctx.stroke();
      // Shield boss stud
      ctx.beginPath();
      ctx.arc(cx - 29, footY - 54, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = oTrim;
      ctx.fill();
    }
  }

  const tex = Texture.from(canvas);
  playerTexCache.set(gearSignature, tex);
  return tex;
}

/**
 * Builds (and caches) high-detail 2x-resolution illustrated 2D dark-fantasy monster sprites.
 * Anchor sits at (0.5, 0.875) for standard monsters (160x192) and Bosses (208x240).
 */
export function getEnemySpriteTexture(archetype: EnemyArchetype, tier: EnemyTier): Texture {
  const key = `${archetype}:${tier}`;
  const cached = enemyTexCache.get(key);
  if (cached) return cached;

  const isBoss = archetype === 'boss' || tier === 'boss';
  const W = isBoss ? 208 : 160;
  const H = isBoss ? 240 : 192;
  const cx = W / 2;
  const footY = Math.round(H * 0.875);
  const [canvas, ctx] = makeCanvas(W, H);
  const ink = '#090a0e';

  const tierTrim =
    isBoss
      ? '#f97316'
      : tier === 'rare'
        ? '#facc15'
        : tier === 'magic'
          ? '#60a5fa'
          : '#71717a';

  if (isBoss) {
    // === TOWERING WARLORD BOSS / THE ASHEN SOVEREIGN ===
    // Billowing tattered crimson-obsidian cape
    ctx.beginPath();
    ctx.moveTo(cx - 34, footY - 122);
    ctx.quadraticCurveTo(cx - 66, footY - 60, cx - 54, footY - 8);
    ctx.lineTo(cx - 22, footY - 18);
    ctx.lineTo(cx + 12, footY - 6);
    ctx.lineTo(cx + 44, footY - 16);
    ctx.quadraticCurveTo(cx + 50, footY - 66, cx + 34, footY - 122);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx - 50, footY - 122, cx + 40, footY - 8, '#7f1d1d', '#3b0a0e', '#140507');
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    ctx.stroke();

    // Armored greaves & sabatons
    for (const dir of [-1, 1]) {
      const lx = cx + dir * 18;
      ctx.beginPath();
      ctx.roundRect(lx - 11, footY - 58, 22, 52, 4);
      ctx.fillStyle = metallicGrad(ctx, lx - 10, footY - 58, lx + 10, footY - 6, '#4a3a40', '#241b1f', '#0d090b');
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }

    // Massive obsidian plate cuirass
    ctx.beginPath();
    ctx.moveTo(cx - 36, footY - 126);
    ctx.lineTo(cx, footY - 134);
    ctx.lineTo(cx + 36, footY - 126);
    ctx.lineTo(cx + 26, footY - 58);
    ctx.lineTo(cx, footY - 50);
    ctx.lineTo(cx - 26, footY - 58);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx - 36, footY - 134, cx + 30, footY - 54, '#523840', '#291a1f', '#120a0d');
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    ctx.stroke();

    // Glowing molten chest core
    ctx.save();
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(cx, footY - 114);
    ctx.lineTo(cx + 12, footY - 94);
    ctx.lineTo(cx, footY - 74);
    ctx.lineTo(cx - 12, footY - 94);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx, footY - 114, cx, footY - 74, '#fef08a', '#f97316', '#9a3412');
    ctx.fill();
    ctx.restore();

    // Spiked obsidian shoulder pauldrons
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * 24, footY - 126);
      ctx.lineTo(cx + dir * 56, footY - 146);
      ctx.lineTo(cx + dir * 48, footY - 104);
      ctx.lineTo(cx + dir * 22, footY - 106);
      ctx.closePath();
      ctx.fillStyle = metallicGrad(ctx, cx + dir * 24, footY - 146, cx + dir * 52, footY - 104, '#6b4752', '#331f25', '#160d10');
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = '#facc15';
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }

    // Massive rune-etched flaming greatsword
    ctx.save();
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(cx + 38, footY - 78);
    ctx.lineTo(cx + 88, footY - 188);
    ctx.lineTo(cx + 95, footY - 180);
    ctx.lineTo(cx + 48, footY - 72);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx + 40, footY - 188, cx + 92, footY - 72, '#fef08a', '#f97316', '#7c2d12');
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.restore();
    // Hilt crossguard
    ctx.beginPath();
    ctx.moveTo(cx + 28, footY - 82);
    ctx.lineTo(cx + 56, footY - 68);
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Dark crowned iron helm + blazing eyes
    const hy = footY - 148;
    ctx.beginPath();
    ctx.arc(cx, hy, 17, 0, Math.PI * 2);
    ctx.fillStyle = metallicGrad(ctx, cx - 16, hy - 16, cx + 16, hy + 16, '#4a3d42', '#1f181b', '#0b080a');
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Blazing eye slits
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(cx + 2, hy - 2, 5, 3.5);
    ctx.fillRect(cx + 10, hy - 2, 5, 3.5);
    // Jagged sovereign crown
    ctx.beginPath();
    ctx.moveTo(cx - 18, hy - 8);
    ctx.lineTo(cx - 24, hy - 34);
    ctx.lineTo(cx - 8, hy - 18);
    ctx.lineTo(cx, hy - 40);
    ctx.lineTo(cx + 8, hy - 18);
    ctx.lineTo(cx + 24, hy - 34);
    ctx.lineTo(cx + 18, hy - 8);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx - 18, hy - 40, cx + 18, hy - 8, '#fef08a', '#eab308', '#92400e');
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (archetype === 'brute') {
    // === STONEBOUND BRUTE (Hulking Armored Juggernaut + Spiked Maul) ===
    // Heavy legs
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(cx + dir * 15 - 9, footY - 46, 18, 42, 4);
      ctx.fillStyle = metallicGrad(ctx, cx - 10, footY - 46, cx + 10, footY - 4, '#574a42', '#322924', '#16110e');
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
    // Broad hulking armored torso
    ctx.beginPath();
    ctx.moveTo(cx - 32, footY - 98);
    ctx.lineTo(cx, footY - 106);
    ctx.lineTo(cx + 32, footY - 98);
    ctx.lineTo(cx + 24, footY - 42);
    ctx.lineTo(cx, footY - 36);
    ctx.lineTo(cx - 24, footY - 42);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx - 32, footY - 106, cx + 28, footY - 38, '#665347', '#3f3028', '#1c1410');
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Riveted shoulder pauldrons
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + dir * 31, footY - 92, 16, 13, dir * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = metallicGrad(ctx, cx + dir * 20, footY - 104, cx + dir * 42, footY - 80, '#78665a', '#44372f', '#1c1613');
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = tierTrim;
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
    // Glowing chest rune
    ctx.fillStyle = tier === 'rare' ? '#facc15' : '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(cx, footY - 86);
    ctx.lineTo(cx + 7, footY - 74);
    ctx.lineTo(cx, footY - 62);
    ctx.lineTo(cx - 7, footY - 74);
    ctx.closePath();
    ctx.fill();
    // Massive two-handed iron warhammer
    ctx.beginPath();
    ctx.moveTo(cx + 26, footY - 56);
    ctx.lineTo(cx + 52, footY - 122);
    ctx.strokeStyle = '#5c3a21';
    ctx.lineWidth = 6.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(cx + 38, footY - 134, 28, 18, 3);
    ctx.fillStyle = metallicGrad(ctx, cx + 38, footY - 134, cx + 66, footY - 116, '#94a3b8', '#475569', '#1e293b');
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Horned iron battle helm
    const hy = footY - 114;
    ctx.beginPath();
    ctx.arc(cx, hy, 14, 0, Math.PI * 2);
    ctx.fillStyle = metallicGrad(ctx, cx - 14, hy - 14, cx + 14, hy + 14, '#78716c', '#44403c', '#1c1917');
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Curved bull horns
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * 12, hy - 3);
      ctx.quadraticCurveTo(cx + dir * 26, hy - 10, cx + dir * 22, hy - 26);
      ctx.quadraticCurveTo(cx + dir * 16, hy - 12, cx + dir * 8, hy - 10);
      ctx.closePath();
      ctx.fillStyle = '#d6d3d1';
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(cx + 2, hy - 1, 4, 3);
    ctx.fillRect(cx + 8, hy - 1, 4, 3);
  } else if (archetype === 'archer') {
    // === CINDER ARCHER (Hooded Dark-Fantasy Cultist Ranger) ===
    // Quiver behind back
    ctx.beginPath();
    ctx.moveTo(cx - 18, footY - 94);
    ctx.lineTo(cx - 8, footY - 56);
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 8;
    ctx.stroke();
    // Layered dark crimson tattered cloak & boots
    ctx.beginPath();
    ctx.moveTo(cx - 18, footY - 82);
    ctx.lineTo(cx + 18, footY - 82);
    ctx.lineTo(cx + 24, footY - 12);
    ctx.lineTo(cx + 6, footY - 22);
    ctx.lineTo(cx - 8, footY - 10);
    ctx.lineTo(cx - 24, footY - 18);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx - 22, footY - 82, cx + 22, footY - 10, '#991b1b', '#5c1414', '#260808');
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Leather chest straps
    ctx.beginPath();
    ctx.moveTo(cx - 14, footY - 76);
    ctx.lineTo(cx + 14, footY - 50);
    ctx.moveTo(cx + 14, footY - 76);
    ctx.lineTo(cx - 14, footY - 50);
    ctx.strokeStyle = tierTrim;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // Deep pointed cowl + shadowed void face + glowing eyes
    const hy = footY - 94;
    ctx.beginPath();
    ctx.moveTo(cx - 16, hy + 12);
    ctx.quadraticCurveTo(cx - 18, hy - 14, cx - 2, hy - 22);
    ctx.quadraticCurveTo(cx + 16, hy - 14, cx + 15, hy + 12);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx - 16, hy - 22, cx + 14, hy + 12, '#b91c1c', '#7f1d1d', '#330a0a');
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx + 2, hy + 1, 9, 9.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#090a0f';
    ctx.fill();
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(cx + 2, hy - 1, 3, 2.5);
    ctx.fillRect(cx + 7, hy - 1, 3, 2.5);
    // Drawn composite recurve bow + burning arrow
    ctx.beginPath();
    ctx.moveTo(cx + 24, footY - 92);
    ctx.quadraticCurveTo(cx + 48, footY - 62, cx + 24, footY - 30);
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 14, footY - 61);
    ctx.lineTo(cx + 50, footY - 61);
    ctx.strokeStyle = tier === 'magic' ? '#60a5fa' : '#f87171';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else {
    // === ASHEN SHAMBLER (Hunched Undead Armored Revenant + Jagged Cleaver) ===
    // Ragged armored legs
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(cx + dir * 10 - 6, footY - 38, 12, 34, 3);
      ctx.fillStyle = '#242732';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
    // Hunched burial shroud & rusted iron chestplate
    ctx.beginPath();
    ctx.moveTo(cx - 22, footY - 76);
    ctx.quadraticCurveTo(cx - 6, footY - 88, cx + 22, footY - 74);
    ctx.lineTo(cx + 18, footY - 34);
    ctx.lineTo(cx - 18, footY - 32);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx - 22, footY - 84, cx + 20, footY - 32, '#5c6070', '#383b47', '#181a21');
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Weathered rib plates
    ctx.strokeStyle = '#9ca3af';
    ctx.lineWidth = 2.4;
    for (const ry of [footY - 66, footY - 56, footY - 46]) {
      ctx.beginPath();
      ctx.moveTo(cx - 10, ry);
      ctx.lineTo(cx + 12, ry + 2);
      ctx.stroke();
    }
    // Rusted pauldron on leading shoulder
    ctx.beginPath();
    ctx.ellipse(cx + 18, footY - 72, 11, 8, 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#4b5060';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = tierTrim;
    ctx.stroke();
    // Jagged rusted cleaver held forward
    ctx.beginPath();
    ctx.moveTo(cx + 22, footY - 56);
    ctx.lineTo(cx + 50, footY - 80);
    ctx.lineTo(cx + 52, footY - 64);
    ctx.lineTo(cx + 42, footY - 56);
    ctx.lineTo(cx + 24, footY - 50);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, cx + 24, footY - 80, cx + 52, footY - 52, '#cbd5e1', '#64748b', '#334155');
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Hunched skull-helm head + glowing crimson eyes
    const hy = footY - 86;
    ctx.beginPath();
    ctx.ellipse(cx + 6, hy, 11, 12, 0.15, 0, Math.PI * 2);
    ctx.fillStyle = metallicGrad(ctx, cx - 4, hy - 12, cx + 16, hy + 12, '#cbd5e1', '#94a3b8', '#475569');
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(cx + 7, hy - 2, 3.5, 3);
    ctx.fillRect(cx + 13, hy - 2, 3.5, 3);
  }

  const tex = Texture.from(canvas);
  enemyTexCache.set(key, tex);
  return tex;
}

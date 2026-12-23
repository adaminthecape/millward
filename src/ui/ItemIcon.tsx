import { getGearSpriteUrl } from '../assets/manifest';
import { resolveGearVisuals } from '../sim/items/materialTiers';
import type { EquipmentItem } from '../sim/types';

interface ItemIconProps {
  item: EquipmentItem;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * 2003-era RuneScape-inspired gear sprite renderer.
 * - Sprite fills use the item's Material Tier palette (flat 3-tone shading + chunky dark outlines)
 * - Rarity & +0..+9 enhancement are communicated separately by the slot frame & PoE hover tooltip.
 * - Supports drop-in PNG overrides via `GEAR_SPRITE_OVERRIDES` in `src/assets/manifest.ts`.
 */
export function ItemIcon({ item, size = 'md' }: ItemIconProps) {
  const { gearClass, materialTier, palette } = resolveGearVisuals(item);
  const overrideUrl = getGearSpriteUrl(gearClass, materialTier);
  const dim = size === 'lg' ? 46 : size === 'md' ? 38 : 34;

  if (overrideUrl) {
    return (
      <img
        src={overrideUrl}
        width={dim}
        height={dim}
        alt=""
        aria-hidden="true"
        className="item-svg-icon item-pixel-sprite"
      />
    );
  }

  const { light, mid, dark, trim } = palette;
  const ink = '#09090d';

  return (
    <svg
      width={dim}
      height={dim}
      viewBox="0 0 32 32"
      className="item-svg-icon osrs-gear-icon"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* ===================== HELMETS ===================== */}
      {gearClass === 'full_helm' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Classic 2003 bucket full helm with T-visor & crest */}
          <polygon points="9,6 16,4 23,6 25,13 24,26 16,29 8,26 7,13" fill={mid} />
          <polygon points="9,6 16,4 16,28 8,26 7,13" fill={light} stroke="none" />
          <polygon points="16,4 23,6 25,13 24,26 16,28" fill={dark} stroke="none" />
          <polygon points="9,6 16,4 23,6 25,13 24,26 16,29 8,26 7,13" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Top crest ridge */}
          <rect x="15" y="4" width="2" height="10" fill={trim} stroke={ink} strokeWidth="0.9" />
          {/* Iconic T-shaped visor slit */}
          <polygon points="10,14 22,14 22,17 17.5,17 17.5,25 14.5,25 14.5,17 10,17" fill="#07080c" stroke="none" />
          {/* Rim highlight */}
          <line x1="9" y1="25" x2="14" y2="27" stroke={trim} strokeWidth="1.1" />
        </g>
      )}

      {gearClass === 'med_helm' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Classic dome med helm with nose guard & cheek flares */}
          <polygon points="7,17 9,9 16,6 23,9 25,17 24,24 20,23 19,17 13,17 12,23 8,24" fill={mid} />
          <polygon points="7,17 9,9 16,6 16,17 12,23 8,24" fill={light} stroke="none" />
          <polygon points="16,6 23,9 25,17 24,24 20,23 19,17 16,17" fill={dark} stroke="none" />
          <polygon points="7,17 9,9 16,6 23,9 25,17 24,24 20,23 19,17 13,17 12,23 8,24" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Brow band & nose guard */}
          <rect x="8" y="14" width="16" height="2.5" fill={trim} stroke={ink} strokeWidth="0.9" />
          <rect x="14.7" y="15" width="2.6" height="7" fill={mid} stroke={ink} strokeWidth="0.9" />
        </g>
      )}

      {gearClass === 'coif' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Fitted archer leather coif */}
          <polygon points="8,12 12,6 20,6 24,12 25,24 20,27 19,19 13,19 12,27 7,24" fill={mid} />
          <polygon points="8,12 12,6 16,6 16,19 13,19 12,27 7,24" fill={light} stroke="none" />
          <polygon points="16,6 20,6 24,12 25,24 20,27 19,19 16,19" fill={dark} stroke="none" />
          <polygon points="8,12 12,6 20,6 24,12 25,24 20,27 19,19 13,19 12,27 7,24" fill="none" stroke={ink} strokeWidth="1.3" />
          <rect x="10" y="12" width="12" height="2.2" fill={trim} stroke={ink} strokeWidth="0.8" />
        </g>
      )}

      {gearClass === 'cowl' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Classic 2003 pointed wizard hat / cowl */}
          <polygon points="16,4 23,19 9,19" fill={mid} />
          <polygon points="16,4 16,19 9,19" fill={light} stroke="none" />
          <polygon points="16,4 23,19 16,19" fill={dark} stroke="none" />
          <polygon points="16,4 23,19 9,19" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Hat band */}
          <rect x="10" y="17" width="12" height="3" fill={trim} stroke={ink} strokeWidth="1" />
          {/* Wide brim */}
          <polygon points="4,22 10,19 22,19 28,22 24,25 8,25" fill={mid} />
          <polygon points="4,22 10,19 16,19 16,25 8,25" fill={light} stroke="none" />
          <polygon points="4,22 10,19 22,19 28,22 24,25 8,25" fill="none" stroke={ink} strokeWidth="1.3" />
        </g>
      )}

      {gearClass === 'crown' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          <polygon points="5,24 6,10 11,16 16,7 21,16 26,10 27,24" fill={mid} />
          <polygon points="5,24 6,10 11,16 16,7 16,24" fill={light} stroke="none" />
          <polygon points="5,24 6,10 11,16 16,7 21,16 26,10 27,24" fill="none" stroke={ink} strokeWidth="1.3" />
          <rect x="5" y="21" width="22" height="4" fill={trim} stroke={ink} strokeWidth="1.1" />
          <rect x="14.5" y="15" width="3" height="3" fill="#fde047" stroke={ink} strokeWidth="0.9" />
        </g>
      )}

      {/* ===================== BODY ARMOR ===================== */}
      {gearClass === 'platebody' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Iconic broad-shouldered 2003 platebody */}
          <polygon points="7,6 12,8 20,8 25,6 29,12 25,16 23,14 23,27 16,29 9,27 9,14 7,16 3,12" fill={mid} />
          <polygon points="7,6 12,8 16,8 16,28 9,27 9,14 7,16 3,12" fill={light} stroke="none" />
          <polygon points="16,8 20,8 25,6 29,12 25,16 23,14 23,27 16,28" fill={dark} stroke="none" />
          <polygon points="7,6 12,8 20,8 25,6 29,12 25,16 23,14 23,27 16,29 9,27 9,14 7,16 3,12" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Chestplate bevel & waist belt */}
          <line x1="16" y1="9" x2="16" y2="23" stroke={ink} strokeWidth="1.1" />
          <rect x="9" y="22" width="14" height="3" fill={trim} stroke={ink} strokeWidth="1" />
          <rect x="14.5" y="21.5" width="3" height="4" fill="#d4a64a" stroke={ink} strokeWidth="0.9" />
        </g>
      )}

      {gearClass === 'chainbody' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Classic OSRS chainbody hauberk */}
          <polygon points="8,7 13,9 19,9 24,7 28,13 24,17 22,15 22,27 10,27 10,15 8,17 4,13" fill={mid} />
          <polygon points="8,7 13,9 16,9 16,27 10,27 10,15 8,17 4,13" fill={light} stroke="none" />
          <polygon points="16,9 19,9 24,7 28,13 24,17 22,15 22,27 16,27" fill={dark} stroke="none" />
          {/* Chainmail staggered link dots */}
          <g fill={trim} stroke="none" opacity="0.7">
            <rect x="11" y="11" width="2" height="1.5" />
            <rect x="15" y="11" width="2" height="1.5" />
            <rect x="19" y="11" width="2" height="1.5" />
            <rect x="13" y="14" width="2" height="1.5" />
            <rect x="17" y="14" width="2" height="1.5" />
            <rect x="11" y="17" width="2" height="1.5" />
            <rect x="15" y="17" width="2" height="1.5" />
            <rect x="19" y="17" width="2" height="1.5" />
            <rect x="13" y="20" width="2" height="1.5" />
            <rect x="17" y="20" width="2" height="1.5" />
            <rect x="11" y="23" width="2" height="1.5" />
            <rect x="15" y="23" width="2" height="1.5" />
            <rect x="19" y="23" width="2" height="1.5" />
          </g>
          <polygon points="8,7 13,9 19,9 24,7 28,13 24,17 22,15 22,27 10,27 10,15 8,17 4,13" fill="none" stroke={ink} strokeWidth="1.3" />
        </g>
      )}

      {gearClass === 'jerkin' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Fitted ranged hide body with studs/scales */}
          <polygon points="8,6 13,9 19,9 24,6 27,13 23,16 22,27 10,27 9,16 5,13" fill={mid} />
          <polygon points="8,6 13,9 16,9 16,27 10,27 9,16 5,13" fill={light} stroke="none" />
          <polygon points="16,9 19,9 24,6 27,13 23,16 22,27 16,27" fill={dark} stroke="none" />
          <polygon points="8,6 13,9 19,9 24,6 27,13 23,16 22,27 10,27 9,16 5,13" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Front lacing / scale studs */}
          <line x1="16" y1="9" x2="16" y2="24" stroke={ink} strokeWidth="1.2" />
          <rect x="13" y="12" width="6" height="1.5" fill={trim} stroke="none" />
          <rect x="13" y="16" width="6" height="1.5" fill={trim} stroke="none" />
          <rect x="13" y="20" width="6" height="1.5" fill={trim} stroke="none" />
          <rect x="10" y="23.5" width="12" height="2.5" fill={trim} stroke={ink} strokeWidth="0.9" />
        </g>
      )}

      {gearClass === 'robe_top' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Flared wizard robe top with V-collar & sash */}
          <polygon points="9,6 14,9 18,9 23,6 29,16 25,19 22,15 24,28 8,28 10,15 7,19 3,16" fill={mid} />
          <polygon points="9,6 14,9 16,9 16,28 8,28 10,15 7,19 3,16" fill={light} stroke="none" />
          <polygon points="16,9 18,9 23,6 29,16 25,19 22,15 24,28 16,28" fill={dark} stroke="none" />
          <polygon points="9,6 14,9 18,9 23,6 29,16 25,19 22,15 24,28 8,28 10,15 7,19 3,16" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Center trim & belt */}
          <rect x="14.5" y="9" width="3" height="19" fill={trim} stroke={ink} strokeWidth="0.9" />
          <rect x="9" y="21" width="14" height="2.8" fill={trim} stroke={ink} strokeWidth="0.9" />
        </g>
      )}

      {/* ===================== LEGS ===================== */}
      {gearClass === 'platelegs' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          <polygon points="8,5 24,5 26,28 18,28 16,15 14,28 6,28" fill={mid} />
          <polygon points="8,5 16,5 16,15 14,28 6,28" fill={light} stroke="none" />
          <polygon points="16,5 24,5 26,28 18,28 16,15" fill={dark} stroke="none" />
          <polygon points="8,5 24,5 26,28 18,28 16,15 14,28 6,28" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Waistband & knee plates */}
          <rect x="8" y="5" width="16" height="3.5" fill={trim} stroke={ink} strokeWidth="1" />
          <rect x="8" y="16" width="5" height="3" fill={trim} stroke={ink} strokeWidth="0.9" />
          <rect x="19" y="16" width="5" height="3" fill={trim} stroke={ink} strokeWidth="0.9" />
        </g>
      )}

      {gearClass === 'chaps' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          <polygon points="7,6 25,6 26,27 19,27 16,14 13,27 6,27" fill={mid} />
          <polygon points="7,6 16,6 16,14 13,27 6,27" fill={light} stroke="none" />
          <polygon points="16,6 25,6 26,27 19,27 16,14" fill={dark} stroke="none" />
          <polygon points="7,6 25,6 26,27 19,27 16,14 13,27 6,27" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Ranger belt & buckle */}
          <rect x="7" y="6" width="18" height="4" fill={dark} stroke={ink} strokeWidth="1" />
          <rect x="14" y="6" width="4" height="4" fill={trim} stroke={ink} strokeWidth="0.9" />
          {/* Side scale/rivet strips */}
          <rect x="7.5" y="14" width="2" height="9" fill={trim} stroke="none" />
          <rect x="22.5" y="14" width="2" height="9" fill={trim} stroke="none" />
        </g>
      )}

      {gearClass === 'robe_bottoms' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          <polygon points="10,6 22,6 27,28 5,28" fill={mid} />
          <polygon points="10,6 16,6 16,28 5,28" fill={light} stroke="none" />
          <polygon points="16,6 22,6 27,28 16,28" fill={dark} stroke="none" />
          <polygon points="10,6 22,6 27,28 5,28" fill="none" stroke={ink} strokeWidth="1.3" />
          <rect x="10" y="6" width="12" height="3" fill={trim} stroke={ink} strokeWidth="0.9" />
          <polygon points="6,24 26,24 27,28 5,28" fill={trim} stroke={ink} strokeWidth="1" />
        </g>
      )}

      {/* ===================== GLOVES ===================== */}
      {gearClass === 'gauntlets' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          <polygon points="8,16 7,9 11,8 12,13 14,6 18,6 18,13 20,7 24,8 23,15 26,15 26,20 22,27 10,27" fill={mid} />
          <polygon points="8,16 7,9 11,8 12,13 14,6 16,6 16,27 10,27" fill={light} stroke="none" />
          <polygon points="8,16 7,9 11,8 12,13 14,6 18,6 18,13 20,7 24,8 23,15 26,15 26,20 22,27 10,27" fill="none" stroke={ink} strokeWidth="1.3" />
          <rect x="10" y="22" width="12" height="4" fill={trim} stroke={ink} strokeWidth="1" />
        </g>
      )}

      {gearClass === 'vambraces' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Pair of sleek ranged vambraces */}
          <polygon points="6,10 14,8 15,24 7,26" fill={light} />
          <polygon points="17,8 25,10 24,26 16,24" fill={mid} />
          <rect x="6.5" y="14" width="8" height="2" fill={trim} stroke={ink} strokeWidth="0.8" />
          <rect x="16.5" y="14" width="8" height="2" fill={trim} stroke={ink} strokeWidth="0.8" />
          <rect x="7" y="20" width="7.5" height="2" fill={trim} stroke={ink} strokeWidth="0.8" />
          <rect x="16.5" y="20" width="7.5" height="2" fill={trim} stroke={ink} strokeWidth="0.8" />
        </g>
      )}

      {gearClass === 'wraps' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          <polygon points="8,10 15,10 15,25 8,25" fill={light} />
          <polygon points="17,10 24,10 24,25 17,25" fill={mid} />
          <line x1="8" y1="14" x2="15" y2="16" stroke={trim} strokeWidth="1.6" />
          <line x1="8" y1="19" x2="15" y2="21" stroke={trim} strokeWidth="1.6" />
          <line x1="17" y1="16" x2="24" y2="14" stroke={trim} strokeWidth="1.6" />
          <line x1="17" y1="21" x2="24" y2="19" stroke={trim} strokeWidth="1.6" />
        </g>
      )}

      {/* ===================== BOOTS ===================== */}
      {gearClass === 'sabatons' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          <polygon points="9,6 19,6 19,19 27,22 27,27 7,27 9,19" fill={mid} />
          <polygon points="9,6 15,6 15,27 7,27 9,19" fill={light} stroke="none" />
          <polygon points="9,6 19,6 19,19 27,22 27,27 7,27 9,19" fill="none" stroke={ink} strokeWidth="1.3" />
          <rect x="9" y="6" width="10" height="3.5" fill={trim} stroke={ink} strokeWidth="1" />
          <line x1="7" y1="24.5" x2="27" y2="24.5" stroke={trim} strokeWidth="1.2" />
        </g>
      )}

      {gearClass === 'treads' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          <polygon points="8,8 18,8 19,19 27,22 26,27 7,27 8,19" fill={mid} />
          <polygon points="8,8 14,8 14,27 7,27 8,19" fill={light} stroke="none" />
          <polygon points="8,8 18,8 19,19 27,22 26,27 7,27 8,19" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Folded leather cuff */}
          <polygon points="7,7 19,7 20,12 7,12" fill={trim} stroke={ink} strokeWidth="1" />
        </g>
      )}

      {gearClass === 'slippers' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Pointed upturned 2003 wizard boots */}
          <polygon points="9,10 18,10 18,20 25,21 29,18 27,26 7,26 9,20" fill={mid} />
          <polygon points="9,10 14,10 14,26 7,26 9,20" fill={light} stroke="none" />
          <polygon points="9,10 18,10 18,20 25,21 29,18 27,26 7,26 9,20" fill="none" stroke={ink} strokeWidth="1.3" />
          <rect x="9" y="10" width="9" height="3" fill={trim} stroke={ink} strokeWidth="0.9" />
        </g>
      )}

      {/* ===================== WEAPONS (LEFT HAND) ===================== */}
      {gearClass === 'scimitar' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Iconic 2003 curved OSRS Scimitar! */}
          <polygon points="24,4 28,7 26,14 20,21 15,23 13,20 19,15 23,9" fill={mid} />
          <polygon points="24,4 26,6 22,12 16,18 13,20 19,15 23,9" fill={light} stroke="none" />
          <polygon points="24,4 28,7 26,14 20,21 15,23 13,20 19,15 23,9" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Knuckle guard & crossguard */}
          <polygon points="9,18 17,25 15,27 7,20" fill={trim} stroke={ink} strokeWidth="1.1" />
          {/* Hilt & pommel */}
          <line x1="11" y1="22" x2="6" y2="27" stroke="#5c381c" strokeWidth="3.2" strokeLinecap="square" />
          <rect x="4" y="26" width="3.5" height="3.5" fill={trim} stroke={ink} strokeWidth="1" />
        </g>
      )}

      {gearClass === 'longsword' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Straight double-edged classic longsword */}
          <polygon points="27,4 28,6 15,21 11,17 25,4" fill={mid} />
          <polygon points="27,4 13,19 11,17 25,4" fill={light} stroke="none" />
          <polygon points="27,4 28,6 15,21 11,17 25,4" fill="none" stroke={ink} strokeWidth="1.3" />
          <polygon points="8,15 17,24 15,26 6,17" fill={trim} stroke={ink} strokeWidth="1.1" />
          <line x1="10" y1="21" x2="5" y2="26" stroke="#5c381c" strokeWidth="3" strokeLinecap="square" />
          <rect x="3.5" y="25.5" width="3.5" height="3.5" fill={trim} stroke={ink} strokeWidth="1" />
        </g>
      )}

      {gearClass === 'battleaxe' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Wooden haft */}
          <line x1="6" y1="27" x2="25" y2="7" stroke="#6b4423" strokeWidth="3.2" strokeLinecap="square" />
          {/* Double-bladed axe head */}
          <polygon points="15,6 24,5 21,13 13,12" fill={light} />
          <polygon points="20,11 28,15 25,23 18,17" fill={dark} />
          <polygon points="15,6 24,5 21,13 13,12" fill="none" stroke={ink} strokeWidth="1.2" />
          <polygon points="20,11 28,15 25,23 18,17" fill="none" stroke={ink} strokeWidth="1.2" />
          <rect x="18" y="10" width="4" height="4" fill={trim} stroke={ink} strokeWidth="1" />
        </g>
      )}

      {gearClass === 'shortbow' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Classic curved OSRS shortbow */}
          <line x1="11" y1="5" x2="11" y2="27" stroke="#cbd5e1" strokeWidth="1.1" />
          <path d="M11 5 Q25 16 11 27" fill="none" stroke={ink} strokeWidth="5" strokeLinecap="square" />
          <path d="M11 5 Q25 16 11 27" fill="none" stroke={mid} strokeWidth="3" strokeLinecap="square" />
          <path d="M11 6 Q23 16 11 26" fill="none" stroke={light} strokeWidth="1.1" />
          {/* Center grip wrap */}
          <rect x="16.5" y="14" width="3.5" height="4" fill={trim} stroke={ink} strokeWidth="0.9" />
        </g>
      )}

      {gearClass === 'longbow' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Tall stately longbow with knocked arrow */}
          <line x1="10" y1="3" x2="10" y2="29" stroke="#cbd5e1" strokeWidth="1.1" />
          <path d="M10 3 Q26 16 10 29" fill="none" stroke={ink} strokeWidth="5.2" strokeLinecap="square" />
          <path d="M10 3 Q26 16 10 29" fill="none" stroke={mid} strokeWidth="3.2" strokeLinecap="square" />
          <path d="M10 4 Q24 16 10 28" fill="none" stroke={light} strokeWidth="1.1" />
          {/* Knocked arrow */}
          <line x1="6" y1="16" x2="26" y2="16" stroke={trim} strokeWidth="1.8" />
          <polygon points="29,16 24,13 24,19" fill={light} stroke={ink} strokeWidth="1" />
        </g>
      )}

      {gearClass === 'battlestaff' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Tall wooden staff */}
          <line x1="7" y1="28" x2="22" y2="11" stroke={ink} strokeWidth="4.6" strokeLinecap="square" />
          <line x1="7" y1="28" x2="22" y2="11" stroke={mid} strokeWidth="2.6" strokeLinecap="square" />
          {/* Pronged top & glowing orb */}
          <polygon points="18,12 22,5 27,8 23,14" fill={dark} stroke={ink} strokeWidth="1.1" />
          <rect x="20" y="6" width="6" height="6" fill={trim} stroke={ink} strokeWidth="1.1" />
          <rect x="21" y="7" width="2.2" height="2.2" fill="#ffffff" stroke="none" />
        </g>
      )}

      {/* ===================== OFFHAND (RIGHT HAND) ===================== */}
      {gearClass === 'kite_shield' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Iconic OSRS Kite Shield */}
          <polygon points="6,5 26,5 25,18 16,28 7,18" fill={mid} />
          <polygon points="6,5 16,5 16,27 7,18" fill={light} stroke="none" />
          <polygon points="16,5 26,5 25,18 16,27" fill={dark} stroke="none" />
          <polygon points="6,5 26,5 25,18 16,28 7,18" fill="none" stroke={ink} strokeWidth="1.4" />
          {/* Inner trim & center boss */}
          <polygon points="9,8 23,8 22,17 16,24 10,17" fill="none" stroke={trim} strokeWidth="1.4" />
          <rect x="14.5" y="13" width="3" height="3" fill={trim} stroke={ink} strokeWidth="0.9" />
        </g>
      )}

      {gearClass === 'sq_shield' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Classic OSRS Square (Sq) Shield */}
          <polygon points="6,6 26,6 26,22 16,27 6,22" fill={mid} />
          <polygon points="6,6 16,6 16,26 6,22" fill={light} stroke="none" />
          <polygon points="16,6 26,6 26,22 16,26" fill={dark} stroke="none" />
          <polygon points="6,6 26,6 26,22 16,27 6,22" fill="none" stroke={ink} strokeWidth="1.4" />
          {/* Cross band */}
          <line x1="16" y1="7" x2="16" y2="26" stroke={trim} strokeWidth="2.2" />
          <line x1="7" y1="15" x2="25" y2="15" stroke={trim} strokeWidth="2.2" />
        </g>
      )}

      {gearClass === 'quiver' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Arrow fletchings poking out the top */}
          <line x1="17" y1="12" x2="22" y2="5" stroke="#e2e8f0" strokeWidth="1.8" />
          <line x1="20" y1="13" x2="26" y2="7" stroke={trim} strokeWidth="1.8" />
          <line x1="14" y1="11" x2="17" y2="4" stroke={trim} strokeWidth="1.8" />
          {/* Angled hide quiver body */}
          <polygon points="14,10 23,14 15,28 8,24" fill={mid} />
          <polygon points="14,10 18.5,12 11.5,26 8,24" fill={light} stroke="none" />
          <polygon points="14,10 23,14 15,28 8,24" fill="none" stroke={ink} strokeWidth="1.3" />
          <line x1="11" y1="17" x2="19" y2="21" stroke={trim} strokeWidth="2.2" />
        </g>
      )}

      {gearClass === 'spellbook' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Arcane bound grimoire */}
          <polygon points="7,6 23,4 25,25 9,27" fill={mid} />
          <polygon points="7,6 11,5.5 13,26.5 9,27" fill={dark} stroke="none" />
          <polygon points="11,5.5 23,4 25,25 13,26.5" fill={light} stroke="none" />
          <polygon points="7,6 23,4 25,25 9,27" fill="none" stroke={ink} strokeWidth="1.3" />
          {/* Pages edge */}
          <line x1="10" y1="26" x2="24" y2="24" stroke="#f8fafc" strokeWidth="2" />
          {/* Cover sigil */}
          <polygon points="17,10 21,15 17,20 13,15" fill={trim} stroke={ink} strokeWidth="1" />
        </g>
      )}

      {/* ===================== JEWELRY ===================== */}
      {gearClass === 'signet' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Gold/silver band */}
          <circle cx="16" cy="18" r="7.5" fill="none" stroke={ink} strokeWidth="5.2" />
          <circle cx="16" cy="18" r="7.5" fill="none" stroke={trim} strokeWidth="2.8" />
          {/* Faceted gemstone */}
          <polygon points="16,5 21,10 16,15 11,10" fill={mid} />
          <polygon points="16,5 16,15 11,10" fill={light} stroke="none" />
          <polygon points="16,5 21,10 16,15 11,10" fill="none" stroke={ink} strokeWidth="1.2" />
        </g>
      )}

      {gearClass === 'amulet' && (
        <g stroke={ink} strokeWidth="1.2" strokeLinejoin="miter">
          {/* Classic OSRS amulet string */}
          <polyline points="8,5 12,15 16,17 20,15 24,5" fill="none" stroke="#9ca3af" strokeWidth="1.8" />
          {/* Setting & faceted pendant */}
          <polygon points="16,13 23,20 16,28 9,20" fill={trim} stroke={ink} strokeWidth="1.3" />
          <polygon points="16,15.5 20.5,20 16,25.5 11.5,20" fill={mid} stroke={ink} strokeWidth="0.9" />
          <polygon points="16,15.5 16,25.5 11.5,20" fill={light} stroke="none" />
        </g>
      )}
    </svg>
  );
}

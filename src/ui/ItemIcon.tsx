import type { EquipmentItem } from '../sim/types';

interface ItemIconProps {
  item: EquipmentItem;
  size?: 'sm' | 'md' | 'lg';
}

function getRarityAccent(rarity: EquipmentItem['rarity']): { primary: string; rim: string } {
  switch (rarity) {
    case 'unique':
      return { primary: '#fb923c', rim: '#fed7aa' };
    case 'rare':
      return { primary: '#eab308', rim: '#fef08a' };
    case 'magic':
      return { primary: '#60a5fa', rim: '#bfdbfe' };
    default:
      return { primary: '#94a3b8', rim: '#e2e8f0' };
  }
}

/**
 * Crisp dark-fantasy SVG equipment icons replacing bright OS emojis.
 * Scales cleanly to any inventory or weapon slot with metallic fills and rarity highlights.
 */
export function ItemIcon({ item, size = 'md' }: ItemIconProps) {
  const { primary, rim } = getRarityAccent(item.rarity);
  const bt = item.baseType.toLowerCase();
  const isBow = bt.includes('bow') || item.iconGlyph === '🏹';
  const isStaff = bt.includes('staff') || bt.includes('wand') || item.iconGlyph === '🪄';
  const isFocus = bt.includes('focus') || item.iconGlyph === '🔮';
  const isDagger = bt.includes('dagger') || item.iconGlyph === '🗡';
  const isShield = bt.includes('shield') || item.iconGlyph === '🛡';
  const isCrown = item.name.includes('Crown') || item.iconGlyph === '👑';

  const dim = size === 'lg' ? 54 : size === 'md' ? 38 : 34;

  return (
    <svg
      width={dim}
      height={dim}
      viewBox="0 0 48 48"
      className="item-svg-icon"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`steel-${item.id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="48%" stopColor="#64748b" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>
        <linearGradient id={`armor-${item.id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#78716c" />
          <stop offset="50%" stopColor="#3f3a36" />
          <stop offset="100%" stopColor="#1c1917" />
        </linearGradient>
      </defs>

      {isBow ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M16 7 Q38 24 16 41" fill="none" stroke={primary} strokeWidth="4.2" strokeLinecap="round" />
          <path d="M16 7 Q38 24 16 41" fill="none" stroke="#0b0c10" strokeWidth="1.2" />
          <line x1="16" y1="7" x2="16" y2="41" stroke="#cbd5e1" strokeWidth="1.4" />
          <line x1="10" y1="24" x2="40" y2="24" stroke={rim} strokeWidth="2.4" />
          <polygon points="42,24 35,20 35,28" fill={primary} />
        </g>
      ) : isStaff ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <line x1="13" y1="42" x2="31" y2="14" stroke="#78350f" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M26 16 Q30 7 37 11 Q39 18 31 19 Z" fill="none" stroke={primary} strokeWidth="2.2" />
          <circle cx="33" cy="13" r="5.5" fill={primary} />
          <circle cx="31.5" cy="11.5" r="2" fill="#ffffff" stroke="none" />
        </g>
      ) : isFocus ? (
        <g stroke="#0b0c10" strokeWidth="1.8">
          <ellipse cx="24" cy="24" rx="16" ry="7" fill="none" stroke={primary} strokeWidth="2" transform="rotate(-25 24 24)" />
          <circle cx="24" cy="24" r="10.5" fill={primary} />
          <circle cx="20.5" cy="20.5" r="3.5" fill="#ffffff" opacity="0.8" stroke="none" />
        </g>
      ) : isShield ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M11 9 L37 9 L36 27 Q24 41 24 41 Q24 41 12 27 Z" fill={`url(#armor-${item.id})`} stroke={primary} strokeWidth="2.6" />
          <path d="M24 12 L24 36" stroke={primary} strokeWidth="2" />
          <circle cx="24" cy="22" r="4" fill={rim} />
        </g>
      ) : isDagger ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <polygon points="37,10 21,29 19,27 33,10" fill={`url(#steel-${item.id})`} />
          <line x1="15" y1="25" x2="25" y2="33" stroke={primary} strokeWidth="3.5" strokeLinecap="round" />
          <line x1="18" y1="30" x2="12" y2="37" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      ) : item.isWeapon ? (
        /* Broadsword / Blade */
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <polygon points="39,7 22,31 17,26 35,7" fill={`url(#steel-${item.id})`} />
          <line x1="36" y1="10" x2="21" y2="27" stroke={rim} strokeWidth="1.4" />
          <line x1="13" y1="24" x2="26" y2="35" stroke={primary} strokeWidth="4" strokeLinecap="round" />
          <line x1="18" y1="31" x2="10" y2="40" stroke="#78350f" strokeWidth="3.8" strokeLinecap="round" />
          <circle cx="9.5" cy="40.5" r="2.5" fill={primary} />
        </g>
      ) : item.slot === 'helmet' && isCrown ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <polygon points="8,35 10,16 18,24 24,11 30,24 38,16 40,35" fill={primary} />
          <rect x="8" y="33" width="32" height="5" rx="1.5" fill={rim} />
          <circle cx="24" cy="25" r="2.8" fill="#ffffff" stroke="none" />
        </g>
      ) : item.slot === 'helmet' ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M11 26 C11 13 17 8 24 8 C31 8 37 13 37 26 L35 37 L24 41 L13 37 Z" fill={`url(#steel-${item.id})`} />
          <path d="M15 24 L33 24 L31 28 L17 28 Z" fill="#090b10" />
          <path d="M24 8 L24 24" stroke={primary} strokeWidth="2.4" />
          <path d="M13 36 L24 40 L35 36" fill="none" stroke={primary} strokeWidth="2" />
        </g>
      ) : item.slot === 'body' ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M12 10 L18 13 L30 13 L36 10 L41 19 L35 23 L33 40 L24 42 L15 40 L13 23 L7 19 Z" fill={`url(#armor-${item.id})`} />
          <path d="M24 14 L24 38" stroke={primary} strokeWidth="2.2" />
          <rect x="15" y="31" width="18" height="4" fill={primary} />
        </g>
      ) : item.slot === 'pants' ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M13 9 L35 9 L37 40 L27 40 L24 22 L21 40 L11 40 Z" fill={`url(#armor-${item.id})`} />
          <rect x="13" y="9" width="22" height="5" fill={primary} />
        </g>
      ) : item.slot === 'gloves' ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M14 26 L12 15 L17 14 L19 21 L21 11 L26 11 L26 21 L29 12 L34 13 L32 23 L36 22 L37 27 L32 39 L15 39 Z" fill={`url(#armor-${item.id})`} />
          <rect x="15" y="33" width="17" height="5" fill={primary} />
        </g>
      ) : item.slot === 'boots' ? (
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M14 9 L28 9 L28 28 L39 32 L39 39 L12 39 L14 28 Z" fill={`url(#armor-${item.id})`} />
          <rect x="14" y="10" width="14" height="5" fill={primary} />
          <line x1="12" y1="36" x2="39" y2="36" stroke={primary} strokeWidth="2" />
        </g>
      ) : item.slot === 'ring' ? (
        <g stroke="#0b0c10" strokeWidth="1.8">
          <circle cx="24" cy="27" r="11" fill="none" stroke={primary} strokeWidth="4.5" />
          <polygon points="24,10 30,16 24,22 18,16" fill={rim} />
        </g>
      ) : (
        /* Amulet */
        <g stroke="#0b0c10" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M13 9 Q24 28 35 9" fill="none" stroke="#a8a29e" strokeWidth="2.2" />
          <polygon points="24,21 33,31 24,41 15,31" fill={primary} />
          <polygon points="24,25 29,31 24,37 19,31" fill={rim} stroke="none" />
        </g>
      )}
    </svg>
  );
}

interface SkillIconProps {
  skillId: string;
  color: string;
  size?: number;
}

/**
 * Crisp bespoke 32x32 SVG icons for every class skill so each slot is
 * immediately recognizable at a glance in the compact action bar.
 */
export function SkillIcon({ skillId, color, size = 30 }: SkillIconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 32 32',
    fill: 'none',
    'aria-hidden': true,
  } as const;

  switch (skillId) {
    // ===== RANGER =====
    case 'quick-shot':
      return (
        <svg {...common}>
          <path d="M5 27L25 7" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M17 6L26 6L26 15" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 23L9 23L9 28" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
          <path d="M5 17L12 10" stroke={color} strokeWidth="1.3" strokeLinecap="round" opacity="0.45" />
          <path d="M15 27L22 20" stroke={color} strokeWidth="1.3" strokeLinecap="round" opacity="0.45" />
        </svg>
      );

    case 'volley':
      return (
        <svg {...common}>
          {/* Three fanned arrows */}
          <path d="M7 25L15 7" stroke={color} strokeWidth="2" strokeLinecap="round" />
          <path d="M11 9L15.3 6.5L16.8 11.2" stroke="#f8fafc" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7 25L23 9" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M18.5 8.5L23.5 8.5L23.5 13.5" stroke="#f8fafc" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7 25L26 18" stroke={color} strokeWidth="2" strokeLinecap="round" />
          <path d="M21.5 15.8L26.5 17.8L23.6 22.2" stroke="#f8fafc" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'piercing-snipe':
      return (
        <svg {...common}>
          {/* Target ring being pierced */}
          <circle cx="18" cy="14" r="7.5" stroke={color} strokeWidth="1.6" strokeDasharray="3 2" opacity="0.7" />
          <path d="M3 29L27 5" stroke="#f8fafc" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M20 4L28 4L28 12" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 11L15 14M18 17L21 20" stroke="#fef08a" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 'tumble':
      return (
        <svg {...common}>
          <path
            d="M23 11A8 8 0 1 0 23 21"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M19 8L24 11.5L19.5 15"
            stroke="#f8fafc"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M5 24H14M7 27H17" stroke={color} strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
        </svg>
      );

    // ===== WARRIOR =====
    case 'cleave':
      return (
        <svg {...common}>
          {/* Sweeping crescent slash */}
          <path
            d="M7 24C10 12 18 7 27 8C22 14 19 20 19 26"
            stroke={color}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9 21C13 13 19 9.5 26 9.5"
            stroke="#fef3c7"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path d="M5 27L12 20" stroke="#cbd5e1" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );

    case 'ground-slam':
      return (
        <svg {...common}>
          {/* Hammer head & shockwave cracks */}
          <rect x="11" y="5" width="10" height="7" rx="1.5" fill={color} stroke="#fef3c7" strokeWidth="1.4" />
          <path d="M16 12V20" stroke="#e2e8f0" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="16" cy="23" rx="11" ry="4" stroke={color} strokeWidth="1.8" opacity="0.85" />
          <path d="M6 25L11 22M26 25L21 22M16 28V24" stroke="#fef08a" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 'throwing-axe':
      return (
        <svg {...common}>
          {/* Double-bit axe + spin trail */}
          <path d="M8 25L22 11" stroke="#e2e8f0" strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M15 8C19 6 24 8 26 12C22 13 18 12 15 8Z"
            fill={color}
            stroke="#fef3c7"
            strokeWidth="1.4"
          />
          <path
            d="M24 17C26 21 24 26 20 28C19 24 20 20 24 17Z"
            fill={color}
            stroke="#fef3c7"
            strokeWidth="1.4"
          />
          <path d="M7 14A11 11 0 0 1 18 5" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeDasharray="3 2" opacity="0.75" />
        </svg>
      );

    case 'leap-slam':
      return (
        <svg {...common}>
          <path
            d="M5 23C8 9 20 7 25 18"
            stroke={color}
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeDasharray="3 2"
          />
          <path d="M21 15L25.5 19L27 13" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <ellipse cx="23" cy="24" rx="6.5" ry="2.8" stroke={color} strokeWidth="1.8" />
          <path d="M18 27L21 24M28 27L25 24" stroke="#fef08a" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    // ===== MAGE =====
    case 'firebolt':
      return (
        <svg {...common}>
          <path
            d="M23 7C20 11 15 11 12 15C9 19 11 25 16 26C21 27 25 22 25 17C25 13 24 10 23 7Z"
            fill={color}
            fillOpacity="0.3"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="16.5" cy="19.5" r="4" fill="#fef08a" />
          <path d="M6 26L12 20" stroke="#fb923c" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    case 'frost-nova':
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="11" stroke={color} strokeWidth="1.6" strokeDasharray="4 2.5" opacity="0.8" />
          <path d="M16 6V26M6 16H26M9 9L23 23M23 9L9 23" stroke="#e0f2fe" strokeWidth="2" strokeLinecap="round" />
          <circle cx="16" cy="16" r="3" fill={color} />
        </svg>
      );

    case 'meteor':
      return (
        <svg {...common}>
          {/* Trailing meteor */}
          <path d="M12 6L22 16M18 5L25 12" stroke="#fb923c" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
          <circle cx="14" cy="18" r="6" fill={color} fillOpacity="0.35" stroke="#fef08a" strokeWidth="2" />
          <ellipse cx="14" cy="26" rx="10" ry="3" stroke={color} strokeWidth="1.6" opacity="0.85" />
        </svg>
      );

    case 'blink':
      return (
        <svg {...common}>
          {/* 4-point arcane star + warp rings */}
          <path
            d="M16 5L18.8 13.2L27 16L18.8 18.8L16 27L13.2 18.8L5 16L13.2 13.2L16 5Z"
            fill={color}
            fillOpacity="0.28"
            stroke="#e0f2fe"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="16" r="2.2" fill="#ffffff" />
          <path d="M7 8L10 11M22 21L25 24" stroke={color} strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
        </svg>
      );

    default:
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="9" stroke={color} strokeWidth="2.2" />
          <circle cx="16" cy="16" r="3" fill="#f8fafc" />
        </svg>
      );
  }
}

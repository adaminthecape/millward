/**
 * Hidden Difficulty & Waystone Tier Balance Tuning.
 *
 * These values are intentionally hidden from the UI and unchangeable by players.
 * Adjust them directly here to tune overall monster toughness and per-tier
 * Waystone progression without making enemy damage untankable.
 */

/** Global multiplier applied to all monster HP across every mode. */
export const HIDDEN_GLOBAL_MONSTER_HP_MULT = 4.0;

/** Global multiplier applied to all monster damage across every mode. */
export const HIDDEN_GLOBAL_MONSTER_DMG_MULT = 1.0;

/**
 * Per-player-level exponential scaling above Level 1.
 * Prevents geared/overleveled characters from trivializing campaign or earlier zones.
 */
export const HIDDEN_PLAYER_LEVEL_HP_BASE = 1.12;
export const HIDDEN_PLAYER_LEVEL_DMG_BASE = 1.065;

/**
 * Sunken Descent endless endgame tuning:
 * Aggressive HP scaling to challenge 1-hour+ geared builds while keeping
 * damage scaling conservative enough to remain tankable.
 */
export const HIDDEN_DESCENT_HP_BASE = 1.4;
export const HIDDEN_DESCENT_HP_MULT = 1.5;
export const HIDDEN_DESCENT_DMG_BASE = 1.11;

export interface WaystoneTierTuning {
  hpMult: number;
  dmgMult: number;
  extraDr: number;
}

/**
 * Per-tier hidden modifiers for Waystone expeditions (Tiers 1–16).
 * Toughness (HP + slight DR) scales meaningfully each tier, while damage scales
 * conservatively so players can reliably tank hits with proper gear.
 */
export const HIDDEN_WAYSTONE_TIER_TUNING: Record<number, WaystoneTierTuning> = {
  1: { hpMult: 1.0, dmgMult: 1.0, extraDr: 0.0 },
  2: { hpMult: 1.12, dmgMult: 1.02, extraDr: 0.0 },
  3: { hpMult: 1.25, dmgMult: 1.05, extraDr: 0.01 },
  4: { hpMult: 1.4, dmgMult: 1.07, extraDr: 0.02 },
  5: { hpMult: 1.56, dmgMult: 1.1, extraDr: 0.03 },
  6: { hpMult: 1.74, dmgMult: 1.12, extraDr: 0.04 },
  7: { hpMult: 1.94, dmgMult: 1.15, extraDr: 0.05 },
  8: { hpMult: 2.15, dmgMult: 1.17, extraDr: 0.06 },
  9: { hpMult: 2.38, dmgMult: 1.2, extraDr: 0.07 },
  10: { hpMult: 2.62, dmgMult: 1.22, extraDr: 0.08 },
  11: { hpMult: 2.88, dmgMult: 1.24, extraDr: 0.09 },
  12: { hpMult: 3.15, dmgMult: 1.26, extraDr: 0.1 },
  13: { hpMult: 3.44, dmgMult: 1.29, extraDr: 0.11 },
  14: { hpMult: 3.75, dmgMult: 1.31, extraDr: 0.12 },
  15: { hpMult: 4.08, dmgMult: 1.33, extraDr: 0.13 },
  16: { hpMult: 4.45, dmgMult: 1.35, extraDr: 0.14 },
};

export function getHiddenWaystoneTierTuning(tier: number): WaystoneTierTuning {
  const clamped = Math.max(1, Math.min(16, Math.round(tier)));
  return HIDDEN_WAYSTONE_TIER_TUNING[clamped] ?? { hpMult: 1.0, dmgMult: 1.0, extraDr: 0.0 };
}

/**
 * Combines the user-facing difficulty setting (0.25x..4.00x) with the hidden
 * global and per-Waystone-tier tuning multipliers.
 *
 * Above 1.0x, user difficulty scales HP 1:1 while scaling damage at 25% slope
 * (e.g., 4.0x difficulty = 4.0x HP, 1.75x damage) to preserve tankability.
 *
 * `earlyTier` (optional 1-based tier/stage for overworld camps or early Campaign/Descent)
 * eases Tier 1–2 HP (0.60x at Tier 1, 0.80x at Tier 2, 1.00x at Tier 3+) so brand-new
 * characters get snappy early combat while preserving full endgame toughness.
 */
export function computeDifficultyScaling(
  userDifficultyMult: number,
  waystoneTier?: number,
  earlyTier?: number,
  playerLevel = 1,
): { hpMult: number; dmgMult: number; extraDr: number } {
  const u = Math.max(0.25, Math.min(4, Math.round(userDifficultyMult * 4) / 4));
  const userHpMult = u;
  const userDmgMult = u >= 1 ? 1 + (u - 1) * 0.25 : u;

  const tierTuning =
    typeof waystoneTier === 'number'
      ? getHiddenWaystoneTierTuning(waystoneTier)
      : { hpMult: 1.0, dmgMult: 1.0, extraDr: 0.0 };

  let earlyHpRamp = 1.0;
  if (typeof earlyTier === 'number' && typeof waystoneTier !== 'number') {
    if (earlyTier <= 1) earlyHpRamp = 0.6;
    else if (earlyTier === 2) earlyHpRamp = 0.8;
  }

  const levelsAbove1 = Math.max(0, Math.floor(playerLevel) - 1);
  const levelHpMult = Math.pow(HIDDEN_PLAYER_LEVEL_HP_BASE, levelsAbove1);
  const levelDmgMult = Math.pow(HIDDEN_PLAYER_LEVEL_DMG_BASE, levelsAbove1);

  return {
    hpMult:
      userHpMult * HIDDEN_GLOBAL_MONSTER_HP_MULT * tierTuning.hpMult * earlyHpRamp * levelHpMult,
    dmgMult: userDmgMult * HIDDEN_GLOBAL_MONSTER_DMG_MULT * tierTuning.dmgMult * levelDmgMult,
    extraDr: tierTuning.extraDr,
  };
}

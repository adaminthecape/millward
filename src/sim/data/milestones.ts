import type { CurrencyPouch } from '../types';

export type MilestoneCategory = 'level' | 'world';

export interface MilestoneBonus {
  powerPct?: number;
  maxHpPct?: number;
  armorPct?: number;
  moveSpeedPct?: number;
  critChancePct?: number;
  lootRarityBonus?: number;
  cooldownReductionPct?: number;
}

export interface MilestoneCheckContext {
  level: number;
  discoveredZones: number;
  claimedBounties: number;
  campaignCleared: number;
  highestWaystoneTier: number;
  pinnacleClears: number;
}

export interface ProgressionMilestone {
  id: string;
  category: MilestoneCategory;
  title: string;
  description: string;
  icon: string;
  levelReq?: number;
  requirementLabel: string;
  targetValue: number;
  rewardSummary: string;
  bonus: MilestoneBonus;
  currencyRewards?: Partial<CurrencyPouch>;
  getProgress: (ctx: MilestoneCheckContext) => number;
}

export const PROGRESSION_MILESTONES: ProgressionMilestone[] = [
  // ---- LEVEL MILESTONES ----
  {
    id: 'lvl_2',
    category: 'level',
    title: 'First Blooding',
    description: 'Take your first steps beyond Havenbrook and survive the frontier.',
    icon: '⚔',
    levelReq: 2,
    requirementLabel: 'Reach Level 2',
    targetValue: 2,
    rewardSummary: '+5% Max Life · 2× Spirit Stone',
    bonus: { maxHpPct: 5 },
    currencyRewards: { spiritStone: 2 },
    getProgress: (ctx) => ctx.level,
  },
  {
    id: 'lvl_4',
    category: 'level',
    title: 'Seasoned Stride',
    description: 'Swift footwork keeps you ahead of ambushes and hazards.',
    icon: '»',
    levelReq: 4,
    requirementLabel: 'Reach Level 4',
    targetValue: 4,
    rewardSummary: '+5% Move Speed · 2× Rejuvenation Stone',
    bonus: { moveSpeedPct: 5 },
    currencyRewards: { rejuvenationStone: 2 },
    getProgress: (ctx) => ctx.level,
  },
  {
    id: 'lvl_6',
    category: 'level',
    title: 'Tempered Edge',
    description: 'Your strikes carry greater weight against armored elites.',
    icon: '✦',
    levelReq: 6,
    requirementLabel: 'Reach Level 6',
    targetValue: 6,
    rewardSummary: '+6% Skill Power · 2× Spirit, 1× Transmute',
    bonus: { powerPct: 6 },
    currencyRewards: { spiritStone: 2, transmutationStone: 1 },
    getProgress: (ctx) => ctx.level,
  },
  {
    id: 'lvl_10',
    category: 'level',
    title: "Veteran's Resolve",
    description: 'Battle-tested instincts sharpen both vitality and precision.',
    icon: '⛨',
    levelReq: 10,
    requirementLabel: 'Reach Level 10',
    targetValue: 10,
    rewardSummary: '+8% Max Life, +5% Crit Chance · 2× Transmute, 1× Prayer',
    bonus: { maxHpPct: 8, critChancePct: 5 },
    currencyRewards: { transmutationStone: 2, prayerStone: 1 },
    getProgress: (ctx) => ctx.level,
  },
  {
    id: 'lvl_15',
    category: 'level',
    title: 'Ashen Adept',
    description: 'Attuned to the Ashen Path, drawing rarer relics from fallen foes.',
    icon: '◆',
    levelReq: 15,
    requirementLabel: 'Reach Level 15',
    targetValue: 15,
    rewardSummary: '+8% Skill Power, +15% Loot Rarity · 3× Spirit, 2× Prayer',
    bonus: { powerPct: 8, lootRarityBonus: 15 },
    currencyRewards: { spiritStone: 3, prayerStone: 2 },
    getProgress: (ctx) => ctx.level,
  },
  {
    id: 'lvl_20',
    category: 'level',
    title: 'Master of the Path',
    description: 'Command your skills with effortless cadence and lethal force.',
    icon: '✺',
    levelReq: 20,
    requirementLabel: 'Reach Level 20',
    targetValue: 20,
    rewardSummary: '+10% Skill Power, +5% Cooldown Speed · 3× Transmute, 2× Prayer',
    bonus: { powerPct: 10, cooldownReductionPct: 5 },
    currencyRewards: { transmutationStone: 3, prayerStone: 2 },
    getProgress: (ctx) => ctx.level,
  },
  {
    id: 'lvl_25',
    category: 'level',
    title: 'Ascendant',
    description: 'Peak martial and arcane mastery forged through endless trials.',
    icon: '♛',
    levelReq: 25,
    requirementLabel: 'Reach Level 25',
    targetValue: 25,
    rewardSummary: '+12% Power, +10% Max Life, +5% Crit · 4× Spirit, 3× Prayer',
    bonus: { powerPct: 12, maxHpPct: 10, critChancePct: 5 },
    currencyRewards: { spiritStone: 4, prayerStone: 3 },
    getProgress: (ctx) => ctx.level,
  },

  // ---- WORLD & EXPEDITION MILESTONES ----
  {
    id: 'world_explore_3',
    category: 'world',
    title: 'Trailblazer',
    description: 'Chart the roads and marshes across at least 3 overworld regions.',
    icon: '🧭',
    requirementLabel: 'Discover 3 Overworld Zones',
    targetValue: 3,
    rewardSummary: '+5% Move Speed, +10% Loot Rarity · 2× Rejuvenation Stone',
    bonus: { moveSpeedPct: 5, lootRarityBonus: 10 },
    currencyRewards: { rejuvenationStone: 2 },
    getProgress: (ctx) => ctx.discoveredZones,
  },
  {
    id: 'world_explore_all',
    category: 'world',
    title: 'Cartographer of Millward',
    description: 'Uncover every region from Havenbrook to Cragspire Pass.',
    icon: '🗺',
    requirementLabel: 'Discover all 6 Overworld Zones',
    targetValue: 6,
    rewardSummary: '+8% Max Life, +20% Loot Rarity · 2× Transmute, 1× Prayer',
    bonus: { maxHpPct: 8, lootRarityBonus: 20 },
    currencyRewards: { transmutationStone: 2, prayerStone: 1 },
    getProgress: (ctx) => ctx.discoveredZones,
  },
  {
    id: 'world_bounties_2',
    category: 'world',
    title: "Warden's Favor",
    description: 'Claim 2 bounties from the Havenbrook Notice Board.',
    icon: '📜',
    requirementLabel: 'Claim 2 Town Bounties',
    targetValue: 2,
    rewardSummary: '+6% Skill Power, +10% Armor · 2× Spirit, 1× Transmute',
    bonus: { powerPct: 6, armorPct: 10 },
    currencyRewards: { spiritStone: 2, transmutationStone: 1 },
    getProgress: (ctx) => ctx.claimedBounties,
  },
  {
    id: 'world_campaign_3',
    category: 'world',
    title: 'Gatebreaker',
    description: 'Push deep into the Campaign and clear Stage 3.',
    icon: '⛩',
    requirementLabel: 'Clear Campaign Stage 3',
    targetValue: 3,
    rewardSummary: '+8% Skill Power · 2× Transmute, 1× Prayer',
    bonus: { powerPct: 8 },
    currencyRewards: { transmutationStone: 2, prayerStone: 1 },
    getProgress: (ctx) => ctx.campaignCleared,
  },
  {
    id: 'world_waystone_5',
    category: 'world',
    title: 'Wayfarer',
    description: 'Conquer a Tier 5 Waystone expedition.',
    icon: '◈',
    requirementLabel: 'Complete Waystone Tier 5',
    targetValue: 5,
    rewardSummary: '+10% Skill Power, +15% Loot Rarity · 3× Prayer Stone',
    bonus: { powerPct: 10, lootRarityBonus: 15 },
    currencyRewards: { prayerStone: 3 },
    getProgress: (ctx) => Math.max(0, ctx.highestWaystoneTier - 1),
  },
  {
    id: 'world_pinnacle_1',
    category: 'world',
    title: 'Ashen Sovereign',
    description: 'Vanquish a Pinnacle Boss at the heart of the endgame.',
    icon: '👑',
    requirementLabel: 'Defeat 1 Pinnacle Boss',
    targetValue: 1,
    rewardSummary: '+12% Skill Power, +5% Crit Chance · 4× Prayer, 4× Spirit',
    bonus: { powerPct: 12, critChancePct: 5 },
    currencyRewards: { prayerStone: 4, spiritStone: 4 },
    getProgress: (ctx) => ctx.pinnacleClears,
  },
];

export function aggregateMilestoneBonuses(claimedIds: Iterable<string>): Required<MilestoneBonus> {
  const totals: Required<MilestoneBonus> = {
    powerPct: 0,
    maxHpPct: 0,
    armorPct: 0,
    moveSpeedPct: 0,
    critChancePct: 0,
    lootRarityBonus: 0,
    cooldownReductionPct: 0,
  };
  const claimedSet = new Set(claimedIds);
  for (const m of PROGRESSION_MILESTONES) {
    if (!claimedSet.has(m.id)) continue;
    totals.powerPct += m.bonus.powerPct ?? 0;
    totals.maxHpPct += m.bonus.maxHpPct ?? 0;
    totals.armorPct += m.bonus.armorPct ?? 0;
    totals.moveSpeedPct += m.bonus.moveSpeedPct ?? 0;
    totals.critChancePct += m.bonus.critChancePct ?? 0;
    totals.lootRarityBonus += m.bonus.lootRarityBonus ?? 0;
    totals.cooldownReductionPct += m.bonus.cooldownReductionPct ?? 0;
  }
  return totals;
}

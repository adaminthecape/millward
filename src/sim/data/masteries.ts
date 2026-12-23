import type { MasteryId, ModCategory } from '../types';

export interface MasteryDefinition {
  id: MasteryId;
  name: string;
  category: ModCategory;
  maxRank: number;
  icon: string;
  summary: string;
  perRankDetail: string;
}

export const MASTERY_LIST: MasteryDefinition[] = [
  {
    id: 'keen_edge',
    name: 'Keen Edge',
    category: 'damage',
    maxRank: 5,
    icon: '✦',
    summary: 'Sharpen critical strikes for heavier bursts.',
    perRankDetail: '+5% Crit Chance · +12% Crit Damage per rank',
  },
  {
    id: 'relentless_strikes',
    name: 'Relentless Strikes',
    category: 'damage',
    maxRank: 5,
    icon: '⚔',
    summary: 'Amplifies raw physical and arcane skill power.',
    perRankDetail: '+10% Base Power per rank',
  },
  {
    id: 'swift_footwork',
    name: 'Swift Footwork',
    category: 'utility',
    maxRank: 5,
    icon: '»',
    summary: 'Faster traversal and snappier skill rotations.',
    perRankDetail: '+7% Move Speed · -6% Skill Cooldowns per rank',
  },
  {
    id: 'expansive_force',
    name: 'Expansive Force',
    category: 'utility',
    maxRank: 5,
    icon: '◎',
    summary: 'Wider area skills and deeper projectile penetration.',
    perRankDetail: '+12% Area of Effect · +1 Pierce (Ranks 1 & 4)',
  },
  {
    id: 'iron_bulwark',
    name: 'Iron Bulwark',
    category: 'defense',
    maxRank: 5,
    icon: '⛨',
    summary: 'Reinforce vitality and heavy hit mitigation.',
    perRankDetail: '+22 Max HP · +14 Armor per rank',
  },
  {
    id: 'siphoning_strikes',
    name: 'Siphoning Strikes',
    category: 'defense',
    maxRank: 5,
    icon: '♥',
    summary: 'Sustain through dense packs with life leech.',
    perRankDetail: '+2 Life on Hit · +6 Life on Kill per rank',
  },
  {
    id: 'fortune_seeker',
    name: 'Fortune Seeker',
    category: 'utility',
    maxRank: 5,
    icon: '◆',
    summary: 'Tilt the odds toward rarer drops and currencies.',
    perRankDetail: '+25% Loot & Currency Rarity per rank',
  },
  {
    id: 'elemental_attunement',
    name: 'Elemental Attunement',
    category: 'damage',
    maxRank: 5,
    icon: '✺',
    summary: 'Infuse attacks with scorching fire and chilling frost.',
    perRankDetail: '+6% Power · Rank 1 Ignites · Rank 2 Chills',
  },
];

export const MASTERY_BY_ID: Record<MasteryId, MasteryDefinition> = Object.fromEntries(
  MASTERY_LIST.map((m) => [m.id, m]),
) as Record<MasteryId, MasteryDefinition>;

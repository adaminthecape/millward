import type {
  ClassId,
  CurrencyId,
  EquipmentItem,
  EquipSlot,
  GearClassId,
  ItemBaseStats,
  ItemModifier,
  MaterialTierId,
  ModCategory,
  ModifierKind,
} from '../types';
import { GEAR_CLASS_LIST, resolveGearVisuals, TIERS_BY_ARCHETYPE } from './materialTiers';

export const CURRENCY_MAX_STACK = 1000;

/** Spirit Stone success chance (%) from +0->+1 (95%) down to +8->+9 (10%) */
export const SPIRIT_STONE_SUCCESS_RATES: readonly number[] = [
  95, // +0 -> +1
  85, // +1 -> +2
  75, // +2 -> +3
  64, // +3 -> +4
  52, // +4 -> +5
  40, // +5 -> +6
  28, // +6 -> +7
  18, // +7 -> +8
  10, // +8 -> +9
];

export interface CurrencyDefinition {
  id: CurrencyId;
  name: string;
  shortName: string;
  description: string;
  color: string;
  hexColor: number;
  glyph: string;
}

export const CURRENCY_LIST: CurrencyDefinition[] = [
  {
    id: 'spiritStone',
    name: 'Spirit Stone',
    shortName: 'Spirit',
    description:
      'Enhances an item (+0 to +9), boosting base and added stats by +10% per level with a golden glow. Consumed on failure; item stays unchanged.',
    color: '#fbbf24',
    hexColor: 0xfbbf24,
    glyph: '◈',
  },
  {
    id: 'rejuvenationStone',
    name: 'Rejuvenation Stone',
    shortName: 'Rejuv',
    description: 'Randomly rerolls all modifiers on a Magic (blue) item.',
    color: '#60a5fa',
    hexColor: 0x60a5fa,
    glyph: '❖',
  },
  {
    id: 'transmutationStone',
    name: 'Transmutation Stone',
    shortName: 'Transmute',
    description: 'Randomly rerolls all modifiers on a Rare (gold) item.',
    color: '#facc15',
    hexColor: 0xfacc15,
    glyph: '✦',
  },
  {
    id: 'prayerStone',
    name: 'Prayer Stone',
    shortName: 'Prayer',
    description: 'Randomly rerolls only the damage modifiers on a Weapon, preserving other mods.',
    color: '#f472b6',
    hexColor: 0xf472b6,
    glyph: '✧',
  },
];

export const CURRENCY_BY_ID: Record<CurrencyId, CurrencyDefinition> = {
  spiritStone: CURRENCY_LIST[0],
  rejuvenationStone: CURRENCY_LIST[1],
  transmutationStone: CURRENCY_LIST[2],
  prayerStone: CURRENCY_LIST[3],
};

export const EQUIP_SLOTS: EquipSlot[] = [
  'helmet',
  'body',
  'pants',
  'gloves',
  'boots',
  'leftHand',
  'rightHand',
  'ring',
  'amulet',
];

export const SLOT_LABELS: Record<EquipSlot, string> = {
  helmet: 'Helmet',
  body: 'Body Armor',
  pants: 'Pants',
  gloves: 'Gloves',
  boots: 'Boots',
  leftHand: 'Left Hand',
  rightHand: 'Right Hand',
  ring: 'Ring',
  amulet: 'Amulet',
};

export const CLASS_ALLOWED_HAND_GEAR: Record<ClassId, Set<GearClassId>> = {
  ranger: new Set(['shortbow', 'longbow', 'quiver']),
  mage: new Set(['battlestaff', 'spellbook']),
  warrior: new Set(['scimitar', 'longsword', 'battleaxe', 'kite_shield', 'sq_shield']),
};

export function getRequiredClassForItem(item: EquipmentItem): ClassId | null {
  if (item.slot !== 'leftHand' && item.slot !== 'rightHand') return null;
  const gc = item.gearClass ?? resolveGearVisuals(item).gearClass;
  for (const classId of ['ranger', 'mage', 'warrior'] as const) {
    if (CLASS_ALLOWED_HAND_GEAR[classId].has(gc)) return classId;
  }
  return null;
}

export function canClassEquipItem(classId: ClassId, item: EquipmentItem): boolean {
  const req = getRequiredClassForItem(item);
  return req === null || req === classId;
}

export interface BaseItemTemplate {
  baseType: string;
  slot: EquipSlot;
  isWeapon: boolean;
  gearClass: GearClassId;
  materialTier: MaterialTierId;
  tierRank: 1 | 2 | 3 | 4 | 5 | 6;
  minItemLevel: number;
  iconGlyph: string;
  baseStats: ItemBaseStats;
}

/**
 * Generated 2003-era OSRS-inspired base item pool:
 * Every GearClass x its archetype's 6 MaterialTiers (Cuprite -> Aetherite, etc.).
 */
export const BASE_ITEM_TEMPLATES: BaseItemTemplate[] = GEAR_CLASS_LIST.flatMap((gc) =>
  TIERS_BY_ARCHETYPE[gc.archetype].map((tier) => ({
    baseType: `${tier.name} ${gc.label}`,
    slot: gc.slot,
    isWeapon: gc.isWeapon,
    gearClass: gc.id,
    materialTier: tier.id,
    tierRank: tier.tier,
    minItemLevel: tier.minItemLevel,
    iconGlyph: gc.iconGlyph,
    baseStats: {
      maxHp: gc.baseStats.maxHp ? Math.round(gc.baseStats.maxHp * tier.statMult) : undefined,
      armor: gc.baseStats.armor ? Math.round(gc.baseStats.armor * tier.statMult) : undefined,
      power: gc.baseStats.power ? Math.round(gc.baseStats.power * tier.statMult) : undefined,
      attackSpeed: gc.baseStats.attackSpeed,
      moveSpeed: gc.baseStats.moveSpeed,
    },
  })),
);

export interface ModifierTier {
  tier: number;
  minItemLevel: number;
  minValue: number;
  maxValue: number;
}

export interface ModifierTemplate {
  kind: ModifierKind;
  category: ModCategory;
  slots: EquipSlot[];
  weaponOnly?: boolean;
  nonWeaponOnly?: boolean;
  weight: number;
  minValue: number;
  maxValue: number;
  tiers?: ModifierTier[];
  format: (v: number) => string;
}

export const MODIFIER_POOL: ModifierTemplate[] = [
  // ---- DAMAGE MODIFIERS (curated max-fun) ----
  {
    kind: 'extraProjectile',
    category: 'damage',
    slots: ['leftHand', 'amulet'],
    weight: 10,
    minValue: 1,
    maxValue: 1,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 1, maxValue: 1 },
      { tier: 2, minItemLevel: 85, minValue: 2, maxValue: 2 },
    ],
    format: (v) => `+${v} Additional Projectile`,
  },
  {
    kind: 'pierce',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'gloves'],
    weight: 50,
    minValue: 1,
    maxValue: 3,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 1, maxValue: 1 },
      { tier: 2, minItemLevel: 25, minValue: 1, maxValue: 2 },
      { tier: 3, minItemLevel: 55, minValue: 2, maxValue: 2 },
      { tier: 4, minItemLevel: 85, minValue: 2, maxValue: 3 },
    ],
    format: (v) => `Projectiles Pierce +${v} Targets`,
  },
  {
    kind: 'chain',
    category: 'damage',
    slots: ['leftHand', 'amulet'],
    weight: 25,
    minValue: 1,
    maxValue: 3,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 1, maxValue: 1 },
      { tier: 2, minItemLevel: 25, minValue: 1, maxValue: 2 },
      { tier: 3, minItemLevel: 55, minValue: 2, maxValue: 2 },
      { tier: 4, minItemLevel: 85, minValue: 2, maxValue: 3 },
    ],
    format: (v) => `Projectiles Chain +${v} Times`,
  },
  {
    kind: 'fork',
    category: 'damage',
    slots: ['leftHand', 'ring'],
    weight: 25,
    minValue: 1,
    maxValue: 1,
    format: () => `Projectiles Fork on Hit`,
  },
  {
    kind: 'aoePercent',
    category: 'damage',
    slots: ['gloves', 'helmet', 'body'],
    weight: 45,
    minValue: 12,
    maxValue: 45,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 12, maxValue: 18 },
      { tier: 2, minItemLevel: 25, minValue: 19, maxValue: 26 },
      { tier: 3, minItemLevel: 55, minValue: 27, maxValue: 35 },
      { tier: 4, minItemLevel: 85, minValue: 36, maxValue: 45 },
    ],
    format: (v) => `+${v}% Increased Area of Effect`,
  },
  {
    kind: 'flatPower',
    category: 'damage',
    slots: ['rightHand', 'gloves', 'ring', 'amulet'],
    nonWeaponOnly: true,
    weight: 100,
    minValue: 3,
    maxValue: 22,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 3, maxValue: 6 },
      { tier: 2, minItemLevel: 25, minValue: 7, maxValue: 11 },
      { tier: 3, minItemLevel: 55, minValue: 12, maxValue: 16 },
      { tier: 4, minItemLevel: 85, minValue: 17, maxValue: 22 },
    ],
    format: (v) => `+${v} to Skill Power`,
  },
  {
    kind: 'weaponFlatPower',
    category: 'damage',
    slots: ['leftHand', 'rightHand'],
    weaponOnly: true,
    weight: 110,
    minValue: 8,
    maxValue: 60,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 8, maxValue: 15 },
      { tier: 2, minItemLevel: 25, minValue: 16, maxValue: 28 },
      { tier: 3, minItemLevel: 55, minValue: 29, maxValue: 43 },
      { tier: 4, minItemLevel: 85, minValue: 44, maxValue: 60 },
    ],
    format: (v) => `+${v} to Skill Power`,
  },
  {
    kind: 'itemPowerPercent',
    category: 'damage',
    slots: ['leftHand', 'rightHand'],
    weaponOnly: true,
    weight: 110,
    minValue: 15,
    maxValue: 70,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 15, maxValue: 24 },
      { tier: 2, minItemLevel: 25, minValue: 25, maxValue: 38 },
      { tier: 3, minItemLevel: 55, minValue: 39, maxValue: 53 },
      { tier: 4, minItemLevel: 85, minValue: 54, maxValue: 70 },
    ],
    format: (v) => `+${v}% Item Skill Power`,
  },
  {
    kind: 'damagePercent',
    category: 'damage',
    slots: ['leftHand', 'gloves'],
    weight: 100,
    minValue: 8,
    maxValue: 42,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 8, maxValue: 15 },
      { tier: 2, minItemLevel: 25, minValue: 16, maxValue: 24 },
      { tier: 3, minItemLevel: 55, minValue: 25, maxValue: 33 },
      { tier: 4, minItemLevel: 85, minValue: 34, maxValue: 42 },
    ],
    format: (v) => `+${v}% Increased Damage`,
  },
  {
    kind: 'attackSpeedPercent',
    category: 'damage',
    slots: ['leftHand', 'rightHand'],
    weaponOnly: true,
    weight: 90,
    minValue: 6,
    maxValue: 30,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 6, maxValue: 10 },
      { tier: 2, minItemLevel: 25, minValue: 11, maxValue: 16 },
      { tier: 3, minItemLevel: 55, minValue: 17, maxValue: 22 },
      { tier: 4, minItemLevel: 85, minValue: 23, maxValue: 30 },
    ],
    format: (v) => `+${v}% Increased Attack/Cast Speed`,
  },
  {
    kind: 'applyBurn',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'ring', 'gloves'],
    weight: 45,
    minValue: 1,
    maxValue: 1,
    format: () => `Hits Ignite Enemies (Burn DoT)`,
  },
  {
    kind: 'applyChill',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'ring', 'amulet'],
    weight: 45,
    minValue: 1,
    maxValue: 1,
    format: () => `Hits Chill Enemies (Slow)`,
  },
  {
    kind: 'explodeOnDeath',
    category: 'damage',
    slots: ['amulet'],
    weight: 8,
    minValue: 1,
    maxValue: 1,
    format: () => `5% Chance for Enemies to Explode in Fire on Death`,
  },

  // ---- UTILITY MODIFIERS ----
  {
    kind: 'lifeOnKill',
    category: 'utility',
    slots: ['body', 'gloves', 'ring', 'amulet', 'helmet', 'boots', 'pants'],
    weight: 90,
    minValue: 4,
    maxValue: 32,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 4, maxValue: 7 },
      { tier: 2, minItemLevel: 25, minValue: 8, maxValue: 13 },
      { tier: 3, minItemLevel: 55, minValue: 14, maxValue: 21 },
      { tier: 4, minItemLevel: 85, minValue: 22, maxValue: 32 },
    ],
    format: (v) => `Gain +${v} Life on Kill`,
  },
  {
    kind: 'moveSpeedPercent',
    category: 'utility',
    slots: ['boots', 'pants', 'ring'],
    weight: 95,
    minValue: 8,
    maxValue: 30,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 8, maxValue: 12 },
      { tier: 2, minItemLevel: 25, minValue: 13, maxValue: 18 },
      { tier: 3, minItemLevel: 55, minValue: 19, maxValue: 24 },
      { tier: 4, minItemLevel: 85, minValue: 25, maxValue: 30 },
    ],
    format: (v) => `+${v}% Movement Speed`,
  },
  {
    kind: 'dashCooldownPercent',
    category: 'utility',
    slots: ['boots', 'pants', 'amulet', 'body'],
    weight: 85,
    minValue: 10,
    maxValue: 36,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 10, maxValue: 16 },
      { tier: 2, minItemLevel: 25, minValue: 17, maxValue: 23 },
      { tier: 3, minItemLevel: 55, minValue: 24, maxValue: 30 },
      { tier: 4, minItemLevel: 85, minValue: 31, maxValue: 36 },
    ],
    format: (v) => `-${v}% Dash Cooldown`,
  },
  {
    kind: 'dashFireTrail',
    category: 'utility',
    slots: ['boots', 'pants'],
    weight: 25,
    minValue: 1,
    maxValue: 1,
    format: () => `Dash Leaves a Blazing Fire Trail`,
  },
  {
    kind: 'lootRarityPercent',
    category: 'utility',
    slots: ['helmet', 'ring', 'amulet', 'body'],
    weight: 55,
    minValue: 15,
    maxValue: 55,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 15, maxValue: 22 },
      { tier: 2, minItemLevel: 25, minValue: 23, maxValue: 32 },
      { tier: 3, minItemLevel: 55, minValue: 33, maxValue: 43 },
      { tier: 4, minItemLevel: 85, minValue: 44, maxValue: 55 },
    ],
    format: (v) => `+${v}% Increased Loot Rarity`,
  },

  // ---- DEFENSE MODIFIERS ----
  {
    kind: 'lifeOnHit',
    category: 'defense',
    slots: ['leftHand', 'rightHand', 'gloves', 'ring', 'amulet', 'body'],
    weight: 80,
    minValue: 10,
    maxValue: 105,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 10, maxValue: 18 },
      { tier: 2, minItemLevel: 25, minValue: 20, maxValue: 36 },
      { tier: 3, minItemLevel: 55, minValue: 40, maxValue: 66 },
      { tier: 4, minItemLevel: 85, minValue: 72, maxValue: 105 },
    ],
    format: (v) => `Gain +${v} Life on Hit`,
  },
  {
    kind: 'flatHp',
    category: 'defense',
    slots: ['helmet', 'body', 'pants', 'boots', 'rightHand', 'ring', 'amulet'],
    weight: 100,
    minValue: 14,
    maxValue: 85,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 14, maxValue: 25 },
      { tier: 2, minItemLevel: 25, minValue: 26, maxValue: 42 },
      { tier: 3, minItemLevel: 55, minValue: 44, maxValue: 62 },
      { tier: 4, minItemLevel: 85, minValue: 64, maxValue: 85 },
    ],
    format: (v) => `+${v} to Maximum Life`,
  },
  {
    kind: 'flatArmor',
    category: 'defense',
    slots: ['helmet', 'body', 'pants', 'gloves', 'boots', 'rightHand'],
    weight: 100,
    minValue: 5,
    maxValue: 38,
    tiers: [
      { tier: 1, minItemLevel: 1, minValue: 5, maxValue: 10 },
      { tier: 2, minItemLevel: 25, minValue: 11, maxValue: 18 },
      { tier: 3, minItemLevel: 55, minValue: 19, maxValue: 28 },
      { tier: 4, minItemLevel: 85, minValue: 29, maxValue: 38 },
    ],
    format: (v) => `+${v} to Armor`,
  },
  {
    kind: 'novaOnHit',
    category: 'defense',
    slots: ['helmet'],
    weight: 5,
    minValue: 1,
    maxValue: 1,
    format: () => `Trigger Counter-Nova When Hit`,
  },
];

let nextModId = 1;

export function formatModifierLabel(kind: ModifierKind, value: number): string {
  const tpl = MODIFIER_POOL.find((m) => m.kind === kind);
  if (!tpl) return `${kind} ${value}`;
  if (kind === 'extraProjectile' && value > 1) {
    return `+${value} Additional Projectiles`;
  }
  return tpl.format(value);
}

/**
 * Roll a modifier from its template using `itemLevel` (1..100):
 * - Selects from the top 2 unlocked tiers for `itemLevel` (so iLvl 1 only rolls T1,
 *   while iLvl 100 rolls from the two highest tiers).
 */
export function rollModifierFromTemplate(tpl: ModifierTemplate, itemLevel = 1): ItemModifier {
  let minVal = tpl.minValue;
  let maxVal = tpl.maxValue;
  let rolledTier: number | undefined;

  if (tpl.tiers && tpl.tiers.length > 0) {
    const unlocked = tpl.tiers.filter((t) => t.minItemLevel <= itemLevel);
    const pool = unlocked.length > 0 ? unlocked.slice(-2) : [tpl.tiers[0]];
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    minVal = chosen.minValue;
    maxVal = chosen.maxValue;
    rolledTier = chosen.tier;
  }

  const value =
    minVal === maxVal
      ? minVal
      : minVal + Math.floor(Math.random() * (maxVal - minVal + 1));

  return {
    id: `mod-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-${nextModId++}`,
    kind: tpl.kind,
    category: tpl.category,
    label: formatModifierLabel(tpl.kind, value),
    value,
    tier: rolledTier,
  };
}

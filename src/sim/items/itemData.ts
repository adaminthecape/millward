import type {
  CurrencyId,
  EquipSlot,
  ItemBaseStats,
  ItemModifier,
  ModCategory,
  ModifierKind,
} from '../types';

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

export interface BaseItemTemplate {
  baseType: string;
  slot: EquipSlot;
  isWeapon: boolean;
  iconGlyph: string;
  baseStats: ItemBaseStats;
}

export const BASE_ITEM_TEMPLATES: BaseItemTemplate[] = [
  { baseType: 'Iron Helm', slot: 'helmet', isWeapon: false, iconGlyph: '🪖', baseStats: { maxHp: 18, armor: 8 } },
  { baseType: 'Ashen Hood', slot: 'helmet', isWeapon: false, iconGlyph: '🪖', baseStats: { maxHp: 14, armor: 5, power: 3 } },
  { baseType: 'Brigandine', slot: 'body', isWeapon: false, iconGlyph: '🦺', baseStats: { maxHp: 32, armor: 14 } },
  { baseType: 'Arcane Robe', slot: 'body', isWeapon: false, iconGlyph: '🦺', baseStats: { maxHp: 22, armor: 8, power: 5 } },
  { baseType: 'Plated Greaves', slot: 'pants', isWeapon: false, iconGlyph: '👖', baseStats: { maxHp: 20, armor: 10 } },
  { baseType: 'Stalker Leggings', slot: 'pants', isWeapon: false, iconGlyph: '👖', baseStats: { maxHp: 14, armor: 6, moveSpeed: 0.25 } },
  { baseType: 'Spiked Gauntlets', slot: 'gloves', isWeapon: false, iconGlyph: '🧤', baseStats: { armor: 6, power: 4 } },
  { baseType: 'Silk Wraps', slot: 'gloves', isWeapon: false, iconGlyph: '🧤', baseStats: { maxHp: 10, power: 5 } },
  { baseType: 'Strider Boots', slot: 'boots', isWeapon: false, iconGlyph: '🥾', baseStats: { armor: 6, moveSpeed: 0.45 } },
  { baseType: 'Iron Treads', slot: 'boots', isWeapon: false, iconGlyph: '🥾', baseStats: { maxHp: 14, armor: 10, moveSpeed: 0.25 } },
  { baseType: 'Ironsworn Blade', slot: 'leftHand', isWeapon: true, iconGlyph: '⚔', baseStats: { power: 9 } },
  { baseType: 'Recurve Bow', slot: 'leftHand', isWeapon: true, iconGlyph: '🏹', baseStats: { power: 8, attackSpeed: 0.08 } },
  { baseType: 'Ember Staff', slot: 'leftHand', isWeapon: true, iconGlyph: '🪄', baseStats: { power: 10 } },
  { baseType: 'Tower Buckler', slot: 'rightHand', isWeapon: false, iconGlyph: '🛡', baseStats: { maxHp: 22, armor: 12 } },
  { baseType: 'Runed Quiver', slot: 'rightHand', isWeapon: true, iconGlyph: '🗡', baseStats: { power: 7, attackSpeed: 0.06 } },
  { baseType: 'Grim Focus', slot: 'rightHand', isWeapon: true, iconGlyph: '🔮', baseStats: { power: 8 } },
  { baseType: 'Signet Ring', slot: 'ring', isWeapon: false, iconGlyph: '💍', baseStats: { maxHp: 10, power: 3 } },
  { baseType: 'Bone Amulet', slot: 'amulet', isWeapon: false, iconGlyph: '📿', baseStats: { maxHp: 14, power: 4 } },
];

export interface ModifierTemplate {
  kind: ModifierKind;
  category: ModCategory;
  slots: EquipSlot[];
  minValue: number;
  maxValue: number;
  format: (v: number) => string;
}

export const MODIFIER_POOL: ModifierTemplate[] = [
  // ---- DAMAGE MODIFIERS (curated max-fun) ----
  {
    kind: 'extraProjectile',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'amulet', 'ring'],
    minValue: 1,
    maxValue: 1,
    format: (v) => `+${v} Additional Projectile`,
  },
  {
    kind: 'pierce',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'gloves'],
    minValue: 1,
    maxValue: 2,
    format: (v) => `Projectiles Pierce +${v} Targets`,
  },
  {
    kind: 'chain',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'amulet'],
    minValue: 1,
    maxValue: 2,
    format: (v) => `Projectiles Chain +${v} Times`,
  },
  {
    kind: 'fork',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'ring'],
    minValue: 1,
    maxValue: 1,
    format: () => `Projectiles Fork on Hit`,
  },
  {
    kind: 'aoePercent',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'gloves', 'helmet', 'amulet'],
    minValue: 20,
    maxValue: 35,
    format: (v) => `+${v}% Increased Area of Effect`,
  },
  {
    kind: 'flatPower',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'gloves', 'ring', 'amulet'],
    minValue: 4,
    maxValue: 9,
    format: (v) => `+${v} to Skill Power`,
  },
  {
    kind: 'damagePercent',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'gloves', 'amulet'],
    minValue: 12,
    maxValue: 26,
    format: (v) => `+${v}% Increased Damage`,
  },
  {
    kind: 'applyBurn',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'ring', 'gloves'],
    minValue: 1,
    maxValue: 1,
    format: () => `Hits Ignite Enemies (Burn DoT)`,
  },
  {
    kind: 'applyChill',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'ring', 'amulet'],
    minValue: 1,
    maxValue: 1,
    format: () => `Hits Chill Enemies (Slow)`,
  },
  {
    kind: 'explodeOnDeath',
    category: 'damage',
    slots: ['leftHand', 'rightHand', 'gloves', 'amulet', 'ring'],
    minValue: 1,
    maxValue: 1,
    format: () => `Enemies Explode in Fire on Death`,
  },

  // ---- UTILITY MODIFIERS ----
  {
    kind: 'lifeOnKill',
    category: 'utility',
    slots: ['gloves', 'ring', 'amulet', 'helmet'],
    minValue: 4,
    maxValue: 9,
    format: (v) => `Gain +${v} Life on Kill`,
  },
  {
    kind: 'moveSpeedPercent',
    category: 'utility',
    slots: ['boots', 'pants', 'ring'],
    minValue: 10,
    maxValue: 22,
    format: (v) => `+${v}% Movement Speed`,
  },
  {
    kind: 'dashCooldownPercent',
    category: 'utility',
    slots: ['boots', 'pants', 'amulet'],
    minValue: 15,
    maxValue: 30,
    format: (v) => `-${v}% Dash Cooldown`,
  },
  {
    kind: 'dashFireTrail',
    category: 'utility',
    slots: ['boots', 'pants'],
    minValue: 1,
    maxValue: 1,
    format: () => `Dash Leaves a Blazing Fire Trail`,
  },
  {
    kind: 'lootRarityPercent',
    category: 'utility',
    slots: ['helmet', 'ring', 'amulet'],
    minValue: 20,
    maxValue: 40,
    format: (v) => `+${v}% Increased Loot Rarity`,
  },

  // ---- DEFENSE MODIFIERS ----
  {
    kind: 'flatHp',
    category: 'defense',
    slots: ['helmet', 'body', 'pants', 'boots', 'rightHand', 'ring', 'amulet'],
    minValue: 16,
    maxValue: 38,
    format: (v) => `+${v} to Maximum Life`,
  },
  {
    kind: 'flatArmor',
    category: 'defense',
    slots: ['helmet', 'body', 'pants', 'gloves', 'boots', 'rightHand'],
    minValue: 6,
    maxValue: 16,
    format: (v) => `+${v} to Armor`,
  },
  {
    kind: 'novaOnHit',
    category: 'defense',
    slots: ['body', 'helmet', 'rightHand'],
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

export function rollModifierFromTemplate(tpl: ModifierTemplate): ItemModifier {
  const value =
    tpl.minValue === tpl.maxValue
      ? tpl.minValue
      : tpl.minValue + Math.floor(Math.random() * (tpl.maxValue - tpl.minValue + 1));
  return {
    id: `mod-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-${nextModId++}`,
    kind: tpl.kind,
    category: tpl.category,
    label: formatModifierLabel(tpl.kind, value),
    value,
  };
}

import type {
  ClassId,
  CurrencyId,
  EquipmentItem,
  EquipSlot,
  ItemModifier,
  ItemRarity,
  ModCategory,
} from '../types';
import {
  BASE_ITEM_TEMPLATES,
  MODIFIER_POOL,
  rollModifierFromTemplate,
} from './itemData';

const MAGIC_PREFIXES = ['Honed', 'Ashen', 'Fierce', 'Gilded', 'Swift', 'Blazing', 'Warded'];
const MAGIC_SUFFIXES = ['of the Ember', 'of Splitting', 'of Vigor', 'of the Gale', 'of Ruin'];
const RARE_FIRST = ['Dread', 'Cinder', 'Blight', 'Storm', 'Iron', 'Soul', 'Viper', 'Oath'];
const RARE_SECOND = ['Fang', 'Bane', 'Crest', 'Veil', 'Ward', 'Grasp', 'Stride', 'Spire'];

/**
 * Hidden global droprate tuning multiplier applied on top of the user-facing
 * global droprate setting. Adjust this value for balance tuning; it is never
 * exposed in the UI or editable by players.
 */
export const HIDDEN_GLOBAL_DROPRATE_TUNING = 0.2;

/**
 * Hidden currency droprate tuning multiplier applied on top of the user-facing
 * currency droprate setting. Never exposed in the UI or editable by players.
 */
export const HIDDEN_CURRENCY_DROPRATE_TUNING = 1.0;

let nextItemUid = 1;
const recentUniqueNames: string[] = [];

export function createItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `item-${crypto.randomUUID()}`;
  }
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${nextItemUid++}`;
}

export function computeItemLevel(floorLevel: number, sourceBonus = 0): number {
  return Math.max(1, Math.min(100, Math.round(1 + (floorLevel - 1) * 5.5 + sourceBonus)));
}

export function rollModifiersForSlot(
  slot: EquipSlot,
  count: number,
  categoryFilter?: ModCategory,
  excludeKinds = new Set<string>(),
  itemLevel = 1,
  favorDamage = false,
  isWeapon = false,
): ItemModifier[] {
  const pool = MODIFIER_POOL.filter(
    (m) =>
      m.slots.includes(slot) &&
      (!m.weaponOnly || isWeapon) &&
      (!m.nonWeaponOnly || !isWeapon) &&
      (!categoryFilter || m.category === categoryFilter) &&
      !excludeKinds.has(m.kind),
  );

  const picked: ItemModifier[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    let totalWeight = 0;
    const weights = pool.map((m) => {
      const catMult = favorDamage ? (m.category === 'damage' ? 3.0 : 0.35) : 1.0;
      const w = Math.max(1, m.weight * catMult);
      totalWeight += w;
      return w;
    });

    let roll = Math.random() * totalWeight;
    let chosenIdx = pool.length - 1;
    for (let j = 0; j < weights.length; j++) {
      roll -= weights[j];
      if (roll <= 0) {
        chosenIdx = j;
        break;
      }
    }

    const tpl = pool.splice(chosenIdx, 1)[0];
    picked.push(rollModifierFromTemplate(tpl, itemLevel));
  }
  return picked;
}

export function generateEquipmentItem(
  floorLevel: number,
  forcedRarity?: ItemRarity,
  rarityBonus = 0,
  sourceBonus = 0,
): EquipmentItem {
  const itemLevel = computeItemLevel(floorLevel, sourceBonus);

  // Pick from the top 2 unlocked OSRS material tiers for this itemLevel
  let maxTier = 1;
  for (const t of BASE_ITEM_TEMPLATES) {
    if (t.minItemLevel <= itemLevel && t.tierRank > maxTier) {
      maxTier = t.tierRank;
    }
  }
  const eligible = BASE_ITEM_TEMPLATES.filter(
    (t) => t.tierRank <= maxTier && t.tierRank >= Math.max(1, maxTier - 1),
  );
  const pool = eligible.length > 0 ? eligible : BASE_ITEM_TEMPLATES;
  const tpl = pool[Math.floor(Math.random() * pool.length)];

  let rarity: ItemRarity = forcedRarity ?? 'common';
  if (!forcedRarity) {
    const roll = Math.random() * 100;
    const bonus = rarityBonus * 0.35;
    // True ARPG rarity: Uniques are genuinely exciting (~0.8% base instead of 5%)
    if (roll < 0.8 + bonus * 0.06) rarity = 'unique';
    else if (roll < 18 + bonus * 0.75) rarity = 'rare';
    else if (roll < 58 + bonus * 0.4) rarity = 'magic';
    else rarity = 'common';
  }

  // Material tier already scales baseStats (1.0x..2.0x); apply a modest floor bonus on top
  const floorMult = 1 + (floorLevel - 1) * 0.08;
  const scaledBase = {
    maxHp: tpl.baseStats.maxHp ? Math.round(tpl.baseStats.maxHp * floorMult) : undefined,
    armor: tpl.baseStats.armor ? Math.round(tpl.baseStats.armor * floorMult) : undefined,
    power: tpl.baseStats.power ? Math.round(tpl.baseStats.power * floorMult) : undefined,
    attackSpeed: tpl.baseStats.attackSpeed,
    moveSpeed: tpl.baseStats.moveSpeed,
  };

  let name = tpl.baseType;
  let modifiers: ItemModifier[] = [];

  if (rarity === 'magic') {
    const pre = MAGIC_PREFIXES[Math.floor(Math.random() * MAGIC_PREFIXES.length)];
    const suf = MAGIC_SUFFIXES[Math.floor(Math.random() * MAGIC_SUFFIXES.length)];
    name = Math.random() < 0.5 ? `${pre} ${tpl.baseType}` : `${tpl.baseType} ${suf}`;
    const modCount = Math.random() < 0.35 ? 2 : 1;
    modifiers = rollModifiersForSlot(
      tpl.slot,
      modCount,
      undefined,
      new Set(),
      itemLevel,
      tpl.isWeapon,
      tpl.isWeapon,
    );
  } else if (rarity === 'rare') {
    const a = RARE_FIRST[Math.floor(Math.random() * RARE_FIRST.length)];
    const b = RARE_SECOND[Math.floor(Math.random() * RARE_SECOND.length)];
    name = `${a} ${b}`;
    const modCount = Math.random() < 0.3 ? 4 : 3;
    // Guarantee at least 1 damage mod on Rare weapons so Prayer Stone always has something fun to target
    if (tpl.isWeapon) {
      const dmgMod = rollModifiersForSlot(tpl.slot, 1, 'damage', new Set(), itemLevel, true, true);
      const used = new Set(dmgMod.map((m) => m.kind));
      const rest = rollModifiersForSlot(tpl.slot, modCount - 1, undefined, used, itemLevel, true, true);
      modifiers = [...dmgMod, ...rest];
    } else {
      modifiers = rollModifiersForSlot(tpl.slot, modCount, undefined, new Set(), itemLevel, false, false);
    }
  } else if (rarity === 'unique') {
    return generateUniqueItem(floorLevel, itemLevel);
  }

  return {
    id: createItemId(),
    name,
    baseType: tpl.baseType,
    slot: tpl.slot,
    rarity,
    isWeapon: tpl.isWeapon,
    gearClass: tpl.gearClass,
    materialTier: tpl.materialTier,
    itemLevel,
    enhancementLevel: 0,
    baseStats: scaledBase,
    modifiers,
    iconGlyph: tpl.iconGlyph,
  };
}

function generateUniqueItem(floorLevel: number, itemLevel: number): EquipmentItem {
  const floorMult = 1 + (floorLevel - 1) * 0.14;
  const lgohValue = Math.round(10 + ((itemLevel - 1) / 99) * 78);
  const itemId = createItemId();
  const uid = itemId.slice(5, 13);
  const presets: Array<Omit<EquipmentItem, 'id'>> = [
    {
      name: 'Sunfire Volley',
      baseType: 'Aetherwood Longbow',
      slot: 'leftHand',
      rarity: 'unique',
      isWeapon: true,
      gearClass: 'longbow',
      materialTier: 'wood_t6',
      itemLevel,
      enhancementLevel: 0,
      baseStats: { power: Math.round(11 * floorMult), attackSpeed: 0.1 },
      iconGlyph: '🏹',
      modifiers: [
        { id: `u-${uid}-1`, kind: 'extraProjectile', category: 'damage', label: '+2 Additional Projectiles', value: 2 },
        { id: `u-${uid}-2`, kind: 'applyBurn', category: 'damage', label: 'Hits Ignite Enemies (Burn DoT)', value: 1 },
        { id: `u-${uid}-3`, kind: 'damagePercent', category: 'damage', label: '+22% Increased Damage', value: 22 },
      ],
    },
    {
      name: 'Cinderstep Treads',
      baseType: 'Cinderscale Treads',
      slot: 'boots',
      rarity: 'unique',
      isWeapon: false,
      gearClass: 'treads',
      materialTier: 'hide_t6',
      itemLevel,
      enhancementLevel: 0,
      baseStats: { armor: Math.round(10 * floorMult), moveSpeed: 0.65 },
      iconGlyph: '🥾',
      modifiers: [
        { id: `u-${uid}-4`, kind: 'dashFireTrail', category: 'utility', label: 'Dash Leaves a Blazing Fire Trail', value: 1 },
        { id: `u-${uid}-5`, kind: 'dashCooldownPercent', category: 'utility', label: '-30% Dash Cooldown', value: 30 },
      ],
    },
    {
      name: 'Stormchain Grimoire',
      baseType: 'Astralweave Spellbook',
      slot: 'rightHand',
      rarity: 'unique',
      isWeapon: true,
      gearClass: 'spellbook',
      materialTier: 'weave_t6',
      itemLevel,
      enhancementLevel: 0,
      baseStats: { power: Math.round(10 * floorMult) },
      iconGlyph: '🔮',
      modifiers: [
        { id: `u-${uid}-6`, kind: 'chain', category: 'damage', label: 'Projectiles Chain +2 Times', value: 2 },
        { id: `u-${uid}-7`, kind: 'fork', category: 'damage', label: 'Projectiles Fork on Hit', value: 1 },
      ],
    },
    {
      name: 'Aegis of the Ashen King',
      baseType: 'Aetherite Platebody',
      slot: 'body',
      rarity: 'unique',
      isWeapon: false,
      gearClass: 'platebody',
      materialTier: 'metal_t6',
      itemLevel,
      enhancementLevel: 0,
      baseStats: { maxHp: Math.round(45 * floorMult), armor: Math.round(20 * floorMult) },
      iconGlyph: '🦺',
      modifiers: [
        { id: `u-${uid}-8`, kind: 'novaOnHit', category: 'defense', label: 'Trigger Counter-Nova When Hit', value: 1 },
        { id: `u-${uid}-9`, kind: 'aoePercent', category: 'damage', label: '+30% Increased Area of Effect', value: 30 },
      ],
    },
    {
      name: 'Frostveil Crown',
      baseType: 'Aetherite Crown',
      slot: 'helmet',
      rarity: 'unique',
      isWeapon: false,
      gearClass: 'crown',
      materialTier: 'metal_t6',
      itemLevel,
      enhancementLevel: 0,
      baseStats: { maxHp: Math.round(28 * floorMult), armor: Math.round(14 * floorMult) },
      iconGlyph: '👑',
      modifiers: [
        { id: `u-${uid}-10`, kind: 'applyChill', category: 'utility', label: 'Hits Chill Enemies (Slow)', value: 1 },
        { id: `u-${uid}-11`, kind: 'aoePercent', category: 'damage', label: '+28% Increased Area of Effect', value: 28 },
        { id: `u-${uid}-12`, kind: 'damagePercent', category: 'damage', label: '+16% Increased Skill Damage', value: 16 },
      ],
    },
    {
      name: 'Bloodreaver Grips',
      baseType: 'Frostscale Vambraces',
      slot: 'gloves',
      rarity: 'unique',
      isWeapon: false,
      gearClass: 'vambraces',
      materialTier: 'hide_t5',
      itemLevel,
      enhancementLevel: 0,
      baseStats: { power: Math.round(7 * floorMult), armor: Math.round(9 * floorMult) },
      iconGlyph: '🧤',
      modifiers: [
        { id: `u-${uid}-13`, kind: 'lifeOnHit', category: 'defense', label: `Gain +${lgohValue} Life on Hit`, value: lgohValue },
        { id: `u-${uid}-14`, kind: 'pierce', category: 'damage', label: 'Projectiles Pierce +2 Enemies', value: 2 },
      ],
    },
    {
      name: 'Signet of Endless Ash',
      baseType: 'Voidshard Signet',
      slot: 'ring',
      rarity: 'unique',
      isWeapon: false,
      gearClass: 'signet',
      materialTier: 'gem_t6',
      itemLevel,
      enhancementLevel: 0,
      baseStats: { power: Math.round(6 * floorMult), maxHp: Math.round(22 * floorMult) },
      iconGlyph: '💍',
      modifiers: [
        { id: `u-${uid}-15`, kind: 'damagePercent', category: 'damage', label: '+20% Increased Skill Damage', value: 20 },
        { id: `u-${uid}-16`, kind: 'lootRarityPercent', category: 'utility', label: '+30% Increased Item Rarity', value: 30 },
      ],
    },
    {
      name: 'Heart of the Obsidian Core',
      baseType: 'Bloodstone Amulet',
      slot: 'amulet',
      rarity: 'unique',
      isWeapon: false,
      gearClass: 'amulet',
      materialTier: 'gem_t4',
      itemLevel,
      enhancementLevel: 0,
      baseStats: { maxHp: Math.round(36 * floorMult), armor: Math.round(15 * floorMult) },
      iconGlyph: '📿',
      modifiers: [
        { id: `u-${uid}-17`, kind: 'explodeOnDeath', category: 'damage', label: '5% Chance for Enemies to Explode in Fire on Death', value: 1 },
        { id: `u-${uid}-18`, kind: 'lifeOnKill', category: 'defense', label: '+14 Life Restored on Kill', value: 14 },
        { id: `u-${uid}-19`, kind: 'moveSpeedPercent', category: 'utility', label: '+14% Increased Movement Speed', value: 14 },
      ],
    },
  ];

  // Avoid repeating the last 3 dropped Uniques so no single Unique floods the player
  const fresh = presets.filter((p) => !recentUniqueNames.includes(p.name));
  const pool = fresh.length > 0 ? fresh : presets;
  const pick = pool[Math.floor(Math.random() * pool.length)];

  recentUniqueNames.push(pick.name);
  if (recentUniqueNames.length > 3) recentUniqueNames.shift();

  // Roll bonus slot-appropriate modifiers on drop so Uniques always have 5 or 6 affixes
  const targetMods = Math.random() < 0.45 ? 6 : 5;
  const extraCount = Math.max(0, targetMods - pick.modifiers.length);
  const usedKinds = new Set<string>(pick.modifiers.map((m) => m.kind));
  const extraMods =
    extraCount > 0
      ? rollModifiersForSlot(
          pick.slot,
          extraCount,
          undefined,
          usedKinds,
          itemLevel,
          pick.isWeapon,
          pick.isWeapon,
        )
      : [];

  return {
    ...pick,
    id: itemId,
    modifiers: [...pick.modifiers, ...extraMods].slice(0, 6),
  };
}

export interface SalvageReward {
  currencyId: CurrencyId;
  amount: number;
}

/** Deterministic crafting currency yield when salvaging unwanted gear */
export function getSalvageYield(item: EquipmentItem): SalvageReward {
  const enhanceBonus = item.enhancementLevel >= 4 ? 1 : 0;
  switch (item.rarity) {
    case 'unique':
      return { currencyId: 'prayerStone', amount: 1 + enhanceBonus };
    case 'rare':
      return {
        currencyId: item.enhancementLevel >= 2 ? 'transmutationStone' : 'rejuvenationStone',
        amount: 1 + enhanceBonus,
      };
    case 'magic':
      return { currencyId: 'spiritStone', amount: 1 + enhanceBonus };
    default:
      return { currencyId: 'spiritStone', amount: 1 };
  }
}

export function createStarterWeapon(classId: ClassId): EquipmentItem {
  const byClass: Record<
    ClassId,
    {
      name: string;
      baseType: string;
      glyph: string;
      gearClass: EquipmentItem['gearClass'];
      materialTier: EquipmentItem['materialTier'];
    }
  > = {
    ranger: {
      name: 'Worn Ashbark Shortbow',
      baseType: 'Ashbark Shortbow',
      glyph: '🏹',
      gearClass: 'shortbow',
      materialTier: 'wood_t1',
    },
    warrior: {
      name: 'Worn Cuprite Scimitar',
      baseType: 'Cuprite Scimitar',
      glyph: '⚔',
      gearClass: 'scimitar',
      materialTier: 'metal_t1',
    },
    mage: {
      name: 'Apprentice Ashbark Battlestaff',
      baseType: 'Ashbark Battlestaff',
      glyph: '🪄',
      gearClass: 'battlestaff',
      materialTier: 'wood_t1',
    },
  };
  const cfg = byClass[classId];
  const itemId = createItemId();
  return {
    id: itemId,
    name: cfg.name,
    baseType: cfg.baseType,
    slot: 'leftHand',
    rarity: 'magic',
    isWeapon: true,
    gearClass: cfg.gearClass,
    materialTier: cfg.materialTier,
    itemLevel: 1,
    enhancementLevel: 0,
    baseStats: { power: 6 },
    modifiers: [
      {
        id: `start-mod-${itemId}`,
        kind: 'flatPower',
        category: 'damage',
        label: '+3 to Skill Power',
        value: 3,
        tier: 1,
      },
      {
        id: `start-lgoh-${itemId}`,
        kind: 'lifeOnHit',
        category: 'defense',
        label: 'Gain +10 Life on Hit',
        value: 10,
        tier: 1,
      },
    ],
    iconGlyph: cfg.glyph,
  };
}

export function rollRandomCurrency(): CurrencyId {
  const r = Math.random();
  if (r < 0.44) return 'spiritStone';
  if (r < 0.68) return 'rejuvenationStone';
  if (r < 0.86) return 'transmutationStone';
  return 'prayerStone';
}

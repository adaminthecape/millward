import { EMPTY_MAP_MOD_SUMMARY, MAP_MOD_POOL } from '../data/mapMods';
import { REGIONS } from '../data/regions';
import type {
  BossFragmentId,
  CurrencyId,
  CurrencyPouch,
  MapModifier,
  MapModSummary,
  WaystoneItem,
} from '../types';

export interface BossFragmentDefinition {
  id: BossFragmentId;
  name: string;
  glyph: string;
  color: string;
  hexColor: number;
  source: string;
}

export const BOSS_FRAGMENTS: Record<BossFragmentId, BossFragmentDefinition> = {
  emberCrown: {
    id: 'emberCrown',
    name: 'Ember Crown Fragment',
    glyph: '♛',
    color: '#fb923c',
    hexColor: 0xf97316,
    source: 'Campaign Trail · Region III Boss (Ignis Rex)',
  },
  abyssalCore: {
    id: 'abyssalCore',
    name: 'Abyssal Core Fragment',
    glyph: '◈',
    color: '#2dd4bf',
    hexColor: 0x2dd4bf,
    source: 'Sunken Descent · Depth 5 / 10 / 15 Vault Boss',
  },
  voidKey: {
    id: 'voidKey',
    name: 'Void Key Fragment',
    glyph: '⚷',
    color: '#c084fc',
    hexColor: 0xa855f7,
    source: 'Waystone Portals · Tier 3+ Waystone Boss',
  },
};

export const BOSS_FRAGMENT_ORDER: BossFragmentId[] = [
  'emberCrown',
  'abyssalCore',
  'voidKey',
];

const WAYSTONE_PREFIXES = [
  'Ashen',
  'Cinder',
  'Dread',
  'Sunken',
  'Blighted',
  'Obsidian',
  'Ruinous',
  'Echoing',
];

let nextWaystoneUid = 1;

function rollModsForWaystone(
  tier: number,
  targetCount: number,
): { mods: MapModifier[]; summary: MapModSummary } {
  if (targetCount <= 0) {
    return { mods: [], summary: { ...EMPTY_MAP_MOD_SUMMARY } };
  }

  const effectiveFloor = Math.max(2, tier + 1);
  const maxLethality = tier <= 3 ? 2 : tier <= 8 ? 3 : 4;
  const maxDamageMods = tier <= 9 ? 1 : 2;

  const eligible = MAP_MOD_POOL.filter((m) => m.minMapIndex <= effectiveFloor + 2);
  const pool = [...eligible];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const picked: typeof pool = [];
  let usedLethality = 0;
  let usedDamage = 0;

  for (const tpl of pool) {
    if (picked.length >= targetCount) break;
    if (usedLethality + tpl.lethalityCost > maxLethality) continue;
    if (tpl.category === 'damage' && usedDamage >= maxDamageMods) continue;
    picked.push(tpl);
    usedLethality += tpl.lethalityCost;
    if (tpl.category === 'damage') usedDamage++;
  }

  const s: MapModSummary = { ...EMPTY_MAP_MOD_SUMMARY };
  let hpPct = 0;
  let dmgPct = 0;
  let spdPct = 0;
  let telePct = 0;

  for (const tpl of picked) {
    s.quantityBonus += tpl.quantityBonus;
    s.currencyBonus += tpl.currencyBonus;
    s.packSizeBonus += tpl.packSizeBonus;
    const e = tpl.effects;
    if (e.enemyHpPercent) hpPct += e.enemyHpPercent;
    if (e.enemyDamagePercent) dmgPct += e.enemyDamagePercent;
    if (e.enemyDamageReduction) {
      s.enemyDamageReduction = Math.min(0.4, s.enemyDamageReduction + e.enemyDamageReduction);
    }
    if (e.enemySpeedPercent) spdPct += e.enemySpeedPercent;
    if (e.enemyExtraProjectiles) s.enemyExtraProjectiles += e.enemyExtraProjectiles;
    if (e.extraRarePacks) s.extraRarePacks += e.extraRarePacks;
    if (e.enemyUnstoppable) s.enemyUnstoppable = true;
    if (e.enemyHitsApplyBurn) s.enemyHitsApplyBurn = true;
    if (e.enemyHitsApplyChill) s.enemyHitsApplyChill = true;
    if (e.fasterTelegraphsPercent) telePct += e.fasterTelegraphsPercent;
  }

  s.enemyHpMult = 1 + hpPct / 100;
  s.enemyDamageMult = 1 + Math.min(40, dmgPct) / 100;
  s.enemySpeedMult = 1 + spdPct / 100;
  s.telegraphSpeedMult = 1 + telePct / 100;

  const mods: MapModifier[] = picked.map((tpl) => ({
    id: tpl.id,
    name: tpl.name,
    label: tpl.label,
    category: tpl.category,
    quantityBonus: tpl.quantityBonus,
    currencyBonus: tpl.currencyBonus,
    packSizeBonus: tpl.packSizeBonus,
  }));

  return { mods, summary: s };
}

export function generateWaystone(
  rawTier: number,
  forcedRarity?: 'common' | 'magic' | 'rare',
): WaystoneItem {
  const tier = Math.max(1, Math.min(16, Math.round(rawTier)));
  const regionIndex = Math.floor(Math.random() * REGIONS.length);
  const region = REGIONS[regionIndex];

  let rarity: 'common' | 'magic' | 'rare' = forcedRarity ?? 'common';
  if (!forcedRarity) {
    const r = Math.random();
    if (r < 0.25) rarity = 'rare';
    else if (r < 0.72) rarity = 'magic';
    else rarity = 'common';
  }

  const modCount =
    rarity === 'rare' ? (tier >= 6 ? 4 : 3) : rarity === 'magic' ? (Math.random() < 0.5 ? 2 : 1) : 0;
  const { mods, summary } = rollModsForWaystone(tier, modCount);
  const prefix = WAYSTONE_PREFIXES[Math.floor(Math.random() * WAYSTONE_PREFIXES.length)];
  const name =
    rarity === 'common'
      ? `${region.name} Waystone`
      : `${prefix} ${region.name} Waystone`;

  return {
    id: `ws-${nextWaystoneUid++}-${Math.floor(Math.random() * 1e5)}`,
    name,
    tier,
    rarity,
    regionIndex,
    mods,
    summary,
  };
}

export interface WaystoneCraftResult {
  consumed: boolean;
  success: boolean;
  message: string;
}

export function craftWaystone(
  currencyId: CurrencyId,
  ws: WaystoneItem,
  currencies: CurrencyPouch,
  highestUnlockedTier: number,
): WaystoneCraftResult {
  if ((currencies[currencyId] ?? 0) <= 0) {
    return { consumed: false, success: false, message: 'No stones of this type remaining.' };
  }

  if (currencyId === 'spiritStone') {
    const cap = Math.min(16, Math.max(ws.tier, highestUnlockedTier + 1));
    if (ws.tier >= 16) {
      return { consumed: false, success: false, message: 'Waystone is already maximum Tier 16.' };
    }
    if (ws.tier >= cap) {
      return {
        consumed: false,
        success: false,
        message: `Clear a Tier ${highestUnlockedTier} Waystone to unlock Tier ${cap + 1}.`,
      };
    }
    currencies.spiritStone -= 1;
    ws.tier += 1;
    return {
      consumed: true,
      success: true,
      message: `Upgraded Waystone to Tier ${ws.tier}!`,
    };
  }

  if (currencyId === 'transmutationStone') {
    currencies.transmutationStone -= 1;
    ws.rarity = 'rare';
    const modCount = ws.tier >= 8 ? 4 : 3;
    const { mods, summary } = rollModsForWaystone(ws.tier, modCount);
    ws.mods = mods;
    ws.summary = summary;
    return {
      consumed: true,
      success: true,
      message: `Forged Rare Waystone with ${mods.length} modifiers (+${summary.quantityBonus}% Qty)!`,
    };
  }

  if (currencyId === 'rejuvenationStone') {
    if (ws.rarity === 'common') {
      return {
        consumed: false,
        success: false,
        message: 'Common Waystones have no modifiers to reroll. Use a Transmutation Stone first.',
      };
    }
    currencies.rejuvenationStone -= 1;
    const modCount = ws.rarity === 'rare' ? Math.max(3, ws.mods.length) : Math.max(1, ws.mods.length);
    const { mods, summary } = rollModsForWaystone(ws.tier, modCount);
    ws.mods = mods;
    ws.summary = summary;
    return {
      consumed: true,
      success: true,
      message: `Rerolled ${mods.length} Waystone modifiers.`,
    };
  }

  // Prayer Stone: Juices a Waystone to Rare with 5 high-reward modifiers!
  currencies.prayerStone -= 1;
  ws.rarity = 'rare';
  const { mods, summary } = rollModsForWaystone(ws.tier, 5);
  ws.mods = mods;
  ws.summary = summary;
  return {
    consumed: true,
    success: true,
    message: `Blessed Waystone with ${mods.length} modifiers (+${summary.currencyBonus}% Currency)!`,
  };
}

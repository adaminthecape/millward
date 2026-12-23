import type { MapModifier, MapModifierCategory, MapModSummary } from '../types';

interface MapModTemplate {
  id: string;
  name: string;
  label: string;
  category: MapModifierCategory;
  minMapIndex: number;
  lethalityCost: number; // Caps stacked damage mods so maps stay tense without cheap one-shots
  quantityBonus: number; // % extra equipment/drop roll weight
  currencyBonus: number; // % extra currency drop chance
  packSizeBonus: number; // % extra monsters per sector
  effects: {
    enemyHpPercent?: number;
    enemyDamagePercent?: number;
    enemyDamageReduction?: number; // 0..0.35 flat toughness
    enemySpeedPercent?: number;
    enemyExtraProjectiles?: number;
    extraRarePacks?: number;
    enemyUnstoppable?: boolean;
    enemyHitsApplyBurn?: boolean;
    enemyHitsApplyChill?: boolean;
    fasterTelegraphsPercent?: number;
  };
}

export const MAP_MOD_POOL: MapModTemplate[] = [
  // --- Defensive / Toughness Mods ---
  {
    id: 'armored',
    name: 'Armored',
    label: '+38% Monster Maximum Life',
    category: 'defense',
    minMapIndex: 2,
    lethalityCost: 0,
    quantityBonus: 14,
    currencyBonus: 15,
    packSizeBonus: 0,
    effects: { enemyHpPercent: 38 },
  },
  {
    id: 'fortified',
    name: 'Fortified',
    label: 'Monsters take 18% reduced damage',
    category: 'defense',
    minMapIndex: 3,
    lethalityCost: 0,
    quantityBonus: 16,
    currencyBonus: 18,
    packSizeBonus: 0,
    effects: { enemyDamageReduction: 0.18 },
  },
  {
    id: 'unstoppable',
    name: 'Unstoppable',
    label: 'Monsters resist knockback and Chill slows',
    category: 'defense',
    minMapIndex: 4,
    lethalityCost: 0,
    quantityBonus: 12,
    currencyBonus: 14,
    packSizeBonus: 5,
    effects: { enemyUnstoppable: true },
  },

  // --- Tactical / Pack Mods ---
  {
    id: 'swarming',
    name: 'Swarming',
    label: '+30% Monster Pack Size',
    category: 'tactical',
    minMapIndex: 2,
    lethalityCost: 1,
    quantityBonus: 18,
    currencyBonus: 20,
    packSizeBonus: 30,
    effects: {},
  },
  {
    id: 'nemesis',
    name: 'Nemesis',
    label: '+2 Additional Rare Elite Guardians',
    category: 'tactical',
    minMapIndex: 3,
    lethalityCost: 1,
    quantityBonus: 22,
    currencyBonus: 24,
    packSizeBonus: 10,
    effects: { extraRarePacks: 2 },
  },
  {
    id: 'fleetfooted',
    name: 'Fleetfooted',
    label: '+18% Monster Move & Attack Speed',
    category: 'tactical',
    minMapIndex: 3,
    lethalityCost: 1,
    quantityBonus: 16,
    currencyBonus: 18,
    packSizeBonus: 5,
    effects: { enemySpeedPercent: 18, fasterTelegraphsPercent: 12 },
  },
  {
    id: 'splitting',
    name: 'Splitting',
    label: 'Monsters fire +2 Additional Projectiles',
    category: 'tactical',
    minMapIndex: 4,
    lethalityCost: 1,
    quantityBonus: 20,
    currencyBonus: 22,
    packSizeBonus: 0,
    effects: { enemyExtraProjectiles: 2 },
  },
  {
    id: 'chilling',
    name: 'Glacial',
    label: 'Monster hits Chill you (brief slow)',
    category: 'tactical',
    minMapIndex: 4,
    lethalityCost: 1,
    quantityBonus: 14,
    currencyBonus: 16,
    packSizeBonus: 5,
    effects: { enemyHitsApplyChill: true },
  },

  // --- Damage Mods (Strictly Lethality-Capped) ---
  {
    id: 'brutal',
    name: 'Brutal',
    label: '+22% Monster Damage',
    category: 'damage',
    minMapIndex: 2,
    lethalityCost: 2,
    quantityBonus: 20,
    currencyBonus: 22,
    packSizeBonus: 0,
    effects: { enemyDamagePercent: 22 },
  },
  {
    id: 'scorched',
    name: 'Scorched',
    label: '+14% Monster Damage & hits Ignite',
    category: 'damage',
    minMapIndex: 5,
    lethalityCost: 2,
    quantityBonus: 22,
    currencyBonus: 25,
    packSizeBonus: 5,
    effects: { enemyDamagePercent: 14, enemyHitsApplyBurn: true },
  },
];

export const EMPTY_MAP_MOD_SUMMARY: MapModSummary = {
  enemyHpMult: 1,
  enemyDamageMult: 1,
  enemyDamageReduction: 0,
  enemySpeedMult: 1,
  enemyExtraProjectiles: 0,
  extraRarePacks: 0,
  enemyUnstoppable: false,
  enemyHitsApplyBurn: false,
  enemyHitsApplyChill: false,
  telegraphSpeedMult: 1,
  quantityBonus: 0,
  currencyBonus: 0,
  packSizeBonus: 0,
};

/**
 * Roll PoE-style map modifiers scaled to mapIndex with a strict Lethality Cap
 * so higher floors are tense, tactical, and rewarding without cheap one-shots.
 */
export function rollMapModifiers(mapIndex: number): {
  mods: MapModifier[];
  summary: MapModSummary;
} {
  if (mapIndex <= 1) {
    return { mods: [], summary: { ...EMPTY_MAP_MOD_SUMMARY } };
  }

  // Target number of affixes scales smoothly with progression depth
  const targetCount =
    mapIndex <= 2
      ? 1
      : mapIndex <= 4
        ? 2
        : mapIndex <= 7
          ? 3
          : mapIndex <= 12
            ? 4
            : 5;

  // Lethality budget ensures at most 1 damage mod early, or 1 damage + 1-2 tactical late
  const maxLethality = mapIndex <= 4 ? 2 : mapIndex <= 9 ? 3 : 4;
  const maxDamageMods = mapIndex <= 10 ? 1 : 2;

  const eligible = MAP_MOD_POOL.filter((m) => m.minMapIndex <= mapIndex);
  // Shuffle eligible pool
  const pool = [...eligible];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const picked: MapModTemplate[] = [];
  let usedLethality = 0;
  let usedDamageMods = 0;

  for (const tpl of pool) {
    if (picked.length >= targetCount) break;
    if (usedLethality + tpl.lethalityCost > maxLethality) continue;
    if (tpl.category === 'damage' && usedDamageMods >= maxDamageMods) continue;

    picked.push(tpl);
    usedLethality += tpl.lethalityCost;
    if (tpl.category === 'damage') usedDamageMods++;
  }

  const summary = aggregateMapModSummary(picked);
  const mods: MapModifier[] = picked.map((tpl) => ({
    id: tpl.id,
    name: tpl.name,
    label: tpl.label,
    category: tpl.category,
    quantityBonus: tpl.quantityBonus,
    currencyBonus: tpl.currencyBonus,
    packSizeBonus: tpl.packSizeBonus,
  }));

  return { mods, summary };
}

function aggregateMapModSummary(templates: MapModTemplate[]): MapModSummary {
  const s: MapModSummary = { ...EMPTY_MAP_MOD_SUMMARY };
  let hpPct = 0;
  let dmgPct = 0;
  let spdPct = 0;
  let telePct = 0;

  for (const tpl of templates) {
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
  // Hard cap map-mod damage multiplier at +40% so stacked mods never cause unfair one-shots
  s.enemyDamageMult = 1 + Math.min(40, dmgPct) / 100;
  s.enemySpeedMult = 1 + spdPct / 100;
  s.telegraphSpeedMult = 1 + telePct / 100;

  return s;
}

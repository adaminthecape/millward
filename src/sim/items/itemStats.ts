import type {
  BaseStats,
  CombatModifiers,
  EquipmentItem,
  EquipSlot,
  ItemBaseStats,
  ItemModifier,
  ModifierKind,
} from '../types';
import { formatModifierLabel } from './itemData';

/** Maximum player movement speed in tiles/second to keep endgame movement smooth. */
export const MAX_PLAYER_MOVE_SPEED = 11.0;

const BOOLEAN_MOD_KINDS = new Set<ModifierKind>([
  'fork',
  'applyBurn',
  'applyChill',
  'explodeOnDeath',
  'dashFireTrail',
  'novaOnHit',
]);

/** Local weapon power mods are folded into getEnhancedBaseStats().power before enhancement scaling */
const LOCAL_WEAPON_MOD_KINDS = new Set<ModifierKind>([
  'weaponFlatPower',
  'itemPowerPercent',
]);

/** Enhancement multiplier: +10% per Spirit Stone level (+0 = 1.0x, +9 = 1.9x) */
export function getEnhancementMultiplier(level: number): number {
  return 1 + Math.max(0, level) * 0.1;
}

/** Each Spirit Stone level (+1 to +9) boosts an item's base stats by +10% */
export function getEnhancedBaseStats(item: EquipmentItem): ItemBaseStats {
  const mult = getEnhancementMultiplier(item.enhancementLevel);
  let basePower = item.baseStats.power ?? 0;
  if (item.isWeapon) {
    let localFlat = 0;
    let localPct = 0;
    for (const mod of item.modifiers) {
      if (mod.kind === 'weaponFlatPower' || mod.kind === 'flatPower') {
        localFlat += mod.value;
      } else if (mod.kind === 'itemPowerPercent') {
        localPct += mod.value;
      }
    }
    basePower = Math.round((basePower + localFlat) * (1 + localPct / 100));
  }
  return {
    maxHp: item.baseStats.maxHp ? Math.round(item.baseStats.maxHp * mult) : undefined,
    armor: item.baseStats.armor ? Math.round(item.baseStats.armor * mult) : undefined,
    power: basePower > 0 ? Math.round(basePower * mult) : undefined,
    attackSpeed: item.baseStats.attackSpeed
      ? Number((item.baseStats.attackSpeed * mult).toFixed(2))
      : undefined,
    moveSpeed: item.baseStats.moveSpeed
      ? Number((item.baseStats.moveSpeed * mult).toFixed(2))
      : undefined,
  };
}

/** Each Spirit Stone level (+1 to +9) also boosts numeric added modifiers by +10% */
export function getEnhancedModifiers(item: EquipmentItem): ItemModifier[] {
  if (item.enhancementLevel <= 0) return item.modifiers;
  const mult = getEnhancementMultiplier(item.enhancementLevel);
  return item.modifiers.map((mod) => {
    if (BOOLEAN_MOD_KINDS.has(mod.kind)) return mod;
    if (item.isWeapon && (LOCAL_WEAPON_MOD_KINDS.has(mod.kind) || mod.kind === 'flatPower')) {
      return mod;
    }
    const scaled = Math.max(mod.value, Math.round(mod.value * mult));
    if (scaled === mod.value) return mod;
    return {
      ...mod,
      value: scaled,
      label: formatModifierLabel(mod.kind, scaled),
    };
  });
}

export interface AggregatedPlayerBuild {
  stats: BaseStats;
  modifiers: CombatModifiers;
}

export function computePlayerBuild(
  classBase: BaseStats,
  equipped: Record<EquipSlot, EquipmentItem | null>,
): AggregatedPlayerBuild {
  let maxHp = classBase.maxHp;
  let armor = classBase.armor;
  let power = classBase.power;
  let attackSpeed = classBase.attackSpeed;
  let moveSpeed = classBase.moveSpeed;

  let moveSpeedPct = 0;
  let attackSpeedPct = 0;
  let aoePct = 0;
  let dmgPct = 0;
  let dashCdPct = 0;

  const modifiers: CombatModifiers = {
    extraProjectiles: 0,
    extraPierce: 0,
    extraChain: 0,
    forkProjectiles: false,
    aoeMultiplier: 1,
    damageMultiplier: 1,
    cooldownMultiplier: 1,
    dashCooldownMultiplier: 1,
    dashFireTrail: false,
    explodeOnDeath: false,
    triggerNovaOnHit: false,
    hitsApplyBurn: false,
    hitsApplyChill: false,
    lifeOnHit: 0,
    lifeOnKill: 0,
    lootRarityBonus: 0,
  };

  for (const item of Object.values(equipped)) {
    if (!item) continue;
    const base = getEnhancedBaseStats(item);
    if (base.maxHp) maxHp += base.maxHp;
    if (base.armor) armor += base.armor;
    if (base.power) power += base.power;
    if (base.attackSpeed) attackSpeed += base.attackSpeed;
    if (base.moveSpeed) moveSpeed += base.moveSpeed;

    for (const mod of getEnhancedModifiers(item)) {
      switch (mod.kind) {
        case 'extraProjectile':
          modifiers.extraProjectiles += mod.value;
          break;
        case 'pierce':
          modifiers.extraPierce += mod.value;
          break;
        case 'chain':
          modifiers.extraChain += mod.value;
          break;
        case 'fork':
          modifiers.forkProjectiles = true;
          break;
        case 'aoePercent':
          aoePct += mod.value;
          break;
        case 'flatPower':
          if (!item.isWeapon) power += mod.value;
          break;
        case 'weaponFlatPower':
          if (!item.isWeapon) power += mod.value;
          break;
        case 'itemPowerPercent':
          if (!item.isWeapon) dmgPct += mod.value;
          break;
        case 'damagePercent':
          dmgPct += mod.value;
          break;
        case 'attackSpeedPercent':
          attackSpeedPct += mod.value;
          break;
        case 'applyBurn':
          modifiers.hitsApplyBurn = true;
          break;
        case 'applyChill':
          modifiers.hitsApplyChill = true;
          break;
        case 'explodeOnDeath':
          modifiers.explodeOnDeath = true;
          break;
        case 'lifeOnHit':
          modifiers.lifeOnHit += mod.value;
          break;
        case 'lifeOnKill':
          modifiers.lifeOnKill += mod.value;
          break;
        case 'moveSpeedPercent':
          moveSpeedPct += mod.value;
          break;
        case 'dashCooldownPercent':
          dashCdPct += mod.value;
          break;
        case 'dashFireTrail':
          modifiers.dashFireTrail = true;
          break;
        case 'lootRarityPercent':
          modifiers.lootRarityBonus += mod.value;
          break;
        case 'flatHp':
          maxHp += mod.value;
          break;
        case 'flatArmor':
          armor += mod.value;
          break;
        case 'novaOnHit':
          modifiers.triggerNovaOnHit = true;
          break;
      }
    }
  }

  modifiers.aoeMultiplier = 1 + aoePct / 100;
  modifiers.damageMultiplier = 1 + dmgPct / 100;
  attackSpeed = Number((attackSpeed * (1 + attackSpeedPct / 100)).toFixed(2));
  modifiers.cooldownMultiplier = Math.max(0.4, 1 / Math.max(0.8, attackSpeed));
  modifiers.dashCooldownMultiplier = Math.max(0.45, 1 - dashCdPct / 100);
  moveSpeed = Math.min(
    MAX_PLAYER_MOVE_SPEED,
    Number((moveSpeed * (1 + moveSpeedPct / 100)).toFixed(2)),
  );

  return {
    stats: { maxHp, armor, power, attackSpeed, moveSpeed },
    modifiers,
  };
}

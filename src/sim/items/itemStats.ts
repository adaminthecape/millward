import type {
  BaseStats,
  CombatModifiers,
  EquipmentItem,
  EquipSlot,
  ItemBaseStats,
} from '../types';

/** Each Spirit Stone level (+1 to +9) boosts an item's base stats by +12% */
export function getEnhancedBaseStats(item: EquipmentItem): ItemBaseStats {
  const mult = 1 + item.enhancementLevel * 0.12;
  return {
    maxHp: item.baseStats.maxHp ? Math.round(item.baseStats.maxHp * mult) : undefined,
    armor: item.baseStats.armor ? Math.round(item.baseStats.armor * mult) : undefined,
    power: item.baseStats.power ? Math.round(item.baseStats.power * mult) : undefined,
    attackSpeed: item.baseStats.attackSpeed
      ? Number((item.baseStats.attackSpeed * mult).toFixed(2))
      : undefined,
    moveSpeed: item.baseStats.moveSpeed
      ? Number((item.baseStats.moveSpeed * mult).toFixed(2))
      : undefined,
  };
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

    for (const mod of item.modifiers) {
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
          power += mod.value;
          break;
        case 'damagePercent':
          dmgPct += mod.value;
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
  modifiers.cooldownMultiplier = Math.max(0.55, 1 / Math.max(0.8, attackSpeed));
  modifiers.dashCooldownMultiplier = Math.max(0.45, 1 - dashCdPct / 100);
  moveSpeed = Number((moveSpeed * (1 + moveSpeedPct / 100)).toFixed(2));

  return {
    stats: { maxHp, armor, power, attackSpeed, moveSpeed },
    modifiers,
  };
}

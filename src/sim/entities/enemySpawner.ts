import { getRegionForMapIndex } from '../data/regions';
import {
  computeDifficultyScaling,
  HIDDEN_DESCENT_DMG_BASE,
  HIDDEN_DESCENT_HP_BASE,
  HIDDEN_DESCENT_HP_MULT,
} from './difficultyTuning';
import type {
  ChestState,
  EnemyArchetype,
  EnemyModifier,
  EnemyState,
  EnemyTier,
  ObeliskModifier,
  ObeliskRarity,
  OverworldCampDef,
  Vec2,
  WorldMap,
} from '../types';
import { isCellWalkable } from '../world/pathfinding';

interface ArchetypeTemplate {
  name: string;
  spriteId: string;
  hp: number;
  moveSpeed: number;
  damage: number;
  radius: number;
  aggroRange: number;
  attackRange: number;
  attackCooldown: number;
}

const ARCHETYPES: Record<EnemyArchetype, ArchetypeTemplate> = {
  shambler: {
    name: 'Barrow Skeleton',
    spriteId: 'enemy.shambler',
    hp: 20,
    moveSpeed: 2.1,
    damage: 6,
    radius: 0.27,
    aggroRange: 5.8,
    attackRange: 1.05,
    attackCooldown: 1.45,
  },
  archer: {
    name: 'Ashwood Marksman',
    spriteId: 'enemy.archer',
    hp: 16,
    moveSpeed: 1.9,
    damage: 7,
    radius: 0.25,
    aggroRange: 6.8,
    attackRange: 5.6,
    attackCooldown: 2.1,
  },
  skitter: {
    name: 'Crypt Spider',
    spriteId: 'enemy.skitter',
    hp: 15,
    moveSpeed: 2.95,
    damage: 5,
    radius: 0.26,
    aggroRange: 6.4,
    attackRange: 0.95,
    attackCooldown: 1.15,
  },
  hound: {
    name: 'Cinder Hound',
    spriteId: 'enemy.hound',
    hp: 24,
    moveSpeed: 2.85,
    damage: 8,
    radius: 0.28,
    aggroRange: 6.8,
    attackRange: 1.1,
    attackCooldown: 1.25,
  },
  cultist: {
    name: 'Dusk Cultist',
    spriteId: 'enemy.cultist',
    hp: 22,
    moveSpeed: 1.75,
    damage: 9,
    radius: 0.26,
    aggroRange: 7.2,
    attackRange: 6.2,
    attackCooldown: 2.25,
  },
  golem: {
    name: 'Runestone Golem',
    spriteId: 'enemy.golem',
    hp: 72,
    moveSpeed: 1.5,
    damage: 16,
    radius: 0.39,
    aggroRange: 6.0,
    attackRange: 2.15,
    attackCooldown: 2.75,
  },
  brute: {
    name: 'Ironclad Warlord',
    spriteId: 'enemy.brute',
    hp: 58,
    moveSpeed: 1.8,
    damage: 14,
    radius: 0.36,
    aggroRange: 6.5,
    attackRange: 2.1,
    attackCooldown: 2.45,
  },
  boss: {
    name: 'Region Boss',
    spriteId: 'enemy.boss',
    hp: 720,
    moveSpeed: 2.1,
    damage: 24,
    radius: 0.48,
    aggroRange: 8.8,
    attackRange: 5.5,
    attackCooldown: 1.65,
  },
};

const RARE_PREFIXES = ['Dread', 'Cinder', 'Ruin', 'Ashen', 'Grim', 'Hollow'];
const RARE_SUFFIXES = ['Warden', 'Reaver', 'Herald', 'Breaker', 'Stalker'];

export const OBELISK_MODIFIER_POOL: ObeliskModifier[] = [
  {
    id: 'frenzied',
    label: 'Frenzied (+25% Speed, Swift)',
    rarityBonus: 35,
    speedMult: 1.25,
    grantMods: ['swift'],
  },
  {
    id: 'deadly',
    label: 'Deadly (+30% Damage)',
    rarityBonus: 45,
    dmgMult: 1.3,
  },
  {
    id: 'fortified',
    label: 'Fortified (+45% HP, +15% Armor)',
    rarityBonus: 40,
    hpMult: 1.45,
    extraDr: 0.15,
  },
  {
    id: 'volatile',
    label: 'Volatile (Nova & Volley)',
    rarityBonus: 55,
    grantMods: ['nova', 'volley'],
  },
  {
    id: 'swarming',
    label: 'Swarming (+2 Enemies / Wave)',
    rarityBonus: 45,
    extraEnemies: 2,
  },
  {
    id: 'warded',
    label: 'Juggernaut (+35% HP, Unstoppable)',
    rarityBonus: 40,
    hpMult: 1.35,
    grantMods: ['juggernaut'],
  },
  {
    id: 'bloodthirsty',
    label: 'Bloodthirsty (+35% Damage, +15% Speed)',
    rarityBonus: 50,
    dmgMult: 1.35,
    speedMult: 1.15,
  },
  {
    id: 'relentless',
    label: 'Relentless (+25% HP, +20% Speed)',
    rarityBonus: 40,
    hpMult: 1.25,
    speedMult: 1.2,
  },
];

export function rollObeliskModifiers(mapIndex = 1): {
  name: string;
  rarity: ObeliskRarity;
  spawnMult: number;
  modifiers: ObeliskModifier[];
  lootRarityBonus: number;
} {
  const r = Math.random();
  const uniqueChance = Math.min(0.18, 0.08 + mapIndex * 0.01);
  const rareChance = Math.min(0.45, 0.3 + mapIndex * 0.02);
  const rarity: ObeliskRarity =
    r < uniqueChance ? 'unique' : r < uniqueChance + rareChance ? 'rare' : 'magic';

  const modCount = rarity === 'unique' ? 6 : rarity === 'rare' ? 4 : 2;
  const spawnMult = rarity === 'unique' ? 6 : rarity === 'rare' ? 3 : 1.5;
  const name =
    rarity === 'unique'
      ? 'Sovereign Cursed Obelisk'
      : rarity === 'rare'
        ? 'Dreadbound Obelisk'
        : 'Cursed Obelisk';

  const pool = [...OBELISK_MODIFIER_POOL];
  const modifiers: ObeliskModifier[] = [];
  for (let i = 0; i < modCount && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    modifiers.push(pool.splice(idx, 1)[0]);
  }
  const lootRarityBonus =
    modifiers.reduce((sum, m) => sum + m.rarityBonus, 0) +
    (rarity === 'unique' ? 120 : rarity === 'rare' ? 40 : 0);
  return { name, rarity, spawnMult, modifiers, lootRarityBonus };
}

let nextEnemyId = 1;

export function createEnemy(
  archetype: EnemyArchetype,
  tier: EnemyTier,
  pos: Vec2,
  modifiers: EnemyModifier[] = [],
): EnemyState {
  const base = ARCHETYPES[archetype];
  const hpMult = tier === 'boss' ? 1.0 : tier === 'rare' ? 2.6 : tier === 'magic' ? 1.5 : 1.0;
  const dmgMult = tier === 'boss' ? 1.0 : tier === 'rare' ? 1.3 : tier === 'magic' ? 1.15 : 1.0;
  const radiusMult = tier === 'boss' ? 1.1 : tier === 'rare' ? 1.22 : tier === 'magic' ? 1.08 : 1.0;

  const hasSwift = modifiers.includes('swift');
  const hasJuggernaut = modifiers.includes('juggernaut');

  const maxHp = Math.round(base.hp * hpMult * (hasJuggernaut ? 1.25 : 1));
  const moveSpeed = base.moveSpeed * (hasSwift ? 1.22 : 1);
  const damage = Math.round(base.damage * dmgMult);

  let name = base.name;
  if (tier === 'magic') {
    name = `Empowered ${base.name}`;
  } else if (tier === 'rare') {
    const p = RARE_PREFIXES[nextEnemyId % RARE_PREFIXES.length];
    const s = RARE_SUFFIXES[(nextEnemyId * 3) % RARE_SUFFIXES.length];
    name = `${p} ${s}`;
  }

  return {
    id: nextEnemyId++,
    archetype,
    tier,
    name,
    spriteId: base.spriteId,
    modifiers,
    pos: { x: pos.x, y: pos.y },
    vel: { x: 0, y: 0 },
    knockbackVel: { x: 0, y: 0 },
    facingAngle: Math.PI * 0.25,
    radius: base.radius * radiusMult,
    hp: maxHp,
    maxHp,
    damageReduction: 0,
    moveSpeed,
    damage,
    aggroRange: base.aggroRange,
    attackRange: base.attackRange,
    attackCooldown: base.attackCooldown * (hasSwift ? 0.8 : 1),
    attackTimer: 0.4 + Math.random() * 0.5,
    telegraph: null,
    hitFlashTimer: 0,
    chillTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    alerted: false,
    homePos: { x: pos.x, y: pos.y },
    wanderTarget: null,
    wanderTimer: 0.4 + Math.random() * 2.4,
    strafeDir: Math.random() < 0.5 ? -1 : 1,
  };
}

/**
 * Sector-based Threat Budget spawner for randomized SE -> NW maps.
 * - Dead-end detours spawn Ornate Treasure Chests + Magic/Rare guardians.
 * - NW Exit sector spawns a Rare Portal Guardian.
 * - Main path & loop sectors spend a scaling Threat Budget on mixed tiers.
 */
export function spawnMapEncounters(
  map: WorldMap,
  userDifficultyMult = 1.0,
  playerLevel = 1,
): {
  enemies: EnemyState[];
  chests: ChestState[];
} {
  nextEnemyId = 1;
  let nextChestId = 1;
  const enemies: EnemyState[] = [];
  const chests: ChestState[] = [];

  // Safe Sanctuary camp has zero monsters or chests
  if (map.mode === 'sanctuary') {
    return { enemies, chests };
  }

  // Pinnacle Encounter: The Ashen Sovereign + 2 Honor Guards in the Crucible
  if (map.mode === 'pinnacle') {
    const diff = computeDifficultyScaling(userDifficultyMult, undefined, undefined, playerLevel);
    const center = { x: map.width / 2, y: map.height / 2 };
    const sovereign = createEnemy('boss', 'boss', center, ['nova', 'barrage', 'swift']);
    sovereign.name = 'The Ashen Sovereign';
    const depth = Math.max(7, map.mapIndex - 1);
    const hpScale = Math.pow(1.16, depth) * 2.2 * diff.hpMult;
    const dmgScale = Math.pow(1.075, depth) * 1.45 * diff.dmgMult;
    sovereign.maxHp = Math.round(sovereign.maxHp * hpScale);
    sovereign.hp = sovereign.maxHp;
    sovereign.damage = Math.round(sovereign.damage * dmgScale);
    sovereign.damageReduction = Math.min(0.58, 0.28 + diff.extraDr);
    sovereign.aggroRange = 11.5;
    enemies.push(sovereign);

    const guardOffsets: Array<[number, number]> = [
      [-3.2, -2.0],
      [3.2, -2.0],
    ];
    for (const [ox, oy] of guardOffsets) {
      const gPos = { x: center.x + ox, y: center.y + oy };
      const guard = createEnemy('brute', 'rare', gPos, ['nova', 'juggernaut']);
      guard.name = 'Sovereign Oathguard';
      guard.maxHp = Math.round(guard.maxHp * Math.pow(1.16, depth) * 1.35 * diff.hpMult);
      guard.hp = guard.maxHp;
      guard.damage = Math.round(guard.damage * Math.pow(1.075, depth) * 1.15 * diff.dmgMult);
      guard.damageReduction = Math.min(0.58, 0.18 + diff.extraDr);
      enemies.push(guard);
    }

    return { enemies, chests };
  }

  const spawnGroup = (
    center: Vec2,
    archetype: EnemyArchetype,
    tier: EnemyTier,
    count: number,
    modifiers: EnemyModifier[] = [],
    spread = 3.2,
  ) => {
    const baseRadius = ARCHETYPES[archetype].radius;
    for (let i = 0; i < count; i++) {
      const pos = findSpawnSpotNear(map, center, spread, enemies, baseRadius);
      if (pos) {
        enemies.push(createEnemy(archetype, tier, pos, modifiers));
      }
    }
  };

  const depth = Math.max(0, (map.mode === 'descent' ? (map.descentDepth ?? map.mapIndex) : map.mapIndex) - 1);
  const mod = map.modSummary;
  const modeScaling = getModeScaling(map, depth);
  const waystoneTier = map.mode === 'waystone' ? (map.waystoneTier ?? map.mapIndex) : undefined;
  const earlyTier = map.mode === 'campaign' || map.mode === 'descent' ? depth + 1 : undefined;
  const diff = computeDifficultyScaling(userDifficultyMult, waystoneTier, earlyTier, playerLevel);

  const hpScale = modeScaling.hpScale * mod.enemyHpMult * diff.hpMult;
  const dmgScale = modeScaling.dmgScale * mod.enemyDamageMult * diff.dmgMult;
  const totalDr = Math.min(0.55, modeScaling.baseDr + mod.enemyDamageReduction + diff.extraDr);
  const packMult = 1 + mod.packSizeBonus / 100;

  // Helper to roll extra modifiers for Rare elites at deeper floors
  const rollRareMods = (baseMods: EnemyModifier[]): EnemyModifier[] => {
    const out = [...baseMods];
    const pool: EnemyModifier[] = ['swift', 'volley', 'nova', 'juggernaut'];
    const targetMods = map.mapIndex >= 10 ? 3 : map.mapIndex >= 5 ? 2 : out.length;
    while (out.length < targetMods) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (!out.includes(pick)) out.push(pick);
      else break;
    }
    return out;
  };

  let extraRaresLeft = mod.extraRarePacks;

  for (const sector of map.sectors) {
    if (sector.isStart) continue;

    const center = { x: sector.centerTile.x + 0.5, y: sector.centerTile.y + 0.5 };

    if (sector.isExit) {
      if (map.isBossMap) {
        // Region / Descent Vault / Waystone Boss guarding the NW Portal!
        const { region } = getRegionForMapIndex(map.mapIndex);
        const bossPos =
          findSpawnSpotNear(map, { x: center.x + 1.4, y: center.y + 1.4 }, 1.6, enemies, 0.48) ??
          center;
        const boss = createEnemy('boss', 'boss', bossPos, ['nova', 'barrage']);
        boss.name =
          map.mode === 'descent'
            ? `Vault Warden · Depth ${map.descentDepth ?? map.mapIndex}`
            : map.mode === 'waystone'
              ? `Waystone Sovereign · T${map.waystoneTier ?? map.mapIndex}`
              : region.bossName;
        enemies.push(boss);
        spawnGroup(center, 'shambler', 'normal', Math.round(3 * packMult), [], 3.8);

        // Descent Vault Bosses guard an extra Ornate Treasure Cache!
        if (map.mode === 'descent') {
          const vaultChest = findSpawnSpotNear(map, { x: center.x - 1.5, y: center.y - 1.5 }, 1.8, enemies, 0.4);
          if (vaultChest) {
            chests.push({ id: nextChestId++, pos: vaultChest, opened: false, tier: 'ornate' });
          }
        }
      } else {
        // Map 1: Rare Portal Guardian + fodder
        const guardianPos = findSpawnSpotNear(
          map,
          { x: center.x + 1.4, y: center.y + 1.4 },
          1.6,
          enemies,
          0.42,
        );
        if (guardianPos) {
          const elite = createEnemy('brute', 'rare', guardianPos, rollRareMods(['nova', 'swift']));
          enemies.push(elite);
        }
        spawnGroup(center, 'shambler', 'normal', Math.round(3 * packMult), [], 3.6);
      }
      continue;
    }

    if (sector.isDeadEnd) {
      // Rewarding detour: Ornate Chest + Magic/Rare guardian!
      const chestPos = findSpawnSpotNear(map, center, 1.4, enemies, 0.4) ?? center;
      chests.push({
        id: nextChestId++,
        pos: chestPos,
        opened: false,
        tier: 'ornate',
      });

      if (Math.random() < 0.6) {
        spawnGroup(center, 'brute', 'rare', 1, rollRareMods(['nova', 'juggernaut']));
        spawnGroup(center, 'shambler', 'normal', Math.round(2 * packMult));
      } else {
        const emod: EnemyModifier = Math.random() < 0.5 ? 'swift' : 'volley';
        spawnGroup(
          center,
          emod === 'volley' ? 'archer' : 'shambler',
          'magic',
          Math.max(3, Math.round(3 * packMult)),
          [emod],
        );
      }
      continue;
    }

    // Standard sector: spend Threat Budget based on distance from start & pack size mod
    let budget = Math.round(
      (5 + Math.floor(sector.distanceFromStart * 0.85) + Math.min(8, Math.floor(depth * 0.6))) *
        packMult,
    );

    // Occasional standard chest off to the side
    if (Math.random() < 0.28) {
      const chestPos = findSpawnSpotNear(map, center, 2.4, enemies, 0.4);
      if (chestPos) {
        chests.push({
          id: nextChestId++,
          pos: chestPos,
          opened: false,
          tier: 'standard',
        });
      }
    }

    // Nemesis map mod guarantees extra Rare guardians in standard chambers
    const heavyPool: EnemyArchetype[] = ['brute', 'golem'];
    const meleePool: EnemyArchetype[] = ['shambler', 'skitter', 'hound'];
    const rangedPool: EnemyArchetype[] = ['archer', 'cultist'];
    const pickHeavy = () => heavyPool[Math.floor(Math.random() * heavyPool.length)];
    const pickMelee = () => meleePool[Math.floor(Math.random() * meleePool.length)];
    const pickRanged = () => rangedPool[Math.floor(Math.random() * rangedPool.length)];

    if (extraRaresLeft > 0) {
      spawnGroup(center, pickHeavy(), 'rare', 1, rollRareMods(['nova']));
      extraRaresLeft--;
      budget = Math.max(2, budget - 4);
    } else if (budget >= 8 && Math.random() < 0.28) {
      spawnGroup(center, pickHeavy(), 'rare', 1, rollRareMods(['nova']));
      budget -= 6;
    } else if (budget >= 5 && Math.random() < 0.46) {
      const isVolley = Math.random() < 0.5;
      const magicCount = map.mapIndex >= 8 ? 4 : 3;
      spawnGroup(center, isVolley ? pickRanged() : pickMelee(), 'magic', magicCount, [
        isVolley ? 'volley' : 'swift',
      ]);
      budget -= 4;
    }

    const meleeArchetype = pickMelee();
    const rangedArchetype = pickRanged();
    const meleeCount = Math.max(2, Math.min(7, Math.floor(budget * 0.65)));
    spawnGroup(center, meleeArchetype, 'normal', meleeCount);
    const rangedCount = Math.max(0, Math.min(4, Math.floor((budget - meleeCount) * 0.85)));
    if (rangedCount > 0) {
      spawnGroup(center, rangedArchetype, 'normal', rangedCount);
    }
  }

  // Apply unified mode-aware depth + map modifier scaling, with heavy boss scaling
  for (const e of enemies) {
    const isBoss = e.tier === 'boss';
    const isRare = e.tier === 'rare';
    const tierExtraHp = isBoss ? modeScaling.bossHpMult : isRare ? 1.1 : 1.0;
    const tierExtraDmg = isBoss ? modeScaling.bossDmgMult : isRare ? 1.04 : 1.0;
    const tierExtraDr = isBoss ? modeScaling.bossExtraDr : 0;

    e.maxHp = Math.max(1, Math.round(e.maxHp * hpScale * tierExtraHp));
    e.hp = e.maxHp;
    e.damage = Math.max(1, Math.round(e.damage * dmgScale * tierExtraDmg));
    e.damageReduction = Math.min(0.58, totalDr + tierExtraDr);
    if (mod.enemySpeedMult !== 1) {
      e.moveSpeed *= mod.enemySpeedMult;
      e.attackCooldown = Math.max(0.55, e.attackCooldown / mod.enemySpeedMult);
    }
  }

  return { enemies, chests };
}

interface ModeScalingProfile {
  hpScale: number;
  dmgScale: number;
  baseDr: number;
  bossHpMult: number;
  bossDmgMult: number;
  bossExtraDr: number;
}

/**
 * Mode-differentiated power scaling:
 * - Campaign: gentle progression so Regions I–III stay approachable
 * - Waystone: moderate T1–T16 endgame scaling
 * - Sunken Descent: heavy exponential scaling for endless delves
 * - Bosses: scaled significantly harder across all tracks
 */
function getModeScaling(map: WorldMap, depth: number): ModeScalingProfile {
  if (map.mode === 'descent') {
    return {
      hpScale: Math.pow(HIDDEN_DESCENT_HP_BASE, depth) * HIDDEN_DESCENT_HP_MULT,
      dmgScale: Math.pow(HIDDEN_DESCENT_DMG_BASE, depth),
      baseDr: Math.min(0.36, depth * 0.022),
      bossHpMult: 1.9,
      bossDmgMult: 1.38,
      bossExtraDr: 0.12,
    };
  }

  if (map.mode === 'waystone') {
    return {
      hpScale: Math.pow(1.16, depth),
      dmgScale: Math.pow(1.075, depth),
      baseDr: Math.min(0.22, depth * 0.014),
      bossHpMult: 1.75,
      bossDmgMult: 1.32,
      bossExtraDr: 0.12,
    };
  }

  // Campaign Trail (Stages 1–6): light scaling for regular packs, tough region bosses
  return {
    hpScale: Math.pow(1.11, depth),
    dmgScale: Math.pow(1.055, depth),
    baseDr: Math.min(0.08, depth * 0.015),
    bossHpMult: 1.45,
    bossDmgMult: 1.22,
    bossExtraDr: 0.08,
  };
}

function findSpawnSpotNear(
  map: WorldMap,
  center: Vec2,
  spread: number,
  existingEnemies: EnemyState[],
  minRadius = 0.3,
): Vec2 | null {
  // Try preferred wide spacing first, then gently relax if in a tight alcove
  const spacingTiers = [1.25, 0.9, 0.65];

  for (const extraSpace of spacingTiers) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      // Uniform-area disk sampling so enemies spread naturally instead of clumping at center
      const dist = Math.sqrt(Math.random()) * spread;
      const x = center.x + Math.cos(angle) * dist;
      const y = center.y + Math.sin(angle) * dist;
      const tx = Math.floor(x);
      const ty = Math.floor(y);

      // Keep clear of start tile
      const distToStart = Math.hypot(x - (map.startTile.x + 0.5), y - (map.startTile.y + 0.5));
      if (distToStart < 5.0) continue;

      if (
        !isCellWalkable(map, tx, ty) ||
        !isCellWalkable(map, Math.floor(x - 0.34), Math.floor(y - 0.34)) ||
        !isCellWalkable(map, Math.floor(x + 0.34), Math.floor(y + 0.34)) ||
        !isCellWalkable(map, Math.floor(x - 0.34), Math.floor(y + 0.34)) ||
        !isCellWalkable(map, Math.floor(x + 0.34), Math.floor(y - 0.34))
      ) {
        continue;
      }

      // Ensure clear separation from all already-spawned enemies
      let overlaps = false;
      for (const other of existingEnemies) {
        const requiredDist = minRadius + other.radius + extraSpace;
        if (Math.hypot(x - other.pos.x, y - other.pos.y) < requiredDist) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        return { x, y };
      }
    }
  }

  return null;
}

/**
 * Spawn a respawning Overworld enemy camp tagged with `camp.id`.
 * Keeps camp enemies safely separated on walkable tiles around `camp.pos`.
 */
export function spawnOverworldCamp(
  map: WorldMap,
  camp: OverworldCampDef,
  existingEnemies: EnemyState[],
  userDifficultyMult = 1.0,
  playerLevel = 1,
): EnemyState[] {
  const spawned: EnemyState[] = [];
  const all = [...existingEnemies];
  const diff = computeDifficultyScaling(
    userDifficultyMult,
    undefined,
    camp.difficultyTier,
    playerLevel,
  );
  const tierScale = (1 + (camp.difficultyTier - 1) * 0.25) * diff.hpMult;

  const campThemes: EnemyArchetype[][] =
    camp.difficultyTier >= 2
      ? [
          ['golem', 'cultist', 'shambler'],
          ['brute', 'hound', 'archer'],
          ['cultist', 'skitter', 'shambler'],
        ]
      : [
          ['hound', 'skitter', 'archer'],
          ['shambler', 'archer', 'skitter'],
          ['cultist', 'hound', 'shambler'],
        ];
  const themeHash = Array.from(camp.id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const theme = campThemes[themeHash % campThemes.length];

  for (let i = 0; i < camp.count; i++) {
    const isNamedBoss = i === 0 && Boolean(camp.namedRare);
    const isLeader = i === 0 && camp.count >= 4;
    const archetype: EnemyArchetype = isNamedBoss
      ? camp.namedRare!.archetype
      : isLeader
        ? theme[0]
        : theme[(i % (theme.length - 1)) + 1];
    const tier: EnemyTier = isNamedBoss ? 'rare' : isLeader ? 'magic' : 'normal';
    const mods: EnemyModifier[] = isNamedBoss ? ['nova', 'swift'] : [];
    const pos = findSpawnSpotNear(
      map,
      camp.pos,
      Math.max(1.2, camp.radius),
      all,
      0.34,
    );
    if (!pos) continue;

    const enemy = createEnemy(archetype, tier, pos, mods);
    if (isNamedBoss && camp.namedRare) {
      enemy.name = camp.namedRare.name;
    }
    enemy.maxHp = Math.round(enemy.maxHp * tierScale);
    enemy.hp = enemy.maxHp;
    enemy.damage = Math.round(enemy.damage * (1 + (camp.difficultyTier - 1) * 0.16) * diff.dmgMult);
    enemy.campId = camp.id;
    spawned.push(enemy);
    all.push(enemy);
  }

  return spawned;
}

import type {
  EnemyArchetype,
  EnemyModifier,
  EnemyState,
  EnemyTier,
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
    name: 'Ashen Shambler',
    spriteId: 'enemy.shambler',
    hp: 34,
    moveSpeed: 2.75,
    damage: 11,
    radius: 0.27,
    aggroRange: 7.5,
    attackRange: 1.05,
    attackCooldown: 1.15,
  },
  archer: {
    name: 'Cinder Archer',
    spriteId: 'enemy.archer',
    hp: 26,
    moveSpeed: 2.35,
    damage: 12,
    radius: 0.25,
    aggroRange: 9.0,
    attackRange: 6.2,
    attackCooldown: 1.75,
  },
  brute: {
    name: 'Stonebound Brute',
    spriteId: 'enemy.brute',
    hp: 82,
    moveSpeed: 2.1,
    damage: 22,
    radius: 0.36,
    aggroRange: 8.0,
    attackRange: 2.1,
    attackCooldown: 2.2,
  },
};

const RARE_PREFIXES = ['Dread', 'Cinder', 'Ruin', 'Ashen', 'Grim', 'Hollow'];
const RARE_SUFFIXES = ['Warden', 'Reaver', 'Herald', 'Breaker', 'Stalker'];

let nextEnemyId = 1;

export function createEnemy(
  archetype: EnemyArchetype,
  tier: EnemyTier,
  pos: Vec2,
  modifiers: EnemyModifier[] = [],
): EnemyState {
  const base = ARCHETYPES[archetype];
  const hpMult = tier === 'rare' ? 3.2 : tier === 'magic' ? 1.65 : 1.0;
  const dmgMult = tier === 'rare' ? 1.45 : tier === 'magic' ? 1.2 : 1.0;
  const radiusMult = tier === 'rare' ? 1.22 : tier === 'magic' ? 1.08 : 1.0;

  const hasSwift = modifiers.includes('swift');
  const hasJuggernaut = modifiers.includes('juggernaut');

  const maxHp = Math.round(base.hp * hpMult * (hasJuggernaut ? 1.35 : 1));
  const moveSpeed = base.moveSpeed * (hasSwift ? 1.32 : 1);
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
  };
}

interface PackSpec {
  center: Vec2;
  archetype: EnemyArchetype;
  tier: EnemyTier;
  count: number;
  modifiers?: EnemyModifier[];
}

/**
 * Populate the starter Ashen Courtyard with Normal packs (fodder),
 * Magic packs (blue), and Rare Elites (yellow) progressing toward the NW portal.
 */
export function spawnStarterEnemies(map: WorldMap): EnemyState[] {
  nextEnemyId = 1;
  const enemies: EnemyState[] = [];

  const packs: PackSpec[] = [
    // South-center courtyard warm-up pack (Normal fodder)
    { center: { x: 13.5, y: 23.5 }, archetype: 'shambler', tier: 'normal', count: 4 },
    // Mid-east chamber (Normal Shamblers + Archers)
    { center: { x: 22.5, y: 18.5 }, archetype: 'shambler', tier: 'normal', count: 4 },
    { center: { x: 24.5, y: 15.0 }, archetype: 'archer', tier: 'normal', count: 3 },
    // Southwest alcove (Magic Swift pack)
    {
      center: { x: 5.5, y: 23.5 },
      archetype: 'shambler',
      tier: 'magic',
      count: 3,
      modifiers: ['swift'],
    },
    // Central crossroads (Normal fodder + Archers)
    { center: { x: 15.5, y: 17.5 }, archetype: 'shambler', tier: 'normal', count: 5 },
    { center: { x: 9.5, y: 14.5 }, archetype: 'archer', tier: 'normal', count: 3 },
    // Mid-west hall (Rare Elite Brute with Nova!)
    {
      center: { x: 6.5, y: 10.5 },
      archetype: 'brute',
      tier: 'rare',
      count: 1,
      modifiers: ['nova', 'juggernaut'],
    },
    // Mid-east upper hall (Magic Volley Archers)
    {
      center: { x: 19.5, y: 10.5 },
      archetype: 'archer',
      tier: 'magic',
      count: 3,
      modifiers: ['volley'],
    },
    // Upper-east chamber (Normal pack)
    { center: { x: 21.5, y: 5.5 }, archetype: 'shambler', tier: 'normal', count: 5 },
    // Upper-center corridor (Normal Brute + Archers)
    { center: { x: 11.5, y: 5.5 }, archetype: 'brute', tier: 'normal', count: 2 },
    { center: { x: 13.5, y: 2.5 }, archetype: 'archer', tier: 'normal', count: 3 },
    // Northwest Portal Guardian (Rare Elite Brute + 2 Shamblers)
    {
      center: { x: 4.5, y: 3.5 },
      archetype: 'brute',
      tier: 'rare',
      count: 1,
      modifiers: ['nova', 'swift'],
    },
    { center: { x: 5.5, y: 2.5 }, archetype: 'shambler', tier: 'normal', count: 2 },
  ];

  for (const pack of packs) {
    for (let i = 0; i < pack.count; i++) {
      const pos = findSpawnSpotNear(map, pack.center, i === 0 ? 0 : 1.6);
      if (pos) {
        enemies.push(createEnemy(pack.archetype, pack.tier, pos, pack.modifiers ?? []));
      }
    }
  }

  return enemies;
}

function findSpawnSpotNear(map: WorldMap, center: Vec2, spread: number): Vec2 | null {
  for (let attempt = 0; attempt < 16; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = attempt === 0 ? 0 : Math.random() * spread;
    const x = center.x + Math.cos(angle) * dist;
    const y = center.y + Math.sin(angle) * dist;
    const tx = Math.floor(x);
    const ty = Math.floor(y);

    // Keep clear of start tile
    const distToStart = Math.hypot(x - (map.startTile.x + 0.5), y - (map.startTile.y + 0.5));
    if (distToStart < 4.5) continue;

    if (
      isCellWalkable(map, tx, ty) &&
      isCellWalkable(map, Math.floor(x - 0.3), Math.floor(y - 0.3)) &&
      isCellWalkable(map, Math.floor(x + 0.3), Math.floor(y + 0.3))
    ) {
      return { x, y };
    }
  }
  return null;
}

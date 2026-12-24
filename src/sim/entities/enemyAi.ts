import type {
  EnemyState,
  EntityAnimName,
  PlayerState,
  ProjectileState,
  Vec2,
  WorldMap,
} from '../types';
import { isCellWalkable } from '../world/pathfinding';

export interface EnemyAiContext {
  map: WorldMap;
  player: PlayerState;
  enemies: EnemyState[];
  nextId: () => number;
  spawnEnemyProjectile: (proj: ProjectileState) => void;
  damagePlayer: (amount: number, sourcePos: Vec2) => void;
  damageEnemy: (enemy: EnemyState, amount: number, isBurn?: boolean) => void;
  spawnBurst: (pos: Vec2, color: number, count: number, speed?: number) => void;
}

function triggerEnemyAnim(enemy: EnemyState, clip: EntityAnimName): void {
  enemy.animTrigger = {
    clip,
    seq: (enemy.animTrigger?.seq ?? 0) + 1,
  };
}

function canEnemyStandAt(map: WorldMap, x: number, y: number, r: number): boolean {
  const minX = Math.floor(x - r);
  const maxX = Math.floor(x + r);
  const minY = Math.floor(y - r);
  const maxY = Math.floor(y + r);

  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (!isCellWalkable(map, tx, ty)) return false;
    }
  }
  return true;
}

function moveEnemyWithCollision(
  map: WorldMap,
  enemy: EnemyState,
  dx: number,
  dy: number,
): void {
  const nextX = enemy.pos.x + dx;
  if (canEnemyStandAt(map, nextX, enemy.pos.y, enemy.radius)) {
    enemy.pos.x = nextX;
  }
  const nextY = enemy.pos.y + dy;
  if (canEnemyStandAt(map, enemy.pos.x, nextY, enemy.radius)) {
    enemy.pos.y = nextY;
  }
}

/** Enemies beyond this tile radius from the player sleep (skip AI/separation) unless already alerted or burning */
const ACTIVE_AI_RADIUS = 26;
const ACTIVE_AI_RADIUS_SQ = ACTIVE_AI_RADIUS * ACTIVE_AI_RADIUS;
const SPATIAL_CELL_SIZE = 3;

export function updateEnemies(dt: number, ctx: EnemyAiContext): void {
  const { player, enemies, map } = ctx;

  // 1. Collect active enemies within simulation radius & insert into a lightweight spatial hash grid
  const activeEnemies: EnemyState[] = [];
  const grid = new Map<number, EnemyState[]>();
  const px = player.pos.x;
  const py = player.pos.y;

  for (const enemy of enemies) {
    if (enemy.hp <= 0) continue;

    const dx = px - enemy.pos.x;
    const dy = py - enemy.pos.y;
    const distSq = dx * dx + dy * dy;

    const isActive =
      distSq <= ACTIVE_AI_RADIUS_SQ ||
      enemy.alerted ||
      enemy.burnTimer > 0 ||
      enemy.telegraph !== null;

    if (!isActive) {
      enemy.vel.x = 0;
      enemy.vel.y = 0;
      continue;
    }

    activeEnemies.push(enemy);
    const gx = Math.floor(enemy.pos.x / SPATIAL_CELL_SIZE);
    const gy = Math.floor(enemy.pos.y / SPATIAL_CELL_SIZE);
    const cellKey = ((gx + 2048) << 12) | (gy + 2048);
    let bucket = grid.get(cellKey);
    if (!bucket) {
      bucket = [];
      grid.set(cellKey, bucket);
    }
    bucket.push(enemy);
  }

  // 2. Tick only active enemies using O(1) spatial-hash neighbor separation
  for (const enemy of activeEnemies) {
    if (enemy.hp <= 0) continue;

    // Timers
    if (enemy.hitFlashTimer > 0) enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
    if (enemy.chillTimer > 0) enemy.chillTimer = Math.max(0, enemy.chillTimer - dt);
    if (enemy.attackTimer > 0) enemy.attackTimer = Math.max(0, enemy.attackTimer - dt);

    // Burn DoT
    if (enemy.burnTimer > 0) {
      enemy.burnTimer = Math.max(0, enemy.burnTimer - dt);
      ctx.damageEnemy(enemy, enemy.burnDps * dt, true);
      if (enemy.hp <= 0) continue;
    }

    // Knockback decay (Unstoppable map mod resists knockback heavily)
    const kbMag = Math.hypot(enemy.knockbackVel.x, enemy.knockbackVel.y);
    if (kbMag > 0.05) {
      const kbFactor = map.modSummary.enemyUnstoppable ? 0.15 : 1.0;
      moveEnemyWithCollision(
        map,
        enemy,
        enemy.knockbackVel.x * dt * kbFactor,
        enemy.knockbackVel.y * dt * kbFactor,
      );
      const decay = Math.exp(-10 * dt);
      enemy.knockbackVel.x *= decay;
      enemy.knockbackVel.y *= decay;
    }

    if (player.isDead) {
      enemy.telegraph = null;
      enemy.vel = { x: 0, y: 0 };
      continue;
    }

    const dx = px - enemy.pos.x;
    const dy = py - enemy.pos.y;
    const dist = Math.hypot(dx, dy);

    // De-aggro if player pulled an enemy way too far away on a massive 4x map
    if (enemy.alerted && enemy.tier !== 'boss' && dist > 32) {
      enemy.alerted = false;
      enemy.telegraph = null;
      enemy.vel = { x: 0, y: 0 };
      continue;
    }

    // Handle active telegraphed attack (Brute slam / Rare Elite nova)
    if (enemy.telegraph) {
      enemy.vel = { x: 0, y: 0 };
      enemy.telegraph.elapsed += dt;
      if (enemy.telegraph.elapsed >= enemy.telegraph.duration) {
        const tg = enemy.telegraph;
        const hitDist = Math.hypot(
          player.pos.x - tg.targetPos.x,
          player.pos.y - tg.targetPos.y,
        );
        ctx.spawnBurst(tg.targetPos, 0xef4444, 16, 4.6);
        if (hitDist <= tg.radius + player.radius) {
          ctx.damagePlayer(tg.damage, tg.targetPos);
        }
        triggerEnemyAnim(enemy, 'attack_lunge');
        enemy.telegraph = null;
        enemy.attackTimer = enemy.attackCooldown;
      }
      continue;
    }

    // Soft separation from neighboring enemies via 3x3 spatial hash lookup (O(1) instead of O(N))
    let sepX = 0;
    let sepY = 0;
    const gx = Math.floor(enemy.pos.x / SPATIAL_CELL_SIZE);
    const gy = Math.floor(enemy.pos.y / SPATIAL_CELL_SIZE);
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const bucket = grid.get(((gx + ox + 2048) << 12) | (gy + oy + 2048));
        if (!bucket) continue;
        for (const other of bucket) {
          if (other === enemy || other.hp <= 0) continue;
          let sx = enemy.pos.x - other.pos.x;
          let sy = enemy.pos.y - other.pos.y;
          let sDist = Math.hypot(sx, sy);
          const minDist = enemy.radius + other.radius + (enemy.alerted ? 0.28 : 0.45);
          if (sDist < minDist) {
            if (sDist < 0.001) {
              // Deterministic tie-breaker if two enemies ever share exact coordinates
              const ang = (enemy.id * 2.39996) % (Math.PI * 2);
              sx = Math.cos(ang);
              sy = Math.sin(ang);
              sDist = 1;
            }
            const push = (minDist - sDist) / minDist;
            const strength = enemy.alerted ? 2.6 : 1.6;
            sepX += (sx / sDist) * push * strength;
            sepY += (sy / sDist) * push * strength;
          }
        }
      }
    }

    // Aggro check (direct proximity or alerted nearby packmate)
    if (!enemy.alerted && dist <= enemy.aggroRange) {
      enemy.alerted = true;
      enemy.wanderTarget = null;
    }

    if (!enemy.alerted) {
      updateIdleWander(enemy, dt, map, sepX, sepY);
      continue;
    }

    enemy.facingAngle = Math.atan2(dy, dx);
    const speedMult =
      enemy.chillTimer > 0 ? (map.modSummary.enemyUnstoppable ? 0.85 : 0.52) : 1.0;

    // Attack or chase with subtle organic flanking weave
    if (dist <= enemy.attackRange && enemy.attackTimer <= 0) {
      performEnemyAttack(enemy, dx, dy, dist, ctx);
      enemy.vel = { x: 0, y: 0 };
    } else if (dist > enemy.attackRange * 0.85) {
      const nx = dx / Math.max(dist, 0.001);
      const ny = dy / Math.max(dist, 0.001);
      // Slight lateral weave so packs fan out naturally instead of marching single-file
      const weaveWeight = Math.min(0.28, Math.max(0, (dist - 1.8) * 0.08));
      const perpX = -ny * enemy.strafeDir * weaveWeight;
      const perpY = nx * enemy.strafeDir * weaveWeight;
      const dirX = nx + perpX;
      const dirY = ny + perpY;
      const dirLen = Math.hypot(dirX, dirY) || 1;
      const vx = ((dirX / dirLen) * enemy.moveSpeed + sepX) * speedMult;
      const vy = ((dirY / dirLen) * enemy.moveSpeed + sepY) * speedMult;
      moveEnemyWithCollision(map, enemy, vx * dt, vy * dt);
      enemy.vel = { x: vx, y: vy };
    } else {
      // Hold spacing (mostly archers) while still applying gentle separation
      moveEnemyWithCollision(map, enemy, sepX * dt, sepY * dt);
      enemy.vel = { x: sepX, y: sepY };
    }
  }
}

/**
 * Organic idle roaming around an enemy's home territory so the dungeon feels alive:
 * alternates between short pauses and unhurried strolls within ~2.8 tiles of homePos.
 */
function updateIdleWander(
  enemy: EnemyState,
  dt: number,
  map: WorldMap,
  sepX: number,
  sepY: number,
): void {
  enemy.wanderTimer -= dt;

  if (enemy.wanderTarget) {
    const wdx = enemy.wanderTarget.x - enemy.pos.x;
    const wdy = enemy.wanderTarget.y - enemy.pos.y;
    const wDist = Math.hypot(wdx, wdy);

    if (wDist < 0.25 || enemy.wanderTimer <= 0) {
      // Reached stroll point or timed out -> pause and look around
      enemy.wanderTarget = null;
      enemy.wanderTimer = 1.2 + Math.random() * 2.6;
      enemy.vel = { x: 0, y: 0 };
    } else {
      const wanderSpeed = enemy.moveSpeed * (enemy.archetype === 'boss' ? 0.28 : 0.4);
      const vx = (wdx / wDist) * wanderSpeed + sepX;
      const vy = (wdy / wDist) * wanderSpeed + sepY;
      const prevX = enemy.pos.x;
      const prevY = enemy.pos.y;
      moveEnemyWithCollision(map, enemy, vx * dt, vy * dt);
      enemy.facingAngle = Math.atan2(vy, vx);
      enemy.vel = { x: vx, y: vy };

      // If blocked by a wall/pillar, abort stroll early
      if (Math.hypot(enemy.pos.x - prevX, enemy.pos.y - prevY) < wanderSpeed * dt * 0.15) {
        enemy.wanderTarget = null;
        enemy.wanderTimer = 0.8 + Math.random() * 1.4;
        enemy.vel = { x: 0, y: 0 };
      }
      return;
    }
  }

  // While paused, still apply gentle separation if another strolling monster bumps nearby
  if (Math.hypot(sepX, sepY) > 0.05) {
    moveEnemyWithCollision(map, enemy, sepX * dt, sepY * dt);
    enemy.vel = { x: sepX, y: sepY };
  } else {
    enemy.vel = { x: 0, y: 0 };
  }

  // Pick a new nearby walkable stroll point around homePos when pause ends
  if (enemy.wanderTimer <= 0) {
    const roamRadius = enemy.archetype === 'boss' ? 1.8 : 2.8;
    let picked: Vec2 | null = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const r = 0.8 + Math.random() * (roamRadius - 0.8);
      const tx = enemy.homePos.x + Math.cos(ang) * r;
      const ty = enemy.homePos.y + Math.sin(ang) * r;
      if (canEnemyStandAt(map, tx, ty, enemy.radius + 0.12)) {
        picked = { x: tx, y: ty };
        break;
      }
    }
    enemy.wanderTarget = picked;
    enemy.wanderTimer = picked ? 2.0 + Math.random() * 2.5 : 1.0 + Math.random() * 1.5;
  }
}

function performEnemyAttack(
  enemy: EnemyState,
  dx: number,
  dy: number,
  dist: number,
  ctx: EnemyAiContext,
): void {
  const angle = Math.atan2(dy, dx);
  const mod = ctx.map.modSummary;
  const teleDiv = mod.telegraphSpeedMult || 1;
  const extraProj = mod.enemyExtraProjectiles || 0;

  // Region Boss alternates between heavy telegraphed Slam/Nova and a Barrage!
  if (enemy.archetype === 'boss') {
    if (dist < 3.4 || Math.random() < 0.55) {
      const isNova = dist < 2.8;
      enemy.telegraph = {
        kind: 'circle',
        targetPos: isNova ? { ...enemy.pos } : { ...ctx.player.pos },
        radius: isNova ? 3.1 : 2.15,
        elapsed: 0,
        duration: Math.max(0.65, 0.95 / teleDiv),
        damage: Math.round(enemy.damage * 1.35),
      };
    } else {
      const count = 5 + extraProj;
      const spread = 0.72 + extraProj * 0.1;
      for (let i = 0; i < count; i++) {
        const offset = (i / (count - 1) - 0.5) * spread;
        const a = angle + offset;
        ctx.spawnEnemyProjectile({
          id: ctx.nextId(),
          owner: 'enemy',
          pos: {
            x: enemy.pos.x + Math.cos(a) * 0.55,
            y: enemy.pos.y + Math.sin(a) * 0.55,
          },
          vel: { x: Math.cos(a) * 6.4, y: Math.sin(a) * 6.4 },
          radius: 0.24,
          damage: Math.round(enemy.damage * 0.85),
          color: 0xf97316,
          life: 0,
          maxLife: 2.0,
          pierceLeft: 0,
          chainLeft: 0,
          canFork: false,
          hitIds: new Set(),
          tags: ['projectile'],
        });
      }
      triggerEnemyAnim(enemy, 'cast');
      enemy.attackTimer = enemy.attackCooldown;
    }
    return;
  }

  // Rare/Elite Nova, Brute slam, or Runestone Golem quake uses a clear crimson ground telegraph!
  if (
    enemy.archetype === 'brute' ||
    enemy.archetype === 'golem' ||
    enemy.modifiers.includes('nova')
  ) {
    const isNova = enemy.modifiers.includes('nova') && dist < 3.2;
    const baseDur =
      enemy.archetype === 'golem'
        ? 1.15
        : enemy.modifiers.includes('swift')
          ? 0.85
          : 1.05;
    enemy.telegraph = {
      kind: 'circle',
      targetPos: isNova ? { ...enemy.pos } : { ...ctx.player.pos },
      radius: isNova ? 2.4 : enemy.archetype === 'golem' ? 1.95 : 1.65,
      elapsed: 0,
      duration: Math.max(0.6, baseDur / teleDiv),
      damage: Math.round(enemy.damage * 1.2),
    };
    return;
  }

  if (enemy.archetype === 'archer' || enemy.archetype === 'cultist') {
    const isCultist = enemy.archetype === 'cultist';
    const baseCount = enemy.modifiers.includes('volley') ? 3 : 1;
    const count = baseCount + extraProj;
    const spread = count > 1 ? 0.28 + (count - 1) * 0.08 : 0;
    const speed = isCultist ? 4.9 : 5.8;
    const projColor = isCultist
      ? enemy.tier === 'magic'
        ? 0x38bdf8
        : 0xc084fc
      : enemy.tier === 'magic'
        ? 0x60a5fa
        : 0xf87171;
    for (let i = 0; i < count; i++) {
      const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * spread;
      const a = angle + offset;
      ctx.spawnEnemyProjectile({
        id: ctx.nextId(),
        owner: 'enemy',
        pos: {
          x: enemy.pos.x + Math.cos(a) * 0.35,
          y: enemy.pos.y + Math.sin(a) * 0.35,
        },
        vel: { x: Math.cos(a) * speed, y: Math.sin(a) * speed },
        radius: isCultist ? 0.24 : 0.2,
        damage: enemy.damage,
        color: projColor,
        life: 0,
        maxLife: isCultist ? 2.1 : 1.8,
        pierceLeft: 0,
        chainLeft: 0,
        canFork: false,
        hitIds: new Set(),
        tags: ['projectile'],
      });
    }
    triggerEnemyAnim(enemy, isCultist ? 'cast' : 'attack_lunge');
    enemy.attackTimer = enemy.attackCooldown;
    return;
  }

  // Shambler quick melee swipe
  ctx.damagePlayer(enemy.damage, enemy.pos);
  triggerEnemyAnim(enemy, 'attack_lunge');
  enemy.attackTimer = enemy.attackCooldown;
}

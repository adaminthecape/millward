import type {
  EnemyState,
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

export function updateEnemies(dt: number, ctx: EnemyAiContext): void {
  const { player, enemies, map } = ctx;

  for (const enemy of enemies) {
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

    // Knockback decay
    const kbMag = Math.hypot(enemy.knockbackVel.x, enemy.knockbackVel.y);
    if (kbMag > 0.05) {
      moveEnemyWithCollision(map, enemy, enemy.knockbackVel.x * dt, enemy.knockbackVel.y * dt);
      const decay = Math.exp(-10 * dt);
      enemy.knockbackVel.x *= decay;
      enemy.knockbackVel.y *= decay;
    }

    if (player.isDead) {
      enemy.telegraph = null;
      enemy.vel = { x: 0, y: 0 };
      continue;
    }

    const dx = player.pos.x - enemy.pos.x;
    const dy = player.pos.y - enemy.pos.y;
    const dist = Math.hypot(dx, dy);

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
        enemy.telegraph = null;
        enemy.attackTimer = enemy.attackCooldown;
      }
      continue;
    }

    // Aggro check
    if (!enemy.alerted && dist <= enemy.aggroRange) {
      enemy.alerted = true;
    }
    if (!enemy.alerted) continue;

    enemy.facingAngle = Math.atan2(dy, dx);
    const speedMult = enemy.chillTimer > 0 ? 0.52 : 1.0;

    // Soft separation from neighboring enemies so packs don't stack into 1 pixel
    let sepX = 0;
    let sepY = 0;
    for (const other of enemies) {
      if (other === enemy || other.hp <= 0) continue;
      const sx = enemy.pos.x - other.pos.x;
      const sy = enemy.pos.y - other.pos.y;
      const sDist = Math.hypot(sx, sy);
      const minDist = enemy.radius + other.radius + 0.15;
      if (sDist > 0.001 && sDist < minDist) {
        const push = (minDist - sDist) / minDist;
        sepX += (sx / sDist) * push * 2.2;
        sepY += (sy / sDist) * push * 2.2;
      }
    }

    // Attack or chase
    if (dist <= enemy.attackRange && enemy.attackTimer <= 0) {
      performEnemyAttack(enemy, dx, dy, dist, ctx);
      enemy.vel = { x: 0, y: 0 };
    } else if (dist > enemy.attackRange * 0.85) {
      const nx = dx / Math.max(dist, 0.001);
      const ny = dy / Math.max(dist, 0.001);
      const vx = (nx * enemy.moveSpeed + sepX) * speedMult;
      const vy = (ny * enemy.moveSpeed + sepY) * speedMult;
      moveEnemyWithCollision(map, enemy, vx * dt, vy * dt);
      enemy.vel = { x: vx, y: vy };
    } else {
      // Hold spacing (mostly archers) while still applying gentle separation
      moveEnemyWithCollision(map, enemy, sepX * dt, sepY * dt);
      enemy.vel = { x: 0, y: 0 };
    }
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

  // Region Boss alternates between heavy telegraphed Slam/Nova and a 5-bolt Barrage!
  if (enemy.archetype === 'boss') {
    if (dist < 3.4 || Math.random() < 0.55) {
      const isNova = dist < 2.8;
      enemy.telegraph = {
        kind: 'circle',
        targetPos: isNova ? { ...enemy.pos } : { ...ctx.player.pos },
        radius: isNova ? 3.1 : 2.15,
        elapsed: 0,
        duration: 0.95,
        damage: Math.round(enemy.damage * 1.35),
      };
    } else {
      const count = 5;
      const spread = 0.72;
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
      enemy.attackTimer = enemy.attackCooldown;
    }
    return;
  }

  // Rare/Elite Nova or Brute heavy slam uses a clear crimson ground telegraph!
  if (enemy.archetype === 'brute' || enemy.modifiers.includes('nova')) {
    const isNova = enemy.modifiers.includes('nova') && dist < 3.2;
    enemy.telegraph = {
      kind: 'circle',
      targetPos: isNova ? { ...enemy.pos } : { ...ctx.player.pos },
      radius: isNova ? 2.4 : 1.65,
      elapsed: 0,
      duration: enemy.modifiers.includes('swift') ? 0.85 : 1.05,
      damage: Math.round(enemy.damage * 1.2),
    };
    return;
  }

  if (enemy.archetype === 'archer') {
    const count = enemy.modifiers.includes('volley') ? 3 : 1;
    const spread = 0.32;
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
        vel: { x: Math.cos(a) * 5.8, y: Math.sin(a) * 5.8 },
        radius: 0.2,
        damage: enemy.damage,
        color: enemy.tier === 'magic' ? 0x60a5fa : 0xf87171,
        life: 0,
        maxLife: 1.8,
        pierceLeft: 0,
        chainLeft: 0,
        canFork: false,
        hitIds: new Set(),
        tags: ['projectile'],
      });
    }
    enemy.attackTimer = enemy.attackCooldown;
    return;
  }

  // Shambler quick melee swipe
  ctx.damagePlayer(enemy.damage, enemy.pos);
  enemy.attackTimer = enemy.attackCooldown;
}

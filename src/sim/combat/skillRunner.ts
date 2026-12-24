import { CLASS_BY_ID } from '../data/classes';
import type {
  AoEZoneState,
  CombatModifiers,
  EnemyState,
  InputIntent,
  ParticleState,
  PlayerState,
  ProjectileState,
  SkillSlotKey,
  Vec2,
} from '../types';

export interface SkillContext {
  player: PlayerState;
  enemies: EnemyState[];
  modifiers: CombatModifiers;
  nextId: () => number;
  spawnProjectile: (proj: ProjectileState) => void;
  spawnAoE: (aoe: AoEZoneState) => void;
  spawnBurst: (pos: Vec2, color: number, count: number, speed?: number) => void;
  dashMove: (dx: number, dy: number, distance: number) => void;
}

export const DEFAULT_MODIFIERS: CombatModifiers = {
  extraProjectiles: 0,
  extraPierce: 0,
  extraChain: 0,
  forkProjectiles: false,
  aoeMultiplier: 1.0,
  damageMultiplier: 1.0,
  cooldownMultiplier: 1.0,
  dashCooldownMultiplier: 1.0,
  dashFireTrail: false,
  explodeOnDeath: false,
  triggerNovaOnHit: false,
  hitsApplyBurn: false,
  hitsApplyChill: false,
  lifeOnHit: 0,
  lifeOnKill: 0,
  lootRarityBonus: 0,
};

function normalizeAngleDiff(a: number, b: number): number {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Resolve aim angle & target point with first-class controller support:
 * - Mouse & Keyboard: aims directly toward mouse world tile.
 * - Gamepad: Right Stick override (with gentle ±15° magnetism), or forward-cone (±45°) soft auto-target.
 */
export function resolveAim(
  player: PlayerState,
  enemies: EnemyState[],
  intent: InputIntent,
  slot?: SkillSlotKey,
): { angle: number; targetPos: Vec2 } {
  if (intent.mode === 'keyboard' && intent.mouseWorldPos) {
    const dx = intent.mouseWorldPos.x - player.pos.x;
    const dy = intent.mouseWorldPos.y - player.pos.y;
    const dist = Math.hypot(dx, dy);
    const angle = dist > 0.05 ? Math.atan2(dy, dx) : player.facingAngle;
    const clampedDist = Math.min(dist, 7.5);
    return {
      angle,
      targetPos: {
        x: player.pos.x + Math.cos(angle) * clampedDist,
        y: player.pos.y + Math.sin(angle) * clampedDist,
      },
    };
  }

  // Controller / Touch aim: Right Stick if tilted, 360° nearest-enemy auto-aim on Touch (except Dash),
  // or forward-cone (±50°) soft auto-target on Gamepad left-stick only
  const useTouch360 = Boolean(intent.touchActive) && !intent.aimStickVector && slot !== 'dash';
  let baseAngle = player.facingAngle;
  let coneHalf = useTouch360 ? Math.PI : Math.PI * 0.28;
  const maxRange = useTouch360 ? 10.5 : 9.5;
  if (intent.aimStickVector) {
    baseAngle = Math.atan2(intent.aimStickVector.y, intent.aimStickVector.x);
    coneHalf = Math.PI * 0.12; // ±21° light magnetism when twin-stick aiming
  }

  let bestEnemy: EnemyState | null = null;
  let bestScore = Infinity;

  for (const enemy of enemies) {
    const dx = enemy.pos.x - player.pos.x;
    const dy = enemy.pos.y - player.pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRange || dist < 0.05) continue;

    const ang = Math.atan2(dy, dx);
    const diff = Math.abs(normalizeAngleDiff(ang, baseAngle));
    if (diff <= coneHalf) {
      // Touch 360° targets nearest enemy regardless of facing; gamepad weights alignment
      const score = useTouch360 ? dist : dist + diff * 3.0;
      if (score < bestScore) {
        bestScore = score;
        bestEnemy = enemy;
      }
    }
  }

  if (bestEnemy) {
    const angle = Math.atan2(bestEnemy.pos.y - player.pos.y, bestEnemy.pos.x - player.pos.x);
    return { angle, targetPos: { ...bestEnemy.pos } };
  }

  return {
    angle: baseAngle,
    targetPos: {
      x: player.pos.x + Math.cos(baseAngle) * 4.5,
      y: player.pos.y + Math.sin(baseAngle) * 4.5,
    },
  };
}

/**
 * Tag-based skill execution for all 3 classes using shared primitives:
 * Projectile, Ground AoE, Melee Cone, and Dash/Blink.
 */
export function executeSkill(
  slot: SkillSlotKey,
  intent: InputIntent,
  ctx: SkillContext,
): number {
  const cls = CLASS_BY_ID[ctx.player.classId];
  const skill = cls.skills[slot];
  const mods = ctx.modifiers;
  const baseDmg = ctx.player.power * mods.damageMultiplier;
  const { angle, targetPos } = resolveAim(ctx.player, ctx.enemies, intent, slot);

  ctx.player.facingAngle = angle;

  const fireSpread = (
    count: number,
    spreadRad: number,
    speed: number,
    damage: number,
    color: number,
    pierce: number,
    opts?: {
      applyBurn?: boolean;
      knockback?: number;
      radius?: number;
      maxLife?: number;
      visualStyle?: ProjectileState['visualStyle'];
    },
  ) => {
    const total = Math.max(1, count + mods.extraProjectiles);
    for (let i = 0; i < total; i++) {
      const offset = total === 1 ? 0 : (i / (total - 1) - 0.5) * spreadRad;
      const a = angle + offset;
      ctx.spawnProjectile({
        id: ctx.nextId(),
        owner: 'player',
        pos: {
          x: ctx.player.pos.x + Math.cos(a) * 0.35,
          y: ctx.player.pos.y + Math.sin(a) * 0.35,
        },
        vel: { x: Math.cos(a) * speed, y: Math.sin(a) * speed },
        radius: opts?.radius ?? 0.22,
        damage: Math.round(damage),
        color,
        life: 0,
        maxLife: opts?.maxLife ?? 1.1,
        pierceLeft: pierce + mods.extraPierce,
        chainLeft: mods.extraChain,
        canFork: mods.forkProjectiles,
        hitIds: new Set(),
        tags: skill.tags,
        applyBurn: opts?.applyBurn || mods.hitsApplyBurn,
        applyChill: mods.hitsApplyChill,
        knockback: opts?.knockback ?? 2.0,
        visualStyle: opts?.visualStyle,
      });
    }
  };

  const spawnDashFireTrail = (startPos: Vec2, endPos: Vec2) => {
    if (!mods.dashFireTrail) return;
    for (let i = 0; i < 3; i++) {
      const t = (i + 0.5) / 3;
      ctx.spawnAoE({
        id: ctx.nextId(),
        owner: 'player',
        kind: 'instant',
        pos: {
          x: startPos.x + (endPos.x - startPos.x) * t,
          y: startPos.y + (endPos.y - startPos.y) * t,
        },
        radius: 1.35 * mods.aoeMultiplier,
        angle: 0,
        coneHalfAngle: Math.PI,
        damage: Math.round(baseDmg * 0.9),
        color: 0xf97316,
        elapsed: 0,
        duration: 0.4,
        triggered: false,
        tags: ['area', 'fire'],
        applyBurn: true,
        knockback: 1.5,
      });
    }
  };

  switch (skill.id) {
    // ---------- RANGER ----------
    case 'quick-shot': {
      fireSpread(1, 0.14, 14.5, baseDmg * 1.0, 0x34d399, 0, {
        knockback: 1.8,
        visualStyle: 'arrow',
      });
      break;
    }
    case 'volley': {
      fireSpread(5, 0.62, 13.0, baseDmg * 0.8, 0x6ee7b7, 0, { knockback: 2.2 });
      break;
    }
    case 'piercing-snipe': {
      fireSpread(1, 0.08, 20.0, baseDmg * 2.4, 0xa7f3d0, 3, {
        radius: 0.28,
        knockback: 4.2,
        maxLife: 1.3,
      });
      ctx.spawnBurst(ctx.player.pos, 0xa7f3d0, 8, 3.5);
      break;
    }
    case 'tumble': {
      const startPos = { ...ctx.player.pos };
      const dashDir = resolveDashDirection(intent, angle);
      ctx.player.invulnTimer = Math.max(ctx.player.invulnTimer, 0.32);
      ctx.spawnBurst(ctx.player.pos, 0x34d399, 10, 2.5);
      ctx.dashMove(dashDir.x, dashDir.y, 2.8);
      spawnDashFireTrail(startPos, ctx.player.pos);
      break;
    }

    // ---------- WARRIOR ----------
    case 'cleave': {
      ctx.spawnAoE({
        id: ctx.nextId(),
        owner: 'player',
        kind: 'cone',
        pos: { ...ctx.player.pos },
        radius: 2.15 * mods.aoeMultiplier,
        angle,
        coneHalfAngle: 0.78,
        damage: Math.round(baseDmg * 1.15),
        color: 0xf59e0b,
        elapsed: 0,
        duration: 0.22,
        triggered: false,
        tags: skill.tags,
        knockback: 3.6,
        visualStyle: 'cleave',
      });
      break;
    }
    case 'ground-slam': {
      ctx.spawnAoE({
        id: ctx.nextId(),
        owner: 'player',
        kind: 'instant',
        pos: { ...ctx.player.pos },
        radius: 2.75 * mods.aoeMultiplier,
        angle: 0,
        coneHalfAngle: Math.PI,
        damage: Math.round(baseDmg * 1.65),
        color: 0xfbbf24,
        elapsed: 0,
        duration: 0.32,
        triggered: false,
        tags: skill.tags,
        knockback: 5.5,
      });
      ctx.spawnBurst(ctx.player.pos, 0xfbbf24, 14, 4.5);
      break;
    }
    case 'throwing-axe': {
      fireSpread(1, 0.14, 13.5, baseDmg * 2.1, 0xfcd34d, 1, {
        radius: 0.32,
        knockback: 4.0,
      });
      break;
    }
    case 'leap-slam': {
      const startPos = { ...ctx.player.pos };
      const dashDir = resolveDashDirection(intent, angle);
      ctx.player.invulnTimer = Math.max(ctx.player.invulnTimer, 0.35);
      ctx.dashMove(dashDir.x, dashDir.y, 3.0);
      spawnDashFireTrail(startPos, ctx.player.pos);
      ctx.spawnAoE({
        id: ctx.nextId(),
        owner: 'player',
        kind: 'instant',
        pos: { ...ctx.player.pos },
        radius: 2.1 * mods.aoeMultiplier,
        angle: 0,
        coneHalfAngle: Math.PI,
        damage: Math.round(baseDmg * 1.25),
        color: 0xd97706,
        elapsed: 0,
        duration: 0.28,
        triggered: false,
        tags: skill.tags,
        knockback: 4.5,
      });
      ctx.spawnBurst(ctx.player.pos, 0xf59e0b, 12, 4.0);
      break;
    }

    // ---------- MAGE ----------
    case 'firebolt': {
      fireSpread(1, 0.14, 14.0, baseDmg * 1.0, 0xf97316, 0, {
        applyBurn: true,
        knockback: 1.6,
        visualStyle: 'firebolt',
      });
      break;
    }
    case 'frost-nova': {
      ctx.spawnAoE({
        id: ctx.nextId(),
        owner: 'player',
        kind: 'instant',
        pos: { ...ctx.player.pos },
        radius: 3.1 * mods.aoeMultiplier,
        angle: 0,
        coneHalfAngle: Math.PI,
        damage: Math.round(baseDmg * 1.2),
        color: 0x38bdf8,
        elapsed: 0,
        duration: 0.35,
        triggered: false,
        tags: skill.tags,
        applyChill: true,
        knockback: 3.2,
      });
      ctx.spawnBurst(ctx.player.pos, 0x38bdf8, 16, 4.8);
      break;
    }
    case 'meteor': {
      ctx.spawnAoE({
        id: ctx.nextId(),
        owner: 'player',
        kind: 'delayed',
        pos: { ...targetPos },
        radius: 2.4 * mods.aoeMultiplier,
        angle: 0,
        coneHalfAngle: Math.PI,
        damage: Math.round(baseDmg * 2.85),
        color: 0xef4444,
        elapsed: 0,
        duration: 0.55,
        triggered: false,
        tags: skill.tags,
        applyBurn: true,
        knockback: 5.0,
      });
      break;
    }
    case 'blink': {
      const startPos = { ...ctx.player.pos };
      const dashDir = resolveDashDirection(intent, angle);
      ctx.player.invulnTimer = Math.max(ctx.player.invulnTimer, 0.28);
      ctx.spawnBurst(ctx.player.pos, 0x818cf8, 12, 3.2);
      ctx.dashMove(dashDir.x, dashDir.y, 3.4);
      spawnDashFireTrail(startPos, ctx.player.pos);
      ctx.spawnBurst(ctx.player.pos, 0x93c5fd, 12, 3.2);
      break;
    }
  }

  if (slot === 'dash') {
    return skill.cooldown * mods.dashCooldownMultiplier;
  }
  return skill.cooldown * mods.cooldownMultiplier;
}

function resolveDashDirection(intent: InputIntent, aimAngle: number): Vec2 {
  const moveMag = Math.hypot(intent.moveVector.x, intent.moveVector.y);
  if (moveMag > 0.1) {
    return { x: intent.moveVector.x / moveMag, y: intent.moveVector.y / moveMag };
  }
  return { x: Math.cos(aimAngle), y: Math.sin(aimAngle) };
}

export function createBurstParticles(
  pos: Vec2,
  color: number,
  count: number,
  speed = 3.2,
): ParticleState[] {
  const out: ParticleState[] = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.8);
    out.push({
      pos: { x: pos.x, y: pos.y },
      vel: { x: Math.cos(a) * s, y: Math.sin(a) * s },
      z: 6 + Math.random() * 10,
      vz: 24 + Math.random() * 28,
      color,
      size: 2.2 + Math.random() * 2.5,
      age: 0,
      maxAge: 0.28 + Math.random() * 0.26,
    });
  }
  return out;
}

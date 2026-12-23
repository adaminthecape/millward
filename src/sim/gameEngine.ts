import {
  createBurstParticles,
  DEFAULT_MODIFIERS,
  executeSkill,
} from './combat/skillRunner';
import { CLASS_BY_ID } from './data/classes';
import { updateEnemies } from './entities/enemyAi';
import { spawnMapEncounters } from './entities/enemySpawner';
import type {
  AoEZoneState,
  ChestState,
  ClassId,
  CombatModifiers,
  EnemyState,
  FloatingText,
  GameScreen,
  InputIntent,
  InputMode,
  ParticleState,
  PlayerState,
  ProjectileState,
  SkillSlotKey,
  UiEnemyTarget,
  UiSkillState,
  UiSnapshot,
  Vec2,
  WorldMap,
} from './types';
import { generateNorthwestMap } from './world/mapGenerator';
import { findPath, isCellWalkable } from './world/pathfinding';

const SLOT_ORDER: SkillSlotKey[] = ['primary', 'secondary', 'heavy', 'dash'];

const SLOT_GLYPHS: Record<SkillSlotKey, { keyLabel: string; xboxLabel: string }> = {
  primary: { keyLabel: 'Q / RMB', xboxLabel: 'X' },
  secondary: { keyLabel: 'W', xboxLabel: 'Y' },
  heavy: { keyLabel: 'E', xboxLabel: 'RB' },
  dash: { keyLabel: 'Space', xboxLabel: 'B' },
};

export type SnapshotListener = (snapshot: UiSnapshot) => void;

function normalizeAngleDiff(a: number, b: number): number {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Pure TypeScript game simulation engine.
 * Zero React or PixiJS imports — owns world state, combat, AI, particles, and UI snapshots.
 */
export class GameEngine {
  screen: GameScreen = 'class-select';
  selectedClassId: ClassId = 'ranger';
  map: WorldMap = generateNorthwestMap(1);
  player: PlayerState;
  modifiers: CombatModifiers = { ...DEFAULT_MODIFIERS };

  enemies: EnemyState[] = [];
  enemiesTotal = 0;
  chests: ChestState[] = [];
  explored: boolean[][] = [];
  projectiles: ProjectileState[] = [];
  aoeZones: AoEZoneState[] = [];
  floatingTexts: FloatingText[] = [];
  particles: ParticleState[] = [];

  private nextEntityId = 1;
  private lastDamagedEnemyId: number | null = null;

  private skillCooldowns: Record<SkillSlotKey, number> = {
    primary: 0,
    secondary: 0,
    heavy: 0,
    dash: 0,
  };

  private inputMode: InputMode = 'keyboard';
  private gamepadConnected = false;
  private gamepadName: string | null = null;
  private showMinimap = true;

  private pathRepathTimer = 0;
  private uiEmitTimer = 0;
  private outOfCombatTimer = 0;
  private listeners = new Set<SnapshotListener>();

  /** Visual pulse timer when a click-to-move target is set (consumed by renderer) */
  clickRippleAge = 1;
  clickRipplePos: Vec2 | null = null;
  screenShake = 0;

  constructor() {
    this.player = this.createPlayer('ranger');
    this.initFogOfWar();
  }

  private initFogOfWar(): void {
    this.explored = Array.from({ length: this.map.height }, () =>
      Array.from({ length: this.map.width }, () => false),
    );
    this.revealFogAround(this.player.pos, 6.5);
  }

  private revealFogAround(pos: Vec2, radius: number): void {
    const rCeil = Math.ceil(radius);
    const cx = Math.floor(pos.x);
    const cy = Math.floor(pos.y);
    const r2 = radius * radius;
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dy * dy > r2) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (tx >= 0 && ty >= 0 && tx < this.map.width && ty < this.map.height) {
          this.explored[ty][tx] = true;
        }
      }
    }
  }

  private allocateId = (): number => this.nextEntityId++;

  private createPlayer(classId: ClassId): PlayerState {
    const cls = CLASS_BY_ID[classId];
    return {
      classId,
      pos: {
        x: this.map.startTile.x + 0.5,
        y: this.map.startTile.y + 0.5,
      },
      vel: { x: 0, y: 0 },
      facingAngle: -Math.PI * 0.75, // facing NW
      radius: 0.28,
      hp: cls.baseStats.maxHp,
      maxHp: cls.baseStats.maxHp,
      armor: cls.baseStats.armor,
      power: cls.baseStats.power,
      moveSpeed: cls.baseStats.moveSpeed,
      invulnTimer: 0,
      hitFlashTimer: 0,
      isDead: false,
      path: [],
      clickTarget: null,
    };
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => this.listeners.delete(listener);
  }

  private emitSnapshot(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  selectClass(classId: ClassId): void {
    this.selectedClassId = classId;
    this.emitSnapshot();
  }

  startGame(classId?: ClassId, mapIndex = 1): void {
    if (classId) this.selectedClassId = classId;
    this.map = generateNorthwestMap(mapIndex);
    this.player = this.createPlayer(this.selectedClassId);
    const encounters = spawnMapEncounters(this.map);
    this.enemies = encounters.enemies;
    this.chests = encounters.chests;
    this.enemiesTotal = this.enemies.length;
    this.initFogOfWar();
    this.projectiles = [];
    this.aoeZones = [];
    this.floatingTexts = [];
    this.particles = [];
    this.lastDamagedEnemyId = null;
    this.skillCooldowns = { primary: 0, secondary: 0, heavy: 0, dash: 0 };
    this.screen = 'playing';
    this.clickRipplePos = null;
    this.clickRippleAge = 1;
    this.screenShake = 0;
    this.emitSnapshot();
  }

  advanceToNextMap(): void {
    const nextIdx = this.map.mapIndex + 1;
    this.startGame(this.player.classId, nextIdx);
  }

  respawn(): void {
    this.startGame(this.player.classId, this.map.mapIndex);
  }

  returnToClassSelect(): void {
    this.screen = 'class-select';
    this.player.path = [];
    this.player.vel = { x: 0, y: 0 };
    this.emitSnapshot();
  }

  setInputMeta(mode: InputMode, gamepadConnected: boolean, gamepadName: string | null): void {
    if (
      mode !== this.inputMode ||
      gamepadConnected !== this.gamepadConnected ||
      gamepadName !== this.gamepadName
    ) {
      this.inputMode = mode;
      this.gamepadConnected = gamepadConnected;
      this.gamepadName = gamepadName;
      this.emitSnapshot();
    }
  }

  step(dt: number, intent: InputIntent): void {
    this.setInputMeta(intent.mode, intent.gamepadConnected, intent.gamepadName);

    if (this.screen !== 'playing') return;

    const clampedDt = Math.min(dt, 0.05);

    if (intent.toggleMinimapPressed) {
      this.showMinimap = !this.showMinimap;
      this.emitSnapshot();
    }

    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - clampedDt * 2.8);
    }

    if (this.player.invulnTimer > 0) {
      this.player.invulnTimer = Math.max(0, this.player.invulnTimer - clampedDt);
    }
    if (this.player.hitFlashTimer > 0) {
      this.player.hitFlashTimer = Math.max(0, this.player.hitFlashTimer - clampedDt);
    }

    // Tick cooldowns
    for (const slot of SLOT_ORDER) {
      if (this.skillCooldowns[slot] > 0) {
        this.skillCooldowns[slot] = Math.max(0, this.skillCooldowns[slot] - clampedDt);
      }
    }

    if (!this.player.isDead) {
      // Gentle out-of-combat health regeneration after 3s without taking damage
      this.outOfCombatTimer += clampedDt;
      if (this.outOfCombatTimer >= 3.0 && this.player.hp < this.player.maxHp) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 7 * clampedDt);
      }

      // Execute skills
      for (const slot of SLOT_ORDER) {
        if (intent.skillsPressed[slot] && this.skillCooldowns[slot] <= 0) {
          const cd = executeSkill(slot, intent, {
            player: this.player,
            enemies: this.enemies,
            modifiers: this.modifiers,
            nextId: this.allocateId,
            spawnProjectile: (p) => this.projectiles.push(p),
            spawnAoE: (a) => this.aoeZones.push(a),
            spawnBurst: (pos, color, count, speed) =>
              this.particles.push(...createBurstParticles(pos, color, count, speed)),
            dashMove: (dx, dy, dist) => this.performDashMove(dx, dy, dist),
          });
          this.skillCooldowns[slot] = cd;
          this.emitSnapshot();
        }
      }

      // Interact: open nearby chest or enter NW portal
      if (intent.interactPressed) {
        const chest = this.findNearestUnopenedChest(2.0);
        if (chest) {
          this.openChest(chest);
        } else if (this.isNearPortal()) {
          this.advanceToNextMap();
          return;
        }
      }

      // Click directly on a nearby chest or portal to interact
      if (intent.clickMoveJustPressed && intent.clickMoveWorldPos) {
        const clickedChest = this.chests.find(
          (c) =>
            !c.opened &&
            Math.hypot(c.pos.x - intent.clickMoveWorldPos!.x, c.pos.y - intent.clickMoveWorldPos!.y) <
              1.0 &&
            Math.hypot(c.pos.x - this.player.pos.x, c.pos.y - this.player.pos.y) < 2.4,
        );
        if (clickedChest) {
          this.openChest(clickedChest);
        } else if (
          this.isNearPortal() &&
          Math.hypot(
            this.map.exitTile.x + 0.5 - intent.clickMoveWorldPos.x,
            this.map.exitTile.y + 0.5 - intent.clickMoveWorldPos.y,
          ) < 1.2
        ) {
          this.advanceToNextMap();
          return;
        }
      }

      this.updateMovement(clampedDt, intent);
      this.revealFogAround(this.player.pos, 6.5);
    }

    if (this.clickRippleAge < 1) {
      this.clickRippleAge = Math.min(1, this.clickRippleAge + clampedDt * 2.4);
    }

    this.updateProjectiles(clampedDt);
    this.updateAoEZones(clampedDt);
    this.updateEnemiesStep(clampedDt);
    this.updateParticlesAndTexts(clampedDt);

    // Clean up dead enemies
    this.enemies = this.enemies.filter((e) => e.hp > 0);

    // Throttled UI updates (~12Hz)
    this.uiEmitTimer += clampedDt;
    if (this.uiEmitTimer >= 0.08) {
      this.uiEmitTimer = 0;
      this.emitSnapshot();
    }
  }

  private performDashMove(dx: number, dy: number, distance: number): void {
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      this.moveWithCollision((dx * distance) / steps, (dy * distance) / steps);
    }
    this.player.path = [];
    this.player.clickTarget = null;
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.projectiles.splice(i, 1);
        continue;
      }

      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;

      // Wall hit
      if (!isCellWalkable(this.map, Math.floor(p.pos.x), Math.floor(p.pos.y))) {
        this.particles.push(...createBurstParticles(p.pos, p.color, 5, 2.2));
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.owner === 'player') {
        let consumed = false;
        for (const enemy of this.enemies) {
          if (enemy.hp <= 0 || p.hitIds.has(enemy.id)) continue;
          const dist = Math.hypot(enemy.pos.x - p.pos.x, enemy.pos.y - p.pos.y);
          if (dist <= enemy.radius + p.radius) {
            p.hitIds.add(enemy.id);
            const kbDirLen = Math.hypot(p.vel.x, p.vel.y) || 1;
            const kb = p.knockback ?? 2.0;
            enemy.knockbackVel.x += (p.vel.x / kbDirLen) * kb;
            enemy.knockbackVel.y += (p.vel.y / kbDirLen) * kb;

            if (p.applyBurn) {
              enemy.burnTimer = 2.5;
              enemy.burnDps = Math.max(enemy.burnDps, this.player.power * 0.45);
            }
            if (p.applyChill) {
              enemy.chillTimer = 2.5;
            }

            this.damageEnemy(enemy, p.damage);
            this.particles.push(...createBurstParticles(enemy.pos, p.color, 6, 3.0));

            if (p.pierceLeft > 0) {
              p.pierceLeft--;
            } else {
              consumed = true;
              break;
            }
          }
        }
        if (consumed) {
          this.projectiles.splice(i, 1);
        }
      } else if (!this.player.isDead) {
        const dist = Math.hypot(this.player.pos.x - p.pos.x, this.player.pos.y - p.pos.y);
        if (dist <= this.player.radius + p.radius) {
          this.damagePlayer(p.damage, p.pos);
          this.particles.push(...createBurstParticles(p.pos, p.color, 6, 2.5));
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private updateAoEZones(dt: number): void {
    for (let i = this.aoeZones.length - 1; i >= 0; i--) {
      const zone = this.aoeZones[i];
      zone.elapsed += dt;

      const shouldTrigger =
        !zone.triggered &&
        (zone.kind !== 'delayed' || zone.elapsed >= zone.duration * 0.72);

      if (shouldTrigger) {
        zone.triggered = true;
        if (zone.kind === 'delayed') {
          this.screenShake = Math.max(this.screenShake, 0.35);
          this.particles.push(...createBurstParticles(zone.pos, zone.color, 20, 5.2));
        }

        if (zone.owner === 'player') {
          for (const enemy of this.enemies) {
            if (enemy.hp <= 0) continue;
            const dx = enemy.pos.x - zone.pos.x;
            const dy = enemy.pos.y - zone.pos.y;
            const dist = Math.hypot(dx, dy);
            if (dist > zone.radius + enemy.radius) continue;

            if (zone.kind === 'cone') {
              const ang = Math.atan2(dy, dx);
              if (Math.abs(normalizeAngleDiff(ang, zone.angle)) > zone.coneHalfAngle) {
                continue;
              }
            }

            const kb = zone.knockback ?? 3.5;
            const len = Math.max(dist, 0.01);
            enemy.knockbackVel.x += (dx / len) * kb;
            enemy.knockbackVel.y += (dy / len) * kb;

            if (zone.applyBurn) {
              enemy.burnTimer = 3.0;
              enemy.burnDps = Math.max(enemy.burnDps, this.player.power * 0.55);
            }
            if (zone.applyChill) {
              enemy.chillTimer = 3.2;
            }

            this.damageEnemy(enemy, zone.damage);
          }
        }
      }

      if (zone.elapsed >= zone.duration) {
        this.aoeZones.splice(i, 1);
      }
    }
  }

  private updateEnemiesStep(dt: number): void {
    updateEnemies(dt, {
      map: this.map,
      player: this.player,
      enemies: this.enemies,
      nextId: this.allocateId,
      spawnEnemyProjectile: (proj) => this.projectiles.push(proj),
      damagePlayer: (amt, src) => this.damagePlayer(amt, src),
      damageEnemy: (enemy, amt, isBurn) => this.damageEnemy(enemy, amt, isBurn),
      spawnBurst: (pos, color, count, speed) =>
        this.particles.push(...createBurstParticles(pos, color, count, speed)),
    });
  }

  private damageEnemy(enemy: EnemyState, amount: number, isBurn = false): void {
    if (enemy.hp <= 0) return;
    enemy.hp -= amount;
    enemy.alerted = true;
    this.lastDamagedEnemyId = enemy.id;

    if (!isBurn) {
      enemy.hitFlashTimer = 0.1;
      const shown = Math.max(1, Math.round(amount));
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: {
          x: enemy.pos.x + (Math.random() - 0.5) * 0.35,
          y: enemy.pos.y + (Math.random() - 0.5) * 0.35,
        },
        text: `${shown}`,
        color: enemy.tier === 'rare' ? '#fde047' : '#f8fafc',
        age: 0,
        maxAge: 0.65,
        scale: amount >= this.player.power * 1.8 ? 1.25 : 1.0,
      });
    }

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      const deathColor =
        enemy.tier === 'rare' ? 0xfacc15 : enemy.tier === 'magic' ? 0x60a5fa : 0xef4444;
      this.particles.push(
        ...createBurstParticles(enemy.pos, deathColor, enemy.tier === 'rare' ? 22 : 12, 4.2),
      );
      if (enemy.tier === 'rare') {
        this.screenShake = Math.max(this.screenShake, 0.3);
      }
      const baseHeal = enemy.tier === 'rare' ? 24 : enemy.tier === 'magic' ? 10 : 4;
      const totalHeal = baseHeal + this.modifiers.lifeOnKill;
      if (totalHeal > 0 && !this.player.isDead) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + totalHeal);
      }
      this.emitSnapshot();
    }
  }

  private damagePlayer(rawAmount: number, sourcePos: Vec2): void {
    if (this.player.isDead || this.player.invulnTimer > 0) return;

    // Simple Armor mitigation (armor / (armor + 50))
    const reduction = this.player.armor / (this.player.armor + 50);
    const finalDmg = Math.max(1, Math.round(rawAmount * (1 - reduction)));

    this.player.hp = Math.max(0, this.player.hp - finalDmg);
    this.player.invulnTimer = 0.45;
    this.player.hitFlashTimer = 0.14;
    this.outOfCombatTimer = 0;
    this.screenShake = Math.max(this.screenShake, 0.28);

    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: this.player.pos.x, y: this.player.pos.y },
      text: `-${finalDmg}`,
      color: '#f87171',
      age: 0,
      maxAge: 0.75,
      scale: 1.15,
    });
    this.particles.push(...createBurstParticles(this.player.pos, 0xf87171, 8, 3.0));

    // Tiny knockback nudge away from hit source
    const dx = this.player.pos.x - sourcePos.x;
    const dy = this.player.pos.y - sourcePos.y;
    const len = Math.hypot(dx, dy) || 1;
    this.moveWithCollision((dx / len) * 0.18, (dy / len) * 0.18);

    if (this.player.hp <= 0) {
      this.player.isDead = true;
      this.player.path = [];
      this.player.vel = { x: 0, y: 0 };
      this.particles.push(...createBurstParticles(this.player.pos, 0xef4444, 24, 4.5));
    }

    this.emitSnapshot();
  }

  private updateParticlesAndTexts(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.particles.splice(i, 1);
        continue;
      }
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      p.vel.x *= Math.exp(-4 * dt);
      p.vel.y *= Math.exp(-4 * dt);
      p.z = Math.max(0, p.z + p.vz * dt);
      p.vz -= 95 * dt;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.age += dt;
      if (t.age >= t.maxAge) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private updateMovement(dt: number, intent: InputIntent): void {
    const stickMag = Math.hypot(intent.moveVector.x, intent.moveVector.y);

    if (stickMag > 0.01) {
      this.player.path = [];
      this.player.clickTarget = null;

      const vx = intent.moveVector.x * this.player.moveSpeed;
      const vy = intent.moveVector.y * this.player.moveSpeed;
      this.moveWithCollision(vx * dt, vy * dt);
      this.player.vel = { x: vx, y: vy };

      if (intent.aimStickVector) {
        this.player.facingAngle = Math.atan2(
          intent.aimStickVector.y,
          intent.aimStickVector.x,
        );
      } else {
        this.player.facingAngle = Math.atan2(vy, vx);
      }
      return;
    }

    this.pathRepathTimer = Math.max(0, this.pathRepathTimer - dt);
    if (intent.clickMoveWorldPos) {
      if (intent.clickMoveJustPressed || this.pathRepathTimer <= 0) {
        const newPath = findPath(this.map, this.player.pos, intent.clickMoveWorldPos);
        if (newPath.length > 0) {
          this.player.path = newPath;
          this.player.clickTarget = newPath[newPath.length - 1];
        }
        this.pathRepathTimer = 0.1;
      }
      if (intent.clickMoveJustPressed) {
        this.clickRipplePos = { ...intent.clickMoveWorldPos };
        this.clickRippleAge = 0;
      }
    }

    if (intent.standStill) {
      this.player.path = [];
      this.player.clickTarget = null;
      this.player.vel = { x: 0, y: 0 };
      if (intent.mouseWorldPos) {
        this.player.facingAngle = Math.atan2(
          intent.mouseWorldPos.y - this.player.pos.y,
          intent.mouseWorldPos.x - this.player.pos.x,
        );
      }
      return;
    }

    if (this.player.path.length > 0) {
      let remaining = this.player.moveSpeed * dt;
      let lastDirX = 0;
      let lastDirY = 0;

      while (remaining > 0 && this.player.path.length > 0) {
        const wp = this.player.path[0];
        const dx = wp.x - this.player.pos.x;
        const dy = wp.y - this.player.pos.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= 0.05) {
          this.player.path.shift();
          continue;
        }

        const step = Math.min(remaining, dist);
        const nx = dx / dist;
        const ny = dy / dist;
        this.moveWithCollision(nx * step, ny * step);
        lastDirX = nx;
        lastDirY = ny;
        remaining -= step;

        if (step >= dist - 1e-4) {
          this.player.path.shift();
        }
      }

      if (lastDirX !== 0 || lastDirY !== 0) {
        this.player.vel = {
          x: lastDirX * this.player.moveSpeed,
          y: lastDirY * this.player.moveSpeed,
        };
        this.player.facingAngle = Math.atan2(lastDirY, lastDirX);
      }

      if (this.player.path.length === 0) {
        this.player.clickTarget = null;
      }
    } else {
      this.player.vel = { x: 0, y: 0 };
      if (intent.aimStickVector) {
        this.player.facingAngle = Math.atan2(
          intent.aimStickVector.y,
          intent.aimStickVector.x,
        );
      }
    }
  }

  private moveWithCollision(dx: number, dy: number): void {
    const r = this.player.radius;

    const nextX = this.player.pos.x + dx;
    if (this.canStandAt(nextX, this.player.pos.y, r)) {
      this.player.pos.x = nextX;
    }

    const nextY = this.player.pos.y + dy;
    if (this.canStandAt(this.player.pos.x, nextY, r)) {
      this.player.pos.y = nextY;
    }
  }

  private canStandAt(x: number, y: number, r: number): boolean {
    const minX = Math.floor(x - r);
    const maxX = Math.floor(x + r);
    const minY = Math.floor(y - r);
    const maxY = Math.floor(y + r);

    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (!isCellWalkable(this.map, tx, ty)) {
          return false;
        }
      }
    }
    return true;
  }

  private getFocusedEnemy(): UiEnemyTarget | null {
    // Prefer recently damaged alive enemy, or nearest alerted Rare/Magic enemy
    let target = this.enemies.find((e) => e.id === this.lastDamagedEnemyId && e.hp > 0) ?? null;

    if (!target) {
      let bestDist = 9.0;
      for (const e of this.enemies) {
        if (!e.alerted || e.hp <= 0) continue;
        const d = Math.hypot(e.pos.x - this.player.pos.x, e.pos.y - this.player.pos.y);
        const priorityBias = e.tier === 'rare' ? -3 : e.tier === 'magic' ? -1 : 0;
        if (d + priorityBias < bestDist) {
          bestDist = d + priorityBias;
          target = e;
        }
      }
    }

    if (!target) return null;
    return {
      name: target.name,
      tier: target.tier,
      modifiers: target.modifiers,
      hp: Math.ceil(target.hp),
      maxHp: target.maxHp,
    };
  }

  private findNearestUnopenedChest(maxDist: number): ChestState | null {
    let best: ChestState | null = null;
    let bestDist = maxDist;
    for (const c of this.chests) {
      if (c.opened) continue;
      const d = Math.hypot(c.pos.x - this.player.pos.x, c.pos.y - this.player.pos.y);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  private openChest(chest: ChestState): void {
    chest.opened = true;
    const heal = chest.tier === 'ornate' ? 45 : 25;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
    this.particles.push(
      ...createBurstParticles(
        chest.pos,
        chest.tier === 'ornate' ? 0xfacc15 : 0xf59e0b,
        chest.tier === 'ornate' ? 22 : 14,
        4.2,
      ),
    );
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: chest.pos.x, y: chest.pos.y },
      text: chest.tier === 'ornate' ? 'Ornate Cache! +HP' : 'Chest Opened! +HP',
      color: '#fde047',
      age: 0,
      maxAge: 1.1,
      scale: 1.1,
    });
    this.emitSnapshot();
  }

  private isNearPortal(): boolean {
    const portalDist = Math.hypot(
      this.player.pos.x - (this.map.exitTile.x + 0.5),
      this.player.pos.y - (this.map.exitTile.y + 0.5),
    );
    return portalDist < 1.8;
  }

  getSnapshot(): UiSnapshot {
    const cls = CLASS_BY_ID[this.player.classId];
    const skills: UiSkillState[] = SLOT_ORDER.map((slot) => {
      const def = cls.skills[slot];
      return {
        id: def.id,
        name: def.name,
        slot,
        tags: def.tags,
        cooldown: def.cooldown,
        remainingCooldown: this.skillCooldowns[slot],
        accentColor: def.accentColor,
        keyLabel: SLOT_GLYPHS[slot].keyLabel,
        xboxLabel: SLOT_GLYPHS[slot].xboxLabel,
      };
    });

    const chestsOpened = this.chests.filter((c) => c.opened).length;

    return {
      screen: this.screen,
      inputMode: this.inputMode,
      gamepadConnected: this.gamepadConnected,
      gamepadName: this.gamepadName,
      selectedClassId: this.selectedClassId,
      playerName: cls.name,
      playerHp: this.player.hp,
      playerMaxHp: this.player.maxHp,
      playerDead: this.player.isDead,
      playerPos: { x: this.player.pos.x, y: this.player.pos.y },
      mapName: this.map.name,
      regionName: 'Region I · Ashen Ruins',
      skills,
      showMinimap: this.showMinimap,
      nearPortal: this.isNearPortal(),
      nearChest: Boolean(this.findNearestUnopenedChest(2.0)),
      mapIndex: this.map.mapIndex,
      chestsOpened,
      chestsTotal: this.chests.length,
      enemiesRemaining: this.enemies.length,
      enemiesTotal: this.enemiesTotal,
      focusedEnemy: this.getFocusedEnemy(),
    };
  }
}

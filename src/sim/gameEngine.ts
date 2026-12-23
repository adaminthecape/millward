import { CLASS_BY_ID } from './data/classes';
import type {
  ClassId,
  GameScreen,
  InputIntent,
  InputMode,
  PlayerState,
  SkillSlotKey,
  UiSkillState,
  UiSnapshot,
  Vec2,
  WorldMap,
} from './types';
import { findPath, isCellWalkable } from './world/pathfinding';
import { createStarterMap } from './world/starterMap';

const SLOT_ORDER: SkillSlotKey[] = ['primary', 'secondary', 'heavy', 'dash'];

const SLOT_GLYPHS: Record<SkillSlotKey, { keyLabel: string; xboxLabel: string }> = {
  primary: { keyLabel: 'Q / RMB', xboxLabel: 'X' },
  secondary: { keyLabel: 'W', xboxLabel: 'Y' },
  heavy: { keyLabel: 'E', xboxLabel: 'RB' },
  dash: { keyLabel: 'Space', xboxLabel: 'B' },
};

export type SnapshotListener = (snapshot: UiSnapshot) => void;

/**
 * Pure TypeScript game simulation engine.
 * Zero React or PixiJS imports — owns world state, movement, collision, and UI snapshots.
 */
export class GameEngine {
  screen: GameScreen = 'class-select';
  selectedClassId: ClassId = 'ranger';
  map: WorldMap = createStarterMap();
  player: PlayerState;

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
  private listeners = new Set<SnapshotListener>();

  /** Visual pulse timer when a click-to-move target is set (consumed by renderer) */
  clickRippleAge = 1;
  clickRipplePos: Vec2 | null = null;

  constructor() {
    this.player = this.createPlayer('ranger');
  }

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
      moveSpeed: cls.baseStats.moveSpeed,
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

  startGame(classId?: ClassId): void {
    if (classId) this.selectedClassId = classId;
    this.map = createStarterMap();
    this.player = this.createPlayer(this.selectedClassId);
    this.skillCooldowns = { primary: 0, secondary: 0, heavy: 0, dash: 0 };
    this.screen = 'playing';
    this.clickRipplePos = null;
    this.clickRippleAge = 1;
    this.emitSnapshot();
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

    // Tick cooldowns
    for (const slot of SLOT_ORDER) {
      if (this.skillCooldowns[slot] > 0) {
        this.skillCooldowns[slot] = Math.max(0, this.skillCooldowns[slot] - clampedDt);
      }
    }

    // Phase 1 skill cooldown preview (full combat primitives arrive in Phase 2)
    const cls = CLASS_BY_ID[this.player.classId];
    for (const slot of SLOT_ORDER) {
      if (intent.skillsPressed[slot] && this.skillCooldowns[slot] <= 0) {
        this.skillCooldowns[slot] = cls.skills[slot].cooldown;
        // Quick dash burst in Phase 1 so Space / B already feels responsive!
        if (slot === 'dash') {
          this.performSimpleDash(intent);
        }
        this.emitSnapshot();
      }
    }

    if (this.clickRippleAge < 1) {
      this.clickRippleAge = Math.min(1, this.clickRippleAge + clampedDt * 2.4);
    }

    this.updateMovement(clampedDt, intent);

    // Throttled UI updates (~12Hz)
    this.uiEmitTimer += clampedDt;
    if (this.uiEmitTimer >= 0.08) {
      this.uiEmitTimer = 0;
      this.emitSnapshot();
    }
  }

  private performSimpleDash(intent: InputIntent): void {
    let dx = Math.cos(this.player.facingAngle);
    let dy = Math.sin(this.player.facingAngle);

    if (Math.hypot(intent.moveVector.x, intent.moveVector.y) > 0.1) {
      const len = Math.hypot(intent.moveVector.x, intent.moveVector.y);
      dx = intent.moveVector.x / len;
      dy = intent.moveVector.y / len;
    } else if (intent.mode === 'keyboard' && intent.mouseWorldPos) {
      const mx = intent.mouseWorldPos.x - this.player.pos.x;
      const my = intent.mouseWorldPos.y - this.player.pos.y;
      const len = Math.hypot(mx, my);
      if (len > 0.05) {
        dx = mx / len;
        dy = my / len;
      }
    }

    // Step forward up to 2.4 tiles, stopping cleanly before walls
    const dashDistance = 2.4;
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      this.moveWithCollision(
        (dx * dashDistance) / steps,
        (dy * dashDistance) / steps,
      );
    }
    this.player.facingAngle = Math.atan2(dy, dx);
    this.player.path = [];
    this.player.clickTarget = null;
  }

  private updateMovement(dt: number, intent: InputIntent): void {
    const stickMag = Math.hypot(intent.moveVector.x, intent.moveVector.y);

    if (stickMag > 0.01) {
      // Direct analog Left Stick movement (cancels click-to-move path)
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

    // Click / Hold-to-move with A* pathfinding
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

    // Follow active A* waypoints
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

  /** Axis-separated circle-vs-tile collision for smooth wall sliding */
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

    const portalDist = Math.hypot(
      this.player.pos.x - (this.map.exitTile.x + 0.5),
      this.player.pos.y - (this.map.exitTile.y + 0.5),
    );

    return {
      screen: this.screen,
      inputMode: this.inputMode,
      gamepadConnected: this.gamepadConnected,
      gamepadName: this.gamepadName,
      selectedClassId: this.selectedClassId,
      playerName: cls.name,
      playerHp: this.player.hp,
      playerMaxHp: this.player.maxHp,
      playerPos: { x: this.player.pos.x, y: this.player.pos.y },
      mapName: this.map.name,
      regionName: 'Region I · Ashen Ruins',
      skills,
      showMinimap: this.showMinimap,
      nearPortal: portalDist < 1.6,
    };
  }
}

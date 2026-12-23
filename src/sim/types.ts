export interface Vec2 {
  x: number;
  y: number;
}

export type ClassId = 'ranger' | 'warrior' | 'mage';

export type SkillTag =
  | 'projectile'
  | 'area'
  | 'melee'
  | 'movement'
  | 'fire'
  | 'cold'
  | 'heavy';

export type SkillSlotKey = 'primary' | 'secondary' | 'heavy' | 'dash';

export interface SkillDefinition {
  id: string;
  name: string;
  slot: SkillSlotKey;
  tags: SkillTag[];
  cooldown: number;
  description: string;
  accentColor: string;
}

export interface BaseStats {
  maxHp: number;
  armor: number;
  power: number;
  attackSpeed: number;
  moveSpeed: number; // tiles per second
}

/** Resolved modifier bonuses (populated by Phase 4 equipment; defaults to 0/1 in Phase 2) */
export interface CombatModifiers {
  extraProjectiles: number;
  extraPierce: number;
  aoeMultiplier: number;
  damageMultiplier: number;
  cooldownMultiplier: number;
  explodeOnDeath: boolean;
  lifeOnKill: number;
}

export interface ClassDefinition {
  id: ClassId;
  name: string;
  title: string;
  description: string;
  accentColor: string;
  spriteId: string;
  baseStats: BaseStats;
  skills: Record<SkillSlotKey, SkillDefinition>;
}

export type TileKind = 'void' | 'floor' | 'wall' | 'blocker' | 'pillar' | 'start' | 'portal';

export interface SectorInfo {
  gx: number;
  gy: number;
  centerTile: Vec2;
  onMainPath: boolean;
  isDeadEnd: boolean;
  isStart: boolean;
  isExit: boolean;
  distanceFromStart: number;
}

export interface ChestState {
  id: number;
  pos: Vec2;
  opened: boolean;
  tier: 'standard' | 'ornate';
}

export interface WorldMap {
  id: string;
  name: string;
  regionId: string;
  mapIndex: number;
  width: number;
  height: number;
  tiles: TileKind[][];
  startTile: Vec2;
  exitTile: Vec2;
  sectors: SectorInfo[];
}

export interface PlayerState {
  classId: ClassId;
  pos: Vec2;
  vel: Vec2;
  facingAngle: number; // radians in tile-space
  radius: number; // in tile units
  hp: number;
  maxHp: number;
  armor: number;
  power: number;
  moveSpeed: number;
  invulnTimer: number;
  hitFlashTimer: number;
  isDead: boolean;
  path: Vec2[];
  clickTarget: Vec2 | null;
}

export type EnemyTier = 'normal' | 'magic' | 'rare';
export type EnemyArchetype = 'shambler' | 'archer' | 'brute';
export type EnemyModifier = 'swift' | 'volley' | 'nova' | 'juggernaut';

export interface EnemyTelegraph {
  kind: 'circle';
  targetPos: Vec2;
  radius: number;
  elapsed: number;
  duration: number;
  damage: number;
}

export interface EnemyState {
  id: number;
  archetype: EnemyArchetype;
  tier: EnemyTier;
  name: string;
  spriteId: string;
  modifiers: EnemyModifier[];
  pos: Vec2;
  vel: Vec2;
  knockbackVel: Vec2;
  facingAngle: number;
  radius: number;
  hp: number;
  maxHp: number;
  moveSpeed: number;
  damage: number;
  aggroRange: number;
  attackRange: number;
  attackCooldown: number;
  attackTimer: number;
  telegraph: EnemyTelegraph | null;
  hitFlashTimer: number;
  chillTimer: number;
  burnTimer: number;
  burnDps: number;
  alerted: boolean;
}

export interface ProjectileState {
  id: number;
  owner: 'player' | 'enemy';
  pos: Vec2;
  vel: Vec2;
  radius: number;
  damage: number;
  color: number;
  life: number;
  maxLife: number;
  pierceLeft: number;
  hitIds: Set<number>;
  tags: SkillTag[];
  applyBurn?: boolean;
  applyChill?: boolean;
  knockback?: number;
}

export interface AoEZoneState {
  id: number;
  owner: 'player' | 'enemy';
  kind: 'instant' | 'delayed' | 'cone';
  pos: Vec2;
  radius: number;
  angle: number;
  coneHalfAngle: number;
  damage: number;
  color: number;
  elapsed: number;
  duration: number;
  triggered: boolean;
  tags: SkillTag[];
  applyBurn?: boolean;
  applyChill?: boolean;
  knockback?: number;
}

export interface FloatingText {
  id: number;
  pos: Vec2;
  text: string;
  color: string;
  age: number;
  maxAge: number;
  scale: number;
}

export interface ParticleState {
  pos: Vec2;
  vel: Vec2;
  z: number;
  vz: number;
  color: number;
  size: number;
  age: number;
  maxAge: number;
}

export type InputMode = 'keyboard' | 'gamepad';

export interface InputIntent {
  mode: InputMode;
  gamepadConnected: boolean;
  gamepadName: string | null;
  /** Direct movement vector in isometric tile-space (normalized <= 1) */
  moveVector: Vec2;
  /** World tile coordinate requested by click/hold-to-move */
  clickMoveWorldPos: Vec2 | null;
  /** Whether click-move was freshly pressed this frame */
  clickMoveJustPressed: boolean;
  /** Aim direction in tile-space from Right Stick (null if untouched) */
  aimStickVector: Vec2 | null;
  /** Mouse cursor position in tile-space (null if outside canvas) */
  mouseWorldPos: Vec2 | null;
  standStill: boolean;
  skillsPressed: Record<SkillSlotKey, boolean>;
  interactPressed: boolean;
  toggleInventoryPressed: boolean;
  toggleMinimapPressed: boolean;
}

export type GameScreen = 'class-select' | 'playing';

export interface UiSkillState {
  id: string;
  name: string;
  slot: SkillSlotKey;
  tags: SkillTag[];
  cooldown: number;
  remainingCooldown: number;
  accentColor: string;
  keyLabel: string;
  xboxLabel: string;
}

export interface UiEnemyTarget {
  name: string;
  tier: EnemyTier;
  modifiers: EnemyModifier[];
  hp: number;
  maxHp: number;
}

export interface UiSnapshot {
  screen: GameScreen;
  inputMode: InputMode;
  gamepadConnected: boolean;
  gamepadName: string | null;
  selectedClassId: ClassId;
  playerName: string;
  playerHp: number;
  playerMaxHp: number;
  playerDead: boolean;
  playerPos: Vec2;
  mapName: string;
  regionName: string;
  skills: UiSkillState[];
  showMinimap: boolean;
  nearPortal: boolean;
  nearChest: boolean;
  mapIndex: number;
  chestsOpened: number;
  chestsTotal: number;
  enemiesRemaining: number;
  enemiesTotal: number;
  focusedEnemy: UiEnemyTarget | null;
}

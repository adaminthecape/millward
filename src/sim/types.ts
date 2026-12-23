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

export type TileKind = 'void' | 'floor' | 'wall' | 'pillar' | 'start' | 'portal';

export interface WorldMap {
  id: string;
  name: string;
  regionId: string;
  width: number;
  height: number;
  tiles: TileKind[][];
  startTile: Vec2;
  exitTile: Vec2;
}

export interface PlayerState {
  classId: ClassId;
  pos: Vec2;
  vel: Vec2;
  facingAngle: number; // radians in screen/world space
  radius: number; // in tile units
  hp: number;
  maxHp: number;
  moveSpeed: number;
  path: Vec2[];
  clickTarget: Vec2 | null;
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

export interface UiSnapshot {
  screen: GameScreen;
  inputMode: InputMode;
  gamepadConnected: boolean;
  gamepadName: string | null;
  selectedClassId: ClassId;
  playerName: string;
  playerHp: number;
  playerMaxHp: number;
  playerPos: Vec2;
  mapName: string;
  regionName: string;
  skills: UiSkillState[];
  showMinimap: boolean;
  nearPortal: boolean;
}

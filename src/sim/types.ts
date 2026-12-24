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

/** Resolved modifier bonuses from equipped gear + base class stats */
export interface CombatModifiers {
  extraProjectiles: number;
  extraPierce: number;
  extraChain: number;
  forkProjectiles: boolean;
  aoeMultiplier: number;
  damageMultiplier: number;
  cooldownMultiplier: number;
  dashCooldownMultiplier: number;
  dashFireTrail: boolean;
  explodeOnDeath: boolean;
  triggerNovaOnHit: boolean;
  hitsApplyBurn: boolean;
  hitsApplyChill: boolean;
  lifeOnHit: number;
  lifeOnKill: number;
  lootRarityBonus: number;
}

export type EquipSlot =
  | 'helmet'
  | 'body'
  | 'pants'
  | 'gloves'
  | 'boots'
  | 'leftHand'
  | 'rightHand'
  | 'ring'
  | 'amulet';

export type ItemRarity = 'common' | 'magic' | 'rare' | 'unique';

export type ModCategory = 'damage' | 'utility' | 'defense';

export type MasteryId =
  | 'keen_edge'
  | 'relentless_strikes'
  | 'swift_footwork'
  | 'expansive_force'
  | 'iron_bulwark'
  | 'siphoning_strikes'
  | 'fortune_seeker'
  | 'elemental_attunement';

export type MasteryRanks = Partial<Record<MasteryId, number>>;

export type QuestId =
  | 'stolen_millstone'
  | 'mistfen_remedies'
  | 'watchmans_ledger'
  | 'echoes_of_cragspire';

export type QuestStatus = 'available' | 'active' | 'ready' | 'completed';

export interface QuestProgress {
  status: QuestStatus;
  count: number;
}

export type QuestProgressMap = Partial<Record<QuestId, QuestProgress>>;

export type ResourceNodeKind = 'fishing' | 'mining' | 'foraging';

export interface ResourceNodeDef {
  kind: ResourceNodeKind;
  name: string;
  pos: Vec2;
}

export interface ResourceNodeState {
  id: number;
  kind: ResourceNodeKind;
  name: string;
  pos: Vec2;
  cooldown: number;
  maxCooldown: number;
}

export interface SuppliesPouch {
  rations: number;
  tonics: number;
  oreShards: number;
}

export interface ActiveGatherState {
  nodeId: number;
  kind: ResourceNodeKind;
  name: string;
  elapsed: number;
  duration: number;
}

export type InspectableKind = 'notice_board' | 'signpost' | 'bookshelf_lore' | 'statue';

export interface InspectableDef {
  id: string;
  kind: InspectableKind;
  title: string;
  pos: Vec2;
  lines: string[];
}

export type ModifierKind =
  | 'extraProjectile'
  | 'pierce'
  | 'chain'
  | 'fork'
  | 'aoePercent'
  | 'flatPower'
  | 'weaponFlatPower'
  | 'itemPowerPercent'
  | 'damagePercent'
  | 'attackSpeedPercent'
  | 'applyBurn'
  | 'applyChill'
  | 'explodeOnDeath'
  | 'lifeOnHit'
  | 'lifeOnKill'
  | 'moveSpeedPercent'
  | 'dashCooldownPercent'
  | 'dashFireTrail'
  | 'lootRarityPercent'
  | 'flatHp'
  | 'flatArmor'
  | 'novaOnHit';

export interface ItemModifier {
  id: string;
  kind: ModifierKind;
  category: ModCategory;
  label: string;
  value: number;
  tier?: number;
}

export interface ItemBaseStats {
  maxHp?: number;
  armor?: number;
  power?: number;
  attackSpeed?: number;
  moveSpeed?: number;
}

export type MaterialArchetype = 'metal' | 'hide' | 'weave' | 'wood' | 'gem';

export type MaterialTierId =
  | 'metal_t1'
  | 'metal_t2'
  | 'metal_t3'
  | 'metal_t4'
  | 'metal_t5'
  | 'metal_t6'
  | 'hide_t1'
  | 'hide_t2'
  | 'hide_t3'
  | 'hide_t4'
  | 'hide_t5'
  | 'hide_t6'
  | 'weave_t1'
  | 'weave_t2'
  | 'weave_t3'
  | 'weave_t4'
  | 'weave_t5'
  | 'weave_t6'
  | 'wood_t1'
  | 'wood_t2'
  | 'wood_t3'
  | 'wood_t4'
  | 'wood_t5'
  | 'wood_t6'
  | 'gem_t1'
  | 'gem_t2'
  | 'gem_t3'
  | 'gem_t4'
  | 'gem_t5'
  | 'gem_t6';

export type GearClassId =
  | 'med_helm'
  | 'full_helm'
  | 'coif'
  | 'cowl'
  | 'crown'
  | 'chainbody'
  | 'platebody'
  | 'jerkin'
  | 'robe_top'
  | 'platelegs'
  | 'chaps'
  | 'robe_bottoms'
  | 'gauntlets'
  | 'vambraces'
  | 'wraps'
  | 'sabatons'
  | 'treads'
  | 'slippers'
  | 'scimitar'
  | 'longsword'
  | 'battleaxe'
  | 'shortbow'
  | 'longbow'
  | 'battlestaff'
  | 'kite_shield'
  | 'sq_shield'
  | 'quiver'
  | 'spellbook'
  | 'signet'
  | 'amulet';

export interface EquipmentItem {
  id: string;
  name: string;
  baseType: string;
  slot: EquipSlot;
  rarity: ItemRarity;
  isWeapon: boolean;
  /** Semantic 2003-era OSRS silhouette class (optional for legacy save compatibility) */
  gearClass?: GearClassId;
  /** Semantic material tier ID (optional for legacy save compatibility) */
  materialTier?: MaterialTierId;
  /** Item Level (1..100) determines which property tiers can roll */
  itemLevel: number;
  /** +0 to +9 (Spirit Stone enhancement; scales base stats & golden glow) */
  enhancementLevel: number;
  baseStats: ItemBaseStats;
  modifiers: ItemModifier[];
  iconGlyph: string;
}

export type CurrencyId =
  | 'spiritStone'
  | 'rejuvenationStone'
  | 'transmutationStone'
  | 'prayerStone';

export type CurrencyPouch = Record<CurrencyId, number>;

export type BossFragmentId = 'emberCrown' | 'abyssalCore' | 'voidKey';

export type BossFragmentPouch = Record<BossFragmentId, number>;

export type MapMode =
  | 'sanctuary'
  | 'overworld'
  | 'side_dungeon'
  | 'campaign'
  | 'descent'
  | 'waystone'
  | 'pinnacle';

export type OverworldDirection = 'north' | 'south' | 'east' | 'west';

export type OverworldBiomeId = 'meadow' | 'marsh' | 'highlands' | 'ruins';

export type OverworldZoneId =
  | 'havenbrook'
  | 'ashwood_road'
  | 'ruined_watchpost'
  | 'mistfen_bog'
  | 'sunken_causeway'
  | 'cragspire_pass';

export interface ZoneExit {
  id: string;
  direction: OverworldDirection;
  label: string;
  triggerMin: Vec2;
  triggerMax: Vec2;
  markerPos: Vec2;
  target:
    | { kind: 'sanctuary'; spawnPos?: Vec2 }
    | { kind: 'overworld'; zoneId: OverworldZoneId; spawnPos: Vec2 };
}

export interface DungeonEntrance {
  id: string;
  name: string;
  subtitle: string;
  pos: Vec2;
  color: number;
  launch:
    | { kind: 'side_dungeon'; difficultyTier: number; regionIndex: number; name: string }
    | { kind: 'campaign'; stage: number }
    | { kind: 'descent'; depth: number }
    | { kind: 'waygate' };
}

export interface OverworldCampDef {
  id: string;
  pos: Vec2;
  radius: number;
  count: number;
  difficultyTier: number;
  respawnSeconds: number;
  /** Optional named Rare world monster leading this camp */
  namedRare?: {
    name: string;
    archetype: EnemyArchetype;
  };
}

export interface OverworldCacheDef {
  pos: Vec2;
  tier: 'standard' | 'ornate';
}

export type ShrineKind = 'haste' | 'frenzy' | 'aegis' | 'greed';

export interface ShrineState {
  id: number;
  kind: ShrineKind;
  name: string;
  pos: Vec2;
  used: boolean;
}

export interface ActiveBuff {
  kind: ShrineKind;
  name: string;
  description: string;
  color: string;
  remaining: number;
  duration: number;
}

export type ObeliskModId =
  | 'frenzied'
  | 'deadly'
  | 'fortified'
  | 'volatile'
  | 'swarming'
  | 'warded'
  | 'bloodthirsty'
  | 'relentless';

export type ObeliskRarity = 'magic' | 'rare' | 'unique';

export interface ObeliskModifier {
  id: ObeliskModId;
  label: string;
  rarityBonus: number;
  hpMult?: number;
  dmgMult?: number;
  speedMult?: number;
  extraDr?: number;
  extraEnemies?: number;
  grantMods?: EnemyModifier[];
}

export interface ObeliskState {
  id: number;
  name: string;
  rarity: ObeliskRarity;
  spawnMult: number;
  pos: Vec2;
  status: 'idle' | 'active' | 'completed';
  elapsed: number;
  wave2Spawned: boolean;
  enemyIds: number[];
  modifiers: ObeliskModifier[];
  lootRarityBonus: number;
}

export interface WaypointDef {
  zoneId: OverworldZoneId;
  name: string;
  pos: Vec2;
}

export interface WorldRegionDef {
  id: OverworldZoneId;
  name: string;
  regionName: string;
  biomeId: OverworldBiomeId;
  regionIndex: number;
  tierLabel: string;
  isSettlement?: boolean;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export type SanctuaryStationId =
  | 'waygate'
  | 'campaign_portal'
  | 'descent_portal'
  | 'waystone_portal'
  | 'forge'
  | 'altar'
  | 'stash'
  | 'overworld_portal'
  | 'return_portal';

export type NpcRole = 'stash' | 'healer' | 'scout' | 'smith' | 'waygate' | 'sanctuary' | 'lore';

export interface WorldNpc {
  id: string;
  name: string;
  title: string;
  pos: Vec2;
  role: NpcRole;
  accentColor: number;
  robeColor: string;
  dialogue: string[];
  /** Optional loop of patrol coordinates for living town movement */
  patrolPoints?: Vec2[];
  /** Optional ambient overhead chatter lines */
  barks?: string[];
}

export type WildlifeKind = 'sheep' | 'rabbit' | 'chicken' | 'frog' | 'raven';

export interface WildlifeEntity {
  id: number;
  kind: WildlifeKind;
  pos: Vec2;
  homePos: Vec2;
  targetPos: Vec2 | null;
  vel: Vec2;
  facingAngle: number;
  pauseTimer: number;
  hopPhase: number;
}

export interface NpcBark {
  npcId: string;
  text: string;
  pos: Vec2;
  age: number;
  maxAge: number;
}

export interface SanctuaryStation {
  id: SanctuaryStationId;
  name: string;
  subtitle: string;
  badge?: string;
  tier?: 'starter' | 'utility' | 'endgame';
  pos: Vec2;
  color: number;
}

export interface WaystoneItem {
  id: string;
  name: string;
  tier: number; // 1..16
  rarity: 'common' | 'magic' | 'rare';
  regionIndex: number; // 0, 1, 2
  mods: MapModifier[];
  summary: MapModSummary;
}

export interface GroundLoot {
  id: number;
  pos: Vec2;
  kind: 'equipment' | 'currency' | 'waystone' | 'fragment';
  item?: EquipmentItem;
  currencyId?: CurrencyId;
  waystone?: WaystoneItem;
  fragmentId?: BossFragmentId;
  amount?: number;
  age: number;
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

export type TileKind =
  | 'void'
  | 'floor'
  | 'path'
  | 'wall'
  | 'blocker'
  | 'pillar'
  | 'hazard'
  | 'start'
  | 'portal';

export type MapPropKind =
  | 'brazier'
  | 'rubble'
  | 'bones'
  | 'moss'
  | 'cracks'
  | 'crystal'
  | 'tree_pine'
  | 'tree_dead'
  | 'cottage'
  | 'stall'
  | 'campfire'
  | 'monolith'
  | 'table'
  | 'bookshelf'
  | 'rug'
  | 'crate';

export interface BuildingDef {
  id: string;
  name: string;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  doorTile: Vec2;
  roofStyle: 'thatch' | 'slate' | 'timber';
  interiorFloor: 'wood' | 'stone';
}

export interface MapProp {
  x: number;
  y: number;
  kind: MapPropKind;
  variant: number;
  scale?: number;
}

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

export type MapModifierCategory = 'defense' | 'tactical' | 'damage';

export interface MapModifier {
  id: string;
  name: string;
  label: string;
  category: MapModifierCategory;
  quantityBonus: number;
  currencyBonus: number;
  packSizeBonus: number;
}

export interface MapModSummary {
  enemyHpMult: number;
  enemyDamageMult: number;
  enemyDamageReduction: number;
  enemySpeedMult: number;
  enemyExtraProjectiles: number;
  extraRarePacks: number;
  enemyUnstoppable: boolean;
  enemyHitsApplyBurn: boolean;
  enemyHitsApplyChill: boolean;
  telegraphSpeedMult: number;
  quantityBonus: number;
  currencyBonus: number;
  packSizeBonus: number;
}

export interface WorldMap {
  id: string;
  name: string;
  mode: MapMode;
  regionId: string;
  regionName: string;
  regionIndex: number; // 0, 1, 2
  mapInRegion: number; // 1 or 2 (2 = Boss map)
  isBossMap: boolean;
  mapIndex: number; // effective difficulty tier 1..N
  descentDepth?: number;
  waystoneTier?: number;
  width: number;
  height: number;
  tiles: TileKind[][];
  /** Deterministic 0..1 spatial noise per tile for organic height/tone variation */
  noise: number[][];
  /** Quantized terrain elevation levels (0..3) for terraced heightmaps */
  elevation?: number[][];
  /** Non-blocking environmental props (braziers, rubble, moss, cracks, crystals) */
  props: MapProp[];
  /** Interactive hub stations (Sanctuary hideout & settlements) */
  stations: SanctuaryStation[];
  /** Interactive non-combat NPCs (settlements & frontier) */
  npcs?: WorldNpc[];
  /** Overworld zone ID when mode === 'overworld' */
  overworldZoneId?: OverworldZoneId;
  /** Optional outdoor biome palette override for Overworld zones */
  biomeId?: OverworldBiomeId;
  /** Per-tile biome IDs for seamless multi-biome continuous overworld */
  tileBiomes?: OverworldBiomeId[][];
  /** Named sub-regions inside the continuous overworld */
  worldRegions?: WorldRegionDef[];
  /** Walkable buildings with interior rooms & cutaway roofs */
  buildings?: BuildingDef[];
  /** Walkable zone border exits connecting Sanctuary & Overworld zones */
  zoneExits?: ZoneExit[];
  /** World-space dungeon entrances launching procedural runs */
  dungeonEntrances?: DungeonEntrance[];
  /** Respawning enemy camps in Overworld zones */
  overworldCamps?: OverworldCampDef[];
  /** Hidden treasure caches tucked in off-road Overworld clearings */
  overworldCaches?: OverworldCacheDef[];
  /** Interactive buff Shrines placed in dungeons & overworld zones */
  shrines?: Array<{ kind: ShrineKind; pos: Vec2 }>;
  /** Interactive Cursed Obelisks (ambush event POIs) */
  obelisks?: Array<{ pos: Vec2 }>;
  /** Discoverable fast-travel Waypoint (single zone) */
  waypoint?: WaypointDef;
  /** Discoverable fast-travel Waypoints across the continuous overworld */
  waypoints?: WaypointDef[];
  /** Skilling-lite gathering nodes (fishing, mining, foraging) */
  resourceNodes?: ResourceNodeDef[];
  /** Inspectable signposts, Notice Board, bookshelves, and monuments */
  inspectables?: InspectableDef[];
  /** PoE-style randomized map-level modifiers active on this floor */
  mapMods: MapModifier[];
  /** Aggregated numerical effects & reward bonuses from mapMods */
  modSummary: MapModSummary;
  startTile: Vec2;
  exitTile: Vec2;
  sectors: SectorInfo[];
}

export type EntityAnimName =
  | 'idle'
  | 'walk'
  | 'windup'
  | 'attack_lunge'
  | 'cast'
  | 'dash'
  | 'hit_stagger'
  | 'knockback'
  | 'spawn'
  | 'death';

export interface AnimTrigger {
  clip: EntityAnimName;
  seq: number;
}

export interface PlayerState {
  classId: ClassId;
  level: number;
  xp: number;
  xpToNextLevel: number;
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
  chillTimer: number;
  burnTimer: number;
  burnDps: number;
  isDead: boolean;
  path: Vec2[];
  clickTarget: Vec2 | null;
  animTrigger?: AnimTrigger;
}

export type EnemyTier = 'normal' | 'magic' | 'rare' | 'boss';
export type EnemyArchetype =
  | 'shambler'
  | 'archer'
  | 'brute'
  | 'skitter'
  | 'cultist'
  | 'hound'
  | 'golem'
  | 'boss';
export type EnemyModifier = 'swift' | 'volley' | 'nova' | 'juggernaut' | 'barrage';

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
  damageReduction: number; // 0..0.55 monster toughness from depth + map mods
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
  /** Optional Overworld camp ID for respawning packs */
  campId?: string;
  /** Spawn anchor for organic idle roaming */
  homePos: Vec2;
  /** Current idle stroll target (null while pausing) */
  wanderTarget: Vec2 | null;
  /** Countdown (seconds) until next idle stroll or pause */
  wanderTimer: number;
  /** Per-enemy lateral weave bias (-1 or +1) for natural movement */
  strafeDir: number;
  animTrigger?: AnimTrigger;
  /** Tracks triggered boss summon thresholds (0: none, 1: <=75%, 2: <=50%, 3: <=25%) */
  bossSummonStep?: number;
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
  chainLeft: number;
  canFork: boolean;
  hitIds: Set<number>;
  tags: SkillTag[];
  applyBurn?: boolean;
  applyChill?: boolean;
  knockback?: number;
  visualStyle?: 'arrow' | 'firebolt' | 'orb';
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
  visualStyle?: 'cleave' | 'default';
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
  /** True when virtual touch controls are the active input source */
  touchActive?: boolean;
  standStill: boolean;
  skillsPressed: Record<SkillSlotKey, boolean>;
  interactPressed: boolean;
  interactHeld: boolean;
  portalEnterPressed: boolean;
  returnToSanctuaryPressed: boolean;
  toggleInventoryPressed: boolean;
  toggleMinimapPressed: boolean;
  toggleOptionsMenuPressed: boolean;
  /** Positive = zoom in, negative = zoom out, 0 = unchanged */
  zoomDelta: number;
  zoomReset: boolean;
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

export interface UiLootLabel {
  id: number;
  label: string;
  rarity: ItemRarity | 'currency';
  screenX: number;
  screenY: number;
  isHighlighted: boolean;
}

export interface OnboardingProgress {
  welcomeDismissed: boolean;
  trackerDismissed: boolean;
  steps: {
    castSkill: boolean;
    enterFrontier: boolean;
    slayAndLoot: boolean;
    equipGear: boolean;
    craftOrSalvage: boolean;
  };
  slainCount: number;
  lootedItem: boolean;
}

export interface UiSnapshot {
  screen: GameScreen;
  inputMode: InputMode;
  gamepadConnected: boolean;
  gamepadName: string | null;
  selectedClassId: ClassId;
  playerName: string;
  playerLevel: number;
  playerXp: number;
  playerXpToNext: number;
  playerHp: number;
  playerMaxHp: number;
  playerArmor: number;
  playerPower: number;
  playerMoveSpeed: number;
  playerDead: boolean;
  playerPos: Vec2;
  mapName: string;
  mapMode: MapMode;
  regionName: string;
  regionIndex: number;
  isBossMap: boolean;
  bossAlive: boolean;
  bossName: string | null;
  mapMods: MapModifier[];
  mapQuantityBonus: number;
  mapCurrencyBonus: number;
  mapPackSizeBonus: number;
  runVictory: boolean;
  currentRunSummary: MapRunRecord | null;
  sfxMuted: boolean;
  skills: UiSkillState[];
  showMinimap: boolean;
  dockCollapsed: boolean;
  dockControllerFocused: boolean;
  salvageWarningDismissed: boolean;
  showWaygate: boolean;
  showStash: boolean;
  showWorldMap: boolean;
  showMastery: boolean;
  showQuestJournal: boolean;
  showNoticeBoard: boolean;
  activeInspectable: InspectableDef | null;
  nearInspectable: InspectableDef | null;
  slainBounties: string[];
  claimedBounties: string[];
  questProgress: QuestProgressMap;
  masteryRanks: MasteryRanks;
  unspentMasteryPoints: number;
  claimedMilestones: string[];
  milestoneBanner: { id: string; title: string; rewardSummary: string; seq: number } | null;
  critChance: number;
  critMultiplier: number;
  activeNpc: WorldNpc | null;
  waygateInitialTab: 'campaign' | 'descent' | 'waystone' | 'pinnacle';
  currentOverworldZoneId: OverworldZoneId | null;
  discoveredOverworldZones: OverworldZoneId[];
  discoveredWaypoints: OverworldZoneId[];
  activeBuffs: ActiveBuff[];
  nearShrine: { id: number; kind: ShrineKind; name: string } | null;
  nearObelisk: {
    id: number;
    name: string;
    rarity: ObeliskRarity;
    spawnMult: number;
    modifiers: string[];
    lootRarityBonus: number;
  } | null;
  hoveredObelisk: {
    id: number;
    name: string;
    rarity: ObeliskRarity;
    spawnMult: number;
    modifiers: string[];
    lootRarityBonus: number;
  } | null;
  obeliskHoldProgress: number;
  nearWaypoint: { zoneId: OverworldZoneId; name: string; discovered: boolean } | null;
  nearResourceNode: { id: number; kind: ResourceNodeKind; name: string } | null;
  activeGather: ActiveGatherState | null;
  supplies: SuppliesPouch;
  gatheringLevel: number;
  rationCooldown: number;
  tonicTimer: number;
  regionBanner: { name: string; subtitle: string; tierLabel: string; seq: number } | null;
  activeObeliskEvent: { remainingEnemies: number; wave: number } | null;
  nearStation: SanctuaryStation | null;
  nearNpc: WorldNpc | null;
  nearDungeonEntrance: DungeonEntrance | null;
  hasOverworldReturnPortal: boolean;
  overworldReturnZoneName: string | null;
  nearPortal: boolean;
  portalLabel: string;
  portalAllowsSanctuaryReturn: boolean;
  portalLockReason: string | null;
  portalStabilizeRemaining: number;
  portalHoldProgress: number;
  nearChest: boolean;
  nearLootLabel: string | null;
  mapIndex: number;
  descentDepth: number | null;
  waystoneTier: number | null;
  campaignCleared: number; // 0..6 stages completed
  descentBestDepth: number; // highest completed depth
  highestWaystoneTier: number; // 1..16
  pinnacleClears: number;
  waystones: WaystoneItem[];
  bossFragments: BossFragmentPouch;
  chestsOpened: number;
  chestsTotal: number;
  enemiesRemaining: number;
  enemiesTotal: number;
  focusedEnemy: UiEnemyTarget | null;
  equipped: Record<EquipSlot, EquipmentItem | null>;
  backpack: EquipmentItem[];
  stashTabs: EquipmentItem[][];
  currencies: CurrencyPouch;
  activeModifiers: CombatModifiers;
  craftFeedback: { text: string; success: boolean; seq: number } | null;
  onboarding: OnboardingProgress;
}

export type MapRunOutcome = 'in_progress' | 'completed' | 'died' | 'abandoned';

export interface MapRunRecord {
  id: string;
  classId: ClassId;
  regionId: string;
  regionName: string;
  mapName: string;
  mapIndex: number;
  isBossMap: boolean;
  startedAt: number;
  endedAt: number | null;
  unpausedSeconds: number;
  outcome: MapRunOutcome;
  xpGained: number;
  currencyGained: CurrencyPouch;
  killsByTier: {
    normal: number;
    magic: number;
    rare: number;
    boss: number;
  };
  chestsOpened: number;
  chestsTotal: number;
  damageDealt: number;
  damageTaken: number;
  bossDefeated: boolean;
}

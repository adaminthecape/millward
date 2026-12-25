import { sfx } from '../audio/sfx';
import {
  createSaveId,
  saveGlobalStashToDb,
  saveMapRunToDb,
  saveRunToDb,
  type RunSaveData,
} from '../storage/saveDb';
import {
  createBurstParticles,
  DEFAULT_MODIFIERS,
  executeSkill,
} from './combat/skillRunner';
import { CLASS_BY_ID } from './data/classes';
import { MASTERY_BY_ID } from './data/masteries';
import { aggregateMilestoneBonuses, PROGRESSION_MILESTONES } from './data/milestones';
import { getRegionForMapIndex } from './data/regions';
import { BOUNTY_WAYFINDING, QUEST_BY_ID, QUEST_LIST, QUEST_WAYFINDING } from './quests/quests';
import { updateEnemies } from './entities/enemyAi';
import { computeDifficultyScaling } from './entities/difficultyTuning';
import { createEnemy, rollObeliskModifiers, spawnMapEncounters, spawnOverworldCamp } from './entities/enemySpawner';
import { spawnOverworldWildlife, updateWildlife } from './entities/wildlife';
import { applyCurrencyToItem } from './items/crafting';
import {
  canClassEquipItem,
  CURRENCY_BY_ID,
  CURRENCY_MAX_STACK,
  getRequiredClassForItem,
} from './items/itemData';
import { computePlayerBuild, MAX_PLAYER_MOVE_SPEED } from './items/itemStats';
import {
  createItemId,
  createStarterWeapon,
  generateEquipmentItem,
  getSalvageYield,
  HIDDEN_CURRENCY_DROPRATE_TUNING,
  HIDDEN_GLOBAL_DROPRATE_TUNING,
  rollRandomCurrency,
} from './items/lootGenerator';
import {
  BOSS_FRAGMENTS,
  craftWaystone,
  generateWaystone,
} from './items/waystones';
import type {
  ActiveBuff,
  ActiveGatherState,
  AoEZoneState,
  BossFragmentId,
  BossFragmentPouch,
  AnimTrigger,
  ChestState,
  ClassId,
  CombatModifiers,
  CurrencyId,
  CurrencyPouch,
  DungeonEntrance,
  EnemyArchetype,
  EnemyModifier,
  EnemyState,
  EntityAnimName,
  EquipmentItem,
  EquipSlot,
  FloatingText,
  GameScreen,
  GroundLoot,
  InputIntent,
  InputMode,
  InspectableDef,
  OnboardingProgress,
  MapRunOutcome,
  MapRunRecord,
  MasteryId,
  MasteryRanks,
  NpcBark,
  ObeliskState,
  OverworldZoneId,
  ParticleState,
  PlayerState,
  ProjectileState,
  QuestId,
  QuestProgressMap,
  ResourceNodeState,
  SanctuaryStation,
  ShrineKind,
  ShrineState,
  SkillSlotKey,
  SuppliesPouch,
  UiEnemyTarget,
  UiSkillState,
  UiSnapshot,
  Vec2,
  WaypointDef,
  WaystoneItem,
  WildlifeEntity,
  WorldMap,
  WorldNpc,
} from './types';
import {
  buildContinuousOverworld,
  CONTINUOUS_SPAWN_BY_ZONE,
  CONTINUOUS_WAYPOINTS,
  findRegionAtPos,
} from './world/continuousOverworld';
import { generateNorthwestMap, type MapGenOptions } from './world/mapGenerator';
import {
  decodeExploredGrid,
  encodeExploredGrid,
  OVERWORLD_ZONES,
} from './world/overworld';
import { findPath, isCellWalkable } from './world/pathfinding';
import { createSanctuaryMap } from './world/sanctuaryMap';

const SLOT_ORDER: SkillSlotKey[] = ['primary', 'secondary', 'heavy', 'dash'];

const SLOT_GLYPHS: Record<SkillSlotKey, { keyLabel: string; xboxLabel: string }> = {
  primary: { keyLabel: 'Q / RMB', xboxLabel: 'X' },
  secondary: { keyLabel: 'W', xboxLabel: 'Y' },
  heavy: { keyLabel: 'E', xboxLabel: 'RB' },
  dash: { keyLabel: 'Space', xboxLabel: 'B' },
};

const SHRINE_META: Record<
  ShrineKind,
  { name: string; description: string; color: string; hexColor: number; duration: number }
> = {
  haste: {
    name: 'Shrine of Haste',
    description: '+32% Speed · -28% Cooldowns',
    color: '#34d399',
    hexColor: 0x34d399,
    duration: 25,
  },
  frenzy: {
    name: 'Shrine of Frenzy',
    description: '+38% Power',
    color: '#f87171',
    hexColor: 0xf87171,
    duration: 25,
  },
  aegis: {
    name: 'Shrine of Aegis',
    description: '+100% Armor · +45% Heal',
    color: '#60a5fa',
    hexColor: 0x60a5fa,
    duration: 25,
  },
  greed: {
    name: 'Shrine of Greed',
    description: '+85% Loot & Currency Luck',
    color: '#facc15',
    hexColor: 0xfacc15,
    duration: 30,
  },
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
  map: WorldMap = createSanctuaryMap();
  player: PlayerState;
  modifiers: CombatModifiers = { ...DEFAULT_MODIFIERS };

  enemies: EnemyState[] = [];
  enemiesTotal = 0;
  chests: ChestState[] = [];
  hoveredChestId: number | null = null;
  hoveredObeliskId: number | null = null;
  private pendingChestId: number | null = null;
  private portalUnlockTimer = 0;
  private portalHoldTimer = 0;
  private obeliskHoldTimer = 0;
  shrines: ShrineState[] = [];
  obelisks: ObeliskState[] = [];
  resourceNodes: ResourceNodeState[] = [];
  activeBuffs: ActiveBuff[] = [];
  activeGather: ActiveGatherState | null = null;
  supplies: SuppliesPouch = { rations: 2, tonics: 1, oreShards: 0 };
  gatheringLevel = 1;
  gatheringXp = 0;
  private rationCooldown = 0;
  private tonicTimer = 0;
  wildlife: WildlifeEntity[] = [];
  npcBarks: NpcBark[] = [];
  private npcPatrolState = new Map<string, { idx: number; pause: number; barkTimer: number }>();
  groundLoot: GroundLoot[] = [];
  explored: boolean[][] = [];
  projectiles: ProjectileState[] = [];
  aoeZones: AoEZoneState[] = [];
  floatingTexts: FloatingText[] = [];
  particles: ParticleState[] = [];

  equipped: Record<EquipSlot, EquipmentItem | null> = createEmptyEquipment();
  backpack: EquipmentItem[] = [];
  stashTabs: EquipmentItem[][] = [[], [], []];
  currencies: CurrencyPouch = createStarterCurrencies();
  waystones: WaystoneItem[] = createStarterWaystones();
  bossFragments: BossFragmentPouch = createEmptyFragments();
  campaignCleared = 0;
  descentBestDepth = 0;
  highestWaystoneTier = 1;
  pinnacleClears = 0;

  private dockCollapsed = false;
  private dockControllerFocused = false;
  private showWaygate = false;
  private showStash = false;
  private showWorldMap = false;
  private showMastery = false;
  private showQuestJournal = false;
  private showNoticeBoard = false;
  private activeInspectable: InspectableDef | null = null;
  private slainBounties = new Set<string>();
  private claimedBounties = new Set<string>();
  private questProgress: QuestProgressMap = {};
  private masteryRanks: MasteryRanks = {};
  private claimedMilestones = new Set<string>();
  private milestoneBanner: { id: string; title: string; rewardSummary: string; seq: number } | null =
    null;
  private milestoneBannerSeq = 1;
  private critChance = 0.1;
  private critMultiplier = 1.75;
  private hitStopTimer = 0;
  private activeNpc: WorldNpc | null = null;
  private waygateInitialTab: 'campaign' | 'descent' | 'waystone' | 'pinnacle' = 'campaign';
  private runVictory = false;
  private craftFeedback: { text: string; success: boolean; seq: number } | null = null;
  private craftSeq = 1;
  private regionBanner: { name: string; subtitle: string; tierLabel: string; seq: number } | null =
    null;
  private regionBannerSeq = 1;
  private onboarding: OnboardingProgress = createFreshOnboarding();
  private salvageWarningDismissed = false;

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
  private mapRunFlushTimer = 0;
  private zoneTransitionCooldown = 0;
  private overworldExplored = new Map<string, string>();
  private discoveredOverworldZones = new Set<OverworldZoneId>(['havenbrook']);
  discoveredWaypoints = new Set<OverworldZoneId>(['havenbrook']);
  private overworldReturnPoint: { zoneId: OverworldZoneId; pos: Vec2 } | null = null;
  private sanctuaryReturnPoint: { zoneId: OverworldZoneId; zoneName: string; pos: Vec2 } | null =
    null;
  private campRespawnTimers = new Map<string, number>();
  private saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private activeSaveId: string | null = null;
  private globalDropRateMult = 1.0;
  private currencyDropRateMult = 1.0;
  private difficultyMult = 1.0;
  private activeCharacterName = '';
  private activeSaveCreatedAt = 0;
  private onSaveUpdated: ((save: RunSaveData) => void) | null = null;
  private onMapRunUpdated: ((run: MapRunRecord) => void) | null = null;
  private currentMapRun: MapRunRecord | null = null;
  private listeners = new Set<SnapshotListener>();

  /** Visual pulse timer when a click-to-move target is set (consumed by renderer) */
  clickRippleAge = 1;
  clickRipplePos: Vec2 | null = null;
  screenShake = 0;

  constructor() {
    this.player = this.createPlayer('ranger');
    this.initFogOfWar();
  }

  private getOverworldFogKey(): string | null {
    if (this.map.mode !== 'overworld') return null;
    if (this.map.id === 'overworld-continuous-frontier') return 'continuous_frontier';
    return this.map.overworldZoneId ?? null;
  }

  private saveCurrentOverworldFog(): void {
    const key = this.getOverworldFogKey();
    if (key && this.explored.length > 0) {
      this.overworldExplored.set(key, encodeExploredGrid(this.explored));
    }
  }

  private initFogOfWar(): void {
    const key = this.getOverworldFogKey();
    if (key) {
      const saved = this.overworldExplored.get(key);
      if (saved) {
        this.explored = decodeExploredGrid(saved, this.map.width, this.map.height);
        this.revealFogAround(this.player.pos, 8.0);
        return;
      }
    }
    const revealAll = this.map.mode === 'sanctuary';
    this.explored = Array.from({ length: this.map.height }, () =>
      Array.from({ length: this.map.width }, () => revealAll),
    );
    if (!revealAll) {
      this.revealFogAround(this.player.pos, 8.0);
    }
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

  private createPlayer(classId: ClassId, level = 1, xp = 0): PlayerState {
    const cls = CLASS_BY_ID[classId];
    return {
      classId,
      level,
      xp,
      xpToNextLevel: xpRequiredForLevel(level),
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
      chillTimer: 0,
      burnTimer: 0,
      burnDps: 0,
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

  setOnSaveUpdated(cb: (save: RunSaveData) => void): void {
    this.onSaveUpdated = cb;
  }

  setOnMapRunUpdated(cb: (run: MapRunRecord) => void): void {
    this.onMapRunUpdated = cb;
  }

  private persistCurrentMapRun(): void {
    if (!this.currentMapRun) return;
    const copy = structuredClone(this.currentMapRun);
    this.onMapRunUpdated?.(copy);
    void saveMapRunToDb(copy);
  }

  private finalizeCurrentMapRun(outcome: MapRunOutcome): void {
    if (!this.currentMapRun || this.currentMapRun.outcome !== 'in_progress') return;
    this.currentMapRun.outcome = outcome;
    this.currentMapRun.endedAt = Date.now();
    this.persistCurrentMapRun();
  }

  exportSaveData(): RunSaveData {
    this.saveCurrentOverworldFog();
    const overworldExploredObj: Record<string, string> = {};
    for (const [zoneId, encoded] of this.overworldExplored.entries()) {
      overworldExploredObj[zoneId] = encoded;
    }
    const now = Date.now();
    if (!this.activeSaveId) {
      this.activeSaveId = createSaveId();
    }
    if (!this.activeSaveCreatedAt) {
      this.activeSaveCreatedAt = now;
    }
    const fallbackName = CLASS_BY_ID[this.player.classId]?.name ?? this.player.classId;
    const name = this.activeCharacterName.trim() || fallbackName;
    return {
      id: this.activeSaveId,
      name,
      version: 1,
      createdAt: this.activeSaveCreatedAt,
      savedAt: now,
      classId: this.player.classId,
      level: this.player.level,
      xp: this.player.xp,
      mapIndex: this.map.mapIndex,
      regionName: this.map.regionName,
      mapName: this.map.name,
      equipped: structuredClone(this.equipped),
      backpack: structuredClone(this.backpack),
      currencies: { ...this.currencies },
      sfxMuted: sfx.muted,
      campaignCleared: this.campaignCleared,
      descentBestDepth: this.descentBestDepth,
      highestWaystoneTier: this.highestWaystoneTier,
      pinnacleClears: this.pinnacleClears,
      waystones: structuredClone(this.waystones),
      bossFragments: { ...this.bossFragments },
      currentOverworldZoneId:
        this.map.mode === 'overworld' ? (this.map.overworldZoneId ?? null) : null,
      overworldExplored: overworldExploredObj,
      discoveredOverworldZones: Array.from(this.discoveredOverworldZones),
      discoveredWaypoints: Array.from(this.discoveredWaypoints),
      masteryRanks: { ...this.masteryRanks },
      claimedMilestones: Array.from(this.claimedMilestones),
      questProgress: structuredClone(this.questProgress),
      supplies: { ...this.supplies },
      gatheringLevel: this.gatheringLevel,
      gatheringXp: this.gatheringXp,
      slainBounties: Array.from(this.slainBounties),
      claimedBounties: Array.from(this.claimedBounties),
      onboarding: cloneOnboarding(this.onboarding),
      salvageWarningDismissed: this.salvageWarningDismissed,
    };
  }

  private schedulePersist(): void {
    if (this.screen !== 'playing') return;
    if (this.saveDebounceTimer !== null) {
      clearTimeout(this.saveDebounceTimer);
    }
    this.saveDebounceTimer = setTimeout(() => {
      this.saveDebounceTimer = null;
      const data = this.exportSaveData();
      this.onSaveUpdated?.(data);
      void saveRunToDb(data);
    }, 220);
  }

  private flushPersist(): void {
    if (this.screen !== 'playing') return;
    if (this.saveDebounceTimer !== null) {
      clearTimeout(this.saveDebounceTimer);
      this.saveDebounceTimer = null;
    }
    const data = this.exportSaveData();
    this.onSaveUpdated?.(data);
    void saveRunToDb(data);
  }

  loadFromSave(save: RunSaveData): void {
    this.activeSaveId = save.id || createSaveId();
    this.activeCharacterName =
      save.name?.trim() || CLASS_BY_ID[save.classId]?.name || save.classId;
    this.activeSaveCreatedAt = save.createdAt ?? save.savedAt ?? Date.now();
    this.sanctuaryReturnPoint = null;
    this.selectedClassId = save.classId;
    this.equipped = {
      ...createEmptyEquipment(),
      ...structuredClone(save.equipped),
    };
    this.backpack = structuredClone(save.backpack);
    // Migrate any legacy saves where a class had an incompatible weapon/offhand equipped
    for (const handSlot of ['leftHand', 'rightHand'] as const) {
      const equippedHand = this.equipped[handSlot];
      if (equippedHand && !canClassEquipItem(save.classId, equippedHand)) {
        this.equipped[handSlot] = null;
        if (this.backpack.length < 24) {
          this.backpack.push(equippedHand);
        } else {
          this.stashTabs[0].push(equippedHand);
          this.persistGlobalStash();
        }
      }
    }
    const repairedDuplicateIds = this.deduplicateItemIds();
    this.currencies = {
      ...createStarterCurrencies(),
      ...save.currencies,
    };
    this.campaignCleared = save.campaignCleared ?? Math.max(0, Math.min(6, (save.mapIndex ?? 1) - 1));
    this.descentBestDepth = save.descentBestDepth ?? 0;
    this.highestWaystoneTier = Math.max(1, save.highestWaystoneTier ?? 1);
    this.pinnacleClears = save.pinnacleClears ?? 0;
    this.waystones =
      save.waystones && save.waystones.length > 0
        ? structuredClone(save.waystones)
        : createStarterWaystones();
    this.bossFragments = {
      ...createEmptyFragments(),
      ...(save.bossFragments ?? {}),
    };
    sfx.muted = Boolean(save.sfxMuted);
    this.overworldExplored.clear();
    if (save.overworldExplored) {
      for (const [k, v] of Object.entries(save.overworldExplored)) {
        this.overworldExplored.set(k, v);
      }
    }
    this.discoveredOverworldZones = new Set<OverworldZoneId>(
      save.discoveredOverworldZones && save.discoveredOverworldZones.length > 0
        ? save.discoveredOverworldZones
        : ['havenbrook'],
    );
    this.discoveredWaypoints = new Set<OverworldZoneId>(
      save.discoveredWaypoints && save.discoveredWaypoints.length > 0
        ? save.discoveredWaypoints
        : ['havenbrook'],
    );
    this.masteryRanks = save.masteryRanks ? { ...save.masteryRanks } : {};
    this.claimedMilestones = new Set<string>(save.claimedMilestones ?? []);
    this.milestoneBanner = null;
    this.showMastery = false;
    this.questProgress = save.questProgress ? structuredClone(save.questProgress) : {};
    this.showQuestJournal = false;
    this.supplies = save.supplies
      ? { rations: save.supplies.rations ?? 2, tonics: save.supplies.tonics ?? 1, oreShards: save.supplies.oreShards ?? 0 }
      : { rations: 2, tonics: 1, oreShards: 0 };
    this.gatheringLevel = Math.max(1, save.gatheringLevel ?? 1);
    this.gatheringXp = Math.max(0, save.gatheringXp ?? 0);
    this.activeGather = null;
    this.rationCooldown = 0;
    this.tonicTimer = 0;
    this.slainBounties = new Set<string>(save.slainBounties ?? []);
    this.claimedBounties = new Set<string>(save.claimedBounties ?? []);
    this.showNoticeBoard = false;
    this.activeInspectable = null;
    this.overworldReturnPoint = null;
    this.dockCollapsed =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    this.dockControllerFocused = false;
    this.showWaygate = false;
    this.craftFeedback = null;
    this.onboarding = save.onboarding
      ? normalizeOnboarding(save.onboarding)
      : createLegacyCompletedOnboarding();
    this.salvageWarningDismissed = Boolean(save.salvageWarningDismissed);
    this.player.level = Math.max(1, save.level ?? 1);
    this.player.xp = Math.max(0, save.xp ?? 0);
    this.evaluateMilestones(true);
    if (save.currentOverworldZoneId && OVERWORLD_ZONES[save.currentOverworldZoneId]) {
      this.enterOverworldZone(save.currentOverworldZoneId, undefined, true);
    } else {
      this.enterSanctuary(true);
    }
    if (repairedDuplicateIds) {
      this.schedulePersist();
    }
  }

  /** Repair any colliding item IDs or missing itemLevel from older saves */
  private deduplicateItemIds(): boolean {
    const seen = new Set<string>();
    let repaired = false;
    const ensureUnique = (item: EquipmentItem | null) => {
      if (!item) return;
      if (!item.id || seen.has(item.id)) {
        item.id = createItemId();
        repaired = true;
      }
      if (!item.itemLevel) {
        item.itemLevel = 1;
        repaired = true;
      }
      seen.add(item.id);
    };
    for (const eq of Object.values(this.equipped)) {
      ensureUnique(eq);
    }
    for (const item of this.backpack) {
      ensureUnique(item);
    }
    return repaired;
  }

  startGame(classId?: ClassId, _mapIndex = 1, keepGear = false, characterName?: string): void {
    if (classId) this.selectedClassId = classId;
    if (!keepGear) {
      this.activeSaveId = createSaveId();
      this.activeCharacterName =
        characterName?.trim() || CLASS_BY_ID[this.selectedClassId]?.name || this.selectedClassId;
      this.activeSaveCreatedAt = Date.now();
      this.sanctuaryReturnPoint = null;
      this.equipped = createEmptyEquipment();
      this.equipped.leftHand = createStarterWeapon(this.selectedClassId);
      this.backpack = [];
      this.currencies = createStarterCurrencies();
      this.waystones = createStarterWaystones();
      this.bossFragments = createEmptyFragments();
      this.campaignCleared = 0;
      this.descentBestDepth = 0;
      this.highestWaystoneTier = 1;
      this.pinnacleClears = 0;
      this.player.level = 1;
      this.player.xp = 0;
      this.overworldExplored.clear();
      this.discoveredOverworldZones = new Set<OverworldZoneId>(['havenbrook']);
      this.discoveredWaypoints = new Set<OverworldZoneId>(['havenbrook']);
      this.masteryRanks = {};
      this.claimedMilestones.clear();
      this.milestoneBanner = null;
      this.showMastery = false;
      this.questProgress = {};
      this.showQuestJournal = false;
      this.supplies = { rations: 2, tonics: 1, oreShards: 0 };
      this.gatheringLevel = 1;
      this.gatheringXp = 0;
      this.activeGather = null;
      this.rationCooldown = 0;
      this.tonicTimer = 0;
      this.slainBounties.clear();
      this.claimedBounties.clear();
      this.showNoticeBoard = false;
      this.activeInspectable = null;
      this.activeBuffs = [];
      this.overworldReturnPoint = null;
      this.dockCollapsed =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches;
      this.dockControllerFocused = false;
      this.showWaygate = false;
      this.craftFeedback = null;
      this.onboarding = createFreshOnboarding();
      this.salvageWarningDismissed = false;
      this.launchCampaign(1);
      return;
    }
    this.enterSanctuary(true);
  }

  enterSanctuary(abandonActiveRun = true, spawnPos?: Vec2): void {
    // Remember exact overworld spot so Sanctuary spawns a glowing Return Portal back out
    if (this.map.mode === 'overworld' && this.map.overworldZoneId) {
      this.sanctuaryReturnPoint = {
        zoneId: this.map.overworldZoneId,
        zoneName: this.map.name,
        pos: { x: this.player.pos.x, y: this.player.pos.y },
      };
    }
    this.saveCurrentOverworldFog();
    if (abandonActiveRun) {
      this.finalizeCurrentMapRun('abandoned');
    }
    this.overworldReturnPoint = null;
    this.campRespawnTimers.clear();
    this.currentMapRun = null;
    this.map = createSanctuaryMap({
      returnPortalZoneName: this.sanctuaryReturnPoint?.zoneName ?? null,
      nextCampaignStage: Math.min(6, this.campaignCleared + 1),
    });
    this.runVictory = false;
    this.showWaygate = false;
    this.showStash = false;
    this.activeNpc = null;
    this.player = this.createPlayer(this.selectedClassId, this.player.level, this.player.xp);
    if (spawnPos) {
      this.player.pos = { x: spawnPos.x, y: spawnPos.y };
    }
    this.recomputePlayerStats(true);
    this.enemies = [];
    this.chests = [];
    this.initMapPois();
    this.groundLoot = [];
    this.enemiesTotal = 0;
    this.initFogOfWar();
    this.projectiles = [];
    this.aoeZones = [];
    this.floatingTexts = [];
    this.particles = [];
    this.lastDamagedEnemyId = null;
    this.skillCooldowns = { primary: 0, secondary: 0, heavy: 0, dash: 0 };
    this.zoneTransitionCooldown = 0.75;
    this.screen = 'playing';
    this.clickRipplePos = null;
    this.clickRippleAge = 1;
    this.screenShake = 0;
    this.emitSnapshot();
    this.schedulePersist();
  }

  enterOverworldZone(
    zoneId: OverworldZoneId,
    spawnPos?: Vec2,
    abandonActiveRun = true,
  ): void {
    const def = OVERWORLD_ZONES[zoneId];
    if (!def) return;
    this.saveCurrentOverworldFog();
    if (abandonActiveRun) {
      this.finalizeCurrentMapRun('abandoned');
    }
    this.currentMapRun = null;
    this.campRespawnTimers.clear();
    this.map = buildContinuousOverworld(zoneId);
    this.discoveredOverworldZones.add(zoneId);
    this.evaluateMilestones();
    if (!this.onboarding.steps.enterFrontier) {
      this.onboarding.steps.enterFrontier = true;
    }
    this.runVictory = false;
    this.showWaygate = false;
    this.showStash = false;
    this.showWorldMap = false;
    this.activeNpc = null;
    this.dockControllerFocused = false;
    this.player = this.createPlayer(this.selectedClassId, this.player.level, this.player.xp);
    const targetSpawn = spawnPos ?? CONTINUOUS_SPAWN_BY_ZONE[zoneId] ?? def.defaultSpawn;
    this.player.pos = { x: targetSpawn.x, y: targetSpawn.y };
    this.syncContinuousRegion(false);
    this.recomputePlayerStats(true);

    this.enemies = [];
    for (const camp of this.map.overworldCamps ?? []) {
      this.enemies.push(
        ...spawnOverworldCamp(this.map, camp, this.enemies, this.difficultyMult, this.player.level),
      );
    }
    this.chests = (this.map.overworldCaches ?? []).map((c) => ({
      id: this.allocateId(),
      pos: { x: c.pos.x, y: c.pos.y },
      opened: false,
      tier: c.tier,
    }));
    this.initMapPois();
    this.groundLoot = [];
    this.enemiesTotal = this.enemies.length;
    this.initFogOfWar();
    this.projectiles = [];
    this.aoeZones = [];
    this.floatingTexts = [];
    this.particles = [];
    this.lastDamagedEnemyId = null;
    this.skillCooldowns = { primary: 0, secondary: 0, heavy: 0, dash: 0 };
    this.zoneTransitionCooldown = 0.75;
    this.screen = 'playing';
    this.clickRipplePos = null;
    this.clickRippleAge = 1;
    this.screenShake = 0;
    this.emitSnapshot();
    this.schedulePersist();
  }

  private returnAfterDungeon(): void {
    if (this.overworldReturnPoint) {
      const { zoneId, pos } = this.overworldReturnPoint;
      this.overworldReturnPoint = null;
      this.enterOverworldZone(zoneId, pos, false);
      return;
    }
    this.enterSanctuary(false);
  }

  /**
   * Initializes an isolated, non-persisted combat showcase for the Graphics Benchmark.
   * Never writes to IndexedDB or alters any saved run.
   */
  setupBenchmarkScene(): void {
    this.activeSaveId = null;
    this.onSaveUpdated = null;
    this.onMapRunUpdated = null;
    this.currentMapRun = null;
    this.showWaygate = false;
    this.dockControllerFocused = false;
    this.map = generateNorthwestMap(3, { mode: 'campaign' });
    this.runVictory = false;
    this.player = this.createPlayer('ranger', 12, 0);
    this.recomputePlayerStats(true);

    const encounters = spawnMapEncounters(this.map, 1.0);
    this.enemies = encounters.enemies;
    this.chests = encounters.chests;
    this.initMapPois();
    this.groundLoot = [];
    this.enemiesTotal = this.enemies.length;
    this.explored = Array.from({ length: this.map.height }, () =>
      Array.from({ length: this.map.width }, () => true),
    );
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
  }

  private launchExpedition(mapIndex: number, options: MapGenOptions): void {
    this.finalizeCurrentMapRun('abandoned');
    if (!this.onboarding.steps.enterFrontier && (options.mode !== 'campaign' || mapIndex > 1)) {
      this.onboarding.steps.enterFrontier = true;
    }
    this.showWaygate = false;
    this.dockControllerFocused = false;
    this.map = generateNorthwestMap(mapIndex, options);
    this.runVictory = false;
    this.player = this.createPlayer(this.selectedClassId, this.player.level, this.player.xp);
    this.recomputePlayerStats(true);

    const encounters = spawnMapEncounters(this.map, this.difficultyMult, this.player.level);
    this.enemies = encounters.enemies;
    this.chests = encounters.chests;
    this.initMapPois();
    this.groundLoot = [];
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
    this.mapRunFlushTimer = 0;

    this.currentMapRun = {
      id: `run-${Date.now()}-${Math.floor(Math.random() * 1e5)}`,
      classId: this.player.classId,
      regionId: this.map.regionId,
      regionName: this.map.regionName,
      mapName: this.map.name,
      mapIndex: this.map.mapIndex,
      isBossMap: this.map.isBossMap,
      startedAt: Date.now(),
      endedAt: null,
      unpausedSeconds: 0,
      outcome: 'in_progress',
      xpGained: 0,
      currencyGained: {
        spiritStone: 0,
        rejuvenationStone: 0,
        transmutationStone: 0,
        prayerStone: 0,
      },
      killsByTier: { normal: 0, magic: 0, rare: 0, boss: 0 },
      chestsOpened: 0,
      chestsTotal: this.chests.length,
      damageDealt: 0,
      damageTaken: 0,
      bossDefeated: false,
    };
    this.persistCurrentMapRun();
    if (this.map.mode === 'descent') {
      const depth = this.map.descentDepth ?? this.map.mapIndex;
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: this.player.pos.x, y: this.player.pos.y },
        text: depth % 5 === 0 ? `Depth ${depth} · Vault Boss` : `Depth ${depth}`,
        color: '#2dd4bf',
        age: 0,
        maxAge: 1.5,
        scale: 1.3,
      });
    } else if (this.map.mode === 'campaign') {
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: this.player.pos.x, y: this.player.pos.y },
        text: `Stage ${this.map.mapIndex} · ${this.map.name}`,
        color: '#fde68a',
        age: 0,
        maxAge: 1.5,
        scale: 1.25,
      });
    }
    sfx.playPortal();
    this.emitSnapshot();
    this.schedulePersist();
  }

  launchCampaign(stage: number): void {
    const clamped = Math.max(1, Math.min(6, Math.round(stage)));
    this.launchExpedition(clamped, { mode: 'campaign' });
  }

  launchSideDungeon(difficultyTier: number, regionIndex: number, name: string): void {
    const tier = Math.max(1, Math.round(difficultyTier));
    this.launchExpedition(tier, {
      mode: 'side_dungeon',
      regionIndexOverride: regionIndex,
      isBossOverride: false,
      customName: name,
    });
  }

  launchDescent(depth: number): void {
    const d = Math.max(1, Math.round(depth));
    this.launchExpedition(d, {
      mode: 'descent',
      descentDepth: d,
      isBossOverride: d % 5 === 0,
    });
  }

  launchWaystone(waystoneId: string): void {
    const idx = this.waystones.findIndex((w) => w.id === waystoneId);
    if (idx === -1) return;
    const [ws] = this.waystones.splice(idx, 1);
    this.launchExpedition(ws.tier, {
      mode: 'waystone',
      regionIndexOverride: ws.regionIndex,
      isBossOverride: true,
      customName: ws.name,
      fixedMods: ws.mods,
      fixedSummary: ws.summary,
      waystoneTier: ws.tier,
    });
  }

  launchPinnacle(): void {
    if (
      this.bossFragments.emberCrown < 1 ||
      this.bossFragments.abyssalCore < 1 ||
      this.bossFragments.voidKey < 1
    ) {
      return;
    }
    this.bossFragments.emberCrown -= 1;
    this.bossFragments.abyssalCore -= 1;
    this.bossFragments.voidKey -= 1;
    const pinnacleTier = Math.max(8, this.highestWaystoneTier + 3);
    this.launchExpedition(pinnacleTier, { mode: 'pinnacle' });
  }

  craftWaystoneItem(currencyId: CurrencyId, waystoneId: string): void {
    const ws = this.waystones.find((w) => w.id === waystoneId);
    if (!ws) return;
    const result = craftWaystone(currencyId, ws, this.currencies, this.highestWaystoneTier);
    if (result.consumed) {
      sfx.playCraft(result.success);
    }
    this.craftFeedback = {
      text: result.message,
      success: result.success,
      seq: this.craftSeq++,
    };
    this.emitSnapshot();
    if (result.consumed) {
      this.schedulePersist();
    }
  }

  openWaygate(tab: 'campaign' | 'descent' | 'waystone' | 'pinnacle' = 'campaign'): void {
    this.waygateInitialTab = tab;
    this.showWaygate = true;
    this.showStash = false;
    this.activeNpc = null;
    this.dockControllerFocused = false;
    this.emitSnapshot();
  }

  isWelcomeOpen(): boolean {
    return this.screen === 'playing' && !this.onboarding.welcomeDismissed;
  }

  getOnboardingProgress(): OnboardingProgress {
    return this.onboarding;
  }

  dismissWelcome(alsoHideTracker = false): void {
    if (this.onboarding.welcomeDismissed && !alsoHideTracker) return;
    this.onboarding.welcomeDismissed = true;
    if (alsoHideTracker) {
      this.onboarding.trackerDismissed = true;
    }
    this.emitSnapshot();
    this.schedulePersist();
  }

  dismissOnboardingTracker(): void {
    if (this.onboarding.trackerDismissed) return;
    this.onboarding.trackerDismissed = true;
    this.emitSnapshot();
    this.schedulePersist();
  }

  dismissSalvageWarning(): void {
    if (this.salvageWarningDismissed) return;
    this.salvageWarningDismissed = true;
    this.emitSnapshot();
    this.schedulePersist();
  }

  reopenOnboardingTracker(): void {
    if (!this.onboarding.trackerDismissed) return;
    this.onboarding.trackerDismissed = false;
    this.emitSnapshot();
    this.schedulePersist();
  }

  closeWaygate(): void {
    if (!this.showWaygate) return;
    this.showWaygate = false;
    this.emitSnapshot();
  }

  isWaygateOpen(): boolean {
    return this.showWaygate;
  }

  // ===== Global Stash (Equipment-Only, Shared Across Characters) =====
  hydrateGlobalStash(tabs: EquipmentItem[][]): void {
    this.stashTabs = [
      structuredClone(tabs[0] ?? []),
      structuredClone(tabs[1] ?? []),
      structuredClone(tabs[2] ?? []),
    ];
    this.emitSnapshot();
  }

  private persistGlobalStash(): void {
    void saveGlobalStashToDb({
      version: 1,
      updatedAt: Date.now(),
      tabs: structuredClone(this.stashTabs),
    });
  }

  openStash(): void {
    this.showStash = true;
    this.showWaygate = false;
    this.activeNpc = null;
    this.dockControllerFocused = false;
    this.emitSnapshot();
  }

  closeStash(): void {
    if (!this.showStash) return;
    this.showStash = false;
    this.emitSnapshot();
  }

  isStashOpen(): boolean {
    return this.showStash;
  }

  toggleWorldMap(): void {
    this.showWorldMap = !this.showWorldMap;
    if (this.showWorldMap) {
      this.showWaygate = false;
      this.showStash = false;
      this.activeNpc = null;
      this.dockControllerFocused = false;
    }
    this.emitSnapshot();
  }

  closeWorldMap(): void {
    if (!this.showWorldMap) return;
    this.showWorldMap = false;
    this.emitSnapshot();
  }

  isWorldMapOpen(): boolean {
    return this.showWorldMap;
  }

  depositToStash(itemId: string, tabIndex: number): void {
    const tab = this.stashTabs[tabIndex];
    if (!tab || tab.length >= 24) {
      this.craftFeedback = { text: 'Stash tab is full (24/24).', success: false, seq: this.craftSeq++ };
      this.emitSnapshot();
      return;
    }
    const idx = this.backpack.findIndex((it) => it.id === itemId);
    if (idx === -1) return;
    const [item] = this.backpack.splice(idx, 1);
    tab.push(item);
    sfx.playPickup();
    this.persistGlobalStash();
    this.schedulePersist();
    this.emitSnapshot();
  }

  withdrawFromStash(tabIndex: number, itemId: string): void {
    const tab = this.stashTabs[tabIndex];
    if (!tab) return;
    if (this.backpack.length >= 24) {
      this.craftFeedback = { text: 'Backpack is full (24/24).', success: false, seq: this.craftSeq++ };
      this.emitSnapshot();
      return;
    }
    const idx = tab.findIndex((it) => it.id === itemId);
    if (idx === -1) return;
    const [item] = tab.splice(idx, 1);
    this.backpack.push(item);
    sfx.playPickup();
    this.persistGlobalStash();
    this.schedulePersist();
    this.emitSnapshot();
  }

  // ===== Data-Driven NPC Dialog & Services =====
  openNpcDialog(npc: WorldNpc): void {
    this.activeNpc = npc;
    this.showWaygate = false;
    this.showStash = false;
    this.dockControllerFocused = false;
    this.player.path = [];
    this.player.clickTarget = null;
    this.emitSnapshot();
  }

  closeNpcDialog(): void {
    if (!this.activeNpc) return;
    this.activeNpc = null;
    this.emitSnapshot();
  }

  isNpcDialogOpen(): boolean {
    return this.activeNpc !== null;
  }

  triggerNpcService(): void {
    const npc = this.activeNpc;
    if (!npc) return;
    this.activeNpc = null;
    switch (npc.role) {
      case 'stash':
        this.openStash();
        return;
      case 'waygate':
        this.openWaygate('campaign');
        return;
      case 'smith':
        this.dockCollapsed = false;
        if (this.inputMode === 'gamepad') this.dockControllerFocused = true;
        this.emitSnapshot();
        return;
      case 'sanctuary':
        this.enterSanctuary(false);
        return;
      case 'healer':
        this.player.hp = this.player.maxHp;
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { x: this.player.pos.x, y: this.player.pos.y - 0.6 },
          text: 'Wounds Restored!',
          color: '#4ade80',
          age: 0,
          maxAge: 1.4,
          scale: 1.2,
        });
        sfx.playPickup();
        this.emitSnapshot();
        return;
      default:
        this.emitSnapshot();
    }
  }

  private isContinuousProgressionMap(): boolean {
    if (this.map.mode === 'descent') return true;
    if (this.map.mode === 'campaign' && this.map.mapIndex < 6) return true;
    return false;
  }

  private recordMapCompletion(): void {
    this.finalizeCurrentMapRun('completed');

    if (this.map.mode === 'campaign') {
      if (this.map.mapIndex > this.campaignCleared) {
        this.campaignCleared = Math.min(6, this.map.mapIndex);
      }
    } else if (this.map.mode === 'descent') {
      const d = this.map.descentDepth ?? this.map.mapIndex;
      if (d > this.descentBestDepth) {
        this.descentBestDepth = d;
      }
    } else if (this.map.mode === 'waystone') {
      const t = this.map.waystoneTier ?? this.map.mapIndex;
      if (t >= this.highestWaystoneTier) {
        this.highestWaystoneTier = Math.min(16, t + 1);
      }
    } else if (this.map.mode === 'pinnacle') {
      this.pinnacleClears += 1;
    }
    this.evaluateMilestones();
  }

  advanceToNextMap(): void {
    if (!this.isPortalReady()) return;
    this.recordMapCompletion();

    if (this.map.mode === 'campaign') {
      if (this.map.mapIndex >= 6) {
        sfx.playPortal();
        this.runVictory = true;
        this.schedulePersist();
        this.emitSnapshot();
        return;
      }
      // Advance directly to the next stage along the Campaign Trail
      this.launchCampaign(this.map.mapIndex + 1);
      return;
    }

    if (this.map.mode === 'descent') {
      const d = this.map.descentDepth ?? this.map.mapIndex;
      // Descend directly into the next depth instead of returning to Sanctuary
      this.launchDescent(d + 1);
      return;
    }

    if (this.map.mode === 'pinnacle') {
      sfx.playPortal();
      this.runVictory = true;
      this.schedulePersist();
      this.emitSnapshot();
      return;
    }

    // Waystone expeditions return to Overworld doorway (if entered from Overworld) or Sanctuary
    sfx.playPortal();
    this.returnAfterDungeon();
  }

  completeAndReturnToSanctuary(): void {
    if (!this.isPortalReady() || !this.isNearPortal()) return;
    this.recordMapCompletion();
    sfx.playPortal();
    this.returnAfterDungeon();
  }

  continueEndless(): void {
    this.runVictory = false;
    sfx.playPortal();
    this.returnAfterDungeon();
  }

  toggleMute(): void {
    sfx.muted = !sfx.muted;
    this.emitSnapshot();
    this.schedulePersist();
  }

  private getActiveBoss(): EnemyState | null {
    return this.enemies.find((e) => e.tier === 'boss' && e.hp > 0) ?? null;
  }

  private isBossAlive(): boolean {
    return Boolean(this.getActiveBoss());
  }

  respawn(): void {
    this.enterSanctuary(true);
  }

  toggleDockCollapsed(): void {
    this.dockCollapsed = !this.dockCollapsed;
    this.dockControllerFocused = false;
    this.emitSnapshot();
  }

  setDockCollapsed(collapsed: boolean): void {
    if (this.dockCollapsed === collapsed && !this.dockControllerFocused) return;
    this.dockCollapsed = collapsed;
    if (collapsed) {
      this.dockControllerFocused = false;
    }
    this.emitSnapshot();
  }

  isDockCollapsed(): boolean {
    return this.dockCollapsed;
  }

  isDockControllerFocused(): boolean {
    return this.dockControllerFocused;
  }

  setDockControllerFocused(focused: boolean): void {
    if (focused) {
      this.dockCollapsed = false;
    }
    if (this.dockControllerFocused === focused) return;
    this.dockControllerFocused = focused;
    this.emitSnapshot();
  }

  private recomputePlayerStats(refillHp = false): void {
    const cls = CLASS_BY_ID[this.player.classId];
    const prevMaxHp = this.player.maxHp;
    const levelBonusHp = (this.player.level - 1) * 8;
    const levelBonusPower = (this.player.level - 1) * 2;
    const scaledClassBase = {
      ...cls.baseStats,
      maxHp: cls.baseStats.maxHp + levelBonusHp,
      power: cls.baseStats.power + levelBonusPower,
    };
    const build = computePlayerBuild(scaledClassBase, this.equipped);
    this.modifiers = { ...build.modifiers };
    let maxHp = build.stats.maxHp;
    let armor = build.stats.armor;
    let power = build.stats.power;
    let moveSpeed = build.stats.moveSpeed;

    // Layer Phase 4 Mastery perks
    const rKeen = this.masteryRanks.keen_edge ?? 0;
    const rRelentless = this.masteryRanks.relentless_strikes ?? 0;
    const rSwift = this.masteryRanks.swift_footwork ?? 0;
    const rExpansive = this.masteryRanks.expansive_force ?? 0;
    const rBulwark = this.masteryRanks.iron_bulwark ?? 0;
    const rSiphon = this.masteryRanks.siphoning_strikes ?? 0;
    const rFortune = this.masteryRanks.fortune_seeker ?? 0;
    const rElemental = this.masteryRanks.elemental_attunement ?? 0;

    this.critChance = 0.1 + rKeen * 0.05;
    this.critMultiplier = 1.75 + rKeen * 0.12;
    if (rRelentless > 0 || rElemental > 0) {
      power = Math.round(power * (1 + rRelentless * 0.1 + rElemental * 0.06));
    }
    if (rSwift > 0) {
      moveSpeed *= 1 + rSwift * 0.07;
      this.modifiers.cooldownMultiplier *= Math.max(0.55, 1 - rSwift * 0.06);
    }
    if (rExpansive > 0) {
      this.modifiers.aoeMultiplier *= 1 + rExpansive * 0.12;
      this.modifiers.extraPierce += rExpansive >= 4 ? 2 : 1;
    }
    if (rBulwark > 0) {
      maxHp += rBulwark * 22;
      armor += rBulwark * 14;
    }
    if (rSiphon > 0) {
      this.modifiers.lifeOnHit += rSiphon * 2;
      this.modifiers.lifeOnKill += rSiphon * 6;
    }
    if (rFortune > 0) {
      this.modifiers.lootRarityBonus += rFortune * 25;
    }
    if (rElemental >= 1) {
      this.modifiers.hitsApplyBurn = true;
    }
    if (rElemental >= 2) {
      this.modifiers.hitsApplyChill = true;
    }

    // Layer permanent Progression Milestone bonuses
    const mBonus = aggregateMilestoneBonuses(this.claimedMilestones);
    if (mBonus.maxHpPct > 0) {
      maxHp = Math.round(maxHp * (1 + mBonus.maxHpPct / 100));
    }
    if (mBonus.armorPct > 0) {
      armor = Math.round(armor * (1 + mBonus.armorPct / 100));
    }
    if (mBonus.powerPct > 0) {
      power = Math.round(power * (1 + mBonus.powerPct / 100));
    }
    if (mBonus.moveSpeedPct > 0) {
      moveSpeed *= 1 + mBonus.moveSpeedPct / 100;
    }
    if (mBonus.critChancePct > 0) {
      this.critChance += mBonus.critChancePct / 100;
    }
    if (mBonus.lootRarityBonus > 0) {
      this.modifiers.lootRarityBonus += mBonus.lootRarityBonus;
    }
    if (mBonus.cooldownReductionPct > 0) {
      this.modifiers.cooldownMultiplier *= Math.max(0.5, 1 - mBonus.cooldownReductionPct / 100);
    }

    // Layer active Herbal Tonic buff (+15% Power & +15% Move Speed)
    if (this.tonicTimer > 0) {
      power = Math.round(power * 1.15);
      moveSpeed *= 1.15;
    }

    // Layer active Shrine buffs
    for (const buff of this.activeBuffs) {
      if (buff.remaining <= 0) continue;
      if (buff.kind === 'haste') {
        moveSpeed *= 1.32;
        this.modifiers.cooldownMultiplier *= 0.72;
      } else if (buff.kind === 'frenzy') {
        power = Math.round(power * 1.38);
      } else if (buff.kind === 'aegis') {
        armor = Math.round(armor * 2.0);
      } else if (buff.kind === 'greed') {
        this.modifiers.lootRarityBonus += 85;
      }
    }

    this.player.maxHp = maxHp;
    this.player.armor = armor;
    this.player.power = power;
    this.player.moveSpeed = Math.min(MAX_PLAYER_MOVE_SPEED, moveSpeed);
    if (refillHp) {
      this.player.hp = this.player.maxHp;
    } else if (this.player.maxHp > prevMaxHp) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + (this.player.maxHp - prevMaxHp));
    } else {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp);
    }
  }

  equipItem(itemId: string): void {
    const idx = this.backpack.findIndex((i) => i.id === itemId);
    if (idx === -1) return;
    const item = this.backpack[idx];
    if (!canClassEquipItem(this.player.classId, item)) {
      const req = getRequiredClassForItem(item);
      const reqLabel = req ? req.charAt(0).toUpperCase() + req.slice(1) : 'another class';
      this.craftFeedback = {
        text: `Only ${reqLabel} can equip ${item.name}`,
        success: false,
        seq: this.craftSeq++,
      };
      sfx.playCraft(false);
      this.emitSnapshot();
      return;
    }
    const current = this.equipped[item.slot];
    this.backpack.splice(idx, 1);
    if (current) {
      this.backpack.splice(idx, 0, current);
    }
    this.equipped[item.slot] = item;
    if (!this.onboarding.steps.equipGear) {
      this.onboarding.steps.equipGear = true;
    }
    this.recomputePlayerStats();
    this.emitSnapshot();
    this.schedulePersist();
  }

  unequipSlot(slot: EquipSlot): void {
    const current = this.equipped[slot];
    if (!current || this.backpack.length >= 24) return;
    this.equipped[slot] = null;
    this.backpack.push(current);
    this.recomputePlayerStats();
    this.emitSnapshot();
    this.schedulePersist();
  }

  dropItem(itemId: string): void {
    const idx = this.backpack.findIndex((i) => i.id === itemId);
    if (idx === -1) return;
    const [removed] = this.backpack.splice(idx, 1);
    this.groundLoot.push({
      id: this.allocateId(),
      pos: {
        x: this.player.pos.x + (Math.random() - 0.5) * 0.7,
        y: this.player.pos.y + (Math.random() - 0.5) * 0.7,
      },
      kind: 'equipment',
      item: removed,
      age: 0,
    });
    this.emitSnapshot();
    this.schedulePersist();
  }

  salvageItem(itemId: string): void {
    const idx = this.backpack.findIndex((i) => i.id === itemId);
    if (idx === -1) return;
    const [removed] = this.backpack.splice(idx, 1);
    const reward = getSalvageYield(removed);
    const cur = this.currencies[reward.currencyId] ?? 0;
    const next = Math.min(CURRENCY_MAX_STACK, cur + reward.amount);
    this.currencies[reward.currencyId] = next;
    const def = CURRENCY_BY_ID[reward.currencyId];
    if (!this.onboarding.steps.craftOrSalvage) {
      this.onboarding.steps.craftOrSalvage = true;
    }
    sfx.playCraft(true);
    this.craftFeedback = {
      text: `Salvaged ${removed.name} → +${reward.amount} ${def.name}`,
      success: true,
      seq: this.craftSeq++,
    };
    this.emitSnapshot();
    this.schedulePersist();
  }

  craftItem(currencyId: CurrencyId, itemId: string): void {
    let target: EquipmentItem | null =
      this.backpack.find((i) => i.id === itemId) ?? null;
    if (!target) {
      for (const eq of Object.values(this.equipped)) {
        if (eq && eq.id === itemId) {
          target = eq;
          break;
        }
      }
    }
    if (!target) return;

    const result = applyCurrencyToItem(currencyId, target, this.currencies);
    if (result.consumed) {
      if (!this.onboarding.steps.craftOrSalvage) {
        this.onboarding.steps.craftOrSalvage = true;
      }
      sfx.playCraft(result.success);
    }
    this.craftFeedback = {
      text: result.message,
      success: result.success,
      seq: this.craftSeq++,
    };
    if (result.success) {
      this.recomputePlayerStats();
    }
    this.emitSnapshot();
    if (result.consumed) {
      this.schedulePersist();
    }
  }

  pickupLootById(lootId: number): void {
    const idx = this.groundLoot.findIndex((l) => l.id === lootId);
    if (idx === -1) return;
    const loot = this.groundLoot[idx];

    if (loot.kind === 'currency' && loot.currencyId) {
      const cur = this.currencies[loot.currencyId] ?? 0;
      const add = loot.amount ?? 1;
      const next = Math.min(CURRENCY_MAX_STACK, cur + add);
      const actualAdded = next - cur;
      this.currencies[loot.currencyId] = next;
      if (this.currentMapRun && actualAdded > 0) {
        this.currentMapRun.currencyGained[loot.currencyId] += actualAdded;
        this.persistCurrentMapRun();
      }
      const def = CURRENCY_BY_ID[loot.currencyId];
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { ...loot.pos },
        text: `+${add} ${def.name}`,
        color: def.color,
        age: 0,
        maxAge: 1.0,
        scale: 1.05,
      });
      this.particles.push(...createBurstParticles(loot.pos, def.hexColor, 8, 2.8));
      sfx.playPickup();
      this.recordOnboardingLoot();
      this.groundLoot.splice(idx, 1);
      this.emitSnapshot();
      this.schedulePersist();
      return;
    }

    if (loot.kind === 'fragment' && loot.fragmentId) {
      this.bossFragments[loot.fragmentId] = (this.bossFragments[loot.fragmentId] ?? 0) + 1;
      const fDef = BOSS_FRAGMENTS[loot.fragmentId];
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { ...loot.pos },
        text: `${fDef.glyph} ${fDef.name}!`,
        color: fDef.color,
        age: 0,
        maxAge: 1.5,
        scale: 1.3,
      });
      this.particles.push(...createBurstParticles(loot.pos, fDef.hexColor, 18, 4.0));
      sfx.playLootDrop(true);
      this.groundLoot.splice(idx, 1);
      this.emitSnapshot();
      this.schedulePersist();
      return;
    }

    if (loot.kind === 'waystone' && loot.waystone) {
      if (this.waystones.length >= 24) {
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { ...loot.pos },
          text: 'Waystone Pouch Full!',
          color: '#f87171',
          age: 0,
          maxAge: 1.0,
          scale: 1.05,
        });
        return;
      }
      this.waystones.push(loot.waystone);
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { ...loot.pos },
        text: `Waystone T${loot.waystone.tier}`,
        color: '#c084fc',
        age: 0,
        maxAge: 1.15,
        scale: 1.1,
      });
      this.particles.push(...createBurstParticles(loot.pos, 0xa855f7, 10, 3.0));
      sfx.playPickup();
      this.groundLoot.splice(idx, 1);
      this.emitSnapshot();
      this.schedulePersist();
      return;
    }

    if (loot.kind === 'equipment' && loot.item) {
      if (this.backpack.length >= 24) {
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { ...loot.pos },
          text: 'Backpack Full!',
          color: '#f87171',
          age: 0,
          maxAge: 1.0,
          scale: 1.05,
        });
        return;
      }
      this.backpack.push(loot.item);
      this.recordOnboardingLoot();
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { ...loot.pos },
        text: `Picked up ${loot.item.name}`,
        color:
          loot.item.rarity === 'unique'
            ? '#fb923c'
            : loot.item.rarity === 'rare'
              ? '#fde047'
              : loot.item.rarity === 'magic'
                ? '#93c5fd'
                : '#e5e7eb',
        age: 0,
        maxAge: 1.0,
        scale: 1.0,
      });
      sfx.playPickup();
      this.groundLoot.splice(idx, 1);
      this.emitSnapshot();
      this.schedulePersist();
    }
  }

  returnToClassSelect(): void {
    this.flushPersist();
    this.finalizeCurrentMapRun('abandoned');
    this.screen = 'class-select';
    this.player.path = [];
    this.player.vel = { x: 0, y: 0 };
    this.emitSnapshot();
  }

  resetAllAccountData(): void {
    this.activeSaveId = null;
    this.currentMapRun = null;
    this.stashTabs = [[], [], []];
    this.screen = 'class-select';
    this.player.path = [];
    this.player.vel = { x: 0, y: 0 };
    this.emitSnapshot();
  }

  refreshSnapshot(): void {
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

    // Tactile micro hit-stop freeze on critical strikes & elite/boss kills
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - clampedDt);
      return;
    }

    if (intent.toggleMinimapPressed) {
      this.toggleWorldMap();
      return;
    }
    if (intent.toggleInventoryPressed) {
      if (intent.mode === 'gamepad') {
        this.dockCollapsed = false;
        this.dockControllerFocused = true;
      } else {
        this.dockCollapsed = !this.dockCollapsed;
        this.dockControllerFocused = false;
      }
      this.emitSnapshot();
    }

    if (this.zoneTransitionCooldown > 0) {
      this.zoneTransitionCooldown = Math.max(0, this.zoneTransitionCooldown - clampedDt);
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
    if (this.player.chillTimer > 0) {
      this.player.chillTimer = Math.max(0, this.player.chillTimer - clampedDt);
    }
    if (this.player.burnTimer > 0 && !this.player.isDead) {
      this.player.burnTimer = Math.max(0, this.player.burnTimer - clampedDt);
      const burnTick = this.player.burnDps * clampedDt;
      this.player.hp = Math.max(1, this.player.hp - burnTick);
      this.outOfCombatTimer = 0;
    }

    // Tick cooldowns
    for (const slot of SLOT_ORDER) {
      if (this.skillCooldowns[slot] > 0) {
        this.skillCooldowns[slot] = Math.max(0, this.skillCooldowns[slot] - clampedDt);
      }
    }

    if (!this.player.isDead && !this.runVictory) {
      // Track active unpaused map time
      if (this.currentMapRun && this.currentMapRun.outcome === 'in_progress') {
        this.currentMapRun.unpausedSeconds += clampedDt;
        this.mapRunFlushTimer += clampedDt;
        if (this.mapRunFlushTimer >= 5.0) {
          this.mapRunFlushTimer = 0;
          this.persistCurrentMapRun();
        }
      }

      // Gentle out-of-combat health regeneration after 3s without taking damage
      this.outOfCombatTimer += clampedDt;
      if (this.outOfCombatTimer >= 3.0 && this.player.hp < this.player.maxHp) {
        const regenRate = this.questProgress.mistfen_remedies?.status === 'completed' ? 9.5 : 7.0;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + regenRate * clampedDt);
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
          const animClip: EntityAnimName =
            slot === 'dash' ? 'dash' : slot === 'primary' ? 'attack_lunge' : 'cast';
          this.triggerAnim(this.player, animClip);
          if (!this.onboarding.steps.castSkill) {
            this.onboarding.steps.castSkill = true;
            this.schedulePersist();
          }
          sfx.playSkill(slot);
          this.emitSnapshot();
        }
      }

      // Update hovered chest for renderer cursor/highlight feedback
      this.hoveredChestId = intent.mouseWorldPos
        ? (this.findChestAtWorldPos(intent.mouseWorldPos)?.id ?? null)
        : null;
      this.hoveredObeliskId = intent.mouseWorldPos
        ? (this.obelisks.find(
            (o) =>
              o.status === 'idle' &&
              Math.hypot(o.pos.x - intent.mouseWorldPos!.x, o.pos.y - intent.mouseWorldPos!.y) < 1.6,
          )?.id ?? null)
        : null;

      // Update end-of-area exit portal stabilization timer
      if (this.map.mode !== 'sanctuary' && this.map.mode !== 'overworld') {
        if (this.isBossAlive() || this.hasEnemiesNearPortal()) {
          this.portalUnlockTimer = 2.5;
          this.portalHoldTimer = 0;
        } else if (this.portalUnlockTimer > 0) {
          this.portalUnlockTimer = Math.max(0, this.portalUnlockTimer - clampedDt);
        }
      } else {
        this.portalUnlockTimer = 0;
        this.portalHoldTimer = 0;
      }

      // Optional secondary action at unlocked portal in continuous tracks: complete & return to Sanctuary
      if (
        intent.returnToSanctuaryPressed &&
        this.isNearPortal() &&
        this.isPortalReady() &&
        this.isContinuousProgressionMap()
      ) {
        this.completeAndReturnToSanctuary();
        return;
      }

      // Deliberate Exit Portal entry: press G (KB) or Hold F (KB) / Hold A (Gamepad) once unlocked & stabilized
      const hasHigherPriorityInteractable = Boolean(
        this.findNearestStation(2.6) ||
          this.findNearestNpc(2.6) ||
          this.findNearestDungeonEntrance(2.6) ||
          this.findNearestUnusedShrine(2.6) ||
          this.findNearestIdleObelisk(2.8) ||
          this.isNearWaypoint(2.8) ||
          this.findNearestReadyResourceNode(2.8) ||
          this.findNearestInspectable(2.8) ||
          this.findNearestLoot(2.4) ||
          this.findNearestUnopenedChest(2.6),
      );
      if (this.isNearPortal() && this.isPortalReady() && !hasHigherPriorityInteractable) {
        if (intent.portalEnterPressed) {
          this.portalHoldTimer = 0;
          this.advanceToNextMap();
          return;
        }
        if (intent.interactHeld) {
          this.portalHoldTimer += clampedDt;
          if (this.portalHoldTimer >= 0.65) {
            this.portalHoldTimer = 0;
            this.advanceToNextMap();
            return;
          }
        } else {
          this.portalHoldTimer = 0;
        }
      } else {
        this.portalHoldTimer = 0;
      }

      // Hold-to-open Cursed Obelisk: hold F/A nearby or hold LMB directly on an idle obelisk
      const hasHigherPriorityThanObelisk = Boolean(
        this.findNearestStation(2.6) ||
          this.findNearestNpc(2.6) ||
          this.findNearestDungeonEntrance(2.6) ||
          this.findNearestUnusedShrine(2.6),
      );
      const nearIdleObelisk = !hasHigherPriorityThanObelisk
        ? this.findNearestIdleObelisk(2.8)
        : null;
      const heldClickObelisk =
        intent.clickMoveWorldPos !== null
          ? this.obelisks.find(
              (o) =>
                o.status === 'idle' &&
                Math.hypot(
                  o.pos.x - intent.clickMoveWorldPos!.x,
                  o.pos.y - intent.clickMoveWorldPos!.y,
                ) < 1.6 &&
                Math.hypot(o.pos.x - this.player.pos.x, o.pos.y - this.player.pos.y) < 3.8,
            ) ?? null
          : null;
      const targetHoldObelisk = heldClickObelisk ?? (intent.interactHeld ? nearIdleObelisk : null);
      if (targetHoldObelisk) {
        this.obeliskHoldTimer += clampedDt;
        if (this.obeliskHoldTimer >= 0.65) {
          this.obeliskHoldTimer = 0;
          this.activateObelisk(targetHoldObelisk);
          return;
        }
      } else {
        this.obeliskHoldTimer = 0;
      }

      // Interact: Sanctuary stations -> NPCs -> Overworld dungeon entrances -> Shrines -> Waypoint -> ground loot -> chest
      // (End-of-area Exit Portals and Cursed Obelisks deliberately require holding so tapping never triggers accidentally)
      if (intent.interactPressed) {
        const station = this.findNearestStation(2.6);
        if (station) {
          this.activateStation(station);
          return;
        }
        const npc = this.findNearestNpc(2.6);
        if (npc) {
          this.openNpcDialog(npc);
          return;
        }
        const entrance = this.findNearestDungeonEntrance(2.6);
        if (entrance) {
          this.activateDungeonEntrance(entrance);
          return;
        }
        const shrine = this.findNearestUnusedShrine(2.6);
        if (shrine) {
          this.activateShrine(shrine);
          return;
        }
        if (this.isNearWaypoint(2.8)) {
          this.discoverCurrentWaypoint(true);
          this.showWorldMap = true;
          this.emitSnapshot();
          return;
        }
        const resNode = this.findNearestReadyResourceNode(2.8);
        if (resNode) {
          this.startGathering(resNode);
          return;
        }
        const inspectable = this.findNearestInspectable(2.8);
        if (inspectable) {
          this.activateInspectable(inspectable);
          return;
        }
        const nearLoot = this.findNearestLoot(2.4);
        if (nearLoot) {
          this.pickupLootById(nearLoot.id);
        } else {
          const chest = this.findNearestUnopenedChest(2.6);
          if (chest) {
            this.pendingChestId = null;
            this.openChest(chest);
          }
        }
      }

      // Click directly on nearby Sanctuary station, Overworld dungeon entrance, ground loot, chest, or portal
      if (intent.clickMoveJustPressed && intent.clickMoveWorldPos) {
        const clickedStation = this.map.stations.find(
          (s) =>
            Math.hypot(s.pos.x - intent.clickMoveWorldPos!.x, s.pos.y - intent.clickMoveWorldPos!.y) <
              1.6 &&
            Math.hypot(s.pos.x - this.player.pos.x, s.pos.y - this.player.pos.y) < 3.6,
        );
        if (clickedStation) {
          this.activateStation(clickedStation);
          return;
        }
        const clickedNpc = (this.map.npcs ?? []).find(
          (n) =>
            Math.hypot(n.pos.x - intent.clickMoveWorldPos!.x, n.pos.y - intent.clickMoveWorldPos!.y) <
              1.6 &&
            Math.hypot(n.pos.x - this.player.pos.x, n.pos.y - this.player.pos.y) < 3.6,
        );
        if (clickedNpc) {
          this.openNpcDialog(clickedNpc);
          return;
        }
        const clickedEntrance = (this.map.dungeonEntrances ?? []).find(
          (e) =>
            Math.hypot(e.pos.x - intent.clickMoveWorldPos!.x, e.pos.y - intent.clickMoveWorldPos!.y) <
              1.8 &&
            Math.hypot(e.pos.x - this.player.pos.x, e.pos.y - this.player.pos.y) < 3.8,
        );
        if (clickedEntrance) {
          this.activateDungeonEntrance(clickedEntrance);
          return;
        }
        const clickedShrine = this.shrines.find(
          (s) =>
            !s.used &&
            Math.hypot(s.pos.x - intent.clickMoveWorldPos!.x, s.pos.y - intent.clickMoveWorldPos!.y) <
              1.6 &&
            Math.hypot(s.pos.x - this.player.pos.x, s.pos.y - this.player.pos.y) < 3.6,
        );
        if (clickedShrine) {
          this.activateShrine(clickedShrine);
          return;
        }
        const clickedWaypoint = this.getMapWaypoints().find(
          (wp) =>
            Math.hypot(
              wp.pos.x - intent.clickMoveWorldPos!.x,
              wp.pos.y - intent.clickMoveWorldPos!.y,
            ) < 1.8 &&
            Math.hypot(wp.pos.x - this.player.pos.x, wp.pos.y - this.player.pos.y) < 3.8,
        );
        if (clickedWaypoint) {
          this.discoverCurrentWaypoint(true);
          this.showWorldMap = true;
          this.emitSnapshot();
          return;
        }
        const clickedResource = this.resourceNodes.find(
          (r) =>
            r.cooldown <= 0 &&
            Math.hypot(
              r.pos.x - intent.clickMoveWorldPos!.x,
              r.pos.y - intent.clickMoveWorldPos!.y,
            ) < 1.8 &&
            Math.hypot(r.pos.x - this.player.pos.x, r.pos.y - this.player.pos.y) < 3.6,
        );
        if (clickedResource) {
          this.startGathering(clickedResource);
          return;
        }
        const clickedInspectable = (this.map.inspectables ?? []).find(
          (ins) =>
            Math.hypot(
              ins.pos.x - intent.clickMoveWorldPos!.x,
              ins.pos.y - intent.clickMoveWorldPos!.y,
            ) < 1.8 &&
            Math.hypot(ins.pos.x - this.player.pos.x, ins.pos.y - this.player.pos.y) < 3.8,
        );
        if (clickedInspectable) {
          this.activateInspectable(clickedInspectable);
          return;
        }
        const clickedLoot = this.groundLoot.find(
          (l) =>
            Math.hypot(l.pos.x - intent.clickMoveWorldPos!.x, l.pos.y - intent.clickMoveWorldPos!.y) <
              0.95 &&
            Math.hypot(l.pos.x - this.player.pos.x, l.pos.y - this.player.pos.y) < 3.0,
        );
        if (clickedLoot) {
          this.pendingChestId = null;
          this.pickupLootById(clickedLoot.id);
        } else {
          const clickedChest = this.findChestAtWorldPos(intent.clickMoveWorldPos);
          if (clickedChest) {
            const distToChest = Math.hypot(
              clickedChest.pos.x - this.player.pos.x,
              clickedChest.pos.y - this.player.pos.y,
            );
            if (distToChest <= 3.0) {
              this.pendingChestId = null;
              this.openChest(clickedChest);
              return;
            }
            // Walk directly to the clicked chest and auto-open on arrival
            this.pendingChestId = clickedChest.id;
            const pathToChest = findPath(this.map, this.player.pos, clickedChest.pos);
            if (pathToChest.length > 0) {
              this.player.path = pathToChest;
              this.player.clickTarget = pathToChest[pathToChest.length - 1];
            }
            this.clickRipplePos = { ...clickedChest.pos };
            this.clickRippleAge = 0;
            return;
          }
          // Clicking anywhere else cancels any pending walk-to-chest action
          // Note: End-of-area Exit Portals are intentionally NOT clickable with left-click
          this.pendingChestId = null;
        }
      }

      for (let i = this.groundLoot.length - 1; i >= 0; i--) {
        const loot = this.groundLoot[i];
        loot.age += clampedDt;

        // Auto-pickup nearby currency & boss fragment drops once settled >= 0.5s
        if (
          ((loot.kind === 'currency' &&
            loot.currencyId &&
            (this.currencies[loot.currencyId] ?? 0) < CURRENCY_MAX_STACK) ||
            (loot.kind === 'fragment' && loot.fragmentId)) &&
          loot.age >= 0.5
        ) {
          const dist = Math.hypot(
            loot.pos.x - this.player.pos.x,
            loot.pos.y - this.player.pos.y,
          );
          if (dist <= 3.2) {
            this.pickupLootById(loot.id);
          }
        }
      }

      this.updateMovement(clampedDt, intent);

      // Auto-open pending clicked chest as soon as the player walks within reach
      if (this.pendingChestId !== null) {
        const targetChest = this.chests.find((c) => c.id === this.pendingChestId && !c.opened);
        if (!targetChest) {
          this.pendingChestId = null;
        } else if (
          Math.hypot(targetChest.pos.x - this.player.pos.x, targetChest.pos.y - this.player.pos.y) <=
          2.8
        ) {
          this.pendingChestId = null;
          this.player.path = [];
          this.player.clickTarget = null;
          this.openChest(targetChest);
        }
      }

      this.revealFogAround(this.player.pos, 8.0);
      this.updateActiveBuffs(clampedDt);
      this.updateGathering(clampedDt);
      this.updateObeliskEvents(clampedDt);
      this.updateLivingNpcsAndWildlife(clampedDt);
      this.discoverCurrentWaypoint(false);
      this.syncContinuousRegion(true);
      if (this.checkZoneExitTransitions()) {
        return;
      }
      this.updateOverworldCampRespawns(clampedDt);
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

  private triggerAnim(entity: { animTrigger?: AnimTrigger }, clip: EntityAnimName): void {
    entity.animTrigger = {
      clip,
      seq: (entity.animTrigger?.seq ?? 0) + 1,
    };
  }

  private performDashMove(dx: number, dy: number, distance: number): void {
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      this.moveWithCollision((dx * distance) / steps, (dy * distance) / steps);
    }
    this.player.path = [];
    this.player.clickTarget = null;
    this.pendingChestId = null;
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

            // Fork on hit (spawns 2 angled child projectiles)
            if (p.canFork) {
              p.canFork = false;
              const baseAngle = Math.atan2(p.vel.y, p.vel.x);
              const speed = Math.hypot(p.vel.x, p.vel.y);
              for (const delta of [-0.52, 0.52]) {
                const a = baseAngle + delta;
                this.projectiles.push({
                  ...p,
                  id: this.allocateId(),
                  pos: { x: enemy.pos.x, y: enemy.pos.y },
                  vel: { x: Math.cos(a) * speed, y: Math.sin(a) * speed },
                  damage: Math.round(p.damage * 0.72),
                  life: 0,
                  maxLife: 0.65,
                  pierceLeft: 0,
                  chainLeft: 0,
                  canFork: false,
                  hitIds: new Set([enemy.id]),
                });
              }
            }

            if (p.pierceLeft > 0) {
              p.pierceLeft--;
            } else if (p.chainLeft > 0) {
              // Chain to nearest unhit enemy within 5.5 tiles
              let nextTarget: EnemyState | null = null;
              let bestDist = 5.5;
              for (const cand of this.enemies) {
                if (cand.hp <= 0 || p.hitIds.has(cand.id)) continue;
                const d = Math.hypot(cand.pos.x - enemy.pos.x, cand.pos.y - enemy.pos.y);
                if (d < bestDist) {
                  bestDist = d;
                  nextTarget = cand;
                }
              }
              if (nextTarget) {
                p.chainLeft--;
                const speed = Math.hypot(p.vel.x, p.vel.y);
                const ang = Math.atan2(
                  nextTarget.pos.y - enemy.pos.y,
                  nextTarget.pos.x - enemy.pos.x,
                );
                p.vel.x = Math.cos(ang) * speed;
                p.vel.y = Math.sin(ang) * speed;
                p.life = 0;
              } else {
                consumed = true;
                break;
              }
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
    const isCrit = !isBurn && Math.random() < this.critChance;
    const rawDamage = isCrit ? amount * this.critMultiplier : amount;
    // Apply monster toughness / Fortified map mod damage reduction
    const mitigated = Math.max(1, rawDamage * (1 - (enemy.damageReduction ?? 0)));
    enemy.hp -= mitigated;
    enemy.alerted = true;
    this.lastDamagedEnemyId = enemy.id;
    if (this.currentMapRun) {
      this.currentMapRun.damageDealt += Math.round(mitigated);
    }

    if (!isBurn) {
      this.outOfCombatTimer = 0;
      enemy.hitFlashTimer = isCrit ? 0.14 : 0.1;
      const kbMag = Math.hypot(enemy.knockbackVel.x, enemy.knockbackVel.y);
      this.triggerAnim(enemy, kbMag > 2.0 ? 'knockback' : 'hit_stagger');
      if (!this.player.isDead && this.modifiers.lifeOnHit > 0) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.modifiers.lifeOnHit);
      }
      if (isCrit) {
        sfx.playCrit();
      } else {
        sfx.playHit(mitigated >= this.player.power * 1.6);
      }
      if (isCrit) {
        this.hitStopTimer = Math.max(this.hitStopTimer, 0.022);
        this.screenShake = Math.max(this.screenShake, 0.16);
        this.particles.push(...createBurstParticles(enemy.pos, 0xfde047, 10, 4.2));
      }
      const shown = Math.max(1, Math.round(mitigated));
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: {
          x: enemy.pos.x + (Math.random() - 0.5) * 0.35,
          y: enemy.pos.y + (Math.random() - 0.5) * 0.35,
        },
        text: isCrit ? `${shown}!` : `${shown}`,
        color: isCrit
          ? '#fde047'
          : enemy.tier === 'boss'
            ? '#fb923c'
            : enemy.tier === 'rare'
              ? '#fef08a'
              : '#f8fafc',
        age: 0,
        maxAge: isCrit ? 0.8 : 0.65,
        scale: isCrit ? 1.38 : mitigated >= this.player.power * 1.8 ? 1.25 : 1.0,
      });
    }

    if (enemy.tier === 'boss' && enemy.hp > 0) {
      const thresholds = [0.75, 0.5, 0.25];
      let step = enemy.bossSummonStep ?? 0;
      const hpFrac = enemy.hp / Math.max(1, enemy.maxHp);
      let triggered = false;
      while (step < thresholds.length && hpFrac <= thresholds[step]) {
        step += 1;
        triggered = true;
        this.spawnBossAdds(enemy, step);
      }
      if (triggered) {
        enemy.bossSummonStep = step;
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { x: enemy.pos.x, y: enemy.pos.y - 0.5 },
          text: 'REINFORCEMENTS!',
          color: '#fb923c',
          age: 0,
          maxAge: 1.1,
          scale: 1.2,
        });
      }
    }

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      const isBoss = enemy.tier === 'boss';
      const deathColor = isBoss
        ? 0xf97316
        : enemy.tier === 'rare'
          ? 0xfacc15
          : enemy.tier === 'magic'
            ? 0x60a5fa
            : 0xef4444;
      this.particles.push(
        ...createBurstParticles(enemy.pos, deathColor, isBoss ? 34 : enemy.tier === 'rare' ? 22 : 12, 4.4),
      );
      sfx.playEnemyDeath(isBoss || enemy.tier === 'rare');
      if (isBoss || enemy.tier === 'rare') {
        this.screenShake = Math.max(this.screenShake, isBoss ? 0.55 : 0.3);
        this.hitStopTimer = Math.max(this.hitStopTimer, isBoss ? 0.055 : 0.032);
      }

      // 5% Chance for Enemies to Explode in Fire on Death
      if (this.modifiers.explodeOnDeath && Math.random() < 0.05) {
        this.aoeZones.push({
          id: this.allocateId(),
          owner: 'player',
          kind: 'instant',
          pos: { ...enemy.pos },
          radius: 1.9 * this.modifiers.aoeMultiplier,
          angle: 0,
          coneHalfAngle: Math.PI,
          damage: Math.round(this.player.power * 0.9),
          color: 0xf97316,
          elapsed: 0,
          duration: 0.28,
          triggered: false,
          tags: ['area', 'fire'],
          applyBurn: true,
          knockback: 2.8,
        });
      }

      // Track kill stats & grant XP
      const baseXp =
        enemy.tier === 'boss'
          ? 250
          : enemy.tier === 'rare'
            ? 75
            : enemy.tier === 'magic'
              ? 28
              : 12;
      const gainedXp = Math.round(baseXp * (1 + (this.map.mapIndex - 1) * 0.15));
      if (this.currentMapRun) {
        this.currentMapRun.killsByTier[enemy.tier] += 1;
        this.currentMapRun.xpGained += gainedXp;
        if (isBoss) {
          this.currentMapRun.bossDefeated = true;
          this.portalUnlockTimer = 2.5;
          this.floatingTexts.push({
            id: this.allocateId(),
            pos: { x: enemy.pos.x, y: enemy.pos.y - 0.6 },
            text: 'Portal Unsealing...',
            color: '#7dd3fc',
            age: 0,
            maxAge: 2.0,
            scale: 1.2,
          });
        }
      }
      this.recordOnboardingKill();
      this.recordQuestKill(enemy);
      this.grantPlayerXp(gainedXp);

      // Drop loot & currencies
      this.rollEnemyDrops(enemy);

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

    // PoE-style hit-size-aware armor mitigation:
    // Great vs small hits, while heavy slams/bosses remain threatening without cheap one-shots.
    const reduction = Math.min(
      0.78,
      this.player.armor / (this.player.armor + 50 + rawAmount * 6),
    );
    const finalDmg = Math.max(1, Math.round(rawAmount * (1 - reduction)));

    // Apply tactical map mod ailments (Glacial chill / Scorched burn)
    if (this.map.modSummary.enemyHitsApplyChill) {
      this.player.chillTimer = Math.max(this.player.chillTimer, 1.8);
    }
    if (this.map.modSummary.enemyHitsApplyBurn) {
      this.player.burnTimer = Math.max(this.player.burnTimer, 2.5);
      this.player.burnDps = Math.max(this.player.burnDps, Math.max(3, finalDmg * 0.25));
    }

    this.player.hp = Math.max(0, this.player.hp - finalDmg);
    if (this.currentMapRun) {
      this.currentMapRun.damageTaken += finalDmg;
    }
    this.player.invulnTimer = 0.45;
    this.player.hitFlashTimer = 0.14;
    this.triggerAnim(this.player, 'hit_stagger');
    this.activeGather = null;
    this.outOfCombatTimer = 0;
    this.screenShake = Math.max(this.screenShake, 0.28);
    sfx.playPlayerHit();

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
      this.finalizeCurrentMapRun('died');
    } else if (this.modifiers.triggerNovaOnHit) {
      // Fun Modifier: Counter-Nova When Hit
      this.aoeZones.push({
        id: this.allocateId(),
        owner: 'player',
        kind: 'instant',
        pos: { ...this.player.pos },
        radius: 2.5 * this.modifiers.aoeMultiplier,
        angle: 0,
        coneHalfAngle: Math.PI,
        damage: Math.round(this.player.power * 1.1),
        color: 0xfbbf24,
        elapsed: 0,
        duration: 0.3,
        triggered: false,
        tags: ['area'],
        knockback: 4.5,
      });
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

    // +22% out-of-combat movement speed boost after 3s so traversing 4x zones feels snappy
    const oocSprint = this.outOfCombatTimer >= 3.0 ? 1.22 : 1.0;
    const effectiveSpeed =
      this.player.moveSpeed * oocSprint * (this.player.chillTimer > 0 ? 0.78 : 1.0);

    if (stickMag > 0.01) {
      this.player.path = [];
      this.player.clickTarget = null;
      this.pendingChestId = null;

      const vx = intent.moveVector.x * effectiveSpeed;
      const vy = intent.moveVector.y * effectiveSpeed;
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
      let remaining = effectiveSpeed * dt;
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
    // Always prioritize an alerted Region Boss!
    const activeBoss = this.enemies.find((e) => e.tier === 'boss' && e.alerted && e.hp > 0) ?? null;
    let target =
      activeBoss ??
      this.enemies.find((e) => e.id === this.lastDamagedEnemyId && e.hp > 0) ??
      null;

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

  private spawnGroundItem(pos: Vec2, item: EquipmentItem): void {
    this.groundLoot.push({
      id: this.allocateId(),
      pos: {
        x: pos.x + (Math.random() - 0.5) * 0.9,
        y: pos.y + (Math.random() - 0.5) * 0.9,
      },
      kind: 'equipment',
      item,
      age: 0,
    });
  }

  private spawnGroundCurrency(pos: Vec2, currencyId: CurrencyId, amount = 1): void {
    this.groundLoot.push({
      id: this.allocateId(),
      pos: {
        x: pos.x + (Math.random() - 0.5) * 0.9,
        y: pos.y + (Math.random() - 0.5) * 0.9,
      },
      kind: 'currency',
      currencyId,
      amount,
      age: 0,
    });
  }

  private spawnGroundWaystone(pos: Vec2, ws: WaystoneItem): void {
    this.groundLoot.push({
      id: this.allocateId(),
      pos: {
        x: pos.x + (Math.random() - 0.5) * 0.9,
        y: pos.y + (Math.random() - 0.5) * 0.9,
      },
      kind: 'waystone',
      waystone: ws,
      age: 0,
    });
  }

  private spawnGroundFragment(pos: Vec2, fragmentId: BossFragmentId): void {
    this.groundLoot.push({
      id: this.allocateId(),
      pos: {
        x: pos.x + (Math.random() - 0.5) * 0.5,
        y: pos.y + (Math.random() - 0.5) * 0.5,
      },
      kind: 'fragment',
      fragmentId,
      age: 0,
    });
  }

  setGlobalDropRate(mult: number): void {
    const clamped = Math.max(0.25, Math.min(4, Math.round(mult * 4) / 4));
    this.globalDropRateMult = clamped;
  }

  setCurrencyDropRate(mult: number): void {
    const clamped = Math.max(0.25, Math.min(4, Math.round(mult * 4) / 4));
    this.currencyDropRateMult = clamped;
  }

  setDifficultyMult(mult: number): void {
    const clamped = Math.max(0.25, Math.min(4, Math.round(mult * 4) / 4));
    this.difficultyMult = clamped;
  }

  private getEffectiveDropRateMult(): number {
    return this.globalDropRateMult * HIDDEN_GLOBAL_DROPRATE_TUNING;
  }

  private getEffectiveCurrencyDropRateMult(): number {
    return this.currencyDropRateMult * HIDDEN_CURRENCY_DROPRATE_TUNING;
  }

  private rollDropCount(expected: number): number {
    if (expected <= 0) return 0;
    const guaranteed = Math.floor(expected);
    const frac = expected - guaranteed;
    return guaranteed + (Math.random() < frac ? 1 : 0);
  }

  private rollEnemyDrops(enemy: EnemyState): void {
    const rb = this.modifiers.lootRarityBonus;
    const qtyMult = (1 + this.map.modSummary.quantityBonus / 100) * this.getEffectiveDropRateMult();
    const curMult =
      (1 + this.map.modSummary.currencyBonus / 100) * this.getEffectiveCurrencyDropRateMult();

    if (enemy.tier === 'boss') {
      // Pinnacle Sovereign: guaranteed Unique + high-tier Waystone + Currency shower!
      if (this.map.mode === 'pinnacle') {
        this.spawnGroundItem(enemy.pos, generateEquipmentItem(this.map.mapIndex + 2, 'unique', rb, 8));
        this.spawnGroundItem(enemy.pos, generateEquipmentItem(this.map.mapIndex + 2, 'rare', rb, 8));
        this.spawnGroundWaystone(
          enemy.pos,
          generateWaystone(Math.min(16, this.highestWaystoneTier + 2), 'rare'),
        );
        this.spawnGroundCurrency(enemy.pos, 'prayerStone', 2);
        this.spawnGroundCurrency(enemy.pos, 'transmutationStone', 2);
        this.spawnGroundCurrency(enemy.pos, 'spiritStone', 4);
        sfx.playLootDrop(true);
        return;
      }

      // Track-specific Boss Fragment drops!
      if (this.map.mode === 'campaign' && this.map.mapIndex === 6) {
        this.spawnGroundFragment(enemy.pos, 'emberCrown');
      } else if (this.map.mode === 'descent') {
        this.spawnGroundFragment(enemy.pos, 'abyssalCore');
      } else if (this.map.mode === 'waystone') {
        const tier = this.map.waystoneTier ?? 1;
        if (tier >= 3 || Math.random() < 0.45) {
          this.spawnGroundFragment(enemy.pos, 'voidKey');
        }
      }

      // Guaranteed Waystone drop scaled to current progression tier
      const wsTier = Math.min(
        16,
        Math.max(1, (this.map.waystoneTier ?? this.map.mapIndex) + (Math.random() < 0.55 ? 1 : 0)),
      );
      this.spawnGroundWaystone(enemy.pos, generateWaystone(wsTier));

      // Region/Vault/Waystone Boss: 25% Unique chance + guaranteed Rare + Currency
      const bossUniqueChance = Math.min(0.55, 0.25 + rb * 0.003);
      const topRarity = Math.random() < bossUniqueChance ? 'unique' : 'rare';
      this.spawnGroundItem(enemy.pos, generateEquipmentItem(this.map.mapIndex, topRarity, rb, 5));
      const bonusRares = this.rollDropCount(0.55 * qtyMult);
      for (let i = 0; i < bonusRares; i++) {
        this.spawnGroundItem(enemy.pos, generateEquipmentItem(this.map.mapIndex, 'rare', rb, 5));
      }
      this.spawnGroundCurrency(enemy.pos, 'spiritStone', Math.max(1, Math.round(2 * curMult)));
      this.spawnGroundCurrency(enemy.pos, 'prayerStone', 1);
      const bonusTransmute = this.rollDropCount(0.65 * curMult);
      if (bonusTransmute > 0) {
        this.spawnGroundCurrency(enemy.pos, 'transmutationStone', bonusTransmute);
      }
      sfx.playLootDrop(true);
      return;
    }

    if (enemy.tier === 'rare') {
      // Rare Elite: ~62% equipment drop + reliable Currency + 22% Waystone drop
      let dropped = false;
      const itemDrops = this.rollDropCount(0.62 * qtyMult);
      for (let i = 0; i < itemDrops; i++) {
        const uniqueChance = 0.04 + rb * 0.0008;
        const rarity = Math.random() < uniqueChance ? 'unique' : 'rare';
        this.spawnGroundItem(enemy.pos, generateEquipmentItem(this.map.mapIndex, rarity, rb, 2));
        dropped = true;
      }
      const curDrops = this.rollDropCount(0.72 * curMult);
      if (curDrops > 0) {
        this.spawnGroundCurrency(enemy.pos, rollRandomCurrency(), curDrops);
        dropped = true;
      }
      const wsDrops = this.rollDropCount(0.22 * qtyMult);
      for (let i = 0; i < wsDrops; i++) {
        const wsTier = Math.min(16, Math.max(1, this.map.waystoneTier ?? this.map.mapIndex));
        this.spawnGroundWaystone(enemy.pos, generateWaystone(wsTier));
        dropped = true;
      }
      if (dropped) sfx.playLootDrop(true);
      return;
    }

    if (enemy.tier === 'magic') {
      // Magic pack: restrained equipment rate (~16%) + currency (~18%)
      let dropped = false;
      const itemDrops = this.rollDropCount(0.16 * qtyMult);
      for (let i = 0; i < itemDrops; i++) {
        const rarity = Math.random() < 0.28 ? 'rare' : 'magic';
        this.spawnGroundItem(enemy.pos, generateEquipmentItem(this.map.mapIndex, rarity, rb));
        dropped = true;
      }
      const curDrops = this.rollDropCount(0.18 * curMult);
      if (curDrops > 0) {
        this.spawnGroundCurrency(enemy.pos, rollRandomCurrency(), curDrops);
        dropped = true;
      }
      if (dropped) sfx.playLootDrop(false);
      return;
    }

    // Normal fodder: low clutter (~5.5% currency, ~2.5% equipment)
    const roll = Math.random();
    const curCut = 0.055 * curMult;
    const itemCut = curCut + 0.025 * qtyMult;
    if (roll < curCut) {
      this.spawnGroundCurrency(enemy.pos, rollRandomCurrency(), 1);
      sfx.playLootDrop(false);
    } else if (roll < itemCut) {
      this.spawnGroundItem(enemy.pos, generateEquipmentItem(this.map.mapIndex, undefined, rb));
      sfx.playLootDrop(false);
    }
  }

  findNearestLoot(maxDist: number): GroundLoot | null {
    let best: GroundLoot | null = null;
    let bestDist = maxDist;
    for (const l of this.groundLoot) {
      const d = Math.hypot(l.pos.x - this.player.pos.x, l.pos.y - this.player.pos.y);
      if (d < bestDist) {
        bestDist = d;
        best = l;
      }
    }
    return best;
  }

  private grantPlayerXp(amount: number): void {
    this.player.xp += amount;
    let leveledUp = false;
    while (this.player.xp >= this.player.xpToNextLevel) {
      this.player.xp -= this.player.xpToNextLevel;
      this.player.level += 1;
      this.player.xpToNextLevel = xpRequiredForLevel(this.player.level);
      leveledUp = true;
    }
    if (leveledUp) {
      this.evaluateMilestones(false, true);
      this.recomputePlayerStats(true);
      sfx.playLevelUp();
      this.particles.push(...createBurstParticles(this.player.pos, 0xfacc15, 28, 4.6));
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: this.player.pos.x, y: this.player.pos.y },
        text: `LEVEL ${this.player.level}!`,
        color: '#fde047',
        age: 0,
        maxAge: 1.3,
        scale: 1.35,
      });
      this.schedulePersist();
    }
  }

  private evaluateMilestones(silent = false, skipSfx = false): void {
    const ctx = {
      level: this.player.level,
      discoveredZones: this.discoveredOverworldZones.size,
      claimedBounties: this.claimedBounties.size,
      campaignCleared: this.campaignCleared,
      highestWaystoneTier: this.highestWaystoneTier,
      pinnacleClears: this.pinnacleClears,
    };

    let unlockedAny = false;
    let latestUnlocked: { id: string; title: string; rewardSummary: string } | null = null;

    for (const m of PROGRESSION_MILESTONES) {
      if (this.claimedMilestones.has(m.id)) continue;
      if (m.getProgress(ctx) < m.targetValue) continue;

      this.claimedMilestones.add(m.id);
      unlockedAny = true;
      latestUnlocked = m;

      if (!silent && m.currencyRewards) {
        for (const [cid, amt] of Object.entries(m.currencyRewards)) {
          if (!amt) continue;
          const key = cid as keyof typeof this.currencies;
          this.currencies[key] = Math.min(CURRENCY_MAX_STACK, (this.currencies[key] ?? 0) + amt);
        }
      }
    }

    if (unlockedAny) {
      this.recomputePlayerStats(false);
      if (!silent && latestUnlocked) {
        this.milestoneBanner = {
          id: latestUnlocked.id,
          title: latestUnlocked.title,
          rewardSummary: latestUnlocked.rewardSummary,
          seq: this.milestoneBannerSeq++,
        };
        if (!skipSfx) {
          sfx.playLevelUp();
        }
        this.schedulePersist();
      }
    }
  }

  private openChest(chest: ChestState): void {
    chest.opened = true;
    sfx.playChestOpen();
    // Track Watchman's Ledger quest if opening the cache inside Millwatch Watchtower
    if (
      this.questProgress.watchmans_ledger?.status === 'active' &&
      chest.pos.x >= 218 &&
      chest.pos.x <= 226 &&
      chest.pos.y >= 89 &&
      chest.pos.y <= 96
    ) {
      this.questProgress.watchmans_ledger = { status: 'ready', count: 1 };
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: chest.pos.x, y: chest.pos.y },
        text: "Found Alden's Ledger! Return to Alden",
        color: '#fde047',
        age: 0,
        maxAge: 2.2,
        scale: 1.25,
      });
      this.schedulePersist();
    }
    if (this.currentMapRun) {
      this.currentMapRun.chestsOpened += 1;
      this.persistCurrentMapRun();
    }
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
    const rb = this.modifiers.lootRarityBonus;
    const qtyMult = (1 + this.map.modSummary.quantityBonus / 100) * this.getEffectiveDropRateMult();
    const curMult =
      (1 + this.map.modSummary.currencyBonus / 100) * this.getEffectiveCurrencyDropRateMult();
    if (chest.tier === 'ornate') {
      // Ornate Cache: Rare item (~6% Unique) + Currency
      const ornateUnique = 0.06 + rb * 0.001;
      const itemDrops = Math.max(1, this.rollDropCount(qtyMult));
      for (let i = 0; i < itemDrops; i++) {
        this.spawnGroundItem(
          chest.pos,
          generateEquipmentItem(this.map.mapIndex, Math.random() < ornateUnique ? 'unique' : 'rare', rb, 3),
        );
      }
      this.spawnGroundCurrency(chest.pos, 'spiritStone', Math.max(1, Math.round(2 * curMult)));
      const bonusCur = this.rollDropCount(curMult);
      if (bonusCur > 0) {
        this.spawnGroundCurrency(chest.pos, rollRandomCurrency(), bonusCur);
      }
      const wsDrops = this.rollDropCount(0.35 * qtyMult);
      for (let i = 0; i < wsDrops; i++) {
        const wsTier = Math.min(16, Math.max(1, this.map.waystoneTier ?? this.map.mapIndex));
        this.spawnGroundWaystone(chest.pos, generateWaystone(wsTier));
      }
    } else {
      const itemDrops = this.rollDropCount(0.65 * qtyMult);
      for (let i = 0; i < itemDrops; i++) {
        this.spawnGroundItem(chest.pos, generateEquipmentItem(this.map.mapIndex, 'magic', rb));
      }
      const curDrops = Math.max(1, this.rollDropCount(curMult));
      this.spawnGroundCurrency(chest.pos, rollRandomCurrency(), curDrops);
    }
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: chest.pos.x, y: chest.pos.y },
      text: chest.tier === 'ornate' ? 'Ornate Cache!' : 'Chest Opened!',
      color: '#fde047',
      age: 0,
      maxAge: 1.0,
      scale: 1.1,
    });
    this.emitSnapshot();
  }

  private findNearestStation(maxDist: number): SanctuaryStation | null {
    if (this.map.mode !== 'sanctuary' || this.map.stations.length === 0) return null;
    let best: SanctuaryStation | null = null;
    let bestDist = maxDist;
    for (const s of this.map.stations) {
      const d = Math.hypot(s.pos.x - this.player.pos.x, s.pos.y - this.player.pos.y);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  private activateStation(station: SanctuaryStation): void {
    this.player.path = [];
    this.player.clickTarget = null;
    if (station.id === 'waygate' || station.id === 'campaign_portal') {
      this.openWaygate('campaign');
    } else if (station.id === 'descent_portal') {
      this.openWaygate('descent');
    } else if (station.id === 'waystone_portal') {
      this.openWaygate('waystone');
    } else if (station.id === 'forge') {
      this.showWaygate = false;
      this.dockCollapsed = false;
      if (this.inputMode === 'gamepad') {
        this.dockControllerFocused = true;
      }
      this.emitSnapshot();
    } else if (station.id === 'altar') {
      this.openWaygate('pinnacle');
    } else if (station.id === 'stash') {
      this.openStash();
    } else if (station.id === 'overworld_portal') {
      sfx.playPortal();
      this.enterOverworldZone('havenbrook', undefined, false);
    } else if (station.id === 'return_portal' && this.sanctuaryReturnPoint) {
      const { zoneId, pos } = this.sanctuaryReturnPoint;
      sfx.playPortal();
      this.enterOverworldZone(zoneId, pos, false);
    }
  }

  private findNearestNpc(maxDist: number): WorldNpc | null {
    const npcs = this.map.npcs;
    if (!npcs || npcs.length === 0) return null;
    let best: WorldNpc | null = null;
    let bestDist = maxDist;
    for (const n of npcs) {
      const d = Math.hypot(n.pos.x - this.player.pos.x, n.pos.y - this.player.pos.y);
      if (d <= bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  private findNearestDungeonEntrance(maxDist: number): DungeonEntrance | null {
    const entrances = this.map.dungeonEntrances;
    if (!entrances || entrances.length === 0) return null;
    let best: DungeonEntrance | null = null;
    let bestDist = maxDist;
    for (const e of entrances) {
      const d = Math.hypot(e.pos.x - this.player.pos.x, e.pos.y - this.player.pos.y);
      if (d <= bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private activateDungeonEntrance(entrance: DungeonEntrance): void {
    this.player.path = [];
    this.player.clickTarget = null;
    if (this.map.mode === 'overworld' && this.map.overworldZoneId) {
      this.saveCurrentOverworldFog();
      this.overworldReturnPoint = {
        zoneId: this.map.overworldZoneId,
        pos: { x: this.player.pos.x, y: this.player.pos.y },
      };
    }
    sfx.playPortal();
    if (entrance.launch.kind === 'side_dungeon') {
      this.launchSideDungeon(
        entrance.launch.difficultyTier,
        entrance.launch.regionIndex,
        entrance.launch.name,
      );
    } else if (entrance.launch.kind === 'campaign') {
      this.launchCampaign(entrance.launch.stage);
    } else if (entrance.launch.kind === 'descent') {
      this.launchDescent(entrance.launch.depth);
    } else {
      this.openWaygate('campaign');
    }
  }

  private checkZoneExitTransitions(): boolean {
    if (this.zoneTransitionCooldown > 0) return false;
    const exits = this.map.zoneExits;
    if (!exits || exits.length === 0) return false;
    const { x, y } = this.player.pos;
    for (const exit of exits) {
      if (
        x >= exit.triggerMin.x &&
        x <= exit.triggerMax.x &&
        y >= exit.triggerMin.y &&
        y <= exit.triggerMax.y
      ) {
        sfx.playPortal();
        if (exit.target.kind === 'sanctuary') {
          this.enterSanctuary(false, exit.target.spawnPos);
        } else {
          this.enterOverworldZone(exit.target.zoneId, exit.target.spawnPos, false);
        }
        return true;
      }
    }
    return false;
  }

  private updateOverworldCampRespawns(dt: number): void {
    if (this.map.mode !== 'overworld') return;
    const camps = this.map.overworldCamps;
    if (!camps || camps.length === 0) return;

    for (const camp of camps) {
      const aliveInCamp = this.enemies.some((e) => e.campId === camp.id && e.hp > 0);
      if (aliveInCamp) {
        this.campRespawnTimers.delete(camp.id);
        continue;
      }
      const remaining = this.campRespawnTimers.get(camp.id);
      if (remaining === undefined) {
        this.campRespawnTimers.set(camp.id, camp.respawnSeconds);
      } else if (remaining > 0) {
        this.campRespawnTimers.set(camp.id, remaining - dt);
      } else {
        // Only respawn when the player isn't standing right on top of the camp
        const dist = Math.hypot(
          this.player.pos.x - camp.pos.x,
          this.player.pos.y - camp.pos.y,
        );
        if (dist >= 7.0) {
          const fresh = spawnOverworldCamp(
            this.map,
            camp,
            this.enemies,
            this.difficultyMult,
            this.player.level,
          );
          this.enemies.push(...fresh);
          this.enemiesTotal = this.enemies.length;
          this.campRespawnTimers.delete(camp.id);
        }
      }
    }
  }

  private findChestAtWorldPos(worldPos: Vec2): ChestState | null {
    let best: ChestState | null = null;
    let bestDist = Infinity;
    for (const c of this.chests) {
      if (c.opened) continue;
      // Check both tile footprint center and slightly NW-shifted visual body center (isometric height)
      const dFoot = Math.hypot(c.pos.x - worldPos.x, c.pos.y - worldPos.y);
      const dBody = Math.hypot(c.pos.x - 0.25 - worldPos.x, c.pos.y - 0.25 - worldPos.y);
      const d = Math.min(dFoot, dBody);
      if (d < 1.65 && d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  private hasEnemiesNearPortal(): boolean {
    if (this.map.mode === 'sanctuary' || this.map.mode === 'overworld') return false;
    const px = this.map.exitTile.x + 0.5;
    const py = this.map.exitTile.y + 0.5;
    return this.enemies.some((e) => e.hp > 0 && Math.hypot(e.pos.x - px, e.pos.y - py) < 6.5);
  }

  getPortalStatus(): {
    locked: boolean;
    reason: string | null;
    stabilizeRemaining: number;
    stabilizeProgress: number;
  } {
    if (this.map.mode === 'sanctuary' || this.map.mode === 'overworld') {
      return { locked: false, reason: null, stabilizeRemaining: 0, stabilizeProgress: 1 };
    }
    const activeBoss = this.getActiveBoss();
    if (activeBoss) {
      return {
        locked: true,
        reason: `Defeat ${activeBoss.name} to unlock Portal`,
        stabilizeRemaining: this.portalUnlockTimer,
        stabilizeProgress: 0,
      };
    }
    if (this.hasEnemiesNearPortal()) {
      return {
        locked: true,
        reason: 'Clear nearby enemies to unseal Portal',
        stabilizeRemaining: this.portalUnlockTimer,
        stabilizeProgress: 0,
      };
    }
    if (this.portalUnlockTimer > 0) {
      return {
        locked: true,
        reason: `Portal stabilizing... ${this.portalUnlockTimer.toFixed(1)}s`,
        stabilizeRemaining: this.portalUnlockTimer,
        stabilizeProgress: Math.max(0, Math.min(1, 1 - this.portalUnlockTimer / 2.5)),
      };
    }
    return { locked: false, reason: null, stabilizeRemaining: 0, stabilizeProgress: 1 };
  }

  isPortalReady(): boolean {
    return !this.getPortalStatus().locked;
  }

  private isNearPortal(): boolean {
    if (this.map.mode === 'sanctuary' || this.map.mode === 'overworld') return false;
    const portalDist = Math.hypot(
      this.player.pos.x - (this.map.exitTile.x + 0.5),
      this.player.pos.y - (this.map.exitTile.y + 0.5),
    );
    return portalDist < 1.8;
  }

  private getPortalActionInfo(): { label: string; allowsSanctuaryReturn: boolean } {
    if (this.map.mode === 'descent') {
      const nextDepth = (this.map.descentDepth ?? this.map.mapIndex) + 1;
      return {
        label:
          nextDepth % 5 === 0
            ? `Descend to Depth ${nextDepth} (Vault Boss)`
            : `Descend to Depth ${nextDepth}`,
        allowsSanctuaryReturn: true,
      };
    }

    if (this.map.mode === 'campaign') {
      if (this.map.mapIndex < 6) {
        const nextInfo = getRegionForMapIndex(this.map.mapIndex + 1);
        const nextMapName = nextInfo.region.mapNames[nextInfo.mapInRegion - 1];
        const label =
          nextInfo.regionIndex !== this.map.regionIndex
            ? `Advance to ${nextInfo.region.name}: ${nextMapName}`
            : nextInfo.isBossMap
              ? `Advance to ${nextMapName} (Region Boss)`
              : `Advance to ${nextMapName}`;
        return {
          label,
          allowsSanctuaryReturn: true,
        };
      }
      return { label: 'Claim Campaign Victory', allowsSanctuaryReturn: false };
    }

    if (this.map.mode === 'pinnacle') {
      return { label: 'Claim Pinnacle Victory', allowsSanctuaryReturn: false };
    }

    if (this.map.mode === 'waystone') {
      return { label: 'Complete Waystone & Return to Sanctuary', allowsSanctuaryReturn: false };
    }

    if (this.map.mode === 'side_dungeon') {
      return { label: 'Exit Side Dungeon → Return to Overworld', allowsSanctuaryReturn: false };
    }

    return { label: '', allowsSanctuaryReturn: false };
  }

  private initMapPois(): void {
    this.hoveredChestId = null;
    this.hoveredObeliskId = null;
    this.pendingChestId = null;
    this.portalHoldTimer = 0;
    this.obeliskHoldTimer = 0;
    this.portalUnlockTimer =
      this.map.mode === 'sanctuary' || this.map.mode === 'overworld' ? 0 : 2.5;
    this.shrines = (this.map.shrines ?? []).map((s) => ({
      id: this.allocateId(),
      kind: s.kind,
      name: SHRINE_META[s.kind].name,
      pos: { x: s.pos.x, y: s.pos.y },
      used: false,
    }));
    this.obelisks = (this.map.obelisks ?? []).map((o) => {
      const rolled = rollObeliskModifiers(this.map.mapIndex);
      return {
        id: this.allocateId(),
        name: rolled.name,
        rarity: rolled.rarity,
        spawnMult: rolled.spawnMult,
        pos: { x: o.pos.x, y: o.pos.y },
        status: 'idle',
        elapsed: 0,
        wave2Spawned: false,
        enemyIds: [],
        modifiers: rolled.modifiers,
        lootRarityBonus: rolled.lootRarityBonus,
      };
    });
    this.resourceNodes = (this.map.resourceNodes ?? []).map((r) => ({
      id: this.allocateId(),
      kind: r.kind,
      name: r.name,
      pos: { x: r.pos.x, y: r.pos.y },
      cooldown: 0,
      maxCooldown: 35,
    }));
    this.activeGather = null;
    this.wildlife = spawnOverworldWildlife(this.map, this.allocateId);
    this.npcBarks = [];
    this.npcPatrolState.clear();
    for (const npc of this.map.npcs ?? []) {
      this.npcPatrolState.set(npc.id, {
        idx: 0,
        pause: 1.5 + Math.random() * 2.5,
        barkTimer: 6 + Math.random() * 10,
      });
    }
  }

  private updateLivingNpcsAndWildlife(dt: number): void {
    updateWildlife(dt, this.map, this.wildlife, this.player.pos);

    // Tick active overhead NPC speech barks
    for (let i = this.npcBarks.length - 1; i >= 0; i--) {
      this.npcBarks[i].age += dt;
      if (this.npcBarks[i].age >= this.npcBarks[i].maxAge) {
        this.npcBarks.splice(i, 1);
      }
    }

    // Update patrolling NPCs & occasional ambient barks when player is nearby
    for (const npc of this.map.npcs ?? []) {
      const distToPlayer = Math.hypot(npc.pos.x - this.player.pos.x, npc.pos.y - this.player.pos.y);
      if (distToPlayer > 28) continue;

      let state = this.npcPatrolState.get(npc.id);
      if (!state) {
        state = { idx: 0, pause: 2.0, barkTimer: 8.0 };
        this.npcPatrolState.set(npc.id, state);
      }

      // Pause patrol while player is conversing with this NPC
      if (npc.patrolPoints && npc.patrolPoints.length > 1 && this.activeNpc?.id !== npc.id) {
        if (state.pause > 0) {
          state.pause -= dt;
        } else {
          const target = npc.patrolPoints[state.idx % npc.patrolPoints.length];
          const dx = target.x - npc.pos.x;
          const dy = target.y - npc.pos.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.18) {
            state.idx = (state.idx + 1) % npc.patrolPoints.length;
            state.pause = 2.6 + Math.random() * 3.2;
          } else {
            const speed = 1.15;
            const nx = npc.pos.x + (dx / dist) * speed * dt;
            const ny = npc.pos.y + (dy / dist) * speed * dt;
            if (isCellWalkable(this.map, Math.floor(nx), Math.floor(ny))) {
              npc.pos.x = nx;
              npc.pos.y = ny;
            } else {
              state.idx = (state.idx + 1) % npc.patrolPoints.length;
              state.pause = 2.0;
            }
          }
        }
      }

      // Trigger occasional overhead bark if player is within 13 tiles
      if (npc.barks && npc.barks.length > 0 && distToPlayer <= 13) {
        state.barkTimer -= dt;
        if (state.barkTimer <= 0) {
          state.barkTimer = 14 + Math.random() * 12;
          const hasExisting = this.npcBarks.some((b) => b.npcId === npc.id);
          if (!hasExisting && this.npcBarks.length < 2) {
            const line = npc.barks[Math.floor(Math.random() * npc.barks.length)];
            this.npcBarks.push({
              npcId: npc.id,
              text: line,
              pos: { x: npc.pos.x, y: npc.pos.y },
              age: 0,
              maxAge: 3.6,
            });
          }
        }
      }

      // Keep active bark anchored to moving NPC
      for (const b of this.npcBarks) {
        if (b.npcId === npc.id) {
          b.pos.x = npc.pos.x;
          b.pos.y = npc.pos.y;
        }
      }
    }
  }

  private findNearestUnusedShrine(maxDist: number): ShrineState | null {
    let best: ShrineState | null = null;
    let bestDist = maxDist;
    for (const s of this.shrines) {
      if (s.used) continue;
      const d = Math.hypot(s.pos.x - this.player.pos.x, s.pos.y - this.player.pos.y);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  private findNearestIdleObelisk(maxDist: number): ObeliskState | null {
    let best: ObeliskState | null = null;
    let bestDist = maxDist;
    for (const o of this.obelisks) {
      if (o.status !== 'idle') continue;
      const d = Math.hypot(o.pos.x - this.player.pos.x, o.pos.y - this.player.pos.y);
      if (d < bestDist) {
        bestDist = d;
        best = o;
      }
    }
    return best;
  }

  private getMapWaypoints(): WaypointDef[] {
    if (this.map.waypoints && this.map.waypoints.length > 0) return this.map.waypoints;
    return this.map.waypoint ? [this.map.waypoint] : [];
  }

  private findNearestWaypoint(maxDist: number): WaypointDef | null {
    let best: WaypointDef | null = null;
    let bestDist = maxDist;
    for (const wp of this.getMapWaypoints()) {
      const d = Math.hypot(wp.pos.x - this.player.pos.x, wp.pos.y - this.player.pos.y);
      if (d <= bestDist) {
        bestDist = d;
        best = wp;
      }
    }
    return best;
  }

  private isNearWaypoint(maxDist: number): boolean {
    return this.findNearestWaypoint(maxDist) !== null;
  }

  private syncContinuousRegion(showBannerOnChange: boolean): void {
    if (this.map.mode !== 'overworld' || !this.map.worldRegions) return;
    const region = findRegionAtPos(this.player.pos);
    if (region.id === this.map.overworldZoneId && showBannerOnChange) return;

    const changed = region.id !== this.map.overworldZoneId;
    this.map.overworldZoneId = region.id;
    this.map.name = region.name;
    this.map.regionName = region.regionName;
    this.map.biomeId = region.biomeId;
    this.map.regionIndex = region.regionIndex;
    this.discoveredOverworldZones.add(region.id);
    this.evaluateMilestones();

    if (changed && showBannerOnChange) {
      this.regionBanner = {
        name: region.name,
        subtitle: region.regionName,
        tierLabel: region.tierLabel,
        seq: this.regionBannerSeq++,
      };
      this.emitSnapshot();
      this.schedulePersist();
    }
  }

  private activateShrine(shrine: ShrineState): void {
    shrine.used = true;
    const meta = SHRINE_META[shrine.kind];
    const existing = this.activeBuffs.find((b) => b.kind === shrine.kind);
    if (existing) {
      existing.remaining = meta.duration;
      existing.duration = meta.duration;
    } else {
      this.activeBuffs.push({
        kind: shrine.kind,
        name: meta.name,
        description: meta.description,
        color: meta.color,
        remaining: meta.duration,
        duration: meta.duration,
      });
    }
    this.recomputePlayerStats(false);
    if (shrine.kind === 'aegis') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.45));
    }
    this.particles.push(...createBurstParticles(shrine.pos, meta.hexColor, 26, 4.8));
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: shrine.pos.x, y: shrine.pos.y },
      text: `${meta.name}!`,
      color: meta.color,
      age: 0,
      maxAge: 1.5,
      scale: 1.25,
    });
    sfx.playShrine();
    this.emitSnapshot();
  }

  private updateActiveBuffs(dt: number): void {
    if (this.activeBuffs.length === 0) return;
    let expired = false;
    for (let i = this.activeBuffs.length - 1; i >= 0; i--) {
      this.activeBuffs[i].remaining -= dt;
      if (this.activeBuffs[i].remaining <= 0) {
        this.activeBuffs.splice(i, 1);
        expired = true;
      }
    }
    if (expired) {
      this.recomputePlayerStats(false);
    }
  }

  private spawnObeliskWave(obelisk: ObeliskState, wave: 1 | 2): void {
    const depth = Math.max(0, this.map.mapIndex - 1);
    const waystoneTier =
      this.map.mode === 'waystone' ? (this.map.waystoneTier ?? this.map.mapIndex) : undefined;
    const diff = computeDifficultyScaling(
      this.difficultyMult,
      waystoneTier,
      undefined,
      this.player.level,
    );
    const hpScale = Math.pow(1.14, depth) * diff.hpMult;
    const dmgScale = Math.pow(1.07, depth) * diff.dmgMult;
    const pool: EnemyArchetype[] =
      this.map.regionIndex === 2
        ? ['hound', 'cultist', 'brute']
        : this.map.regionIndex === 1
          ? ['skitter', 'cultist', 'golem']
          : ['shambler', 'archer', 'hound'];

    let obHpMult = 1.0;
    let obDmgMult = 1.0;
    let obSpeedMult = 1.0;
    let obExtraDr = 0;
    let obExtraCount = 0;
    const obGrantedMods: EnemyModifier[] = [];
    for (const m of obelisk.modifiers) {
      if (m.hpMult) obHpMult *= m.hpMult;
      if (m.dmgMult) obDmgMult *= m.dmgMult;
      if (m.speedMult) obSpeedMult *= m.speedMult;
      if (m.extraDr) obExtraDr += m.extraDr;
      if (m.extraEnemies) obExtraCount += m.extraEnemies;
      if (m.grantMods) {
        for (const gm of m.grantMods) {
          if (!obGrantedMods.includes(gm)) obGrantedMods.push(gm);
        }
      }
    }

    const baseCount = (wave === 1 ? 4 : 4) + obExtraCount;
    const count = Math.max(1, Math.round(baseCount * (obelisk.spawnMult ?? 1.5)));
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (wave === 2 ? 0.5 : 0);
      const dist = 2.8 + (i % 4) * 1.1;
      let sx = obelisk.pos.x + Math.cos(ang) * dist;
      let sy = obelisk.pos.y + Math.sin(ang) * dist;
      if (!isCellWalkable(this.map, Math.floor(sx), Math.floor(sy))) {
        sx = obelisk.pos.x;
        sy = obelisk.pos.y;
      }
      const isRare = wave === 2 && i === 0;
      const arch = isRare ? pool[pool.length - 1] : pool[i % pool.length];
      const tier = isRare ? 'rare' : wave === 2 && i === 1 ? 'magic' : 'normal';
      const baseMods: EnemyModifier[] = isRare ? ['swift', 'nova'] : [];
      const combinedMods = Array.from(new Set([...baseMods, ...obGrantedMods]));
      const enemy = createEnemy(arch, tier, { x: sx, y: sy }, combinedMods);
      if (isRare) {
        enemy.name = `Obelisk Warden`;
      }
      enemy.maxHp = Math.round(enemy.maxHp * hpScale * obHpMult);
      enemy.hp = enemy.maxHp;
      enemy.damage = Math.round(enemy.damage * dmgScale * obDmgMult);
      enemy.moveSpeed *= obSpeedMult;
      enemy.damageReduction = Math.min(0.65, (enemy.damageReduction ?? 0) + obExtraDr);
      enemy.alerted = true;
      this.enemies.push(enemy);
      this.enemiesTotal += 1;
      obelisk.enemyIds.push(enemy.id);
      this.particles.push(...createBurstParticles(enemy.pos, 0xef4444, 10, 3.2));
    }
  }

  private spawnBossAdds(boss: EnemyState, phase: number): void {
    const depth = Math.max(
      0,
      (this.map.mode === 'descent' ? (this.map.descentDepth ?? this.map.mapIndex) : this.map.mapIndex) - 1,
    );
    const waystoneTier =
      this.map.mode === 'waystone' ? (this.map.waystoneTier ?? this.map.mapIndex) : undefined;
    const earlyTier =
      this.map.mode === 'campaign' || this.map.mode === 'descent' ? depth + 1 : undefined;
    const diff = computeDifficultyScaling(
      this.difficultyMult,
      waystoneTier,
      earlyTier,
      this.player.level,
    );
    const hpBase = this.map.mode === 'descent' ? 1.4 : this.map.mode === 'waystone' ? 1.16 : 1.11;
    const dmgBase = this.map.mode === 'descent' ? 1.11 : this.map.mode === 'waystone' ? 1.075 : 1.055;
    const hpScale = Math.pow(hpBase, depth) * this.map.modSummary.enemyHpMult * diff.hpMult;
    const dmgScale = Math.pow(dmgBase, depth) * this.map.modSummary.enemyDamageMult * diff.dmgMult;

    const pool: EnemyArchetype[] =
      this.map.regionIndex === 2
        ? ['hound', 'cultist', 'archer']
        : this.map.regionIndex === 1
          ? ['skitter', 'cultist', 'shambler']
          : ['shambler', 'archer', 'skitter'];

    const count = phase >= 3 ? 4 : 3;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const dist = 2.4 + Math.random() * 1.4;
      let sx = boss.pos.x + Math.cos(ang) * dist;
      let sy = boss.pos.y + Math.sin(ang) * dist;
      if (!isCellWalkable(this.map, Math.floor(sx), Math.floor(sy))) {
        sx = boss.pos.x;
        sy = boss.pos.y;
      }
      const arch = pool[Math.floor(Math.random() * pool.length)];
      const tier = phase >= 2 && i === 0 ? 'magic' : 'normal';
      const add = createEnemy(arch, tier, { x: sx, y: sy });
      add.maxHp = Math.round(add.maxHp * hpScale);
      add.hp = add.maxHp;
      add.damage = Math.round(add.damage * dmgScale);
      add.alerted = true;
      this.enemies.push(add);
      this.enemiesTotal += 1;
      this.particles.push(...createBurstParticles(add.pos, 0xf97316, 10, 3.2));
    }
  }

  private activateObelisk(obelisk: ObeliskState): void {
    obelisk.status = 'active';
    obelisk.elapsed = 0;
    obelisk.wave2Spawned = false;
    obelisk.enemyIds = [];
    this.screenShake = Math.max(this.screenShake, 0.4);
    this.particles.push(...createBurstParticles(obelisk.pos, 0xef4444, 28, 5.2));
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: obelisk.pos.x, y: obelisk.pos.y },
      text: 'Cursed Ambush! Wave 1',
      color: '#f87171',
      age: 0,
      maxAge: 1.6,
      scale: 1.3,
    });
    sfx.playPortal();
    this.spawnObeliskWave(obelisk, 1);
    this.emitSnapshot();
  }

  private updateObeliskEvents(dt: number): void {
    for (const obelisk of this.obelisks) {
      if (obelisk.status !== 'active') continue;
      obelisk.elapsed += dt;

      const aliveSet = new Set(this.enemies.filter((e) => e.hp > 0).map((e) => e.id));
      const aliveCount = obelisk.enemyIds.filter((id) => aliveSet.has(id)).length;

      if (!obelisk.wave2Spawned && (obelisk.elapsed >= 4.5 || aliveCount === 0)) {
        obelisk.wave2Spawned = true;
        this.spawnObeliskWave(obelisk, 2);
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { x: obelisk.pos.x, y: obelisk.pos.y },
          text: 'Wave 2 · Warden Approaches!',
          color: '#fb923c',
          age: 0,
          maxAge: 1.5,
          scale: 1.25,
        });
        this.emitSnapshot();
        continue;
      }

      if (obelisk.wave2Spawned && aliveCount === 0) {
        obelisk.status = 'completed';
        this.particles.push(...createBurstParticles(obelisk.pos, 0xfacc15, 36, 5.6));
        this.screenShake = Math.max(this.screenShake, 0.45);
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { x: obelisk.pos.x, y: obelisk.pos.y },
          text: 'Obelisk Cleansed!',
          color: '#fde047',
          age: 0,
          maxAge: 1.8,
          scale: 1.35,
        });
        sfx.playLootDrop(true);

        // Reward shower scaled by obelisk rarity & modifiers
        const curDrops =
          obelisk.rarity === 'unique'
            ? 5 + (Math.random() < 0.5 ? 1 : 0)
            : obelisk.rarity === 'rare'
              ? 3 + (Math.random() < 0.5 ? 1 : 0)
              : 2 + (Math.random() < 0.45 ? 1 : 0);
        for (let i = 0; i < curDrops; i++) {
          const ang = (i / curDrops) * Math.PI * 2;
          const curId = rollRandomCurrency();
          this.groundLoot.push({
            id: this.allocateId(),
            pos: {
              x: obelisk.pos.x + Math.cos(ang) * 1.1,
              y: obelisk.pos.y + Math.sin(ang) * 1.1,
            },
            kind: 'currency',
            currencyId: curId,
            amount: 1,
            age: 0,
          });
        }
        const uniqueChance =
          obelisk.rarity === 'unique'
            ? 1.0
            : obelisk.rarity === 'rare'
              ? 0.25 + obelisk.lootRarityBonus * 0.001
              : 0.08 + obelisk.lootRarityBonus * 0.0008;
        const gear = generateEquipmentItem(
          this.map.mapIndex + (obelisk.rarity === 'unique' ? 2 : 1),
          Math.random() < uniqueChance ? 'unique' : 'rare',
          this.modifiers.lootRarityBonus + obelisk.lootRarityBonus,
        );
        this.groundLoot.push({
          id: this.allocateId(),
          pos: { x: obelisk.pos.x + 0.4, y: obelisk.pos.y + 0.9 },
          kind: 'equipment',
          item: gear,
          age: 0,
        });
        if (obelisk.rarity === 'unique') {
          this.groundLoot.push({
            id: this.allocateId(),
            pos: { x: obelisk.pos.x - 0.5, y: obelisk.pos.y + 0.9 },
            kind: 'equipment',
            item: generateEquipmentItem(
              this.map.mapIndex + 2,
              'rare',
              this.modifiers.lootRarityBonus + obelisk.lootRarityBonus,
            ),
            age: 0,
          });
        }
        this.emitSnapshot();
      }
    }
  }

  private discoverCurrentWaypoint(forceNotify: boolean): void {
    for (const wp of this.getMapWaypoints()) {
      if (this.discoveredWaypoints.has(wp.zoneId)) continue;
      const dist = Math.hypot(wp.pos.x - this.player.pos.x, wp.pos.y - this.player.pos.y);
      if (!forceNotify && dist > 6.5) continue;
      if (forceNotify && dist > 4.0) continue;
      this.discoveredWaypoints.add(wp.zoneId);
      this.particles.push(...createBurstParticles(wp.pos, 0x38bdf8, 28, 4.8));
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: wp.pos.x, y: wp.pos.y },
        text: `Waypoint Discovered: ${wp.name}`,
        color: '#38bdf8',
        age: 0,
        maxAge: 2.0,
        scale: 1.25,
      });
      sfx.playPortal();
      this.emitSnapshot();
      this.schedulePersist();
    }
  }

  fastTravelToWaypoint(zoneId: OverworldZoneId): void {
    if (!this.discoveredWaypoints.has(zoneId)) return;
    const def = OVERWORLD_ZONES[zoneId];
    if (!def) return;
    const wp = CONTINUOUS_WAYPOINTS.find((w) => w.zoneId === zoneId);
    const wpPos = wp
      ? { x: wp.pos.x, y: wp.pos.y + 2.0 }
      : CONTINUOUS_SPAWN_BY_ZONE[zoneId];

    // Instant zero-rebuild teleport if already inside the continuous open world!
    if (this.map.mode === 'overworld' && this.map.id === 'overworld-continuous-frontier') {
      this.showWorldMap = false;
      this.player.pos = { x: wpPos.x, y: wpPos.y };
      this.player.path = [];
      this.player.clickTarget = null;
      this.player.vel = { x: 0, y: 0 };
      this.projectiles = [];
      this.aoeZones = [];
      this.revealFogAround(this.player.pos, 8.0);
      this.syncContinuousRegion(true);
      this.particles.push(...createBurstParticles(this.player.pos, 0x38bdf8, 28, 4.8));
      sfx.playPortal();
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: this.player.pos.x, y: this.player.pos.y },
        text: `Arrived at ${def.name}`,
        color: '#7dd3fc',
        age: 0,
        maxAge: 1.5,
        scale: 1.2,
      });
      this.emitSnapshot();
      this.schedulePersist();
      return;
    }

    this.enterOverworldZone(zoneId, wpPos, true);
    sfx.playPortal();
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: this.player.pos.x, y: this.player.pos.y },
      text: `Arrived at ${def.name}`,
      color: '#7dd3fc',
      age: 0,
      maxAge: 1.5,
      scale: 1.2,
    });
    this.emitSnapshot();
  }

  isMasteryOpen(): boolean {
    return this.showMastery;
  }

  toggleMastery(): void {
    this.showMastery = !this.showMastery;
    if (this.showMastery) {
      this.showWorldMap = false;
      this.showWaygate = false;
      this.showStash = false;
      this.dockControllerFocused = false;
    }
    this.emitSnapshot();
  }

  closeMastery(): void {
    if (!this.showMastery) return;
    this.showMastery = false;
    this.emitSnapshot();
  }

  getUnspentMasteryPoints(): number {
    const spent = Object.values(this.masteryRanks).reduce((sum, r) => sum + (r ?? 0), 0);
    return Math.max(0, Math.max(0, this.player.level - 1) - spent);
  }

  allocateMastery(id: MasteryId): void {
    const def = MASTERY_BY_ID[id];
    if (!def) return;
    if (this.getUnspentMasteryPoints() <= 0) return;
    const cur = this.masteryRanks[id] ?? 0;
    if (cur >= def.maxRank) return;
    this.masteryRanks[id] = cur + 1;
    this.recomputePlayerStats(false);
    sfx.playCraft(true);
    this.emitSnapshot();
    this.schedulePersist();
  }

  isQuestJournalOpen(): boolean {
    return this.showQuestJournal;
  }

  toggleQuestJournal(): void {
    this.showQuestJournal = !this.showQuestJournal;
    if (this.showQuestJournal) {
      this.showWorldMap = false;
      this.showWaygate = false;
      this.showStash = false;
      this.showMastery = false;
      this.dockControllerFocused = false;
    }
    this.emitSnapshot();
  }

  closeQuestJournal(): void {
    if (!this.showQuestJournal) return;
    this.showQuestJournal = false;
    this.emitSnapshot();
  }

  acceptQuest(id: QuestId): void {
    const def = QUEST_BY_ID[id];
    if (!def) return;
    const cur = this.questProgress[id]?.status ?? 'available';
    if (cur !== 'available') return;
    this.questProgress[id] = { status: 'active', count: 0 };
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: this.player.pos.x, y: this.player.pos.y },
      text: `Quest Accepted: ${def.title}`,
      color: '#fde047',
      age: 0,
      maxAge: 2.0,
      scale: 1.25,
    });
    sfx.playUiClick();
    this.emitSnapshot();
    this.schedulePersist();
  }

  completeQuest(id: QuestId): void {
    const def = QUEST_BY_ID[id];
    if (!def) return;
    if (this.questProgress[id]?.status !== 'ready') return;
    this.questProgress[id] = { status: 'completed', count: def.targetCount };

    if (id === 'stolen_millstone') {
      this.currencies.spiritStone = Math.min(CURRENCY_MAX_STACK, this.currencies.spiritStone + 3);
      const signet = generateEquipmentItem(Math.max(4, this.player.level + 1), 'unique', 60);
      signet.name = 'Millward Signet';
      signet.slot = 'ring';
      signet.baseType = 'Gold Signet';
      signet.gearClass = 'signet';
      signet.isWeapon = false;
      if (this.backpack.length < 24) {
        this.backpack.push(signet);
      } else {
        this.groundLoot.push({
          id: this.allocateId(),
          pos: { x: this.player.pos.x + 0.6, y: this.player.pos.y + 0.6 },
          kind: 'equipment',
          item: signet,
          age: 0,
        });
      }
      this.grantPlayerXp(220);
    } else if (id === 'mistfen_remedies') {
      this.currencies.prayerStone = Math.min(CURRENCY_MAX_STACK, this.currencies.prayerStone + 2);
      this.grantPlayerXp(180);
    } else if (id === 'watchmans_ledger') {
      this.currencies.transmutationStone = Math.min(
        CURRENCY_MAX_STACK,
        this.currencies.transmutationStone + 2,
      );
      this.currencies.rejuvenationStone = Math.min(
        CURRENCY_MAX_STACK,
        this.currencies.rejuvenationStone + 2,
      );
      this.grantPlayerXp(200);
    } else if (id === 'echoes_of_cragspire') {
      this.currencies.spiritStone = Math.min(CURRENCY_MAX_STACK, this.currencies.spiritStone + 3);
      this.waystones.push(generateWaystone(3, 'rare'));
      this.grantPlayerXp(320);
    }

    this.particles.push(...createBurstParticles(this.player.pos, 0xfacc15, 34, 5.2));
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: this.player.pos.x, y: this.player.pos.y },
      text: `Quest Complete: ${def.title}!`,
      color: '#fde047',
      age: 0,
      maxAge: 2.2,
      scale: 1.35,
    });
    sfx.playQuestComplete();
    this.emitSnapshot();
    this.schedulePersist();
  }

  private recordQuestKill(enemy: EnemyState): void {
    // Track Notice Board bounty kills across the 5 named frontier elites
    const bountyMatches: Array<{ id: string; match: string }> = [
      { id: 'bounty-grimfang', match: 'Grimfang' },
      { id: 'bounty-morrik', match: 'Captain Morrik' },
      { id: 'bounty-vex', match: 'Broodmother Vex' },
      { id: 'bounty-kaelgor', match: 'Kaelgor' },
      { id: 'bounty-varkor', match: 'Varkor' },
    ];
    for (const b of bountyMatches) {
      if (enemy.name.includes(b.match) && !this.slainBounties.has(b.id)) {
        this.slainBounties.add(b.id);
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          text: 'Bounty Completed! Claim at Havenbrook Board',
          color: '#fbbf24',
          age: 0,
          maxAge: 2.2,
          scale: 1.2,
        });
        this.schedulePersist();
      }
    }

    if (
      this.questProgress.stolen_millstone?.status === 'active' &&
      enemy.name.includes('Captain Morrik')
    ) {
      this.questProgress.stolen_millstone = { status: 'ready', count: 1 };
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: enemy.pos.x, y: enemy.pos.y },
        text: 'Recovered Runed Millstone! Return to Mara',
        color: '#fde047',
        age: 0,
        maxAge: 2.2,
        scale: 1.25,
      });
      this.schedulePersist();
    }
    if (
      this.questProgress.echoes_of_cragspire?.status === 'active' &&
      enemy.name.includes('Varkor')
    ) {
      this.questProgress.echoes_of_cragspire = { status: 'ready', count: 1 };
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: enemy.pos.x, y: enemy.pos.y },
        text: 'Varkor Slain! Return to Rowan',
        color: '#fde047',
        age: 0,
        maxAge: 2.2,
        scale: 1.25,
      });
      this.schedulePersist();
    }
    if (
      this.questProgress.mistfen_remedies?.status === 'active' &&
      this.map.mode === 'overworld' &&
      this.map.overworldZoneId === 'mistfen_bog'
    ) {
      const next = Math.min(6, (this.questProgress.mistfen_remedies.count ?? 0) + 1);
      const ready = next >= 6;
      this.questProgress.mistfen_remedies = {
        status: ready ? 'ready' : 'active',
        count: next,
      };
      if (ready) {
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          text: 'Glow-Moss Gathered (6/6)! Return to Maren',
          color: '#34d399',
          age: 0,
          maxAge: 2.2,
          scale: 1.25,
        });
      }
      this.schedulePersist();
    }
  }

  private findNearestReadyResourceNode(maxDist: number): ResourceNodeState | null {
    let best: ResourceNodeState | null = null;
    let bestDist = maxDist;
    for (const r of this.resourceNodes) {
      if (r.cooldown > 0) continue;
      const d = Math.hypot(r.pos.x - this.player.pos.x, r.pos.y - this.player.pos.y);
      if (d <= bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  private startGathering(node: ResourceNodeState): void {
    if (node.cooldown > 0) return;
    this.player.path = [];
    this.player.clickTarget = null;
    this.player.vel = { x: 0, y: 0 };
    this.activeGather = {
      nodeId: node.id,
      kind: node.kind,
      name: node.name,
      elapsed: 0,
      duration: 1.8,
    };
    sfx.playPickup();
    this.emitSnapshot();
  }

  private updateGathering(dt: number): void {
    if (this.rationCooldown > 0) {
      this.rationCooldown = Math.max(0, this.rationCooldown - dt);
    }
    if (this.tonicTimer > 0) {
      this.tonicTimer = Math.max(0, this.tonicTimer - dt);
      if (this.tonicTimer === 0) {
        this.recomputePlayerStats(false);
      }
    }

    for (const r of this.resourceNodes) {
      if (r.cooldown > 0) {
        r.cooldown = Math.max(0, r.cooldown - dt);
      }
    }

    if (!this.activeGather) return;

    // Cancel smoothly if player starts moving
    if (Math.hypot(this.player.vel.x, this.player.vel.y) > 0.25) {
      this.activeGather = null;
      return;
    }

    const node = this.resourceNodes.find((r) => r.id === this.activeGather!.nodeId);
    if (!node || node.cooldown > 0) {
      this.activeGather = null;
      return;
    }

    this.activeGather.elapsed += dt;
    if (this.activeGather.elapsed >= this.activeGather.duration) {
      this.completeGathering(node);
      this.activeGather = null;
    }
  }

  private completeGathering(node: ResourceNodeState): void {
    node.cooldown = node.maxCooldown;
    const doubleChance = Math.min(0.65, 0.1 + this.gatheringLevel * 0.05);
    const mult = Math.random() < doubleChance ? 2 : 1;

    if (node.kind === 'fishing') {
      this.supplies.rations += mult;
      this.particles.push(...createBurstParticles(node.pos, 0x38bdf8, 16, 3.6));
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: node.pos.x, y: node.pos.y },
        text: `+${mult} Hearty Ration`,
        color: '#7dd3fc',
        age: 0,
        maxAge: 1.5,
        scale: 1.15,
      });
    } else if (node.kind === 'foraging') {
      this.supplies.tonics += mult;
      this.particles.push(...createBurstParticles(node.pos, 0x34d399, 16, 3.6));
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: node.pos.x, y: node.pos.y },
        text: `+${mult} Herbal Tonic`,
        color: '#6ee7b7',
        age: 0,
        maxAge: 1.5,
        scale: 1.15,
      });
      // Foraging Glow-Moss in Mistfen Bog also advances Sister Maren's quest!
      if (
        this.questProgress.mistfen_remedies?.status === 'active' &&
        node.name.includes('Glow-Moss')
      ) {
        const next = Math.min(6, (this.questProgress.mistfen_remedies.count ?? 0) + 2);
        this.questProgress.mistfen_remedies = {
          status: next >= 6 ? 'ready' : 'active',
          count: next,
        };
      }
    } else {
      this.supplies.oreShards += 2 * mult;
      this.particles.push(...createBurstParticles(node.pos, 0xf59e0b, 18, 4.0));
      if (this.supplies.oreShards >= 4) {
        const stones = Math.floor(this.supplies.oreShards / 4);
        this.supplies.oreShards %= 4;
        this.currencies.spiritStone = Math.min(
          CURRENCY_MAX_STACK,
          this.currencies.spiritStone + stones,
        );
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { x: node.pos.x, y: node.pos.y },
          text: `Refined +${stones} Spirit Stone!`,
          color: '#fde047',
          age: 0,
          maxAge: 1.8,
          scale: 1.25,
        });
      } else {
        this.floatingTexts.push({
          id: this.allocateId(),
          pos: { x: node.pos.x, y: node.pos.y },
          text: `+${2 * mult} Ore Shards (${this.supplies.oreShards}/4)`,
          color: '#fbbf24',
          age: 0,
          maxAge: 1.5,
          scale: 1.15,
        });
      }
    }

    this.gatheringXp += 25;
    if (this.gatheringXp >= 100) {
      this.gatheringXp -= 100;
      this.gatheringLevel += 1;
      this.floatingTexts.push({
        id: this.allocateId(),
        pos: { x: this.player.pos.x, y: this.player.pos.y },
        text: `Gathering Lv.${this.gatheringLevel}!`,
        color: '#fde047',
        age: 0,
        maxAge: 1.8,
        scale: 1.25,
      });
    }
    sfx.playCraft(true);
    this.emitSnapshot();
    this.schedulePersist();
  }

  useRation(): void {
    if (this.player.isDead || this.supplies.rations <= 0 || this.rationCooldown > 0) return;
    if (this.player.hp >= this.player.maxHp) return;
    this.supplies.rations -= 1;
    this.rationCooldown = 10.0;
    const heal = Math.round(this.player.maxHp * 0.4);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
    this.particles.push(...createBurstParticles(this.player.pos, 0x34d399, 18, 3.8));
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: this.player.pos.x, y: this.player.pos.y },
      text: `+${heal} HP (Ration)`,
      color: '#6ee7b7',
      age: 0,
      maxAge: 1.2,
      scale: 1.15,
    });
    sfx.playPickup();
    this.emitSnapshot();
    this.schedulePersist();
  }

  useTonic(): void {
    if (this.player.isDead || this.supplies.tonics <= 0) return;
    this.supplies.tonics -= 1;
    this.tonicTimer = 45.0;
    this.recomputePlayerStats(false);
    this.particles.push(...createBurstParticles(this.player.pos, 0x38bdf8, 22, 4.2));
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: this.player.pos.x, y: this.player.pos.y },
      text: 'Herbal Tonic! +15% Speed & Power',
      color: '#7dd3fc',
      age: 0,
      maxAge: 1.6,
      scale: 1.2,
    });
    sfx.playCraft(true);
    this.emitSnapshot();
    this.schedulePersist();
  }

  isNoticeBoardOpen(): boolean {
    return this.showNoticeBoard;
  }

  getWayfindingTargets(): Array<{ pos: Vec2; kind: 'quest-ready' | 'quest-active' | 'bounty' }> {
    if (this.map.mode !== 'overworld') return [];
    const targets: Array<{ pos: Vec2; kind: 'quest-ready' | 'quest-active' | 'bounty' }> = [];

    for (const q of QUEST_LIST) {
      const status = this.questProgress[q.id]?.status ?? 'available';
      if (status === 'ready') {
        const npc = this.map.npcs?.find((n) => n.id === q.giverNpcId);
        if (npc) {
          targets.push({ pos: npc.pos, kind: 'quest-ready' });
        }
      } else if (status === 'active') {
        const meta = QUEST_WAYFINDING[q.id];
        if (meta) {
          targets.push({ pos: meta.objectivePos, kind: 'quest-active' });
        }
      }
    }

    for (const b of BOUNTY_WAYFINDING) {
      if (this.slainBounties.has(b.id)) continue;
      if (b.zoneId === this.map.overworldZoneId) {
        targets.push({ pos: b.pos, kind: 'bounty' });
      }
    }

    return targets;
  }

  closeNoticeBoard(): void {
    if (!this.showNoticeBoard) return;
    this.showNoticeBoard = false;
    this.emitSnapshot();
  }

  isInspectableOpen(): boolean {
    return this.activeInspectable !== null;
  }

  closeInspectable(): void {
    if (!this.activeInspectable) return;
    this.activeInspectable = null;
    this.emitSnapshot();
  }

  private findNearestInspectable(maxDist: number): InspectableDef | null {
    let best: InspectableDef | null = null;
    let bestDist = maxDist;
    for (const ins of this.map.inspectables ?? []) {
      const d = Math.hypot(ins.pos.x - this.player.pos.x, ins.pos.y - this.player.pos.y);
      if (d <= bestDist) {
        bestDist = d;
        best = ins;
      }
    }
    return best;
  }

  private activateInspectable(ins: InspectableDef): void {
    this.player.path = [];
    this.player.clickTarget = null;
    this.player.vel = { x: 0, y: 0 };
    if (ins.kind === 'notice_board') {
      this.showNoticeBoard = true;
    } else {
      this.activeInspectable = ins;
    }
    sfx.playPickup();
    this.emitSnapshot();
  }

  claimBounty(bountyId: string): void {
    if (!this.slainBounties.has(bountyId) || this.claimedBounties.has(bountyId)) return;
    this.claimedBounties.add(bountyId);
    this.evaluateMilestones();
    this.currencies.spiritStone = Math.min(CURRENCY_MAX_STACK, this.currencies.spiritStone + 2);
    this.currencies.transmutationStone = Math.min(
      CURRENCY_MAX_STACK,
      this.currencies.transmutationStone + 1,
    );
    this.grantPlayerXp(180);
    this.particles.push(...createBurstParticles(this.player.pos, 0xfacc15, 28, 4.8));
    this.floatingTexts.push({
      id: this.allocateId(),
      pos: { x: this.player.pos.x, y: this.player.pos.y },
      text: 'Bounty Claimed! +2 Spirit · +1 Transmutation · +180 XP',
      color: '#fde047',
      age: 0,
      maxAge: 2.0,
      scale: 1.2,
    });
    sfx.playQuestComplete();
    this.emitSnapshot();
    this.schedulePersist();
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
    const nearLoot = this.findNearestLoot(2.4);
    const nearLootLabel = nearLoot
      ? nearLoot.kind === 'currency' && nearLoot.currencyId
        ? `${CURRENCY_BY_ID[nearLoot.currencyId].name} ×${nearLoot.amount ?? 1}`
        : nearLoot.kind === 'waystone' && nearLoot.waystone
          ? `${nearLoot.waystone.name} (T${nearLoot.waystone.tier})`
          : nearLoot.kind === 'fragment' && nearLoot.fragmentId
            ? BOSS_FRAGMENTS[nearLoot.fragmentId].name
            : nearLoot.item?.name ?? null
      : null;

    const activeBoss = this.getActiveBoss();
    const nearStation = this.findNearestStation(2.6);
    const portalInfo = this.getPortalActionInfo();
    const portalStatus = this.getPortalStatus();

    return {
      screen: this.screen,
      inputMode: this.inputMode,
      gamepadConnected: this.gamepadConnected,
      gamepadName: this.gamepadName,
      selectedClassId: this.selectedClassId,
      playerName: cls.name,
      playerLevel: this.player.level,
      playerXp: this.player.xp,
      playerXpToNext: this.player.xpToNextLevel,
      playerHp: this.player.hp,
      playerMaxHp: this.player.maxHp,
      playerArmor: this.player.armor,
      playerPower: this.player.power,
      playerMoveSpeed: this.player.moveSpeed,
      playerDead: this.player.isDead,
      playerPos: { x: this.player.pos.x, y: this.player.pos.y },
      mapName: this.map.name,
      mapMode: this.map.mode,
      regionName: this.map.regionName,
      regionIndex: this.map.regionIndex,
      isBossMap: this.map.isBossMap,
      bossAlive: Boolean(activeBoss),
      bossName: activeBoss?.name ?? null,
      mapMods: this.map.mapMods,
      mapQuantityBonus: this.map.modSummary.quantityBonus,
      mapCurrencyBonus: this.map.modSummary.currencyBonus,
      mapPackSizeBonus: this.map.modSummary.packSizeBonus,
      runVictory: this.runVictory,
      currentRunSummary: this.currentMapRun ? structuredClone(this.currentMapRun) : null,
      sfxMuted: sfx.muted,
      skills,
      showMinimap: this.showMinimap,
      dockCollapsed: this.dockCollapsed,
      dockControllerFocused: this.dockControllerFocused,
      salvageWarningDismissed: this.salvageWarningDismissed,
      showWaygate: this.showWaygate,
      showStash: this.showStash,
      showWorldMap: this.showWorldMap,
      showMastery: this.showMastery,
      showQuestJournal: this.showQuestJournal,
      showNoticeBoard: this.showNoticeBoard,
      activeInspectable: this.activeInspectable,
      nearInspectable: this.findNearestInspectable(2.8),
      slainBounties: Array.from(this.slainBounties),
      claimedBounties: Array.from(this.claimedBounties),
      questProgress: structuredClone(this.questProgress),
      masteryRanks: { ...this.masteryRanks },
      unspentMasteryPoints: this.getUnspentMasteryPoints(),
      claimedMilestones: Array.from(this.claimedMilestones),
      milestoneBanner: this.milestoneBanner,
      critChance: this.critChance,
      critMultiplier: this.critMultiplier,
      activeNpc: this.activeNpc,
      waygateInitialTab: this.waygateInitialTab,
      currentOverworldZoneId:
        this.map.mode === 'overworld' ? (this.map.overworldZoneId ?? null) : null,
      discoveredOverworldZones: Array.from(this.discoveredOverworldZones),
      discoveredWaypoints: Array.from(this.discoveredWaypoints),
      activeBuffs: this.activeBuffs.map((b) => ({ ...b })),
      nearShrine: (() => {
        const s = this.findNearestUnusedShrine(2.6);
        return s ? { id: s.id, kind: s.kind, name: s.name } : null;
      })(),
      nearObelisk: (() => {
        const o = this.findNearestIdleObelisk(2.8);
        return o
          ? {
              id: o.id,
              name: o.name,
              rarity: o.rarity,
              spawnMult: o.spawnMult,
              modifiers: o.modifiers.map((m) => m.label),
              lootRarityBonus: o.lootRarityBonus,
            }
          : null;
      })(),
      hoveredObelisk: (() => {
        if (this.hoveredObeliskId === null) return null;
        const o = this.obelisks.find((ob) => ob.id === this.hoveredObeliskId && ob.status === 'idle');
        return o
          ? {
              id: o.id,
              name: o.name,
              rarity: o.rarity,
              spawnMult: o.spawnMult,
              modifiers: o.modifiers.map((m) => m.label),
              lootRarityBonus: o.lootRarityBonus,
            }
          : null;
      })(),
      obeliskHoldProgress: Math.max(0, Math.min(1, this.obeliskHoldTimer / 0.65)),
      nearWaypoint: (() => {
        const wp = this.findNearestWaypoint(2.8);
        if (!wp) return null;
        return {
          zoneId: wp.zoneId,
          name: wp.name,
          discovered: this.discoveredWaypoints.has(wp.zoneId),
        };
      })(),
      nearResourceNode: (() => {
        const r = this.findNearestReadyResourceNode(2.8);
        return r ? { id: r.id, kind: r.kind, name: r.name } : null;
      })(),
      activeGather: this.activeGather ? { ...this.activeGather } : null,
      supplies: { ...this.supplies },
      gatheringLevel: this.gatheringLevel,
      rationCooldown: this.rationCooldown,
      tonicTimer: this.tonicTimer,
      regionBanner: this.regionBanner ? { ...this.regionBanner } : null,
      activeObeliskEvent: (() => {
        const active = this.obelisks.find((o) => o.status === 'active');
        if (!active) return null;
        const aliveIds = new Set(this.enemies.filter((e) => e.hp > 0).map((e) => e.id));
        const remainingEnemies = active.enemyIds.filter((id) => aliveIds.has(id)).length;
        return { remainingEnemies, wave: active.wave2Spawned ? 2 : 1 };
      })(),
      nearStation,
      nearNpc: this.findNearestNpc(2.6),
      nearDungeonEntrance: this.findNearestDungeonEntrance(2.6),
      hasOverworldReturnPortal: this.sanctuaryReturnPoint !== null,
      overworldReturnZoneName: this.sanctuaryReturnPoint?.zoneName ?? null,
      nearPortal: this.isNearPortal(),
      portalLabel: portalInfo.label,
      portalAllowsSanctuaryReturn: portalInfo.allowsSanctuaryReturn,
      portalLockReason: portalStatus.reason,
      portalStabilizeRemaining: portalStatus.stabilizeRemaining,
      portalHoldProgress: Math.max(0, Math.min(1, this.portalHoldTimer / 0.65)),
      nearChest: Boolean(this.findNearestUnopenedChest(2.6)),
      nearLootLabel,
      mapIndex: this.map.mapIndex,
      descentDepth: this.map.descentDepth ?? null,
      waystoneTier: this.map.waystoneTier ?? null,
      campaignCleared: this.campaignCleared,
      descentBestDepth: this.descentBestDepth,
      highestWaystoneTier: this.highestWaystoneTier,
      pinnacleClears: this.pinnacleClears,
      waystones: structuredClone(this.waystones),
      bossFragments: { ...this.bossFragments },
      chestsOpened,
      chestsTotal: this.chests.length,
      enemiesRemaining: this.enemies.length,
      enemiesTotal: this.enemiesTotal,
      focusedEnemy: this.getFocusedEnemy(),
      equipped: { ...this.equipped },
      backpack: [...this.backpack],
      stashTabs: this.stashTabs.map((t) => [...t]),
      currencies: { ...this.currencies },
      activeModifiers: { ...this.modifiers },
      craftFeedback: this.craftFeedback ? { ...this.craftFeedback } : null,
      onboarding: cloneOnboarding(this.onboarding),
    };
  }

  private recordOnboardingKill(): void {
    this.onboarding.slainCount += 1;
    if (
      !this.onboarding.steps.slayAndLoot &&
      this.onboarding.slainCount >= 1 &&
      this.onboarding.lootedItem
    ) {
      this.onboarding.steps.slayAndLoot = true;
      this.schedulePersist();
    }
  }

  private recordOnboardingLoot(): void {
    this.onboarding.lootedItem = true;
    if (
      !this.onboarding.steps.slayAndLoot &&
      this.onboarding.slainCount >= 1 &&
      this.onboarding.lootedItem
    ) {
      this.onboarding.steps.slayAndLoot = true;
    }
  }
}

function createFreshOnboarding(): OnboardingProgress {
  return {
    welcomeDismissed: true,
    trackerDismissed: false,
    steps: {
      castSkill: false,
      enterFrontier: false,
      slayAndLoot: false,
      equipGear: false,
      craftOrSalvage: false,
    },
    slainCount: 0,
    lootedItem: false,
  };
}

function createLegacyCompletedOnboarding(): OnboardingProgress {
  return {
    welcomeDismissed: true,
    trackerDismissed: true,
    steps: {
      castSkill: true,
      enterFrontier: true,
      slayAndLoot: true,
      equipGear: true,
      craftOrSalvage: true,
    },
    slainCount: 1,
    lootedItem: true,
  };
}

function normalizeOnboarding(raw: Partial<OnboardingProgress>): OnboardingProgress {
  return {
    welcomeDismissed: Boolean(raw.welcomeDismissed),
    trackerDismissed: Boolean(raw.trackerDismissed),
    steps: {
      castSkill: Boolean(raw.steps?.castSkill),
      enterFrontier: Boolean(raw.steps?.enterFrontier),
      slayAndLoot: Boolean(raw.steps?.slayAndLoot),
      equipGear: Boolean(raw.steps?.equipGear),
      craftOrSalvage: Boolean(raw.steps?.craftOrSalvage),
    },
    slainCount: typeof raw.slainCount === 'number' ? raw.slainCount : 0,
    lootedItem: Boolean(raw.lootedItem),
  };
}

function cloneOnboarding(ob: OnboardingProgress): OnboardingProgress {
  return {
    welcomeDismissed: ob.welcomeDismissed,
    trackerDismissed: ob.trackerDismissed,
    steps: { ...ob.steps },
    slainCount: ob.slainCount,
    lootedItem: ob.lootedItem,
  };
}

function createStarterWaystones(): WaystoneItem[] {
  return [generateWaystone(1, 'common'), generateWaystone(1, 'magic')];
}

function createEmptyFragments(): BossFragmentPouch {
  return {
    emberCrown: 0,
    abyssalCore: 0,
    voidKey: 0,
  };
}

function xpRequiredForLevel(level: number): number {
  return Math.round(100 * Math.pow(1.28, level - 1));
}

function createEmptyEquipment(): Record<EquipSlot, EquipmentItem | null> {
  return {
    helmet: null,
    body: null,
    pants: null,
    gloves: null,
    boots: null,
    leftHand: null,
    rightHand: null,
    ring: null,
    amulet: null,
  };
}

function createStarterCurrencies(): CurrencyPouch {
  return {
    spiritStone: 5,
    rejuvenationStone: 3,
    transmutationStone: 2,
    prayerStone: 2,
  };
}

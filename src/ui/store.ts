import { create } from 'zustand';
import { sfx } from '../audio/sfx';
import { GameEngine } from '../sim/gameEngine';
import type { MenuNavEvents } from '../sim/input/inputManager';
import type {
  ClassId,
  CurrencyId,
  EquipSlot,
  MapRunRecord,
  MasteryId,
  OverworldZoneId,
  QuestId,
  UiSnapshot,
} from '../sim/types';
import {
  clearAppSettingsStorage,
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  saveAppSettings,
  type AppSettings,
} from '../storage/appSettings';
import {
  clearAllAppDataFromDb,
  clearMapRunsFromDb,
  createSaveId,
  deleteRunFromDb,
  loadAllRunsFromDb,
  loadGlobalStashFromDb,
  loadMapRunsFromDb,
  renameRunInDb,
  saveRunToDb,
  type RunSaveData,
} from '../storage/saveDb';

export const gameEngine = new GameEngine();

type MenuNavHandler = (events: MenuNavEvents) => void;
let activeMenuNavHandler: MenuNavHandler | null = null;
let activeWaygateNavHandler: MenuNavHandler | null = null;
let activeStashNavHandler: MenuNavHandler | null = null;
let activeNpcNavHandler: MenuNavHandler | null = null;
let activeWelcomeNavHandler: MenuNavHandler | null = null;
let activeClassSelectNavHandler: MenuNavHandler | null = null;
let activeOptionsMenuNavHandler: MenuNavHandler | null = null;

export function registerInventoryNavHandler(handler: MenuNavHandler | null): void {
  activeMenuNavHandler = handler;
}

export function dispatchInventoryNav(events: MenuNavEvents): void {
  activeMenuNavHandler?.(events);
}

export function registerWaygateNavHandler(handler: MenuNavHandler | null): void {
  activeWaygateNavHandler = handler;
}

export function dispatchWaygateNav(events: MenuNavEvents): void {
  activeWaygateNavHandler?.(events);
}

export function registerStashNavHandler(handler: MenuNavHandler | null): void {
  activeStashNavHandler = handler;
}

export function dispatchStashNav(events: MenuNavEvents): void {
  activeStashNavHandler?.(events);
}

export function registerNpcNavHandler(handler: MenuNavHandler | null): void {
  activeNpcNavHandler = handler;
}

export function dispatchNpcNav(events: MenuNavEvents): void {
  activeNpcNavHandler?.(events);
}

export function registerWelcomeNavHandler(handler: MenuNavHandler | null): void {
  activeWelcomeNavHandler = handler;
}

export function dispatchWelcomeNav(events: MenuNavEvents): void {
  activeWelcomeNavHandler?.(events);
}

export function registerClassSelectNavHandler(handler: MenuNavHandler | null): void {
  activeClassSelectNavHandler = handler;
}

export function dispatchClassSelectNav(events: MenuNavEvents): void {
  activeClassSelectNavHandler?.(events);
}

export function registerOptionsMenuNavHandler(handler: MenuNavHandler | null): void {
  activeOptionsMenuNavHandler = handler;
}

export function dispatchOptionsMenuNav(events: MenuNavEvents): void {
  activeOptionsMenuNavHandler?.(events);
}

export const MIN_CAMERA_ZOOM = 0.6;
export const MAX_CAMERA_ZOOM = 1.8;
export const DEFAULT_CAMERA_ZOOM = 1.0;
const CAMERA_ZOOM_STEP = 0.15;

export interface PerfMetrics {
  fps: number;
  frameMs: number;
  maxMs: number;
}

interface GameStore {
  snapshot: UiSnapshot;
  savedRuns: RunSaveData[];
  mapRuns: MapRunRecord[];
  showMapStats: boolean;
  showControls: boolean;
  showSettings: boolean;
  showOptionsMenu: boolean;
  appSettings: AppSettings;
  tabPaused: boolean;
  confirmDialogOpen: boolean;
  cameraZoom: number;
  perfMetrics: PerfMetrics | null;
  setPerfMetrics: (metrics: PerfMetrics | null) => void;
  setSnapshot: (snapshot: UiSnapshot) => void;
  setSavedRuns: (saves: RunSaveData[]) => void;
  upsertSavedRun: (save: RunSaveData) => void;
  importSavedRuns: (saves: RunSaveData[]) => number;
  setMapRuns: (runs: MapRunRecord[]) => void;
  upsertMapRun: (run: MapRunRecord) => void;
  setShowMapStats: (show: boolean) => void;
  setShowControls: (show: boolean) => void;
  setShowSettings: (show: boolean) => void;
  setShowOptionsMenu: (show: boolean) => void;
  updateAppSettings: (patch: Partial<AppSettings>) => void;
  resetAppSettings: () => void;
  deleteAllAppData: () => Promise<void>;
  setTabPaused: (paused: boolean) => void;
  setConfirmDialogOpen: (open: boolean) => void;
  adjustCameraZoom: (steps: number) => void;
  resetCameraZoom: () => void;
  clearMapRuns: () => void;
  selectClass: (classId: ClassId) => void;
  startGame: (classId?: ClassId, characterName?: string) => void;
  continueSavedRun: (saveId?: string) => void;
  deleteSavedRun: (saveId: string) => void;
  renameSavedRun: (saveId: string, name: string) => void;
  respawn: () => void;
  continueEndless: () => void;
  toggleMute: () => void;
  returnToClassSelect: () => void;
  toggleDockCollapsed: () => void;
  setDockCollapsed: (collapsed: boolean) => void;
  setDockControllerFocused: (focused: boolean) => void;
  equipItem: (itemId: string) => void;
  unequipSlot: (slot: EquipSlot) => void;
  dropItem: (itemId: string) => void;
  salvageItem: (itemId: string) => void;
  craftItem: (currencyId: CurrencyId, itemId: string) => void;
  enterSanctuary: () => void;
  completeAndReturnToSanctuary: () => void;
  openWaygate: (tab?: 'campaign' | 'descent' | 'waystone' | 'pinnacle') => void;
  closeWaygate: () => void;
  openStash: () => void;
  closeStash: () => void;
  toggleWorldMap: () => void;
  closeWorldMap: () => void;
  fastTravelToWaypoint: (zoneId: OverworldZoneId) => void;
  toggleMastery: () => void;
  closeMastery: () => void;
  allocateMastery: (id: MasteryId) => void;
  toggleQuestJournal: () => void;
  closeQuestJournal: () => void;
  acceptQuest: (id: QuestId) => void;
  completeQuest: (id: QuestId) => void;
  useRation: () => void;
  useTonic: () => void;
  closeNoticeBoard: () => void;
  closeInspectable: () => void;
  claimBounty: (bountyId: string) => void;
  depositToStash: (itemId: string, tabIndex: number) => void;
  withdrawFromStash: (tabIndex: number, itemId: string) => void;
  closeNpcDialog: () => void;
  triggerNpcService: () => void;
  launchCampaign: (stage: number) => void;
  launchDescent: (depth: number) => void;
  launchWaystone: (waystoneId: string) => void;
  craftWaystone: (currencyId: CurrencyId, waystoneId: string) => void;
  launchPinnacle: () => void;
  dismissWelcome: (alsoHideTracker?: boolean) => void;
  dismissOnboardingTracker: () => void;
  dismissSalvageWarning: () => void;
}

const initialAppSettings = loadAppSettings();
sfx.muted = !initialAppSettings.soundEnabled;
sfx.masterVolume = initialAppSettings.masterVolume / 100;
gameEngine.setGlobalDropRate(initialAppSettings.globalDropRate);
gameEngine.setCurrencyDropRate(initialAppSettings.currencyDropRate);
gameEngine.setDifficultyMult(initialAppSettings.difficultyMult);

export const useGameStore = create<GameStore>((set, get) => ({
  snapshot: gameEngine.getSnapshot(),
  savedRuns: [],
  mapRuns: [],
  showMapStats: false,
  showControls: false,
  showSettings: false,
  showOptionsMenu: false,
  appSettings: initialAppSettings,
  tabPaused: false,
  confirmDialogOpen: false,
  cameraZoom: DEFAULT_CAMERA_ZOOM,
  perfMetrics: null,
  setPerfMetrics: (perfMetrics) => set({ perfMetrics }),
  setSnapshot: (snapshot) => set({ snapshot }),
  setSavedRuns: (savedRuns) => set({ savedRuns }),
  upsertSavedRun: (save) =>
    set((state) => {
      const filtered = state.savedRuns.filter((r) => r.id !== save.id);
      const next = [save, ...filtered];
      next.sort((a, b) => b.savedAt - a.savedAt);
      return { savedRuns: next };
    }),
  importSavedRuns: (incoming) => {
    const existingIds = new Set(get().savedRuns.map((r) => r.id));
    const prepared = incoming.map((save) => {
      const id = existingIds.has(save.id) ? createSaveId() : save.id;
      existingIds.add(id);
      const record: RunSaveData = { ...save, id };
      void saveRunToDb(record);
      return record;
    });
    set((state) => {
      const next = [...prepared, ...state.savedRuns];
      next.sort((a, b) => b.savedAt - a.savedAt);
      return { savedRuns: next };
    });
    return prepared.length;
  },
  setMapRuns: (mapRuns) => set({ mapRuns }),
  upsertMapRun: (run) =>
    set((state) => {
      const idx = state.mapRuns.findIndex((r) => r.id === run.id);
      if (idx === -1) {
        return { mapRuns: [run, ...state.mapRuns].slice(0, 50) };
      }
      const next = [...state.mapRuns];
      next[idx] = run;
      return { mapRuns: next };
    }),
  setShowMapStats: (showMapStats) => set({ showMapStats }),
  setShowControls: (showControls) => set({ showControls }),
  setShowSettings: (showSettings) => set({ showSettings }),
  setShowOptionsMenu: (showOptionsMenu) => set({ showOptionsMenu }),
  updateAppSettings: (patch) =>
    set((state) => {
      const next: AppSettings = { ...state.appSettings, ...patch };
      saveAppSettings(next);
      sfx.muted = !next.soundEnabled;
      sfx.masterVolume = next.masterVolume / 100;
      gameEngine.setGlobalDropRate(next.globalDropRate);
      gameEngine.setCurrencyDropRate(next.currencyDropRate);
      gameEngine.setDifficultyMult(next.difficultyMult);
      gameEngine.refreshSnapshot();
      return { appSettings: next };
    }),
  resetAppSettings: () => {
    const next: AppSettings = { ...DEFAULT_APP_SETTINGS };
    saveAppSettings(next);
    sfx.muted = !next.soundEnabled;
    sfx.masterVolume = next.masterVolume / 100;
    gameEngine.setGlobalDropRate(next.globalDropRate);
    gameEngine.setCurrencyDropRate(next.currencyDropRate);
    gameEngine.setDifficultyMult(next.difficultyMult);
    gameEngine.refreshSnapshot();
    set({ appSettings: next });
  },
  deleteAllAppData: async () => {
    await clearAllAppDataFromDb();
    clearAppSettingsStorage();
    const nextSettings: AppSettings = { ...DEFAULT_APP_SETTINGS };
    sfx.muted = !nextSettings.soundEnabled;
    sfx.masterVolume = nextSettings.masterVolume / 100;
    gameEngine.setGlobalDropRate(nextSettings.globalDropRate);
    gameEngine.setCurrencyDropRate(nextSettings.currencyDropRate);
    gameEngine.setDifficultyMult(nextSettings.difficultyMult);
    gameEngine.resetAllAccountData();
    set({
      savedRuns: [],
      mapRuns: [],
      appSettings: nextSettings,
      showSettings: false,
      showMapStats: false,
      showControls: false,
      tabPaused: false,
    });
  },
  setTabPaused: (tabPaused) => set({ tabPaused }),
  setConfirmDialogOpen: (confirmDialogOpen) => set({ confirmDialogOpen }),
  adjustCameraZoom: (steps) =>
    set((state) => {
      const next = Math.round((state.cameraZoom + steps * CAMERA_ZOOM_STEP) * 100) / 100;
      const clamped = Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, next));
      return clamped === state.cameraZoom ? state : { cameraZoom: clamped };
    }),
  resetCameraZoom: () => set({ cameraZoom: DEFAULT_CAMERA_ZOOM }),
  clearMapRuns: () => {
    void clearMapRunsFromDb();
    set({ mapRuns: [] });
  },
  selectClass: (classId) => gameEngine.selectClass(classId),
  startGame: (classId, characterName) => gameEngine.startGame(classId, 1, false, characterName),
  continueSavedRun: (saveId) => {
    const runs = get().savedRuns;
    const target = saveId ? runs.find((r) => r.id === saveId) : runs[0];
    if (target) gameEngine.loadFromSave(target);
  },
  deleteSavedRun: (saveId) => {
    void deleteRunFromDb(saveId);
    set((state) => ({
      savedRuns: state.savedRuns.filter((r) => r.id !== saveId),
    }));
  },
  renameSavedRun: (saveId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    void renameRunInDb(saveId, trimmed);
    set((state) => ({
      savedRuns: state.savedRuns.map((r) => (r.id === saveId ? { ...r, name: trimmed } : r)),
    }));
  },
  respawn: () => gameEngine.respawn(),
  continueEndless: () => gameEngine.continueEndless(),
  toggleMute: () => {
    gameEngine.toggleMute();
    const soundEnabled = !sfx.muted;
    set((state) => {
      const next = { ...state.appSettings, soundEnabled };
      saveAppSettings(next);
      return { appSettings: next };
    });
  },
  returnToClassSelect: () => gameEngine.returnToClassSelect(),
  toggleDockCollapsed: () => gameEngine.toggleDockCollapsed(),
  setDockCollapsed: (collapsed) => gameEngine.setDockCollapsed(collapsed),
  setDockControllerFocused: (focused) => gameEngine.setDockControllerFocused(focused),
  equipItem: (itemId) => gameEngine.equipItem(itemId),
  unequipSlot: (slot) => gameEngine.unequipSlot(slot),
  dropItem: (itemId) => gameEngine.dropItem(itemId),
  salvageItem: (itemId) => gameEngine.salvageItem(itemId),
  craftItem: (currencyId, itemId) => gameEngine.craftItem(currencyId, itemId),
  enterSanctuary: () => gameEngine.enterSanctuary(true),
  completeAndReturnToSanctuary: () => gameEngine.completeAndReturnToSanctuary(),
  openWaygate: (tab) => gameEngine.openWaygate(tab),
  closeWaygate: () => gameEngine.closeWaygate(),
  openStash: () => gameEngine.openStash(),
  closeStash: () => gameEngine.closeStash(),
  toggleWorldMap: () => gameEngine.toggleWorldMap(),
  closeWorldMap: () => gameEngine.closeWorldMap(),
  fastTravelToWaypoint: (zoneId) => gameEngine.fastTravelToWaypoint(zoneId),
  toggleMastery: () => gameEngine.toggleMastery(),
  closeMastery: () => gameEngine.closeMastery(),
  allocateMastery: (id) => gameEngine.allocateMastery(id),
  toggleQuestJournal: () => gameEngine.toggleQuestJournal(),
  closeQuestJournal: () => gameEngine.closeQuestJournal(),
  acceptQuest: (id) => gameEngine.acceptQuest(id),
  completeQuest: (id) => gameEngine.completeQuest(id),
  useRation: () => gameEngine.useRation(),
  useTonic: () => gameEngine.useTonic(),
  closeNoticeBoard: () => gameEngine.closeNoticeBoard(),
  closeInspectable: () => gameEngine.closeInspectable(),
  claimBounty: (bountyId) => gameEngine.claimBounty(bountyId),
  depositToStash: (itemId, tabIndex) => gameEngine.depositToStash(itemId, tabIndex),
  withdrawFromStash: (tabIndex, itemId) => gameEngine.withdrawFromStash(tabIndex, itemId),
  closeNpcDialog: () => gameEngine.closeNpcDialog(),
  triggerNpcService: () => gameEngine.triggerNpcService(),
  launchCampaign: (stage) => gameEngine.launchCampaign(stage),
  launchDescent: (depth) => gameEngine.launchDescent(depth),
  launchWaystone: (waystoneId) => gameEngine.launchWaystone(waystoneId),
  craftWaystone: (currencyId, waystoneId) => gameEngine.craftWaystoneItem(currencyId, waystoneId),
  launchPinnacle: () => gameEngine.launchPinnacle(),
  dismissWelcome: (alsoHideTracker = false) => gameEngine.dismissWelcome(alsoHideTracker),
  dismissOnboardingTracker: () => gameEngine.dismissOnboardingTracker(),
  dismissSalvageWarning: () => gameEngine.dismissSalvageWarning(),
}));

gameEngine.subscribe((snapshot) => {
  useGameStore.getState().setSnapshot(snapshot);
});

gameEngine.setOnSaveUpdated((save) => {
  useGameStore.getState().upsertSavedRun(save);
});

gameEngine.setOnMapRunUpdated((run) => {
  useGameStore.getState().upsertMapRun(run);
});

// Hydrate saved runs, global stash & map run history from IndexedDB on startup
void loadGlobalStashFromDb().then((stash) => {
  if (stash) {
    gameEngine.hydrateGlobalStash(stash.tabs);
  }
});

void loadAllRunsFromDb().then((saves) => {
  useGameStore.getState().setSavedRuns(saves);
  if (saves.length > 0) {
    gameEngine.selectClass(saves[0].classId);
  }
});

void loadMapRunsFromDb(50).then((runs) => {
  useGameStore.getState().setMapRuns(runs);
});

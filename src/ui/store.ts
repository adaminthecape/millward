import { create } from 'zustand';
import { GameEngine } from '../sim/gameEngine';
import type { MenuNavEvents } from '../sim/input/inputManager';
import type {
  ClassId,
  CurrencyId,
  EquipSlot,
  MapRunRecord,
  UiSnapshot,
} from '../sim/types';
import {
  clearMapRunsFromDb,
  clearRunFromDb,
  loadGlobalStashFromDb,
  loadMapRunsFromDb,
  loadRunFromDb,
  type RunSaveData,
} from '../storage/saveDb';

export const gameEngine = new GameEngine();

type MenuNavHandler = (events: MenuNavEvents) => void;
let activeMenuNavHandler: MenuNavHandler | null = null;
let activeWaygateNavHandler: MenuNavHandler | null = null;
let activeStashNavHandler: MenuNavHandler | null = null;
let activeNpcNavHandler: MenuNavHandler | null = null;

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

export const MIN_CAMERA_ZOOM = 0.6;
export const MAX_CAMERA_ZOOM = 1.8;
export const DEFAULT_CAMERA_ZOOM = 1.0;
const CAMERA_ZOOM_STEP = 0.15;

interface GameStore {
  snapshot: UiSnapshot;
  savedRun: RunSaveData | null;
  mapRuns: MapRunRecord[];
  showMapStats: boolean;
  confirmDialogOpen: boolean;
  cameraZoom: number;
  setSnapshot: (snapshot: UiSnapshot) => void;
  setSavedRun: (save: RunSaveData | null) => void;
  setMapRuns: (runs: MapRunRecord[]) => void;
  upsertMapRun: (run: MapRunRecord) => void;
  setShowMapStats: (show: boolean) => void;
  setConfirmDialogOpen: (open: boolean) => void;
  adjustCameraZoom: (steps: number) => void;
  resetCameraZoom: () => void;
  clearMapRuns: () => void;
  selectClass: (classId: ClassId) => void;
  startGame: (classId?: ClassId) => void;
  continueSavedRun: () => void;
  deleteSavedRun: () => void;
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
  depositToStash: (itemId: string, tabIndex: number) => void;
  withdrawFromStash: (tabIndex: number, itemId: string) => void;
  closeNpcDialog: () => void;
  triggerNpcService: () => void;
  launchCampaign: (stage: number) => void;
  launchDescent: (depth: number) => void;
  launchWaystone: (waystoneId: string) => void;
  craftWaystone: (currencyId: CurrencyId, waystoneId: string) => void;
  launchPinnacle: () => void;
}

export const useGameStore = create<GameStore>((set, get) => ({
  snapshot: gameEngine.getSnapshot(),
  savedRun: null,
  mapRuns: [],
  showMapStats: false,
  confirmDialogOpen: false,
  cameraZoom: DEFAULT_CAMERA_ZOOM,
  setSnapshot: (snapshot) => set({ snapshot }),
  setSavedRun: (savedRun) => set({ savedRun }),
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
  startGame: (classId) => gameEngine.startGame(classId),
  continueSavedRun: () => {
    const save = get().savedRun;
    if (save) gameEngine.loadFromSave(save);
  },
  deleteSavedRun: () => {
    void clearRunFromDb();
    set({ savedRun: null });
  },
  respawn: () => gameEngine.respawn(),
  continueEndless: () => gameEngine.continueEndless(),
  toggleMute: () => gameEngine.toggleMute(),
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
  depositToStash: (itemId, tabIndex) => gameEngine.depositToStash(itemId, tabIndex),
  withdrawFromStash: (tabIndex, itemId) => gameEngine.withdrawFromStash(tabIndex, itemId),
  closeNpcDialog: () => gameEngine.closeNpcDialog(),
  triggerNpcService: () => gameEngine.triggerNpcService(),
  launchCampaign: (stage) => gameEngine.launchCampaign(stage),
  launchDescent: (depth) => gameEngine.launchDescent(depth),
  launchWaystone: (waystoneId) => gameEngine.launchWaystone(waystoneId),
  craftWaystone: (currencyId, waystoneId) => gameEngine.craftWaystoneItem(currencyId, waystoneId),
  launchPinnacle: () => gameEngine.launchPinnacle(),
}));

gameEngine.subscribe((snapshot) => {
  useGameStore.getState().setSnapshot(snapshot);
});

gameEngine.setOnSaveUpdated((save) => {
  useGameStore.getState().setSavedRun(save);
});

gameEngine.setOnMapRunUpdated((run) => {
  useGameStore.getState().upsertMapRun(run);
});

// Hydrate saved run, global stash & map run history from IndexedDB on startup
void loadGlobalStashFromDb().then((stash) => {
  if (stash) {
    gameEngine.hydrateGlobalStash(stash.tabs);
  }
});

void loadRunFromDb().then((save) => {
  if (save) {
    useGameStore.getState().setSavedRun(save);
    gameEngine.selectClass(save.classId);
  }
});

void loadMapRunsFromDb(50).then((runs) => {
  useGameStore.getState().setMapRuns(runs);
});

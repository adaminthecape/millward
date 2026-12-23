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
  loadMapRunsFromDb,
  loadRunFromDb,
  type RunSaveData,
} from '../storage/saveDb';

export const gameEngine = new GameEngine();

type MenuNavHandler = (events: MenuNavEvents) => void;
let activeMenuNavHandler: MenuNavHandler | null = null;

export function registerInventoryNavHandler(handler: MenuNavHandler | null): void {
  activeMenuNavHandler = handler;
}

export function dispatchInventoryNav(events: MenuNavEvents): void {
  activeMenuNavHandler?.(events);
}

interface GameStore {
  snapshot: UiSnapshot;
  savedRun: RunSaveData | null;
  mapRuns: MapRunRecord[];
  showMapStats: boolean;
  setSnapshot: (snapshot: UiSnapshot) => void;
  setSavedRun: (save: RunSaveData | null) => void;
  setMapRuns: (runs: MapRunRecord[]) => void;
  upsertMapRun: (run: MapRunRecord) => void;
  setShowMapStats: (show: boolean) => void;
  clearMapRuns: () => void;
  selectClass: (classId: ClassId) => void;
  startGame: (classId?: ClassId) => void;
  continueSavedRun: () => void;
  deleteSavedRun: () => void;
  respawn: () => void;
  continueEndless: () => void;
  toggleMute: () => void;
  returnToClassSelect: () => void;
  toggleInventory: () => void;
  equipItem: (itemId: string) => void;
  unequipSlot: (slot: EquipSlot) => void;
  dropItem: (itemId: string) => void;
  salvageItem: (itemId: string) => void;
  craftItem: (currencyId: CurrencyId, itemId: string) => void;
}

export const useGameStore = create<GameStore>((set, get) => ({
  snapshot: gameEngine.getSnapshot(),
  savedRun: null,
  mapRuns: [],
  showMapStats: false,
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
  toggleInventory: () => gameEngine.toggleInventory(),
  equipItem: (itemId) => gameEngine.equipItem(itemId),
  unequipSlot: (slot) => gameEngine.unequipSlot(slot),
  dropItem: (itemId) => gameEngine.dropItem(itemId),
  salvageItem: (itemId) => gameEngine.salvageItem(itemId),
  craftItem: (currencyId, itemId) => gameEngine.craftItem(currencyId, itemId),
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

// Hydrate saved run & map run history from IndexedDB on startup
void loadRunFromDb().then((save) => {
  if (save) {
    useGameStore.getState().setSavedRun(save);
    gameEngine.selectClass(save.classId);
  }
});

void loadMapRunsFromDb(50).then((runs) => {
  useGameStore.getState().setMapRuns(runs);
});

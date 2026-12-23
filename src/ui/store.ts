import { create } from 'zustand';
import { GameEngine } from '../sim/gameEngine';
import type { MenuNavEvents } from '../sim/input/inputManager';
import type { ClassId, CurrencyId, EquipSlot, UiSnapshot } from '../sim/types';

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
  setSnapshot: (snapshot: UiSnapshot) => void;
  selectClass: (classId: ClassId) => void;
  startGame: (classId?: ClassId) => void;
  respawn: () => void;
  continueEndless: () => void;
  toggleMute: () => void;
  returnToClassSelect: () => void;
  toggleInventory: () => void;
  equipItem: (itemId: string) => void;
  unequipSlot: (slot: EquipSlot) => void;
  dropItem: (itemId: string) => void;
  craftItem: (currencyId: CurrencyId, itemId: string) => void;
}

export const useGameStore = create<GameStore>((set) => ({
  snapshot: gameEngine.getSnapshot(),
  setSnapshot: (snapshot) => set({ snapshot }),
  selectClass: (classId) => gameEngine.selectClass(classId),
  startGame: (classId) => gameEngine.startGame(classId),
  respawn: () => gameEngine.respawn(),
  continueEndless: () => gameEngine.continueEndless(),
  toggleMute: () => gameEngine.toggleMute(),
  returnToClassSelect: () => gameEngine.returnToClassSelect(),
  toggleInventory: () => gameEngine.toggleInventory(),
  equipItem: (itemId) => gameEngine.equipItem(itemId),
  unequipSlot: (slot) => gameEngine.unequipSlot(slot),
  dropItem: (itemId) => gameEngine.dropItem(itemId),
  craftItem: (currencyId, itemId) => gameEngine.craftItem(currencyId, itemId),
}));

gameEngine.subscribe((snapshot) => {
  useGameStore.getState().setSnapshot(snapshot);
});

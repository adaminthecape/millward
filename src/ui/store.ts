import { create } from 'zustand';
import { GameEngine } from '../sim/gameEngine';
import type { ClassId, UiSnapshot } from '../sim/types';

export const gameEngine = new GameEngine();

interface GameStore {
  snapshot: UiSnapshot;
  setSnapshot: (snapshot: UiSnapshot) => void;
  selectClass: (classId: ClassId) => void;
  startGame: (classId?: ClassId) => void;
  respawn: () => void;
  returnToClassSelect: () => void;
}

export const useGameStore = create<GameStore>((set) => ({
  snapshot: gameEngine.getSnapshot(),
  setSnapshot: (snapshot) => set({ snapshot }),
  selectClass: (classId) => gameEngine.selectClass(classId),
  startGame: (classId) => gameEngine.startGame(classId),
  respawn: () => gameEngine.respawn(),
  returnToClassSelect: () => gameEngine.returnToClassSelect(),
}));

gameEngine.subscribe((snapshot) => {
  useGameStore.getState().setSnapshot(snapshot);
});

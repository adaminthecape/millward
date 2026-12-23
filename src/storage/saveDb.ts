import type {
  BossFragmentPouch,
  ClassId,
  CurrencyPouch,
  EquipmentItem,
  EquipSlot,
  MapRunRecord,
  OverworldZoneId,
  WaystoneItem,
} from '../sim/types';

export interface RunSaveData {
  version: 1;
  savedAt: number;
  classId: ClassId;
  level: number;
  xp: number;
  mapIndex: number;
  regionName: string;
  mapName: string;
  equipped: Record<EquipSlot, EquipmentItem | null>;
  backpack: EquipmentItem[];
  currencies: CurrencyPouch;
  sfxMuted: boolean;
  /** Phase B macro-progression fields (optional for backward compatibility) */
  campaignCleared?: number;
  descentBestDepth?: number;
  highestWaystoneTier?: number;
  pinnacleClears?: number;
  waystones?: WaystoneItem[];
  bossFragments?: BossFragmentPouch;
  /** Stage 3/C open-world persistence fields */
  currentOverworldZoneId?: OverworldZoneId | null;
  overworldExplored?: Record<string, string>;
  discoveredOverworldZones?: OverworldZoneId[];
}

export interface GlobalStashData {
  version: 1;
  updatedAt: number;
  /** Equipment-only global stash: 3 tabs x up to 24 items each */
  tabs: EquipmentItem[][];
}

const DB_NAME = 'ashen-path-db';
const DB_VERSION = 4;
const SAVES_STORE = 'saves';
const MAP_RUNS_STORE = 'map_runs';
const STASH_STORE = 'stash';
const ACTIVE_KEY = 'active-run';
const GLOBAL_STASH_KEY = 'global-stash';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SAVES_STORE)) {
        db.createObjectStore(SAVES_STORE);
      }
      if (!db.objectStoreNames.contains(MAP_RUNS_STORE)) {
        const runs = db.createObjectStore(MAP_RUNS_STORE, { keyPath: 'id' });
        runs.createIndex('startedAt', 'startedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STASH_STORE)) {
        db.createObjectStore(STASH_STORE);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function saveRunToDb(data: RunSaveData): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SAVES_STORE, 'readwrite');
      tx.objectStore(SAVES_STORE).put(data, ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write save.'));
    });
    db.close();
  } catch {
    // Gracefully ignore storage errors
  }
}

export async function loadRunFromDb(): Promise<RunSaveData | null> {
  try {
    const db = await openDb();
    const data = await new Promise<RunSaveData | null>((resolve, reject) => {
      const tx = db.transaction(SAVES_STORE, 'readonly');
      const req = tx.objectStore(SAVES_STORE).get(ACTIVE_KEY);
      req.onsuccess = () => {
        const val = req.result as RunSaveData | undefined;
        resolve(val && val.version === 1 ? val : null);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to read save.'));
    });
    db.close();
    return data;
  } catch {
    return null;
  }
}

export async function clearRunFromDb(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SAVES_STORE, 'readwrite');
      tx.objectStore(SAVES_STORE).delete(ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear save.'));
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function saveMapRunToDb(record: MapRunRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MAP_RUNS_STORE, 'readwrite');
      tx.objectStore(MAP_RUNS_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save map run.'));
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function loadMapRunsFromDb(limit = 50): Promise<MapRunRecord[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<MapRunRecord[]>((resolve, reject) => {
      const tx = db.transaction(MAP_RUNS_STORE, 'readonly');
      const req = tx.objectStore(MAP_RUNS_STORE).getAll();
      req.onsuccess = () => {
        const all = (req.result as MapRunRecord[]) ?? [];
        all.sort((a, b) => b.startedAt - a.startedAt);
        resolve(all.slice(0, limit));
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to load map runs.'));
    });
    db.close();
    return rows;
  } catch {
    return [];
  }
}

export async function clearMapRunsFromDb(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MAP_RUNS_STORE, 'readwrite');
      tx.objectStore(MAP_RUNS_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear map runs.'));
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function saveGlobalStashToDb(data: GlobalStashData): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STASH_STORE, 'readwrite');
      tx.objectStore(STASH_STORE).put(data, GLOBAL_STASH_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write global stash.'));
    });
    db.close();
  } catch {
    // Gracefully ignore storage errors
  }
}

export async function loadGlobalStashFromDb(): Promise<GlobalStashData | null> {
  try {
    const db = await openDb();
    const data = await new Promise<GlobalStashData | null>((resolve, reject) => {
      const tx = db.transaction(STASH_STORE, 'readonly');
      const req = tx.objectStore(STASH_STORE).get(GLOBAL_STASH_KEY);
      req.onsuccess = () => {
        const val = req.result as GlobalStashData | undefined;
        resolve(val && val.version === 1 && Array.isArray(val.tabs) ? val : null);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to read global stash.'));
    });
    db.close();
    return data;
  } catch {
    return null;
  }
}

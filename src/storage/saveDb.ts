import type {
  BossFragmentPouch,
  ClassId,
  CurrencyPouch,
  EquipmentItem,
  EquipSlot,
  MapRunRecord,
  MasteryRanks,
  OnboardingProgress,
  OverworldZoneId,
  QuestProgressMap,
  SuppliesPouch,
  WaystoneItem,
} from '../sim/types';

export interface RunSaveData {
  id: string;
  name: string;
  version: 1;
  createdAt?: number;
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
  discoveredWaypoints?: OverworldZoneId[];
  /** Phase 4 Mastery perk ranks (optional for backward compatibility) */
  masteryRanks?: MasteryRanks;
  /** Persistent progression milestones claimed on this character */
  claimedMilestones?: string[];
  /** Phase D Handcrafted mini-quest progress */
  questProgress?: QuestProgressMap;
  /** Phase E Skilling-lite supplies & gathering progression */
  supplies?: SuppliesPouch;
  gatheringLevel?: number;
  gatheringXp?: number;
  /** Phase F Town Notice Board bounties */
  slainBounties?: string[];
  claimedBounties?: string[];
  /** New-player onboarding progress (optional for backward compatibility) */
  onboarding?: OnboardingProgress;
  /** Whether the user permanently dismissed the Salvage Mode warning for this character */
  salvageWarningDismissed?: boolean;
}

export interface GlobalStashData {
  version: 1;
  updatedAt: number;
  /** Equipment-only global stash: 3 tabs x up to 24 items each */
  tabs: EquipmentItem[][];
}

const DB_NAME = 'ashen-path-db';
const DB_VERSION = 5;
const LEGACY_SAVES_STORE = 'saves';
const SAVE_SLOTS_STORE = 'save_slots';
const MAP_RUNS_STORE = 'map_runs';
const STASH_STORE = 'stash';
const LEGACY_ACTIVE_KEY = 'active-run';
const GLOBAL_STASH_KEY = 'global-stash';

export function createSaveId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `save-${crypto.randomUUID()}`;
  }
  return `save-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function defaultNameForClass(classId: ClassId): string {
  return classId.charAt(0).toUpperCase() + classId.slice(1);
}

function normalizeSave(raw: Partial<RunSaveData>, fallbackId?: string): RunSaveData | null {
  if (!raw || raw.version !== 1 || !raw.classId) return null;
  const savedAt = typeof raw.savedAt === 'number' ? raw.savedAt : Date.now();
  return {
    ...(raw as RunSaveData),
    id: raw.id && typeof raw.id === 'string' ? raw.id : (fallbackId ?? createSaveId()),
    name:
      raw.name && typeof raw.name === 'string' && raw.name.trim().length > 0
        ? raw.name.trim()
        : defaultNameForClass(raw.classId),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : savedAt,
    savedAt,
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LEGACY_SAVES_STORE)) {
        db.createObjectStore(LEGACY_SAVES_STORE);
      }
      if (!db.objectStoreNames.contains(SAVE_SLOTS_STORE)) {
        const slots = db.createObjectStore(SAVE_SLOTS_STORE, { keyPath: 'id' });
        slots.createIndex('savedAt', 'savedAt', { unique: false });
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
    const normalized = normalizeSave(data);
    if (!normalized) return;
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SAVE_SLOTS_STORE, 'readwrite');
      tx.objectStore(SAVE_SLOTS_STORE).put(normalized);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write save.'));
    });
    db.close();
  } catch {
    // Gracefully ignore storage errors
  }
}

export async function loadAllRunsFromDb(): Promise<RunSaveData[]> {
  try {
    const db = await openDb();
    const stores = db.objectStoreNames.contains(LEGACY_SAVES_STORE)
      ? [SAVE_SLOTS_STORE, LEGACY_SAVES_STORE]
      : [SAVE_SLOTS_STORE];

    const rows = await new Promise<RunSaveData[]>((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite');
      const slotStore = tx.objectStore(SAVE_SLOTS_STORE);
      const allReq = slotStore.getAll();

      let slotSaves: RunSaveData[] = [];
      let legacyMigrated: RunSaveData | null = null;

      allReq.onsuccess = () => {
        const rawList = (allReq.result as Partial<RunSaveData>[]) ?? [];
        slotSaves = rawList
          .map((item) => normalizeSave(item))
          .filter((item): item is RunSaveData => item !== null);

        if (db.objectStoreNames.contains(LEGACY_SAVES_STORE)) {
          const legacyStore = tx.objectStore(LEGACY_SAVES_STORE);
          const legacyReq = legacyStore.get(LEGACY_ACTIVE_KEY);
          legacyReq.onsuccess = () => {
            const legacyRaw = legacyReq.result as Partial<RunSaveData> | undefined;
            if (legacyRaw) {
              const migrated = normalizeSave(legacyRaw, 'legacy-active-run');
              if (migrated && !slotSaves.some((s) => s.id === migrated.id)) {
                slotStore.put(migrated);
                legacyMigrated = migrated;
              }
              legacyStore.delete(LEGACY_ACTIVE_KEY);
            }
          };
        }
      };

      tx.oncomplete = () => {
        const combined = legacyMigrated ? [legacyMigrated, ...slotSaves] : slotSaves;
        combined.sort((a, b) => b.savedAt - a.savedAt);
        resolve(combined);
      };
      tx.onerror = () => reject(tx.error ?? new Error('Failed to read saves.'));
    });

    db.close();
    return rows;
  } catch {
    return [];
  }
}

export async function deleteRunFromDb(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SAVE_SLOTS_STORE, 'readwrite');
      tx.objectStore(SAVE_SLOTS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete save.'));
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function renameRunInDb(id: string, name: string): Promise<RunSaveData | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  try {
    const db = await openDb();
    const updated = await new Promise<RunSaveData | null>((resolve, reject) => {
      const tx = db.transaction(SAVE_SLOTS_STORE, 'readwrite');
      const store = tx.objectStore(SAVE_SLOTS_STORE);
      const req = store.get(id);
      let nextRecord: RunSaveData | null = null;
      req.onsuccess = () => {
        const existing = normalizeSave(req.result as Partial<RunSaveData>);
        if (!existing) return;
        nextRecord = { ...existing, name: trimmed };
        store.put(nextRecord);
      };
      tx.oncomplete = () => resolve(nextRecord);
      tx.onerror = () => reject(tx.error ?? new Error('Failed to rename save.'));
    });
    db.close();
    return updated;
  } catch {
    return null;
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

export async function clearAllAppDataFromDb(): Promise<void> {
  try {
    const db = await openDb();
    const storeNames = [
      LEGACY_SAVES_STORE,
      SAVE_SLOTS_STORE,
      MAP_RUNS_STORE,
      STASH_STORE,
    ].filter((name) => db.objectStoreNames.contains(name));
    if (storeNames.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeNames, 'readwrite');
        for (const name of storeNames) {
          tx.objectStore(name).clear();
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to clear all data.'));
      });
    }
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
      req.onerror = () => reject(tx.error ?? new Error('Failed to read global stash.'));
    });
    db.close();
    return data;
  } catch {
    return null;
  }
}

export interface SaveExportBundle {
  format: 'millward-save-backup';
  version: 1;
  exportedAt: number;
  saves: RunSaveData[];
  globalStash?: GlobalStashData | null;
}

const VALID_CLASSES = new Set<string>(['ranger', 'warrior', 'mage']);

function isValidRunSaveShape(raw: unknown): raw is Partial<RunSaveData> {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.version === 1 &&
    typeof obj.classId === 'string' &&
    VALID_CLASSES.has(obj.classId) &&
    typeof obj.equipped === 'object' &&
    obj.equipped !== null &&
    Array.isArray(obj.backpack) &&
    typeof obj.currencies === 'object' &&
    obj.currencies !== null
  );
}

export function buildSaveExportBundle(
  saves: RunSaveData[],
  globalStash?: GlobalStashData | null,
): SaveExportBundle {
  return {
    format: 'millward-save-backup',
    version: 1,
    exportedAt: Date.now(),
    saves,
    globalStash: globalStash ?? null,
  };
}

export function parseSaveImportJson(
  jsonText: string,
): { saves: RunSaveData[]; globalStash: GlobalStashData | null } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { error: 'Invalid JSON file.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { error: 'File does not contain valid Millward save data.' };
  }

  const obj = parsed as Record<string, unknown>;
  const rawList: unknown[] = Array.isArray(obj.saves)
    ? obj.saves
    : isValidRunSaveShape(obj)
      ? [obj]
      : [];

  const saves: RunSaveData[] = [];
  for (const item of rawList) {
    if (!isValidRunSaveShape(item)) continue;
    const normalized = normalizeSave(item);
    if (normalized) saves.push(normalized);
  }

  if (saves.length === 0) {
    return { error: 'No valid character saves were found in this file.' };
  }

  let globalStash: GlobalStashData | null = null;
  if (
    obj.globalStash &&
    typeof obj.globalStash === 'object' &&
    (obj.globalStash as GlobalStashData).version === 1 &&
    Array.isArray((obj.globalStash as GlobalStashData).tabs)
  ) {
    globalStash = obj.globalStash as GlobalStashData;
  }

  return { saves, globalStash };
}

import type {
  ClassId,
  CurrencyPouch,
  EquipmentItem,
  EquipSlot,
} from '../sim/types';

export interface RunSaveData {
  version: 1;
  savedAt: number;
  classId: ClassId;
  mapIndex: number;
  regionName: string;
  mapName: string;
  equipped: Record<EquipSlot, EquipmentItem | null>;
  backpack: EquipmentItem[];
  currencies: CurrencyPouch;
  sfxMuted: boolean;
}

const DB_NAME = 'ashen-path-db';
const DB_VERSION = 1;
const STORE_NAME = 'saves';
const ACTIVE_KEY = 'active-run';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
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
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(data, ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write save.'));
    });
    db.close();
  } catch {
    // Gracefully ignore storage errors (e.g. private browsing restrictions)
  }
}

export async function loadRunFromDb(): Promise<RunSaveData | null> {
  try {
    const db = await openDb();
    const data = await new Promise<RunSaveData | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_KEY);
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
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear save.'));
    });
    db.close();
  } catch {
    // Ignore
  }
}

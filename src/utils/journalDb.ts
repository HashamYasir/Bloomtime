import {
  type JournalEntry,
  type JournalStorageStatus,
  dedupeAndSortJournalEntries,
  sanitizeJournalEntry,
} from './journalTypes';

const DB_NAME = 'bloomtime.journal.db';
const DB_VERSION = 1;
const STORE_NAME = 'entries';

export interface JournalLoadResult {
  status: JournalStorageStatus;
  entries: JournalEntry[];
  corruptedCount: number;
}

export interface JournalSaveResult {
  ok: boolean;
  status: JournalStorageStatus;
  duplicate: boolean;
  thumbnailDropped: boolean;
}

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbSupported(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined' && window.indexedDB !== null;
  } catch {
    return false;
  }
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name ?? '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

function openJournalDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            store.createIndex('completedAtMs', 'completedAtMs', { unique: false });
          }
        } catch {
          // Schema creation failed gracefully; handled below
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });

  return cachedDbPromise;
}

function runGetAll(db: IDBDatabase): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

function runAdd(db: IDBDatabase, entry: JournalEntry): Promise<'added' | 'duplicate'> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(entry.id);
      getReq.onsuccess = () => {
        if (getReq.result) {
          resolve('duplicate');
          return;
        }
        const putReq = store.add(entry);
        putReq.onsuccess = () => resolve('added');
        putReq.onerror = () => {
          if (putReq.error?.name === 'ConstraintError') {
            resolve('duplicate');
          } else {
            reject(putReq.error);
          }
        };
      };
      getReq.onerror = () => reject(getReq.error);
      tx.onerror = () => reject(tx.error);
    } catch (err) {
      reject(err);
    }
  });
}

function runUpdateThumbnail(
  db: IDBDatabase,
  id: string,
  thumbnailDataUrl: string,
  thumbnailMime: string,
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = sanitizeJournalEntry(getReq.result);
        if (!existing) {
          resolve(false);
          return;
        }
        if (existing.thumbnailDataUrl) {
          resolve(true);
          return;
        }
        const putReq = store.put({ ...existing, thumbnailDataUrl, thumbnailMime });
        putReq.onsuccess = () => resolve(true);
        putReq.onerror = () => reject(putReq.error);
      };
      getReq.onerror = () => reject(getReq.error);
      tx.onerror = () => reject(tx.error);
    } catch (err) {
      reject(err);
    }
  });
}

export async function loadJournalEntries(): Promise<JournalLoadResult> {
  const db = await openJournalDb();
  if (!db) {
    return { status: 'unavailable', entries: [], corruptedCount: 0 };
  }
  try {
    const rawItems = await runGetAll(db);
    let corruptedCount = 0;
    const valid: JournalEntry[] = [];
    for (const item of rawItems) {
      const clean = sanitizeJournalEntry(item);
      if (clean) {
        valid.push(clean);
      } else {
        corruptedCount += 1;
      }
    }
    return {
      status: corruptedCount > 0 ? 'corrupted' : 'ok',
      entries: dedupeAndSortJournalEntries(valid),
      corruptedCount,
    };
  } catch {
    return { status: 'unavailable', entries: [], corruptedCount: 0 };
  }
}

export async function saveJournalEntry(entry: JournalEntry): Promise<JournalSaveResult> {
  const db = await openJournalDb();
  if (!db) {
    return { ok: false, status: 'unavailable', duplicate: false, thumbnailDropped: false };
  }
  try {
    const outcome = await runAdd(db, entry);
    return {
      ok: true,
      status: 'ok',
      duplicate: outcome === 'duplicate',
      thumbnailDropped: false,
    };
  } catch (err) {
    if (isQuotaError(err) && entry.thumbnailDataUrl) {
      try {
        const outcome = await runAdd(db, {
          ...entry,
          thumbnailDataUrl: null,
          thumbnailMime: null,
        });
        return {
          ok: true,
          status: 'quota-exceeded',
          duplicate: outcome === 'duplicate',
          thumbnailDropped: true,
        };
      } catch {
        return { ok: false, status: 'quota-exceeded', duplicate: false, thumbnailDropped: true };
      }
    }
    return {
      ok: false,
      status: isQuotaError(err) ? 'quota-exceeded' : 'unavailable',
      duplicate: false,
      thumbnailDropped: false,
    };
  }
}

export async function attachJournalThumbnail(
  id: string,
  thumbnailDataUrl: string,
  thumbnailMime: string,
): Promise<{ ok: boolean; status: JournalStorageStatus }> {
  const db = await openJournalDb();
  if (!db) return { ok: false, status: 'unavailable' };
  try {
    const ok = await runUpdateThumbnail(db, id, thumbnailDataUrl, thumbnailMime);
    return { ok, status: 'ok' };
  } catch (err) {
    return {
      ok: false,
      status: isQuotaError(err) ? 'quota-exceeded' : 'unavailable',
    };
  }
}

export async function deleteJournalEntry(id: string): Promise<{ ok: boolean; status: JournalStorageStatus }> {
  const db = await openJournalDb();
  if (!db) return { ok: false, status: 'unavailable' };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve({ ok: true, status: 'ok' });
      req.onerror = () => resolve({ ok: false, status: 'unavailable' });
    } catch {
      resolve({ ok: false, status: 'unavailable' });
    }
  });
}

export async function clearJournalEntries(): Promise<{ ok: boolean; status: JournalStorageStatus }> {
  const db = await openJournalDb();
  if (!db) return { ok: false, status: 'unavailable' };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve({ ok: true, status: 'ok' });
      req.onerror = () => resolve({ ok: false, status: 'unavailable' });
    } catch {
      resolve({ ok: false, status: 'unavailable' });
    }
  });
}

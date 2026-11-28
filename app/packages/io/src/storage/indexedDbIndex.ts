import type { NodeId } from '@3da/core';
import type { IndexStoreBackend, ProjectIndexEntry, StorageMeta } from './types';

const PROJECTS_STORE = 'projects';
const META_STORE = 'meta';
const META_KEY = 'storage-meta';
const DB_VERSION = 1;

const DEFAULT_META: StorageMeta = {
  lastOpenedProjectId: null,
  persistRequestedAt: null,
};

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB request failed'));
    };
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => {
      resolve();
    };
    tx.onerror = () => {
      reject(tx.error ?? new Error('IndexedDB transaction failed'));
    };
    tx.onabort = () => {
      reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    };
  });
}

function openIndexDatabase(dbName: string): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(dbName, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE);
      }
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('Unable to open IndexedDB index'));
    };
  });
}

/** Checks whether IndexedDB is available in the current environment. */
export function isIndexedDbSupported(): boolean {
  return typeof indexedDB !== 'undefined';
}

/** Creates an IndexedDB-backed project index and launch metadata store. */
export function createIndexedDbIndexBackend(dbName = '3da-storage-index'): IndexStoreBackend {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const getDb = (): Promise<IDBDatabase> => {
    dbPromise ??= openIndexDatabase(dbName);
    return dbPromise;
  };

  return {
    getProject: async (id: NodeId) => {
      const db = await getDb();
      const tx = db.transaction(PROJECTS_STORE, 'readonly');
      const result = await requestToPromise(
        tx.objectStore(PROJECTS_STORE).get(id) as IDBRequest<ProjectIndexEntry | undefined>,
      );
      await transactionDone(tx);
      return result ?? null;
    },
    putProject: async (entry: ProjectIndexEntry) => {
      const db = await getDb();
      const tx = db.transaction(PROJECTS_STORE, 'readwrite');
      tx.objectStore(PROJECTS_STORE).put(entry);
      await transactionDone(tx);
    },
    deleteProject: async (id: NodeId) => {
      const db = await getDb();
      const tx = db.transaction(PROJECTS_STORE, 'readwrite');
      tx.objectStore(PROJECTS_STORE).delete(id);
      await transactionDone(tx);
    },
    listProjects: async () => {
      const db = await getDb();
      const tx = db.transaction(PROJECTS_STORE, 'readonly');
      const all = await requestToPromise(
        tx.objectStore(PROJECTS_STORE).getAll() as IDBRequest<ProjectIndexEntry[]>,
      );
      await transactionDone(tx);
      return [...all].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    },
    getMeta: async () => {
      const db = await getDb();
      const tx = db.transaction(META_STORE, 'readonly');
      const result = await requestToPromise(
        tx.objectStore(META_STORE).get(META_KEY) as IDBRequest<StorageMeta | undefined>,
      );
      await transactionDone(tx);
      return result ?? DEFAULT_META;
    },
    setMeta: async (meta: StorageMeta) => {
      const db = await getDb();
      const tx = db.transaction(META_STORE, 'readwrite');
      tx.objectStore(META_STORE).put(meta, META_KEY);
      await transactionDone(tx);
    },
  };
}

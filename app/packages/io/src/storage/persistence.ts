import type { StorageEstimate, StoragePersistence } from './types';

export type StorageManagerLike = {
  readonly persist?: (() => Promise<boolean>) | undefined;
  readonly persisted?: (() => Promise<boolean>) | undefined;
  readonly estimate?:
    (() => Promise<{ readonly usage?: number; readonly quota?: number }>) | undefined;
};

export type MemoryStoragePersistence = StoragePersistence & {
  readonly getRequestCount: () => number;
  readonly setPersisted: (value: boolean) => void;
  readonly setEstimate: (estimate: StorageEstimate) => void;
};

export type MemoryStoragePersistenceOptions = {
  readonly initialPersisted?: boolean | undefined;
  readonly grantPersist?: boolean | undefined;
  readonly initialEstimate?: StorageEstimate | undefined;
};

function resolveDefaultManager(): StorageManagerLike | null {
  if (typeof navigator === 'undefined' || !('storage' in navigator)) {
    return null;
  }
  return navigator.storage;
}

/** Wraps navigator.storage persist/persisted/estimate APIs with safe fallbacks. */
export function createBrowserStoragePersistence(
  manager?: StorageManagerLike | null,
): StoragePersistence {
  const resolveManager = (): StorageManagerLike | null =>
    manager === undefined ? resolveDefaultManager() : manager;

  return {
    requestPersist: async () => {
      const target = resolveManager();
      if (!target || typeof target.persist !== 'function') {
        return false;
      }
      try {
        return await target.persist();
      } catch {
        return false;
      }
    },
    persisted: async () => {
      const target = resolveManager();
      if (!target || typeof target.persisted !== 'function') {
        return false;
      }
      try {
        return await target.persisted();
      } catch {
        return false;
      }
    },
    estimate: async () => {
      const target = resolveManager();
      if (!target || typeof target.estimate !== 'function') {
        return { usageBytes: null, quotaBytes: null };
      }
      try {
        const result = await target.estimate();
        return {
          usageBytes: typeof result.usage === 'number' ? result.usage : null,
          quotaBytes: typeof result.quota === 'number' ? result.quota : null,
        };
      } catch {
        return { usageBytes: null, quotaBytes: null };
      }
    },
  };
}

/** In-memory StoragePersistence double for Node and jsdom unit tests. */
export function createMemoryStoragePersistence(
  options?: MemoryStoragePersistenceOptions,
): MemoryStoragePersistence {
  let isPersisted = options?.initialPersisted ?? false;
  const grantPersist = options?.grantPersist ?? true;
  let currentEstimate: StorageEstimate = options?.initialEstimate ?? {
    usageBytes: 0,
    quotaBytes: 50 * 1024 * 1024,
  };
  let requestCount = 0;

  return {
    requestPersist: () => {
      requestCount += 1;
      if (grantPersist) {
        isPersisted = true;
      }
      return Promise.resolve(isPersisted);
    },
    persisted: () => Promise.resolve(isPersisted),
    estimate: () => Promise.resolve(currentEstimate),
    getRequestCount: () => requestCount,
    setPersisted: (value) => {
      isPersisted = value;
    },
    setEstimate: (nextEstimate) => {
      currentEstimate = nextEstimate;
    },
  };
}

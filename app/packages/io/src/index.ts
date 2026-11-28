export {
  DEFAULT_AUTOSAVE_DEBOUNCE_MS,
  MAX_SNAPSHOTS_PER_PROJECT,
  StorageQuotaError,
  isQuotaExceededError,
  type AutosaveController,
  type AutosaveControllerOptions,
  type IndexStoreBackend,
  type LaunchController,
  type LaunchControllerOptions,
  type LaunchResult,
  type LaunchState,
  type LaunchStatus,
  type ProjectIndexEntry,
  type ProjectStorage,
  type ProjectStorageOptions,
  type RawFileBackend,
  type RecoveryCandidate,
  type SnapshotManifest,
  type SnapshotMeta,
  type SnapshotReason,
  type StorageEstimate,
  type StorageFullEvent,
  type StorageMeta,
  type StoragePersistence,
  type StorageWriteOperation,
  type StoredProjectFile,
  type StoredSnapshot,
  type VisibilityTarget,
} from './storage/types';

export {
  createBrowserStoragePersistence,
  createMemoryStoragePersistence,
  type MemoryStoragePersistence,
  type MemoryStoragePersistenceOptions,
  type StorageManagerLike,
} from './storage/persistence';

export {
  createMemoryFileBackend,
  createMemoryIndexBackend,
  type MemoryFileBackend,
  type MemoryFileBackendOptions,
  type MemoryFileOperation,
} from './storage/memoryBackend';

export {
  createOpfsFileBackend,
  isOpfsSupported,
  type OpfsFileBackendOptions,
} from './storage/opfsBackend';

export { createIndexedDbIndexBackend, isIndexedDbSupported } from './storage/indexedDbIndex';

export {
  createDefaultProjectStorage,
  createMemoryProjectStorage,
  createProjectStorage,
  writeTextAtomic,
} from './storage/projectStorage';

export { createAutosaveController } from './storage/autosave';

export { createLaunchController } from './storage/launchController';

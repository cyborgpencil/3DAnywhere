import type { NodeId } from '@3da/core';
import type { IndexStoreBackend, ProjectIndexEntry, RawFileBackend, StorageMeta } from './types';

export type MemoryFileOperation = {
  readonly kind: 'read' | 'write' | 'replace' | 'remove' | 'list';
  readonly path: string;
  readonly targetPath?: string | undefined;
};

export type MemoryFileBackend = RawFileBackend & {
  readonly setQuotaBytes: (quotaBytes: number | null) => void;
  readonly setQuotaExceeded: (exceeded: boolean) => void;
  readonly setNextWriteError: (error: unknown) => void;
  readonly getOperationLog: () => readonly MemoryFileOperation[];
  readonly clearOperationLog: () => void;
  readonly dumpFiles: () => ReadonlyMap<string, string>;
};

export type MemoryFileBackendOptions = {
  readonly quotaBytes?: number | undefined;
};

type MemoryBackendState = {
  readonly files: Map<string, string>;
  readonly opLog: MemoryFileOperation[];
  quotaBytes: number | null;
  forceQuotaExceeded: boolean;
  nextWriteError: unknown;
};

const encoder = new TextEncoder();

function normalizePath(rawPath: string): string {
  return rawPath
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== '.')
    .join('/');
}

function byteLength(content: string): number {
  return encoder.encode(content).byteLength;
}

function totalStoredBytes(files: ReadonlyMap<string, string>): number {
  let total = 0;
  for (const content of files.values()) {
    total += byteLength(content);
  }
  return total;
}

function toWriteError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }
  return new Error(typeof error === 'string' ? error : 'Simulated write error');
}

function writeMemoryEntry(
  state: MemoryBackendState,
  rawPath: string,
  content: string,
): Promise<void> {
  const path = normalizePath(rawPath);
  state.opLog.push({ kind: 'write', path });
  if (state.nextWriteError !== null) {
    const err = state.nextWriteError;
    state.nextWriteError = null;
    return Promise.reject(toWriteError(err));
  }
  if (state.forceQuotaExceeded) {
    return Promise.reject(new DOMException('Storage quota exceeded', 'QuotaExceededError'));
  }
  if (state.quotaBytes !== null) {
    const existingBytes = byteLength(state.files.get(path) ?? '');
    const projected = totalStoredBytes(state.files) - existingBytes + byteLength(content);
    if (projected > state.quotaBytes) {
      return Promise.reject(new DOMException('Storage quota exceeded', 'QuotaExceededError'));
    }
  }
  state.files.set(path, content);
  return Promise.resolve();
}

function listMemoryEntries(state: MemoryBackendState, rawDirPath: string): readonly string[] {
  const dirPath = normalizePath(rawDirPath);
  state.opLog.push({ kind: 'list', path: dirPath });
  const prefix = dirPath.length > 0 ? `${dirPath}/` : '';
  const children = new Set<string>();
  for (const filePath of state.files.keys()) {
    if (!filePath.startsWith(prefix)) {
      continue;
    }
    const rest = filePath.slice(prefix.length);
    const slashIdx = rest.indexOf('/');
    const childName = slashIdx === -1 ? rest : rest.slice(0, slashIdx);
    if (childName.length > 0) {
      children.add(childName);
    }
  }
  return [...children].sort();
}

/** In-memory atomic file backend simulating OPFS semantics and quota failures for tests. */
export function createMemoryFileBackend(options?: MemoryFileBackendOptions): MemoryFileBackend {
  const state: MemoryBackendState = {
    files: new Map<string, string>(),
    opLog: [],
    quotaBytes: options?.quotaBytes ?? null,
    forceQuotaExceeded: false,
    nextWriteError: null,
  };

  return {
    readText: (rawPath) => {
      const path = normalizePath(rawPath);
      state.opLog.push({ kind: 'read', path });
      return Promise.resolve(state.files.get(path) ?? null);
    },
    writeText: (rawPath, content) => writeMemoryEntry(state, rawPath, content),
    replace: (rawTempPath, rawTargetPath) => {
      const tempPath = normalizePath(rawTempPath);
      const targetPath = normalizePath(rawTargetPath);
      state.opLog.push({ kind: 'replace', path: tempPath, targetPath });
      const content = state.files.get(tempPath);
      if (content === undefined) {
        return Promise.reject(new Error(`Temp file not found: ${tempPath}`));
      }
      state.files.set(targetPath, content);
      state.files.delete(tempPath);
      return Promise.resolve();
    },
    remove: (rawPath) => {
      const path = normalizePath(rawPath);
      state.opLog.push({ kind: 'remove', path });
      state.files.delete(path);
      return Promise.resolve();
    },
    list: (rawDirPath) => Promise.resolve(listMemoryEntries(state, rawDirPath)),
    setQuotaBytes: (nextQuotaBytes) => {
      state.quotaBytes = nextQuotaBytes;
    },
    setQuotaExceeded: (exceeded) => {
      state.forceQuotaExceeded = exceeded;
    },
    setNextWriteError: (error) => {
      state.nextWriteError = error;
    },
    getOperationLog: () => [...state.opLog],
    clearOperationLog: () => {
      state.opLog.length = 0;
    },
    dumpFiles: () => new Map(state.files),
  };
}

/** In-memory project index store mirroring the IndexedDB index contract for unit tests. */
export function createMemoryIndexBackend(): IndexStoreBackend {
  const projects = new Map<NodeId, ProjectIndexEntry>();
  let meta: StorageMeta = { lastOpenedProjectId: null, persistRequestedAt: null };

  return {
    getProject: (id) => Promise.resolve(projects.get(id) ?? null),
    putProject: (entry) => {
      projects.set(entry.id, entry);
      return Promise.resolve();
    },
    deleteProject: (id) => {
      projects.delete(id);
      return Promise.resolve();
    },
    listProjects: () => {
      const entries = [...projects.values()].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
      return Promise.resolve(entries);
    },
    getMeta: () => Promise.resolve(meta),
    setMeta: (nextMeta) => {
      meta = nextMeta;
      return Promise.resolve();
    },
  };
}

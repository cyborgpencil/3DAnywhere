import type { HistoryEntry } from '../commands/types';
import { isFeatureEnabled } from '../featureFlags';

/** Default maximum number of document undo entries retained when memory guards are active. */
export const DEFAULT_MAX_UNDO_DEPTH = 200;

/** Default maximum estimated patch memory (8 MiB) retained in the undo stack when memory guards are active. */
export const DEFAULT_MAX_UNDO_BYTES = 8 * 1024 * 1024;

const MAX_ESTIMATE_DEPTH = 16;

export type UndoGuardLimits = {
  readonly maxDepth: number | undefined;
  readonly maxBytes: number | undefined;
};

function estimateArrayBytes(items: readonly unknown[], depth: number): number {
  if (items.length === 0) return 32;
  if (items.length > 64 && typeof items[0] === 'number') {
    return 32 + items.length * 8;
  }
  let total = 32;
  const sampleLimit = Math.min(items.length, 256);
  for (let i = 0; i < sampleLimit; i += 1) {
    total += estimatePatchValueBytes(items[i], depth + 1);
  }
  if (items.length > sampleLimit) {
    total = Math.round((total / sampleLimit) * items.length);
  }
  return total;
}

function estimateObjectBytes(obj: Record<string, unknown>, depth: number): number {
  const keys = Object.keys(obj);
  let total = 32;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (key === undefined) continue;
    total += key.length * 2 + estimatePatchValueBytes(obj[key], depth + 1);
  }
  return total;
}

/** Fast bounded byte-size estimator for Immer patch values without JSON serialization. */
export function estimatePatchValueBytes(value: unknown, depth = 0): number {
  if (value === null || value === undefined) return 4;
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'number') return 8;
  if (kind === 'string') return (value as string).length * 2 + 16;
  if (kind !== 'object') return 8;
  if (depth >= MAX_ESTIMATE_DEPTH) return 32;
  if (value instanceof ArrayBuffer) return value.byteLength + 32;
  if (ArrayBuffer.isView(value)) return value.byteLength + 32;
  if (Array.isArray(value)) return estimateArrayBytes(value, depth);
  return estimateObjectBytes(value as Record<string, unknown>, depth);
}

/** Estimates retained heap bytes for a single document history entry. */
export function estimateHistoryEntryBytes(entry: HistoryEntry): number {
  let bytes = 64 + entry.label.length * 2 + entry.id.length * 2;
  for (const patch of entry.patches) {
    bytes += 48 + patch.path.length * 16 + estimatePatchValueBytes(patch.value);
  }
  for (const patch of entry.inversePatches) {
    bytes += 48 + patch.path.length * 16 + estimatePatchValueBytes(patch.value);
  }
  return bytes;
}

/** Resolves effective undo entry/byte caps, applying P1-F defaults when `memoryFlagGuards` is on. */
export function resolveUndoGuardLimits(
  explicitMaxDepth: number | undefined,
  explicitMaxBytes: number | undefined,
): UndoGuardLimits {
  if (!isFeatureEnabled('memoryFlagGuards')) {
    return {
      maxDepth: explicitMaxDepth,
      maxBytes: explicitMaxBytes,
    };
  }
  return {
    maxDepth: explicitMaxDepth ?? DEFAULT_MAX_UNDO_DEPTH,
    maxBytes: explicitMaxBytes ?? DEFAULT_MAX_UNDO_BYTES,
  };
}

function readCachedEntryBytes(
  entryBytes: WeakMap<HistoryEntry, number>,
  entry: HistoryEntry,
): number {
  const cached = entryBytes.get(entry);
  if (cached !== undefined) return cached;
  const computed = estimateHistoryEntryBytes(entry);
  entryBytes.set(entry, computed);
  return computed;
}

/**
 * Evicts oldest undo entries in place until both entry-count and estimated byte caps hold.
 * Always preserves at least the newest single entry when `maxBytes > 0`.
 */
export function trimUndoStackEntries(
  undoStack: HistoryEntry[],
  entryBytes: WeakMap<HistoryEntry, number>,
  currentBytes: number,
  limits: UndoGuardLimits,
): number {
  let totalBytes = currentBytes;
  if (limits.maxDepth !== undefined && limits.maxDepth >= 0) {
    while (undoStack.length > limits.maxDepth) {
      const removed = undoStack.shift();
      if (removed) totalBytes -= readCachedEntryBytes(entryBytes, removed);
    }
  }
  if (limits.maxBytes !== undefined) {
    if (limits.maxBytes <= 0) {
      undoStack.length = 0;
      return 0;
    }
    while (undoStack.length > 1 && totalBytes > limits.maxBytes) {
      const removed = undoStack.shift();
      if (removed) totalBytes -= readCachedEntryBytes(entryBytes, removed);
    }
  }
  return Math.max(0, totalBytes);
}

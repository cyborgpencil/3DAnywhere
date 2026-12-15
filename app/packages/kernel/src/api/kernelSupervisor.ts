import type { KernelRestartEvent, KernelRestartReason, KernelSupervisorSnapshot } from './types';

export const DEFAULT_HEAP_RECYCLE_THRESHOLD_BYTES = 384 * 1024 * 1024;
export const CRASH_RESTART_WINDOW_MS = 30_000;
export const MAX_CRASH_RESTARTS_IN_WINDOW = 3;

export type KernelSupervisorState = {
  readonly enabled: boolean;
  generation: number;
  restartCount: number;
  recycleCount: number;
  nextEventId: number;
  lastRestart: KernelRestartEvent | null;
  wasmHeapBytes: number | null;
  peakWasmHeapBytes: number | null;
  heapRecycleThresholdBytes: number;
  recyclePending: boolean;
  crashTimestamps: number[];
  snapshotCache: KernelSupervisorSnapshot | null;
};

/** Creates mutable supervisor tracking state for an OCCT worker bridge. */
export function createKernelSupervisorState(
  enabled: boolean,
  heapRecycleThresholdBytes = DEFAULT_HEAP_RECYCLE_THRESHOLD_BYTES,
): KernelSupervisorState {
  return {
    enabled,
    generation: 1,
    restartCount: 0,
    recycleCount: 0,
    nextEventId: 0,
    lastRestart: null,
    wasmHeapBytes: null,
    peakWasmHeapBytes: null,
    heapRecycleThresholdBytes: Math.max(0, heapRecycleThresholdBytes),
    recyclePending: false,
    crashTimestamps: [],
    snapshotCache: null,
  };
}

/** Updates threshold and invalidates cached snapshot. */
export function setSupervisorHeapThreshold(state: KernelSupervisorState, bytes: number): void {
  const next = Math.max(0, bytes);
  if (state.heapRecycleThresholdBytes === next) {
    return;
  }
  state.heapRecycleThresholdBytes = next;
  state.snapshotCache = null;
}

function pruneCrashWindow(timestamps: readonly number[], now: number): number[] {
  const cutoff = now - CRASH_RESTART_WINDOW_MS;
  return timestamps.filter((ts) => ts >= cutoff);
}

/** Returns true when auto-respawn is permitted under the 30s crash circuit breaker. */
export function canAutoRestartCrash(state: KernelSupervisorState, now = Date.now()): boolean {
  if (!state.enabled) {
    return false;
  }
  state.crashTimestamps = pruneCrashWindow(state.crashTimestamps, now);
  return state.crashTimestamps.length < MAX_CRASH_RESTARTS_IN_WINDOW;
}

/** Records a crash/timeout timestamp in the sliding circuit-breaker window. */
export function recordCrashTimestamp(state: KernelSupervisorState, now = Date.now()): void {
  state.crashTimestamps = [...pruneCrashWindow(state.crashTimestamps, now), now];
}

/** Updates latest/peak WASM heap metrics and marks between-job recycle when threshold is reached. */
export function recordWasmHeapSample(
  state: KernelSupervisorState,
  heapBytes: number,
  skipHeapRecycle: boolean,
): void {
  if (!Number.isFinite(heapBytes) || heapBytes < 0) {
    return;
  }
  state.wasmHeapBytes = heapBytes;
  state.peakWasmHeapBytes =
    state.peakWasmHeapBytes === null ? heapBytes : Math.max(state.peakWasmHeapBytes, heapBytes);
  if (
    state.enabled &&
    !skipHeapRecycle &&
    state.heapRecycleThresholdBytes > 0 &&
    heapBytes >= state.heapRecycleThresholdBytes
  ) {
    state.recyclePending = true;
  }
  state.snapshotCache = null;
}

/** Advances generation counters and records a worker restart or heap-recycle event. */
export function recordRestartEvent(
  state: KernelSupervisorState,
  reason: KernelRestartReason,
  detail?: string,
  now = Date.now(),
): KernelRestartEvent {
  const previousWasmHeapBytes = state.wasmHeapBytes;
  state.generation += 1;
  if (reason === 'heap-recycle') {
    state.recycleCount += 1;
  } else {
    state.restartCount += 1;
  }
  state.wasmHeapBytes = null;
  state.recyclePending = false;
  state.nextEventId += 1;
  const event: KernelRestartEvent = {
    id: state.nextEventId,
    reason,
    generation: state.generation,
    previousWasmHeapBytes,
    detail,
    timestamp: now,
  };
  state.lastRestart = event;
  state.snapshotCache = null;
  return event;
}

/** Returns a referentially stable snapshot for React `useSyncExternalStore` consumers. */
export function buildSupervisorSnapshot(state: KernelSupervisorState): KernelSupervisorSnapshot {
  if (state.snapshotCache !== null) {
    return state.snapshotCache;
  }
  state.snapshotCache = {
    enabled: state.enabled,
    generation: state.generation,
    restartCount: state.restartCount,
    recycleCount: state.recycleCount,
    lastRestart: state.lastRestart,
    wasmHeapBytes: state.wasmHeapBytes,
    peakWasmHeapBytes: state.peakWasmHeapBytes,
    heapRecycleThresholdBytes: state.heapRecycleThresholdBytes,
    recyclePending: state.recyclePending,
  };
  return state.snapshotCache;
}

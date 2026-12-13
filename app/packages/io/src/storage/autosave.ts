import type { ProjectDocument, Unsubscribe } from '@3da/core';
import {
  DEFAULT_AUTOSAVE_DEBOUNCE_MS,
  isQuotaExceededError,
  type AutosaveController,
  type AutosaveControllerOptions,
  type SnapshotReason,
  type VisibilityTarget,
} from './types';

type AutosaveState = {
  started: boolean;
  dirty: boolean;
  pendingDoc: ProjectDocument | null;
  baselineDoc: ProjectDocument | null;
  debounceTimer: ReturnType<typeof setTimeout> | null;
  unsubStore: Unsubscribe | null;
  inFlight: Promise<void>;
};

function resolveVisibilityTarget(
  target: VisibilityTarget | null | undefined,
): VisibilityTarget | null {
  if (target !== undefined) {
    return target;
  }
  return typeof document !== 'undefined' ? document : null;
}

function clearAutosaveTimer(state: AutosaveState): void {
  if (state.debounceTimer !== null) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
  }
}

function enqueueSnapshotWrite(
  state: AutosaveState,
  options: AutosaveControllerOptions,
  reason: SnapshotReason,
): Promise<void> {
  clearAutosaveTimer(state);
  if (!state.dirty || !state.pendingDoc) {
    return state.inFlight;
  }
  const targetDoc = state.pendingDoc;
  const initialBaseline = state.baselineDoc ?? targetDoc;
  state.dirty = false;
  state.pendingDoc = null;

  state.inFlight = state.inFlight
    .then(async () => {
      await options.storage.writeSnapshot(targetDoc, reason, initialBaseline);
    })
    .catch((error: unknown) => {
      if (isQuotaExceededError(error)) {
        options.onStorageFull?.({
          projectId: targetDoc.id,
          operation: 'write-snapshot',
          message: error instanceof Error ? error.message : 'Storage is full.',
          cause: error,
        });
      }
      options.onError?.(error);
    });
  return state.inFlight;
}

/** Autosaves debounced snapshots after committed edits and immediately on visibilitychange hidden. */
export function createAutosaveController(options: AutosaveControllerOptions): AutosaveController {
  const debounceMs = options.debounceMs ?? DEFAULT_AUTOSAVE_DEBOUNCE_MS;
  const visibilityTarget = resolveVisibilityTarget(options.visibilityTarget);
  const state: AutosaveState = {
    started: false,
    dirty: false,
    pendingDoc: null,
    baselineDoc: null,
    debounceTimer: null,
    unsubStore: null,
    inFlight: Promise.resolve(),
  };

  const onVisibilityChange = (): void => {
    if (visibilityTarget?.visibilityState === 'hidden' && state.dirty) {
      void enqueueSnapshotWrite(state, options, 'visibility-hidden');
    }
  };

  return {
    start: () => {
      if (state.started) {
        return;
      }
      state.started = true;
      state.unsubStore = options.store.on('change', (event) => {
        if (event.source === 'transient') {
          return;
        }
        if (event.source === 'reset') {
          clearAutosaveTimer(state);
          state.dirty = false;
          state.pendingDoc = null;
          state.baselineDoc = null;
          return;
        }
        if (!state.baselineDoc || state.baselineDoc.id !== event.document.id) {
          state.baselineDoc = event.previousDocument;
        }
        state.pendingDoc = event.document;
        state.dirty = true;
        clearAutosaveTimer(state);
        state.debounceTimer = setTimeout(() => {
          void enqueueSnapshotWrite(state, options, 'autosave');
        }, debounceMs);
      });
      visibilityTarget?.addEventListener('visibilitychange', onVisibilityChange);
    },
    stop: () => {
      if (!state.started) {
        return;
      }
      state.started = false;
      clearAutosaveTimer(state);
      state.unsubStore?.();
      state.unsubStore = null;
      visibilityTarget?.removeEventListener('visibilitychange', onVisibilityChange);
    },
    flushNow: (reason = 'autosave') => enqueueSnapshotWrite(state, options, reason),
    cancelPending: async () => {
      clearAutosaveTimer(state);
      state.dirty = false;
      state.pendingDoc = null;
      state.baselineDoc = null;
      await state.inFlight;
    },
    saveBeforeReload: async () => {
      clearAutosaveTimer(state);
      await state.inFlight;
      state.dirty = false;
      state.pendingDoc = null;
      state.baselineDoc = null;
      await options.storage.saveProject(options.store.getDocument(), 'update-reload');
    },
    isDirty: () => state.dirty,
  };
}

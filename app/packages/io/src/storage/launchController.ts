import type { Unsubscribe } from '@3da/core';
import { createAutosaveController } from './autosave';
import type {
  LaunchController,
  LaunchControllerOptions,
  LaunchState,
  SnapshotReason,
  StorageFullEvent,
} from './types';

type LaunchRuntime = {
  state: LaunchState;
  startPromise: Promise<void> | null;
  migratedFromSchema: number | null;
  readonly listeners: Set<() => void>;
};

function createInitialState(): LaunchState {
  return {
    status: 'idle',
    persisted: null,
    activeProjectId: null,
    recovery: null,
    isResolvingRecovery: false,
    recoveryError: null,
    storageFull: null,
  };
}

function publishState(rt: LaunchRuntime, next: LaunchState): void {
  rt.state = next;
  for (const listener of [...rt.listeners]) {
    listener();
  }
}

async function runLaunchStart(rt: LaunchRuntime, options: LaunchControllerOptions): Promise<void> {
  publishState(rt, { ...rt.state, status: 'loading', recoveryError: null });
  try {
    const result = await options.storage.launch();
    if (result.kind === 'first-launch') {
      publishState(rt, {
        ...rt.state,
        status: 'ready',
        persisted: result.persisted,
        activeProjectId: options.store.getDocument().id,
        recovery: null,
      });
      return;
    }
    const workspace =
      result.kind === 'opened'
        ? await options.storage.readWorkspace(result.project.projectId)
        : null;
    rt.migratedFromSchema = result.migratedFromSchema ?? null;
    options.store.replaceDocument(result.project.document, 'Load stored project');
    if (result.kind === 'opened') {
      options.onProjectOpened?.({
        document: result.project.document,
        workspace,
        ...(rt.migratedFromSchema !== null ? { migratedFromSchema: rt.migratedFromSchema } : {}),
      });
    }
    if (result.kind === 'recovery-needed') {
      publishState(rt, {
        ...rt.state,
        status: 'recovery-needed',
        persisted: result.persisted,
        activeProjectId: result.project.projectId,
        recovery: result.recovery,
      });
      return;
    }
    publishState(rt, {
      ...rt.state,
      status: 'ready',
      persisted: result.persisted,
      activeProjectId: result.project.projectId,
      recovery: null,
    });
  } catch (error) {
    publishState(rt, {
      ...rt.state,
      status: 'error',
      recoveryError: error instanceof Error ? error.message : 'Unable to initialize storage.',
    });
  }
}

async function resolveRecoveryAction(
  rt: LaunchRuntime,
  options: LaunchControllerOptions,
  mode: 'restore' | 'discard',
): Promise<void> {
  const candidate = rt.state.recovery;
  if (!candidate || rt.state.isResolvingRecovery) {
    return;
  }
  publishState(rt, { ...rt.state, isResolvingRecovery: true, recoveryError: null });
  try {
    const doc =
      mode === 'restore'
        ? await options.storage.restoreRecovery(candidate.projectId, candidate.snapshot.meta.id)
        : await options.storage.discardRecovery(candidate.projectId);
    const workspace =
      mode === 'restore'
        ? (candidate.snapshot.workspace ?? (await options.storage.readWorkspace(doc.id)))
        : await options.storage.readWorkspace(doc.id);
    options.store.replaceDocument(
      doc,
      mode === 'restore' ? 'Restore recovery snapshot' : 'Discard recovery snapshot',
    );
    options.onProjectOpened?.({
      document: doc,
      workspace,
      ...(rt.migratedFromSchema !== null ? { migratedFromSchema: rt.migratedFromSchema } : {}),
    });
    publishState(rt, {
      ...rt.state,
      status: 'ready',
      activeProjectId: doc.id,
      recovery: null,
      isResolvingRecovery: false,
      recoveryError: null,
    });
  } catch (error) {
    publishState(rt, {
      ...rt.state,
      isResolvingRecovery: false,
      recoveryError: error instanceof Error ? error.message : 'Could not complete recovery action.',
    });
  }
}

/** Coordinates app launch, persist request, autosave, and Restore / Discard recovery state. */
export function createLaunchController(options: LaunchControllerOptions): LaunchController {
  const rt: LaunchRuntime = {
    state: createInitialState(),
    startPromise: null,
    migratedFromSchema: null,
    listeners: new Set<() => void>(),
  };

  const unsubQuota: Unsubscribe = options.storage.onStorageFull((event: StorageFullEvent) => {
    publishState(rt, { ...rt.state, storageFull: event });
  });

  const autosave = createAutosaveController({
    store: options.store,
    storage: options.storage,
    debounceMs: options.debounceMs,
    visibilityTarget: options.visibilityTarget,
    onStorageFull: (event) => {
      publishState(rt, { ...rt.state, storageFull: event });
    },
  });

  const ensureStarted = (): Promise<void> => {
    rt.startPromise ??= runLaunchStart(rt, options);
    return rt.startPromise;
  };

  return {
    getSnapshot: () => rt.state,
    subscribe: (listener) => {
      rt.listeners.add(listener);
      return () => {
        rt.listeners.delete(listener);
      };
    },
    connect: () => {
      autosave.start();
      void ensureStarted();
    },
    disconnect: () => {
      autosave.stop();
    },
    start: ensureStarted,
    restoreRecovery: () => resolveRecoveryAction(rt, options, 'restore'),
    discardRecovery: () => resolveRecoveryAction(rt, options, 'discard'),
    dismissStorageFull: () => {
      if (rt.state.storageFull !== null) {
        publishState(rt, { ...rt.state, storageFull: null });
      }
    },
    flushAutosave: (reason?: SnapshotReason) => autosave.flushNow(reason),
    cancelPendingAutosave: () => autosave.cancelPending(),
    clearRecoveryForProject: (projectId) => {
      if (rt.state.recovery?.projectId === projectId) {
        publishState(rt, {
          ...rt.state,
          status: 'ready',
          activeProjectId: projectId,
          recovery: null,
          isResolvingRecovery: false,
          recoveryError: null,
        });
      }
    },
    saveBeforeReload: () => autosave.saveBeforeReload(),
    dispose: () => {
      autosave.stop();
      unsubQuota();
    },
  };
}

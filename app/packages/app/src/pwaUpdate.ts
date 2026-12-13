export type UpdateStatus = 'idle' | 'available' | 'applying' | 'dismissed';

export type PwaUpdateState = {
  readonly status: UpdateStatus;
  readonly offlineReady: boolean;
  readonly errorMessage: string | null;
};

export type RegisterSwCallbacks = {
  readonly immediate?: boolean;
  readonly onNeedRefresh?: () => void;
  readonly onNeedReload?: () => void;
  readonly onOfflineReady?: () => void;
  readonly onRegisterError?: (error: unknown) => void;
  readonly onRegisteredSW?: (swUrl: string, registration?: ServiceWorkerRegistration) => void;
};

export type UpdateServiceWorkerFn = (reloadPage?: boolean) => Promise<void>;

export type RegisterSwFn = (options?: RegisterSwCallbacks) => UpdateServiceWorkerFn;

export type SaveBeforeReloadHook = () => Promise<void>;

export type PwaUpdateDeps = {
  readonly registerSW: RegisterSwFn;
  readonly saveBeforeReload: SaveBeforeReloadHook;
  readonly reload: () => void;
};

export type PwaUpdateController = {
  readonly getSnapshot: () => PwaUpdateState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly start: () => void;
  readonly acceptUpdate: () => Promise<void>;
  readonly dismissUpdate: () => void;
};

/** No-op fallback save hook for tests or callers without @3da/io storage; main.tsx wires launch.saveBeforeReload. */
export const defaultSaveBeforeReload: SaveBeforeReloadHook = () => Promise.resolve();

type UpdateRuntime = {
  state: PwaUpdateState;
  started: boolean;
  readyToReload: boolean;
  swControlling: boolean;
  reloaded: boolean;
  updateSw: UpdateServiceWorkerFn | null;
  readonly listeners: Set<() => void>;
};

function publishState(rt: UpdateRuntime, next: PwaUpdateState): void {
  rt.state = next;
  for (const listener of rt.listeners) {
    listener();
  }
}

function reloadOnce(rt: UpdateRuntime, reload: () => void): void {
  if (rt.reloaded) {
    return;
  }
  rt.reloaded = true;
  reload();
}

async function applyUpdate(rt: UpdateRuntime, deps: PwaUpdateDeps): Promise<void> {
  if (rt.state.status !== 'available') {
    return;
  }
  publishState(rt, { ...rt.state, status: 'applying', errorMessage: null });
  try {
    await deps.saveBeforeReload();
  } catch {
    publishState(rt, {
      ...rt.state,
      status: 'available',
      errorMessage: 'Could not save before updating. Try again or dismiss.',
    });
    return;
  }
  rt.readyToReload = true;
  if (rt.swControlling) {
    reloadOnce(rt, deps.reload);
    return;
  }
  try {
    await rt.updateSw?.(true);
  } catch {
    rt.readyToReload = false;
    publishState(rt, {
      ...rt.state,
      status: 'available',
      errorMessage: 'Could not activate update. Try again or dismiss.',
    });
  }
}

const SW_UPDATE_CHECK_MIN_INTERVAL_MS = 30_000;

function attachSwUpdateTriggers(registration: ServiceWorkerRegistration): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  let lastCheckAt = Date.now();
  const checkNow = (): void => {
    const now = Date.now();
    if (now - lastCheckAt < SW_UPDATE_CHECK_MIN_INTERVAL_MS) {
      return;
    }
    lastCheckAt = now;
    void registration.update().catch(() => undefined);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkNow();
    }
  });
  window.addEventListener('online', checkNow);
}

/** Manages PWA update prompts so the app never auto-reloads mid-edit. */
export function createPwaUpdateController(deps: PwaUpdateDeps): PwaUpdateController {
  const rt: UpdateRuntime = {
    state: { status: 'idle', offlineReady: false, errorMessage: null },
    started: false,
    readyToReload: false,
    swControlling: false,
    reloaded: false,
    updateSw: null,
    listeners: new Set<() => void>(),
  };

  const start = (): void => {
    if (rt.started) {
      return;
    }
    rt.started = true;
    rt.updateSw = deps.registerSW({
      immediate: true,
      onNeedRefresh: () => {
        publishState(rt, { ...rt.state, status: 'available', errorMessage: null });
      },
      onNeedReload: () => {
        rt.swControlling = true;
        if (rt.readyToReload) {
          reloadOnce(rt, deps.reload);
          return;
        }
        publishState(rt, { ...rt.state, status: 'available', errorMessage: null });
      },
      onOfflineReady: () => {
        publishState(rt, { ...rt.state, offlineReady: true });
      },
      onRegisteredSW: (_swUrl, registration) => {
        if (registration) {
          attachSwUpdateTriggers(registration);
        }
      },
      onRegisterError: () => {
        // Offline precache registration errors should not block the editor shell.
      },
    });
  };

  return {
    getSnapshot: () => rt.state,
    subscribe: (listener) => {
      rt.listeners.add(listener);
      return () => {
        rt.listeners.delete(listener);
      };
    },
    start,
    acceptUpdate: () => applyUpdate(rt, deps),
    dismissUpdate: () => {
      if (rt.state.status === 'available') {
        publishState(rt, { ...rt.state, status: 'dismissed', errorMessage: null });
      }
    },
  };
}

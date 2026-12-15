import { isFeatureEnabled } from '@3da/core';
import {
  createFakeKernel,
  type Kernel,
  type KernelRestartEvent,
  type KernelSupervisorSnapshot,
  type OcctAppKernel,
} from '@3da/kernel';
import { describeKernelStartError } from './kernelErrorText';
import { loadModelEngine } from './modelEngineLoader';

export type ModelKernelStatus = 'idle' | 'loading' | 'ready' | 'error';

const DEFAULT_THRESHOLD_BYTES = 384 * 1024 * 1024;

export type ModelKernelHandle = {
  readonly kernel: Kernel;
  readonly init: () => Promise<void>;
  readonly getStatus: () => ModelKernelStatus;
  readonly getErrorMessage: () => string | null;
  readonly getLastRestart: () => KernelRestartEvent | null;
  readonly getSupervisorSnapshot: () => KernelSupervisorSnapshot;
  readonly onRestart: (listener: (event: KernelRestartEvent) => void) => () => void;
  readonly simulateCrash?: ((reason?: 'crash' | 'timeout') => Promise<void>) | undefined;
  readonly setHeapRecycleThresholdBytes?: ((bytes: number) => void) | undefined;
  readonly subscribe: (listener: () => void) => () => void;
  readonly dispose: () => void;
};

function emptySupervisorSnapshot(enabled: boolean): KernelSupervisorSnapshot {
  return {
    enabled,
    generation: 1,
    restartCount: 0,
    recycleCount: 0,
    lastRestart: null,
    wasmHeapBytes: null,
    peakWasmHeapBytes: null,
    heapRecycleThresholdBytes: DEFAULT_THRESHOLD_BYTES,
    recyclePending: false,
  };
}

function shouldUseFakeKernel(explicit?: boolean): boolean {
  if (explicit === true) {
    return true;
  }
  if (explicit === false) {
    return false;
  }
  return import.meta.env.VITEST === true || import.meta.env.VITEST === 'true';
}

function wrapOcctKernel(
  started: () => Promise<OcctAppKernel>,
  getOcctRef: () => OcctAppKernel | null,
  onDispose: () => void,
): Kernel {
  return {
    extrude: async (request, opts) => (await started()).extrude(request, opts),
    boolean: async (request, opts) => (await started()).boolean(request, opts),
    rebuild: async (request, opts) => (await started()).rebuild(request, opts),
    tessellate: async (request, opts) => (await started()).tessellate(request, opts),
    tessellateBatch: async (request, opts) => {
      const k = await started();
      if (k.tessellateBatch) return k.tessellateBatch(request, opts);
      const meshes = await Promise.all(
        request.items.map(async (item) => (await k.tessellate(item, opts)).mesh),
      );
      return { meshes };
    },
    importStep: async (request, opts) => (await started()).importStep(request, opts),
    exportStep: async (request, opts) => (await started()).exportStep(request, opts),
    exportMesh: async (request, opts) => (await started()).exportMesh(request, opts),
    measureElement: async (request, opts) => (await started()).measureElement(request, opts),
    cancel: (requestId) => getOcctRef()?.cancel(requestId) ?? false,
    cancelLane: (lane) => getOcctRef()?.cancelLane(lane) ?? 0,
    getLastGoodRebuild: () => getOcctRef()?.getLastGoodRebuild() ?? null,
    dispose: onDispose,
  };
}

const STATIC_DISABLED_SNAPSHOT: KernelSupervisorSnapshot = Object.freeze(
  emptySupervisorSnapshot(false),
);

type LazyOcctState = {
  status: ModelKernelStatus;
  errorMessage: string | null;
  lastRestart: KernelRestartEvent | null;
  thresholdOverride: number | null;
  defaultSnapshot: KernelSupervisorSnapshot;
  initPromise: Promise<void> | null;
  occt: OcctAppKernel | null;
  occtPromise: Promise<OcctAppKernel> | null;
  disposed: boolean;
  readonly restartListeners: Set<(event: KernelRestartEvent) => void>;
};

function loadOcctClient(state: LazyOcctState, notify: () => void): Promise<OcctAppKernel> {
  if (state.disposed) return Promise.reject(new Error('Model kernel already disposed'));
  if (state.occt !== null) return Promise.resolve(state.occt);
  if (state.occtPromise !== null) return state.occtPromise;
  state.occtPromise = loadModelEngine().then(
    (mod) => {
      if (state.disposed) throw new Error('Model kernel already disposed');
      const created = mod.createOcctAppKernel({
        supervisorEnabled: isFeatureEnabled('kernelSupervisor'),
        ...(state.thresholdOverride !== null
          ? { heapRecycleThresholdBytes: state.thresholdOverride }
          : {}),
        onRestart: (event) => {
          if (state.disposed) return;
          state.lastRestart = event;
          state.status = 'ready';
          state.errorMessage = null;
          notify();
          for (const listener of [...state.restartListeners]) {
            listener(event);
          }
        },
      });
      state.occt = created;
      return created;
    },
    (error: unknown) => {
      state.occtPromise = null;
      throw error;
    },
  );
  return state.occtPromise;
}

function createLazyOcctHandle(
  subscribe: (listener: () => void) => () => void,
  notify: () => void,
): ModelKernelHandle {
  const state: LazyOcctState = {
    status: 'idle',
    errorMessage: null,
    lastRestart: null,
    thresholdOverride: null,
    defaultSnapshot: emptySupervisorSnapshot(isFeatureEnabled('kernelSupervisor')),
    initPromise: null,
    occt: null,
    occtPromise: null,
    disposed: false,
    restartListeners: new Set(),
  };

  const init = (): Promise<void> => {
    if (state.initPromise !== null) return state.initPromise;
    state.status = 'loading';
    notify();
    state.initPromise = (async () => {
      try {
        const instance = await loadOcctClient(state, notify);
        await instance.init();
        state.status = 'ready';
        state.errorMessage = null;
      } catch (error) {
        state.status = 'error';
        state.errorMessage = describeKernelStartError(error);
        console.warn('3D engine failed to start', error);
        state.initPromise = null;
      }
      notify();
    })();
    return state.initPromise;
  };

  // The worker starts on first use (owner-approved 2026-12-04): Part-mode entry calls `init`,
  // and any kernel call starts `init` too so the status shows the engine loading.
  const started = (): Promise<OcctAppKernel> => {
    void init();
    return loadOcctClient(state, notify);
  };

  const dispose = (): void => {
    state.disposed = true;
    state.restartListeners.clear();
    state.occt?.dispose();
  };

  return {
    kernel: wrapOcctKernel(started, () => state.occt, dispose),
    init,
    getStatus: () => state.status,
    getErrorMessage: () => state.errorMessage,
    getLastRestart: () => state.lastRestart,
    getSupervisorSnapshot: () => state.occt?.getSupervisorSnapshot() ?? state.defaultSnapshot,
    onRestart: (listener) => {
      state.restartListeners.add(listener);
      return () => {
        state.restartListeners.delete(listener);
      };
    },
    simulateCrash: async (reason = 'crash') => {
      await init();
      state.occt?.simulateCrash(reason);
    },
    setHeapRecycleThresholdBytes: (bytes) => {
      state.thresholdOverride = bytes;
      state.defaultSnapshot = {
        ...state.defaultSnapshot,
        heapRecycleThresholdBytes: Math.max(0, bytes),
      };
      state.occt?.setHeapRecycleThresholdBytes(bytes);
      notify();
    },
    subscribe,
    dispose,
  };
}

/** Creates the production OCCT kernel, or FakeKernel in unit tests and when requested. */
export function createModelKernel(options?: {
  readonly kernel?: Kernel | undefined;
  readonly useFakeKernel?: boolean | undefined;
}): ModelKernelHandle {
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  if (options?.kernel) {
    return {
      kernel: options.kernel,
      init: () => Promise.resolve(),
      getStatus: () => 'ready',
      getErrorMessage: () => null,
      getLastRestart: () => null,
      getSupervisorSnapshot: () => STATIC_DISABLED_SNAPSHOT,
      onRestart: () => () => undefined,
      subscribe,
      dispose: () => {
        options.kernel?.dispose();
      },
    };
  }
  // Production builds never ship FakeKernel: the static PROD check lets the bundler drop it (budget trim).
  if (!import.meta.env.PROD && shouldUseFakeKernel(options?.useFakeKernel)) {
    return {
      kernel: createFakeKernel(),
      init: () => Promise.resolve(),
      getStatus: () => 'ready',
      getErrorMessage: () => null,
      getLastRestart: () => null,
      getSupervisorSnapshot: () => STATIC_DISABLED_SNAPSHOT,
      onRestart: () => () => undefined,
      subscribe,
      dispose: () => undefined,
    };
  }
  return createLazyOcctHandle(subscribe, notify);
}

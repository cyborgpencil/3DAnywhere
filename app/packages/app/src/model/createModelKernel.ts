import { createFakeKernel, type Kernel, type OcctAppKernel } from '@3da/kernel';
import { loadModelEngine } from './modelEngineLoader';

export type ModelKernelStatus = 'idle' | 'loading' | 'ready' | 'error';

export type ModelKernelHandle = {
  readonly kernel: Kernel;
  readonly init: () => Promise<void>;
  readonly getStatus: () => ModelKernelStatus;
  readonly getErrorMessage: () => string | null;
  readonly subscribe: (listener: () => void) => () => void;
  readonly dispose: () => void;
};

function shouldUseFakeKernel(explicit?: boolean): boolean {
  if (explicit === true) {
    return true;
  }
  if (explicit === false) {
    return false;
  }
  return import.meta.env.VITEST === true || import.meta.env.VITEST === 'true';
}

function createLazyOcctHandle(
  subscribe: (listener: () => void) => () => void,
  notify: () => void,
): ModelKernelHandle {
  let status: ModelKernelStatus = 'idle';
  let errorMessage: string | null = null;
  let initPromise: Promise<void> | null = null;
  let occt: OcctAppKernel | null = null;
  let occtPromise: Promise<OcctAppKernel> | null = null;
  let disposed = false;

  const getOcct = (): Promise<OcctAppKernel> => {
    if (disposed) return Promise.reject(new Error('Model kernel already disposed'));
    if (occt !== null) return Promise.resolve(occt);
    if (occtPromise !== null) return occtPromise;
    occtPromise = loadModelEngine().then(
      (mod) => {
        if (disposed) throw new Error('Model kernel already disposed');
        const created = mod.createOcctAppKernel();
        occt = created;
        return created;
      },
      (error: unknown) => {
        occtPromise = null;
        throw error;
      },
    );
    return occtPromise;
  };

  const init = (): Promise<void> => {
    if (initPromise !== null) return initPromise;
    status = 'loading';
    notify();
    initPromise = (async () => {
      try {
        const instance = await getOcct();
        await instance.init();
        status = 'ready';
        errorMessage = null;
      } catch (error) {
        status = 'error';
        errorMessage = error instanceof Error ? error.message : 'Model kernel failed to start.';
        initPromise = null;
      }
      notify();
    })();
    return initPromise;
  };

  const kernel: Kernel = {
    extrude: async (request, opts) => (await getOcct()).extrude(request, opts),
    boolean: async (request, opts) => (await getOcct()).boolean(request, opts),
    rebuild: async (request, opts) => (await getOcct()).rebuild(request, opts),
    tessellate: async (request, opts) => (await getOcct()).tessellate(request, opts),
    importStep: async (request, opts) => (await getOcct()).importStep(request, opts),
    exportStep: async (request, opts) => (await getOcct()).exportStep(request, opts),
    exportMesh: async (request, opts) => (await getOcct()).exportMesh(request, opts),
    cancel: (requestId) => occt?.cancel(requestId) ?? false,
    cancelLane: (lane) => occt?.cancelLane(lane) ?? 0,
    getLastGoodRebuild: () => occt?.getLastGoodRebuild() ?? null,
    dispose: () => {
      disposed = true;
      occt?.dispose();
    },
  };

  // Spawn the kernel worker at launch, as before the kernel client became a lazy chunk:
  // the small client chunk is imported now and the worker starts as soon as it arrives.
  // Deferring the worker until first use is an open owner question (ARCHITECTURE.md §18).
  void getOcct().catch(() => undefined);

  return {
    kernel,
    init,
    getStatus: () => status,
    getErrorMessage: () => errorMessage,
    subscribe,
    dispose: () => {
      disposed = true;
      occt?.dispose();
    },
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
      subscribe,
      dispose: () => undefined,
    };
  }
  return createLazyOcctHandle(subscribe, notify);
}

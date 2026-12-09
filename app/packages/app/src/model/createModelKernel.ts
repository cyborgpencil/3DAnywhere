import { createFakeKernel, type Kernel, type OcctAppKernel } from '@3da/kernel';
import { describeKernelStartError } from './kernelErrorText';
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
        errorMessage = describeKernelStartError(error);
        console.warn('3D engine failed to start', error);
        initPromise = null;
      }
      notify();
    })();
    return initPromise;
  };

  // The worker starts on first use (owner-approved 2026-12-04): Part-mode entry calls `init`,
  // and any kernel call starts `init` too so the status shows the engine loading.
  const started = (): Promise<OcctAppKernel> => {
    void init();
    return getOcct();
  };

  const dispose = (): void => {
    disposed = true;
    occt?.dispose();
  };

  return {
    kernel: wrapOcctKernel(started, () => occt, dispose),
    init,
    getStatus: () => status,
    getErrorMessage: () => errorMessage,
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

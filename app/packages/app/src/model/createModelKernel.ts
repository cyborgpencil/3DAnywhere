import { createFakeKernel, createOcctAppKernel, type Kernel } from '@3da/kernel';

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

/** Creates the production OCCT kernel, or FakeKernel in unit tests and when requested. */
export function createModelKernel(options?: {
  readonly kernel?: Kernel | undefined;
  readonly useFakeKernel?: boolean | undefined;
}): ModelKernelHandle {
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  if (options?.kernel) {
    return {
      kernel: options.kernel,
      init: () => Promise.resolve(),
      getStatus: () => 'ready',
      getErrorMessage: () => null,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      dispose: () => {
        options.kernel?.dispose();
      },
    };
  }
  // Production builds never ship FakeKernel: the static PROD check lets the bundler drop it (DE-21 budget trim).
  if (!import.meta.env.PROD && shouldUseFakeKernel(options?.useFakeKernel)) {
    return {
      kernel: createFakeKernel(),
      init: () => Promise.resolve(),
      getStatus: () => 'ready',
      getErrorMessage: () => null,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      dispose: () => undefined,
    };
  }
  const occt = createOcctAppKernel();
  let status: ModelKernelStatus = 'idle';
  let errorMessage: string | null = null;
  let initPromise: Promise<void> | null = null;
  const init = (): Promise<void> => {
    if (initPromise !== null) {
      return initPromise;
    }
    status = 'loading';
    notify();
    initPromise = (async () => {
      try {
        await occt.init();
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
  return {
    kernel: occt,
    init,
    getStatus: () => status,
    getErrorMessage: () => errorMessage,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      occt.dispose();
    },
  };
}

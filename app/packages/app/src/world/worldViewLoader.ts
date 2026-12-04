import type * as WorldViewFeature from './worldViewFeature';

export type WorldViewModule = typeof WorldViewFeature;

export type WorldViewLoader = {
  readonly load: () => Promise<WorldViewModule>;
  readonly getLoaded: () => WorldViewModule | null;
  readonly subscribe: (listener: () => void) => () => void;
};

export const WORLD_VIEW_IDLE_PRELOAD_DELAY_MS = 2500;
const WORLD_VIEW_IDLE_TIMEOUT_MS = 2000;

export type IdlePreloadHost = {
  readonly requestIdleCallback?:
    ((callback: () => void, options?: { readonly timeout?: number }) => number) | undefined;
  readonly cancelIdleCallback?: ((handle: number) => void) | undefined;
};

/** Caches the dynamic import of the Three.js 3D view chunk and retries on failure. */
export function createWorldViewLoader(importer: () => Promise<WorldViewModule>): WorldViewLoader {
  let pending: Promise<WorldViewModule> | null = null;
  let loaded: WorldViewModule | null = null;
  const listeners = new Set<() => void>();

  const load = (): Promise<WorldViewModule> => {
    if (pending) return pending;
    pending = importer().then(
      (mod) => {
        loaded = mod;
        for (const listener of [...listeners]) {
          listener();
        }
        return mod;
      },
      (error: unknown) => {
        pending = null;
        throw error;
      },
    );
    return pending;
  };

  return {
    load,
    getLoaded: () => loaded,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const defaultLoader = createWorldViewLoader(() => import('./worldViewFeature'));

export const loadWorldView = defaultLoader.load;
export const getLoadedWorldView = defaultLoader.getLoaded;
export const subscribeWorldViewLoaded = defaultLoader.subscribe;

/** Preloads the 3D view chunk once idle (after `delayMs`) with a setTimeout fallback. */
export function scheduleWorldViewPreload(
  preload: () => Promise<unknown> = loadWorldView,
  delayMs = WORLD_VIEW_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  let cancelled = false;
  let idleHandle: number | null = null;

  const runPreload = (): void => {
    if (cancelled) return;
    void preload().catch(() => undefined);
  };

  const timer = globalThis.setTimeout(() => {
    if (cancelled) return;
    if (typeof host.requestIdleCallback === 'function') {
      idleHandle = host.requestIdleCallback(
        () => {
          idleHandle = null;
          runPreload();
        },
        { timeout: WORLD_VIEW_IDLE_TIMEOUT_MS },
      );
    } else {
      runPreload();
    }
  }, delayMs);

  return () => {
    cancelled = true;
    globalThis.clearTimeout(timer);
    if (idleHandle !== null && typeof host.cancelIdleCallback === 'function') {
      host.cancelIdleCallback(idleHandle);
      idleHandle = null;
    }
  };
}

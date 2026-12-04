import type * as LazyPanelsFeature from './lazyPanelsFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type LazyPanelsModule = typeof LazyPanelsFeature;

export type LazyPanelsLoader = {
  readonly load: () => Promise<LazyPanelsModule>;
  readonly getLoaded: () => LazyPanelsModule | null;
};

export const PANELS_IDLE_PRELOAD_DELAY_MS = 1200;

/** Caches the dynamic import of the open-only panels chunk and retries on failure. */
export function createPanelsLoader(importer: () => Promise<LazyPanelsModule>): LazyPanelsLoader {
  let pending: Promise<LazyPanelsModule> | null = null;
  let loaded: LazyPanelsModule | null = null;

  const load = (): Promise<LazyPanelsModule> => {
    if (pending) return pending;
    pending = importer().then(
      (mod) => {
        loaded = mod;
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
  };
}

const defaultLoader = createPanelsLoader(() => import('./lazyPanelsFeature'));

export const loadLazyPanels = defaultLoader.load;
export const getLoadedLazyPanels = defaultLoader.getLoaded;

/** Preloads the lazy panels chunk once idle (after `delayMs`) with a setTimeout fallback. */
export function schedulePanelsPreload(
  preload: () => Promise<unknown> = loadLazyPanels,
  delayMs = PANELS_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

import type * as SplitFeature from './splitFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type SplitFeatureModule = typeof SplitFeature;

export type SplitFeatureLoader = {
  readonly load: () => Promise<SplitFeatureModule>;
  readonly getLoaded: () => SplitFeatureModule | null;
};

export const SPLIT_FEATURE_IDLE_PRELOAD_DELAY_MS = 2200;

/** Caches the dynamic import of the lazy Split feature chunk and retries on failure. */
export function createSplitFeatureLoader(
  importer: () => Promise<SplitFeatureModule>,
): SplitFeatureLoader {
  let pending: Promise<SplitFeatureModule> | null = null;
  let loaded: SplitFeatureModule | null = null;

  const load = (): Promise<SplitFeatureModule> => {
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

  return { load, getLoaded: () => loaded };
}

const defaultLoader = createSplitFeatureLoader(() => import('./splitFeature'));

export const loadSplitFeature = defaultLoader.load;
export const getLoadedSplitFeature = defaultLoader.getLoaded;

/** Preloads the Split feature chunk once idle (after `delayMs`) with a setTimeout fallback. */
export function scheduleSplitFeaturePreload(
  preload: () => Promise<unknown> = loadSplitFeature,
  delayMs = SPLIT_FEATURE_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

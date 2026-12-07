import type * as PatternFeature from './patternFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type PatternFeatureModule = typeof PatternFeature;

export type PatternFeatureLoader = {
  readonly load: () => Promise<PatternFeatureModule>;
  readonly getLoaded: () => PatternFeatureModule | null;
};

export const PATTERN_FEATURE_IDLE_PRELOAD_DELAY_MS = 2300;

/** Caches the dynamic import of the lazy Pattern feature chunk and retries on failure. */
export function createPatternFeatureLoader(
  importer: () => Promise<PatternFeatureModule>,
): PatternFeatureLoader {
  let pending: Promise<PatternFeatureModule> | null = null;
  let loaded: PatternFeatureModule | null = null;

  const load = (): Promise<PatternFeatureModule> => {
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

const defaultLoader = createPatternFeatureLoader(() => import('./patternFeature'));

export const loadPatternFeature = defaultLoader.load;
export const getLoadedPatternFeature = defaultLoader.getLoaded;

/** Preloads the Pattern feature chunk once idle (after `delayMs`) with a setTimeout fallback. */
export function schedulePatternFeaturePreload(
  preload: () => Promise<unknown> = loadPatternFeature,
  delayMs = PATTERN_FEATURE_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

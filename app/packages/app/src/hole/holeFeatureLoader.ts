import type * as HoleFeatureMod from './holeFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type HoleFeatureModule = typeof HoleFeatureMod;

export type HoleFeatureLoader = {
  readonly load: () => Promise<HoleFeatureModule>;
  readonly getLoaded: () => HoleFeatureModule | null;
};

export const HOLE_IDLE_PRELOAD_DELAY_MS = 1800;

/** Caches the dynamic import of the lazy Hole feature chunk and retries on failure. */
export function createHoleFeatureLoader(
  importer: () => Promise<HoleFeatureModule>,
): HoleFeatureLoader {
  let pending: Promise<HoleFeatureModule> | null = null;
  let loaded: HoleFeatureModule | null = null;

  const load = (): Promise<HoleFeatureModule> => {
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

const defaultLoader = createHoleFeatureLoader(() => import('./holeFeature'));

export const loadHoleFeature = defaultLoader.load;
export const getLoadedHoleFeature = defaultLoader.getLoaded;

/** Preloads the lazy Hole chunk once idle (after `delayMs`) with a setTimeout fallback. */
export function scheduleHoleFeaturePreload(
  preload: () => Promise<unknown> = loadHoleFeature,
  delayMs = HOLE_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

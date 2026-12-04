import type * as RevolveFeature from './revolveFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type RevolveFeatureModule = typeof RevolveFeature;

export type RevolveFeatureLoader = {
  readonly load: () => Promise<RevolveFeatureModule>;
  readonly getLoaded: () => RevolveFeatureModule | null;
};

export const REVOLVE_IDLE_PRELOAD_DELAY_MS = 1800;

/** Caches the dynamic import of the lazy Revolve feature chunk and retries after failure. */
export function createRevolveFeatureLoader(
  importer: () => Promise<RevolveFeatureModule>,
): RevolveFeatureLoader {
  let pending: Promise<RevolveFeatureModule> | null = null;
  let loaded: RevolveFeatureModule | null = null;

  const load = (): Promise<RevolveFeatureModule> => {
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

const defaultLoader = createRevolveFeatureLoader(() => import('./revolveFeature'));

export const loadRevolveFeature = defaultLoader.load;
export const getLoadedRevolveFeature = defaultLoader.getLoaded;

/** Preloads the Revolve chunk once idle (after `delayMs`) with a setTimeout fallback. */
export function scheduleRevolveFeaturePreload(
  preload: () => Promise<unknown> = loadRevolveFeature,
  delayMs = REVOLVE_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

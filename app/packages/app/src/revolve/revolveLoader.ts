import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as RevolveFeature from './revolveFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type RevolveFeatureModule = typeof RevolveFeature;
export type RevolveFeatureLoader = LazyFeatureLoader<RevolveFeatureModule>;

export const REVOLVE_IDLE_PRELOAD_DELAY_MS = 1800;

/** Caches the dynamic import of the lazy Revolve feature chunk and retries on failure. */
export const createRevolveFeatureLoader: (
  importer: () => Promise<RevolveFeatureModule>,
) => RevolveFeatureLoader = createLazyFeatureLoader;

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

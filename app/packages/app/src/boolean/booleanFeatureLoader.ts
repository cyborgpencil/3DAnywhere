import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as BooleanFeatureMod from './booleanFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type BooleanFeatureModule = typeof BooleanFeatureMod;
export type BooleanFeatureLoader = LazyFeatureLoader<BooleanFeatureModule>;

export const BOOLEAN_FEATURE_IDLE_PRELOAD_DELAY_MS = 1800;

/** Caches the dynamic import of the lazy Boolean feature chunk and retries on failure. */
export const createBooleanFeatureLoader: (
  importer: () => Promise<BooleanFeatureModule>,
) => BooleanFeatureLoader = createLazyFeatureLoader;

const defaultLoader = createBooleanFeatureLoader(() => import('./booleanFeature'));

export const loadBooleanFeature = defaultLoader.load;
export const getLoadedBooleanFeature = defaultLoader.getLoaded;

/** Preloads the Boolean feature chunk once idle (after `delayMs`) with a setTimeout fallback. */
export function scheduleBooleanFeaturePreload(
  preload: () => Promise<unknown> = loadBooleanFeature,
  delayMs = BOOLEAN_FEATURE_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

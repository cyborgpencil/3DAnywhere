import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as SplitFeature from './splitFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type SplitFeatureModule = typeof SplitFeature;
export type SplitFeatureLoader = LazyFeatureLoader<SplitFeatureModule>;

export const SPLIT_FEATURE_IDLE_PRELOAD_DELAY_MS = 2200;

/** Caches the dynamic import of the lazy Split feature chunk and retries on failure. */
export const createSplitFeatureLoader: (
  importer: () => Promise<SplitFeatureModule>,
) => SplitFeatureLoader = createLazyFeatureLoader;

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

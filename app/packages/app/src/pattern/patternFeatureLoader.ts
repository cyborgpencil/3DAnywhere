import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as PatternFeature from './patternFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type PatternFeatureModule = typeof PatternFeature;
export type PatternFeatureLoader = LazyFeatureLoader<PatternFeatureModule>;

export const PATTERN_FEATURE_IDLE_PRELOAD_DELAY_MS = 2300;

/** Caches the dynamic import of the lazy Pattern feature chunk and retries on failure. */
export const createPatternFeatureLoader: (
  importer: () => Promise<PatternFeatureModule>,
) => PatternFeatureLoader = createLazyFeatureLoader;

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

import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as ModelEngineFeature from './modelEngineFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type ModelEngineModule = typeof ModelEngineFeature;
export type ModelEngineLoader = LazyFeatureLoader<ModelEngineModule>;

export const MODEL_ENGINE_IDLE_PRELOAD_DELAY_MS = 2000;

/** Caches the dynamic import of the OCCT kernel client and profile-builder chunk and retries on failure. */
export const createModelEngineLoader: (
  importer: () => Promise<ModelEngineModule>,
) => ModelEngineLoader = createLazyFeatureLoader;

const defaultLoader = createModelEngineLoader(() => import('./modelEngineFeature'));

export const loadModelEngine = defaultLoader.load;
export const getLoadedModelEngine = defaultLoader.getLoaded;

/** Preloads the model engine chunk once idle (after `delayMs`) with a setTimeout fallback. */
export function scheduleModelEnginePreload(
  preload: () => Promise<unknown> = loadModelEngine,
  delayMs = MODEL_ENGINE_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

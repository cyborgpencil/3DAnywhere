import type * as ModelEngineFeature from './modelEngineFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type ModelEngineModule = typeof ModelEngineFeature;

export type ModelEngineLoader = {
  readonly load: () => Promise<ModelEngineModule>;
  readonly getLoaded: () => ModelEngineModule | null;
};

export const MODEL_ENGINE_IDLE_PRELOAD_DELAY_MS = 2000;

/** Caches the dynamic import of the OCCT kernel client and profile-builder chunk and retries on failure. */
export function createModelEngineLoader(
  importer: () => Promise<ModelEngineModule>,
): ModelEngineLoader {
  let pending: Promise<ModelEngineModule> | null = null;
  let loaded: ModelEngineModule | null = null;

  const load = (): Promise<ModelEngineModule> => {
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

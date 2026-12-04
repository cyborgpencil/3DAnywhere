import type * as MoveFeature from './moveFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type MoveFeatureModule = typeof MoveFeature;

export type MoveFeatureLoader = {
  readonly load: () => Promise<MoveFeatureModule>;
  readonly getLoaded: () => MoveFeatureModule | null;
};

export const MOVE_FEATURE_IDLE_PRELOAD_DELAY_MS = 1500;

/** Caches the dynamic import of the Move execution engine chunk and retries on failure. */
export function createMoveFeatureLoader(
  importer: () => Promise<MoveFeatureModule>,
): MoveFeatureLoader {
  let pending: Promise<MoveFeatureModule> | null = null;
  let loaded: MoveFeatureModule | null = null;

  const load = (): Promise<MoveFeatureModule> => {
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

const defaultLoader = createMoveFeatureLoader(() => import('./moveFeature'));

export const loadMoveFeature = defaultLoader.load;
export const getLoadedMoveFeature = defaultLoader.getLoaded;

/** Preloads the Move execution chunk once idle (after `delayMs`) with a setTimeout fallback. */
export function scheduleMoveFeaturePreload(
  preload: () => Promise<unknown> = loadMoveFeature,
  delayMs = MOVE_FEATURE_IDLE_PRELOAD_DELAY_MS,
  host: IdlePreloadHost = globalThis,
): () => void {
  return scheduleWorldViewPreload(preload, delayMs, host);
}

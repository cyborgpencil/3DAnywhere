import {
  createLazyFeatureLoader,
  type LazyFeatureLoader,
} from '../featureHost/createLazyFeatureLoader';
import type * as MoveFeature from './moveFeature';
import { scheduleWorldViewPreload, type IdlePreloadHost } from '../world/worldViewLoader';

export type MoveFeatureModule = typeof MoveFeature;
export type MoveFeatureLoader = LazyFeatureLoader<MoveFeatureModule>;

export const MOVE_FEATURE_IDLE_PRELOAD_DELAY_MS = 1500;

/** Caches the dynamic import of the Move execution engine chunk and retries on failure. */
export const createMoveFeatureLoader: (
  importer: () => Promise<MoveFeatureModule>,
) => MoveFeatureLoader = createLazyFeatureLoader;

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

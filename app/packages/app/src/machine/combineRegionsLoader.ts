import { createLazyFeatureLoader, type LazyFeatureLoader } from './artworkSessionHelpers';
import type * as CombineRegionsFeature from './combineRegionsFeature';

export type CombineRegionsFeatureModule = typeof CombineRegionsFeature;

export type CombineRegionsFeatureLoader = LazyFeatureLoader<CombineRegionsFeatureModule>;

/** Caches the dynamic import of the lazy Combine regions feature chunk. */
export function createCombineRegionsFeatureLoader(
  importer: () => Promise<CombineRegionsFeatureModule>,
): CombineRegionsFeatureLoader {
  return createLazyFeatureLoader(importer);
}

const defaultLoader = createCombineRegionsFeatureLoader(() => import('./combineRegionsFeature'));

export const loadCombineRegionsFeature = defaultLoader.load;
export const getLoadedCombineRegionsFeature = defaultLoader.getLoaded;

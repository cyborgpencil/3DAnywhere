import { createLazyFeatureLoader, type LazyFeatureLoader } from './artworkSessionHelpers';
import type * as OffsetFeature from './offsetFeature';

export type OffsetFeatureModule = typeof OffsetFeature;

export type OffsetFeatureLoader = LazyFeatureLoader<OffsetFeatureModule>;

/** Caches the dynamic import of the lazy Offset feature chunk. */
export function createOffsetFeatureLoader(
  importer: () => Promise<OffsetFeatureModule>,
): OffsetFeatureLoader {
  return createLazyFeatureLoader(importer);
}

const defaultLoader = createOffsetFeatureLoader(() => import('./offsetFeature'));

export const loadOffsetFeature = defaultLoader.load;
export const getLoadedOffsetFeature = defaultLoader.getLoaded;

import { createLazyFeatureLoader, type LazyFeatureLoader } from './artworkSessionHelpers';
import type * as HatchFeature from './hatchFeature';

export type HatchFeatureModule = typeof HatchFeature;

export type HatchFeatureLoader = LazyFeatureLoader<HatchFeatureModule>;

/** Caches the dynamic import of the lazy Hatch fill feature chunk. */
export function createHatchFeatureLoader(
  importer: () => Promise<HatchFeatureModule>,
): HatchFeatureLoader {
  return createLazyFeatureLoader(importer);
}

const defaultLoader = createHatchFeatureLoader(() => import('./hatchFeature'));

export const loadHatchFeature = defaultLoader.load;
export const getLoadedHatchFeature = defaultLoader.getLoaded;

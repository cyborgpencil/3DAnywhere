import { createLazyFeatureLoader, type LazyFeatureLoader } from './artworkSessionHelpers';
import type * as StrokeOutlineFeature from './strokeOutlineFeature';

export type StrokeOutlineFeatureModule = typeof StrokeOutlineFeature;

export type StrokeOutlineFeatureLoader = LazyFeatureLoader<StrokeOutlineFeatureModule>;

/** Caches the dynamic import of the lazy Stroke to outline feature chunk. */
export function createStrokeOutlineFeatureLoader(
  importer: () => Promise<StrokeOutlineFeatureModule>,
): StrokeOutlineFeatureLoader {
  return createLazyFeatureLoader(importer);
}

const defaultLoader = createStrokeOutlineFeatureLoader(() => import('./strokeOutlineFeature'));

export const loadStrokeOutlineFeature = defaultLoader.load;
export const getLoadedStrokeOutlineFeature = defaultLoader.getLoaded;

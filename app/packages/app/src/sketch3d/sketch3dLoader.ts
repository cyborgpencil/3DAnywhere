import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as Sketch3DFeature from '../../../features/sketch-3d/src/index';

export type Sketch3DFeatureModule = typeof Sketch3DFeature;

const loader = createLazyFeatureLoader<Sketch3DFeatureModule>(
  () => import('../../../features/sketch-3d/src/index'),
);

/** Lazily loads and caches the `features/sketch-3d` module, retrying on failure. */
export const loadSketch3D = loader.load;

/** Synchronously returns the cached `features/sketch-3d` module, or `null` if not yet loaded. */
export const getLoadedSketch3D = loader.getLoaded;

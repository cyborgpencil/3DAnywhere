import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as AlignFeature from '../../../features/alignment-tools/src/index';

export type AlignFeatureModule = typeof AlignFeature;

const loader = createLazyFeatureLoader<AlignFeatureModule>(
  () => import('../../../features/alignment-tools/src/index'),
);

/** Lazily loads and caches the Alignment Tools feature chunk (zero initial-load impact). */
export const loadAlignFeature = loader.load;
export const getLoadedAlignFeature = loader.getLoaded;

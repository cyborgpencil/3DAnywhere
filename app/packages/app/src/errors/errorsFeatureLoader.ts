import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as ErrorsFeatureNs from '../../../features/errors/src/index';

export type ErrorsFeatureModule = typeof ErrorsFeatureNs;

const loader = createLazyFeatureLoader<ErrorsFeatureModule>(
  () => import('../../../features/errors/src/index'),
);

/** Lazily loads the error/diagnostics UI module only when an error banner or Diagnostics opens. */
export const loadErrorsFeature = loader.load;
export const getLoadedErrorsFeature = loader.getLoaded;

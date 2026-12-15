import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as ConstructFeature from './constructFeature';

export type ConstructFeatureModule = typeof ConstructFeature;

const loader = createLazyFeatureLoader<ConstructFeatureModule>(() => import('./constructFeature'));

/** Synchronously returns the construct dialogs chunk once loaded, or null. */
export const getLoadedConstructFeature = loader.getLoaded;

/** Lazy-loads the AddPlane / AddAxis / AddPoint dialogs chunk on demand. */
export const loadConstructFeature = loader.load;

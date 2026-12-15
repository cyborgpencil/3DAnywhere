import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as SolidToolsFeature from './solidToolsFeature';

export type SolidToolsFeatureModule = typeof SolidToolsFeature;

const loader = createLazyFeatureLoader<SolidToolsFeatureModule>(
  () => import('./solidToolsFeature'),
);

/** Synchronously returns the solid-tools dialogs chunk once loaded, or null. */
export const getLoadedSolidToolsFeature = loader.getLoaded;

/** Lazy-loads Shell / Draft / Sweep / Loft / CircPattern / MirrorBody / DirectEdit panels. */
export const loadSolidToolsFeature = loader.load;

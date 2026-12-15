import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as ProjectScreenFeatureNs from '../../../features/project-screen/src/index';

export type ProjectScreenFeatureModule = typeof ProjectScreenFeatureNs;

const loader = createLazyFeatureLoader<ProjectScreenFeatureModule>(
  () => import('../../../features/project-screen/src/index'),
);

/** Lazily loads the Project Screen chunk (screen, dialog, thumbnail capture) on first use. */
export const loadProjectScreenFeature = loader.load;
export const getLoadedProjectScreenFeature = loader.getLoaded;

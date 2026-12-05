import { createLazyFeatureLoader, type LazyFeatureLoader } from './artworkSessionHelpers';
import type * as ProjectFeature from './projectFeature';

export type ProjectFeatureModule = typeof ProjectFeature;

export type ProjectFeatureLoader = LazyFeatureLoader<ProjectFeatureModule>;

/** Caches the dynamic import of the lazy Project feature chunk. */
export function createProjectFeatureLoader(
  importer: () => Promise<ProjectFeatureModule>,
): ProjectFeatureLoader {
  return createLazyFeatureLoader(importer);
}

const defaultLoader = createProjectFeatureLoader(() => import('./projectFeature'));

export const loadProjectFeature = defaultLoader.load;
export const getLoadedProjectFeature = defaultLoader.getLoaded;

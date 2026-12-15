import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as MeshModeFeature from './meshModeFeature';

export type MeshModeFeatureModule = typeof MeshModeFeature;

const loader = createLazyFeatureLoader<MeshModeFeatureModule>(() => import('./meshModeFeature'));

export const getLoadedMeshModeFeature = loader.getLoaded;

/** Lazily loads the Mesh Mode UI & worker-job chunk on first Mesh Mode entry. */
export const loadMeshModeFeature = loader.load;

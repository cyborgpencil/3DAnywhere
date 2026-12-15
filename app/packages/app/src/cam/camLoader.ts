import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as CamFeature from './camFeature';

export type CamFeatureModule = typeof CamFeature;

const loader = createLazyFeatureLoader<CamFeatureModule>(() => import('./camFeature'));

/** Synchronously returns the loaded CAM feature chunk, or null before lazy load completes. */
export const getLoadedCamFeature = loader.getLoaded;

/** Lazy-loads the CAM Mode engine, worker launcher, and React panels. */
export const loadCamFeature = loader.load;

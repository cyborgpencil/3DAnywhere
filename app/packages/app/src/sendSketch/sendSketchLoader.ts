import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as SendSketchFeature from './sendSketchFeature';

export type SendSketchFeatureModule = typeof SendSketchFeature;

const loader = createLazyFeatureLoader<SendSketchFeatureModule>(
  () => import('./sendSketchFeature'),
);

/** Lazily loads the Send Sketch modal and planner chunk once. */
export const loadSendSketchFeature = loader.load;

/** Returns the cached Send Sketch chunk when already loaded, otherwise `null`. */
export const getLoadedSendSketchFeature = loader.getLoaded;

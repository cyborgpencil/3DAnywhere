import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as MeasureModeFeature from './measureModeFeature';

export type MeasureModeFeatureModule = typeof MeasureModeFeature;

const loader = createLazyFeatureLoader(() => import('./measureModeFeature'));

export const loadMeasureModeFeature = loader.load;
export const getLoadedMeasureModeFeature = loader.getLoaded;

import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as BlueprintsFeature from './blueprintsFeature';

export type BlueprintsFeatureModule = typeof BlueprintsFeature;

const loader = createLazyFeatureLoader(() => import('./blueprintsFeature'));

export const loadBlueprintsFeature = loader.load;
export const getLoadedBlueprintsFeature = loader.getLoaded;

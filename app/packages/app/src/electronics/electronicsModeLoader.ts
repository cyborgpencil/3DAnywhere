import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as ElectronicsModeFeature from './electronicsModeFeature';

export type ElectronicsModeFeatureModule = typeof ElectronicsModeFeature;

const loader = createLazyFeatureLoader(() => import('./electronicsModeFeature'));

export const loadElectronicsModeFeature = loader.load;
export const getLoadedElectronicsModeFeature = loader.getLoaded;

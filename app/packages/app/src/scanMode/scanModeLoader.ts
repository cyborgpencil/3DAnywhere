import { createLazyFeatureLoader } from '../machine/artworkSessionHelpers';
import type * as ScanModeFeature from './scanModeFeature';

export type ScanModeFeatureModule = typeof ScanModeFeature;

const defaultLoader = createLazyFeatureLoader(() => import('./scanModeFeature'));

export const loadScanModeFeature = defaultLoader.load;
export const getLoadedScanModeFeature = defaultLoader.getLoaded;

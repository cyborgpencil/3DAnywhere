import { createLazyFeatureLoader } from '../machine/artworkSessionHelpers';
import type * as MotionModeFeature from './motionModeFeature';

export type MotionModeFeatureModule = typeof MotionModeFeature;

const defaultLoader = createLazyFeatureLoader(() => import('./motionModeFeature'));

export const loadMotionModeFeature = defaultLoader.load;
export const getLoadedMotionModeFeature = defaultLoader.getLoaded;

import { createLazyFeatureLoader } from '../machine/artworkSessionHelpers';
import type * as SvgModeFeature from './svgModeFeature';

export type SvgModeFeatureModule = typeof SvgModeFeature;

const defaultLoader = createLazyFeatureLoader(() => import('./svgModeFeature'));

export const loadSvgModeFeature = defaultLoader.load;
export const getLoadedSvgModeFeature = defaultLoader.getLoaded;

import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as RenderModeFeature from './renderModeFeature';

export type RenderModeFeatureModule = typeof RenderModeFeature;

const loader = createLazyFeatureLoader(() => import('./renderModeFeature'));

export const loadRenderModeFeature = loader.load;
export const getLoadedRenderModeFeature = loader.getLoaded;

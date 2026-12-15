import { lazy, type ComponentType } from 'react';
import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as TextEmbossFeature from './textEmbossFeature';
import type { TextEmbossPanelProps } from './TextEmbossPanel';

export type TextEmbossFeatureModule = typeof TextEmbossFeature;

const loader = createLazyFeatureLoader<TextEmbossFeatureModule>(
  () => import('./textEmbossFeature'),
);

/** Dynamically imports and caches the lazy 3D Text / Emboss module (retrying on failure). */
export const loadTextEmbossFeature = loader.load;
export const getLoadedTextEmbossFeature = loader.getLoaded;

export const LazyTextEmbossPanel: ComponentType<TextEmbossPanelProps> = lazy(async () => ({
  default: (await loadTextEmbossFeature()).TextEmbossPanel,
}));

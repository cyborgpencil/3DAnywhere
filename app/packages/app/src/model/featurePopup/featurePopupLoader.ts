import { createElement, lazy, Suspense, useState, type ReactElement } from 'react';
import type { FeatureActionPopupProps } from '@3da/ui';
import { createLazyFeatureLoader } from '../../featureHost/createLazyFeatureLoader';
import type * as FeaturePopupChunkNS from './featurePopupChunk';

export type FeaturePopupChunkModule = typeof FeaturePopupChunkNS;

const loader = createLazyFeatureLoader<FeaturePopupChunkModule>(
  () => import('./featurePopupChunk'),
);

/** Lazily loads the feature popup component and feature delete/rename helpers off the initial entry bundle. */
export const loadFeaturePopupChunk = loader.load;
export const getLoadedFeaturePopupChunk = loader.getLoaded;

const LazyPopupComponent = lazy(async () => {
  const mod = await loadFeaturePopupChunk();
  return { default: mod.FeatureActionPopup };
});

/** Suspense-wrapped lazy portal for FeatureActionPopup. */
export function LazyFeatureActionPopup(props: FeatureActionPopupProps): ReactElement | null {
  const [eagerMod] = useState<FeaturePopupChunkModule | null>(() => getLoadedFeaturePopupChunk());
  if (!props.target || !props.anchorRect) {
    return null;
  }
  if (eagerMod !== null) {
    return createElement(eagerMod.FeatureActionPopup, props);
  }
  return createElement(Suspense, { fallback: null }, createElement(LazyPopupComponent, props));
}

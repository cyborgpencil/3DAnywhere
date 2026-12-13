import { createElement, lazy, Suspense, useState, type ReactElement } from 'react';
import type { FeatureActionPopupProps } from '@3da/ui';
import type * as FeaturePopupChunkNS from './featurePopupChunk';

export type FeaturePopupChunkModule = typeof FeaturePopupChunkNS;

let cached: FeaturePopupChunkModule | null = null;
let pending: Promise<FeaturePopupChunkModule> | null = null;

/** Lazily loads the feature popup component and feature delete/rename helpers off the initial entry bundle. */
export function loadFeaturePopupChunk(): Promise<FeaturePopupChunkModule> {
  if (cached !== null) {
    return Promise.resolve(cached);
  }
  pending ??= import('./featurePopupChunk').then((mod) => {
    cached = mod;
    return mod;
  });
  return pending;
}

export function getLoadedFeaturePopupChunk(): FeaturePopupChunkModule | null {
  return cached;
}

const LazyPopupComponent = lazy(async () => {
  const mod = await loadFeaturePopupChunk();
  return { default: mod.FeatureActionPopup };
});

/** Suspense-wrapped lazy portal for FeatureActionPopup. */
export function LazyFeatureActionPopup(props: FeatureActionPopupProps): ReactElement | null {
  const [eagerMod] = useState<FeaturePopupChunkModule | null>(() => cached);
  if (!props.target || !props.anchorRect) {
    return null;
  }
  if (eagerMod !== null) {
    return createElement(eagerMod.FeatureActionPopup, props);
  }
  return createElement(Suspense, { fallback: null }, createElement(LazyPopupComponent, props));
}

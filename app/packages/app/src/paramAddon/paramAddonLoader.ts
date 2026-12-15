import { lazy } from 'react';
import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';

export const paramAddonLoader = createLazyFeatureLoader(
  () => import('../../../features/param-addon/src/index'),
);

export const LazyParamAddonPanel = lazy(() =>
  paramAddonLoader.load().then((m) => ({ default: m.ParamAddonPanel })),
);

import {
  createElement,
  lazy,
  Suspense,
  useState,
  type ComponentType,
  type ReactElement,
} from 'react';
import type { SplitPanelProps } from '../../../features/split/src/index';
import {
  getLoadedSplitFeature,
  loadSplitFeature,
  type SplitFeatureModule,
} from './splitFeatureLoader';

const LazySplitPanelInner = lazy(async () => {
  const mod = await loadSplitFeature();
  return { default: mod.SplitPanel as ComponentType<SplitPanelProps> };
});

/** Renders the lazy SplitPanel without remounting if the chunk finishes loading while open. */
export function LazySplitPanel(props: SplitPanelProps): ReactElement {
  const [eagerMod] = useState<SplitFeatureModule | null>(() => getLoadedSplitFeature());
  if (eagerMod !== null) {
    return createElement(eagerMod.SplitPanel, props);
  }
  return <Suspense fallback={null}>{createElement(LazySplitPanelInner, props)}</Suspense>;
}

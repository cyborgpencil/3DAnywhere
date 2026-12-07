import {
  createElement,
  lazy,
  Suspense,
  useState,
  type ComponentType,
  type ReactElement,
} from 'react';
import type { PatternPanelProps } from '../../../features/pattern/src/index';
import {
  getLoadedPatternFeature,
  loadPatternFeature,
  type PatternFeatureModule,
} from './patternFeatureLoader';

const LazyPatternPanelInner = lazy(async () => {
  const mod = await loadPatternFeature();
  return { default: mod.PatternPanel as ComponentType<PatternPanelProps> };
});

/** Renders the lazy PatternPanel without remounting if the chunk finishes loading while open. */
export function LazyPatternPanel(props: PatternPanelProps): ReactElement {
  const [eagerMod] = useState<PatternFeatureModule | null>(() => getLoadedPatternFeature());
  if (eagerMod !== null) {
    return createElement(eagerMod.PatternPanel, props);
  }
  return <Suspense fallback={null}>{createElement(LazyPatternPanelInner, props)}</Suspense>;
}

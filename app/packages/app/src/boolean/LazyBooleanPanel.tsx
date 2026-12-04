import {
  createElement,
  lazy,
  Suspense,
  useState,
  type ComponentType,
  type ReactElement,
} from 'react';
import type { BooleanPanelProps } from '../../../features/boolean/src/session';
import { getLoadedBooleanFeature, loadBooleanFeature } from './booleanFeatureLoader';

const LazyPanel = lazy(async () => {
  const mod = await loadBooleanFeature();
  return { default: mod.BooleanPanel as ComponentType<BooleanPanelProps> };
});

/** Renders the lazy-loaded BooleanPanel without remounting once the chunk arrives. */
export function LazyBooleanPanel(props: BooleanPanelProps): ReactElement {
  const [eagerMod] = useState(() => getLoadedBooleanFeature());
  if (eagerMod !== null) {
    return createElement(eagerMod.BooleanPanel, props);
  }
  return <Suspense fallback={null}>{createElement(LazyPanel, props)}</Suspense>;
}

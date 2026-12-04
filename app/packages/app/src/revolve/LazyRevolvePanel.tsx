import {
  createElement,
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
} from 'react';
import {
  getLoadedRevolveFeature,
  loadRevolveFeature,
  type RevolveFeatureModule,
} from './revolveLoader';

type RevolvePanelProps = ComponentProps<RevolveFeatureModule['RevolvePanel']>;

const LazyPanel = lazy(async () => {
  const mod = await loadRevolveFeature();
  return { default: mod.RevolvePanel as ComponentType<object> };
});

/** Lazy RevolvePanel wrapper that never remounts when the chunk resolves. */
export function LazyRevolvePanel(props: RevolvePanelProps): ReactElement {
  const [eagerMod] = useState<RevolveFeatureModule | null>(() => getLoadedRevolveFeature());
  if (eagerMod !== null) {
    return createElement(eagerMod.RevolvePanel, props);
  }
  return <Suspense fallback={null}>{createElement(LazyPanel, props)}</Suspense>;
}

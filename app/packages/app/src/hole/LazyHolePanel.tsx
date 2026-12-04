import {
  createElement,
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
} from 'react';
import { getLoadedHoleFeature, loadHoleFeature, type HoleFeatureModule } from './holeFeatureLoader';

function makeLazyHoleComponent<K extends 'HolePanel' | 'HoleCanvasOverlay'>(key: K) {
  type Props = ComponentProps<HoleFeatureModule[K]>;
  const LazyComp = lazy(async () => {
    const mod = await loadHoleFeature();
    return { default: mod[key] as ComponentType<object> };
  });

  function LazyHoleWrapper(props: Props): ReactElement {
    // Freeze render path per mount so resolving the chunk never remounts an open dialog.
    const [eagerMod] = useState<HoleFeatureModule | null>(() => getLoadedHoleFeature());
    if (eagerMod !== null) {
      return createElement(eagerMod[key] as ComponentType<object>, props);
    }
    return <Suspense fallback={null}>{createElement(LazyComp, props)}</Suspense>;
  }

  LazyHoleWrapper.displayName = `Lazy${key}`;
  return LazyHoleWrapper;
}

export const LazyHolePanel = makeLazyHoleComponent('HolePanel');
export const LazyHoleCanvasOverlay = makeLazyHoleComponent('HoleCanvasOverlay');

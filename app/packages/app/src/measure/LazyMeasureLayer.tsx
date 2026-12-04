import { lazy, Suspense, type ReactElement } from 'react';
import type { MeasureLayerProps } from './MeasureLayer';

const LazyLayer = lazy(() =>
  import('./MeasureLayer').then((mod) => ({ default: mod.MeasureLayer })),
);

/** Loads the measure overlay chunk the first time Measure has a point to draw. */
export function LazyMeasureLayer(props: MeasureLayerProps): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyLayer {...props} />
    </Suspense>
  );
}

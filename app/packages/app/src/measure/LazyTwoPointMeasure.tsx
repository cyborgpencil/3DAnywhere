import { lazy, Suspense, type ReactElement } from 'react';
import type { MeasureCardHostProps } from './MeasureCardHost';
import type { TwoPointMeasureLayerProps } from './TwoPointMeasureLayer';

const LazyLayer = lazy(() =>
  import('./TwoPointMeasureLayer').then((mod) => ({ default: mod.TwoPointMeasureLayer })),
);
const LazyCard = lazy(() =>
  import('./MeasureCardHost').then((mod) => ({ default: mod.MeasureCardHost })),
);

/** Loads the 2-point drawing chunk the first time a pair or saved line has to be drawn. */
export function LazyTwoPointMeasureLayer(props: TwoPointMeasureLayerProps): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyLayer {...props} />
    </Suspense>
  );
}

/** Loads the Measure card chunk the first time Part-mode Measure is armed. */
export function LazyMeasureCard(props: MeasureCardHostProps): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyCard {...props} />
    </Suspense>
  );
}

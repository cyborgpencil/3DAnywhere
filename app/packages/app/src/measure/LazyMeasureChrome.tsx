import { Suspense, lazy, type ReactElement } from 'react';
import type { MeasureChromeRenderProps } from '../../../features/measure-mode/src/useMeasureModeSession';
import { loadMeasureModeFeature } from './measureModeLoader';

const LazyChrome = lazy(() =>
  loadMeasureModeFeature().then((mod) => ({ default: mod.MeasureChrome })),
);

/** Measure Mode workspace chrome (lazy chunk: photo stage, setup and results panels). */
export function LazyMeasureChrome(props: MeasureChromeRenderProps): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyChrome {...props} />
    </Suspense>
  );
}

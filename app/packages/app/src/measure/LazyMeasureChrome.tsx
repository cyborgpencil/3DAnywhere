import { Suspense, lazy, useEffect, useRef, useState, type ReactElement } from 'react';
import type { MeasureHostPorts } from '../../../features/measure-mode/src/hostPorts';
import type { MeasureChromeRenderProps } from '../../../features/measure-mode/src/useMeasureModeSession';
import type { AppRuntime } from '../runtime';
import { loadMeasureModeFeature } from './measureModeLoader';

const LazyChrome = lazy(() =>
  loadMeasureModeFeature().then((mod) => ({ default: mod.MeasureChrome })),
);

export type LazyMeasureChromeProps = MeasureChromeRenderProps & {
  readonly runtime?: AppRuntime | undefined;
  readonly onEnterDrawMode?: (() => void) | undefined;
};

/** Measure Mode workspace chrome (lazy chunk: photo stage, setup, results, and CAD bridge ports). */
export function LazyMeasureChrome(props: LazyMeasureChromeProps): ReactElement {
  const { runtime, onEnterDrawMode, ...rest } = props;
  const [ports, setPorts] = useState<MeasureHostPorts | undefined>(rest.ports);
  const onEnterDrawRef = useRef(onEnterDrawMode);
  onEnterDrawRef.current = onEnterDrawMode;

  useEffect(() => {
    if (rest.ports || !runtime) return;
    let alive = true;
    void loadMeasureModeFeature().then((mod) => {
      if (alive) {
        setPorts(
          mod.createMeasureHostPorts({
            runtime,
            onEnterDrawMode: () => {
              onEnterDrawRef.current?.();
            },
          }),
        );
      }
    });
    return () => {
      alive = false;
    };
  }, [runtime, rest.ports]);

  return (
    <Suspense fallback={null}>
      <LazyChrome {...rest} ports={ports} />
    </Suspense>
  );
}

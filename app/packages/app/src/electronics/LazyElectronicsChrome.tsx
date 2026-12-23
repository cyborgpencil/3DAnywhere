import { Suspense, lazy, type ReactElement } from 'react';
import type { ElectronicsChromeRenderProps } from '../../../features/electronics-mode/src/useElectronicsModeSession';
import { loadElectronicsModeFeature } from './electronicsModeLoader';

const LazyChrome = lazy(() =>
  loadElectronicsModeFeature().then((mod) => ({ default: mod.ElectronicsChrome })),
);

export type LazyElectronicsChromeProps = ElectronicsChromeRenderProps;

/** Electronics Mode workspace chrome (lazy chunk: starter library, schematic canvas, inspector). */
export function LazyElectronicsChrome(props: LazyElectronicsChromeProps): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyChrome {...props} />
    </Suspense>
  );
}

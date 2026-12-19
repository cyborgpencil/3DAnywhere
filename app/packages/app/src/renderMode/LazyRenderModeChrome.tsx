import { lazy, Suspense, type ReactElement } from 'react';
import type { RenderModeChromeProps } from '../../../features/render-mode/src/useRenderModeSession';
import { loadRenderModeFeature } from './renderModeLoader';

const LazyChrome = lazy(() =>
  loadRenderModeFeature().then((mod) => ({ default: mod.RenderModeChrome })),
);

export function LazyRenderModeChrome(props: RenderModeChromeProps): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyChrome {...props} />
    </Suspense>
  );
}

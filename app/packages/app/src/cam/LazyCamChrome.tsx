import { Suspense, lazy, type ReactElement } from 'react';
import type { CamPanelsChromeProps } from './CamPanelsChrome';

const LazyCamPanelsChromeInner = lazy(() =>
  import('./CamPanelsChrome').then((mod) => ({ default: mod.CamPanelsChrome })),
);

/** Lazily loads the CAM panels chrome chunk only when a CAM panel is open. */
export function LazyCamChrome(props: CamPanelsChromeProps): ReactElement | null {
  if (!props.active || props.panel === 'none') return null;
  return (
    <Suspense fallback={null}>
      <LazyCamPanelsChromeInner {...props} />
    </Suspense>
  );
}

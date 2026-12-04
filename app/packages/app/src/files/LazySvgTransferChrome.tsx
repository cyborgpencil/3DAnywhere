import { lazy, Suspense, type ReactElement } from 'react';
import type { SvgChromeProps } from './svgFeature';
import { loadSvgFeature } from './svgLoader';

const LazyChrome = lazy(() => loadSvgFeature().then((mod) => ({ default: mod.SvgTransferChrome })));

/** Suspends with a null fallback while the lazy SVG chunk loads on first use. */
export function LazySvgTransferChrome(props: SvgChromeProps): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazyChrome {...props} />
    </Suspense>
  );
}

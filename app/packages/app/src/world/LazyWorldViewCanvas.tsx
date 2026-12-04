import { lazy, Suspense, useEffect, useState, type ReactElement } from 'react';
import type { WorldViewCanvasProps } from '@3da/render';
import { loadWorldView, scheduleWorldViewPreload } from './worldViewLoader';

const LazyCanvas = lazy(() => loadWorldView().then((mod) => ({ default: mod.WorldViewCanvas })));

export type LazyWorldViewCanvasProps = WorldViewCanvasProps & {
  readonly preloadNow?: boolean | undefined;
};

/**
 * Defers loading Three.js until the app is idle or enters 3D view / Part mode,
 * keeping initial Sketch mode free of Three.js while keeping the canvas mounted once opened.
 */
export function LazyWorldViewCanvas({
  preloadNow,
  ...canvasProps
}: LazyWorldViewCanvasProps): ReactElement | null {
  const [mounted, setMounted] = useState(canvasProps.visible);

  useEffect(() => scheduleWorldViewPreload(), []);

  useEffect(() => {
    if (canvasProps.visible) {
      setMounted(true);
      void loadWorldView().catch(() => undefined);
    } else if (preloadNow) {
      void loadWorldView().catch(() => undefined);
    }
  }, [canvasProps.visible, preloadNow]);

  if (!mounted && !canvasProps.visible) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <LazyCanvas {...canvasProps} />
    </Suspense>
  );
}

import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { MeasurePhoto } from '../measureTypes';
import { fitView, zoomAt, type StageView } from '../stageView';

/** Size of an element in CSS pixels, kept up to date with a `ResizeObserver`. */
export function useElementSize(ref: RefObject<HTMLElement | null>): {
  readonly w: number;
  readonly h: number;
} {
  const [size, setSize] = useState({ w: 640, h: 480 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = (): void => {
      setSize({ w: Math.max(120, el.clientWidth), h: Math.max(120, el.clientHeight) });
    };
    apply();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [ref]);
  return size;
}

/** Draws the photo's RGBA pixels once into an offscreen canvas that the stage can blit and magnify. */
export function usePhotoCanvas(photo: MeasurePhoto | null): HTMLCanvasElement | null {
  return useMemo(() => {
    if (!photo) return null;
    const canvas = document.createElement('canvas');
    canvas.width = photo.width;
    canvas.height = photo.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const pixels = photo.data as Uint8ClampedArray<ArrayBuffer>;
    ctx.putImageData(new ImageData(pixels, photo.width, photo.height), 0, 0);
    return canvas;
  }, [photo]);
}

/** Pan and zoom state: fits a new photo to the stage and zooms at the pointer with the wheel. */
export function useStageView(
  wrapRef: RefObject<HTMLElement | null>,
  photo: MeasurePhoto | null,
  size: { readonly w: number; readonly h: number },
): {
  readonly view: StageView | null;
  readonly setView: (view: StageView) => void;
  /** Zooms about the stage centre (the on-screen zoom buttons). */
  readonly zoomBy: (factor: number) => void;
  /** Returns to the fitted view. */
  readonly fit: () => void;
} {
  const fitted = useMemo(
    () => (photo ? fitView(photo.width, photo.height, size.w, size.h) : null),
    [photo, size.w, size.h],
  );
  const [view, setView] = useState<StageView | null>(fitted);
  useEffect(() => {
    setView(fitted);
  }, [fitted]);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent): void => {
      if (!view || !fitted) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * 0.0015);
      setView(
        zoomAt(view, event.clientX - rect.left, event.clientY - rect.top, factor, fitted.scale),
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [wrapRef, view, fitted]);
  const zoomBy = (factor: number): void => {
    if (!view || !fitted) return;
    setView(zoomAt(view, size.w / 2, size.h / 2, factor, fitted.scale));
  };
  const fit = (): void => {
    if (fitted) setView(fitted);
  };
  return { view, setView, zoomBy, fit };
}

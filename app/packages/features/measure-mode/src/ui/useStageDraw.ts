import { useEffect, useMemo, type RefObject } from 'react';
import type { Point2 } from '../../../photo-calibration/src/index';
import { drawLoupe, drawOverlay, type OverlayItem } from '../measureOverlay';
import type { MeasureState } from '../measureTypes';
import { screenToPhoto, type StageView } from '../stageView';
import type { StagePointer } from './useStagePointer';

type Args = {
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly size: { readonly w: number; readonly h: number };
  readonly state: MeasureState;
  readonly view: StageView | null;
  readonly source: HTMLCanvasElement | null;
  readonly items: readonly OverlayItem[];
  readonly pointer: StagePointer | null;
};

/** Places the loupe up and to the side of the pointer so a finger never covers it. */
function loupeAnchor(pointer: StagePointer, size: Args['size']): Point2 {
  const radius = 64;
  return {
    x: Math.min(size.w - radius, Math.max(radius, pointer.sx + 84)),
    y: Math.max(radius, pointer.sy - 84),
  };
}

/** Repaints the stage canvas (photo, overlay, rubber band and loupe) whenever its inputs change. */
export function useStageDraw(args: Args): void {
  const { canvasRef, size, state, view, source, items, pointer } = args;
  const picks = state.floorHeightPicking
    ? state.floorHeightPoints
    : state.step === 'calibrate'
      ? state.calPoints
      : state.pending;
  const hover = useMemo(
    () => (pointer && view ? screenToPhoto(view, pointer.sx, pointer.sy) : null),
    [pointer, view],
  );
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    const photo = state.photo;
    if (!view || !source || !photo || state.cameraOn) return;
    ctx.imageSmoothingEnabled = view.scale < 2;
    ctx.drawImage(source, view.tx, view.ty, photo.width * view.scale, photo.height * view.scale);
    drawOverlay(ctx, {
      view,
      items,
      picks,
      pickColor: state.floorHeightPicking || state.step === 'calibrate' ? 'calibrate' : 'measure',
      hover,
    });
    if (pointer?.down && hover) drawLoupe(ctx, source, hover, loupeAnchor(pointer, size));
  }, [
    canvasRef,
    size,
    state.photo,
    state.cameraOn,
    state.step,
    state.floorHeightPicking,
    state.floorHeightPoints,
    view,
    source,
    items,
    picks,
    pointer,
    hover,
  ]);
}

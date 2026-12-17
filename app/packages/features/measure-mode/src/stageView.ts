import type { Point2 } from '../../photo-calibration/src/index';

/** Maps photo pixels to stage (CSS) pixels: `screen = photo * scale + (tx, ty)`. */
export type StageView = { readonly scale: number; readonly tx: number; readonly ty: number };

/** Smallest and largest allowed zoom relative to the fitted view. */
const ZOOM_MIN_FACTOR = 0.5;
const ZOOM_MAX_PX_PER_PX = 24;

/** The view that shows the whole photo centred in the stage with a small margin. */
export function fitView(
  photoW: number,
  photoH: number,
  stageW: number,
  stageH: number,
  margin = 12,
): StageView {
  if (photoW <= 0 || photoH <= 0 || stageW <= 0 || stageH <= 0) return { scale: 1, tx: 0, ty: 0 };
  const scale = Math.max(
    0.01,
    Math.min((stageW - margin * 2) / photoW, (stageH - margin * 2) / photoH),
  );
  return { scale, tx: (stageW - photoW * scale) / 2, ty: (stageH - photoH * scale) / 2 };
}

/** Converts a stage point to photo pixels. */
export function screenToPhoto(view: StageView, sx: number, sy: number): Point2 {
  return { x: (sx - view.tx) / view.scale, y: (sy - view.ty) / view.scale };
}

/** Converts photo pixels to a stage point. */
export function photoToScreen(view: StageView, p: Point2): Point2 {
  return { x: p.x * view.scale + view.tx, y: p.y * view.scale + view.ty };
}

/** Zooms about a stage point (the wheel zooms at the pointer), within sensible limits. */
export function zoomAt(
  view: StageView,
  sx: number,
  sy: number,
  factor: number,
  fitScale: number,
): StageView {
  const next = Math.min(
    ZOOM_MAX_PX_PER_PX,
    Math.max(fitScale * ZOOM_MIN_FACTOR, view.scale * factor),
  );
  const k = next / view.scale;
  return { scale: next, tx: sx - (sx - view.tx) * k, ty: sy - (sy - view.ty) * k };
}

/** Moves the view by a stage-space delta. */
export function panView(view: StageView, dx: number, dy: number): StageView {
  return { scale: view.scale, tx: view.tx + dx, ty: view.ty + dy };
}

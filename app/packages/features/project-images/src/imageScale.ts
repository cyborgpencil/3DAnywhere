import {
  DEFAULT_MM_PER_PIXEL,
  formatLength,
  type CameraState,
  type DisplayUnit,
  type ImageNode,
  type Point2D,
  type Vec2Mm,
} from '@3da/core';
import { imageWorldPlaneFrame, type ImagePlaneFrame } from './imagePlacement';

export type ScaleImagePoint = {
  /** Local image plane coordinates in mm at the image's current scale when picked. */
  readonly planeMm: Vec2Mm;
  /** Original pixel coordinates `[0..pixelWidth, 0..pixelHeight]` matching the raster. */
  readonly pixel: { readonly x: number; readonly y: number };
};

export type ScaleComputation = {
  readonly spanPx: number;
  readonly mmPerPixel: number;
  readonly widthMm: number;
  readonly heightMm: number;
};

/**
 * Converts a 2D hit on an image's world plane (in current mm) into original raster pixels.
 * Coordinates outside the image rectangle are still allowed while keeping exact span distance.
 */
export function planePointToImagePixel(
  img: Pick<ImageNode, 'pixelWidth' | 'pixelHeight' | 'mmPerPixel'>,
  planeMm: Vec2Mm,
): ScaleImagePoint {
  const curMmPerPx = img.mmPerPixel ?? DEFAULT_MM_PER_PIXEL;
  const widthMm = img.pixelWidth * curMmPerPx;
  const heightMm = img.pixelHeight * curMmPerPx;
  const pxX = (planeMm.x + widthMm / 2) / curMmPerPx;
  const pxY = (heightMm / 2 - planeMm.y) / curMmPerPx;
  return {
    planeMm,
    pixel: { x: Math.round(pxX), y: Math.round(pxY) },
  };
}

/** Intersects a viewport CSS-pixel pointer position with an image's 3D world plane using injected projection. */
export function screenPointToImagePlane(
  img: Pick<ImageNode, 'placement'>,
  pointPx: Point2D,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  projectScreenToPlane: (
    ptPx: Point2D,
    cam: CameraState,
    vp: { readonly width: number; readonly height: number },
    frame: ImagePlaneFrame,
  ) => Vec2Mm | null,
): Vec2Mm | null {
  return projectScreenToPlane(pointPx, camera, viewport, imageWorldPlaneFrame(img.placement));
}

/** Converts an original raster pixel coordinate back to current image plane mm for overlay projection. */
export function imagePixelToPlanePoint(
  img: Pick<ImageNode, 'pixelWidth' | 'pixelHeight' | 'mmPerPixel'>,
  pixel: { readonly x: number; readonly y: number },
): Vec2Mm {
  const curMmPerPx = img.mmPerPixel ?? DEFAULT_MM_PER_PIXEL;
  const widthMm = img.pixelWidth * curMmPerPx;
  const heightMm = img.pixelHeight * curMmPerPx;
  return {
    x: pixel.x * curMmPerPx - widthMm / 2,
    y: heightMm / 2 - pixel.y * curMmPerPx,
  };
}

/** Exact pixel distance between two image scale pick points (using raw mm/curScale when non-rounded). */
export function computeScaleSpanPx(
  img: Pick<ImageNode, 'mmPerPixel'>,
  p1: ScaleImagePoint,
  p2: ScaleImagePoint,
): number {
  const curMmPerPx = img.mmPerPixel ?? DEFAULT_MM_PER_PIXEL;
  const dxMm = p2.planeMm.x - p1.planeMm.x;
  const dyMm = p2.planeMm.y - p1.planeMm.y;
  return Math.hypot(dxMm, dyMm) / curMmPerPx;
}

/** Computes resulting `mmPerPixel` and scaled physical dimensions for two picked points + target distance in mm. */
export function computeTwoPointScale(
  img: Pick<ImageNode, 'pixelWidth' | 'pixelHeight' | 'mmPerPixel'>,
  p1: ScaleImagePoint | null,
  p2: ScaleImagePoint | null,
  distanceMm: number,
): ScaleComputation | null {
  if (!p1 || !p2 || !Number.isFinite(distanceMm) || distanceMm <= 0) {
    return null;
  }
  const spanPx = computeScaleSpanPx(img, p1, p2);
  if (!Number.isFinite(spanPx) || spanPx < 1e-3) {
    return null;
  }
  const mmPerPixel = distanceMm / spanPx;
  return {
    spanPx,
    mmPerPixel,
    widthMm: img.pixelWidth * mmPerPixel,
    heightMm: img.pixelHeight * mmPerPixel,
  };
}

/** Formats the `1 px = 0.31 mm · span 387.1 px` readout for the Scale card and status pill. */
export function formatScaleRatioReadout(comp: ScaleComputation, unit: DisplayUnit = 'mm'): string {
  const perPx = formatLength(comp.mmPerPixel, unit, { precision: unit === 'in' ? 0.0001 : 0.01 });
  return `1 px = ${perPx} · span ${comp.spanPx.toFixed(1)} px`;
}

/** Formats the physical scaled size line (`Image size 744.0 × 496.0 mm`). */
export function formatScaledImageSize(comp: ScaleComputation, unit: DisplayUnit = 'mm'): string {
  const prec = unit === 'in' ? 0.01 : 0.1;
  const w = formatLength(comp.widthMm, unit, { precision: prec }).replace(/ (mm|in)$/, '');
  const h = formatLength(comp.heightMm, unit, { precision: prec }).replace(/ (mm|in)$/, '');
  return `Image size ${w} × ${h} ${unit}`;
}

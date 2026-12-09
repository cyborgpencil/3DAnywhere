import type { Vec2Mm } from '@3da/core';
import {
  chaikinSmooth,
  fitPolylineToPrimitives,
  marchingSquaresContours,
  rdpSimplify,
} from './traceFit';
import {
  applyGaussianBlur,
  computeSobelEdgeMask,
  extractSkeletonPolylines,
  filterSpecks,
  rgbaToGrayscale,
  thresholdMask,
  zhangSuenThin,
} from './traceThinning';
import {
  TRACE_MAX_NODES,
  type TraceBadgeMm,
  type TraceImagePlacement,
  type TracePointPx,
  type TracePrimitiveMm,
  type TraceResult,
  type TraceWorkerInput,
} from './traceTypes';

/** Converts sketch mm coordinates into raster pixel coordinates `[0..rasterWidth, 0..rasterHeight]`. */
export function sketchMmToRasterPx(ptMm: Vec2Mm, placement: TraceImagePlacement): TracePointPx {
  const rad = (-placement.rotationDeg * Math.PI) / 180;
  const dx = ptMm.x - placement.centerMm.x;
  const dy = ptMm.y - placement.centerMm.y;
  const localX = dx * Math.cos(rad) - dy * Math.sin(rad);
  const localY = dx * Math.sin(rad) + dy * Math.cos(rad);
  const scaleX = placement.rasterWidth / Math.max(1e-6, placement.widthMm);
  const scaleY = placement.rasterHeight / Math.max(1e-6, placement.heightMm);
  return {
    x: (localX + placement.widthMm / 2) * scaleX,
    y: (placement.heightMm / 2 - localY) * scaleY,
  };
}

/** Converts raster pixel coordinates back into sketch mm coordinates. */
export function rasterPxToSketchMm(ptPx: TracePointPx, placement: TraceImagePlacement): Vec2Mm {
  const mmPerPxX = placement.widthMm / Math.max(1, placement.rasterWidth);
  const mmPerPxY = placement.heightMm / Math.max(1, placement.rasterHeight);
  const localX = ptPx.x * mmPerPxX - placement.widthMm / 2;
  const localY = placement.heightMm / 2 - ptPx.y * mmPerPxY;
  const rad = (placement.rotationDeg * Math.PI) / 180;
  return {
    x: placement.centerMm.x + localX * Math.cos(rad) - localY * Math.sin(rad),
    y: placement.centerMm.y + localX * Math.sin(rad) + localY * Math.cos(rad),
  };
}

function pointInPolyPx(x: number, y: number, poly: readonly TracePointPx[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i];
    const pj = poly[j];
    if (!pi || !pj) continue;
    const hit =
      pi.y > y !== pj.y > y && x < ((pj.x - pi.x) * (y - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x;
    if (hit) inside = !inside;
  }
  return inside;
}

/** Rasterizes boundary inclusion minus exclude polygons into a 0/1 ROI mask. */
export function rasterizePolygonMasks(
  width: number,
  height: number,
  boundaryPx: readonly TracePointPx[],
  excludePolysPx: readonly (readonly TracePointPx[])[],
): Uint8Array {
  const mask = new Uint8Array(width * height);
  if (boundaryPx.length < 3) return mask;
  let minX = width - 1;
  let maxX = 0;
  let minY = height - 1;
  let maxY = 0;
  for (const p of boundaryPx) {
    if (p.x < minX) minX = Math.max(0, Math.floor(p.x));
    if (p.x > maxX) maxX = Math.min(width - 1, Math.ceil(p.x));
    if (p.y < minY) minY = Math.max(0, Math.floor(p.y));
    if (p.y > maxY) maxY = Math.min(height - 1, Math.ceil(p.y));
  }
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (!pointInPolyPx(x + 0.5, y + 0.5, boundaryPx)) continue;
      const excluded = excludePolysPx.some(
        (poly) => poly.length >= 3 && pointInPolyPx(x + 0.5, y + 0.5, poly),
      );
      if (!excluded) mask[y * width + x] = 1;
    }
  }
  return mask;
}

function countResultNodes(primitives: readonly TracePrimitiveMm[]): number {
  let nodes = 0;
  for (const prim of primitives) {
    if (prim.kind === 'line') nodes += 2;
    else if (prim.kind === 'arc') nodes += 3;
    else if (prim.kind === 'circle') nodes += 2;
    else nodes += prim.controlPoints.length;
  }
  return nodes;
}

function buildTraceStats(
  primitives: readonly TracePrimitiveMm[],
  cornerNodesMm: readonly Vec2Mm[],
  skippedSpecksMm: readonly Vec2Mm[],
  hvBadgesMm: readonly TraceBadgeMm[],
  shapeCount: number,
): TraceResult {
  let lineCount = 0;
  let arcCount = 0;
  let circleCount = 0;
  let splineCount = 0;
  for (const prim of primitives) {
    if (prim.kind === 'line') lineCount += 1;
    else if (prim.kind === 'arc') arcCount += 1;
    else if (prim.kind === 'circle') circleCount += 1;
    else splineCount += 1;
  }
  const nodeCount = countResultNodes(primitives);
  return {
    primitives,
    cornerNodesMm,
    skippedSpecksMm,
    hvBadgesMm,
    nodeCount,
    shapeCount,
    lineCount,
    arcCount,
    circleCount,
    splineCount,
    hvCount: hvBadgesMm.length,
    skippedSpeckCount: skippedSpecksMm.length,
    exceedsMaxNodes: nodeCount > TRACE_MAX_NODES,
  };
}

function fitPolylinesToStats(
  polylines: ReturnType<typeof marchingSquaresContours>,
  skippedSpecks: readonly TracePointPx[],
  placement: TraceImagePlacement,
  params: TraceWorkerInput['params'],
): TraceResult {
  const mmPerPx =
    (placement.widthMm / Math.max(1, placement.rasterWidth) +
      placement.heightMm / Math.max(1, placement.rasterHeight)) /
    2;
  const simplifyPx = Math.max(0.55, params.simplifyMm / Math.max(1e-4, mmPerPx));
  const smoothIters =
    params.fitTo === 'lines-arcs'
      ? 0
      : params.smoothingPct >= 65
        ? 2
        : params.smoothingPct >= 25
          ? 1
          : 0;
  const primitives: TracePrimitiveMm[] = [];
  const cornerNodesMm: Vec2Mm[] = [];
  const hvBadgesMm: TraceBadgeMm[] = [];
  for (const poly of polylines) {
    const smoothed =
      smoothIters > 0 ? chaikinSmooth(poly.points, poly.closed, smoothIters) : poly.points;
    const simplified = rdpSimplify(smoothed, poly.closed, simplifyPx);
    const ptsMm = simplified.map((p) => rasterPxToSketchMm(p, placement));
    const fitted = fitPolylineToPrimitives(
      ptsMm,
      poly.closed,
      params.fitTo,
      params.cornerAngleDeg,
      params.autoStraighten,
    );
    primitives.push(...fitted.primitives);
    cornerNodesMm.push(...fitted.cornerNodesMm);
    hvBadgesMm.push(...fitted.hvBadgesMm);
  }
  return buildTraceStats(
    primitives,
    cornerNodesMm,
    skippedSpecks.map((p) => rasterPxToSketchMm(p, placement)),
    hvBadgesMm,
    polylines.length,
  );
}

/** Pure-TS image trace pipeline (Outline / Centerline / Edge -> sketch geometry). */
export function runTraceImage(
  input: TraceWorkerInput,
  hooks?: { readonly onProgress?: (pct: number) => void; readonly checkCancelled?: () => void },
): TraceResult {
  const { width, height, placement, params } = input;
  const boundaryPx = input.boundaryMm.map((pt) => sketchMmToRasterPx(pt, placement));
  const excludePx = input.excludePolysMm.map((poly) =>
    poly.map((pt) => sketchMmToRasterPx(pt, placement)),
  );
  if (boundaryPx.length < 3) return buildTraceStats([], [], [], [], 0);
  hooks?.checkCancelled?.();
  hooks?.onProgress?.(10);
  const roiMask = rasterizePolygonMasks(width, height, boundaryPx, excludePx);
  const rawGray = rgbaToGrayscale(input.rgba, width, height);
  const gray =
    params.mode === 'edge' && params.blurPx > 0
      ? applyGaussianBlur(rawGray, width, height, params.blurPx)
      : rawGray;
  hooks?.checkCancelled?.();
  hooks?.onProgress?.(30);
  const binary =
    params.mode === 'edge'
      ? computeSobelEdgeMask(gray, roiMask, width, height, params.thresholdPct, params.invert)
      : thresholdMask(gray, roiMask, width, height, params.thresholdPct, params.invert);
  const { cleaned, skippedSpecks } = filterSpecks(
    binary,
    width,
    height,
    Math.max(1, Math.round(params.ignoreSpecksPx)),
    params.skipText,
  );
  hooks?.checkCancelled?.();
  hooks?.onProgress?.(55);
  const polylines =
    params.mode === 'centerline'
      ? extractSkeletonPolylines(zhangSuenThin(cleaned, width, height), width, height)
      : marchingSquaresContours(cleaned, width, height);
  hooks?.checkCancelled?.();
  hooks?.onProgress?.(80);
  const out = fitPolylinesToStats(polylines, skippedSpecks, placement, params);
  hooks?.onProgress?.(100);
  return out;
}

import type { CameraState, Point2D, Vec2Mm } from '@3da/core';

export const DEFAULT_BASE_PX_PER_MM = 4;
const MIN_CAMERA_ZOOM = 0.1;
const MAX_CAMERA_ZOOM = 100;

export type ViewportRect = {
  readonly width: number;
  readonly height: number;
};

export type GridLineDescriptor = {
  readonly axis: 'x' | 'y';
  readonly posPx: number;
  readonly major: boolean;
  readonly mid: boolean;
};

function roundCoord(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Projects 2D sketch millimetre coordinates to CSS-pixel screen coordinates (Y-up -> Y-down). */
export function sketchToScreen(
  ptMm: Vec2Mm,
  camera: CameraState,
  viewport: ViewportRect,
  basePxPerMm = DEFAULT_BASE_PX_PER_MM,
): Point2D {
  const originX = Math.floor(viewport.width / 2);
  const originY = Math.floor(viewport.height / 2);
  const pxPerMm = basePxPerMm * Math.max(camera.zoom, MIN_CAMERA_ZOOM);
  return {
    x: originX + (ptMm.x - camera.target.x) * pxPerMm,
    y: originY - (ptMm.y - camera.target.y) * pxPerMm,
  };
}

/** Projects CSS-pixel screen coordinates to 2D sketch millimetres (0.01 mm rounded). */
export function screenToSketch(
  ptPx: Point2D,
  camera: CameraState,
  viewport: ViewportRect,
  basePxPerMm = DEFAULT_BASE_PX_PER_MM,
): Vec2Mm {
  const originX = Math.floor(viewport.width / 2);
  const originY = Math.floor(viewport.height / 2);
  const pxPerMm = basePxPerMm * Math.max(camera.zoom, MIN_CAMERA_ZOOM);
  return {
    x: roundCoord(camera.target.x + (ptPx.x - originX) / pxPerMm),
    y: roundCoord(camera.target.y + (originY - ptPx.y) / pxPerMm),
  };
}

/** Pans the 2D sketch camera in millimetres from a screen-pixel drag delta. */
export function computePanCamera(
  camera: CameraState,
  deltaPx: Point2D,
  basePxPerMm = DEFAULT_BASE_PX_PER_MM,
): CameraState {
  const pxPerMm = basePxPerMm * Math.max(camera.zoom, MIN_CAMERA_ZOOM);
  const nextX = roundCoord(camera.target.x - deltaPx.x / pxPerMm, 4);
  const nextY = roundCoord(camera.target.y + deltaPx.y / pxPerMm, 4);
  return {
    ...camera,
    target: { ...camera.target, x: nextX, y: nextY },
    position: { ...camera.position, x: nextX, y: nextY },
  };
}

/** Zooms the 2D sketch camera while keeping the sketch point under cursorPx stationary. */
export function computeZoomAtCursor(
  camera: CameraState,
  scaleFactor: number,
  cursorPx: Point2D,
  viewport: ViewportRect,
  basePxPerMm = DEFAULT_BASE_PX_PER_MM,
): CameraState {
  const oldZoom = Math.max(camera.zoom, MIN_CAMERA_ZOOM);
  const nextZoom = roundCoord(
    Math.min(MAX_CAMERA_ZOOM, Math.max(MIN_CAMERA_ZOOM, oldZoom * scaleFactor)),
    4,
  );
  const originX = Math.floor(viewport.width / 2);
  const originY = Math.floor(viewport.height / 2);
  const oldScale = basePxPerMm * oldZoom;
  const newScale = basePxPerMm * nextZoom;

  const worldX = camera.target.x + (cursorPx.x - originX) / oldScale;
  const worldY = camera.target.y + (originY - cursorPx.y) / oldScale;

  const nextX = roundCoord(worldX - (cursorPx.x - originX) / newScale, 4);
  const nextY = roundCoord(worldY - (originY - cursorPx.y) / newScale, 4);

  return {
    ...camera,
    zoom: nextZoom,
    target: { ...camera.target, x: nextX, y: nextY },
    position: { ...camera.position, x: nextX, y: nextY },
  };
}

/** Computes visible minor/mid/major grid line coordinates for the current camera and grid step. */
export function computeGridLines(
  camera: CameraState,
  viewport: ViewportRect,
  gridSizeMm: number,
  basePxPerMm = DEFAULT_BASE_PX_PER_MM,
): readonly GridLineDescriptor[] {
  const safeGrid = Number.isFinite(gridSizeMm) && gridSizeMm > 0 ? gridSizeMm : 5;
  const pxPerMm = basePxPerMm * Math.max(camera.zoom, MIN_CAMERA_ZOOM);
  let stepMm = safeGrid;
  while (stepMm * pxPerMm < 10) {
    stepMm *= 2;
  }

  const topLeftMm = screenToSketch({ x: 0, y: 0 }, camera, viewport, basePxPerMm);
  const bottomRightMm = screenToSketch(
    { x: viewport.width, y: viewport.height },
    camera,
    viewport,
    basePxPerMm,
  );

  const lines: GridLineDescriptor[] = [];
  const startX = Math.floor(topLeftMm.x / stepMm) * stepMm;
  for (let xMm = startX; xMm <= bottomRightMm.x + stepMm; xMm += stepMm) {
    const idx = Math.round(xMm / stepMm);
    const pos = sketchToScreen({ x: xMm, y: 0 }, camera, viewport, basePxPerMm).x;
    lines.push({
      axis: 'x',
      posPx: pos,
      major: idx % 10 === 0,
      mid: idx % 2 === 0,
    });
  }

  const startY = Math.floor(bottomRightMm.y / stepMm) * stepMm;
  for (let yMm = startY; yMm <= topLeftMm.y + stepMm; yMm += stepMm) {
    const idx = Math.round(yMm / stepMm);
    const pos = sketchToScreen({ x: 0, y: yMm }, camera, viewport, basePxPerMm).y;
    lines.push({
      axis: 'y',
      posPx: pos,
      major: idx % 10 === 0,
      mid: idx % 2 === 0,
    });
  }

  return lines;
}

/** Builds an SVG arc path from Y-up sketch arc parameters into Y-down screen coordinates. */
export function buildArcSvgPath(
  startPx: Point2D,
  endPx: Point2D,
  radiusPx: number,
  sweepDeg: number,
  ccw: boolean,
): string {
  const largeArcFlag = sweepDeg > 180 ? 1 : 0;
  // Sketch Y-up CCW becomes screen Y-down CW (sweepFlag = 0 in SVG coordinate convention).
  const sweepFlag = ccw ? 0 : 1;
  return `M${startPx.x.toFixed(2)} ${startPx.y.toFixed(2)} A${radiusPx.toFixed(2)} ${radiusPx.toFixed(2)} 0 ${String(largeArcFlag)} ${String(sweepFlag)} ${endPx.x.toFixed(2)} ${endPx.y.toFixed(2)}`;
}

/** Places the touch magnifier loupe above/beside the dragged finger without clipping. */
export function computeLoupePosition(targetPx: Point2D, viewport: ViewportRect): Point2D {
  const margin = 52;
  const preferredX = targetPx.x + 68;
  const x =
    preferredX > viewport.width - 96 ? Math.max(96, targetPx.x - 68) : Math.max(96, preferredX);
  const preferredY = targetPx.y - 62;
  const y =
    preferredY < margin + 40 ? Math.min(viewport.height - margin, targetPx.y + 62) : preferredY;
  return { x: Math.round(x), y: Math.round(y) };
}

function buildLoopSvgSubpath(points: readonly Point2D[]): string {
  const first = points[0];
  if (!first || points.length < 3) {
    return '';
  }
  const cmds = [`M${first.x.toFixed(1)} ${first.y.toFixed(1)}`];
  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i];
    if (pt) {
      cmds.push(`L${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
    }
  }
  cmds.push('Z');
  return cmds.join(' ');
}

/** Builds an even-odd SVG path string for a closed sketch region and its inner holes. */
export function buildRegionSvgPath(
  outerPx: readonly Point2D[],
  holesPx: readonly (readonly Point2D[])[],
): string {
  return [outerPx, ...holesPx].map(buildLoopSvgSubpath).filter(Boolean).join(' ');
}

import type { Point2 } from '../../photo-calibration/src/index';

export type FloorHeightInput = {
  readonly refBase: Point2;
  readonly refTop: Point2;
  readonly refHeightMm: number;
  readonly targetBase: Point2;
  readonly targetTop: Point2;
  /** Optional horizontal vanishing-line Y coordinate in photo px (y-down). */
  readonly horizonY?: number | null | undefined;
};

export type FloorHeightResult = {
  readonly heightMm: number;
  readonly refPx: number;
  readonly targetPx: number;
  readonly depthRatio: number;
  readonly usedPerspective: boolean;
};

function segLength(a: Point2, b: Point2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Estimates a vertical target's height from a known-height reference standing on the same floor.
 * When `horizonY` is given above both floor bases (y-down image coords), applies planar perspective
 * depth scaling `(refBase.y - horizonY) / (targetBase.y - horizonY)`.
 */
export function computeFloorHeight(input: FloorHeightInput): FloorHeightResult | null {
  const { refBase, refTop, refHeightMm, targetBase, targetTop, horizonY } = input;
  if (!Number.isFinite(refHeightMm) || refHeightMm <= 0) return null;
  const refPx = segLength(refBase, refTop);
  const targetPx = segLength(targetBase, targetTop);
  if (refPx < 1 || targetPx < 1) return null;

  let depthRatio = 1;
  let usedPerspective = false;
  if (
    horizonY !== null &&
    horizonY !== undefined &&
    Number.isFinite(horizonY) &&
    refBase.y > horizonY + 1 &&
    targetBase.y > horizonY + 1
  ) {
    depthRatio = (refBase.y - horizonY) / (targetBase.y - horizonY);
    usedPerspective = true;
  }

  const heightMm = refHeightMm * (targetPx / refPx) * depthRatio;
  if (!Number.isFinite(heightMm) || heightMm <= 0) return null;
  return { heightMm, refPx, targetPx, depthRatio, usedPerspective };
}

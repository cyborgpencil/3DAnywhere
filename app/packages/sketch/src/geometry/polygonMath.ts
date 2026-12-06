import type { Vec2Mm } from '@3da/core';
import { roundCoordMm } from './primitives';

export const POLYGON_MIN_SIDES = 3;
export const POLYGON_MAX_SIDES = 64;
export const POLYGON_DEFAULT_SIDES = 6;

export type PolygonFitMode = 'inscribed' | 'circumscribed';

/** Clamps and rounds side count to the supported regular polygon range (3 to 64). */
export function clampPolygonSides(sides: number): number {
  if (!Number.isFinite(sides)) {
    return POLYGON_DEFAULT_SIDES;
  }
  return Math.min(POLYGON_MAX_SIDES, Math.max(POLYGON_MIN_SIDES, Math.round(sides)));
}

/** Converts user-facing radius (inscribed corner radius or circumscribed apothem) to vertex radius. */
export function computePolygonVertexRadiusMm(
  radiusMm: number,
  sides: number,
  fit: PolygonFitMode,
): number {
  const n = clampPolygonSides(sides);
  const absRadius = Math.abs(radiusMm);
  if (fit === 'inscribed') {
    return absRadius;
  }
  return absRadius / Math.cos(Math.PI / n);
}

/** Computes the apothem (center to edge midpoint) from a vertex circumradius. */
export function computePolygonApothemMm(vertexRadiusMm: number, sides: number): number {
  const n = clampPolygonSides(sides);
  return Math.abs(vertexRadiusMm) * Math.cos(Math.PI / n);
}

/**
 * Computes the N vertices of a regular polygon in counter-clockwise order.
 * For `circumscribed` fit, `angleRad` aims at the first edge midpoint so dragging keeps
 * the cursor on the tangent edge; vertex 0 starts at `angleRad - pi / N`.
 */
export function computeRegularPolygonVertices(
  centerMm: Vec2Mm,
  radiusMm: number,
  sides: number,
  angleRad: number,
  fit: PolygonFitMode,
): readonly Vec2Mm[] {
  const n = clampPolygonSides(sides);
  const vertexRadius = computePolygonVertexRadiusMm(radiusMm, n, fit);
  const baseAngle = fit === 'circumscribed' ? angleRad - Math.PI / n : angleRad;
  const vertices: Vec2Mm[] = [];
  for (let i = 0; i < n; i += 1) {
    const theta = baseAngle + (2 * Math.PI * i) / n;
    vertices.push({
      x: roundCoordMm(centerMm.x + vertexRadius * Math.cos(theta)),
      y: roundCoordMm(centerMm.y + vertexRadius * Math.sin(theta)),
    });
  }
  return vertices;
}

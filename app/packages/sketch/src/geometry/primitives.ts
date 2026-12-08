import type { Vec2Mm } from '@3da/core';

export type LineMetrics = {
  readonly lengthMm: number;
  readonly angleDeg: number;
};

export type RectangleCorners = {
  readonly corners: readonly [Vec2Mm, Vec2Mm, Vec2Mm, Vec2Mm];
  readonly widthMm: number;
  readonly heightMm: number;
};

/** Rounds a millimetre coordinate to 4 decimal places to suppress float drift. */
export function roundCoordMm(value: number): number {
  const rounded = Math.round(value * 10_000) / 10_000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Euclidean distance between two 2D sketch points in millimetres. */
export function distanceMm(a: Vec2Mm, b: Vec2Mm): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Midpoint between two 2D sketch points in millimetres. */
export function midpointMm(a: Vec2Mm, b: Vec2Mm): Vec2Mm {
  return {
    x: roundCoordMm((a.x + b.x) / 2),
    y: roundCoordMm((a.y + b.y) / 2),
  };
}

/** Returns length in mm and angle in degrees (-180..180) from startMm to endMm. */
export function computeLineMetrics(startMm: Vec2Mm, endMm: Vec2Mm): LineMetrics {
  const dx = endMm.x - startMm.x;
  const dy = endMm.y - startMm.y;
  const lengthMm = Math.hypot(dx, dy);
  const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const angleDeg = Object.is(rawDeg, -0) ? 0 : rawDeg;
  return { lengthMm, angleDeg };
}

/** Computes a line endpoint from startMm, lengthMm, and angleDeg (degrees). */
export function computeLineEndpointFromPolar(
  startMm: Vec2Mm,
  lengthMm: number,
  angleDeg: number,
): Vec2Mm {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: roundCoordMm(startMm.x + lengthMm * Math.cos(rad)),
    y: roundCoordMm(startMm.y + lengthMm * Math.sin(rad)),
  };
}

/** Computes the 4 corners [start, adjacentX, opposite, adjacentY] of a 2-point rectangle. */
export function computeRectangleCorners(startMm: Vec2Mm, endMm: Vec2Mm): RectangleCorners {
  const p0: Vec2Mm = { x: startMm.x, y: startMm.y };
  const p1: Vec2Mm = { x: endMm.x, y: startMm.y };
  const p2: Vec2Mm = { x: endMm.x, y: endMm.y };
  const p3: Vec2Mm = { x: startMm.x, y: endMm.y };
  return {
    corners: [p0, p1, p2, p3],
    widthMm: Math.abs(endMm.x - startMm.x),
    heightMm: Math.abs(endMm.y - startMm.y),
  };
}

/** Applies typed width and/or height to a rectangle opposite corner, preserving drag sign. */
export function applyRectangleTypedSize(
  startMm: Vec2Mm,
  currentEndMm: Vec2Mm | null,
  widthMm: number | null,
  heightMm: number | null,
): Vec2Mm {
  const refEnd = currentEndMm ?? { x: startMm.x + 1, y: startMm.y + 1 };
  const signX = refEnd.x < startMm.x ? -1 : 1;
  const signY = refEnd.y < startMm.y ? -1 : 1;
  const nextX = widthMm !== null ? roundCoordMm(startMm.x + signX * Math.abs(widthMm)) : refEnd.x;
  const nextY = heightMm !== null ? roundCoordMm(startMm.y + signY * Math.abs(heightMm)) : refEnd.y;
  return { x: nextX, y: nextY };
}

/** Computes the 4 corners [BL/TL/TR/BR matching quadrant] of a center-anchored rectangle. */
export function computeCenterRectangleCorners(
  centerMm: Vec2Mm,
  cornerMm: Vec2Mm,
): RectangleCorners {
  const halfW = Math.abs(cornerMm.x - centerMm.x);
  const halfH = Math.abs(cornerMm.y - centerMm.y);
  const sx = cornerMm.x < centerMm.x ? -1 : 1;
  const sy = cornerMm.y < centerMm.y ? -1 : 1;
  const p0: Vec2Mm = {
    x: roundCoordMm(centerMm.x - sx * halfW),
    y: roundCoordMm(centerMm.y - sy * halfH),
  };
  const p1: Vec2Mm = {
    x: roundCoordMm(centerMm.x + sx * halfW),
    y: roundCoordMm(centerMm.y - sy * halfH),
  };
  const p2: Vec2Mm = {
    x: roundCoordMm(centerMm.x + sx * halfW),
    y: roundCoordMm(centerMm.y + sy * halfH),
  };
  const p3: Vec2Mm = {
    x: roundCoordMm(centerMm.x - sx * halfW),
    y: roundCoordMm(centerMm.y + sy * halfH),
  };
  return {
    corners: [p0, p1, p2, p3],
    widthMm: roundCoordMm(halfW * 2),
    heightMm: roundCoordMm(halfH * 2),
  };
}

/** Applies typed full width/height symmetrically around centerMm, returning a corner point. */
export function applyCenterRectangleTypedSize(
  centerMm: Vec2Mm,
  currentCornerMm: Vec2Mm | null,
  widthMm: number | null,
  heightMm: number | null,
): Vec2Mm {
  const ref = currentCornerMm ?? { x: centerMm.x + 1, y: centerMm.y + 1 };
  const sx = ref.x < centerMm.x ? -1 : 1;
  const sy = ref.y < centerMm.y ? -1 : 1;
  return {
    x: widthMm !== null ? roundCoordMm(centerMm.x + sx * (Math.abs(widthMm) / 2)) : ref.x,
    y: heightMm !== null ? roundCoordMm(centerMm.y + sy * (Math.abs(heightMm) / 2)) : ref.y,
  };
}

import type { Vec2Mm } from '@3da/core';

/** Linear Array of sketch geometry: a `countX` by `countY` grid of copies (original included). */
export type LinearArrayParams = {
  readonly countX: number;
  readonly spacingXMm: number;
  readonly countY: number;
  readonly spacingYMm: number;
  /** Rotation of the whole grid in the sketch plane, degrees (0 = along the sketch X axis). */
  readonly angleDeg: number;
};

/** One Array makes at most this many copies (the original is not counted). */
export const MAX_ARRAY_COPIES = 400;
export const MAX_ARRAY_COUNT = 50;

export const DEFAULT_LINEAR_ARRAY: LinearArrayParams = {
  countX: 4,
  spacingXMm: 12,
  countY: 1,
  spacingYMm: 10,
  angleDeg: 0,
};

function clampCount(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_ARRAY_COUNT, Math.max(1, Math.round(n)));
}

/** Clamps counts to 1..MAX_ARRAY_COUNT and the copy total to MAX_ARRAY_COPIES. */
export function normalizeLinearArray(params: LinearArrayParams): LinearArrayParams {
  let countX = clampCount(params.countX);
  let countY = clampCount(params.countY);
  while (countX * countY - 1 > MAX_ARRAY_COPIES) {
    if (countX >= countY) countX -= 1;
    else countY -= 1;
  }
  return {
    countX,
    countY,
    spacingXMm: Number.isFinite(params.spacingXMm) ? params.spacingXMm : 0,
    spacingYMm: Number.isFinite(params.spacingYMm) ? params.spacingYMm : 0,
    angleDeg: Number.isFinite(params.angleDeg) ? params.angleDeg : 0,
  };
}

/** Number of new copies a Linear Array makes (the original is the first grid cell). */
export function linearArrayCopyCount(params: LinearArrayParams): number {
  const p = normalizeLinearArray(params);
  return p.countX * p.countY - 1;
}

/**
 * Offsets of every copy from the original, row by row (X fastest), excluding the original at
 * (0, 0). The grid is rotated by `angleDeg` about the original.
 */
export function linearArrayOffsets(params: LinearArrayParams): Vec2Mm[] {
  const p = normalizeLinearArray(params);
  const rad = (p.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const out: Vec2Mm[] = [];
  for (let j = 0; j < p.countY; j += 1) {
    for (let i = 0; i < p.countX; i += 1) {
      if (i === 0 && j === 0) continue;
      const lx = i * p.spacingXMm;
      const ly = j * p.spacingYMm;
      out.push({ x: lx * cos - ly * sin, y: lx * sin + ly * cos });
    }
  }
  return out;
}

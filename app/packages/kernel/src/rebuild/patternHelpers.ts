import type { LinearPatternFeature, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';

export const MAX_LINEAR_PATTERN_COUNT = 200;
export const PATTERN_COMPOUND_WARNING = 'Copies do not touch; created a compound body.';

/** Computes the per-copy translation vector (in mm) for a valid LinearPatternFeature. */
export function resolvePatternStepVector(feature: LinearPatternFeature): Vec3Mm {
  if (
    !Number.isInteger(feature.count) ||
    feature.count < 2 ||
    feature.count > MAX_LINEAR_PATTERN_COUNT
  ) {
    throw new KernelError(
      'invalid-input',
      `Pattern count must be an integer between 2 and ${String(MAX_LINEAR_PATTERN_COUNT)}.`,
      feature.id,
    );
  }
  if (!Number.isFinite(feature.distanceMm) || feature.distanceMm <= 0) {
    throw new KernelError('invalid-input', 'Pattern distance must be positive.', feature.id);
  }
  const stepMm =
    feature.distanceMode === 'total'
      ? feature.distanceMm / (feature.count - 1)
      : feature.distanceMm;
  if (feature.direction.kind === 'base') {
    const sign = feature.direction.flip ? -1 : 1;
    const delta = stepMm * sign;
    return {
      x: feature.direction.axis === 'x' ? delta : 0,
      y: feature.direction.axis === 'y' ? delta : 0,
      z: feature.direction.axis === 'z' ? delta : 0,
    };
  }
  const { x, y, z } = feature.direction.dir;
  const len = Math.hypot(x, y, z);
  if (!Number.isFinite(len) || len <= 1e-9) {
    throw new KernelError('invalid-input', 'Pattern direction is zero.', feature.id);
  }
  const scale = stepMm / len;
  return { x: x * scale, y: y * scale, z: z * scale };
}

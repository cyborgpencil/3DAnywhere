import type { LinearPatternFeature, PatternDirection, Vec3, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type { BoundingBoxMm, KernelAxisFrame } from '../protocol/types';
import { MAX_LINEAR_PATTERN_COUNT } from './patternHelpers';

export type PatternInstanceTransform =
  | { readonly kind: 'translate'; readonly deltaMm: Vec3Mm }
  | {
      readonly kind: 'rotate';
      readonly angleDeg: number;
      readonly originMm: Vec3Mm;
      readonly axisDir: Vec3;
    };

function resolveDirectionStep(
  direction: PatternDirection,
  count: number,
  distanceMode: 'spacing' | 'total',
  distanceMm: number,
  featureId: string,
): Vec3Mm {
  if (!Number.isInteger(count) || count < 2 || count > MAX_LINEAR_PATTERN_COUNT) {
    throw new KernelError(
      'invalid-input',
      `Pattern count must be an integer between 2 and ${String(MAX_LINEAR_PATTERN_COUNT)}.`,
      featureId,
    );
  }
  if (!Number.isFinite(distanceMm) || distanceMm <= 0) {
    throw new KernelError('invalid-input', 'Pattern distance must be positive.', featureId);
  }
  const stepMm = distanceMode === 'total' ? distanceMm / (count - 1) : distanceMm;
  if (direction.kind === 'base') {
    const sign = direction.flip ? -1 : 1;
    const delta = stepMm * sign;
    return {
      x: direction.axis === 'x' ? delta : 0,
      y: direction.axis === 'y' ? delta : 0,
      z: direction.axis === 'z' ? delta : 0,
    };
  }
  const { x, y, z } = direction.dir;
  const len = Math.hypot(x, y, z);
  if (!Number.isFinite(len) || len <= 1e-9) {
    throw new KernelError('invalid-input', 'Pattern direction is zero.', featureId);
  }
  const scale = stepMm / len;
  return { x: x * scale, y: y * scale, z: z * scale };
}

function resolveGridTransforms(feature: LinearPatternFeature): PatternInstanceTransform[] {
  const count2 = feature.count2 ?? 2;
  const dir2 = feature.direction2;
  const dist2 = feature.distance2Mm ?? feature.distanceMm;
  const mode2 = feature.distanceMode2 ?? feature.distanceMode;
  if (!dir2) {
    throw new KernelError('invalid-input', 'Grid pattern requires a second direction.', feature.id);
  }
  if (feature.count * count2 > MAX_LINEAR_PATTERN_COUNT) {
    throw new KernelError(
      'invalid-input',
      `Grid pattern total instances cannot exceed ${String(MAX_LINEAR_PATTERN_COUNT)}.`,
      feature.id,
    );
  }
  const step1 = resolveDirectionStep(
    feature.direction,
    feature.count,
    feature.distanceMode,
    feature.distanceMm,
    feature.id,
  );
  const step2 = resolveDirectionStep(dir2, count2, mode2, dist2, feature.id);
  const out: PatternInstanceTransform[] = [];
  for (let j = 0; j < count2; j += 1) {
    for (let i = 0; i < feature.count; i += 1) {
      if (i === 0 && j === 0) continue;
      out.push({
        kind: 'translate',
        deltaMm: {
          x: step1.x * i + step2.x * j,
          y: step1.y * i + step2.y * j,
          z: step1.z * i + step2.z * j,
        },
      });
    }
  }
  return out;
}

function boxCenter(box: BoundingBoxMm): Vec3Mm {
  return {
    x: (box.min.x + box.max.x) / 2,
    y: (box.min.y + box.max.y) / 2,
    z: (box.min.z + box.max.z) / 2,
  };
}

function normalizeUnit(v: Vec3, featureId: string): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len <= 1e-9) {
    throw new KernelError('invalid-input', 'Circular pattern axis is zero.', featureId);
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function resolveCircularTransforms(
  feature: LinearPatternFeature,
  axes?: Readonly<Record<string, KernelAxisFrame>>,
  targetBox?: BoundingBoxMm,
): PatternInstanceTransform[] {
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
  const totalAngleDeg = feature.totalAngleDeg ?? 360;
  if (!Number.isFinite(totalAngleDeg) || totalAngleDeg <= 0 || totalAngleDeg > 360) {
    throw new KernelError('invalid-input', 'Pattern angle must be in (0, 360].', feature.id);
  }
  const axisSpec = feature.circularAxis ?? { kind: 'base', axis: 'z' };
  const flipSign = feature.direction.kind === 'base' && feature.direction.flip ? -1 : 1;
  let originMm: Vec3Mm;
  let axisDir: Vec3;
  if (axisSpec.kind === 'point-normal') {
    originMm = { ...axisSpec.originMm };
    axisDir = normalizeUnit(axisSpec.dir, feature.id);
  } else if (axisSpec.kind === 'axis-node') {
    const found = axes?.[axisSpec.axisId];
    originMm = found ? { ...found.originMm } : { x: 0, y: 0, z: 0 };
    axisDir = found ? normalizeUnit(found.direction, feature.id) : { x: 0, y: 0, z: 1 };
  } else {
    axisDir =
      axisSpec.axis === 'x'
        ? { x: 1, y: 0, z: 0 }
        : axisSpec.axis === 'y'
          ? { x: 0, y: 1, z: 0 }
          : { x: 0, y: 0, z: 1 };
    originMm =
      feature.centerMm !== undefined
        ? { ...feature.centerMm }
        : feature.centerMode === 'body-center' && targetBox
          ? boxCenter(targetBox)
          : { x: 0, y: 0, z: 0 };
  }
  const effDir =
    flipSign === -1
      ? {
          x: axisDir.x === 0 ? 0 : -axisDir.x,
          y: axisDir.y === 0 ? 0 : -axisDir.y,
          z: axisDir.z === 0 ? 0 : -axisDir.z,
        }
      : axisDir;
  const angleMode = feature.angleMode ?? 'total';
  const stepDeg =
    angleMode === 'spacing'
      ? totalAngleDeg
      : totalAngleDeg >= 360 - 1e-5
        ? 360 / feature.count
        : totalAngleDeg / Math.max(1, feature.count - 1);
  if (stepDeg * (feature.count - 1) > 360 + 1e-3) {
    throw new KernelError('invalid-input', 'Total angle span exceeds 360°.', feature.id);
  }
  const out: PatternInstanceTransform[] = [];
  for (let i = 1; i < feature.count; i += 1) {
    out.push({ kind: 'rotate', angleDeg: stepDeg * i, originMm, axisDir: effDir });
  }
  return out;
}

/** Resolves all copy transforms `(1 .. N-1)` for Linear, Grid, or Circular pattern features. */
export function resolvePatternInstanceTransforms(
  feature: LinearPatternFeature,
  axes?: Readonly<Record<string, KernelAxisFrame>>,
  targetBox?: BoundingBoxMm,
): PatternInstanceTransform[] {
  const arr = feature.arrangement ?? 'linear';
  if (arr === 'grid') return resolveGridTransforms(feature);
  if (arr === 'circular') return resolveCircularTransforms(feature, axes, targetBox);
  const step = resolveDirectionStep(
    feature.direction,
    feature.count,
    feature.distanceMode,
    feature.distanceMm,
    feature.id,
  );
  const out: PatternInstanceTransform[] = [];
  for (let i = 1; i < feature.count; i += 1) {
    out.push({
      kind: 'translate',
      deltaMm: { x: step.x * i, y: step.y * i, z: step.z * i },
    });
  }
  return out;
}

/** Applies a pattern transform (translation or Rodrigues rotation) to a 3D point. */
export function transformPointByPattern(p: Vec3Mm, t: PatternInstanceTransform): Vec3Mm {
  if (t.kind === 'translate') {
    return { x: p.x + t.deltaMm.x, y: p.y + t.deltaMm.y, z: p.z + t.deltaMm.z };
  }
  const rad = (t.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const k = t.axisDir;
  const vx = p.x - t.originMm.x;
  const vy = p.y - t.originMm.y;
  const vz = p.z - t.originMm.z;
  const dot = k.x * vx + k.y * vy + k.z * vz;
  const cx = k.y * vz - k.z * vy;
  const cy = k.z * vx - k.x * vz;
  const cz = k.x * vy - k.y * vx;
  return {
    x: t.originMm.x + vx * cos + cx * sin + k.x * dot * (1 - cos),
    y: t.originMm.y + vy * cos + cy * sin + k.y * dot * (1 - cos),
    z: t.originMm.z + vz * cos + cz * sin + k.z * dot * (1 - cos),
  };
}

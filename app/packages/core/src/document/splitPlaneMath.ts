import type { BasePlaneName, Vec3, Vec3Mm } from './types';

/** Maximum tilt angle (degrees) along either local axis of a cutting plane. */
export const SPLIT_TILT_MAX_DEG = 85;

/** Orthonormal world-space cutting plane frame with origin and basis vectors. */
export type SplitPlaneBasis = {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function cleanZero(n: number): number {
  return n === 0 ? 0 : n;
}

function normalizeVec3(v: Vec3, fallback: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len <= 1e-12 || !Number.isFinite(len)) return fallback;
  return {
    x: cleanZero(v.x / len),
    y: cleanZero(v.y / len),
    z: cleanZero(v.z / len),
  };
}

function rotateAroundUnitAxis(v: Vec3, axis: Vec3, rad: number): Vec3 {
  if (Math.abs(rad) <= 1e-12) return v;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const axv = cross(axis, v);
  const adotv = dot(axis, v);
  return {
    x: v.x * c + axv.x * s + axis.x * adotv * (1 - c),
    y: v.y * c + axv.y * s + axis.y * adotv * (1 - c),
    z: v.z * c + axv.z * s + axis.z * adotv * (1 - c),
  };
}

/** Clamps a Split cutting-plane tilt angle in degrees to `[-SPLIT_TILT_MAX_DEG, SPLIT_TILT_MAX_DEG]`. */
export function clampSplitTiltDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return Math.max(-SPLIT_TILT_MAX_DEG, Math.min(SPLIT_TILT_MAX_DEG, deg));
}

/** Canonical world-space plane basis for a base plane (`XY`, `XZ`, or `YZ`), matching OCCT split orientation. */
export function baseSplitPlaneBasis(plane: BasePlaneName): SplitPlaneBasis {
  if (plane === 'XY') {
    return {
      originMm: { x: 0, y: 0, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 1, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
    };
  }
  if (plane === 'XZ') {
    return {
      originMm: { x: 0, y: 0, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 0, z: -1 },
      normal: { x: 0, y: 1, z: 0 },
    };
  }
  return {
    originMm: { x: 0, y: 0, z: 0 },
    xAxis: { x: 0, y: 1, z: 0 },
    yAxis: { x: 0, y: 0, z: 1 },
    normal: { x: 1, y: 0, z: 0 },
  };
}

/** Builds an orthonormal `SplitPlaneBasis` from a planar face frame (`originMm`, `normal`, `xAxis`). */
export function faceSplitPlaneBasis(plane: {
  readonly originMm: Vec3Mm;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
}): SplitPlaneBasis {
  const normal = normalizeVec3(plane.normal, { x: 0, y: 0, z: 1 });
  const rawX = normalizeVec3(plane.xAxis, { x: 1, y: 0, z: 0 });
  const fallbackX: Vec3 =
    Math.abs(dot(normal, { x: 1, y: 0, z: 0 })) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const candidateX = Math.abs(dot(rawX, normal)) > 0.999 ? fallbackX : rawX;
  const yAxis = normalizeVec3(cross(normal, candidateX), { x: 0, y: 1, z: 0 });
  const xAxis = normalizeVec3(cross(yAxis, normal), { x: 1, y: 0, z: 0 });
  return {
    originMm: { ...plane.originMm },
    normal,
    xAxis,
    yAxis,
  };
}

/**
 * Translates `base` along `base.normal` by `offsetMm`, then tilts around `base.xAxis` (`tiltUDeg`)
 * followed by the rotated local Y axis (`tiltVDeg`).
 */
export function computeSplitPlaneFrame(
  base: SplitPlaneBasis,
  offsetMm: number,
  tiltUDeg = 0,
  tiltVDeg = 0,
): SplitPlaneBasis {
  const safeOffset = Number.isFinite(offsetMm) ? offsetMm : 0;
  const originMm: Vec3Mm = {
    x: base.originMm.x + base.normal.x * safeOffset,
    y: base.originMm.y + base.normal.y * safeOffset,
    z: base.originMm.z + base.normal.z * safeOffset,
  };
  const radU = (clampSplitTiltDeg(tiltUDeg) * Math.PI) / 180;
  const radV = (clampSplitTiltDeg(tiltVDeg) * Math.PI) / 180;

  const yAfterU = rotateAroundUnitAxis(base.yAxis, base.xAxis, radU);
  const nAfterU = rotateAroundUnitAxis(base.normal, base.xAxis, radU);

  const xAfterV = rotateAroundUnitAxis(base.xAxis, yAfterU, radV);
  const nAfterV = rotateAroundUnitAxis(nAfterU, yAfterU, radV);

  const normal = normalizeVec3(nAfterV, base.normal);
  const yAxis = normalizeVec3(cross(normal, xAfterV), yAfterU);
  const xAxis = normalizeVec3(cross(yAxis, normal), xAfterV);
  return { originMm, normal, xAxis, yAxis };
}

/** Returns the normal offset (rounded to 0.01 mm) that places `base` through the bounding-box midpoint. */
export function computeBodyMidpointOffsetMm(
  box: { readonly min: Vec3Mm; readonly max: Vec3Mm },
  base: SplitPlaneBasis,
): number {
  const cx = (box.min.x + box.max.x) * 0.5;
  const cy = (box.min.y + box.max.y) * 0.5;
  const cz = (box.min.z + box.max.z) * 0.5;
  const raw = dot(
    { x: cx - base.originMm.x, y: cy - base.originMm.y, z: cz - base.originMm.z },
    base.normal,
  );
  return Math.round(raw * 100) / 100;
}

/** Orthogonally projects `point` onto the plane `(planeOrigin, planeNormal)`. */
export function projectPointOntoPlane(
  point: Vec3Mm,
  planeOrigin: Vec3Mm,
  planeNormal: Vec3,
): Vec3Mm {
  const n = normalizeVec3(planeNormal, { x: 0, y: 0, z: 1 });
  const dist = dot(
    { x: point.x - planeOrigin.x, y: point.y - planeOrigin.y, z: point.z - planeOrigin.z },
    n,
  );
  return {
    x: point.x - n.x * dist,
    y: point.y - n.y * dist,
    z: point.z - n.z * dist,
  };
}

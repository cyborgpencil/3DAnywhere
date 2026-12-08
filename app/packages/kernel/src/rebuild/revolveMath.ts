import type { RevolveFeature, Vec2Mm, Vec3, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type {
  BoundingBoxMm,
  KernelProfile2D,
  ProfileContourMm,
  ProfileHoleMm,
  ProfileLoopMm,
} from '../protocol/types';

export type RevolveBasis = {
  readonly origin: Vec3Mm;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly normal: Vec3;
};

export type ResolvedRevolveAxis = {
  readonly origin3D: Vec3Mm;
  readonly dir3D: Vec3;
  readonly effDir: Vec3;
  readonly centroid3D: Vec3Mm;
  readonly centroidRadiusMm: number;
  readonly areaMm2: number;
  readonly planeNormal: Vec3;
};

export type ResolvedRevolveSweep = {
  readonly startOffsetDeg: number;
  readonly totalSweepDeg: number;
  readonly isFull: boolean;
};

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (v: Vec3, s: number): Vec3 => ({ x: v.x * s, y: v.y * s, z: v.z * s });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function resolveRevolveBasis(profile: KernelProfile2D): RevolveBasis {
  const origin = profile.planeOriginMm ?? { x: 0, y: 0, z: 0 };
  const normal = normalize(profile.planeNormal ?? { x: 0, y: 0, z: 1 });
  const xAxis = normalize(profile.planeXAxis ?? { x: 1, y: 0, z: 0 });
  const yAxis = normalize(cross(normal, xAxis));
  return { origin, xAxis, yAxis, normal };
}

export function sketchPtToWorld(pt: Vec2Mm, basis: RevolveBasis): Vec3Mm {
  return add(basis.origin, add(scale(basis.xAxis, pt.x), scale(basis.yAxis, pt.y)));
}

function profileLoopsOf(profile: KernelProfile2D): readonly ProfileLoopMm[] {
  if (profile.loopsMm !== undefined && profile.loopsMm.length > 0) {
    return profile.loopsMm;
  }
  return [
    {
      pointsMm: [
        { x: profile.boundsMm.minX, y: profile.boundsMm.minY },
        { x: profile.boundsMm.maxX, y: profile.boundsMm.minY },
        { x: profile.boundsMm.maxX, y: profile.boundsMm.maxY },
        { x: profile.boundsMm.minX, y: profile.boundsMm.maxY },
      ],
    },
  ];
}

function normalizeHole(hole: ProfileHoleMm): ProfileContourMm {
  return Array.isArray(hole) ? { pointsMm: hole } : (hole as ProfileContourMm);
}

function contourSamplePoints(contour: ProfileContourMm): Vec2Mm[] {
  const segs = contour.segmentsMm;
  if (segs?.length === 1 && segs[0]?.kind === 'circle') {
    const { centerMm, radiusMm } = segs[0];
    const pts: Vec2Mm[] = [];
    for (let i = 0; i < 16; i += 1) {
      const a = (Math.PI * 2 * i) / 16;
      pts.push({
        x: centerMm.x + Math.cos(a) * radiusMm,
        y: centerMm.y + Math.sin(a) * radiusMm,
      });
    }
    return pts;
  }
  return [...contour.pointsMm];
}

function contourAreaAndMoment(contour: ProfileContourMm): {
  area: number;
  cxSum: number;
  cySum: number;
} {
  const segs = contour.segmentsMm;
  if (segs?.length === 1 && segs[0]?.kind === 'circle') {
    const { centerMm, radiusMm } = segs[0];
    const area = Math.PI * radiusMm * radiusMm;
    return { area, cxSum: area * centerMm.x, cySum: area * centerMm.y };
  }
  const pts = contour.pointsMm;
  let signed2 = 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    const c = a.x * b.y - b.x * a.y;
    signed2 += c;
    mx += (a.x + b.x) * c;
    my += (a.y + b.y) * c;
  }
  const area = Math.abs(signed2) / 2;
  if (area < 1e-9) return { area: 0, cxSum: 0, cySum: 0 };
  const sign = signed2 >= 0 ? 1 : -1;
  return {
    area,
    cxSum: (mx / 6) * sign,
    cySum: (my / 6) * sign,
  };
}

function computeProfileAreaAndCentroid2D(profile: KernelProfile2D): {
  areaMm2: number;
  centroid2D: Vec2Mm;
} {
  let netArea = 0;
  let sumX = 0;
  let sumY = 0;
  for (const loop of profileLoopsOf(profile)) {
    const outer = contourAreaAndMoment(loop);
    netArea += outer.area;
    sumX += outer.cxSum;
    sumY += outer.cySum;
    for (const rawHole of loop.holesMm ?? []) {
      const hole = contourAreaAndMoment(normalizeHole(rawHole));
      netArea -= hole.area;
      sumX -= hole.cxSum;
      sumY -= hole.cySum;
    }
  }
  if (netArea > 1e-9) {
    return { areaMm2: netArea, centroid2D: { x: sumX / netArea, y: sumY / netArea } };
  }
  return {
    areaMm2: Math.max(0, profile.areaMm2 ?? 0),
    centroid2D: {
      x: (profile.boundsMm.minX + profile.boundsMm.maxX) / 2,
      y: (profile.boundsMm.minY + profile.boundsMm.maxY) / 2,
    },
  };
}

function resolveRawAxis(
  feature: RevolveFeature,
  profile: KernelProfile2D,
  basis: RevolveBasis,
): { readonly origin3D: Vec3Mm; readonly dir3D: Vec3 } {
  if (feature.axis.kind === 'base') {
    const dirs: Record<'x' | 'y' | 'z', Vec3> = {
      x: { x: 1, y: 0, z: 0 },
      y: { x: 0, y: 1, z: 0 },
      z: { x: 0, y: 0, z: 1 },
    };
    return { origin3D: { x: 0, y: 0, z: 0 }, dir3D: dirs[feature.axis.axis] };
  }
  if (feature.axis.kind !== 'line') {
    throw new KernelError('not-found', 'Revolve construction axis was not resolved.', feature.id);
  }
  const line = profile.axisLinesMm?.[feature.axis.entityId];
  if (!line) {
    throw new KernelError(
      'not-found',
      `Revolve axis line "${feature.axis.entityId}" was not found in the sketch.`,
      feature.id,
    );
  }
  const a = sketchPtToWorld(line.startMm, basis);
  const b = sketchPtToWorld(line.endMm, basis);
  const delta = sub(b, a);
  if (Math.hypot(delta.x, delta.y, delta.z) <= 1e-6) {
    throw new KernelError('invalid-input', 'Revolve axis line has zero length.', feature.id);
  }
  return { origin3D: a, dir3D: normalize(delta) };
}

function assertAxisNotCrossingProfile(
  featureId: string,
  profile: KernelProfile2D,
  basis: RevolveBasis,
  origin3D: Vec3Mm,
  effDir: Vec3,
): void {
  const coplanar = Math.abs(dot(sub(origin3D, basis.origin), basis.normal)) <= 1e-4;
  if (!coplanar) return;
  const inPlanePerp = normalize(cross(basis.normal, effDir));
  let minDist = Infinity;
  let maxDist = -Infinity;
  let maxAbs = 0;
  for (const loop of profileLoopsOf(profile)) {
    const contours: ProfileContourMm[] = [loop, ...(loop.holesMm ?? []).map(normalizeHole)];
    for (const c of contours) {
      for (const pt of contourSamplePoints(c)) {
        const d = dot(sub(sketchPtToWorld(pt, basis), origin3D), inPlanePerp);
        if (d < minDist) minDist = d;
        if (d > maxDist) maxDist = d;
        const absD = Math.abs(d);
        if (absD > maxAbs) maxAbs = absD;
      }
    }
  }
  if (minDist < -1e-4 && maxDist > 1e-4) {
    throw new KernelError('invalid-input', 'Profile cannot cross the revolve axis.', featureId);
  }
  if (maxAbs < 1e-6) {
    throw new KernelError('invalid-input', 'Profile lies entirely on the revolve axis.', featureId);
  }
}

/** Resolves the 3D axis, checks coplanar crossing, and computes the Pappus centroid radius. */
export function resolveRevolveAxis3D(
  feature: RevolveFeature,
  profile: KernelProfile2D,
): ResolvedRevolveAxis {
  if (!profile.closed || profile.surface === true) {
    throw new KernelError('invalid-input', 'Revolve requires a closed profile.', feature.id);
  }
  const basis = resolveRevolveBasis(profile);
  const { origin3D, dir3D } = resolveRawAxis(feature, profile, basis);
  const normalDot = Math.abs(dot(dir3D, basis.normal));
  if (normalDot > 1e-4) {
    const msg =
      normalDot > 1 - 1e-4
        ? 'Revolve axis cannot be perpendicular to the sketch plane.'
        : 'Revolve axis must lie in or parallel to the sketch plane.';
    throw new KernelError('invalid-input', msg, feature.id);
  }
  const effDir = feature.flip ? scale(dir3D, -1) : dir3D;
  assertAxisNotCrossingProfile(feature.id, profile, basis, origin3D, effDir);
  const { areaMm2, centroid2D } = computeProfileAreaAndCentroid2D(profile);
  const centroid3D = sketchPtToWorld(centroid2D, basis);
  const toCentroid = sub(centroid3D, origin3D);
  const radial = sub(toCentroid, scale(effDir, dot(toCentroid, effDir)));
  const centroidRadiusMm = Math.hypot(radial.x, radial.y, radial.z);
  return {
    origin3D,
    dir3D,
    effDir,
    centroid3D,
    centroidRadiusMm,
    areaMm2,
    planeNormal: basis.normal,
  };
}

/** Resolves start angle offset and positive sweep angle (degrees) around `effDir`. */
export function resolveRevolveSweep(feature: RevolveFeature): ResolvedRevolveSweep {
  if (feature.angleMode === 'full') {
    return { startOffsetDeg: 0, totalSweepDeg: 360, isFull: true };
  }
  if (feature.angleMode === 'one-side') {
    if (!Number.isFinite(feature.angleDeg) || feature.angleDeg <= 0 || feature.angleDeg > 360) {
      throw new KernelError(
        'invalid-input',
        'Revolve angle must be between 0° and 360°.',
        feature.id,
      );
    }
    const isFull = feature.angleDeg >= 360 - 1e-6;
    return {
      startOffsetDeg: 0,
      totalSweepDeg: isFull ? 360 : feature.angleDeg,
      isFull,
    };
  }
  const a1 = feature.angleDeg;
  const a2 = feature.angle2Deg ?? 0;
  const total = a1 + a2;
  if (
    !Number.isFinite(a1) ||
    !Number.isFinite(a2) ||
    a1 < 0 ||
    a2 < 0 ||
    total <= 0 ||
    total > 360
  ) {
    throw new KernelError(
      'invalid-input',
      'Two-sided revolve angles must be non-negative and total at most 360°.',
      feature.id,
    );
  }
  const isFull = total >= 360 - 1e-6;
  return {
    startOffsetDeg: isFull ? 0 : -a2,
    totalSweepDeg: isFull ? 360 : total,
    isFull,
  };
}

/** Rotates vector `v` around unit vector `unitAxis` by `angleRad` (right-hand rule). */
export function rotateVectorAroundAxis(v: Vec3, unitAxis: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const kCrossV = cross(unitAxis, v);
  const kDotV = dot(unitAxis, v);
  return add(add(scale(v, c), scale(kCrossV, s)), scale(unitAxis, kDotV * (1 - c)));
}

/** Rotates point `pt` around an axis `(axisOrigin, unitAxis)` by `angleRad`. */
export function rotatePointAroundAxis(
  pt: Vec3Mm,
  axisOrigin: Vec3Mm,
  unitAxis: Vec3,
  angleRad: number,
): Vec3Mm {
  return add(axisOrigin, rotateVectorAroundAxis(sub(pt, axisOrigin), unitAxis, angleRad));
}

/** Computes a bounding box for a revolved profile by sampling its loops around the sweep. */
export function computeRevolveBoundingBox(
  profile: KernelProfile2D,
  axis: ResolvedRevolveAxis,
  sweep: ResolvedRevolveSweep,
): BoundingBoxMm {
  const basis = resolveRevolveBasis(profile);
  const pts3D: Vec3Mm[] = [];
  for (const loop of profileLoopsOf(profile)) {
    for (const pt of contourSamplePoints(loop)) {
      pts3D.push(sketchPtToWorld(pt, basis));
    }
  }
  const steps = Math.max(8, Math.ceil((sweep.totalSweepDeg / 360) * 32));
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i <= steps; i += 1) {
    const deg = sweep.startOffsetDeg + (sweep.totalSweepDeg * i) / steps;
    const rad = (deg * Math.PI) / 180;
    for (const pt of pts3D) {
      const r = rotatePointAroundAxis(pt, axis.origin3D, axis.effDir, rad);
      if (r.x < minX) minX = r.x;
      if (r.y < minY) minY = r.y;
      if (r.z < minZ) minZ = r.z;
      if (r.x > maxX) maxX = r.x;
      if (r.y > maxY) maxY = r.y;
      if (r.z > maxZ) maxZ = r.z;
    }
  }
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
}

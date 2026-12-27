import {
  addAxisCommand,
  addPlaneCommand,
  addPointCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createSketchCommand,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type ScanTransform,
  type Vec2Mm,
  type Vec3,
} from '@3da/core';
import { Vector3 } from 'three';
import {
  fitPlaneFromPoints,
  symmetricEigen3x3,
  buildCovarianceFromPoints,
  toV3,
} from './scanAlignmentMath';
import {
  fitCircle2D,
  makeBasisFromNormal,
  makeSeededRng,
  sampleCloudPointsForFit,
} from './scanPrimitivesMath';
import type { ScanPointCloudData } from './scanTypes';

export type PrimitiveFitOptions = {
  readonly toleranceMm?: number | undefined;
  readonly triangleFilter?: ReadonlySet<number> | undefined;
  readonly iterations?: number | undefined;
};

export type FittedPlanePrimitive = {
  readonly kind: 'plane';
  readonly originMm: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly inlierPct: number;
  readonly inlierCount: number;
};

export type FittedCylinderPrimitive = {
  readonly kind: 'cylinder';
  readonly originMm: Vec3;
  readonly axis: Vec3;
  readonly radiusMm: number;
  readonly diameterMm: number;
  readonly heightMm: number;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly inlierPct: number;
  readonly inlierCount: number;
};

export type FittedCirclePrimitive = {
  readonly kind: 'circle';
  readonly centerMm: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly radiusMm: number;
  readonly diameterMm: number;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly inlierPct: number;
  readonly inlierCount: number;
};

export type FittedPrimitive =
  FittedPlanePrimitive | FittedCylinderPrimitive | FittedCirclePrimitive;

/** Fits a plane primitive to a scan or selection set using RANSAC + PCA refinement. */
export function fitPrimitivePlane(
  cloud: ScanPointCloudData,
  transform?: ScanTransform,
  opts?: PrimitiveFitOptions,
): FittedPlanePrimitive {
  const pts = sampleCloudPointsForFit(cloud, transform, opts?.triangleFilter).map((s) => s.point);
  if (pts.length < 3) throw new Error('Need at least 3 points to fit a plane.');
  const tol = opts?.toleranceMm ?? 0.5;
  const iters = opts?.iterations ?? 120;
  const rng = makeSeededRng(101);
  let bestInliers: Vec3[] = [];
  for (let i = 0; i < iters; i += 1) {
    const p0 = pts[Math.floor(rng() * pts.length)];
    const p1 = pts[Math.floor(rng() * pts.length)];
    const p2 = pts[Math.floor(rng() * pts.length)];
    if (!p0 || !p1 || !p2) continue;
    const n = new Vector3().crossVectors(toV3(p1).sub(toV3(p0)), toV3(p2).sub(toV3(p0)));
    if (n.lengthSq() < 1e-8) continue;
    n.normalize();
    const inliers: Vec3[] = [];
    for (const p of pts) {
      if (Math.abs((p.x - p0.x) * n.x + (p.y - p0.y) * n.y + (p.z - p0.z) * n.z) <= tol) {
        inliers.push(p);
      }
    }
    if (inliers.length > bestInliers.length) bestInliers = inliers;
  }
  const refSet = bestInliers.length >= 3 ? bestInliers : pts;
  const fit = fitPlaneFromPoints(refSet);
  const basis = makeBasisFromNormal(fit.normal);
  let sumSq = 0;
  let maxErr = 0;
  for (const p of refSet) {
    const d = Math.abs(
      (p.x - fit.origin.x) * basis.normal.x +
        (p.y - fit.origin.y) * basis.normal.y +
        (p.z - fit.origin.z) * basis.normal.z,
    );
    sumSq += d * d;
    if (d > maxErr) maxErr = d;
  }
  return {
    kind: 'plane',
    originMm: fit.origin,
    normal: basis.normal,
    xAxis: basis.xAxis,
    rmsErrorMm: Math.sqrt(sumSq / refSet.length),
    maxErrorMm: maxErr,
    inlierPct: (refSet.length / pts.length) * 100,
    inlierCount: refSet.length,
  };
}

function evalCylinderCandidate(
  pts: readonly Vec3[],
  axis: Vector3,
  tol: number,
): {
  readonly center: Vec3;
  readonly radiusMm: number;
  readonly inliers: readonly Vec3[];
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly heightMm: number;
} | null {
  const basis = makeBasisFromNormal({ x: axis.x, y: axis.y, z: axis.z });
  const proj: Vec2Mm[] = pts.map((p) => ({
    x: p.x * basis.xAxis.x + p.y * basis.xAxis.y + p.z * basis.xAxis.z,
    y: p.x * basis.yAxis.x + p.y * basis.yAxis.y + p.z * basis.yAxis.z,
  }));
  const circle = fitCircle2D(proj);
  if (!circle || circle.radiusMm < 0.05 || !Number.isFinite(circle.radiusMm)) return null;
  const inliers: Vec3[] = [];
  let minH = Number.POSITIVE_INFINITY;
  let maxH = Number.NEGATIVE_INFINITY;
  let sumSq = 0;
  let maxErr = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p2 = proj[i];
    const p3 = pts[i];
    if (!p2 || !p3) continue;
    const err = Math.abs(
      Math.hypot(p2.x - circle.center.x, p2.y - circle.center.y) - circle.radiusMm,
    );
    if (err <= tol) {
      inliers.push(p3);
      const h = p3.x * axis.x + p3.y * axis.y + p3.z * axis.z;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
      sumSq += err * err;
      if (err > maxErr) maxErr = err;
    }
  }
  if (inliers.length < 4) return null;
  const midH = (minH + maxH) * 0.5;
  const center: Vec3 = {
    x: circle.center.x * basis.xAxis.x + circle.center.y * basis.yAxis.x + midH * axis.x,
    y: circle.center.x * basis.xAxis.y + circle.center.y * basis.yAxis.y + midH * axis.y,
    z: circle.center.x * basis.xAxis.z + circle.center.y * basis.yAxis.z + midH * axis.z,
  };
  return {
    center,
    radiusMm: circle.radiusMm,
    inliers,
    rmsErrorMm: Math.sqrt(sumSq / inliers.length),
    maxErrorMm: maxErr,
    heightMm: Math.max(0, maxH - minH),
  };
}

/**
 * Fits a cylinder primitive using PCA principal axis + RANSAC axis candidates (world/normal-pair)
 * refined by 2D perpendicular Gauss-Newton circle fit.
 */
export function fitPrimitiveCylinder(
  cloud: ScanPointCloudData,
  transform?: ScanTransform,
  opts?: PrimitiveFitOptions,
): FittedCylinderPrimitive {
  const sampled = sampleCloudPointsForFit(cloud, transform, opts?.triangleFilter);
  const pts = sampled.map((s) => s.point);
  if (pts.length < 6) throw new Error('Need at least 6 points to fit a cylinder.');
  const tol = opts?.toleranceMm ?? 0.5;
  const { cov } = buildCovarianceFromPoints(pts);
  const eig = symmetricEigen3x3(cov);
  const candidates: Vector3[] = [
    ...eig.vectors,
    new Vector3(0, 0, 1),
    new Vector3(0, 1, 0),
    new Vector3(1, 0, 0),
  ];
  const withNormals = sampled.filter((s) => s.normal);
  const rng = makeSeededRng(202);
  for (let i = 0; i < 40 && withNormals.length >= 2; i += 1) {
    const a = withNormals[Math.floor(rng() * withNormals.length)]?.normal;
    const b = withNormals[Math.floor(rng() * withNormals.length)]?.normal;
    if (!a || !b) continue;
    const cross = new Vector3().crossVectors(toV3(a), toV3(b));
    if (cross.lengthSq() > 0.04) candidates.push(cross.normalize());
  }

  let best: ReturnType<typeof evalCylinderCandidate> = null;
  let bestAxis = new Vector3(0, 0, 1);
  for (const ax of candidates) {
    const cand = evalCylinderCandidate(pts, ax.clone().normalize(), tol);
    if (!cand) continue;
    if (
      !best ||
      cand.inliers.length > best.inliers.length ||
      (cand.inliers.length === best.inliers.length && cand.rmsErrorMm < best.rmsErrorMm)
    ) {
      best = cand;
      bestAxis = ax.clone().normalize();
    }
  }
  if (!best) throw new Error('Could not fit a cylinder within the current tolerance.');
  return {
    kind: 'cylinder',
    originMm: best.center,
    axis: { x: bestAxis.x, y: bestAxis.y, z: bestAxis.z },
    radiusMm: best.radiusMm,
    diameterMm: best.radiusMm * 2,
    heightMm: best.heightMm,
    rmsErrorMm: best.rmsErrorMm,
    maxErrorMm: best.maxErrorMm,
    inlierPct: (best.inliers.length / pts.length) * 100,
    inlierCount: best.inliers.length,
  };
}

/** Fits a 3D circle primitive via best-fit plane projection + Gauss-Newton 2D circle fit. */
export function fitPrimitiveCircle(
  cloud: ScanPointCloudData,
  transform?: ScanTransform,
  opts?: PrimitiveFitOptions,
): FittedCirclePrimitive {
  const pts = sampleCloudPointsForFit(cloud, transform, opts?.triangleFilter).map((s) => s.point);
  if (pts.length < 3) throw new Error('Need at least 3 points to fit a circle.');
  const plane = fitPlaneFromPoints(pts);
  const basis = makeBasisFromNormal(plane.normal);
  const proj: Vec2Mm[] = pts.map((p) => {
    const dx = p.x - plane.origin.x;
    const dy = p.y - plane.origin.y;
    const dz = p.z - plane.origin.z;
    return {
      x: dx * basis.xAxis.x + dy * basis.xAxis.y + dz * basis.xAxis.z,
      y: dx * basis.yAxis.x + dy * basis.yAxis.y + dz * basis.yAxis.z,
    };
  });
  const circle = fitCircle2D(proj);
  if (!circle) throw new Error('Selected points do not form a valid circle.');
  const tol = opts?.toleranceMm ?? 0.5;
  let inliers = 0;
  for (const p of proj) {
    if (
      Math.abs(Math.hypot(p.x - circle.center.x, p.y - circle.center.y) - circle.radiusMm) <= tol
    ) {
      inliers += 1;
    }
  }
  const centerMm: Vec3 = {
    x: plane.origin.x + circle.center.x * basis.xAxis.x + circle.center.y * basis.yAxis.x,
    y: plane.origin.y + circle.center.x * basis.xAxis.y + circle.center.y * basis.yAxis.y,
    z: plane.origin.z + circle.center.x * basis.xAxis.z + circle.center.y * basis.yAxis.z,
  };
  return {
    kind: 'circle',
    centerMm,
    normal: basis.normal,
    xAxis: basis.xAxis,
    radiusMm: circle.radiusMm,
    diameterMm: circle.radiusMm * 2,
    rmsErrorMm: circle.rmsErrorMm,
    maxErrorMm: circle.maxErrorMm,
    inlierPct: (inliers / pts.length) * 100,
    inlierCount: inliers,
  };
}

/** Emits a fixed native Parts `PlaneNode` plus linked `scan-primitive` metadata. */
export function buildPrimitivePlaneCommands(
  doc: ProjectDocument,
  scanId: NodeId,
  fit: FittedPlanePrimitive,
  nextId: IdGenerator,
  name = 'Fitted Plane',
): { readonly commands: readonly Command[]; readonly planeId: NodeId } {
  const planeId = nextId();
  return {
    planeId,
    commands: [
      addPlaneCommand({
        id: planeId,
        kind: 'plane',
        name,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        originMm: fit.originMm,
        normal: fit.normal,
        xAxis: fit.xAxis,
        source: { kind: 'free' },
        fixedPlacement: true,
      }),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-primitive-plane',
        name,
        scanId,
        suppressed: false,
        params: { planeId, rmsErrorMm: fit.rmsErrorMm, inlierPct: fit.inlierPct },
      }),
    ],
  };
}

/** Emits native Parts `AxisNode` + `PointNode` from a fitted cylinder primitive. */
export function buildPrimitiveCylinderCommands(
  doc: ProjectDocument,
  scanId: NodeId,
  fit: FittedCylinderPrimitive,
  nextId: IdGenerator,
  name = 'Fitted Cylinder',
): { readonly commands: readonly Command[]; readonly axisId: NodeId; readonly pointId: NodeId } {
  const axisId = nextId();
  const pointId = nextId();
  const endPt: Vec3 = {
    x: fit.originMm.x + fit.axis.x * Math.max(10, fit.heightMm),
    y: fit.originMm.y + fit.axis.y * Math.max(10, fit.heightMm),
    z: fit.originMm.z + fit.axis.z * Math.max(10, fit.heightMm),
  };
  return {
    axisId,
    pointId,
    commands: [
      addAxisCommand({
        id: axisId,
        kind: 'axis',
        name: `${name} Axis`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        originMm: fit.originMm,
        direction: fit.axis,
        source: { kind: 'two-points', pointA: fit.originMm, pointB: endPt },
      }),
      addPointCommand({
        id: pointId,
        kind: 'point',
        name: `${name} Center`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        positionMm: fit.originMm,
        source: { kind: 'coordinates', positionMm: fit.originMm },
      }),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-primitive-cylinder',
        name,
        scanId,
        suppressed: false,
        params: {
          axisId,
          pointId,
          radiusMm: fit.radiusMm,
          diameterMm: fit.diameterMm,
          rmsErrorMm: fit.rmsErrorMm,
          inlierPct: fit.inlierPct,
        },
      }),
    ],
  };
}

/** Emits a native Parts `PlaneNode` + circle `SketchNode` + diameter dimension from a fitted circle. */
export function buildPrimitiveCircleCommands(
  doc: ProjectDocument,
  scanId: NodeId,
  fit: FittedCirclePrimitive,
  nextId: IdGenerator,
  name = 'Fitted Circle',
): { readonly commands: readonly Command[]; readonly sketchId: NodeId; readonly planeId: NodeId } {
  const planeId = nextId();
  const sketchId = nextId();
  const centerId = nextId();
  const circleId = nextId();
  const dimId = nextId();
  return {
    planeId,
    sketchId,
    commands: [
      addPlaneCommand({
        id: planeId,
        kind: 'plane',
        name: `${name} Plane`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        originMm: fit.centerMm,
        normal: fit.normal,
        xAxis: fit.xAxis,
        source: { kind: 'free' },
        fixedPlacement: true,
      }),
      createSketchCommand({
        id: sketchId,
        name: `${name} Sketch`,
        parentId: doc.activeComponentId,
        planeId,
        activate: false,
      }),
      addSketchEntityCommand(sketchId, {
        id: centerId,
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand(sketchId, {
        id: circleId,
        kind: 'circle',
        centerPointId: centerId,
        diameterMm: fit.diameterMm,
        construction: false,
      }),
      addSketchDimensionCommand(sketchId, {
        id: dimId,
        kind: 'diameter',
        entityIds: [circleId],
        value: fit.diameterMm,
        locked: true,
        reference: false,
        labelOffsetMm: { x: fit.radiusMm + 4, y: 4 },
      }),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-primitive-circle',
        name,
        scanId,
        suppressed: false,
        params: {
          planeId,
          sketchId,
          diameterMm: fit.diameterMm,
          rmsErrorMm: fit.rmsErrorMm,
          inlierPct: fit.inlierPct,
        },
      }),
    ],
  };
}

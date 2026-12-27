import {
  addPlaneCommand,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type ScanTransform,
  type Vec3,
} from '@3da/core';
import { Vector3 } from 'three';
import { buildScanMeshBvh } from './scanSketch3dSnap';
import {
  adjustSymmetryPlane,
  buildMirroredOverlayMesh,
  computeWorldCentroid,
  makePlaneFrameFromNormal,
  reflectPointAcrossPlane,
  sampleSymmetryPoints,
  type SymmetryEvalOptions,
  type SymmetryPlaneResult,
  type SymmetryPlaneSpec,
  type SymmetrySeedMode,
} from './scanSymmetryMath';
import type { ScanPointCloudData } from './scanTypes';

export {
  adjustSymmetryPlane,
  buildMirroredOverlayMesh,
  reflectPointAcrossPlane,
  type SymmetryEvalOptions,
  type SymmetryPlaneResult,
  type SymmetryPlaneSpec,
  type SymmetrySeedMode,
};

/** Seeds a symmetry plane from world axis (X/Y/Z), 3 picked points, or a 2-pt view-normal line. */
export function seedSymmetryPlane(
  cloud: ScanPointCloudData,
  transform: ScanTransform | undefined,
  seed: {
    readonly mode: SymmetrySeedMode;
    readonly points?: readonly Vec3[] | undefined;
    readonly viewNormal?: Vec3 | undefined;
  },
  triangleFilter?: ReadonlySet<number>,
): SymmetryPlaneSpec {
  if (seed.mode === 'X' || seed.mode === 'Y' || seed.mode === 'Z') {
    const centroid = computeWorldCentroid(cloud, transform, triangleFilter);
    const n: Vec3 =
      seed.mode === 'X'
        ? { x: 1, y: 0, z: 0 }
        : seed.mode === 'Y'
          ? { x: 0, y: 1, z: 0 }
          : { x: 0, y: 0, z: 1 };
    return makePlaneFrameFromNormal(centroid, n);
  }
  const pts = seed.points ?? [];
  if (seed.mode === 'three-points') {
    const [p0, p1, p2] = pts;
    if (!p0 || !p1 || !p2) {
      throw new Error('Pick 3 points to define a symmetry plane.');
    }
    const e1 = new Vector3(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
    const e2 = new Vector3(p2.x - p0.x, p2.y - p0.y, p2.z - p0.z);
    const n = new Vector3().crossVectors(e1, e2);
    if (n.lengthSq() < 1e-8) {
      throw new Error('Selected symmetry points are collinear. Spread them apart.');
    }
    const mid: Vec3 = {
      x: (p0.x + p1.x + p2.x) / 3,
      y: (p0.y + p1.y + p2.y) / 3,
      z: (p0.z + p1.z + p2.z) / 3,
    };
    return makePlaneFrameFromNormal(mid, { x: n.x, y: n.y, z: n.z });
  }
  const [a, b] = pts;
  if (!a || !b) {
    throw new Error('Pick 2 points to draw a symmetry line.');
  }
  const dir = new Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
  if (dir.lengthSq() < 1e-8) {
    throw new Error('Symmetry line points are too close together.');
  }
  const vn = seed.viewNormal ?? { x: 0, y: -1, z: 0 };
  let n = new Vector3().crossVectors(dir, new Vector3(vn.x, vn.y, vn.z));
  if (n.lengthSq() < 1e-8) {
    n = new Vector3().crossVectors(dir, new Vector3(0, 0, 1));
  }
  if (n.lengthSq() < 1e-8) {
    n = new Vector3().crossVectors(dir, new Vector3(1, 0, 0));
  }
  const mid: Vec3 = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5 };
  return makePlaneFrameFromNormal(mid, { x: n.x, y: n.y, z: n.z });
}

function measureReflectedStats(
  samples: readonly Vec3[],
  plane: SymmetryPlaneSpec,
  tolMm: number,
  closestDist: (pt: Vec3) => number,
): {
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly withinTolerancePct: number;
} {
  if (samples.length === 0) return { rmsErrorMm: 0, maxErrorMm: 0, withinTolerancePct: 100 };
  let sumSq = 0;
  let maxErr = 0;
  let inTol = 0;
  for (const s of samples) {
    const d = closestDist(reflectPointAcrossPlane(s, plane));
    sumSq += d * d;
    if (d > maxErr) maxErr = d;
    if (d <= tolMm) inTol += 1;
  }
  return {
    rmsErrorMm: Math.sqrt(sumSq / samples.length),
    maxErrorMm: maxErr,
    withinTolerancePct: (inTol / samples.length) * 100,
  };
}

function buildDistEvaluator(
  cloud: ScanPointCloudData,
  transform: ScanTransform | undefined,
): { readonly dist: (pt: Vec3) => number; readonly dispose: () => void } {
  if (cloud.mesh && cloud.mesh.indices.length >= 3) {
    const bvhHandle = buildScanMeshBvh(cloud.mesh, transform);
    const target = { point: new Vector3(), distance: 0, faceIndex: 0 };
    const q = new Vector3();
    return {
      dist: (pt) => {
        q.set(pt.x, pt.y, pt.z);
        const hit = bvhHandle.bvh.closestPointToPoint(q, target);
        return hit ? hit.distance : 0;
      },
      dispose: () => undefined,
    };
  }
  const allPts = sampleSymmetryPoints(cloud, transform, undefined, 400);
  return {
    dist: (pt) => {
      let bestSq = Number.POSITIVE_INFINITY;
      for (const p of allPts) {
        const dx = p.x - pt.x;
        const dy = p.y - pt.y;
        const dz = p.z - pt.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestSq) bestSq = dSq;
      }
      return Number.isFinite(bestSq) ? Math.sqrt(bestSq) : 0;
    },
    dispose: () => undefined,
  };
}

/** Evaluates symmetry error (RMS, max, % within tolerance) and optional mirrored overlay mesh. */
export function evaluateSymmetryPlane(
  cloud: ScanPointCloudData,
  transform: ScanTransform | undefined,
  plane: SymmetryPlaneSpec,
  opts?: SymmetryEvalOptions,
): SymmetryPlaneResult {
  const tolMm = opts?.toleranceMm ?? 0.5;
  const maxSamples = opts?.maxSamples ?? 320;
  const samples = sampleSymmetryPoints(cloud, transform, opts?.triangleFilter, maxSamples);
  const evaluator = buildDistEvaluator(cloud, transform);
  let stats;
  try {
    stats = measureReflectedStats(samples, plane, tolMm, evaluator.dist);
  } finally {
    evaluator.dispose();
  }
  const mirroredMesh = opts?.includeMirroredMesh
    ? buildMirroredOverlayMesh(cloud, transform, plane, tolMm)
    : null;
  return {
    plane,
    rmsErrorMm: stats.rmsErrorMm,
    maxErrorMm: stats.maxErrorMm,
    withinTolerancePct: stats.withinTolerancePct,
    toleranceMm: tolMm,
    sampleCount: samples.length,
    iterations: 0,
    selectionDriven: Boolean(opts?.triangleFilter && opts.triangleFilter.size > 0),
    mirroredMesh,
  };
}

function tryCoordinateSteps(
  samples: readonly Vec3[],
  plane: SymmetryPlaneSpec,
  curCost: number,
  stepOff: number,
  stepDeg: number,
  tolMm: number,
  distFn: (pt: Vec3) => number,
): { readonly plane: SymmetryPlaneSpec; readonly cost: number; readonly improved: boolean } {
  const candidates: SymmetryPlaneSpec[] = [
    adjustSymmetryPlane(plane, stepOff, 0, 0),
    adjustSymmetryPlane(plane, -stepOff, 0, 0),
    adjustSymmetryPlane(plane, 0, stepDeg, 0),
    adjustSymmetryPlane(plane, 0, -stepDeg, 0),
    adjustSymmetryPlane(plane, 0, 0, stepDeg),
    adjustSymmetryPlane(plane, 0, 0, -stepDeg),
  ];
  let bestPlane = plane;
  let bestCost = curCost;
  for (const cand of candidates) {
    const cost = measureReflectedStats(samples, cand, tolMm, distFn).rmsErrorMm;
    if (cost < bestCost - 1e-5) {
      bestCost = cost;
      bestPlane = cand;
    }
  }
  return { plane: bestPlane, cost: bestCost, improved: bestPlane !== plane };
}

/**
 * Optimizes a symmetry plane over offset + orthogonal tilts minimizing reflected BVH RMS error.
 * Keeps scan geometry untouched (reference plane only).
 */
export function optimizeSymmetryPlane(
  cloud: ScanPointCloudData,
  transform: ScanTransform | undefined,
  initialPlane: SymmetryPlaneSpec,
  opts?: SymmetryEvalOptions,
): SymmetryPlaneResult {
  const tolMm = opts?.toleranceMm ?? 0.5;
  const maxSamples = opts?.maxSamples ?? 320;
  const samples = sampleSymmetryPoints(cloud, transform, opts?.triangleFilter, maxSamples);
  const evaluator = buildDistEvaluator(cloud, transform);
  const b = cloud.boundsMm;
  const span = Math.max(4, b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ);
  let plane = initialPlane;
  let stepOff = span * 0.08;
  let stepDeg = 6;
  let iterations = 0;
  let stats;
  try {
    let curCost = measureReflectedStats(samples, plane, tolMm, evaluator.dist).rmsErrorMm;
    for (let iter = 0; iter < 24; iter += 1) {
      iterations = iter + 1;
      const step = tryCoordinateSteps(
        samples,
        plane,
        curCost,
        stepOff,
        stepDeg,
        tolMm,
        evaluator.dist,
      );
      if (step.improved) {
        plane = step.plane;
        curCost = step.cost;
      } else {
        stepOff *= 0.5;
        stepDeg *= 0.5;
        if (stepOff < 0.02 && stepDeg < 0.08) break;
      }
    }
    stats = measureReflectedStats(samples, plane, tolMm, evaluator.dist);
  } finally {
    evaluator.dispose();
  }
  const mirroredMesh = opts?.includeMirroredMesh
    ? buildMirroredOverlayMesh(cloud, transform, plane, tolMm)
    : null;
  return {
    plane,
    rmsErrorMm: stats.rmsErrorMm,
    maxErrorMm: stats.maxErrorMm,
    withinTolerancePct: stats.withinTolerancePct,
    toleranceMm: tolMm,
    sampleCount: samples.length,
    iterations,
    selectionDriven: Boolean(opts?.triangleFilter && opts.triangleFilter.size > 0),
    mirroredMesh,
  };
}

/** Emits a native fixed Parts `PlaneNode` plus linked `scan-symmetry-plane` RE history record. */
export function buildSymmetryDatumPlaneCommands(
  doc: ProjectDocument,
  scanId: NodeId,
  result: SymmetryPlaneResult,
  nextId: IdGenerator,
  name = 'Symmetry Plane',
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
        originMm: result.plane.originMm,
        normal: result.plane.normal,
        xAxis: result.plane.xAxis,
        source: { kind: 'free' },
        fixedPlacement: true,
      }),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-symmetry-plane',
        name,
        scanId,
        suppressed: false,
        params: {
          planeId,
          rmsErrorMm: Number(result.rmsErrorMm.toFixed(4)),
          maxErrorMm: Number(result.maxErrorMm.toFixed(4)),
          withinTolerancePct: Number(result.withinTolerancePct.toFixed(1)),
          selectionDriven: result.selectionDriven,
        },
      }),
    ],
  };
}

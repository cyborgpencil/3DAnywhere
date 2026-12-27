import {
  addSketchEntityCommand,
  createSketchCommand,
  upsertScanReFeatureCommand,
  type Command,
  type NodeId,
  type ProjectDocument,
  type ScanTransform,
  type SketchEntity,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { BufferAttribute, BufferGeometry, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { transformPositionsByScan } from './scanAlignmentMath';
import type {
  Scan3DSketchFitResult,
  Scan3DSketchPoint,
  Scan3DSketchSnapOptions,
  Scan3DSnapMode,
} from './scanSurfaceTypes';
import type { ScanMeshData } from './scanTypes';

export type ScanMeshBvhHandle = {
  readonly bvh: MeshBVH;
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
};

/** Builds a `three-mesh-bvh` spatial index over a world-transformed scan mesh. */
export function buildScanMeshBvh(mesh: ScanMeshData, transform?: ScanTransform): ScanMeshBvhHandle {
  const positions = transformPositionsByScan(mesh.positions, transform);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  const bvh = new MeshBVH(geometry);
  return { bvh, positions, indices: mesh.indices };
}

function triangleNormalAt(handle: ScanMeshBvhHandle, faceIndex: number): Vec3 {
  const i0 = (handle.indices[faceIndex * 3] ?? 0) * 3;
  const i1 = (handle.indices[faceIndex * 3 + 1] ?? 0) * 3;
  const i2 = (handle.indices[faceIndex * 3 + 2] ?? 0) * 3;
  const p = handle.positions;
  const ax = (p[i1] ?? 0) - (p[i0] ?? 0);
  const ay = (p[i1 + 1] ?? 0) - (p[i0 + 1] ?? 0);
  const az = (p[i1 + 2] ?? 0) - (p[i0 + 2] ?? 0);
  const bx = (p[i2] ?? 0) - (p[i0] ?? 0);
  const by = (p[i2 + 1] ?? 0) - (p[i0 + 1] ?? 0);
  const bz = (p[i2 + 2] ?? 0) - (p[i0 + 2] ?? 0);
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  return len > 1e-10 ? { x: nx / len, y: ny / len, z: nz / len } : { x: 0, y: 0, z: 1 };
}

/** Snaps a single 3D point onto a scan mesh using closest-point BVH, normal ray, or off. */
export function snapPointToMeshBvh(
  handle: ScanMeshBvhHandle,
  queryPt: Vec3Mm,
  rayDir: Vec3 | undefined,
  mode: Scan3DSnapMode,
): {
  readonly point: Vec3Mm;
  readonly normal?: Vec3 | undefined;
  readonly distanceMm: number;
  readonly snapped: boolean;
} {
  if (mode === 'off') {
    return { point: { x: queryPt.x, y: queryPt.y, z: queryPt.z }, distanceMm: 0, snapped: false };
  }
  const qv = new Vector3(queryPt.x, queryPt.y, queryPt.z);
  if (mode === 'normal-ray') {
    const dir = rayDir
      ? new Vector3(rayDir.x, rayDir.y, rayDir.z)
      : (() => {
          const hit = handle.bvh.closestPointToPoint(qv, {
            point: new Vector3(),
            distance: 0,
            faceIndex: 0,
          });
          if (!hit) return new Vector3(0, 0, -1);
          const n = triangleNormalAt(handle, hit.faceIndex);
          return new Vector3(-n.x, -n.y, -n.z);
        })();
    if (dir.lengthSq() < 1e-10) {
      return { point: { x: queryPt.x, y: queryPt.y, z: queryPt.z }, distanceMm: 0, snapped: false };
    }
    dir.normalize();
    const hit = handle.bvh.raycastFirst(new Ray(qv, dir), 2);
    if (!hit) {
      // Per F4.1 spec: ray miss leaves the point unchanged for extending past scan edges.
      return { point: { x: queryPt.x, y: queryPt.y, z: queryPt.z }, distanceMm: 0, snapped: false };
    }
    return {
      point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
      normal:
        hit.faceIndex !== undefined && hit.faceIndex !== null
          ? triangleNormalAt(handle, hit.faceIndex)
          : undefined,
      distanceMm: hit.distance,
      snapped: true,
    };
  }
  const target = { point: new Vector3(), distance: 0, faceIndex: 0 };
  const hit = handle.bvh.closestPointToPoint(qv, target);
  if (!hit) {
    return { point: { x: queryPt.x, y: queryPt.y, z: queryPt.z }, distanceMm: 0, snapped: false };
  }
  return {
    point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
    normal: triangleNormalAt(handle, hit.faceIndex),
    distanceMm: hit.distance,
    snapped: true,
  };
}

/** Convenience wrapper snapping a single 3D point directly from a scan mesh + transform. */
export function snapPointToScanMesh(
  mesh: ScanMeshData,
  transform: ScanTransform | undefined,
  queryPt: Vec3Mm,
  rayDir: Vec3 | undefined,
  mode: Scan3DSnapMode,
) {
  return snapPointToMeshBvh(buildScanMeshBvh(mesh, transform), queryPt, rayDir, mode);
}

function dist3(a: Vec3Mm, b: Vec3Mm): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function pointToSegmentDist3(p: Vec3Mm, a: Vec3Mm, b: Vec3Mm): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const vz = b.z - a.z;
  const lenSq = vx * vx + vy * vy + vz * vz;
  if (lenSq <= 1e-12) return dist3(p, a);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy + (p.z - a.z) * vz) / lenSq),
  );
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy), p.z - (a.z + t * vz));
}

function douglasPeucker3D(pts: readonly Vec3Mm[], tolMm: number): Vec3Mm[] {
  if (pts.length <= 2 || tolMm <= 0) return pts.map((p) => ({ ...p }));
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return [];
  let maxDist = -1;
  let maxIdx = 0;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i];
    if (!p) continue;
    const d = pointToSegmentDist3(p, first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist <= tolMm) return [{ ...first }, { ...last }];
  const left = douglasPeucker3D(pts.slice(0, maxIdx + 1), tolMm);
  const right = douglasPeucker3D(pts.slice(maxIdx), tolMm);
  return [...left.slice(0, -1), ...right];
}

function resamplePolyline3D(pts: readonly Vec3Mm[], spacingMm: number, closed: boolean): Vec3Mm[] {
  if (pts.length < 2 || spacingMm <= 1e-4) return pts.map((p) => ({ ...p }));
  const seq = closed ? [...pts, pts[0] as Vec3Mm] : pts;
  const out: Vec3Mm[] = [{ ...(seq[0] as Vec3Mm) }];
  let carry = 0;
  for (let i = 0; i + 1 < seq.length; i += 1) {
    const a = seq[i] as Vec3Mm;
    const b = seq[i + 1] as Vec3Mm;
    const segLen = dist3(a, b);
    if (segLen <= 1e-6) continue;
    let d = spacingMm - carry;
    while (d <= segLen) {
      const t = d / segLen;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
      d += spacingMm;
    }
    carry = segLen - (d - spacingMm);
  }
  if (!closed) {
    const last = seq[seq.length - 1] as Vec3Mm;
    const tail = out[out.length - 1];
    if (!tail || dist3(tail, last) > spacingMm * 0.25) out.push({ ...last });
  }
  return out;
}

/** Snaps, resamples, simplifies, and evaluates a 3D stroke over a scan mesh. */
export function snapStrokeToScanMesh(
  mesh: ScanMeshData,
  transform: ScanTransform | undefined,
  rawWorldPts: readonly Vec3Mm[],
  opts: Scan3DSketchSnapOptions,
): Scan3DSketchFitResult {
  if (rawWorldPts.length === 0) {
    return {
      points: [],
      resampledCurve: [],
      maxDistMm: 0,
      rmsDistMm: 0,
      withinTolPct: 100,
      closed: opts.closed,
      mode: opts.mode,
    };
  }
  const handle = opts.mode === 'off' ? null : buildScanMeshBvh(mesh, transform);
  const initial = rawWorldPts.map((pt) =>
    handle ? snapPointToMeshBvh(handle, pt, undefined, opts.mode).point : { ...pt },
  );
  const simplified = douglasPeucker3D(initial, opts.simplifyTolMm);
  const resampled = resamplePolyline3D(simplified, opts.resampleSpacingMm, opts.closed);
  const tol = Math.max(0.001, opts.toleranceMm);

  let maxDistMm = 0;
  let sumSq = 0;
  let passCount = 0;
  const resampledCurve: Vec3Mm[] = [];
  for (const pt of resampled) {
    if (!handle) {
      resampledCurve.push({ ...pt });
      passCount += 1;
      continue;
    }
    const snap = snapPointToMeshBvh(handle, pt, undefined, opts.mode);
    const d = pointDistanceToClosest(handle, snap.point);
    resampledCurve.push(snap.point);
    if (d > maxDistMm) maxDistMm = d;
    sumSq += d * d;
    if (d <= tol) passCount += 1;
  }

  const points: Scan3DSketchPoint[] = simplified.map((pt, idx) => {
    if (!handle) {
      return { id: `p${String(idx + 1)}`, point: pt, distanceMm: 0, snapped: false, pass: true };
    }
    const snap = snapPointToMeshBvh(handle, pt, undefined, opts.mode);
    const d = pointDistanceToClosest(handle, snap.point);
    return {
      id: `p${String(idx + 1)}`,
      point: snap.point,
      normal: snap.normal,
      distanceMm: d,
      snapped: snap.snapped,
      pass: d <= tol,
    };
  });

  const count = resampledCurve.length;
  return {
    points,
    resampledCurve,
    maxDistMm,
    rmsDistMm: count > 0 ? Math.sqrt(sumSq / count) : 0,
    withinTolPct: count > 0 ? (passCount / count) * 100 : 100,
    closed: opts.closed,
    mode: opts.mode,
  };
}

function pointDistanceToClosest(handle: ScanMeshBvhHandle, pt: Vec3Mm): number {
  const hit = handle.bvh.closestPointToPoint(new Vector3(pt.x, pt.y, pt.z), {
    point: new Vector3(),
    distance: 0,
    faceIndex: 0,
  });
  return hit ? hit.distance : 0;
}

/** Measures unsigned distances from world points to a scan mesh using BVH closest-point. */
export function evaluatePointsDistanceToMesh(
  mesh: ScanMeshData,
  transform: ScanTransform | undefined,
  points: readonly Vec3Mm[],
  toleranceMm: number,
): {
  readonly distancesMm: readonly number[];
  readonly maxDistMm: number;
  readonly rmsDistMm: number;
  readonly withinTolPct: number;
} {
  if (points.length === 0) {
    return { distancesMm: [], maxDistMm: 0, rmsDistMm: 0, withinTolPct: 100 };
  }
  const handle = buildScanMeshBvh(mesh, transform);
  const tol = Math.max(0.001, toleranceMm);
  const distancesMm: number[] = [];
  let maxDistMm = 0;
  let sumSq = 0;
  let passCount = 0;
  for (const pt of points) {
    const d = pointDistanceToClosest(handle, pt);
    distancesMm.push(d);
    if (d > maxDistMm) maxDistMm = d;
    sumSq += d * d;
    if (d <= tol) passCount += 1;
  }
  return {
    distancesMm,
    maxDistMm,
    rmsDistMm: Math.sqrt(sumSq / points.length),
    withinTolPct: (passCount / points.length) * 100,
  };
}

/**
 * Emits commands creating a native `space: '3d'` `SketchNode` with `SketchPointEntity` +
 * `SketchSplineEntity` and a linked `scan-3d-sketch` RE feature record.
 */
export function buildSnapped3DSketchCommands(
  doc: ProjectDocument,
  points: readonly Vec3Mm[],
  closed: boolean,
  scanId: NodeId,
  nextId: () => NodeId,
  opts?: {
    readonly name?: string;
    readonly snapMode?: Scan3DSnapMode;
    readonly featureId?: NodeId;
  },
): {
  readonly commands: readonly Command[];
  readonly sketchId: NodeId;
  readonly featureId: NodeId;
} {
  const sketchId = nextId();
  const featureId = opts?.featureId ?? nextId();
  const name =
    opts?.name ??
    `Scan 3D Sketch ${String(Object.values(doc.nodes).filter((n) => n.kind === 'sketch' && n.space === '3d').length + 1)}`;
  const commands: Command[] = [
    createSketchCommand({
      id: sketchId,
      parentId: doc.activeComponentId,
      space: '3d',
      name,
      activate: false,
    }),
  ];
  const ptIds: NodeId[] = [];
  for (const pt of points) {
    const id = nextId();
    ptIds.push(id);
    const entity: SketchEntity = {
      id,
      kind: 'point',
      xMm: pt.x,
      yMm: pt.y,
      zMm: pt.z,
      construction: false,
    };
    commands.push(addSketchEntityCommand(sketchId, entity));
  }
  if (ptIds.length >= 2) {
    const controlPointIds = closed && ptIds.length >= 3 ? [...ptIds, ptIds[0] as NodeId] : ptIds;
    commands.push(
      addSketchEntityCommand(sketchId, {
        id: nextId(),
        kind: 'spline',
        controlPointIds,
        curveMode: 'through',
        construction: false,
      }),
    );
  }
  commands.push(
    upsertScanReFeatureCommand({
      id: featureId,
      kind: 'scan-3d-sketch',
      name,
      scanId,
      suppressed: false,
      params: {
        sketchId,
        closed,
        snapMode: opts?.snapMode ?? 'closest',
        pointCount: points.length,
      },
    }),
  );
  return { commands, sketchId, featureId };
}

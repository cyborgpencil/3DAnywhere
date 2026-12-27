import type { ScanTransform, Vec3, Vec3Mm } from '@3da/core';
import { BufferGeometry, Float32BufferAttribute, Ray, Uint32BufferAttribute, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { transformPositionsByScan } from './scanAlignment';
import { scalePointCloudData } from './scanParsers';
import type { ScanPointCloudData } from './scanTypes';

export type ScanMeasureToolKind = 'distance' | 'angle' | 'radius' | 'gap';

export type ScanSurfacePick = {
  readonly pointWorldMm: Vec3Mm;
  readonly normalWorld?: Vec3 | undefined;
  readonly distance: number;
  readonly hitKind: 'mesh' | 'point';
};

export type ScanDistanceMeasurement = {
  readonly distanceMm: number;
  readonly deltaMm: Vec3Mm;
  readonly midpointMm: Vec3Mm;
};

export type ScanAngleMeasurement = {
  readonly angleDeg: number;
  readonly supplementDeg: number;
};

export type ScanCircleMeasurement = {
  readonly centerMm: Vec3Mm;
  readonly normal: Vec3;
  readonly radiusMm: number;
  readonly diameterMm: number;
};

export type ScanGapMeasurement = {
  readonly minGapMm: number;
  readonly maxGapMm: number;
  readonly meanGapMm: number;
  readonly pointAMm: Vec3Mm;
  readonly pointBMm: Vec3Mm;
  readonly sampleCount: number;
};

export type PinnedScanMeasurement = {
  readonly id: string;
  readonly kind: ScanMeasureToolKind;
  readonly label: string;
  readonly valueMmOrDeg: number;
  readonly anchorMm: Vec3Mm;
  readonly pointsMm: readonly Vec3Mm[];
  readonly radiusMm?: number | undefined;
};

function buildWorldMeshBvh(
  cloud: ScanPointCloudData,
  transform?: ScanTransform,
): {
  readonly bvh: MeshBVH;
  readonly worldPositions: Float32Array;
  readonly geometry: BufferGeometry;
} | null {
  if (!cloud.mesh || cloud.mesh.indices.length < 3 || cloud.mesh.positions.length < 9) {
    return null;
  }
  const worldPositions = transformPositionsByScan(cloud.mesh.positions, transform);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(worldPositions, 3));
  geometry.setIndex(new Uint32BufferAttribute(cloud.mesh.indices, 1));
  const bvh = new MeshBVH(geometry);
  return { bvh, worldPositions, geometry };
}

/** Raycasts against a transformed scan mesh via BVH, falling back to closest cloud point. */
export function pickScanSurfacePoint(
  cloud: ScanPointCloudData,
  transform: ScanTransform | undefined,
  rayOrigin: Vec3,
  rayDir: Vec3,
  pointPickRadiusMm = 3.0,
): ScanSurfacePick | null {
  const dir = new Vector3(rayDir.x, rayDir.y, rayDir.z);
  if (dir.lengthSq() < 1e-12) return null;
  dir.normalize();
  const origin = new Vector3(rayOrigin.x, rayOrigin.y, rayOrigin.z);
  const ray = new Ray(origin, dir);

  const built = buildWorldMeshBvh(cloud, transform);
  if (built) {
    const hit = built.bvh.raycastFirst(ray);
    built.geometry.dispose();
    if (hit) {
      return {
        pointWorldMm: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
        normalWorld: hit.face
          ? { x: hit.face.normal.x, y: hit.face.normal.y, z: hit.face.normal.z }
          : undefined,
        distance: hit.distance,
        hitKind: 'mesh',
      };
    }
  }

  // Point-cloud fallback: closest point to ray within `pointPickRadiusMm`.
  const worldPts = transformPositionsByScan(cloud.positions, transform);
  const n = Math.floor(worldPts.length / 3);
  const stride = Math.max(1, Math.floor(n / 20_000));
  const r2Max = pointPickRadiusMm * pointPickRadiusMm;
  let bestT = Infinity;
  let bestPt: Vec3Mm | null = null;
  const pt = new Vector3();
  const rel = new Vector3();
  for (let i = 0; i < n; i += stride) {
    pt.set(worldPts[i * 3] ?? 0, worldPts[i * 3 + 1] ?? 0, worldPts[i * 3 + 2] ?? 0);
    rel.subVectors(pt, origin);
    const t = rel.dot(dir);
    if (t < 0 || t >= bestT) continue;
    const perpSq = rel.lengthSq() - t * t;
    if (perpSq <= r2Max) {
      bestT = t;
      bestPt = { x: pt.x, y: pt.y, z: pt.z };
    }
  }
  return bestPt ? { pointWorldMm: bestPt, distance: bestT, hitKind: 'point' } : null;
}

/** Measures Euclidean distance, component deltas, and midpoint between two 3D points (mm). */
export function measureDistance3D(a: Vec3, b: Vec3): ScanDistanceMeasurement {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  return {
    distanceMm: Math.hypot(dx, dy, dz),
    deltaMm: { x: dx, y: dy, z: dz },
    midpointMm: { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5 },
  };
}

/** Measures the interior angle at `vertex` formed by rays `vertex->a` and `vertex->c`. */
export function measureAngle3D(a: Vec3, vertex: Vec3, c: Vec3): ScanAngleMeasurement {
  const u = new Vector3(a.x - vertex.x, a.y - vertex.y, a.z - vertex.z);
  const v = new Vector3(c.x - vertex.x, c.y - vertex.y, c.z - vertex.z);
  if (u.lengthSq() < 1e-10 || v.lengthSq() < 1e-10) {
    throw new Error('Pick 3 distinct points to measure an angle.');
  }
  const cos = Math.max(-1, Math.min(1, u.normalize().dot(v.normalize())));
  const angleDeg = (Math.acos(cos) * 180) / Math.PI;
  return { angleDeg, supplementDeg: 180 - angleDeg };
}

/** Fits the exact 3D circumcircle passing through three non-collinear points. */
export function measureCircleFrom3Points(a: Vec3, b: Vec3, c: Vec3): ScanCircleMeasurement {
  const pA = new Vector3(a.x, a.y, a.z);
  const ab = new Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
  const ac = new Vector3(c.x - a.x, c.y - a.y, c.z - a.z);
  const cross = new Vector3().crossVectors(ab, ac);
  const denom = 2 * cross.lengthSq();
  if (denom < 1e-9) {
    throw new Error('Selected circle points are collinear. Pick points spread around the arc.');
  }
  const abLenSq = ab.lengthSq();
  const acLenSq = ac.lengthSq();
  const term1 = new Vector3().crossVectors(cross, ab).multiplyScalar(acLenSq);
  const term2 = new Vector3().crossVectors(ac, cross).multiplyScalar(abLenSq);
  const offset = term1.add(term2).divideScalar(denom);
  const center = pA.clone().add(offset);
  const radiusMm = offset.length();
  const normal = cross.normalize();
  return {
    centerMm: { x: center.x, y: center.y, z: center.z },
    normal: { x: normal.x, y: normal.y, z: normal.z },
    radiusMm,
    diameterMm: radiusMm * 2,
  };
}

/** Measures the minimum gap from a single world-space point to a scan via BVH or point scan. */
export function measurePointToScanGap(
  pointWorldMm: Vec3,
  targetCloud: ScanPointCloudData,
  targetTransform?: ScanTransform,
): { readonly distanceMm: number; readonly closestPointMm: Vec3Mm } {
  const q = new Vector3(pointWorldMm.x, pointWorldMm.y, pointWorldMm.z);
  const built = buildWorldMeshBvh(targetCloud, targetTransform);
  if (built) {
    const res = built.bvh.closestPointToPoint(q);
    built.geometry.dispose();
    if (res) {
      return {
        distanceMm: res.distance,
        closestPointMm: { x: res.point.x, y: res.point.y, z: res.point.z },
      };
    }
  }
  const pts = transformPositionsByScan(targetCloud.positions, targetTransform);
  const n = Math.floor(pts.length / 3);
  if (n === 0) {
    throw new Error('Target scan has no geometry to measure against.');
  }
  let bestD2 = Infinity;
  let bestIdx = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = (pts[i * 3] ?? 0) - q.x;
    const dy = (pts[i * 3 + 1] ?? 0) - q.y;
    const dz = (pts[i * 3 + 2] ?? 0) - q.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  return {
    distanceMm: Math.sqrt(bestD2),
    closestPointMm: {
      x: pts[bestIdx * 3] ?? 0,
      y: pts[bestIdx * 3 + 1] ?? 0,
      z: pts[bestIdx * 3 + 2] ?? 0,
    },
  };
}

/** Measures min/max/mean gap between two scans in world space using BVH closest-point queries. */
export function measureScanGap(
  cloudA: ScanPointCloudData,
  transformA: ScanTransform | undefined,
  cloudB: ScanPointCloudData,
  transformB: ScanTransform | undefined,
  maxSamples = 800,
): ScanGapMeasurement {
  const ptsA = transformPositionsByScan(cloudA.mesh?.positions ?? cloudA.positions, transformA);
  const nA = Math.floor(ptsA.length / 3);
  if (nA === 0) throw new Error('Source scan has no points for gap analysis.');
  const stride = Math.max(1, Math.floor(nA / Math.max(1, maxSamples)));
  const builtB = buildWorldMeshBvh(cloudB, transformB);
  const ptsB = builtB ? null : transformPositionsByScan(cloudB.positions, transformB);
  const nB = ptsB ? Math.floor(ptsB.length / 3) : 0;
  if (!builtB && nB === 0) throw new Error('Target scan has no points for gap analysis.');

  let minGap = Infinity;
  let maxGap = 0;
  let sumGap = 0;
  let count = 0;
  let pointAMm: Vec3Mm = { x: 0, y: 0, z: 0 };
  let pointBMm: Vec3Mm = { x: 0, y: 0, z: 0 };
  const q = new Vector3();

  for (let i = 0; i < nA; i += stride) {
    q.set(ptsA[i * 3] ?? 0, ptsA[i * 3 + 1] ?? 0, ptsA[i * 3 + 2] ?? 0);
    let dist = Infinity;
    let bx = 0;
    let by = 0;
    let bz = 0;
    if (builtB) {
      const hit = builtB.bvh.closestPointToPoint(q);
      if (hit) {
        dist = hit.distance;
        bx = hit.point.x;
        by = hit.point.y;
        bz = hit.point.z;
      }
    } else if (ptsB) {
      const strideB = Math.max(1, Math.floor(nB / 2000));
      let bestD2 = Infinity;
      for (let j = 0; j < nB; j += strideB) {
        const px = ptsB[j * 3] ?? 0;
        const py = ptsB[j * 3 + 1] ?? 0;
        const pz = ptsB[j * 3 + 2] ?? 0;
        const d2 = (px - q.x) ** 2 + (py - q.y) ** 2 + (pz - q.z) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bx = px;
          by = py;
          bz = pz;
        }
      }
      dist = Math.sqrt(bestD2);
    }
    if (!Number.isFinite(dist)) continue;
    sumGap += dist;
    count += 1;
    if (dist > maxGap) maxGap = dist;
    if (dist < minGap) {
      minGap = dist;
      pointAMm = { x: q.x, y: q.y, z: q.z };
      pointBMm = { x: bx, y: by, z: bz };
    }
  }
  builtB?.geometry.dispose();
  if (count === 0) throw new Error('Could not compute gap between selected scans.');
  return {
    minGapMm: minGap,
    maxGapMm: maxGap,
    meanGapMm: sumGap / count,
    pointAMm,
    pointBMm,
    sampleCount: count,
  };
}

/** Computes a uniform caliper calibration factor from a measured span and a known reading (mm). */
export function computeCaliperScaleFactor(
  measuredMm: number,
  knownCaliperMm: number,
): { readonly factor: number; readonly deltaPct: number } {
  if (!Number.isFinite(measuredMm) || measuredMm <= 1e-4) {
    throw new Error('Measured distance must be greater than 0 mm.');
  }
  if (!Number.isFinite(knownCaliperMm) || knownCaliperMm <= 1e-4) {
    throw new Error('Caliper reading must be greater than 0 mm.');
  }
  const factor = knownCaliperMm / measuredMm;
  if (!Number.isFinite(factor) || factor <= 1e-4 || factor > 1e4) {
    throw new Error('Calibration factor is out of supported range.');
  }
  return { factor, deltaPct: (factor - 1) * 100 };
}

/** Rescales a scan working copy by the caliper factor without mutating the original buffer. */
export function applyCaliperCalibrationToCloud(
  cloud: ScanPointCloudData,
  factor: number,
): ScanPointCloudData {
  return scalePointCloudData(cloud, factor);
}

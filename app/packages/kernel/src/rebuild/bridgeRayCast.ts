import type { NodeId, Vec3, Vec3Mm } from '@3da/core';
import type { BridgeRayHitInfo, BridgeSelfIntersectionInfo } from '../protocol/types';
import { flipSupportDirection, supportDirectionVector } from './bridgeDirections';

export { flipSupportDirection, supportDirectionVector };

/** Tolerance (mm) used to decide if a sketch node lies on a solid surface or curved cylinder chord. */
export const BRIDGE_SURFACE_TOL_MM = 0.15;

export type RaycastMeshInput = {
  readonly positions: ArrayLike<number>;
  readonly indices: ArrayLike<number>;
  readonly normals?: ArrayLike<number> | undefined;
};

/** Fast axis-aligned bounding-box broadphase expanded by `tolMm` around `point`. */
export function isPointInExpandedBox(
  point: Vec3Mm,
  box: { readonly min: Vec3Mm; readonly max: Vec3Mm },
  tolMm = BRIDGE_SURFACE_TOL_MM,
): boolean {
  return (
    point.x >= box.min.x - tolMm &&
    point.x <= box.max.x + tolMm &&
    point.y >= box.min.y - tolMm &&
    point.y <= box.max.y + tolMm &&
    point.z >= box.min.z - tolMm &&
    point.z <= box.max.z + tolMm
  );
}

export type RayTriangleHit = {
  readonly t: number;
  readonly pointMm: Vec3Mm;
  readonly normal: Vec3;
  readonly entering: boolean;
};

function normalizeVec3(v: Vec3): Vec3 | null {
  const len = Math.hypot(v.x, v.y, v.z);
  return len > 1e-12 ? { x: v.x / len, y: v.y / len, z: v.z / len } : null;
}

function vertexNormalAvg(
  normals: ArrayLike<number> | undefined,
  i0: number,
  i1: number,
  i2: number,
): Vec3 | null {
  if (!normals) return null;
  const k0 = i0 * 3;
  const k1 = i1 * 3;
  const k2 = i2 * 3;
  if (k0 + 2 >= normals.length || k1 + 2 >= normals.length || k2 + 2 >= normals.length) {
    return null;
  }
  return normalizeVec3({
    x: (normals[k0] ?? 0) + (normals[k1] ?? 0) + (normals[k2] ?? 0),
    y: (normals[k0 + 1] ?? 0) + (normals[k1 + 1] ?? 0) + (normals[k2 + 1] ?? 0),
    z: (normals[k0 + 2] ?? 0) + (normals[k1 + 2] ?? 0) + (normals[k2 + 2] ?? 0),
  });
}

function rayTriangleHit(
  origin: Vec3Mm,
  dir: Vec3,
  positions: ArrayLike<number>,
  normals: ArrayLike<number> | undefined,
  i0: number,
  i1: number,
  i2: number,
  tMin: number,
  tMax: number,
): RayTriangleHit | null {
  const p0 = i0 * 3;
  const p1 = i1 * 3;
  const p2 = i2 * 3;
  const ax = positions[p0] ?? 0;
  const ay = positions[p0 + 1] ?? 0;
  const az = positions[p0 + 2] ?? 0;
  const e1x = (positions[p1] ?? 0) - ax;
  const e1y = (positions[p1 + 1] ?? 0) - ay;
  const e1z = (positions[p1 + 2] ?? 0) - az;
  const e2x = (positions[p2] ?? 0) - ax;
  const e2y = (positions[p2 + 1] ?? 0) - ay;
  const e2z = (positions[p2 + 2] ?? 0) - az;

  const px = dir.y * e2z - dir.z * e2y;
  const py = dir.z * e2x - dir.x * e2z;
  const pz = dir.x * e2y - dir.y * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-10) return null;

  const invDet = 1 / det;
  const tx = origin.x - ax;
  const ty = origin.y - ay;
  const tz = origin.z - az;
  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < -1e-5 || u > 1 + 1e-5) return null;

  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (dir.x * qx + dir.y * qy + dir.z * qz) * invDet;
  if (v < -1e-5 || u + v > 1 + 1e-5) return null;

  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  if (!Number.isFinite(t) || t < tMin || t > tMax) return null;

  const geoNormal = normalizeVec3({
    x: e1y * e2z - e1z * e2y,
    y: e1z * e2x - e1x * e2z,
    z: e1x * e2y - e1y * e2x,
  });
  const outward = vertexNormalAvg(normals, i0, i1, i2) ?? geoNormal;
  if (!outward) return null;
  const dDotN = dir.x * outward.x + dir.y * outward.y + dir.z * outward.z;
  // Skip grazing hits on faces parallel to the ray direction.
  if (Math.abs(dDotN) < 1e-4) return null;

  return {
    t,
    pointMm: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t },
    normal: outward,
    entering: dDotN < 0,
  };
}

/**
 * Möller-Trumbore ray-triangle intersection against an indexed mesh, sorted ascending by distance
 * and deduplicated across shared triangle edges (`1e-3 mm`).
 */
export function intersectRayMesh(
  origin: Vec3Mm,
  rawDir: Vec3,
  mesh: RaycastMeshInput,
  tMin = 0.05,
  tMax = Infinity,
): RayTriangleHit[] {
  const dir = normalizeVec3(rawDir);
  if (!dir) return [];
  const raw: RayTriangleHit[] = [];
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const i0 = mesh.indices[i] ?? 0;
    const i1 = mesh.indices[i + 1] ?? 0;
    const i2 = mesh.indices[i + 2] ?? 0;
    const hit = rayTriangleHit(origin, dir, mesh.positions, mesh.normals, i0, i1, i2, tMin, tMax);
    if (hit) raw.push(hit);
  }
  raw.sort((a, b) => a.t - b.t);
  const deduped: RayTriangleHit[] = [];
  for (const h of raw) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(h.t - prev.t) < 1e-3 && h.entering === prev.entering) continue;
    deduped.push(h);
  }
  return deduped;
}

/**
 * Casts a Support-mode ray from `origin` along `dir` against `mesh`.
 * Reports the first entering face hit and detects when the ray travels through solid material first.
 */
export function castBridgeSupportRay(
  origin: Vec3Mm,
  rawDir: Vec3,
  mesh: RaycastMeshInput,
  bodyId: NodeId | null,
): {
  readonly hit: BridgeRayHitInfo | null;
  readonly selfIntersection: BridgeSelfIntersectionInfo | null;
} {
  const hits = intersectRayMesh(origin, rawDir, mesh, 0.05, Infinity);
  const first = hits[0];
  if (!first) return { hit: null, selfIntersection: null };
  if (first.entering) {
    return {
      hit: {
        pointMm: first.pointMm,
        normal: first.normal,
        distanceMm: first.t,
        targetBodyId: bodyId,
      },
      selfIntersection: null,
    };
  }
  const nextEnter = hits.find((h) => h.entering && h.t > first.t + 1e-3) ?? null;
  const selfIntersection: BridgeSelfIntersectionInfo | null =
    first.t > 0.2
      ? {
          startMm: origin,
          endMm: first.pointMm,
          lengthMm: first.t,
          bodyId,
        }
      : null;
  return {
    hit: nextEnter
      ? {
          pointMm: nextEnter.pointMm,
          normal: nextEnter.normal,
          distanceMm: nextEnter.t,
          targetBodyId: bodyId,
        }
      : null,
    selfIntersection,
  };
}

function isPointStrictlyInsideMesh(point: Vec3Mm, mesh: RaycastMeshInput): boolean {
  // Non-rational direction avoids diagonal edge degeneracies; a point strictly inside any closed
  // mesh exits odd times in both opposite directions, while a surface-grazing point exits even
  // times in the outward direction.
  const dirPlus = { x: 0.457495710997814, y: 0.5718696387472675, z: 0.6805248701092483 };
  const dirMinus = { x: -dirPlus.x, y: -dirPlus.y, z: -dirPlus.z };
  const hitsPlus = intersectRayMesh(point, dirPlus, mesh, 1e-3, Infinity);
  if (hitsPlus.length % 2 === 0) return false;
  const hitsMinus = intersectRayMesh(point, dirMinus, mesh, 1e-3, Infinity);
  return hitsMinus.length % 2 === 1;
}

function clampEdgeDistSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  ex: number,
  ey: number,
  ez: number,
): number {
  const lenSq = ex * ex + ey * ey + ez * ez;
  const t =
    lenSq > 1e-18
      ? Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey + (pz - az) * ez) / lenSq))
      : 0;
  const dx = px - (ax + ex * t);
  const dy = py - (ay + ey * t);
  const dz = pz - (az + ez * t);
  return dx * dx + dy * dy + dz * dz;
}

function pointToTriangleDistSq(
  point: Vec3Mm,
  positions: ArrayLike<number>,
  i0: number,
  i1: number,
  i2: number,
): number {
  const p0 = i0 * 3;
  const p1 = i1 * 3;
  const p2 = i2 * 3;
  const ax = positions[p0] ?? 0;
  const ay = positions[p0 + 1] ?? 0;
  const az = positions[p0 + 2] ?? 0;
  const bx = positions[p1] ?? 0;
  const by = positions[p1 + 1] ?? 0;
  const bz = positions[p1 + 2] ?? 0;
  const cx = positions[p2] ?? 0;
  const cy = positions[p2 + 1] ?? 0;
  const cz = positions[p2 + 2] ?? 0;
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = point.x - ax;
  const apy = point.y - ay;
  const apz = point.z - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;
  const bpx = point.x - bx;
  const bpy = point.y - by;
  const bpz = point.z - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const dx = point.x - (ax + abx * v);
    const dy = point.y - (ay + aby * v);
    const dz = point.z - (az + abz * v);
    return dx * dx + dy * dy + dz * dz;
  }
  const cpx = point.x - cx;
  const cpy = point.y - cy;
  const cpz = point.z - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const dx = point.x - (ax + acx * w);
    const dy = point.y - (ay + acy * w);
    const dz = point.z - (az + acz * w);
    return dx * dx + dy * dy + dz * dz;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    return clampEdgeDistSq(point.x, point.y, point.z, bx, by, bz, cx - bx, cy - by, cz - bz);
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const dx = point.x - (ax + abx * v + acx * w);
  const dy = point.y - (ay + aby * v + acy * w);
  const dz = point.z - (az + abz * v + acz * w);
  return dx * dx + dy * dy + dz * dz;
}

/** True when `point` lies on a triangle surface (within `tolMm`) or strictly inside `mesh`. */
export function isPointOnOrInsideMesh(
  point: Vec3Mm,
  mesh: RaycastMeshInput,
  tolMm = BRIDGE_SURFACE_TOL_MM,
): boolean {
  const tolSq = tolMm * tolMm;
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const dSq = pointToTriangleDistSq(
      point,
      mesh.positions,
      mesh.indices[i] ?? 0,
      mesh.indices[i + 1] ?? 0,
      mesh.indices[i + 2] ?? 0,
    );
    if (dSq <= tolSq) return true;
  }
  return isPointStrictlyInsideMesh(point, mesh);
}

/**
 * Checks whether the straight segment `[pointA, pointB]` crosses through solid material inside `mesh`
 * (ignoring the endpoints within `0.05 mm` and surface-grazing paths).
 */
export function detectBridgeSegmentSelfIntersection(
  pointA: Vec3Mm,
  pointB: Vec3Mm,
  mesh: RaycastMeshInput,
  bodyId: NodeId | null,
): BridgeSelfIntersectionInfo | null {
  const dx = pointB.x - pointA.x;
  const dy = pointB.y - pointA.y;
  const dz = pointB.z - pointA.z;
  const dist = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(dist) || dist <= 0.2) return null;
  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  const hits = intersectRayMesh(pointA, dir, mesh, 0.05, dist - 0.05);
  if (hits.length === 0) return null;

  const segments: Array<{ readonly a: number; readonly b: number }> = [];
  let inside = false;
  let enterT = 0;
  for (const h of hits) {
    if (!inside && !h.entering) {
      segments.push({ a: 0, b: h.t });
      continue;
    }
    if (!inside && h.entering) {
      inside = true;
      enterT = h.t;
      continue;
    }
    if (inside && !h.entering) {
      inside = false;
      segments.push({ a: enterT, b: h.t });
    }
  }
  if (inside) segments.push({ a: enterT, b: dist });

  let totalLengthMm = 0;
  let best: { readonly a: number; readonly b: number; readonly len: number } | null = null;
  for (const seg of segments) {
    const len = seg.b - seg.a;
    if (len <= 0.2) continue;
    const midT = (seg.a + seg.b) / 2;
    const midPt = {
      x: pointA.x + dir.x * midT,
      y: pointA.y + dir.y * midT,
      z: pointA.z + dir.z * midT,
    };
    if (!isPointStrictlyInsideMesh(midPt, mesh)) continue;
    totalLengthMm += len;
    if (!best || len > best.len) best = { ...seg, len };
  }
  if (!best || totalLengthMm <= 0.2) return null;
  return {
    startMm: {
      x: pointA.x + dir.x * best.a,
      y: pointA.y + dir.y * best.a,
      z: pointA.z + dir.z * best.a,
    },
    endMm: {
      x: pointA.x + dir.x * best.b,
      y: pointA.y + dir.y * best.b,
      z: pointA.z + dir.z * best.b,
    },
    lengthMm: totalLengthMm,
    bodyId,
  };
}

import type { BridgeSupportDirection, NodeId, Vec3, Vec3Mm } from '@3da/core';
import type { BridgeRayHitInfo, BridgeSelfIntersectionInfo } from '../protocol/types';

export type RaycastMeshInput = {
  readonly positions: ArrayLike<number>;
  readonly indices: ArrayLike<number>;
  readonly normals?: ArrayLike<number> | undefined;
};

export type RayTriangleHit = {
  readonly t: number;
  readonly pointMm: Vec3Mm;
  readonly normal: Vec3;
  readonly entering: boolean;
};

const DIR_VECTORS: Readonly<Record<BridgeSupportDirection, Vec3>> = {
  '-z': { x: 0, y: 0, z: -1 },
  '+z': { x: 0, y: 0, z: 1 },
  '-x': { x: -1, y: 0, z: 0 },
  '+x': { x: 1, y: 0, z: 0 },
  '-y': { x: 0, y: -1, z: 0 },
  '+y': { x: 0, y: 1, z: 0 },
};

const FLIP_DIRS: Readonly<Record<BridgeSupportDirection, BridgeSupportDirection>> = {
  '-z': '+z',
  '+z': '-z',
  '-x': '+x',
  '+x': '-x',
  '-y': '+y',
  '+y': '-y',
};

/** Unit vector for a Support direction token (`'-z'` default). */
export function supportDirectionVector(dir: BridgeSupportDirection = '-z'): Vec3 {
  return DIR_VECTORS[dir];
}

/** Opposite Support direction token (for `Flip direction` recovery). */
export function flipSupportDirection(dir: BridgeSupportDirection = '-z'): BridgeSupportDirection {
  return FLIP_DIRS[dir];
}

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

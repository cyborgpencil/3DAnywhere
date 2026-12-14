import {
  isIdentityScale,
  isZeroVec3Deg,
  rotateVec3EulerDeg,
  transformPointTransform,
  type ExtrudeDirection,
  type RevolveFeature,
  type Vec2Mm,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type {
  KernelFaceInfo,
  KernelFacePlane,
  KernelProfile2D,
  KernelTaggedFace,
  ProfileContourMm,
} from '../protocol/types';
import {
  resolveRevolveAxis3D,
  resolveRevolveSweep,
  rotatePointAroundAxis,
  rotateVectorAroundAxis,
} from './revolveMath';

export type FaceRoleCandidate = {
  readonly role: string;
  readonly plane: KernelFacePlane;
  readonly segStart?: Vec3Mm | undefined;
  readonly segEnd?: Vec3Mm | undefined;
};

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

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

/** Deterministic right-handed local X axis on a face plane from its unit normal. */
export function computeFaceXAxis(normal: Vec3): Vec3 {
  const n = normalize(normal);
  const horiz = cross({ x: 0, y: 0, z: 1 }, n);
  if (Math.hypot(horiz.x, horiz.y, horiz.z) > 1e-6) {
    return normalize(horiz);
  }
  return { x: 1, y: 0, z: 0 };
}

function contourSignedArea2D(contour: ProfileContourMm): number {
  const pts = contour.pointsMm;
  let area2 = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (a && b) area2 += a.x * b.y - b.x * a.y;
  }
  return area2 / 2;
}

type PlaneBasis = {
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
  readonly midOrigin: Vec3Mm;
};

function toWorldOnBasis(pt: Vec2Mm, basis: PlaneBasis): Vec3Mm {
  return add(basis.midOrigin, add(scale(basis.xAxis, pt.x), scale(basis.yAxis, pt.y)));
}

function addContourSideCandidates(
  out: FaceRoleCandidate[],
  contour: ProfileContourMm,
  basis: PlaneBasis,
  isHole: boolean,
  invertNormals: boolean,
  fallbackSidePrefix?: string,
): void {
  const segs = contour.segmentsMm;
  if (!segs || segs.length === 0) return;
  const start = contour.startMm ?? contour.pointsMm[0];
  if (!start) return;
  const ccwSign = contourSignedArea2D(contour) >= 0 ? 1 : -1;
  const outwardSign = (isHole ? -ccwSign : ccwSign) * (invertNormals ? -1 : 1);
  let cur = start;
  let lineIndex = 0;
  for (const seg of segs) {
    if (seg.kind === 'circle') continue;
    const end = seg.endMm;
    if (seg.kind === 'line') {
      lineIndex += 1;
      const dx = end.x - cur.x;
      const dy = end.y - cur.y;
      const len = Math.hypot(dx, dy);
      const roleId =
        seg.entityId ??
        (fallbackSidePrefix ? `${fallbackSidePrefix}${String(lineIndex)}` : undefined);
      if (len > 1e-6 && roleId !== undefined) {
        const nx2 = (dy / len) * outwardSign;
        const ny2 = (-dx / len) * outwardSign;
        const normal = normalize(add(scale(basis.xAxis, nx2), scale(basis.yAxis, ny2)));
        const mid2 = { x: (cur.x + end.x) / 2, y: (cur.y + end.y) / 2 };
        out.push({
          role: `side:${roleId}`,
          plane: { originMm: toWorldOnBasis(mid2, basis), normal, xAxis: computeFaceXAxis(normal) },
          segStart: toWorldOnBasis(cur, basis),
          segEnd: toWorldOnBasis(end, basis),
        });
      }
    }
    cur = end;
  }
}

/** Expected planar face candidates (`cap:start`, `cap:end`, `side:<entityId>`) for an extrude/cut. */
export function expectedExtrudeCandidates(
  profile: KernelProfile2D,
  distanceMm: number,
  direction: ExtrudeDirection,
  invertNormals = false,
  fallbackSidePrefix?: string,
): FaceRoleCandidate[] {
  if (profile.surface === true) return [];
  const origin = profile.planeOriginMm ?? { x: 0, y: 0, z: 0 };
  const nPlane = normalize(profile.planeNormal ?? { x: 0, y: 0, z: 1 });
  const xAxis = normalize(profile.planeXAxis ?? { x: 1, y: 0, z: 0 });
  const yAxis = normalize(cross(nPlane, xAxis));
  const dir = direction === 'negative' ? scale(nPlane, -1) : nPlane;
  const startOff = direction === 'symmetric' ? -distanceMm / 2 : 0;
  const endOff = direction === 'symmetric' ? distanceMm / 2 : distanceMm;
  const cx = (profile.boundsMm.minX + profile.boundsMm.maxX) / 2;
  const cy = (profile.boundsMm.minY + profile.boundsMm.maxY) / 2;
  const midOrigin = add(origin, scale(dir, (startOff + endOff) / 2));
  const startCenter = toWorldOnBasis(
    { x: cx, y: cy },
    { xAxis, yAxis, midOrigin: add(origin, scale(dir, startOff)) },
  );
  const endCenter = toWorldOnBasis(
    { x: cx, y: cy },
    { xAxis, yAxis, midOrigin: add(origin, scale(dir, endOff)) },
  );
  const capStartNormal = invertNormals ? dir : scale(dir, -1);
  const capEndNormal = invertNormals ? scale(dir, -1) : dir;
  const candidates: FaceRoleCandidate[] = [
    {
      role: 'cap:start',
      plane: {
        originMm: startCenter,
        normal: capStartNormal,
        xAxis: computeFaceXAxis(capStartNormal),
      },
    },
    {
      role: 'cap:end',
      plane: { originMm: endCenter, normal: capEndNormal, xAxis: computeFaceXAxis(capEndNormal) },
    },
  ];
  const basis: PlaneBasis = { xAxis, yAxis, midOrigin };
  for (const loop of profile.loopsMm ?? []) {
    addContourSideCandidates(candidates, loop, basis, false, invertNormals, fallbackSidePrefix);
    for (const rawHole of loop.holesMm ?? []) {
      const hole: ProfileContourMm = Array.isArray(rawHole)
        ? { pointsMm: rawHole }
        : (rawHole as ProfileContourMm);
      addContourSideCandidates(candidates, hole, basis, true, invertNormals, fallbackSidePrefix);
    }
  }
  return candidates;
}

function pointToSegmentDistSq(p: Vec3Mm, a: Vec3Mm, b: Vec3Mm): number {
  const ab = sub(b, a);
  const lenSq = dot(ab, ab);
  if (lenSq < 1e-12) return dot(sub(p, a), sub(p, a));
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / lenSq));
  const proj = add(a, scale(ab, t));
  const diff = sub(p, proj);
  return dot(diff, diff);
}

/** Matches a planar face plane against role candidates (normal within 1e-4 rad, offset within 1e-3 mm). */
export function matchFaceToRole(
  facePlane: KernelFacePlane,
  candidates: readonly FaceRoleCandidate[],
  usedRoles: ReadonlySet<string>,
): string | undefined {
  const nA = normalize(facePlane.normal);
  let bestRole: string | undefined;
  let bestScore = Infinity;
  for (const cand of candidates) {
    if (usedRoles.has(cand.role)) continue;
    const nB = normalize(cand.plane.normal);
    const c = cross(nA, nB);
    const angle = Math.atan2(Math.hypot(c.x, c.y, c.z), dot(nA, nB));
    if (angle > 1e-4) continue;
    const offset = Math.abs(dot(sub(facePlane.originMm, cand.plane.originMm), nB));
    if (offset > 1e-3) continue;
    const segScore =
      cand.segStart && cand.segEnd
        ? pointToSegmentDistSq(facePlane.originMm, cand.segStart, cand.segEnd)
        : offset;
    if (segScore < bestScore) {
      bestScore = segScore;
      bestRole = cand.role;
    }
  }
  return bestRole;
}

/** Shifts planar face planes by a solid Move translation vector. */
export function translateFaceInfos(
  faces: readonly KernelFaceInfo[] | undefined,
  deltaMm: Vec3Mm,
): readonly KernelFaceInfo[] | undefined {
  return transformFaceInfos(faces, deltaMm);
}

/** Transforms planar face planes by optional scale + XYZ Euler rotation around `pivotMm`, then `deltaMm` translation. */
export function transformFaceInfos(
  faces: readonly KernelFaceInfo[] | undefined,
  deltaMm: Vec3Mm,
  pivotMm?: Vec3Mm,
  rotDeg?: Vec3,
  scaleFactor?: Vec3,
): readonly KernelFaceInfo[] | undefined {
  if (!faces) return undefined;
  const hasRot = rotDeg !== undefined && !isZeroVec3Deg(rotDeg);
  const hasScale = scaleFactor !== undefined && !isIdentityScale(scaleFactor);
  const canTransformPivot = pivotMm !== undefined && (hasRot || hasScale);
  return faces.map((f) => {
    if (!f.plane) return f;
    const nextOrigin = canTransformPivot
      ? transformPointTransform(f.plane.originMm, pivotMm, deltaMm, rotDeg, scaleFactor)
      : {
          x: f.plane.originMm.x + deltaMm.x,
          y: f.plane.originMm.y + deltaMm.y,
          z: f.plane.originMm.z + deltaMm.z,
        };
    const nextNormal = hasRot ? rotateVec3EulerDeg(f.plane.normal, rotDeg) : f.plane.normal;
    const nextXAxis = hasRot ? rotateVec3EulerDeg(f.plane.xAxis, rotDeg) : f.plane.xAxis;
    return {
      ...f,
      plane: {
        originMm: nextOrigin,
        normal: nextNormal,
        xAxis: nextXAxis,
      },
    };
  });
}

/** Computes custom pivot or bounding box center and applies optional scale + XYZ Euler rotation + translation. */
export function transformBoundingBoxEulerDeg(
  box: { readonly min: Vec3Mm; readonly max: Vec3Mm },
  deltaMm: Vec3Mm,
  rotDeg?: Vec3,
  scaleFactor?: Vec3,
  customPivotMm?: Vec3Mm,
): { readonly min: Vec3Mm; readonly max: Vec3Mm } {
  const hasRot = rotDeg !== undefined && !isZeroVec3Deg(rotDeg);
  const hasScale = scaleFactor !== undefined && !isIdentityScale(scaleFactor);
  if (!hasRot && !hasScale) {
    return {
      min: { x: box.min.x + deltaMm.x, y: box.min.y + deltaMm.y, z: box.min.z + deltaMm.z },
      max: { x: box.max.x + deltaMm.x, y: box.max.y + deltaMm.y, z: box.max.z + deltaMm.z },
    };
  }
  const pivot: Vec3Mm = customPivotMm
    ? { ...customPivotMm }
    : {
        x: (box.min.x + box.max.x) / 2,
        y: (box.min.y + box.max.y) / 2,
        z: (box.min.z + box.max.z) / 2,
      };
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        const pt = transformPointTransform({ x, y, z }, pivot, deltaMm, rotDeg, scaleFactor);
        minX = Math.min(minX, pt.x);
        minY = Math.min(minY, pt.y);
        minZ = Math.min(minZ, pt.z);
        maxX = Math.max(maxX, pt.x);
        maxY = Math.max(maxY, pt.y);
        maxZ = Math.max(maxZ, pt.z);
      }
    }
  }
  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
}

/** Expected planar end-cap candidates (`cap:start`, `cap:end`) for partial revolves (< 360 deg). */
export function expectedRevolveCandidates(
  feature: RevolveFeature,
  profile: KernelProfile2D,
  invertNormals = false,
): FaceRoleCandidate[] {
  const sweep = resolveRevolveSweep(feature);
  if (sweep.isFull) return [];
  const axis = resolveRevolveAxis3D(feature, profile);
  const startRad = (sweep.startOffsetDeg * Math.PI) / 180;
  const endRad = ((sweep.startOffsetDeg + sweep.totalSweepDeg) * Math.PI) / 180;
  const pStart = rotatePointAroundAxis(axis.centroid3D, axis.origin3D, axis.effDir, startRad);
  const pEnd = rotatePointAroundAxis(axis.centroid3D, axis.origin3D, axis.effDir, endRad);
  const baseTangent = normalize(cross(axis.effDir, sub(axis.centroid3D, axis.origin3D)));
  const startTangent = normalize(rotateVectorAroundAxis(baseTangent, axis.effDir, startRad));
  const endTangent = normalize(rotateVectorAroundAxis(baseTangent, axis.effDir, endRad));
  const startNormal = invertNormals ? startTangent : scale(startTangent, -1);
  const endNormal = invertNormals ? scale(endTangent, -1) : endTangent;
  return [
    {
      role: 'cap:start',
      plane: { originMm: pStart, normal: startNormal, xAxis: computeFaceXAxis(startNormal) },
      segStart: pStart,
      segEnd: pStart,
    },
    {
      role: 'cap:end',
      plane: { originMm: pEnd, normal: endNormal, xAxis: computeFaceXAxis(endNormal) },
      segStart: pEnd,
      segEnd: pEnd,
    },
  ];
}

/** Extracts role-tagged planar face entries for `FeatureRebuildReport.taggedFaces`. */
export function extractTaggedFaces(
  faces: readonly KernelFaceInfo[] | undefined,
): readonly KernelTaggedFace[] | undefined {
  if (!faces) return undefined;
  const out: KernelTaggedFace[] = [];
  for (const f of faces) {
    if (f.planar && f.role !== undefined && f.plane !== undefined) {
      out.push({
        role: f.role,
        plane: f.plane,
        ...(f.sourceFeatureId !== undefined ? { sourceFeatureId: f.sourceFeatureId } : {}),
      });
    }
  }
  return out;
}

import {
  isIdentityScale,
  isZeroVec3Deg,
  rotateVec3EulerDeg,
  transformPointTransform,
  type HoleFeature,
  type NodeId,
  type TopoSignature,
  type Vec2Mm,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { KernelError } from '../api/types';
import type {
  BoundingBoxMm,
  KernelFacePlane,
  KernelShapeSummary,
  KernelTaggedFace,
} from '../protocol/types';
import { computeFaceXAxis } from './faceTagging';
import { baseRoleName, resolveTopoFace } from './topoNaming';

function normalizeVec(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : { x: v.x / len, y: v.y / len, z: v.z / len };
}

function crossVec(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export type HoleWorldFrame = {
  readonly entryMm: Vec3Mm;
  readonly normal: Vec3;
  readonly inward: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

/** Returns an orthonormal right-handed face plane matching the face normal. */
export function orthonormalizePlane(plane: KernelFacePlane): KernelFacePlane {
  const normal = normalizeVec(plane.normal);
  const dotNX = plane.xAxis.x * normal.x + plane.xAxis.y * normal.y + plane.xAxis.z * normal.z;
  const projX = {
    x: plane.xAxis.x - normal.x * dotNX,
    y: plane.xAxis.y - normal.y * dotNX,
    z: plane.xAxis.z - normal.z * dotNX,
  };
  const xLen = Math.hypot(projX.x, projX.y, projX.z);
  const xAxis =
    xLen > 1e-6
      ? { x: projX.x / xLen, y: projX.y / xLen, z: projX.z / xLen }
      : computeFaceXAxis(normal);
  return {
    originMm: plane.originMm,
    normal,
    xAxis,
  };
}

function assertValidAngleDeg(angle: number | undefined, featureId: NodeId): void {
  if (angle === undefined || !Number.isFinite(angle) || angle <= 0 || angle >= 180) {
    throw new KernelError(
      'invalid-input',
      'Countersink angle must be between 0° and 180°.',
      featureId,
    );
  }
}

function validateHoleSubtype(feature: HoleFeature): void {
  const t = feature.holeType;
  if (t === 'counterbore' || t === 'counterdrill') {
    const cbDia = feature.counterboreDiameterMm;
    const cbDepth = feature.counterboreDepthMm;
    if (cbDia === undefined || !Number.isFinite(cbDia) || cbDia <= feature.diameterMm) {
      throw new KernelError(
        'invalid-input',
        'Counterbore diameter must exceed hole diameter.',
        feature.id,
      );
    }
    if (cbDepth === undefined || !Number.isFinite(cbDepth) || cbDepth <= 0) {
      throw new KernelError('invalid-input', 'Counterbore depth must be positive.', feature.id);
    }
    if (t === 'counterdrill') assertValidAngleDeg(feature.countersinkAngleDeg, feature.id);
    return;
  }
  if (t === 'countersink') {
    const csDia = feature.countersinkDiameterMm;
    if (csDia === undefined || !Number.isFinite(csDia) || csDia <= feature.diameterMm) {
      throw new KernelError(
        'invalid-input',
        'Countersink diameter must exceed hole diameter.',
        feature.id,
      );
    }
    assertValidAngleDeg(feature.countersinkAngleDeg, feature.id);
    return;
  }
  if (t === 'threaded' || t === 'external-thread') {
    const ts = feature.threadSpec;
    if (!ts || !Number.isFinite(ts.majorDiaMm) || !Number.isFinite(ts.minorDiaMm)) {
      throw new KernelError(
        'invalid-input',
        'Threaded hole requires a valid threadSpec.',
        feature.id,
      );
    }
    if (ts.minorDiaMm <= 0 || ts.minorDiaMm >= ts.majorDiaMm || ts.pitchMm <= 0) {
      throw new KernelError(
        'invalid-input',
        'Thread major diameter must exceed minor diameter with positive pitch.',
        feature.id,
      );
    }
  }
}

/** Validates all numeric/geometric parameters of a HoleFeature before kernel replay. */
export function validateHoleFeature(feature: HoleFeature): void {
  if (feature.pointsMm.length === 0) {
    throw new KernelError('invalid-input', 'Hole needs at least one point.', feature.id);
  }
  if (!Number.isFinite(feature.diameterMm) || feature.diameterMm <= 0) {
    throw new KernelError('invalid-input', 'Hole diameter must be positive.', feature.id);
  }
  if (feature.depth !== 'through' && (!Number.isFinite(feature.depth) || feature.depth <= 0)) {
    throw new KernelError('invalid-input', 'Hole depth must be positive.', feature.id);
  }
  validateHoleSubtype(feature);
}

/** Resolves a face plane from the live target solid (with topological fallback) first, then cached `featureFaces`. */
export function resolveTaggedFacePlane(
  ref: {
    readonly featureId: NodeId;
    readonly role: string;
    readonly topo?: TopoSignature | undefined;
  },
  target: KernelShapeSummary | undefined,
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]> | undefined,
): KernelFacePlane | null {
  const topoLive = resolveTopoFace(ref, target?.faces, target?.featureId);
  if (topoLive?.planar && topoLive.plane) {
    return orthonormalizePlane(topoLive.plane);
  }
  const tagged = featureFaces?.get(ref.featureId);
  const wantedBase = baseRoleName(ref.role);
  const faceMatch =
    tagged?.find((f) => f.role === ref.role && f.sourceFeatureId === ref.featureId) ??
    tagged?.find((f) => f.role === ref.role && f.sourceFeatureId === undefined) ??
    tagged?.find((f) => baseRoleName(f.role) === wantedBase);
  if (faceMatch) {
    return orthonormalizePlane(faceMatch.plane);
  }
  return null;
}

/** Resolves a Hole feature's face plane and target body index in `built`, or throws KernelError. */
export function resolveHoleFaceAndTarget(
  feature: HoleFeature,
  built: readonly KernelShapeSummary[],
  featureFaces: ReadonlyMap<NodeId, readonly KernelTaggedFace[]>,
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
): {
  readonly facePlane: KernelFacePlane;
  readonly targetIndex: number;
  readonly target: KernelShapeSummary;
} {
  const preferredId = feature.targetBodyId ?? feature.face.featureId;
  let targetIndex = built.findIndex(
    (s) => s.featureId === preferredId || s.handleId === preferredId,
  );
  if (targetIndex < 0) {
    targetIndex = built.findIndex(
      (s) =>
        s.featureId !== null && (lineage.get(s.featureId)?.has(feature.face.featureId) ?? false),
    );
  }
  const target = targetIndex >= 0 ? built[targetIndex] : undefined;
  if (!target) {
    throw new KernelError('not-found', 'Hole target body is no longer available.', feature.id);
  }

  const resolved = resolveTaggedFacePlane(feature.face, target, featureFaces);
  if (resolved) {
    return { facePlane: resolved, targetIndex, target };
  }

  if (feature.facePlane) {
    return { facePlane: orthonormalizePlane(feature.facePlane), targetIndex, target };
  }

  throw new KernelError(
    'not-found',
    `Hole face reference no longer resolves (${feature.face.role}).`,
    feature.id,
  );
}

/** Maps a 2D face-plane point (mm) to world entry point and oriented basis vectors. */
export function holePointWorld(plane: KernelFacePlane, pt: Vec2Mm): HoleWorldFrame {
  const ortho = orthonormalizePlane(plane);
  const { normal, xAxis } = ortho;
  const yAxis = normalizeVec(crossVec(normal, xAxis));
  const inward = { x: -normal.x, y: -normal.y, z: -normal.z };
  return {
    entryMm: {
      x: ortho.originMm.x + xAxis.x * pt.x + yAxis.x * pt.y,
      y: ortho.originMm.y + xAxis.y * pt.x + yAxis.y * pt.y,
      z: ortho.originMm.z + xAxis.z * pt.x + yAxis.z * pt.y,
    },
    normal,
    inward,
    xAxis,
    yAxis,
  };
}

/** Computes effective cut depth in mm (through-all exceeds target bounding box diagonal). */
export function computeEffectiveHoleDepthMm(feature: HoleFeature, bbox: BoundingBoxMm): number {
  if (feature.depth !== 'through') {
    return feature.depth;
  }
  const dx = bbox.max.x - bbox.min.x;
  const dy = bbox.max.y - bbox.min.y;
  const dz = bbox.max.z - bbox.min.z;
  return Math.max(Math.hypot(dx, dy, dz) + 20, 50);
}

/** Records `featureId` lineage from optional parent feature ids (e.g. cut targets). */
export function recordFeatureLineage(
  lineage: Map<NodeId, Set<NodeId>>,
  featureId: NodeId,
  parentIds: readonly NodeId[],
): void {
  const set = new Set<NodeId>([featureId]);
  for (const pid of parentIds) {
    set.add(pid);
    const ancestors = lineage.get(pid);
    if (ancestors) {
      for (const a of ancestors) set.add(a);
    }
  }
  lineage.set(featureId, set);
}

/** Shifts/rotates/scales cached tagged face planes after a solid Move so downstream Holes stay aligned. */
export function shiftFeatureFacesForMove(
  featureFaces: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
  movedFeatureId: NodeId,
  deltaMm: Vec3Mm,
  pivotMm?: Vec3Mm,
  rotDeg?: Vec3,
  scaleFactor?: Vec3,
): void {
  const hasRot = rotDeg !== undefined && !isZeroVec3Deg(rotDeg);
  const hasScale = scaleFactor !== undefined && !isIdentityScale(scaleFactor);
  const canTransformPivot = pivotMm !== undefined && (hasRot || hasScale);
  const affected = lineage.get(movedFeatureId);
  const ids = new Set<NodeId>([movedFeatureId, ...(affected ? [...affected] : [])]);
  for (const id of ids) {
    const faces = featureFaces.get(id);
    if (!faces) continue;
    featureFaces.set(
      id,
      faces.map((f) => {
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
          plane: orthonormalizePlane({
            originMm: nextOrigin,
            normal: nextNormal,
            xAxis: nextXAxis,
          }),
        };
      }),
    );
  }
}

function coneTransitionExtraMm3(
  rOuter: number,
  rInner: number,
  angleDeg: number,
  availDepth: number,
): number {
  const tanHalf = Math.tan((angleDeg * Math.PI) / 360);
  if (tanHalf <= 1e-9 || rOuter <= rInner || availDepth <= 0) return 0;
  const coneDepth = Math.min((rOuter - rInner) / tanHalf, availDepth);
  const rBot = coneDepth < (rOuter - rInner) / tanHalf ? rOuter - coneDepth * tanHalf : rInner;
  const frustum = ((Math.PI * coneDepth) / 3) * (rOuter * rOuter + rOuter * rBot + rBot * rBot);
  return Math.max(0, frustum - Math.PI * rInner * rInner * coneDepth);
}

/** Estimates volume removed by one hole (mm^3) for FakeKernel parity. */
export function estimateSingleHoleVolumeMm3(
  feature: HoleFeature,
  effectiveDepthMm: number,
): number {
  if (feature.holeType === 'external-thread' && feature.threadSpec) {
    const rMaj = feature.threadSpec.majorDiaMm / 2;
    const rMin = feature.threadSpec.minorDiaMm / 2;
    const bossLen = feature.threadSpec.cylinderAxis?.lengthMm ?? effectiveDepthMm;
    const len = feature.depth === 'through' ? bossLen : Math.min(feature.depth, bossLen);
    return Math.PI * (rMaj * rMaj - rMin * rMin) * 0.45 * Math.max(0.5, len);
  }
  if (feature.holeType === 'threaded' && feature.threadSpec) {
    const rEff = (feature.threadSpec.minorDiaMm + feature.threadSpec.majorDiaMm) * 0.25;
    return Math.PI * rEff * rEff * effectiveDepthMm;
  }
  const r = feature.diameterMm / 2;
  const bore = Math.PI * r * r * effectiveDepthMm;
  if (feature.holeType === 'counterbore' || feature.holeType === 'counterdrill') {
    const rCb = (feature.counterboreDiameterMm ?? feature.diameterMm) / 2;
    const dCb = Math.min(feature.counterboreDepthMm ?? 0, effectiveDepthMm);
    const cbExtra = Math.PI * (rCb * rCb - r * r) * dCb;
    return feature.holeType === 'counterdrill'
      ? bore +
          cbExtra +
          coneTransitionExtraMm3(rCb, r, feature.countersinkAngleDeg ?? 90, effectiveDepthMm - dCb)
      : bore + cbExtra;
  }
  if (feature.holeType === 'countersink') {
    const rCs = (feature.countersinkDiameterMm ?? feature.diameterMm) / 2;
    return (
      bore + coneTransitionExtraMm3(rCs, r, feature.countersinkAngleDeg ?? 90, effectiveDepthMm)
    );
  }
  return bore;
}

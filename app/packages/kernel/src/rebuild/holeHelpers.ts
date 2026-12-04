import type { HoleFeature, NodeId, Vec2Mm, Vec3, Vec3Mm } from '@3da/core';
import { KernelError } from '../api/types';
import type {
  BoundingBoxMm,
  KernelFacePlane,
  KernelShapeSummary,
  KernelTaggedFace,
} from '../protocol/types';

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
  if (feature.holeType === 'counterbore') {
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
  }
  if (feature.holeType === 'countersink') {
    const csDia = feature.countersinkDiameterMm;
    const csAngle = feature.countersinkAngleDeg;
    if (csDia === undefined || !Number.isFinite(csDia) || csDia <= feature.diameterMm) {
      throw new KernelError(
        'invalid-input',
        'Countersink diameter must exceed hole diameter.',
        feature.id,
      );
    }
    if (csAngle === undefined || !Number.isFinite(csAngle) || csAngle <= 0 || csAngle >= 180) {
      throw new KernelError(
        'invalid-input',
        'Countersink angle must be between 0° and 180°.',
        feature.id,
      );
    }
  }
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
  const tagged = featureFaces.get(feature.face.featureId);
  const faceMatch = tagged?.find((f) => f.role === feature.face.role);
  if (!faceMatch) {
    throw new KernelError(
      'not-found',
      `Hole face reference no longer resolves (${feature.face.role}).`,
      feature.id,
    );
  }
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
  return { facePlane: faceMatch.plane, targetIndex, target };
}

/** Maps a 2D face-plane point (mm) to world entry point and oriented basis vectors. */
export function holePointWorld(plane: KernelFacePlane, pt: Vec2Mm): HoleWorldFrame {
  const normal = normalizeVec(plane.normal);
  const xAxis = normalizeVec(plane.xAxis);
  const yAxis = normalizeVec(crossVec(normal, xAxis));
  const inward = { x: -normal.x, y: -normal.y, z: -normal.z };
  return {
    entryMm: {
      x: plane.originMm.x + xAxis.x * pt.x + yAxis.x * pt.y,
      y: plane.originMm.y + xAxis.y * pt.x + yAxis.y * pt.y,
      z: plane.originMm.z + xAxis.z * pt.x + yAxis.z * pt.y,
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

/** Shifts cached tagged face origins after a solid Move so downstream Holes stay aligned. */
export function shiftFeatureFacesForMove(
  featureFaces: Map<NodeId, readonly KernelTaggedFace[]>,
  lineage: ReadonlyMap<NodeId, ReadonlySet<NodeId>>,
  movedFeatureId: NodeId,
  deltaMm: Vec3Mm,
): void {
  const affected = lineage.get(movedFeatureId);
  const ids = new Set<NodeId>([movedFeatureId, ...(affected ? [...affected] : [])]);
  for (const id of ids) {
    const faces = featureFaces.get(id);
    if (!faces) continue;
    featureFaces.set(
      id,
      faces.map((f) => ({
        ...f,
        plane: {
          ...f.plane,
          originMm: {
            x: f.plane.originMm.x + deltaMm.x,
            y: f.plane.originMm.y + deltaMm.y,
            z: f.plane.originMm.z + deltaMm.z,
          },
        },
      })),
    );
  }
}

/** Estimates volume removed by one hole (mm^3) for FakeKernel parity. */
export function estimateSingleHoleVolumeMm3(
  feature: HoleFeature,
  effectiveDepthMm: number,
): number {
  const r = feature.diameterMm / 2;
  const bore = Math.PI * r * r * effectiveDepthMm;
  if (feature.holeType === 'counterbore') {
    const rCb = (feature.counterboreDiameterMm ?? feature.diameterMm) / 2;
    const dCb = Math.min(feature.counterboreDepthMm ?? 0, effectiveDepthMm);
    return Math.PI * (rCb * rCb - r * r) * dCb + bore;
  }
  if (feature.holeType === 'countersink') {
    const rCs = (feature.countersinkDiameterMm ?? feature.diameterMm) / 2;
    const halfRad = ((feature.countersinkAngleDeg ?? 90) * Math.PI) / 360;
    const tanHalf = Math.tan(halfRad);
    if (tanHalf <= 1e-9 || rCs <= r) return bore;
    const fullDepth = (rCs - r) / tanHalf;
    const csDepth = Math.min(fullDepth, effectiveDepthMm);
    const rBot = csDepth < fullDepth ? rCs - csDepth * tanHalf : r;
    const frustum = ((Math.PI * csDepth) / 3) * (rCs * rCs + rCs * rBot + rBot * rBot);
    const remDepth = Math.max(0, effectiveDepthMm - csDepth);
    return frustum + Math.PI * r * r * remDepth;
  }
  return bore;
}

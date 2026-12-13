import { basicFaceExtrusion, measureVolume, Vector, type Face, type Shape3D } from 'replicad';
import type { DirectEditFeature, NodeId, Vec3, Vec3Mm } from '@3da/core';
import { DEFAULT_VOLUME_TOLERANCE_MM3, KernelError } from '../api/types';
import type {
  FeatureRebuildReport,
  KernelFacePlane,
  KernelShapeSummary,
  KernelTaggedFace,
} from '../protocol/types';
import { hashFeatureInput } from '../rebuild/helpers';
import { recordFeatureLineage, resolveTaggedFacePlane } from '../rebuild/holeHelpers';
import { attachCarriedFacesAndEdges } from './solidFaceAttach';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function distSq(a: Vec3Mm, b: Vec3Mm): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function findMatchingPlanarFace(shape: Shape3D, plane: KernelFacePlane): Face | null {
  const faces = shape.faces;
  let best: Face | null = null;
  let bestDist = Infinity;
  for (const f of faces) {
    if (f.geomType !== 'PLANE') {
      f.delete();
      continue;
    }
    const cVec = f.center;
    const nVec = f.normalAt();
    const ct = cVec.toTuple();
    const nt = nVec.toTuple();
    cVec.delete();
    nVec.delete();
    const nLen = Math.hypot(nt[0], nt[1], nt[2]) || 1;
    const aligned = dot({ x: nt[0] / nLen, y: nt[1] / nLen, z: nt[2] / nLen }, plane.normal);
    const d = distSq({ x: ct[0], y: ct[1], z: ct[2] }, plane.originMm);
    if (aligned > 0.88 && d < bestDist) {
      best?.delete();
      best = f;
      bestDist = d;
    } else {
      f.delete();
    }
  }
  return best;
}

function warningReport(
  nextHash: string,
  featureId: NodeId,
  handleId: string | null,
  volumeMm3: number | null,
): { readonly nextHash: string; readonly report: FeatureRebuildReport } {
  return {
    nextHash,
    report: {
      featureId,
      status: 'warning',
      skipped: false,
      cached: false,
      handleId,
      volumeMm3,
      message: 'Original face missing · Re-pick face',
    },
  };
}

function extrudeDirectEditFace(
  source: Shape3D,
  face: Face,
  delta: Vec3Mm,
  normal: Vec3,
  featureId: NodeId,
): Shape3D {
  const signedNormalDot = dot(delta, normal);
  const vec = new Vector([delta.x, delta.y, delta.z]);
  let prism: Shape3D | null = null;
  let next: Shape3D;
  try {
    prism = basicFaceExtrusion(face, vec);
    next = signedNormalDot >= 0 ? source.fuse(prism) : source.cut(prism);
  } catch (err) {
    if (err instanceof KernelError) throw err;
    throw new KernelError(
      'rebuild-failed',
      err instanceof Error ? err.message : 'Direct edit failed.',
      featureId,
    );
  } finally {
    prism?.delete();
    vec.delete();
    face.delete();
  }
  if (measureVolume(next) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    next.delete();
    throw new KernelError('volume-check-failed', 'Direct edit left empty volume.', featureId);
  }
  return next;
}

/**
 * Replays a `DirectEditFeature` (`Push/Pull` or `Move face`). If the source face reference no longer
 * resolves after an upstream edit, preserves the last good solid (`DE3`) and returns a warning report.
 */
export function applySolidDirectEdit(args: {
  readonly session: SolidSession;
  readonly feature: DirectEditFeature;
  readonly built: KernelShapeSummary[];
  readonly featureFaces: Map<NodeId, readonly KernelTaggedFace[]>;
  readonly lineage: Map<NodeId, Set<NodeId>>;
  readonly prevHash: string;
}): { readonly nextHash: string; readonly report: FeatureRebuildReport } {
  const { session, feature, built, featureFaces, lineage, prevHash } = args;
  const nextHash = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  let targetIndex = built.findIndex(
    (s) => s.featureId === feature.bodyId || s.handleId === feature.bodyId,
  );
  if (targetIndex < 0) {
    targetIndex = built.findIndex(
      (s) =>
        s.featureId !== null && (lineage.get(s.featureId)?.has(feature.face.featureId) ?? false),
    );
  }
  const target = targetIndex >= 0 ? built[targetIndex] : undefined;
  const resolvedPlane = resolveTaggedFacePlane(feature.face, target, featureFaces);
  if (!target || !resolvedPlane) {
    return warningReport(nextHash, feature.id, target?.handleId ?? null, target?.volumeMm3 ?? null);
  }
  const delta: Vec3Mm =
    feature.mode === 'move-face' && feature.deltaMm
      ? feature.deltaMm
      : {
          x: resolvedPlane.normal.x * feature.distanceMm,
          y: resolvedPlane.normal.y * feature.distanceMm,
          z: resolvedPlane.normal.z * feature.distanceMm,
        };
  if (Math.hypot(delta.x, delta.y, delta.z) <= 1e-6) {
    return {
      nextHash,
      report: {
        featureId: feature.id,
        status: 'ok',
        skipped: false,
        cached: false,
        handleId: target.handleId,
        volumeMm3: target.volumeMm3,
      },
    };
  }
  const source = requireShape(session, target.handleId, 'for direct edit');
  const face = findMatchingPlanarFace(source, resolvedPlane);
  if (!face) return warningReport(nextHash, feature.id, target.handleId, target.volumeMm3);
  const next = extrudeDirectEditFace(source, face, delta, resolvedPlane.normal, feature.id);
  const rawSummary = summarizeShape(session, next, target.featureId);
  const { summary, taggedFaces } = attachCarriedFacesAndEdges({
    session,
    shape: next,
    rawSummary,
    prevFaces: target.faces,
    ownerFeatureId: target.featureId ?? feature.id,
  });
  built[targetIndex] = summary;
  if (taggedFaces.length > 0) {
    featureFaces.set(feature.id, taggedFaces);
    if (summary.featureId) featureFaces.set(summary.featureId, taggedFaces);
  }
  recordFeatureLineage(lineage, feature.id, [feature.bodyId, feature.face.featureId]);
  return {
    nextHash,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: false,
      handleId: summary.handleId,
      volumeMm3: summary.volumeMm3,
      ...(taggedFaces.length > 0 ? { taggedFaces } : {}),
    },
  };
}

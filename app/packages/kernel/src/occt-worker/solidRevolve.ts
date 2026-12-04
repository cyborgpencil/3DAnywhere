import { measureVolume, revolution, type Shape3D } from 'replicad';
import type { RevolveFeature } from '@3da/core';
import { defaultVolumeSanityCheck, KernelError } from '../api/types';
import type { KernelHandleId, KernelProfile2D, KernelShapeSummary } from '../protocol/types';
import { resolveRevolveAxis3D, resolveRevolveSweep } from '../rebuild/revolveMath';
import { inspectShapeEdges, tagRevolveFaces } from './solidFaceTags';
import {
  drawingFromClosedContour,
  extractSketches,
  fuseAll,
  normalizeHole,
  profileLoops,
  resolvePlane,
} from './solidGeometry';
import { requireShape, summarizeShape, type SolidSession } from './solidSession';

function asTuple(v: {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}): [number, number, number] {
  return [v.x, v.y, v.z];
}

/** Revolves every closed loop (with optional holes) of `profile` around the resolved 3D axis. */
export function createRevolvedSolid(feature: RevolveFeature, profile: KernelProfile2D): Shape3D {
  const axis = resolveRevolveAxis3D(feature, profile);
  const sweep = resolveRevolveSweep(feature);
  const originTuple = asTuple(axis.origin3D);
  const dirTuple = asTuple(axis.effDir);
  const plane = resolvePlane(profile);
  const solids: Shape3D[] = [];
  try {
    for (const loop of profileLoops(profile)) {
      let drawing = drawingFromClosedContour(loop);
      for (const rawHole of loop.holesMm ?? []) {
        drawing = drawing.cut(drawingFromClosedContour(normalizeHole(rawHole)));
      }
      const sketchedItems = extractSketches(drawing.sketchOnPlane(plane));
      try {
        for (const item of sketchedItems) {
          let face = item.face();
          try {
            if (Math.abs(sweep.startOffsetDeg) > 1e-6) {
              face = face.rotate(sweep.startOffsetDeg, originTuple, dirTuple);
            }
            solids.push(revolution(face, originTuple, dirTuple, sweep.totalSweepDeg));
          } finally {
            face.delete();
          }
        }
      } finally {
        for (const item of sketchedItems) item.delete();
      }
    }
    return fuseAll(solids);
  } catch (error) {
    for (const s of solids) s.delete();
    if (error instanceof KernelError) throw error;
    const message = error instanceof Error ? error.message : 'Revolve operation failed.';
    throw new KernelError('kernel-error', message, feature.id);
  } finally {
    plane.delete();
  }
}

export type ResolveTargetBody = (
  targetBodyIds: readonly string[],
  featureId: string,
  opLabel: string,
  built: readonly KernelShapeSummary[],
  summaries: ReadonlyMap<KernelHandleId, KernelShapeSummary>,
) => KernelShapeSummary;

/** Replays a Revolve feature (New body, Join, or Cut) in the OCCT session. */
export function buildRevolveFeatureSolid(
  session: SolidSession,
  feature: RevolveFeature,
  profile: KernelProfile2D,
  built: readonly KernelShapeSummary[],
  resolveTarget: ResolveTargetBody,
  dropFailed: (session: SolidSession, handleId: KernelHandleId) => void,
): KernelShapeSummary {
  const revolved = createRevolvedSolid(feature, profile);
  if (feature.operation === 'new-body') {
    const rawSummary = summarizeShape(session, revolved, feature.id);
    const check = defaultVolumeSanityCheck({
      op: 'revolve',
      featureId: feature.id,
      volumeBeforeMm3: 0,
      volumeAfterMm3: rawSummary.volumeMm3,
    });
    if (!check.ok) {
      dropFailed(session, rawSummary.handleId);
      throw new KernelError('volume-check-failed', check.reason, feature.id);
    }
    const faces = tagRevolveFaces(revolved, feature, profile);
    const summary: KernelShapeSummary = {
      ...rawSummary,
      faces,
      edges: inspectShapeEdges(revolved, faces, feature.id),
    };
    session.summaries.set(summary.handleId, summary);
    return summary;
  }
  const opLabel = feature.operation === 'join' ? 'Join' : 'Cut';
  const target = resolveTarget(
    feature.targetBodyIds ?? [],
    feature.id,
    `Revolve ${opLabel}`,
    built,
    session.summaries,
  );
  const targetShape = requireShape(
    session,
    target.handleId,
    `as the revolve ${feature.operation} target`,
  );
  const volumeBefore = measureVolume(targetShape);
  const booleanOp = feature.operation === 'join' ? 'union' : 'cut';
  const combined =
    feature.operation === 'join' ? targetShape.fuse(revolved) : targetShape.cut(revolved);
  revolved.delete();
  const rawSummary = summarizeShape(session, combined, feature.id);
  const check = defaultVolumeSanityCheck({
    op: 'boolean',
    booleanOp,
    featureId: feature.id,
    volumeBeforeMm3: volumeBefore,
    volumeAfterMm3: rawSummary.volumeMm3,
  });
  if (!check.ok) {
    dropFailed(session, rawSummary.handleId);
    throw new KernelError('volume-check-failed', check.reason, feature.id);
  }
  const faces = tagRevolveFaces(combined, feature, profile);
  const summary: KernelShapeSummary = {
    ...rawSummary,
    faces,
    edges: inspectShapeEdges(combined, faces, feature.id),
  };
  session.summaries.set(summary.handleId, summary);
  return summary;
}

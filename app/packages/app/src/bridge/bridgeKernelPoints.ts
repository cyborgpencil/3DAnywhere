import type { NodeId, ProjectDocument, SketchNode } from '@3da/core';
import type { KernelBridgePoint, KernelShapeSummary } from '@3da/kernel';
import type { BuiltFaceResults } from '../../../features/sketch-on-face/src/index';
import { sketchToWorld, type PlaneFrame } from '../../../features/view-cube/src/index';

export type KernelBuildContext = BuiltFaceResults & {
  readonly shapes?: readonly KernelShapeSummary[];
};

function resolveSketchOwnerBodyId(
  doc: ProjectDocument,
  sketch: SketchNode,
  built?: KernelBuildContext | null,
): NodeId | undefined {
  const plane = doc.nodes[sketch.planeId];
  if (plane?.kind !== 'plane') return undefined;
  const faceRef =
    plane.source.kind === 'face'
      ? plane.source
      : plane.source.kind === 'offset' || plane.source.kind === 'angle'
        ? plane.source.face
        : undefined;
  if (!faceRef) return undefined;
  const matched = built?.shapes?.find((s) =>
    s.faces?.some((f) => f.sourceFeatureId === faceRef.featureId && f.role === faceRef.role),
  );
  return matched?.featureId ?? faceRef.featureId;
}

/** Resolves a Bridge sketch point endpoint into world coordinates and owner body metadata. */
export function resolveBridgePoint(
  doc: ProjectDocument,
  ref: { readonly sketchId: NodeId; readonly pointId: NodeId },
  frameForSketch: (
    doc: ProjectDocument,
    sketch: SketchNode,
    built?: KernelBuildContext | null,
  ) => PlaneFrame,
  built?: KernelBuildContext | null,
): KernelBridgePoint | null {
  const sk = doc.nodes[ref.sketchId];
  if (sk?.kind !== 'sketch') return null;
  const ent = sk.entities[ref.pointId];
  if (ent?.kind !== 'point') return null;
  const frame = frameForSketch(doc, sk, built);
  return {
    pointMm: sketchToWorld({ x: ent.xMm, y: ent.yMm }, frame),
    normal: frame.normal,
    sketchId: ref.sketchId,
    entityId: ref.pointId,
    ownerBodyId: resolveSketchOwnerBodyId(doc, sk, built),
  };
}

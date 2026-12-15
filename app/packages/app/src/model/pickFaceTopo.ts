import {
  buildFeatureDag,
  canReorderFeature,
  getDownstreamFeatureIds,
  getUpstreamFeatureIds,
  isFeatureEnabled,
  type FacePlaneSource,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { buildTopoSignatureForFace, type KernelFaceInfo, type RebuildResult } from '@3da/kernel';
import type { TimelineFeatureStatus } from '@3da/ui';
import type { BuiltFaceResults } from '../../../features/sketch-on-face/src/index';

type FaceLookupResult = {
  readonly shapes?:
    | readonly {
        readonly featureId: NodeId | null;
        readonly handleId?: string | undefined;
        readonly faces?:
          | readonly (Partial<KernelFaceInfo> & {
              readonly faceId?: number | undefined;
              readonly role?: string | undefined;
              readonly sourceFeatureId?: NodeId | undefined;
            })[]
          | undefined;
      }[]
    | undefined;
};

/** Attaches a `TopoSignature` onto a `FacePlaneSource` when `parametricDagTopo` is active. */
export function attachFaceTopoSignature(
  face: FacePlaneSource,
  built: FaceLookupResult | BuiltFaceResults | null,
  solidFeatureId: NodeId | null,
  faceId?: number,
): FacePlaneSource {
  if (!isFeatureEnabled('parametricDagTopo') || face.topo !== undefined || !built?.shapes) {
    return face;
  }
  const shapes = built.shapes as NonNullable<FaceLookupResult['shapes']>;
  const targetShape =
    (solidFeatureId !== null ? shapes.find((s) => s.featureId === solidFeatureId) : undefined) ??
    shapes.find((s) => s.featureId === face.featureId);

  const infoById =
    faceId !== undefined ? targetShape?.faces?.find((f) => f.faceId === faceId) : undefined;
  const infoByRole = targetShape?.faces?.find(
    (f) => f.sourceFeatureId === face.featureId && f.role === face.role,
  );
  const info = infoById ?? infoByRole;
  if (!info || info.faceId === undefined) return face;

  return {
    ...face,
    topo: buildTopoSignatureForFace({
      faceId: info.faceId,
      planar: info.planar ?? true,
      geomType: info.geomType,
      plane: info.plane,
      normalizedCentroid: info.normalizedCentroid,
      role: info.role ?? face.role,
      sourceFeatureId: info.sourceFeatureId ?? face.featureId,
      splitIndex: info.splitIndex,
    }),
  };
}

/** Builds per-feature timeline statuses, including DAG relation/guard metadata when enabled. */
export function buildFeatureStatusMap(
  lastResult: RebuildResult | null,
  doc?: ProjectDocument,
): Record<string, TimelineFeatureStatus> {
  const dagOn = isFeatureEnabled('parametricDagTopo');
  const out: Record<string, TimelineFeatureStatus> = {};
  for (const report of lastResult?.featureReports ?? []) {
    out[report.featureId] = {
      status: report.status,
      message: report.message,
      ...(dagOn && report.brokenRef ? { brokenRefKind: report.brokenRef.kind } : {}),
    };
  }
  if (!doc || !dagOn) {
    return out;
  }
  const dag = buildFeatureDag(doc);
  for (let i = 0; i < dag.order.length; i += 1) {
    const id = dag.order[i];
    if (!id) continue;
    const node = dag.nodes[id];
    const upstreamIds = getUpstreamFeatureIds(dag, id);
    const downstreamIds = getDownstreamFeatureIds(dag, id);
    const moveUp =
      i > 0 ? canReorderFeature(dag, id, i - 1) : ({ ok: false, reason: 'Already first' } as const);
    const moveDown =
      i < dag.order.length - 1
        ? canReorderFeature(dag, id, i + 1)
        : ({ ok: false, reason: 'Already last' } as const);
    const prev = out[id];
    const missingRefKind =
      !prev?.brokenRefKind && (node?.missingParentIds.length ?? 0) > 0 ? 'body' : undefined;
    out[id] = {
      status: prev?.status ?? (missingRefKind ? 'failed' : 'ok'),
      message:
        prev?.message ??
        (missingRefKind ? 'Missing upstream body or feature reference' : undefined),
      brokenRefKind: prev?.brokenRefKind ?? missingRefKind,
      downstreamCount: downstreamIds.length,
      upstreamIds,
      downstreamIds,
      canMoveUp: moveUp.ok,
      canMoveDown: moveDown.ok,
      moveUpBlockedReason: moveUp.ok ? undefined : moveUp.reason,
      moveDownBlockedReason: moveDown.ok ? undefined : moveDown.reason,
    };
  }
  return out;
}

import {
  formatLength,
  type BasePlaneName,
  type Feature,
  type NodeId,
  type ProjectDocument,
  type SplitFeature,
  type SplitKeep,
} from '@3da/core';
import type { BoundingBoxMm } from '@3da/kernel';
import type { ModelSelectionRef, ToolPreviewTone } from '@3da/render';
import type { SplitBodyOption, SplitVolumesSummary } from '../../../features/split/src/index';
import type { SplitDraft } from '../../../features/split/src/manifest';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';

const SPLIT_TOL_MM = 1e-6;

export const SPLIT_PREVIEW_ID = 'preview-split';
export const SPLIT_MISS_MESSAGE = 'plane does not cross the body';
export const EMPTY_SPLIT_VOLUMES: SplitVolumesSummary = { a: null, b: null };

/** Rebuilds the draft of an existing Split row (body, plane, offset, keep) for re-editing. */
export function splitDraftFromFeature(feature: SplitFeature): SplitDraft {
  return {
    bodyId: feature.bodyId,
    plane: feature.tool.plane,
    offsetMm: feature.tool.offsetMm,
    keep: feature.keep,
  };
}

/** True when the draft's plane and offset equal the stored Split (an OK with no change adds no undo step). */
export function splitDraftMatchesFeature(draft: SplitDraft, feature: SplitFeature): boolean {
  return (
    draft.plane === feature.tool.plane &&
    Math.abs(draft.offsetMm - feature.tool.offsetMm) < 1e-9 &&
    draft.keep === feature.keep &&
    draft.bodyId === feature.bodyId
  );
}

/** Feature list for the live preview: the draft replaces the Split being re-edited, or is appended. */
export function buildSplitPreviewFeatureList(
  features: readonly Feature[],
  editId: NodeId | null,
  draft: SplitDraft,
): Feature[] {
  const preview: SplitFeature = {
    id: editId ?? SPLIT_PREVIEW_ID,
    name: 'Preview',
    suppressed: false,
    kind: 'split',
    bodyId: draft.bodyId,
    tool: { kind: 'plane', plane: draft.plane, offsetMm: draft.offsetMm },
    keep: draft.keep,
  };
  if (editId === null) return [...features, preview];
  return features.map((f) => (f.id === editId ? { ...preview, name: f.name } : f));
}

/** The whole result (every kept piece) shows as the turquoise ghost while the plane crosses the body. */
export function splitToolPreviewTone(previewError: string | null): ToolPreviewTone | null {
  return previewError === null ? 'add' : null;
}

/** Reads the A and B volumes (and any miss error) from the last preview rebuild. */
export function readSplitPreviewVolumes(
  rebuild: Pick<RebuildController, 'getLastPreviewResult'>,
  keep: SplitKeep,
  resultFeatureId: NodeId,
): { readonly volumes: SplitVolumesSummary; readonly error: string | null } {
  const res = rebuild.getLastPreviewResult();
  if (!res) {
    return { volumes: EMPTY_SPLIT_VOLUMES, error: null };
  }
  if (res.status === 'rolled-back') {
    return { volumes: EMPTY_SPLIT_VOLUMES, error: res.error?.message ?? SPLIT_MISS_MESSAGE };
  }
  const shapeA = res.shapes.find((s) => s.featureId === `${resultFeatureId}.A`);
  const shapeB = res.shapes.find((s) => s.featureId === `${resultFeatureId}.B`);
  return {
    volumes: {
      a: keep === 'b' ? null : (shapeA?.volumeMm3 ?? null),
      b: keep === 'a' ? null : (shapeB?.volumeMm3 ?? null),
    },
    error: null,
  };
}

export type SplittableBody = SplitBodyOption & {
  readonly boundingBoxMm: BoundingBoxMm;
};

export function listSplittableBodies(
  doc: ProjectDocument,
  meshes: readonly BodyMeshView[],
): SplittableBody[] {
  const bodyByFeature = new Map<NodeId, string>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId !== null) {
      bodyByFeature.set(node.sourceFeatureId, node.name);
    }
  }
  const result: SplittableBody[] = [];
  for (const mesh of meshes) {
    if (mesh.featureId === null) continue;
    result.push({
      id: mesh.featureId,
      name: bodyByFeature.get(mesh.featureId) ?? mesh.featureId,
      boundingBoxMm: mesh.mesh.boundingBoxMm,
    });
  }
  return result;
}

export function resolveDefaultBodyId(
  bodies: readonly SplittableBody[],
  selectedSolids: readonly ModelSelectionRef[],
  meshes: readonly BodyMeshView[],
  outlinerNodeId: NodeId | null,
  timelineFeatureId: NodeId | null,
  doc: ProjectDocument,
): NodeId | null {
  if (bodies.length === 0) return null;
  const known = new Set(bodies.map((b) => b.id));
  for (const ref of selectedSolids) {
    const mesh = meshes.find((m) => m.handleId === ref.handleId);
    if (mesh?.featureId && known.has(mesh.featureId)) return mesh.featureId;
  }
  const outlinerNode = outlinerNodeId ? doc.nodes[outlinerNodeId] : undefined;
  if (
    outlinerNode?.kind === 'body' &&
    outlinerNode.sourceFeatureId &&
    known.has(outlinerNode.sourceFeatureId)
  ) {
    return outlinerNode.sourceFeatureId;
  }
  if (timelineFeatureId) {
    if (known.has(timelineFeatureId)) return timelineFeatureId;
    if (known.has(`${timelineFeatureId}.A`)) return `${timelineFeatureId}.A`;
  }
  return bodies[bodies.length - 1]?.id ?? null;
}

export function planeCrossesBox(
  box: BoundingBoxMm,
  plane: BasePlaneName,
  offsetMm: number,
): boolean {
  if (!Number.isFinite(offsetMm)) return false;
  const axis = plane === 'XY' ? 'z' : plane === 'XZ' ? 'y' : 'x';
  return offsetMm > box.min[axis] + SPLIT_TOL_MM && offsetMm < box.max[axis] - SPLIT_TOL_MM;
}

export function formatSplitHint(draft: SplitDraft, doc: ProjectDocument): string {
  const sign = draft.offsetMm < 0 ? '−' : '+';
  const mag = formatLength(Math.abs(draft.offsetMm), doc.units.displayUnit, {
    precision: doc.units.precision,
  });
  return `Split body · Plane · ${draft.plane} ${sign} ${mag}`;
}

/**
 * True when a new Split's plane misses its body. A re-edited Split's source body is gone from the
 * scene, so the kernel's preview rebuild reports the miss instead.
 */
export function splitMissesBody(
  bodies: readonly SplittableBody[],
  draft: SplitDraft,
  editId: NodeId | null,
): boolean {
  if (editId !== null) return false;
  const target = bodies.find((b) => b.id === draft.bodyId);
  return !target || !planeCrossesBox(target.boundingBoxMm, draft.plane, draft.offsetMm);
}

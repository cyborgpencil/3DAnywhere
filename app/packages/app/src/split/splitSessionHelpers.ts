import {
  formatLength,
  type BasePlaneName,
  type FacePlaneSource,
  type Feature,
  type NodeId,
  type ProjectDocument,
  type SplitFeature,
  type SplitKeep,
} from '@3da/core';
import type { BoundingBoxMm, RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, ToolPreviewTone } from '@3da/render';
import {
  collectHistoryTaggedFaces,
  formatFaceRoleLabel,
  matchPickedFace,
  resolveFacePlane,
} from '../../../features/sketch-on-face/src/index';
import {
  buildSplitToolFromDraft,
  defaultSplitDraft,
  type SplitBodyOption,
  type SplitDraft,
  type SplitVolumesSummary,
} from '../../../features/split/src/index';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';

const SPLIT_TOL_MM = 1e-6;

export const SPLIT_PREVIEW_ID = 'preview-split';
export const SPLIT_MISS_MESSAGE = 'plane does not cross the body';
export const EMPTY_SPLIT_VOLUMES: SplitVolumesSummary = { a: null, b: null };

function findDocFeatureName(doc: ProjectDocument | undefined, featureId: NodeId): string {
  if (!doc) return featureId;
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const found = node.features.find((f) => f.id === featureId);
    if (found) return found.name;
  }
  return featureId;
}

function findBodyDisplayName(doc: ProjectDocument, sourceFeatureId: NodeId): string {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === sourceFeatureId) {
      return node.name;
    }
  }
  return sourceFeatureId;
}

/** True when a Face or Body split still needs its 3D pick (or picks the target body itself). */
export function splitToolIncomplete(draft: SplitDraft): boolean {
  if (draft.toolKind === 'face') return draft.face === null;
  if (draft.toolKind === 'body') {
    return draft.toolBodyId === null || draft.toolBodyId === draft.bodyId;
  }
  return false;
}

/** Rebuilds the draft of an existing Split row (plane, face, or body) for re-editing. */
export function splitDraftFromFeature(
  feature: SplitFeature,
  doc?: ProjectDocument,
  lastRebuild?: RebuildResult | null,
): SplitDraft {
  const base = defaultSplitDraft(feature.bodyId);
  const { tool } = feature;
  if (tool.kind === 'plane') {
    return {
      ...base,
      toolKind: 'plane',
      plane: tool.plane,
      offsetMm: tool.offsetMm,
      keep: feature.keep,
    };
  }
  if (tool.kind === 'face') {
    const plane = doc ? resolveFacePlane(doc, lastRebuild ?? null, tool.face) : null;
    const name = findDocFeatureName(doc, tool.face.featureId);
    return {
      ...base,
      toolKind: 'face',
      face: { ...tool.face },
      faceLabel: formatFaceRoleLabel(tool.face.role, name, plane ?? undefined),
      offsetMm: tool.offsetMm,
      keep: feature.keep,
    };
  }
  return {
    ...base,
    toolKind: 'body',
    toolBodyId: tool.toolBodyId,
    offsetMm: 0,
    keep: feature.keep,
  };
}

/** True when the draft equals the stored Split (an OK with no change adds no undo step). */
export function splitDraftMatchesFeature(draft: SplitDraft, feature: SplitFeature): boolean {
  if (
    draft.bodyId !== feature.bodyId ||
    draft.keep !== feature.keep ||
    draft.toolKind !== feature.tool.kind
  ) {
    return false;
  }
  if (feature.tool.kind === 'plane') {
    return (
      draft.plane === feature.tool.plane && Math.abs(draft.offsetMm - feature.tool.offsetMm) < 1e-9
    );
  }
  if (feature.tool.kind === 'face') {
    return (
      draft.face !== null &&
      draft.face.featureId === feature.tool.face.featureId &&
      draft.face.role === feature.tool.face.role &&
      Math.abs(draft.offsetMm - feature.tool.offsetMm) < 1e-9
    );
  }
  return draft.toolBodyId === feature.tool.toolBodyId;
}

/** Feature list for the live preview: the draft replaces the Split being re-edited, or is appended. */
export function buildSplitPreviewFeatureList(
  features: readonly Feature[],
  editId: NodeId | null,
  draft: SplitDraft,
): Feature[] {
  const tool = buildSplitToolFromDraft(draft);
  if (!tool) return [...features];
  const preview: SplitFeature = {
    id: editId ?? SPLIT_PREVIEW_ID,
    name: 'Preview',
    suppressed: false,
    kind: 'split',
    bodyId: draft.bodyId,
    tool,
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
  if (draft.toolKind === 'body') {
    const bodyLabel = draft.toolBodyId
      ? findBodyDisplayName(doc, draft.toolBodyId)
      : 'pick a cutting body';
    return `Split body · Body · ${bodyLabel}`;
  }
  const sign = draft.offsetMm < 0 ? '−' : '+';
  const mag = formatLength(Math.abs(draft.offsetMm), doc.units.displayUnit, {
    precision: doc.units.precision,
  });
  if (draft.toolKind === 'face') {
    const target = draft.faceLabel ?? 'click a planar face';
    return `Split body · Face · ${target} ${sign} ${mag}`;
  }
  return `Split body · Plane · ${draft.plane} ${sign} ${mag}`;
}

/**
 * True when a new Plane Split misses its target box. Face, Body, and re-edited Splits are
 * checked by the kernel preview rebuild instead.
 */
export function splitMissesBody(
  bodies: readonly SplittableBody[],
  draft: SplitDraft,
  editId: NodeId | null,
): boolean {
  if (editId !== null || draft.toolKind !== 'plane') return false;
  const target = bodies.find((b) => b.id === draft.bodyId);
  return !target || !planeCrossesBox(target.boundingBoxMm, draft.plane, draft.offsetMm);
}

/** True when the Split draft can be committed in its current state. */
export function canCommitSplit(
  draft: SplitDraft | null,
  bodies: readonly SplittableBody[],
  kernelStatus: 'idle' | 'loading' | 'ready' | 'error',
  previewError: string | null,
  editing: boolean,
  previewOk: boolean,
): boolean {
  if (!draft || kernelStatus !== 'ready' || splitToolIncomplete(draft)) return false;
  if (editing || draft.toolKind !== 'plane') {
    return previewError === null && previewOk;
  }
  const target = bodies.find((b) => b.id === draft.bodyId);
  if (!target || !planeCrossesBox(target.boundingBoxMm, draft.plane, draft.offsetMm)) {
    return false;
  }
  return previewError === null;
}

/** Bodies shown in the Split panel pickers (keeps other bodies available during Body re-edit). */
export function buildSplitPanelBodies(
  bodies: readonly SplittableBody[],
  doc: ProjectDocument,
  editingFeatureId: NodeId | null,
  draft: SplitDraft | null,
): readonly SplitBodyOption[] {
  if (editingFeatureId === null || draft === null) return bodies;
  const named = Object.values(doc.nodes).filter(
    (n) =>
      n.kind === 'body' &&
      (n.sourceFeatureId === `${editingFeatureId}.A` ||
        n.sourceFeatureId === `${editingFeatureId}.B`),
  );
  const first =
    named.find((n) => n.kind === 'body' && n.sourceFeatureId?.endsWith('.A')) ?? named[0];
  const others = bodies.filter(
    (b) =>
      b.id !== draft.bodyId && b.id !== `${editingFeatureId}.A` && b.id !== `${editingFeatureId}.B`,
  );
  return [{ id: draft.bodyId, name: first?.name ?? 'Body' }, ...others];
}

export type SplitFacePickResult =
  | {
      readonly status: 'ok';
      readonly face: FacePlaneSource;
      readonly faceLabel: string;
    }
  | { readonly status: 'curved' }
  | { readonly status: 'untagged' }
  | { readonly status: 'none' };

/** Resolves a 3D face hit into a tagged planar FacePlaneSource for Split › Face. */
export function resolveSplitFacePick(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  hit: ModelSelectionRef | null,
): SplitFacePickResult {
  if (!hit || hit.faceId === undefined) return { status: 'none' };
  const solid = meshes.find((s) => s.handleId === hit.handleId);
  const group = solid?.mesh.faceGroups?.find((g) => g.faceId === hit.faceId);
  if (!solid || !group) return { status: 'none' };
  if (group.planar !== true || !group.plane) return { status: 'curved' };
  const history = collectHistoryTaggedFaces(doc, lastRebuild, solid.featureId);
  const match = matchPickedFace(group.plane, history);
  if (!match) return { status: 'untagged' };
  const featureName = findDocFeatureName(doc, match.featureId);
  return {
    status: 'ok',
    face: { kind: 'face', featureId: match.featureId, role: match.role },
    faceLabel: formatFaceRoleLabel(match.role, featureName, match.plane),
  };
}

export type SplitBodyPickResult =
  | { readonly status: 'ok'; readonly toolBodyId: NodeId }
  | { readonly status: 'same-body' }
  | { readonly status: 'none' };

/** Resolves a 3D body hit into a cutting toolBodyId for Split › Body. */
export function resolveSplitBodyPick(
  meshes: readonly BodyMeshView[],
  hit: ModelSelectionRef | null,
  targetBodyId: NodeId,
): SplitBodyPickResult {
  if (!hit) return { status: 'none' };
  const solid = meshes.find((s) => s.handleId === hit.handleId);
  if (!solid?.featureId) return { status: 'none' };
  if (solid.featureId === targetBodyId) return { status: 'same-body' };
  return { status: 'ok', toolBodyId: solid.featureId };
}

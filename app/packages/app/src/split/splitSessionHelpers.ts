import {
  formatLength,
  type BasePlaneName,
  type FacePlaneSource,
  type NodeId,
  type ProjectDocument,
  type SplitFeature,
} from '@3da/core';
import type { BoundingBoxMm, RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
import { detectSketchProfiles } from '@3da/sketch';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import { collectComponentAnd2DSketchIds } from '../draw/drawSketchQuery';
import {
  collectHistoryTaggedFaces,
  formatFaceRoleLabel,
  matchPickedFace,
  resolveFacePlane,
} from '../../../features/sketch-on-face/src/index';
import {
  defaultSplitDraft,
  type SplitBodyOption,
  type SplitDraft,
  type SplitVolumesSummary,
} from '../../../features/split/src/index';
import { attachFaceTopoSignature } from '../model/pickFaceTopo';
import type { BodyMeshView } from '../model/rebuildController';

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

/** True when a Face, Sketch, or Body split still needs its pick (or picks the target body itself). */
export function splitToolIncomplete(draft: SplitDraft): boolean {
  if (draft.toolKind === 'face') return draft.face === null;
  if (draft.toolKind === 'sketch') return draft.sketchId === null;
  if (draft.toolKind === 'body') {
    return draft.toolBodyId === null || draft.toolBodyId === draft.bodyId;
  }
  return false;
}

/** Rebuilds the draft of an existing Split row (plane, face, sketch, or body) for re-editing. */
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
      tiltUDeg: tool.tiltUDeg ?? 0,
      tiltVDeg: tool.tiltVDeg ?? 0,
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
      tiltUDeg: tool.tiltUDeg ?? 0,
      tiltVDeg: tool.tiltVDeg ?? 0,
      keep: feature.keep,
    };
  }
  if (tool.kind === 'sketch') {
    return {
      ...base,
      toolKind: 'sketch',
      sketchId: tool.sketchId,
      offsetMm: 0,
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
      draft.plane === feature.tool.plane &&
      Math.abs(draft.offsetMm - feature.tool.offsetMm) < 1e-9 &&
      Math.abs(draft.tiltUDeg - (feature.tool.tiltUDeg ?? 0)) < 1e-9 &&
      Math.abs(draft.tiltVDeg - (feature.tool.tiltVDeg ?? 0)) < 1e-9
    );
  }
  if (feature.tool.kind === 'face') {
    return (
      draft.face !== null &&
      draft.face.featureId === feature.tool.face.featureId &&
      draft.face.role === feature.tool.face.role &&
      Math.abs(draft.offsetMm - feature.tool.offsetMm) < 1e-9 &&
      Math.abs(draft.tiltUDeg - (feature.tool.tiltUDeg ?? 0)) < 1e-9 &&
      Math.abs(draft.tiltVDeg - (feature.tool.tiltVDeg ?? 0)) < 1e-9
    );
  }
  if (feature.tool.kind === 'sketch') {
    return draft.sketchId === feature.tool.sketchId;
  }
  return draft.toolBodyId === feature.tool.toolBodyId;
}

export {
  buildSplitPreviewFeatureList,
  readSplitPreviewVolumes,
  splitPreviewSucceeded,
  splitToolPreviewTone,
} from './splitCommitHelpers';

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

export function formatSplitHint(
  draft: SplitDraft,
  doc: ProjectDocument,
  editingFeatureName?: string | null,
): string {
  if (editingFeatureName) {
    return `Editing ${editingFeatureName} · Body & Keep unlocked`;
  }
  if (draft.toolKind === 'body') {
    const bodyLabel = draft.toolBodyId
      ? findBodyDisplayName(doc, draft.toolBodyId)
      : 'pick a cutting body';
    return `Split body · Body · ${bodyLabel}`;
  }
  if (draft.toolKind === 'sketch') {
    const skName = draft.sketchId
      ? (doc.nodes[draft.sketchId]?.name ?? draft.sketchId)
      : 'pick a closed sketch';
    return `Split body · Sketch · ${skName}`;
  }
  const sign = draft.offsetMm < 0 ? '−' : '+';
  const mag = formatLength(Math.abs(draft.offsetMm), doc.units.displayUnit, {
    precision: doc.units.precision,
  });
  const tiltParts: string[] = [];
  if (Math.abs(draft.tiltUDeg) >= 0.05) {
    tiltParts.push(`U ${draft.tiltUDeg.toFixed(1)}°`);
  }
  if (Math.abs(draft.tiltVDeg) >= 0.05) {
    tiltParts.push(`V ${draft.tiltVDeg.toFixed(1)}°`);
  }
  const tiltSuffix = tiltParts.length > 0 ? ` · ${tiltParts.join(' · ')}` : '';
  if (draft.toolKind === 'face') {
    const target = draft.faceLabel ?? 'click a planar face';
    return `Split body · Face · ${target} ${sign} ${mag}${tiltSuffix}`;
  }
  const axisLabel = draft.plane === 'YZ' ? 'Z (YZ)' : draft.plane === 'XZ' ? 'Y (XZ)' : 'X (XY)';
  return `Split body · Axis · ${axisLabel} ${sign} ${mag}${tiltSuffix}`;
}

export function hasSplitTilt(draft: Pick<SplitDraft, 'tiltUDeg' | 'tiltVDeg'>): boolean {
  return Math.abs(draft.tiltUDeg) >= 1e-6 || Math.abs(draft.tiltVDeg) >= 1e-6;
}

/**
 * True when a new untitled Plane Split misses its target box. Face, Body, tilted, and re-edited Splits are
 * checked by the kernel preview rebuild instead.
 */
export function splitMissesBody(
  bodies: readonly SplittableBody[],
  draft: SplitDraft,
  editId: NodeId | null,
): boolean {
  if (editId !== null || draft.toolKind !== 'plane' || hasSplitTilt(draft)) return false;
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
  if (editing || draft.toolKind !== 'plane' || hasSplitTilt(draft)) {
    return previewError === null && previewOk;
  }
  const target = bodies.find((b) => b.id === draft.bodyId);
  if (!target || !planeCrossesBox(target.boundingBoxMm, draft.plane, draft.offsetMm)) {
    return false;
  }
  return previewError === null;
}

function baseFeatureId(id: NodeId): NodeId {
  return id.endsWith('.A') || id.endsWith('.B') ? id.slice(0, -2) : id;
}

/** Bodies shown in the Split panel pickers (keeps original & other pre-Split bodies available during re-edit). */
export function buildSplitPanelBodies(
  bodies: readonly SplittableBody[],
  doc: ProjectDocument,
  editingFeatureId: NodeId | null,
  draft: SplitDraft | null,
): readonly SplitBodyOption[] {
  if (editingFeatureId === null || draft === null) return bodies;
  const comp = doc.nodes[doc.activeComponentId];
  const features = comp?.kind === 'component' ? comp.features : [];
  const editIdx = features.findIndex((f) => f.id === editingFeatureId);
  const stored = features[editIdx];
  const originalBodyId = stored?.kind === 'split' ? stored.bodyId : draft.bodyId;
  const named = Object.values(doc.nodes).filter(
    (n) =>
      n.kind === 'body' &&
      (n.sourceFeatureId === `${editingFeatureId}.A` ||
        n.sourceFeatureId === `${editingFeatureId}.B`),
  );
  const first =
    named.find((n) => n.kind === 'body' && n.sourceFeatureId?.endsWith('.A')) ?? named[0];
  const originalName =
    first?.name.replace(/ \(2\)$/, '') ??
    (stored?.kind === 'split' ? findDocFeatureName(doc, originalBodyId) : 'Body');
  const others = bodies.filter((b) => {
    if (
      b.id === originalBodyId ||
      b.id === `${editingFeatureId}.A` ||
      b.id === `${editingFeatureId}.B`
    ) {
      return false;
    }
    if (editIdx >= 0) {
      const idx = features.findIndex((f) => f.id === baseFeatureId(b.id));
      if (idx >= editIdx) return false;
    }
    return true;
  });
  return [{ id: originalBodyId, name: originalName }, ...others];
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
    face: attachFaceTopoSignature(
      { kind: 'face', featureId: match.featureId, role: match.role },
      lastRebuild,
      solid.featureId,
      hit.faceId,
    ),
    faceLabel: formatFaceRoleLabel(match.role, featureName, match.plane),
  };
}

export type SplitBodyPickResult =
  | { readonly status: 'ok'; readonly toolBodyId: NodeId }
  | { readonly status: 'same-body' }
  | { readonly status: 'none' };

/** Closed sketches in the active component eligible to split a body. */
export function listSplittableSketches(doc: ProjectDocument): SplitBodyOption[] {
  const out: SplitBodyOption[] = [];
  for (const id of collectComponentAnd2DSketchIds(doc)) {
    const node = doc.nodes[id];
    if (node?.kind === 'sketch' && detectSketchProfiles(node).profiles.length > 0) {
      out.push({ id: node.id, name: node.name });
    }
  }
  return out;
}

/**
 * Smart default for `Part > Split` (`spb-05`, `Q-SP12`):
 * 1) a selected planar face -> `Face` pre-bound to that face;
 * 2) an Outliner-picked, canvas-picked, or visible closed sketch -> `Sketch`;
 * 3) otherwise -> `Axis` defaulting to `Z (YZ)`.
 */
export function resolveDefaultSplitDraft(args: {
  readonly doc: ProjectDocument;
  readonly defaultBodyId: NodeId;
  readonly bodies: readonly SplittableBody[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly meshes: readonly BodyMeshView[];
  readonly lastRebuild: RebuildResult | null;
  readonly outlinerNodeId: NodeId | null;
  readonly pickedSketchIds?: ReadonlySet<NodeId> | undefined;
}): SplitDraft {
  const { doc, defaultBodyId, bodies, selectedSolids, meshes, lastRebuild, outlinerNodeId } = args;
  const faceHit = selectedSolids.find((ref) => ref.kind === 'face' && ref.faceId !== undefined);
  if (faceHit) {
    const picked = resolveSplitFacePick(doc, lastRebuild, meshes, faceHit);
    if (picked.status === 'ok') {
      const faceSolid = meshes.find((m) => m.handleId === faceHit.handleId)?.featureId ?? null;
      const targetBodyId =
        faceSolid && bodies.some((b) => b.id === faceSolid) ? faceSolid : defaultBodyId;
      return {
        ...defaultSplitDraft(targetBodyId),
        toolKind: 'face',
        face: picked.face,
        faceLabel: picked.faceLabel,
        offsetMm: 0,
      };
    }
  }
  const closedSketches = listSplittableSketches(doc);
  const closedSet = new Set(closedSketches.map((s) => s.id));
  const selectedSketchRef = selectedSolids.find(
    (ref) => ref.kind === 'sketch' && ref.sketchId && closedSet.has(ref.sketchId),
  );
  const pickedSketch =
    selectedSketchRef?.sketchId ??
    (outlinerNodeId && closedSet.has(outlinerNodeId) ? outlinerNodeId : null) ??
    [...(args.pickedSketchIds ?? [])].find((id) => closedSet.has(id)) ??
    closedSketches
      .slice()
      .reverse()
      .find((sk) => isNodeShown(doc, sk.id))?.id ??
    null;
  if (pickedSketch !== null) {
    return {
      ...defaultSplitDraft(defaultBodyId),
      toolKind: 'sketch',
      sketchId: pickedSketch,
    };
  }
  return defaultSplitDraft(defaultBodyId, 'YZ', 0);
}

export { resolveSplitPlaneVisual, type SplitPlaneVisual } from './splitPlaneVisual';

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

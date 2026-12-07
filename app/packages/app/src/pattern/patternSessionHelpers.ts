import {
  formatLength,
  type Feature,
  type LinearPatternFeature,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { ModelSelectionRef, ToolPreviewTone } from '@3da/render';
import {
  buildLinearPatternFeature,
  defaultPatternDraft,
  patternTotalSpanMm,
  validatePatternDraft,
  type PatternBodyOption,
  type PatternDraft,
} from '../../../features/pattern/src/index';
import { MAX_LINEAR_PATTERN_PREVIEW_COUNT } from '../../../features/pattern/src/manifest';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';

export const PATTERN_PREVIEW_ID = 'preview-pattern';

function findBodyName(doc: ProjectDocument, sourceFeatureId: NodeId): string {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === sourceFeatureId) {
      return node.name;
    }
  }
  return sourceFeatureId;
}

/** Lists committed bodies that can seed a Linear pattern. */
export function listPatternableBodies(
  doc: ProjectDocument,
  meshes: readonly BodyMeshView[],
): PatternBodyOption[] {
  const result: PatternBodyOption[] = [];
  for (const mesh of meshes) {
    if (mesh.featureId === null) continue;
    result.push({
      id: mesh.featureId,
      name: findBodyName(doc, mesh.featureId),
    });
  }
  return result;
}

/** Resolves default seed body from canvas selection, Outliner, timeline, or last body. */
export function resolveDefaultPatternBodyId(
  bodies: readonly PatternBodyOption[],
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
  if (timelineFeatureId && known.has(timelineFeatureId)) return timelineFeatureId;
  return bodies[bodies.length - 1]?.id ?? null;
}

/** Rebuilds the editable draft from an existing LinearPatternFeature row. */
export function patternDraftFromFeature(feature: LinearPatternFeature): PatternDraft {
  const base = defaultPatternDraft(feature.bodyId);
  if (feature.direction.kind === 'base') {
    return {
      ...base,
      axis: feature.direction.axis,
      flip: Boolean(feature.direction.flip),
      customDir: null,
      count: feature.count,
      distanceMode: feature.distanceMode,
      distanceMm: feature.distanceMm,
      result: feature.result,
    };
  }
  return {
    ...base,
    flip: false,
    customDir: {
      dir: { ...feature.direction.dir },
      label: feature.direction.label ?? 'Picked edge',
    },
    count: feature.count,
    distanceMode: feature.distanceMode,
    distanceMm: feature.distanceMm,
    result: feature.result,
  };
}

/** True when editing would produce zero change (OK adds no undo step). */
export function patternDraftMatchesFeature(
  draft: PatternDraft,
  feature: LinearPatternFeature,
): boolean {
  if (
    draft.bodyId !== feature.bodyId ||
    draft.count !== feature.count ||
    draft.distanceMode !== feature.distanceMode ||
    Math.abs(draft.distanceMm - feature.distanceMm) >= 1e-9 ||
    draft.result !== feature.result
  ) {
    return false;
  }
  if (draft.customDir !== null) {
    if (feature.direction.kind !== 'vector') return false;
    const sign = draft.flip ? -1 : 1;
    return (
      Math.abs(draft.customDir.dir.x * sign - feature.direction.dir.x) < 1e-9 &&
      Math.abs(draft.customDir.dir.y * sign - feature.direction.dir.y) < 1e-9 &&
      Math.abs(draft.customDir.dir.z * sign - feature.direction.dir.z) < 1e-9
    );
  }
  if (feature.direction.kind !== 'base') return false;
  return draft.axis === feature.direction.axis && draft.flip === Boolean(feature.direction.flip);
}

/** Builds the preview feature list with count capped at `MAX_LINEAR_PATTERN_PREVIEW_COUNT` (20). */
export function buildPatternPreviewFeatureList(
  features: readonly Feature[],
  editId: NodeId | null,
  draft: PatternDraft,
): Feature[] {
  const previewCount = Math.min(draft.count, MAX_LINEAR_PATTERN_PREVIEW_COUNT);
  const previewDraft: PatternDraft =
    draft.distanceMode === 'total' && draft.count > MAX_LINEAR_PATTERN_PREVIEW_COUNT
      ? {
          ...draft,
          count: previewCount,
          distanceMm: (draft.distanceMm / (draft.count - 1)) * (previewCount - 1),
        }
      : { ...draft, count: previewCount };
  const preview = buildLinearPatternFeature(editId ?? PATTERN_PREVIEW_ID, 'Preview', previewDraft);
  if (editId === null) return [...features, preview];
  return features.map((f) => (f.id === editId ? { ...preview, name: f.name } : f));
}

export function patternToolPreviewTone(errorMessage: string | null): ToolPreviewTone | null {
  return errorMessage === null ? 'add' : null;
}

/** Reads preview status, warning message, and error from the last kernel preview rebuild. */
export function readPatternPreviewResult(
  rebuild: Pick<RebuildController, 'getLastPreviewResult'>,
  resultFeatureId: NodeId,
): { readonly ok: boolean; readonly warning: string | null; readonly error: string | null } {
  const res = rebuild.getLastPreviewResult();
  if (!res) return { ok: false, warning: null, error: null };
  if (res.status === 'rolled-back') {
    return {
      ok: false,
      warning: null,
      error: res.error?.message ?? 'Linear pattern failed.',
    };
  }
  const rep = res.featureReports.find((r) => r.featureId === resultFeatureId);
  return {
    ok: true,
    warning: rep?.status === 'warning' ? (rep.message ?? null) : null,
    error: null,
  };
}

/** Status pill hint while Linear pattern is open (`solid-08-linear-pattern`). */
export function formatPatternHint(draft: PatternDraft, doc: ProjectDocument): string {
  const bodyName = findBodyName(doc, draft.bodyId);
  const dirLabel = draft.customDir
    ? draft.customDir.label
    : `${draft.flip ? '−' : ''}${draft.axis.toUpperCase()}`;
  const span = formatLength(patternTotalSpanMm(draft), doc.units.displayUnit, {
    precision: doc.units.precision,
  });
  const capNote =
    draft.count > MAX_LINEAR_PATTERN_PREVIEW_COUNT
      ? ` · previewing ${String(MAX_LINEAR_PATTERN_PREVIEW_COUNT)}`
      : '';
  return `Linear pattern · ${bodyName} × ${String(draft.count)} along ${dirLabel} · ${span}${capNote}`;
}

export function canCommitPattern(
  draft: PatternDraft | null,
  kernelStatus: 'idle' | 'loading' | 'ready' | 'error',
  previewError: string | null,
  previewOk: boolean,
): boolean {
  if (!draft || kernelStatus !== 'ready') return false;
  if (validatePatternDraft(draft) !== null) return false;
  return previewError === null && previewOk;
}

export type PatternEdgePickResult =
  | {
      readonly status: 'ok';
      readonly dir: { x: number; y: number; z: number };
      readonly label: string;
    }
  | { readonly status: 'curved' }
  | { readonly status: 'none' };

/** Extracts a unit direction vector from a clicked straight 3D edge group. */
export function resolvePatternEdgePick(
  doc: ProjectDocument,
  meshes: readonly BodyMeshView[],
  hit: ModelSelectionRef | null,
): PatternEdgePickResult {
  if (!hit || hit.edgeId === undefined) return { status: 'none' };
  const mesh = meshes.find((m) => m.handleId === hit.handleId);
  const edgePts = mesh?.mesh.edgePositionsMm;
  const group = mesh?.mesh.edgeGroups?.find((g) => g.edgeId === hit.edgeId);
  if (!mesh || !edgePts || !group || group.count < 2) return { status: 'none' };
  const base = group.start * 3;
  const dx = (edgePts[base + 3] ?? 0) - (edgePts[base] ?? 0);
  const dy = (edgePts[base + 4] ?? 0) - (edgePts[base + 1] ?? 0);
  const dz = (edgePts[base + 5] ?? 0) - (edgePts[base + 2] ?? 0);
  const len = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(len) || len <= 1e-6) return { status: 'curved' };
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;
  for (let i = 2; i < group.count; i += 2) {
    const idx = (group.start + i) * 3;
    const sx = (edgePts[idx + 3] ?? 0) - (edgePts[idx] ?? 0);
    const sy = (edgePts[idx + 4] ?? 0) - (edgePts[idx + 1] ?? 0);
    const sz = (edgePts[idx + 5] ?? 0) - (edgePts[idx + 2] ?? 0);
    const sl = Math.hypot(sx, sy, sz);
    if (sl <= 1e-6) continue;
    const dot = Math.abs((sx / sl) * ux + (sy / sl) * uy + (sz / sl) * uz);
    if (dot < 0.999) return { status: 'curved' };
  }
  const bodyLabel = mesh.featureId ? findBodyName(doc, mesh.featureId) : 'Body';
  return { status: 'ok', dir: { x: ux, y: uy, z: uz }, label: `${bodyLabel} · Edge` };
}

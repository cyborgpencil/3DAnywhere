import {
  findBodyForFeature,
  getMeshBodies,
  getScanNodes,
  type BooleanFeature,
  type BooleanOperation,
  type Feature,
  type HostBodyMeshView,
  type HostRebuildSummary,
  type ModelSelectionRef,
  type NodeId,
  type ProjectDocument,
  type ToolPreviewTone,
} from '@3da/core';
import type { BooleanBodyOption, BooleanDraft, BooleanPreviewStats } from './session';

export const BOOLEAN_PREVIEW_ID = 'preview-boolean';
export const NO_SHARED_VOLUME_MESSAGE = 'No shared volume between the bodies.';

/** Intersect with nothing in common reads as a plain sentence instead of the kernel's wording. */
export function friendlyBooleanError(operation: BooleanOperation, message: string): string {
  return operation === 'intersect' && /zero volume/i.test(message)
    ? NO_SHARED_VOLUME_MESSAGE
    : message;
}

/** The Boolean error of the last preview rebuild (null when it built), so OK never applies a failed preview. */
export function booleanPreviewError(
  result: HostRebuildSummary | null,
  featureId: NodeId | null,
  operation: BooleanOperation,
): string | null {
  if (!result) return null;
  const report = result.featureReports.find(
    (r) => r.featureId === (featureId ?? BOOLEAN_PREVIEW_ID),
  );
  if (result.status !== 'rolled-back' && report?.status !== 'failed') return null;
  return friendlyBooleanError(
    operation,
    report?.message ?? result.error?.message ?? 'Boolean operation failed.',
  );
}

/** The whole result shows as the turquoise ghost once target and tools are picked and the preview did not fail. */
export function booleanToolPreviewTone(
  draft: BooleanDraft | null,
  stats: BooleanPreviewStats,
): ToolPreviewTone | null {
  if (!draft || draft.targetBodyId === null || draft.toolBodyIds.length === 0) return null;
  return stats.status === 'error' ? null : 'add';
}

/** True when the draft equals the stored Boolean (an OK with no change adds no undo step). */
export function booleanDraftMatchesFeature(draft: BooleanDraft, feature: BooleanFeature): boolean {
  return (
    draft.operation === feature.operation &&
    draft.targetBodyId === feature.targetBodyId &&
    draft.keepTools === feature.keepTools &&
    draft.toolBodyIds.length === feature.toolBodyIds.length &&
    draft.toolBodyIds.every((id, i) => id === feature.toolBodyIds[i])
  );
}

export function bodyDisplayName(
  doc: ProjectDocument,
  features: readonly Feature[],
  featureId: NodeId,
): string {
  const body = findBodyForFeature(doc, featureId);
  if (body) return body.name;
  return features.find((f) => f.id === featureId)?.name ?? featureId;
}

export function collectAvailableBodies(
  doc: ProjectDocument,
  features: readonly Feature[],
  meshes: readonly HostBodyMeshView[],
  lastResult: HostRebuildSummary | null,
  editingFeature: BooleanFeature | null,
): BooleanBodyOption[] {
  const shapes = lastResult?.shapes ?? [];
  const list: BooleanBodyOption[] = [];
  const seen = new Set<NodeId>();
  const add = (featureId: NodeId, volumeMm3: number) => {
    if (seen.has(featureId)) return;
    seen.add(featureId);
    const body = findBodyForFeature(doc, featureId);
    list.push({
      featureId,
      name: bodyDisplayName(doc, features, featureId),
      volumeMm3,
      bodyKind: 'brep',
      bodyId: body?.id ?? null,
    });
  };
  for (const shape of shapes) {
    if (shape.featureId && shape.volumeMm3 > 0) add(shape.featureId, shape.volumeMm3);
  }
  if (list.length === 0) {
    for (const view of meshes) {
      if (view.featureId) add(view.featureId, 1);
    }
  }
  for (const meshBody of getMeshBodies(doc)) {
    if (!meshBody.visible) continue;
    const id = `mesh:${meshBody.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    list.push({
      featureId: id,
      name: meshBody.name,
      volumeMm3: 0,
      bodyKind: 'mesh',
      bodyId: meshBody.id,
    });
  }
  for (const scan of getScanNodes(doc)) {
    if (!scan.visible || scan.triangleCount <= 0) continue;
    const id = `scan:${scan.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    list.push({
      featureId: id,
      name: scan.name,
      volumeMm3: 0,
      bodyKind: 'scan',
      scanId: scan.id,
    });
  }
  if (editingFeature) {
    for (const id of [editingFeature.targetBodyId, ...editingFeature.toolBodyIds]) {
      if (!seen.has(id)) add(id, 0);
    }
  }
  return list;
}

/** True when a Boolean draft requires the hybrid `manifold-3d` mesh worker route. */
export function isHybridBooleanDraft(
  draft: BooleanDraft,
  bodies: readonly BooleanBodyOption[],
): boolean {
  if (draft.operation === 'subtract' && (draft.clearanceMm ?? 0) > 0) return true;
  const byId = new Map(bodies.map((b) => [b.featureId, b]));
  const target = draft.targetBodyId ? byId.get(draft.targetBodyId) : undefined;
  if (target?.bodyKind === 'mesh' || target?.bodyKind === 'scan') return true;
  for (const toolId of draft.toolBodyIds) {
    const tool = byId.get(toolId);
    if (tool?.bodyKind === 'mesh' || tool?.bodyKind === 'scan') return true;
  }
  return false;
}

export function preselectedFeatureIds(
  selected: readonly ModelSelectionRef[],
  meshes: readonly HostBodyMeshView[],
): NodeId[] {
  const ids: NodeId[] = [];
  for (const item of selected) {
    const view = meshes.find((m) => m.handleId === item.handleId);
    if (view?.featureId && !ids.includes(view.featureId)) {
      ids.push(view.featureId);
    }
  }
  return ids;
}

export function buildPreviewFeatures(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  previewFeature: BooleanFeature,
): Feature[] {
  if (!editingFeatureId) return [...features, previewFeature];
  return features.map((f) =>
    f.id === editingFeatureId ? { ...f, ...previewFeature, id: f.id, name: f.name } : f,
  );
}

export function computePreviewStats(
  draft: BooleanDraft,
  bodies: readonly BooleanBodyOption[],
  previewResult: HostRebuildSummary | null,
  editingFeatureId: NodeId | null,
): BooleanPreviewStats {
  const beforeCount = bodies.length;
  const targetVol = bodies.find((b) => b.featureId === draft.targetBodyId)?.volumeMm3 ?? null;
  if (draft.targetBodyId === null || draft.toolBodyIds.length === 0) {
    return {
      status: 'incomplete',
      bodyCountBefore: beforeCount,
      bodyCountAfter: beforeCount,
      volumeBeforeMm3: targetVol,
      volumeAfterMm3: null,
      message:
        draft.targetBodyId === null ? 'Pick a target body.' : 'Pick one or more tool bodies.',
    };
  }
  const expectedAfter = draft.keepTools
    ? beforeCount
    : Math.max(1, beforeCount - draft.toolBodyIds.length);
  if (isHybridBooleanDraft(draft, bodies)) {
    const clearanceNote =
      draft.operation === 'subtract' && (draft.clearanceMm ?? 0) > 0
        ? ` (+${String(draft.clearanceMm)} mm clearance)`
        : '';
    return {
      status: 'ok',
      bodyCountBefore: beforeCount,
      bodyCountAfter: expectedAfter,
      volumeBeforeMm3: targetVol,
      volumeAfterMm3: null,
      message: `Hybrid route: output will be a Mesh-only body${clearanceNote} (STL/3MF; not smooth STEP).`,
    };
  }
  const previewId = editingFeatureId ?? BOOLEAN_PREVIEW_ID;
  const report = previewResult?.featureReports.find((r) => r.featureId === previewId);
  if (previewResult?.status === 'rolled-back' || report?.status === 'failed') {
    return {
      status: 'error',
      bodyCountBefore: beforeCount,
      bodyCountAfter: beforeCount,
      volumeBeforeMm3: targetVol,
      volumeAfterMm3: null,
      message: friendlyBooleanError(
        draft.operation,
        report?.message ?? previewResult?.error?.message ?? 'Boolean operation failed.',
      ),
    };
  }
  if (previewResult?.status === 'ok' && report) {
    const resultShape = previewResult.shapes.find((s) => s.featureId === draft.targetBodyId);
    return {
      status: report.status === 'warning' ? 'warning' : 'ok',
      bodyCountBefore: beforeCount,
      bodyCountAfter: previewResult.shapes.length,
      volumeBeforeMm3: targetVol,
      volumeAfterMm3: resultShape?.volumeMm3 ?? report.volumeMm3,
      message: report.message ?? null,
    };
  }
  return {
    status: 'ok',
    bodyCountBefore: beforeCount,
    bodyCountAfter: expectedAfter,
    volumeBeforeMm3: targetVol,
    volumeAfterMm3: null,
    message: null,
  };
}

export function formatFallbackHint(
  draft: BooleanDraft,
  bodies: readonly BooleanBodyOption[],
): string {
  const op =
    draft.operation === 'union'
      ? 'Union'
      : draft.operation === 'subtract'
        ? 'Subtract'
        : 'Intersect';
  const nameOf = (id: NodeId): string => bodies.find((b) => b.featureId === id)?.name ?? id;
  if (!draft.targetBodyId) return `${op} · pick target`;
  if (draft.toolBodyIds.length === 0) return `${op} · ${nameOf(draft.targetBodyId)} · pick tool`;
  const sym = draft.operation === 'union' ? '+' : draft.operation === 'subtract' ? '−' : '∩';
  return `${op} · ${nameOf(draft.targetBodyId)} ${sym} ${String(draft.toolBodyIds.length)} tool`;
}

export function activeContextName(doc: ProjectDocument): string {
  const comp = doc.nodes[doc.activeComponentId];
  const raw = comp?.kind === 'component' ? comp.name : 'Part 1';
  const match = /^Component (\d+)$/.exec(raw);
  return match?.[1] ? `Part ${match[1]}` : raw;
}

export const EMPTY_PREVIEW_STATS = (bodyCount: number): BooleanPreviewStats => ({
  status: 'incomplete',
  bodyCountBefore: bodyCount,
  bodyCountAfter: bodyCount,
  volumeBeforeMm3: null,
  volumeAfterMm3: null,
  message: null,
});

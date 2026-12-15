import {
  formatLength,
  getComponentNode,
  type Feature,
  type HostBodyMeshView,
  type HostRebuildSummary,
  type LinearPatternFeature,
  type ModelSelectionRef,
  type NodeId,
  type PatternDirection,
  type ProjectDocument,
  type ToolPreviewTone,
} from '@3da/core';
import {
  buildLinearPatternFeature,
  defaultFeaturePatternDraft,
  defaultPatternDraft,
  patternInstanceCount,
  patternTotalSpan2Mm,
  patternTotalSpanMm,
  validatePatternDraft,
} from './applyPattern';
import {
  MAX_LINEAR_PATTERN_PREVIEW_COUNT,
  type PatternCircularPointNormal,
  type PatternCustomDirection,
  type PatternDraft,
} from './manifest';
import type {
  PatternAxisNodeOption,
  PatternBodyOption,
  PatternFeatureOption,
} from './PatternPanel';

export const PATTERN_PREVIEW_ID = 'preview-pattern';

export type { PatternCircularPointNormal, PatternCustomDirection };

function findBodyName(doc: ProjectDocument, sourceFeatureId: NodeId): string {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === sourceFeatureId) {
      return node.name;
    }
  }
  return sourceFeatureId;
}

/** Lists committed bodies that can seed a Pattern. */
export function listPatternableBodies(
  doc: ProjectDocument,
  meshes: readonly HostBodyMeshView[],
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

function featureKindBadge(feature: Feature): string {
  if (feature.kind === 'fillet') return feature.mode === 'chamfer' ? 'Cham' : 'Fillet';
  if (feature.kind === 'extrude') return feature.operation === 'intersect' ? 'Int' : 'Boss';
  const labels: Partial<Record<Feature['kind'], string>> = {
    hole: 'Hole',
    cut: 'Cut',
    revolve: 'Rev',
    sweep: 'Sweep',
    loft: 'Loft',
  };
  return labels[feature.kind] ?? feature.kind;
}

function directHostRef(feat: Feature): NodeId | null {
  if (feat.kind === 'hole') return feat.targetBodyId ?? feat.face.featureId;
  if (feat.kind === 'cut') return feat.targetBodyIds[0] ?? null;
  if (
    feat.kind === 'extrude' ||
    feat.kind === 'revolve' ||
    feat.kind === 'sweep' ||
    feat.kind === 'loft'
  ) {
    return feat.targetBodyIds?.[0] ?? null;
  }
  if (feat.kind === 'fillet') return feat.edges[0]?.featureId ?? null;
  return null;
}

function resolveHostBodyFeatureId(
  doc: ProjectDocument,
  features: readonly Feature[],
  seed: Feature,
  meshFeatureIds: ReadonlySet<NodeId>,
): NodeId | null {
  const byId = new Map(features.map((f) => [f.id, f]));
  const visited = new Set<NodeId>();
  let cur: NodeId | null = directHostRef(seed);
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    if (meshFeatureIds.has(cur)) return cur;
    const node = doc.nodes[cur];
    if (node?.kind === 'body' && node.sourceFeatureId) {
      if (meshFeatureIds.has(node.sourceFeatureId)) return node.sourceFeatureId;
      cur = node.sourceFeatureId;
      continue;
    }
    const upstream = byId.get(cur);
    if (!upstream) break;
    cur = directHostRef(upstream);
  }
  const firstMesh = meshFeatureIds.values().next();
  return firstMesh.done ? null : firstMesh.value;
}

/** Lists upstream non-suppressed solid-modifying features eligible for feature patterning. */
export function listPatternableFeatures(
  doc: ProjectDocument,
  meshes: readonly HostBodyMeshView[],
  editingFeatureId: NodeId | null = null,
): PatternFeatureOption[] {
  const features = getComponentNode(doc, doc.activeComponentId)?.features ?? [];
  const limit = editingFeatureId
    ? features.findIndex((f) => f.id === editingFeatureId)
    : features.length;
  const pool = limit >= 0 ? features.slice(0, limit) : features;
  const meshIds = new Set(meshes.map((m) => m.featureId).filter((id): id is NodeId => id !== null));
  const result: PatternFeatureOption[] = [];
  for (const feat of pool) {
    if (feat.suppressed) continue;
    const extOp =
      feat.kind === 'extrude' ||
      feat.kind === 'revolve' ||
      feat.kind === 'sweep' ||
      feat.kind === 'loft'
        ? (feat.operation ?? 'new-body')
        : null;
    const isPatternable =
      feat.kind === 'hole' ||
      feat.kind === 'cut' ||
      feat.kind === 'fillet' ||
      (extOp !== null && extOp !== 'new-body');
    if (!isPatternable) continue;
    const hostBodyId = resolveHostBodyFeatureId(doc, pool, feat, meshIds);
    if (!hostBodyId) continue;
    result.push({
      id: feat.id,
      name: feat.name,
      badge: featureKindBadge(feat),
      hostBodyId,
    });
  }
  return result;
}

/** Lists construction axis nodes in the active document for circular patterns. */
export function listPatternAxisOptions(doc: ProjectDocument): PatternAxisNodeOption[] {
  const out: PatternAxisNodeOption[] = [];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'axis') out.push({ id: node.id, label: node.name });
  }
  return out;
}

/** Resolves default seed body from canvas selection, Outliner, timeline, or last body. */
export function resolveDefaultPatternBodyId(
  bodies: readonly PatternBodyOption[],
  selectedSolids: readonly ModelSelectionRef[],
  meshes: readonly HostBodyMeshView[],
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

/** Resolves default Feature Pattern seed when user clicks Pattern/Array while a feature is selected. */
export function resolveDefaultFeatureSeed(
  patternableFeatures: readonly PatternFeatureOption[],
  timelineFeatureId: NodeId | null,
): PatternFeatureOption | null {
  if (!timelineFeatureId) return null;
  return patternableFeatures.find((f) => f.id === timelineFeatureId) ?? null;
}

function splitDirection(dir: PatternDirection | undefined): {
  readonly axis: 'x' | 'y' | 'z';
  readonly flip: boolean;
  readonly customDir: PatternCustomDirection | null;
} {
  if (!dir) return { axis: 'x', flip: false, customDir: null };
  if (dir.kind === 'base') {
    return { axis: dir.axis, flip: Boolean(dir.flip), customDir: null };
  }
  return {
    axis: 'x',
    flip: false,
    customDir: { dir: { ...dir.dir }, label: dir.label ?? 'Picked edge' },
  };
}

/** Rebuilds the editable draft from an existing LinearPatternFeature row. */
export function patternDraftFromFeature(feature: LinearPatternFeature): PatternDraft {
  const base = defaultPatternDraft(feature.bodyId);
  const d1 = splitDirection(feature.direction);
  const d2 = splitDirection(feature.direction2);
  const circ = feature.circularAxis;
  const circKind = circ ? circ.kind : 'base';
  return {
    ...base,
    targetKind: feature.targetKind ?? 'bodies',
    featureIds: feature.featureIds ? [...feature.featureIds] : [],
    arrangement: feature.arrangement ?? 'linear',
    axis: d1.axis,
    flip: d1.flip,
    customDir: d1.customDir,
    count: feature.count,
    distanceMode: feature.distanceMode,
    distanceMm: feature.distanceMm,
    axis2: feature.direction2 ? d2.axis : 'y',
    flip2: d2.flip,
    customDir2: d2.customDir,
    count2: feature.count2 ?? 2,
    distanceMode2: feature.distanceMode2 ?? 'spacing',
    distance2Mm: feature.distance2Mm ?? 15,
    circularAxisKind: circKind,
    circularBaseAxis: circ?.kind === 'base' ? circ.axis : 'z',
    circularAxisId: circ?.kind === 'axis-node' ? circ.axisId : '',
    circularPointNormal:
      circ?.kind === 'point-normal'
        ? {
            originMm: { ...circ.originMm },
            dir: { ...circ.dir },
            label: circ.label ?? 'Picked face',
          }
        : null,
    circularCenterMode: feature.centerMode ?? 'body-center',
    circularFlip: feature.direction.kind === 'base' && Boolean(feature.direction.flip),
    angleMode: feature.angleMode ?? 'total',
    totalAngleDeg: feature.totalAngleDeg ?? 360,
    result: feature.result,
  };
}

function sameDirection(a: PatternDirection, b: PatternDirection): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'base' && b.kind === 'base') {
    return a.axis === b.axis && Boolean(a.flip) === Boolean(b.flip);
  }
  if (a.kind === 'vector' && b.kind === 'vector') {
    return (
      Math.abs(a.dir.x - b.dir.x) < 1e-9 &&
      Math.abs(a.dir.y - b.dir.y) < 1e-9 &&
      Math.abs(a.dir.z - b.dir.z) < 1e-9
    );
  }
  return false;
}

/** True when editing would produce zero change (OK adds no undo step). */
export function patternDraftMatchesFeature(
  draft: PatternDraft,
  feature: LinearPatternFeature,
): boolean {
  const built = buildLinearPatternFeature(feature.id, feature.name, draft);
  if (
    built.bodyId !== feature.bodyId ||
    (built.targetKind ?? 'bodies') !== (feature.targetKind ?? 'bodies') ||
    (built.arrangement ?? 'linear') !== (feature.arrangement ?? 'linear') ||
    built.count !== feature.count ||
    built.distanceMode !== feature.distanceMode ||
    Math.abs(built.distanceMm - feature.distanceMm) >= 1e-9 ||
    built.result !== feature.result ||
    !sameDirection(built.direction, feature.direction)
  ) {
    return false;
  }
  const fA = built.featureIds ?? [];
  const fB = feature.featureIds ?? [];
  if (fA.length !== fB.length || fA.some((id, i) => id !== fB[i])) return false;
  if (built.arrangement === 'grid') {
    if (
      built.count2 !== feature.count2 ||
      (built.distanceMode2 ?? 'spacing') !== (feature.distanceMode2 ?? 'spacing') ||
      Math.abs((built.distance2Mm ?? 0) - (feature.distance2Mm ?? 0)) >= 1e-9 ||
      !built.direction2 ||
      !feature.direction2 ||
      !sameDirection(built.direction2, feature.direction2)
    ) {
      return false;
    }
  }
  if (built.arrangement === 'circular') {
    if (
      Math.abs((built.totalAngleDeg ?? 360) - (feature.totalAngleDeg ?? 360)) >= 1e-9 ||
      (built.angleMode ?? 'total') !== (feature.angleMode ?? 'total') ||
      (built.centerMode ?? 'body-center') !== (feature.centerMode ?? 'body-center') ||
      JSON.stringify(built.circularAxis) !== JSON.stringify(feature.circularAxis)
    ) {
      return false;
    }
  }
  return true;
}

/** Builds the preview feature list with instance count capped at `MAX_LINEAR_PATTERN_PREVIEW_COUNT` (20). */
export function buildPatternPreviewFeatureList(
  features: readonly Feature[],
  editId: NodeId | null,
  draft: PatternDraft,
): Feature[] {
  let previewDraft: PatternDraft = draft;
  if (draft.arrangement === 'grid') {
    const c1 = Math.min(draft.count, MAX_LINEAR_PATTERN_PREVIEW_COUNT);
    const maxC2 = Math.max(2, Math.floor(MAX_LINEAR_PATTERN_PREVIEW_COUNT / c1));
    const c2 = Math.min(draft.count2, maxC2);
    const d1 =
      draft.distanceMode === 'total' && c1 !== draft.count
        ? (draft.distanceMm / (draft.count - 1)) * (c1 - 1)
        : draft.distanceMm;
    const d2 =
      draft.distanceMode2 === 'total' && c2 !== draft.count2
        ? (draft.distance2Mm / (draft.count2 - 1)) * (c2 - 1)
        : draft.distance2Mm;
    previewDraft = { ...draft, count: c1, distanceMm: d1, count2: c2, distance2Mm: d2 };
  } else if (draft.count > MAX_LINEAR_PATTERN_PREVIEW_COUNT) {
    const previewCount = MAX_LINEAR_PATTERN_PREVIEW_COUNT;
    const dist =
      draft.arrangement === 'linear' && draft.distanceMode === 'total'
        ? (draft.distanceMm / (draft.count - 1)) * (previewCount - 1)
        : draft.distanceMm;
    previewDraft = { ...draft, count: previewCount, distanceMm: dist };
  }
  const preview = buildLinearPatternFeature(editId ?? PATTERN_PREVIEW_ID, 'Preview', previewDraft);
  if (editId === null) return [...features, preview];
  return features.map((f) => (f.id === editId ? { ...preview, name: f.name } : f));
}

export function patternToolPreviewTone(errorMessage: string | null): ToolPreviewTone | null {
  return errorMessage === null ? 'add' : null;
}

export type PatternPreviewReader = {
  readonly getLastPreviewResult?: (() => HostRebuildSummary | null) | undefined;
  readonly getPreviewResult?: (() => HostRebuildSummary | null) | undefined;
};

/** Reads preview status, warning message, and error from the last kernel preview rebuild. */
export function readPatternPreviewResult(
  rebuild: PatternPreviewReader,
  resultFeatureId: NodeId,
): { readonly ok: boolean; readonly warning: string | null; readonly error: string | null } {
  const res = rebuild.getLastPreviewResult?.() ?? rebuild.getPreviewResult?.() ?? null;
  if (!res) return { ok: false, warning: null, error: null };
  if (res.status === 'rolled-back') {
    return { ok: false, warning: null, error: res.error?.message ?? 'Pattern failed.' };
  }
  const rep = res.featureReports.find((r) => r.featureId === resultFeatureId);
  return {
    ok: true,
    warning: rep?.status === 'warning' ? (rep.message ?? null) : null,
    error: null,
  };
}

/** Status pill hint while Pattern is open (`solid-08-linear-pattern` & `feature-array`). */
export function formatPatternHint(draft: PatternDraft, doc: ProjectDocument): string {
  const bodyName = findBodyName(doc, draft.bodyId);
  const compFeatures = getComponentNode(doc, doc.activeComponentId)?.features ?? [];
  const targetLabel =
    draft.targetKind === 'features' && draft.featureIds.length > 0
      ? draft.featureIds.map((id) => compFeatures.find((f) => f.id === id)?.name ?? id).join(' + ')
      : bodyName;
  const total = patternInstanceCount(draft);
  const capNote =
    total > MAX_LINEAR_PATTERN_PREVIEW_COUNT
      ? ` · previewing ${String(MAX_LINEAR_PATTERN_PREVIEW_COUNT)}`
      : '';
  if (draft.arrangement === 'circular') {
    return `Circular pattern · ${targetLabel} × ${String(draft.count)} (${String(draft.totalAngleDeg)}°)${capNote}`;
  }
  if (draft.arrangement === 'grid') {
    const s1 = formatLength(patternTotalSpanMm(draft), doc.units.displayUnit, {
      precision: doc.units.precision,
    });
    const s2 = formatLength(patternTotalSpan2Mm(draft), doc.units.displayUnit, {
      precision: doc.units.precision,
    });
    return `Grid pattern · ${targetLabel} × ${String(draft.count)}×${String(draft.count2)} (${s1} × ${s2})${capNote}`;
  }
  const dirLabel = draft.customDir
    ? draft.customDir.label
    : `${draft.flip ? '−' : ''}${draft.axis.toUpperCase()}`;
  const span = formatLength(patternTotalSpanMm(draft), doc.units.displayUnit, {
    precision: doc.units.precision,
  });
  return `Linear pattern · ${targetLabel} × ${String(draft.count)} along ${dirLabel} · ${span}${capNote}`;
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
  meshes: readonly HostBodyMeshView[],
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

export type PatternFacePickResult =
  | {
      readonly status: 'ok';
      readonly originMm: { x: number; y: number; z: number };
      readonly normal: { x: number; y: number; z: number };
      readonly uDir: { x: number; y: number; z: number };
      readonly vDir: { x: number; y: number; z: number };
      readonly label: string;
    }
  | { readonly status: 'none' };

/** Extracts planar face center, normal, and orthonormal U/V axes from a clicked face. */
export function resolvePatternFacePick(
  doc: ProjectDocument,
  meshes: readonly HostBodyMeshView[],
  shapes: HostRebuildSummary['shapes'],
  hit: ModelSelectionRef | null,
): PatternFacePickResult {
  if (!hit || hit.faceId === undefined) return { status: 'none' };
  const mesh = meshes.find((m) => m.handleId === hit.handleId);
  const shape = shapes.find((s) => s.handleId === hit.handleId);
  const face = shape?.faces?.find((f) => f.faceId === hit.faceId);
  if (!mesh || !face?.planar || !face.plane) return { status: 'none' };
  const { originMm, normal, xAxis } = face.plane;
  const vDir = {
    x: normal.y * xAxis.z - normal.z * xAxis.y,
    y: normal.z * xAxis.x - normal.x * xAxis.z,
    z: normal.x * xAxis.y - normal.y * xAxis.x,
  };
  const bodyLabel = mesh.featureId ? findBodyName(doc, mesh.featureId) : 'Body';
  return {
    status: 'ok',
    originMm: { ...originMm },
    normal: { ...normal },
    uDir: { ...xAxis },
    vDir,
    label: face.role ? `${bodyLabel} · ${face.role}` : `${bodyLabel} · Face`,
  };
}

export { defaultFeaturePatternDraft };

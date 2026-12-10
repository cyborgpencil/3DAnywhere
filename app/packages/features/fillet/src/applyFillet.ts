import {
  addFeatureCommand,
  replaceFeatureCommand,
  updateFeatureCommand,
  type DocumentStore,
  type EdgeRef,
  type FilletFeature,
  type FilletMode,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { canonicalizeEdgeRef, edgeRefKey } from './edgeRefs';
import {
  DEFAULT_CHAMFER_ANGLE_DEG,
  DEFAULT_CHAMFER_DISTANCE_MM,
  DEFAULT_FILLET_RADIUS_MM,
} from './manifest';
import type { FilletDraft } from './types';

function dedupeEdgeRefs(edges: readonly EdgeRef[]): EdgeRef[] {
  const seen = new Set<string>();
  const out: EdgeRef[] = [];
  for (const edge of edges) {
    const c = canonicalizeEdgeRef(edge);
    const k = edgeRefKey(c);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(c);
    }
  }
  return out;
}

export function defaultFilletDraft(
  mode: FilletMode,
  initialEdges: readonly EdgeRef[] = [],
): FilletDraft {
  return {
    mode,
    edges: dedupeEdgeRefs(initialEdges),
    radiusMm: DEFAULT_FILLET_RADIUS_MM,
    chamferType: 'equal',
    distanceMm: DEFAULT_CHAMFER_DISTANCE_MM,
    distance2Mm: DEFAULT_CHAMFER_DISTANCE_MM,
    angleDeg: DEFAULT_CHAMFER_ANGLE_DEG,
    tangentChain: true,
  };
}

export function draftFromFilletFeature(feature: FilletFeature): FilletDraft {
  return {
    mode: feature.mode,
    edges: dedupeEdgeRefs(feature.edges),
    radiusMm: feature.radiusMm,
    chamferType: feature.chamferType ?? 'equal',
    distanceMm: feature.distanceMm ?? feature.radiusMm,
    distance2Mm: feature.distance2Mm ?? feature.distanceMm ?? feature.radiusMm,
    angleDeg: feature.angleDeg ?? DEFAULT_CHAMFER_ANGLE_DEG,
    tangentChain: feature.tangentChain,
  };
}

export function isFilletDraftValid(draft: FilletDraft): boolean {
  if (draft.edges.length === 0) return false;
  if (draft.mode === 'fillet') {
    return Number.isFinite(draft.radiusMm) && draft.radiusMm > 0;
  }
  if (!Number.isFinite(draft.distanceMm) || draft.distanceMm <= 0) return false;
  if (draft.chamferType === 'two-distances') {
    return Number.isFinite(draft.distance2Mm) && draft.distance2Mm > 0;
  }
  if (draft.chamferType === 'distance-angle') {
    return Number.isFinite(draft.angleDeg) && draft.angleDeg > 0 && draft.angleDeg < 90;
  }
  return true;
}

export function nextFilletFeatureName(doc: ProjectDocument, mode: FilletMode): string {
  const component = doc.nodes[doc.activeComponentId];
  const prefix = mode === 'chamfer' ? 'Chamfer' : 'Fillet';
  const count =
    component?.kind === 'component'
      ? component.features.filter((f) => f.kind === 'fillet' && f.mode === mode).length + 1
      : 1;
  return `${prefix} ${String(count)}`;
}

function filletFieldsFromDraft(
  draft: FilletDraft,
): Omit<FilletFeature, 'id' | 'name' | 'suppressed' | 'kind'> {
  if (draft.mode === 'fillet') {
    return {
      mode: 'fillet',
      edges: dedupeEdgeRefs(draft.edges),
      radiusMm: draft.radiusMm,
      tangentChain: draft.tangentChain,
    };
  }
  return {
    mode: 'chamfer',
    edges: dedupeEdgeRefs(draft.edges),
    radiusMm: draft.distanceMm,
    chamferType: draft.chamferType,
    distanceMm: draft.distanceMm,
    ...(draft.chamferType === 'two-distances' ? { distance2Mm: draft.distance2Mm } : {}),
    ...(draft.chamferType === 'distance-angle' ? { angleDeg: draft.angleDeg } : {}),
    tangentChain: draft.tangentChain,
  };
}

export function buildPreviewFilletFeature(
  draft: FilletDraft,
  editingFeatureId?: NodeId | null,
): FilletFeature {
  return {
    id: editingFeatureId ?? 'preview-fillet',
    name: draft.mode === 'chamfer' ? 'Chamfer Preview' : 'Fillet Preview',
    suppressed: false,
    kind: 'fillet',
    ...filletFieldsFromDraft(draft),
  };
}

function resolvedEditedFilletName(
  doc: ProjectDocument,
  existing: FilletFeature | undefined,
  mode: FilletMode,
): string {
  if (!existing) return nextFilletFeatureName(doc, mode);
  if (existing.mode !== mode && /^(Fillet|Chamfer) \d+$/.test(existing.name)) {
    return nextFilletFeatureName(doc, mode);
  }
  return existing.name;
}

/** Commits one Fillet or Chamfer feature (new or edited) as a single undoable command. */
export function applyFilletDraft(
  store: DocumentStore,
  draft: FilletDraft,
  nextId: IdGenerator,
  editingFeatureId?: NodeId | null,
): { readonly featureId: NodeId; readonly name: string } | null {
  if (!isFilletDraftValid(draft)) {
    return null;
  }
  const doc = store.getDocument();
  const fields = filletFieldsFromDraft(draft);
  if (editingFeatureId) {
    const component = doc.nodes[doc.activeComponentId];
    const existing =
      component?.kind === 'component'
        ? component.features.find(
            (f): f is FilletFeature => f.id === editingFeatureId && f.kind === 'fillet',
          )
        : undefined;
    const name = resolvedEditedFilletName(doc, existing, draft.mode);
    const ok =
      existing && existing.mode !== draft.mode
        ? store.dispatch(
            replaceFeatureCommand(doc.activeComponentId, editingFeatureId, {
              id: editingFeatureId,
              name,
              suppressed: existing.suppressed,
              kind: 'fillet',
              ...fields,
            }),
          )
        : store.dispatch(updateFeatureCommand(doc.activeComponentId, editingFeatureId, fields));
    return ok ? { featureId: editingFeatureId, name } : null;
  }
  const featureId = nextId();
  const name = nextFilletFeatureName(doc, draft.mode);
  const feature: FilletFeature = {
    id: featureId,
    name,
    suppressed: false,
    kind: 'fillet',
    ...fields,
  };
  const ok = store.dispatch(addFeatureCommand(doc.activeComponentId, feature));
  return ok ? { featureId, name } : null;
}

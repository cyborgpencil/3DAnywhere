import type {
  EdgeRef,
  Feature,
  FilletFeature,
  HostBodyMeshView,
  ModelSelectionRef,
  NodeId,
  ToolPreviewTone,
} from '@3da/core';
import { canonicalizeEdgeRef, edgeRefKey } from './edgeRefs';
import { DEFAULT_CHAMFER_ANGLE_DEG } from './manifest';
import type { FilletDraft } from './types';

/** Builds the preview feature list with the draft Fillet/Chamfer inserted or replacing the edited row. */
export function buildFilletPreviewFeatureList(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  draft: FilletDraft,
): Feature[] {
  const previewItem: FilletFeature = {
    id: editingFeatureId ?? 'preview-fillet',
    name: draft.mode === 'chamfer' ? 'Chamfer Preview' : 'Fillet Preview',
    suppressed: false,
    kind: 'fillet',
    mode: draft.mode,
    edges: draft.edges,
    radiusMm: draft.mode === 'fillet' ? draft.radiusMm : draft.distanceMm,
    ...(draft.mode === 'chamfer'
      ? {
          chamferType: draft.chamferType,
          distanceMm: draft.distanceMm,
          ...(draft.chamferType === 'two-distances' ? { distance2Mm: draft.distance2Mm } : {}),
          ...(draft.chamferType === 'distance-angle' ? { angleDeg: draft.angleDeg } : {}),
        }
      : {}),
    tangentChain: draft.tangentChain,
  };
  if (!editingFeatureId) return [...features, previewItem];
  return features.map((f) =>
    f.id === editingFeatureId ? { ...previewItem, id: f.id, name: f.name } : f,
  );
}

/** Tool-body overlay tone (`add` when valid with no preview error, else `null`). */
export function filletToolPreviewTone(
  draft: FilletDraft | null,
  valid: boolean,
  previewError: string | null,
): ToolPreviewTone | null {
  if (draft === null || !valid || previewError !== null) return null;
  return 'add';
}

function dedupedCanonicalEdgeKeys(edges: readonly EdgeRef[]): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const edge of edges) {
    const key = edgeRefKey(canonicalizeEdgeRef(edge));
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

/** True when the draft would not change the stored feature (re-editing unchanged values adds no undo step). */
export function filletDraftMatchesFeature(
  draft: FilletDraft,
  feature: Feature | undefined,
): boolean {
  if (!feature || feature.kind !== 'fillet') return false;
  if (draft.mode !== feature.mode || draft.tangentChain !== feature.tangentChain) return false;
  const draftKeys = dedupedCanonicalEdgeKeys(draft.edges);
  const storedKeys = dedupedCanonicalEdgeKeys(feature.edges);
  if (draftKeys.length !== storedKeys.length) return false;
  if (draftKeys.some((key, index) => key !== storedKeys[index])) return false;
  if (draft.mode === 'fillet') {
    return draft.radiusMm === feature.radiusMm;
  }
  const cType = feature.chamferType ?? 'equal';
  if (draft.chamferType !== cType) return false;
  const d1 = feature.distanceMm ?? feature.radiusMm;
  if (draft.distanceMm !== d1) return false;
  if (cType === 'two-distances') {
    return draft.distance2Mm === (feature.distance2Mm ?? d1);
  }
  if (cType === 'distance-angle') {
    return draft.angleDeg === (feature.angleDeg ?? DEFAULT_CHAMFER_ANGLE_DEG);
  }
  return true;
}

/** Maps picked EdgeRefs back to viewport selection refs for highlighting. */
export function edgeRefsToSelectionRefs(
  refs: readonly EdgeRef[],
  meshes: readonly HostBodyMeshView[],
): ModelSelectionRef[] {
  const keys = new Set(refs.map(edgeRefKey));
  const out: ModelSelectionRef[] = [];
  for (const body of meshes) {
    for (const group of body.mesh.edgeGroups ?? []) {
      if (group.ref && keys.has(edgeRefKey(group.ref))) {
        out.push({ kind: 'edge', handleId: body.handleId, edgeId: group.edgeId });
      }
    }
  }
  return out;
}

/** Builds a tangent-chain lookup map from current tessellated meshes. */
export function buildTangentChainMap(
  meshes: readonly HostBodyMeshView[],
): Map<string, readonly EdgeRef[]> {
  const map = new Map<string, readonly EdgeRef[]>();
  for (const body of meshes) {
    for (const group of body.mesh.edgeGroups ?? []) {
      if (group.ref && group.tangentChainRefs && group.tangentChainRefs.length > 0) {
        map.set(edgeRefKey(group.ref), group.tangentChainRefs);
      }
    }
  }
  return map;
}

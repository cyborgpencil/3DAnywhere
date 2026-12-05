import type { EdgeRef, Feature, FilletFeature, NodeId } from '@3da/core';
import type { ToolPreviewTone } from '@3da/render';
import { canonicalizeEdgeRef, edgeRefKey } from '../../../features/fillet/src/edgeRefs';
import { DEFAULT_CHAMFER_ANGLE_DEG } from '../../../features/fillet/src/manifest';
import type { FilletDraft } from '../../../features/fillet/src/types';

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

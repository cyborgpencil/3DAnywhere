import type { Feature, NodeId, ProjectDocument } from '@3da/core';
import type { BooleanSession } from '../boolean/useBooleanSession';
import { openRegisteredFeatureEdit } from '../model/featureEditRegistry';
import type { useExtrudeSession } from '../model/useExtrudeSession';
import type { useModelSubscriptions } from '../model/useModelSubscriptions';
import type { MoveGizmoSession } from '../model/useMoveGizmoSession';
import type { RevolveSession } from '../revolve/useRevolveSession';
import type { FilletSession } from './useFilletSession';

export function filletLabels(
  doc: ProjectDocument,
  features: ReturnType<typeof useModelSubscriptions>['features'],
  fillet: FilletSession,
): { readonly featureName: string; readonly contextLabel: string } {
  const draft = fillet.draft;
  if (!draft) return { featureName: '', contextLabel: '' };
  const existing = fillet.editingFeatureId
    ? features.find((f) => f.id === fillet.editingFeatureId)?.name
    : undefined;
  const prefix = draft.mode === 'chamfer' ? 'Chamfer' : 'Fillet';
  const count = features.filter((f) => f.kind === 'fillet' && f.mode === draft.mode).length + 1;
  const featureName = existing ?? `${prefix} ${String(count)}`;
  const comp = doc.nodes[doc.activeComponentId];
  const partMatch = comp?.kind === 'component' ? /^Component (\d+)$/.exec(comp.name) : null;
  const partLabel = partMatch?.[1] ? `Part ${partMatch[1]}` : (comp?.name ?? 'Part 1');
  const firstSrcId = draft.edges[0]?.featureId;
  const srcName = firstSrcId ? features.find((f) => f.id === firstSrcId)?.name : undefined;
  return {
    featureName,
    contextLabel: srcName ? `${partLabel} · ${srcName}` : partLabel,
  };
}

export function buildFilletPackFields(
  s: ReturnType<typeof useModelSubscriptions>,
  features: readonly Feature[],
  extrude: ReturnType<typeof useExtrudeSession>,
  fillet: FilletSession,
  moveGizmo: MoveGizmoSession,
  booleanSession: BooleanSession,
  cancelHole: () => void,
  cancelRevolve: () => void,
  cancelBridge: () => void,
) {
  const labels = filletLabels(s.doc, features, fillet);
  return {
    fillet,
    filletFeatureName: labels.featureName,
    filletContextLabel: labels.contextLabel,
    previewError: s.previewError,
    canFillet: s.meshes.length > 0,
    onFilletTap: () => {
      moveGizmo.cancelMove();
      extrude.cancelDraft();
      booleanSession.cancelBoolean();
      cancelHole();
      cancelRevolve();
      cancelBridge();
      fillet.openFillet('fillet');
    },
    onChamferTap: () => {
      moveGizmo.cancelMove();
      extrude.cancelDraft();
      booleanSession.cancelBoolean();
      cancelHole();
      cancelRevolve();
      cancelBridge();
      fillet.openFillet('chamfer');
    },
  };
}

/** Opens the matching edit card for a timeline row via the unified feature edit registry. */
export function editWorkspaceFeature(
  featureId: NodeId,
  features: readonly Feature[],
  extrude: ReturnType<typeof useExtrudeSession>,
  revolve: RevolveSession,
  moveGizmo: MoveGizmoSession,
  booleanSession: BooleanSession,
  fillet: FilletSession,
  openHole: (feature: Extract<Feature, { readonly kind: 'hole' }>) => void,
  cancelHole: () => void,
  openBridge?: (feature: Extract<Feature, { readonly kind: 'bridge' }>) => void,
  cancelBridge?: () => void,
  editingHoleFeatureId?: NodeId | null,
  bridgeDraftEditingId?: NodeId | null,
): void {
  const feature = features.find((item) => item.id === featureId);
  if (!feature) return;
  openRegisteredFeatureEdit(feature, {
    extrude,
    revolve,
    hole: { editingFeatureId: editingHoleFeatureId ?? null, openHole, cancelDraft: cancelHole },
    fillet,
    booleanSession,
    moveGizmo,
    bridge:
      openBridge && cancelBridge
        ? {
            editingFeatureId: bridgeDraftEditingId ?? null,
            openBridge,
            cancelDraft: cancelBridge,
          }
        : undefined,
  });
}

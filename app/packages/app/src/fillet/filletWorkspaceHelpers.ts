import type { Feature, NodeId, ProjectDocument } from '@3da/core';
import type { BooleanSession } from '../boolean/useBooleanSession';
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

function cancelCorePartDrafts(
  extrude: ReturnType<typeof useExtrudeSession>,
  revolve: RevolveSession,
  fillet: FilletSession,
  cancelHole: () => void,
  booleanSession: BooleanSession,
): void {
  extrude.cancelDraft();
  revolve.cancelDraft();
  fillet.cancelDraft();
  cancelHole();
  booleanSession.cancelBoolean();
}

/** Opens the matching edit card for a timeline row (Boolean, Hole, Fillet/Chamfer, Revolve, Move, or Extrude card). */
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
): void {
  const feature = features.find((item) => item.id === featureId);
  if (!feature || feature.kind === 'split') return;
  moveGizmo.cancelMove();
  cancelBridge?.();
  if (feature.kind === 'move') {
    if (feature.targetKind === 'solid') {
      cancelCorePartDrafts(extrude, revolve, fillet, cancelHole, booleanSession);
      moveGizmo.openEditMove(feature);
    }
    return;
  }
  if (feature.kind === 'bridge') {
    cancelCorePartDrafts(extrude, revolve, fillet, cancelHole, booleanSession);
    openBridge?.(feature);
    return;
  }
  if (feature.kind === 'boolean') {
    cancelCorePartDrafts(extrude, revolve, fillet, cancelHole, booleanSession);
    booleanSession.openBoolean(feature);
    return;
  }
  booleanSession.cancelBoolean();
  if (feature.kind === 'hole') {
    extrude.cancelDraft();
    revolve.cancelDraft();
    fillet.cancelDraft();
    openHole(feature);
    return;
  }
  cancelHole();
  if (feature.kind === 'fillet') {
    extrude.cancelDraft();
    revolve.cancelDraft();
    fillet.openFillet(feature.mode, feature);
    return;
  }
  fillet.cancelDraft();
  if (feature.kind === 'revolve') {
    extrude.cancelDraft();
    revolve.openRevolve(feature);
    return;
  }
  revolve.cancelDraft();
  if (
    feature.kind === 'linear-pattern' ||
    feature.kind === 'shell' ||
    feature.kind === 'draft' ||
    feature.kind === 'sweep' ||
    feature.kind === 'loft' ||
    feature.kind === 'circular-pattern' ||
    feature.kind === 'mirror-body' ||
    feature.kind === 'direct-edit'
  ) {
    return;
  }
  extrude.openExtrude(feature);
}

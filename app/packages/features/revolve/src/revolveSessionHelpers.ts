import type {
  Feature,
  HostBodyMeshView,
  ModelSelectionRef,
  NodeId,
  ProjectDocument,
  RevolveAngleMode,
  RevolveAxis,
  RevolveFeature,
  RevolveOperation,
  ToolPreviewTone,
} from '@3da/core';
import type * as RevolveFeatureIndex from './index';
import type { RevolveDraft } from './index';

export type RevolveFeatureApi = Pick<
  typeof RevolveFeatureIndex,
  | 'applyRevolveDraft'
  | 'availableBaseAxesForSketch'
  | 'buildRevolvePreviewFeature'
  | 'defaultRevolveDraft'
  | 'draftFromRevolveFeature'
  | 'findSketchForRevolve'
  | 'listRevolveSketchCandidates'
  | 'listSketchAxisLines'
  | 'nextRevolveName'
  | 'pickDefaultAxis'
  | 'RevolvePanel'
  | 'validateRevolveDraft'
>;

/**
 * Builds the standalone revolved tool body for the translucent overlay slot.
 * Always forces `operation: 'new-body'` with no `targetBodyIds` so `toolPreview`
 * evaluates the revolved solid alone without looking up prior target bodies.
 */
export function revolveToolPreviewFeature(draft: RevolveDraft): RevolveFeature | null {
  if (draft.sketchId === null || draft.axis === null) return null;
  return {
    id: 'preview-tool',
    name: 'Preview Tool',
    suppressed: false,
    kind: 'revolve',
    sketchId: draft.sketchId,
    profileId: draft.profileId,
    ...(draft.profileIds && draft.profileIds.length > 0
      ? { profileIds: [...draft.profileIds] }
      : {}),
    axis: draft.axis,
    angleMode: draft.angleMode,
    angleDeg: draft.angleMode === 'full' ? 360 : draft.angleDeg,
    ...(draft.angleMode === 'two-sides' ? { angle2Deg: draft.angle2Deg } : {}),
    flip: draft.flip,
    operation: 'new-body',
  };
}

/** Tool-body overlay tone (`remove` for Cut, `add` for New body / Join, or null when closed/invalid). */
export function revolveToolPreviewTone(
  draft: RevolveDraft | null,
  valid: boolean,
): ToolPreviewTone | null {
  if (draft === null || !valid) return null;
  return draft.operation === 'cut' ? 'remove' : 'add';
}

function sameAxis(a: RevolveAxis | null, b: RevolveAxis): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === 'base' && b.kind === 'base') return a.axis === b.axis;
  if (a.kind === 'axis-node' && b.kind === 'axis-node') return a.axisId === b.axisId;
  return (
    a.kind === 'line' &&
    b.kind === 'line' &&
    a.entityId === b.entityId &&
    (a.sketchId ?? null) === (b.sketchId ?? null)
  );
}

function sameIdList(a: readonly NodeId[], b: readonly NodeId[] | undefined): boolean {
  const rhs = b ?? [];
  return a.length === rhs.length && a.every((id, index) => id === rhs[index]);
}

/** True when the draft would not change the stored feature (re-editing unchanged values adds no undo step). */
export function revolveDraftMatchesFeature(
  draft: RevolveDraft,
  feature: Feature | undefined,
): boolean {
  if (!feature || feature.kind !== 'revolve') return false;
  if (draft.sketchId !== feature.sketchId || draft.profileId !== feature.profileId) return false;
  if (!sameIdList(draft.profileIds ?? [], feature.profileIds)) return false;
  if (!sameAxis(draft.axis, feature.axis)) return false;
  if (draft.angleMode !== feature.angleMode || draft.flip !== feature.flip) return false;
  if (draft.operation !== feature.operation) return false;
  const draftAngle = draft.angleMode === 'full' ? 360 : draft.angleDeg;
  const storedAngle = feature.angleMode === 'full' ? 360 : feature.angleDeg;
  if (draftAngle !== storedAngle) return false;
  if (draft.angleMode === 'two-sides' && draft.angle2Deg !== (feature.angle2Deg ?? 0)) {
    return false;
  }
  if (draft.operation !== 'new-body' && !sameIdList(draft.targetBodyIds, feature.targetBodyIds)) {
    return false;
  }
  return true;
}

export function selectedRevolveBodyIds(
  selected: readonly ModelSelectionRef[],
  meshes: readonly HostBodyMeshView[],
): NodeId[] {
  const ids: NodeId[] = [];
  for (const item of selected) {
    if (item.kind !== 'body') continue;
    const mesh = meshes.find((view) => view.handleId === item.handleId);
    if (mesh?.featureId) ids.push(mesh.featureId);
  }
  return ids;
}

export function buildRevolvePreviewList(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  preview: RevolveFeature,
): Feature[] {
  if (!editingFeatureId) return [...features, preview];
  return features.map((f) =>
    f.id === editingFeatureId ? { ...preview, id: f.id, name: f.name } : f,
  );
}

export function computeRevolvePanelState(args: {
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly hasBodyExcept: (featureId: NodeId | null) => boolean;
  readonly mod: RevolveFeatureApi;
  readonly draft: RevolveDraft;
  readonly editingFeatureId: NodeId | null;
  readonly formatGhostAxisLabel: (sketchName: string, axisLabel: string) => string;
}) {
  const { doc, features, hasBodyExcept, mod, draft, editingFeatureId, formatGhostAxisLabel } = args;
  const hasExistingBody = hasBodyExcept(editingFeatureId);
  const candidates = mod.listRevolveSketchCandidates(doc);
  const currentCand = candidates.find((c) => c.sketchId === draft.sketchId) ?? null;
  const ownAxisLines = draft.sketchId !== null ? mod.listSketchAxisLines(doc, draft.sketchId) : [];
  const axis = draft.axis;
  const foreign =
    axis?.kind === 'line' && axis.sketchId !== undefined && axis.sketchId !== draft.sketchId
      ? mod.listSketchAxisLines(doc, axis.sketchId).find((l) => l.entityId === axis.entityId)
      : undefined;
  const foreignName = axis?.kind === 'line' ? doc.nodes[axis.sketchId ?? '']?.name : undefined;
  const axisLines =
    foreign && foreignName
      ? [{ ...foreign, label: formatGhostAxisLabel(foreignName, foreign.label) }, ...ownAxisLines]
      : ownAxisLines;
  const baseAxes =
    draft.sketchId !== null ? mod.availableBaseAxesForSketch(doc, draft.sketchId) : [];
  const validation = mod.validateRevolveDraft(doc, draft, hasExistingBody);
  const compName = doc.nodes[doc.activeComponentId]?.name ?? 'Part 1';
  const featureLabel = editingFeatureId
    ? (features.find((f) => f.id === editingFeatureId)?.name ?? 'Revolve')
    : mod.nextRevolveName(doc);
  return {
    hasExistingBody,
    candidates,
    currentCand,
    axisLines,
    ownAxisLines,
    baseAxes,
    validation,
    contextLabel: currentCand ? `${compName} · ${currentCand.sketchName}` : compName,
    featureLabel,
  };
}

export function buildRevolvePanelCallbacks(args: {
  readonly doc: ProjectDocument;
  readonly mod: RevolveFeatureApi;
  readonly draft: RevolveDraft;
  readonly st: ReturnType<typeof computeRevolvePanelState>;
  readonly updateDraft: (patch: Partial<RevolveDraft>) => void;
}) {
  const { doc, mod, draft, st, updateDraft } = args;
  return {
    onClearProfile: () => {
      updateDraft({ sketchId: null, profileIds: undefined, ghostPick: undefined });
    },
    onCycleProfile: () => {
      if (st.candidates.length === 0) return;
      const idx = st.candidates.findIndex((c) => c.sketchId === draft.sketchId);
      const next = st.candidates[(idx + 1) % st.candidates.length];
      if (!next) return;
      updateDraft({
        sketchId: next.sketchId,
        profileIds: undefined,
        ghostPick: undefined,
        axis: mod.pickDefaultAxis(doc, next.sketchId),
      });
    },
    onSelectAxis: (axis: RevolveDraft['axis']) => {
      updateDraft({ axis });
    },
    onCycleAxisLine: () => {
      if (st.ownAxisLines.length === 0) return;
      const curId =
        draft.axis?.kind === 'line' && draft.axis.sketchId === undefined
          ? draft.axis.entityId
          : null;
      const idx = st.ownAxisLines.findIndex((l) => l.entityId === curId);
      const next = st.ownAxisLines[(idx + 1) % st.ownAxisLines.length];
      if (next) updateDraft({ axis: { kind: 'line', entityId: next.entityId } });
    },
    onAngleMode: (mode: RevolveAngleMode) => {
      updateDraft({
        angleMode: mode,
        angleDeg: mode === 'full' ? 360 : draft.angleMode === 'full' ? 180 : draft.angleDeg,
      });
    },
    onFlip: () => {
      updateDraft({ flip: !draft.flip });
    },
    onOperation: (operation: RevolveOperation) => {
      updateDraft({ operation });
    },
  };
}

export function revolveSelectionProps(args: {
  readonly doc: ProjectDocument;
  readonly mod: RevolveFeatureApi;
  readonly draft: RevolveDraft;
  readonly editingFeatureId: NodeId | null;
  readonly candidates: ReturnType<typeof computeRevolvePanelState>['candidates'];
  readonly updateDraft: (patch: Partial<RevolveDraft>) => void;
}) {
  const { doc, mod, draft, editingFeatureId, candidates, updateDraft } = args;
  const sketchOptions =
    editingFeatureId === null
      ? candidates.map((c) => ({ id: c.sketchId, label: c.sketchName }))
      : undefined;
  const onSelectSketch =
    sketchOptions && sketchOptions.length > 1
      ? (sketchId: string) => {
          updateDraft({
            sketchId,
            profileIds: undefined,
            ghostPick: undefined,
            axis: mod.pickDefaultAxis(doc, sketchId),
          });
        }
      : undefined;
  const pickedChips =
    draft.profileIds && draft.profileIds.length > 0
      ? draft.profileIds.map((id, i) => ({ id, label: `Profile ${String(i + 1)}` }))
      : undefined;
  const onRemovePickedChip =
    pickedChips && pickedChips.length > 0
      ? (id: string) => {
          updateDraft({ profileIds: (draft.profileIds ?? []).filter((p) => p !== id) });
        }
      : undefined;
  return { sketchOptions, onSelectSketch, pickedChips, onRemovePickedChip };
}

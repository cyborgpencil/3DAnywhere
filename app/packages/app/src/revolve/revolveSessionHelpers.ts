import type { Feature, NodeId, RevolveAxis, RevolveFeature } from '@3da/core';
import type { ToolPreviewTone } from '@3da/render';
import type { RevolveDraft } from '../../../features/revolve/src/index';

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
    // Only the picked profiles: the ghost must match the applied result (same as Extrude).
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

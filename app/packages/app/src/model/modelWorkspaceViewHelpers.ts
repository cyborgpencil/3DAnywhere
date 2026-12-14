import type { ModelViewBindings } from './modelWorkspaceView';

/** Packs Extrude and Revolve binding fields for `buildModelWorkspaceView`. */
export function buildExtrudeAndRevolveState(v: ModelViewBindings) {
  return {
    draft: v.draft,
    openSketch: v.openSketch,
    canApplyExtrude: v.canApply,
    updateExtrudeDraft: v.updateDraft,
    applyExtrude: v.applyDraft,
    extrudeOpen: v.draft !== null,
    extrudeToolActive: v.draft !== null,
    extrudeProfileHint: v.extrudeProfileHint,
    revolveProfileHint: v.revolveProfileHint,
    cancelExtrude: v.cancelDraft,
    revolveDraft: v.revolve.draft,
    revolveOpen: v.revolve.open,
    canApplyRevolve: v.revolve.canApply,
    hasRevolveProfile: v.hasRevolveProfile,
    onRevolveTap: v.onRevolveTap,
    updateRevolveDraft: v.revolve.updateDraft,
    applyRevolve: v.revolve.applyDraft,
    cancelRevolve: v.revolve.cancelDraft,
  };
}
